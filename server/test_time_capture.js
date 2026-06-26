require('dotenv').config();
const mongoose = require('mongoose');
const timeAgentService = require('./services/timeAgentService');
const User = require('./models/User');

async function runTest() {
    console.log("==========================================");
    console.log("🧪 NUROTRA TIME AGENT: CAPTURE TEST");
    console.log("==========================================\n");

    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log("✅ Database Connected\n");

        const user = await User.findOne();
        if (!user) {
            console.log("❌ No user found in DB.");
            process.exit(1);
        }

        console.log("--- TEST CASE 1: TASK WITHOUT DEADLINE ---");
        const prompt1 = "I need to review the Q3 Marketing Budget and approve it.";
        console.log(`👤 User: "${prompt1}"`);
        const res1 = await timeAgentService.processUserPrompt(user._id, prompt1);
        console.log("🤖 Time Agent Response:");
        console.log(res1);
        console.log("\n------------------------------------------\n");

        console.log("--- TEST CASE 2: TASK WITH DEADLINE ---");
        const prompt2 = "I need to review the Q3 Marketing Budget by tomorrow at 5 PM.";
        console.log(`👤 User: "${prompt2}"`);
        const res2 = await timeAgentService.processUserPrompt(user._id, prompt2);
        console.log("🤖 Time Agent Response:");
        console.log(res2.message);
        console.log("\n📦 Database Object Created:");
        console.log(res2.timeTask);
        console.log("\n------------------------------------------\n");

        console.log("--- TEST CASE 3: NON-TASK CONVERSATION ---");
        const prompt3 = "Who is the CEO of OpenAI?";
        console.log(`👤 User: "${prompt3}"`);
        const res3 = await timeAgentService.processUserPrompt(user._id, prompt3);
        console.log("🤖 Time Agent Response:");
        console.log(res3);
        console.log("\n==========================================");

        process.exit(0);

    } catch (error) {
        console.error("Test failed:", error);
        process.exit(1);
    }
}

runTest();
