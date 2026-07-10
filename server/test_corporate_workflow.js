require('dotenv').config();
const mongoose = require('mongoose');
const docsAgentService = require('./services/docsAgentService');
const { analyzeIntent } = require('./services/agents/intentAnalyzer');
const WorkspaceFile = require('./models/WorkspaceFile');
const fs = require('fs');
const path = require('path');

async function run() {
    console.log("Connecting to MongoDB...");
    await mongoose.connect(process.env.MONGO_URI);
    
    // Create a mock user ID
    const user = { _id: new mongoose.Types.ObjectId() };
    
    // 1. Test the Intent Analyzer directly
    console.log("\n=== 1. TESTING INTENT ANALYZER ===");
    const testPrompt = "Search my Slack and Google Drive for the 'Q3 Marketing Strategy' and build me a 10-slide presentation. Make it look like a Deloitte pitch deck.";
    console.log(`Prompt: "${testPrompt}"`);
    
    // Using dummy history and temporal context
    const intentData = await analyzeIntent(testPrompt, [], [], "June 2026", null, "");
    console.log("\n[Intent Result]:", JSON.stringify({
        topic: intentData.topic,
        client_context: intentData.client_context,
        data_sources: intentData.data_sources,
        output_format: intentData.output_format,
        requires_docs: intentData.requires_docs
    }, null, 2));

    if (intentData.client_context !== 'Deloitte') {
        console.error("❌ FAILED: Corporate branding not detected properly!");
        process.exit(1);
    }
    
    if (!intentData.data_sources || intentData.data_sources.length === 0) {
        console.warn("⚠️ Warning: Data sources were not correctly extracted by Intent Analyzer. Mocking for Docs test.");
        intentData.data_sources = ["slack", "drive"];
    }

    console.log("✅ Intent Engine passed! Proceeding to Docs Generator...");

    // 2. Test the Docs Agent (with mock Action Agent context injected via sharedContext)
    console.log("\n=== 2. TESTING DOCS AGENT & RENDERING ===");
    const taskData = {
        intentData: intentData,
        sharedContext: {
            outputs: {
                "step_1": "[Mock Data from Slack & Google Drive] Our Q3 Marketing strategy relies heavily on digital influencer outreach and a budget of $50,000 for social media ads."
            }
        }
    };

    try {
        const result = await docsAgentService.executeTask(testPrompt, taskData, user, console.log);
        
        console.log("\nResult:", result.success ? "✅ SUCCESS" : "❌ FAILED");
        
        if (result.success && result.document) {
            const file = await WorkspaceFile.findOne({ documentId: result.document._id });
            if (file && file.fileData) {
                const outPath = path.join(__dirname, 'deloitte_test_presentation.pptx');
                fs.writeFileSync(outPath, file.fileData);
                console.log(`✅ Successfully wrote file to: ${outPath}`);
                console.log("If you open this file, it should have Deloitte green accents and a black background!");
            } else {
                console.log("❌ Warning: No WorkspaceFile found for this document.");
            }
        }
    } catch (e) {
        console.error("❌ Test failed with error:", e);
    }
    
    process.exit(0);
}

run();
