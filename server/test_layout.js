const pptxgen = require('pptxgenjs');
const cloudExportService = require('./services/cloudExportService');

async function run() {
    const data = {
        theme: 'Modern',
        slides: [
            {
                layoutType: 'IMAGE_SPLIT',
                title: 'Test Slide',
                core_explanation: 'This is a test slide.',
                visual: { needed: false }
            }
        ]
    };
    try {
        const buffer = await cloudExportService.generatePPTBuffer(data);
        console.log("SUCCESS! Buffer size:", buffer.length);
    } catch (e) {
        console.error("FAILED:", e);
    }
}
run();
