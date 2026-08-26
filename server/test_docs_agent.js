require('dotenv').config();
const mongoose = require('mongoose');
const docsAgentService = require('./services/docsAgentService');

async function testExecuteTask() {
    console.log("Connecting to MongoDB...");
    await mongoose.connect('mongodb+srv://nurotra435_db_user:Mr9RsL5eIu12GjSm@nurotra-cluster.o3narnr.mongodb.net/?retryWrites=true&w=majority&appName=Nurotra-Cluster');
    
    // We mock a user
    const user = { _id: new mongoose.Types.ObjectId(), name: "Test User" };
    
    // Mock the exact input the user provided
    const activePrompt = "Create DOCX on Corn vs Wheat Production in 2023.";
    const taskData = {
        prompt: activePrompt,
        intentData: {
            output_format: 'docx',
            topic: 'Corn vs Wheat Production in 2023'
        },
        // simulate that we have an image
        files: [
            {
                originalname: "test.png",
                mimetype: "image/png",
                buffer: Buffer.from("fake_image_data")
            }
        ]
    };
    
    console.log("Running docsAgentService.executeTask...");
    try {
        const result = await docsAgentService.executeTask(activePrompt, taskData, user);
        console.log("SUCCESS:", result);
    } catch (e) {
        console.error("\n================= CAUGHT EXCEPTION =================");
        console.error(e.message);
        console.error(e.stack);
        console.error("====================================================\n");
    }
    
    process.exit(0);
}

testExecuteTask().catch(console.error);
