const fs = require('fs');
const path = require('path');

const structureFile = path.join(__dirname, '..', 'debug_structurePlanner.json');
const contentFile = path.join(__dirname, '..', 'debug_contentGenerator_attempt_2.json');

try {
    if (!fs.existsSync(structureFile) || !fs.existsSync(contentFile)) {
        console.log("Waiting for debug files to be generated...");
        process.exit(0);
    }

    const structureData = JSON.parse(fs.readFileSync(structureFile, 'utf8'));
    const contentData = JSON.parse(fs.readFileSync(contentFile, 'utf8'));

    const sections = structureData.sections;
    const slides = contentData.slides;

    if (sections.length !== slides.length) {
        console.error(`❌ Mismatch in length: Planner requested ${sections.length} slides, Generator returned ${slides.length} slides.`);
        process.exit(1);
    }

    let allMatch = true;
    for (let i = 0; i < sections.length; i++) {
        const s = sections[i];
        const c = slides[i];

        if (c.slide_number !== i + 1) {
            console.error(`❌ Slide ${i + 1} has incorrect slide_number: ${c.slide_number}`);
            allMatch = false;
        }
        if (c.layoutType !== s.layoutType) {
            console.error(`❌ Slide ${i + 1} layoutType mismatch! Expected "${s.layoutType}", got "${c.layoutType}"`);
            allMatch = false;
        }
        if (c.title !== s.title) {
            console.warn(`⚠️ Slide ${i + 1} title modified! Expected "${s.title}", got "${c.title}"`);
        }
    }

    if (allMatch) {
        console.log("✅ Structural Integrity perfectly aligned!");
    } else {
        console.error("❌ Structural Alignment Failed.");
        process.exit(1);
    }

} catch (err) {
    console.error("Error reading or parsing debug files:", err);
}
