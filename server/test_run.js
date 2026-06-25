require('dotenv').config();
const mongoose = require('mongoose');
const docsAgentService = require('./services/docsAgentService');
const WorkspaceFile = require('./models/WorkspaceFile');
const fs = require('fs');
const path = require('path');

async function run() {
    console.log("Connecting to MongoDB...");
    await mongoose.connect(process.env.MONGO_URI);
    
    // Create a mock user ID
    const user = { _id: new mongoose.Types.ObjectId() };
    
    const prompt = "Explain the 5 stages of the Machine Learning lifecycle. Focus heavily on analogies and real-world examples.";
    const taskData = {
        intentData: {
            output_format: 'ppt',
            academic_level: 'university',
            topic: 'Machine Learning Lifecycle',
            slides: 6
        }
    };

    console.log("Starting docsAgentService task...");
    
    try {
        const result = await docsAgentService.executeTask(prompt, taskData, user, console.log);
        
        console.log("Result:", result.success ? "SUCCESS" : "FAILED");
        
        if (result.success && result.document) {
            const file = await WorkspaceFile.findOne({ documentId: result.document._id });
            if (file && file.fileData) {
                const outPath = path.join(__dirname, 'test_output_7.pptx');
                fs.writeFileSync(outPath, file.fileData);
                console.log("Successfully wrote test_output_7.pptx!");
            } else {
                console.log("Warning: No WorkspaceFile found for this document.");
            }
        }
    } catch (e) {
        console.error("Test failed with error:", e);
    }
    
    process.exit(0);
}

run();
