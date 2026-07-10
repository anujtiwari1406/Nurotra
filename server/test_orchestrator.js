require('dotenv').config();
const mongoose = require('mongoose');
const docsAgentService = require('./services/docsAgentService');

async function run() {
    console.log("Connecting to MongoDB...");
    await mongoose.connect(process.env.MONGO_URI);
    
    const user = { _id: new mongoose.Types.ObjectId() };
    const prompt = "Software Development Methodology";
    const taskData = {
        intentData: {
            output_format: 'ppt',
            topic: 'Software Development Methodology',
            client_context: 'Galgotias',
            is_vague: false,
            domainRules: null
        }
    };

    console.log("Starting orchestrator...");
    try {
        const result = await docsAgentService.executeTask(prompt, taskData, user, console.log);
        console.log("Result success:", result.success);
        if (result.document && result.document.pages) {
            console.log("\n--- GENERATED SLIDE TITLES ---");
            result.document.pages.forEach(p => console.log(`Slide ${p.slide_number}: [${p.layoutType}] ${p.title}`));
            
            console.log("\n--- AGENDA SLIDE CONTENT ---");
            const agenda = result.document.pages.find(p => p.layoutType === 'AGENDA');
            console.log(agenda ? agenda.structured_notes : "No Agenda Slide Found");

            console.log("\n--- SLIDE 4 CONTENT ---");
            const s4 = result.document.pages.find(p => p.slide_number === 4);
            console.log(JSON.stringify(s4, null, 2));
        }
    } catch (e) {
        console.error("ORCHESTRATOR FAILED:", e);
    }
    process.exit(0);
}
run();
