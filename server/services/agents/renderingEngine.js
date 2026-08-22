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
                processedData.sections = processedData.slides.map(s => {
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

                    // Inject a real image block if the slide has a hydrated image_url
                    const imageUrl = s.image_url;
                    if (imageUrl && !imageUrl.includes('loremflickr') && !imageUrl.includes('example.com')) {
                        blocks.push({
                            type: 'image',
                            url: imageUrl,
                            caption: s.image_query || s.title || '',
                            width: 500,
                            height: 300
                        });
                    }

                    return {
                        heading: s.title,
                        level: 1,
                        blocks,
                        image_url: imageUrl || null
                    };
                });
            }
            const wordResult = await cloudExportService.generateBuffer({
                name: processedData.topic || "Report",
                type: 'docx',
                rawStructure: processedData
            }, 'docx');
            return {
                type: 'docx',
                buffer: wordResult.buffer,
                fileName: wordResult.fileName,
                mimeType: wordResult.mimeType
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
