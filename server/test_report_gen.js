require('dotenv').config();
const mongoose = require('mongoose');
const intentAnalyzer = require('./services/agents/intentAnalyzer');
const docsAgentService = require('./services/docsAgentService');
const WorkspaceFile = require('./models/WorkspaceFile');
const fs = require('fs');
const path = require('path');

async function run() {
    console.log("Connecting to MongoDB...");
    await mongoose.connect(process.env.MONGO_URI);
    
    // Create a mock user ID
    const user = { _id: new mongoose.Types.ObjectId() };
    
    const prompt = "create a report on the topic of terrorism and indian Muslims";

    console.log("\n[1] Testing Intent Analyzer...");
    const intentData = await intentAnalyzer.analyzeIntent(prompt, [], [], "Now", null, "");
    
    console.log("Intent Data:", JSON.stringify(intentData, null, 2));
    
    if (intentData.is_vague) {
        console.error("TEST FAILED: Intent analyzer still marked it as vague!");
        process.exit(1);
    }
    
    console.log("\n[2] Testing Docs Agent Service (Report Generation)...");
    const taskData = { intentData };
    
    try {
        const result = await docsAgentService.executeTask(prompt, taskData, user, console.log);
        
        console.log("\nResult Success:", result.success ? "SUCCESS" : "FAILED");
        
        if (result.success && result.document) {
            // Log the raw structure to verify tables and images are present
            const sections = result.document.rawStructure?.sections || result.document.rawStructure?.slides || [];
            
            let hasTable = false;
            let hasImage = false;
            
            sections.forEach((sec, idx) => {
                if (sec.table || (sec.blocks && sec.blocks.some(b => b.type === 'table'))) hasTable = true;
                if (sec.image_url || (sec.blocks && sec.blocks.some(b => b.type === 'image'))) hasImage = true;
            });
            
            console.log(`\nVerification:`);
            console.log(`- Contains Table: ${hasTable ? 'YES ✅' : 'NO ❌'}`);
            console.log(`- Contains Image: ${hasImage ? 'YES ✅' : 'NO ❌'}`);
            
            const file = await WorkspaceFile.findOne({ documentId: result.document._id });
            if (file && file.fileData) {
                const outPath = path.join(__dirname, 'test_report_output.docx');
                fs.writeFileSync(outPath, file.fileData);
                console.log(`\nSuccessfully wrote ${outPath}!`);
            } else {
                console.log("\nWarning: No WorkspaceFile found for this document.");
            }
        }
    } catch (e) {
        console.error("Test failed with error:", e);
    }
    
    process.exit(0);
}

run();
