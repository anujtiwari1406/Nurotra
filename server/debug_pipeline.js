/**
 * Diagnostic script: Simulates the DOCX pipeline from the debug files
 * to find the exact point of failure.
 */
const fs = require('fs');
const path = require('path');

async function diagnose() {
    console.log("=== NUROTRA DOCX PIPELINE DIAGNOSTIC ===\n");

    // Step 1: Load debug files
    const structurePath = path.join(__dirname, '..', 'debug_structurePlanner.json');
    const contentPath = path.join(__dirname, '..', 'debug_contentGenerator_attempt_1.json');

    if (!fs.existsSync(structurePath)) {
        console.error("FATAL: debug_structurePlanner.json not found. Run the pipeline first.");
        return;
    }
    if (!fs.existsSync(contentPath)) {
        console.error("FATAL: debug_contentGenerator_attempt_1.json not found. Run the pipeline first.");
        return;
    }

    const structure = JSON.parse(fs.readFileSync(structurePath, 'utf-8'));
    const content = JSON.parse(fs.readFileSync(contentPath, 'utf-8'));
    
    console.log(`[1] Structure Planner: ${structure.sections?.length || 0} sections`);
    console.log(`[2] Content Generator: ${content.slides?.length || 0} slides`);

    // Step 2: Check slide data quality
    if (!content.slides || content.slides.length === 0) {
        console.error("FATAL: Content generator produced 0 slides. This is why the doc is empty.");
        return;
    }

    let hasContent = false;
    for (let i = 0; i < content.slides.length; i++) {
        const s = content.slides[i];
        const hasParagraphs = s.paragraphs && Array.isArray(s.paragraphs) && s.paragraphs.length > 0;
        const hasBullets = s.bullets && Array.isArray(s.bullets) && s.bullets.length > 0;
        const hasText = s.text && (typeof s.text === 'string' ? s.text.trim().length > 0 : true);
        
        if (hasParagraphs || hasBullets || hasText) hasContent = true;
        
        console.log(`  Slide ${i+1}: "${(s.title || 'NO TITLE').substring(0, 50)}" => paragraphs:${s.paragraphs?.length || 0} bullets:${s.bullets?.length || 0} text:${hasText ? 'yes' : 'no'}`);
    }
    
    if (!hasContent) {
        console.error("FATAL: All slides are empty. Content generator is not producing text.");
        return;
    }

    // Step 3: Simulate designEngine.processDesign
    console.log("\n[3] Simulating Design Engine...");
    try {
        const designEngine = require('./services/agents/designEngine');
        const processedSlides = designEngine.processDesign(content.slides);
        console.log(`  Design processed: ${processedSlides?.length || 0} slides`);
        
        // Check if design engine stripped content
        let contentLost = false;
        for (let i = 0; i < processedSlides.length; i++) {
            const s = processedSlides[i];
            const hasParagraphs = s.paragraphs && Array.isArray(s.paragraphs) && s.paragraphs.length > 0;
            const hasBullets = s.bullets && Array.isArray(s.bullets) && s.bullets.length > 0;
            if (!hasParagraphs && !hasBullets && !s.text && !s.content) {
                console.error(`  WARNING: Slide ${i+1} lost all content after design engine!`);
                contentLost = true;
            }
        }
        if (contentLost) {
            console.error("  >> DIAGNOSIS: Design engine is STRIPPING content from non-PPT slides!");
        }
    } catch (e) {
        console.error(`  Design Engine Error: ${e.message}`);
    }

    // Step 4: Simulate renderingEngine mapping (slides -> sections)
    console.log("\n[4] Simulating Rendering Engine (slides -> sections mapping)...");
    const processedData = { slides: content.slides, topic: "Test Report" };
    
    if (processedData.slides && !processedData.sections) {
        processedData.sections = processedData.slides.map(s => {
            const rawTextSources = s.paragraphs || s.bullets || s.content || s.text || [];
            const textArray = Array.isArray(rawTextSources) ? rawTextSources : [rawTextSources];
            const blocks = textArray.filter(b => typeof b === 'string' && b.trim().length > 0).map(b => ({ type: 'paragraph', text: String(b) }));
            return {
                heading: s.title || s.heading || "Section",
                level: 1,
                blocks,
                image_url: null
            };
        });
    }

    console.log(`  Mapped ${processedData.sections.length} sections`);
    let totalBlocks = 0;
    for (const sec of processedData.sections) {
        const blockCount = sec.blocks?.length || 0;
        totalBlocks += blockCount;
        if (blockCount === 0) {
            console.error(`  WARNING: Section "${sec.heading?.substring(0, 40)}" has 0 blocks!`);
        }
    }
    console.log(`  Total paragraph blocks: ${totalBlocks}`);

    // Step 5: Simulate cloudExportService.generateBuffer
    console.log("\n[5] Simulating cloudExportService.generateBuffer...");
    try {
        const cloudExportService = require('./services/cloudExportService');
        
        const docData = {
            name: "Test_Report",
            type: 'docx',
            rawStructure: processedData
        };
        
        const result = await cloudExportService.generateBuffer(docData, 'docx');
        console.log(`  Buffer generated: ${result.buffer?.length || 0} bytes`);
        console.log(`  FileName: ${result.fileName}`);
        console.log(`  MimeType: ${result.mimeType}`);
        
        if (result.buffer && result.buffer.length > 0) {
            // Save test file
            const testPath = path.join(__dirname, '..', 'debug_test_output.docx');
            fs.writeFileSync(testPath, result.buffer);
            console.log(`  Saved test DOCX to: ${testPath}`);
            console.log("\n  ✅ SUCCESS: Buffer generation works correctly with this data.");
        } else {
            console.error("\n  ❌ FAILURE: Buffer is empty!");
        }
    } catch (e) {
        console.error(`  ❌ CRASH in generateBuffer: ${e.message}`);
        console.error(`  Stack: ${e.stack}`);
    }

    process.exit(0);
}

diagnose().catch(e => {
    console.error("Diagnostic script crashed:", e);
    process.exit(1);
});
