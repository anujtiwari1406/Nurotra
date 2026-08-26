require('dotenv').config();
const mongoose = require('mongoose');
const fs = require('fs');
const docsAgentService = require('./services/docsAgentService');

async function runTest() {
    await mongoose.connect('mongodb+srv://nurotra435_db_user:Mr9RsL5eIu12GjSm@nurotra-cluster.o3narnr.mongodb.net/?retryWrites=true&w=majority&appName=Nurotra-Cluster');
    
    // Using one of the uploaded images from the artifacts directory
    const imgPath = 'C:\\Users\\HP\\.gemini\\antigravity-ide\\brain\\e9715541-b15d-4ac8-a1c1-6d7135814637\\.user_uploaded\\media_1787648108115.png';
    const imgBuffer = fs.readFileSync(imgPath);

    const prompt = "Create a highly detailed lecture (PPTX) based on this attached lesson plan";
    const taskData = {
        description: "Create PPTX on Attendance Record.", // Simulate the orchestrator hallucination
        files: [{
            originalname: 'lesson_plan.png',
            mimetype: 'image/png',
            buffer: imgBuffer
        }],
        intentData: {
            output_format: 'ppt',
            topic: 'Attendance Record'
        }
    };

    console.log("==================================================");
    console.log("STAGE 1: Uploaded files arrived:");
    console.log(taskData.files.map(f => ({ name: f.originalname, mimetype: f.mimetype, size: f.buffer.length })));
    console.log("==================================================");

    // Monkey patch visionParser to intercept Stage 2 and 3
    const visionParser = require('./services/visionParser');
    const origExtract = visionParser.extractTextFromImages;
    visionParser.extractTextFromImages = async (media, pr) => {
        console.log("==================================================");
        console.log("STAGE 2: Before Vision API call. Sending:");
        console.log(media.map(m => ({ mimetype: m.mimeType, bufferSize: m.data.length })));
        console.log("==================================================");
        
        const res = await origExtract(media, pr);
        
        console.log("==================================================");
        console.log("STAGE 3: After Vision API call. Raw Returned Text:");
        console.log(res ? res.substring(0, 500) + "...\n[TRUNCATED]" : "EMPTY OR NULL");
        console.log("==================================================");
        return res;
    };

    // Monkey patch classifier to prevent timeout
    const classifier = require('./services/agents/classifier');
    classifier.classifyType = async () => ({
        type: 'educational',
        theme: 'academic',
        needs_visuals: true
    });

    const structurePlanner = require('./services/agents/structurePlanner');
    structurePlanner.generateStructure = async () => ({
        sections: [
            { title: "Introduction", intent: "Introduce topic" },
            { title: "Data Analysis", intent: "Analyze data" }
        ]
    });

    // Monkey patch contentGenerator to intercept Stage 4
    const contentGenerator = require('./services/agents/contentGenerator');
    const origGenerate = contentGenerator.generateContent;
    contentGenerator.generateContent = async (pr, intent, struct, sourceContext, media) => {
        console.log("==================================================");
        console.log("STAGE 4: Before LLM call. Validating Context Object");
        console.log("Includes VISION AI data indicator?", sourceContext.includes("IMAGE EXTRACTION"));
        if (sourceContext.includes("IMAGE EXTRACTION")) {
            const snippet = sourceContext.substring(sourceContext.indexOf("IMAGE EXTRACTION"));
            console.log("Context Snippet:\n", snippet.substring(0, 500));
        } else {
            console.log("WARNING: IMAGE EXTRACTION not found in source context!");
        }
        console.log("==================================================");
        // Bypass LLM to avoid timeout in test environment
        return {
            slides: [
                { title: "Test Slide 1 - " + (sourceContext.includes("Corn") ? "Corn found!" : "Missing") },
                { title: "Test Slide 2" }
            ]
        };
    };

    console.log("Running docsAgentService.executeTask...");
    const result = await docsAgentService.executeTask(prompt, taskData, { _id: new mongoose.Types.ObjectId() });
    console.log("Test finished.");
    
    console.log("\n================= TEST OUTPUT =================");
    if (result && result.document && result.document.content) {
        let content;
        try {
            content = JSON.parse(result.document.content);
            console.log("Slide 1 Title:", content.slides[0].title);
        } catch(e) {
            console.log("Could not parse result content.");
        }
    }
    console.log("====================================================");
    
    process.exit(0);
}

runTest().catch(e => {
    console.error(e);
    process.exit(1);
});
