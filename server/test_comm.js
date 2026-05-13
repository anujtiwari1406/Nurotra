const communicationService = require('./services/communicationService');
const mongoose = require('mongoose');
require('dotenv').config({ path: './server/.env' });

async function run() {
    await mongoose.connect(process.env.MONGO_URI);
    const userId = "64f1b2c3e4d5a6b7c8d9e0f1"; // Mock user
    const prompt = "create a report on the topic of Government schemes in India AND EMAIL THAT REPORT TO nurotra435@gmail.com IN NEXT 4 MINUTES\n\n[DELIVERABLE CONTEXT]\nDocument ID: 64f1b2c3e4d5a6b7c8d9e0f1\nDocument Name: Report\nDownload Link: http://localhost:5000/api/workspace/download/64f1b2c3e4d5a6b7c8d9e0f1";
    
    try {
        const result = await communicationService.processMessage(userId, prompt, "email", [], {});
        console.log("RESULT:", JSON.stringify(result, null, 2));
    } catch (e) {
        console.error("ERROR:", e);
    }
    process.exit(0);
}
run();
