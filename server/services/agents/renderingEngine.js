/**
 * Agent 7 — Rendering Engine
 * Orchestrates the final output generation based on the target format.
 */
const { generateWebsite } = require("./websiteGenerator");
const cloudExportService = require("../cloudExportService");

const renderOutput = async (processedData, format) => {
    // Normalize format keys
    const f = (format || 'docx').toLowerCase();

    switch (f) {
        case 'website':
            return await generateWebsite(processedData);
        case 'ppt':
        case 'pptx': {
            // Generate valid PPTX buffer using the cloud service
            const pptResult = await cloudExportService.generateBuffer({
                name: processedData.topic || "Presentation",
                type: 'ppt',
                rawStructure: { 
                    slides: processedData.slides,
                    client_context: processedData.client_context,
                    galgotias_metadata: processedData.galgotias_metadata
                }
            }, 'pptx');
            return {
                type: 'pptx',
                buffer: pptResult.buffer,
                fileName: pptResult.fileName,
                mimeType: pptResult.mimeType
            };
        }
        case 'report':
        case 'word':
        case 'doc':
        case 'docx': {
            // Map 'slides' from content generator to 'sections' for the Word engine
            if (processedData.slides && !processedData.sections) {
                const imageService = require("../imageService");
                const usedImageUrls = new Set();
                const allResolvedVisuals = [];

                processedData.sections = await Promise.all(processedData.slides.map(async (s, index) => {
                    const rawTextSources = s.paragraphs || s.bullets || s.content || s.text || [];
                    const textArray = Array.isArray(rawTextSources) ? rawTextSources : [rawTextSources];
                    const blocks = textArray.filter(b => typeof b === 'string' && b.trim().length > 0).map(b => ({ type: 'paragraph', text: b }));

                    // Inject a table block if present
                    if (s.table && s.table.headers && s.table.rows) {
                        blocks.push({
                            type: 'table',
                            headers: s.table.headers,
                            rows: s.table.rows
                        });
                    }

                    // Resolve image: search real web first (Unsplash, Wikimedia, Bing, Openverse)
                    // Then precise AI fallback if nothing found
                    let imgQuery = s.image_query || s.imageQuery || null;
                    let imageUrl = s.image_url || null;

                    // If image_url was a pollinations URL, extract query so we can search real web sources first
                    if (imageUrl && imageUrl.includes('pollinations.ai/prompt/')) {
                        try {
                            const rawPrompt = decodeURIComponent(imageUrl.split('/prompt/')[1]?.split('?')[0] || '');
                            if (!imgQuery && rawPrompt) imgQuery = rawPrompt;
                            imageUrl = null;
                        } catch (e) {}
                    }

                    // Automatic visual coverage: Ensure Cover (index 0) and key content sections get an image query if LLM omitted it
                    if (!imgQuery && !imageUrl) {
                        if (index === 0) {
                            imgQuery = `${processedData.topic || processedData.title || ''}`.trim() || 'Overview';
                        } else if (index === 2 || index === 4 || (index < 5 && allResolvedVisuals.length < 2)) {
                            imgQuery = `${processedData.topic || ''} ${s.title || ''}`.trim();
                        }
                    }

                    let resolvedImage = null;
                    if (imageUrl && !imageUrl.includes('loremflickr') && !imageUrl.includes('example.com')) {
                        resolvedImage = { url: imageUrl, caption: imgQuery || s.title || '', provider: 'Web Asset' };
                    } else if (imgQuery) {
                        try {
                            const result = await imageService.getIntelligentImage(imgQuery, {
                                usedUrlsSet: usedImageUrls,
                                sectionTitle: s.title,
                                topic: processedData.topic,
                                slideIndex: index
                            });
                            if (result && result.url) {
                                resolvedImage = {
                                    url: result.url,
                                    caption: `${s.title || imgQuery} (${result.provider || 'Visual'})`,
                                    provider: result.provider
                                };
                            }
                        } catch (imgErr) {
                            console.warn(`[RenderingEngine] Image resolution failed for "${imgQuery}":`, imgErr.message);
                        }
                    }

                    if (resolvedImage && resolvedImage.url) {
                        s.image_url = resolvedImage.url;
                        s.image_caption = resolvedImage.caption || s.title || '';
                        s.image_provider = resolvedImage.provider || 'Web Visual';
                        s.visual = resolvedImage;
                        allResolvedVisuals.push(resolvedImage);
                        blocks.push({
                            type: 'image',
                            url: resolvedImage.url,
                            caption: resolvedImage.caption || s.title || '',
                            width: 500,
                            height: 300
                        });
                    }

                    return {
                        heading: s.title,
                        title: s.title,
                        level: 1,
                        blocks,
                        image_url: resolvedImage ? resolvedImage.url : null,
                        image_caption: resolvedImage ? resolvedImage.caption : null,
                        image_query: imgQuery,
                        visual: resolvedImage
                    };
                }));

                // Attach primary visuals to processedData
                processedData.image_url = allResolvedVisuals[0]?.url || null;
                processedData.imageUrl = allResolvedVisuals[0]?.url || null;
                processedData.visuals = allResolvedVisuals;
            }
            const docTitle = processedData.title 
                || processedData.topic 
                || (processedData.intent && processedData.intent.topic) 
                || "Executive Report";
            processedData.title = docTitle;

            const wordResult = await cloudExportService.generateBuffer({
                name: docTitle,
                title: docTitle,
                type: 'docx',
                rawStructure: processedData
            }, 'docx');
            return {
                title: docTitle,
                type: 'docx',
                buffer: wordResult.buffer,
                fileName: wordResult.fileName,
                mimeType: wordResult.mimeType,
                sections: processedData.sections,
                slides: processedData.slides,
                image_url: processedData.image_url || null,
                imageUrl: processedData.imageUrl || null,
                visuals: processedData.visuals || []
            };
        }
        case 'excel':
        case 'xlsx': {
            const excelResult = await cloudExportService.generateBuffer({
                name: processedData.topic || "Data_Export",
                type: 'excel',
                sheets: processedData.sheets,
                rawStructure: processedData
            }, 'xlsx');
            return {
                type: 'xlsx',
                buffer: excelResult.buffer,
                fileName: excelResult.fileName,
                mimeType: excelResult.mimeType
            };
        }
        default:
            return { type: 'text', message: "Generic rendering fallback." };
    }
};

module.exports = { renderOutput };
