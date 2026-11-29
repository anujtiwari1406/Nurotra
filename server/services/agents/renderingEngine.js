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
                const { selectBalancedImageIndices } = require("../visualResolver");
                const selectedImageIndices = selectBalancedImageIndices(processedData.slides, { maxImages: 4, minSpacing: 3 });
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

                    // Only resolve and embed an image for the balanced subset of sections
                    // (1 overview + 1 every 3-4 sections, max 3-4 total, skipping table/chart sections)
                    let imgQuery = null;
                    let resolvedImage = null;

                    if (selectedImageIndices.has(index)) {
                        imgQuery = s.image_query || s.imageQuery || null;
                        let imageUrl = s.image_url || null;

                        // If image_url was a pollinations URL, extract query so we can search real web sources first
                        if (imageUrl && imageUrl.includes('pollinations.ai/prompt/')) {
                            try {
                                const rawPrompt = decodeURIComponent(imageUrl.split('/prompt/')[1]?.split('?')[0] || '');
                                if (!imgQuery && rawPrompt) imgQuery = rawPrompt;
                                imageUrl = null;
                            } catch (e) {}
                        }

                        // Fallback query for selected sections if LLM omitted image_query
                        if (!imgQuery && !imageUrl) {
                            imgQuery = index === 0
                                ? (`${processedData.topic || processedData.title || ''}`.trim() || 'Overview')
                                : `${processedData.topic || ''} ${s.title || ''}`.trim();
                        }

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
                    } else {
                        // Clear unchosen section image hints so downstream exporters/previews don't re-inject them
                        delete s.image_url;
                        delete s.image_query;
                        delete s.imageQuery;
                        delete s.visual;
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
            const docTitle = processedData.title 
                || processedData.topic 
                || (processedData.intent && processedData.intent.topic) 
                || "Data_Export";
            const excelResult = await cloudExportService.generateBuffer({
                name: docTitle,
                title: docTitle,
                type: 'excel',
                sheets: processedData.sheets,
                rawStructure: processedData
            }, 'xlsx');
            return {
                title: docTitle,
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
