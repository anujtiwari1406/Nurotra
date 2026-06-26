import dotenv from "dotenv";
import { createRequire } from "module";
dotenv.config();

const require = createRequire(import.meta.url);
const SMSAdapter = require("./services/communication/adapters/SMSAdapter.js");

// ─── CHANGE THIS to your own verified number for the test ───────────────────
const TEST_TO_NUMBER = "+919559324169";
// ────────────────────────────────────────────────────────────────────────────

async function runTest() {
    console.log("\n📟 Testing SMSAdapter (Twilio)...\n");
    console.log(`  Account SID : ${process.env.TWILIO_ACCOUNT_SID}`);
    console.log(`  From Number : ${process.env.TWILIO_FROM_NUMBER}`);
    console.log(`  To Number   : ${TEST_TO_NUMBER}\n`);

    if (TEST_TO_NUMBER.includes("XXXXXXXXXX")) {
        console.error("❌ Please set TEST_TO_NUMBER in test_sms.js before running.");
        process.exit(1);
    }

    const adapter = new SMSAdapter();

    try {
        const result = await adapter.sendMessage("test-user", {
            recipients: [TEST_TO_NUMBER],
            body: "Hello from Nurotra! 🚀 SMS via Twilio is working correctly."
        });

        console.log("✅ Result:", JSON.stringify(result, null, 2));
    } catch (err) {
        console.error("❌ Error:", err.message);
    }
}

runTest();
