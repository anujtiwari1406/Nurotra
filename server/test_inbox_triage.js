/**
 * test_inbox_triage.js
 * 
 * Manual test script for the Email Triage + Background Digest system.
 * 
 * Usage:
 *   node server/test_inbox_triage.js
 * 
 * What it tests:
 *   1. Manual Gmail scrape for your user
 *   2. AI classification of fetched emails
 *   3. Digest generation and DB storage
 *   4. Lists stored InboxEmail and EmailDigestLog records
 */

const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const mongoose = require("mongoose");

async function main() {
    // ── 1. Connect to MongoDB ─────────────────────────────────────────────────
    console.log("\n🔌 Connecting to MongoDB...");
    await mongoose.connect(process.env.MONGO_URI || process.env.MONGODB_URI);
    console.log("✅ Connected\n");

    // ── 2. Find a user with Gmail connected ───────────────────────────────────
    const User = require("./models/User");
    const users = await User.find({
        gmailRefreshToken: { $exists: true, $ne: null, $ne: "" }
    }).select("_id name email gmailEmail").limit(5).lean();

    if (users.length === 0) {
        console.error("❌ No users with Gmail connected found.\n   Please connect Gmail in the Nurotra dashboard first.");
        process.exit(1);
    }

    console.log("👥 Users with Gmail connected:");
    users.forEach((u, i) => console.log(`   [${i}] ${u.name} (${u.email}) — ID: ${u._id}`));

    const TARGET_USER = users[0];
    const userId = TARGET_USER._id.toString();
    console.log(`\n🎯 Testing with: ${TARGET_USER.name} (${userId})\n`);

    // ── 3. Run a manual scrape ────────────────────────────────────────────────
    console.log("📡 Step 1: Fetching emails from Gmail...");
    const EmailAdapter = require("./services/communication/adapters/EmailAdapter");
    const adapter = new EmailAdapter();

    let rawEmails = [];
    try {
        rawEmails = await adapter.readMessages(userId, { maxResults: 15 });
        console.log(`   Fetched ${rawEmails.length} emails from Gmail`);
        if (rawEmails.length > 0) {
            console.log("   First email:", {
                gmailMessageId: rawEmails[0].gmailMessageId,
                sender: rawEmails[0].sender,
                subject: rawEmails[0].subject?.substring(0, 60)
            });
        }
    } catch (err) {
        console.error("   ❌ Gmail fetch failed:", err.message);
        console.log("   Skipping scrape step, checking DB for existing records instead.");
    }

    // ── 4. Classify and store ─────────────────────────────────────────────────
    if (rawEmails.length > 0) {
        console.log("\n🤖 Step 2: Classifying emails with AI...");
        const emailTriageService = require("./services/emailTriageService");
        try {
            const saved = await emailTriageService.classifyAndStore(userId, rawEmails);
            console.log(`   ✅ ${saved.length} new emails classified and stored`);
        } catch (err) {
            console.error("   ❌ Classification failed:", err.message);
        }
    }

    // ── 5. Show stored InboxEmails ────────────────────────────────────────────
    console.log("\n📬 Step 3: Reading stored InboxEmails from MongoDB...");
    const InboxEmail = require("./models/InboxEmail");
    const stored = await InboxEmail.find({ userId })
        .sort({ receivedAt: -1 })
        .limit(10)
        .lean();

    if (stored.length === 0) {
        console.log("   No InboxEmail records found yet.");
    } else {
        console.log(`   Found ${stored.length} stored emails:\n`);
        stored.forEach((e, i) => {
            const category = e.classification?.category || "?";
            const priority = e.classification?.priority || 0;
            const urgency = e.classification?.urgency || "none";
            const emoji = category === "real" ? "🔴" : category === "newsletter" ? "📰" : "🔔";
            console.log(`   ${emoji} [${i + 1}] ${category.toUpperCase()} (P:${priority}, ${urgency})`);
            console.log(`       From: ${e.sender} <${e.senderEmail}>`);
            console.log(`       Subject: ${e.subject}`);
            if (e.classification?.summary) {
                console.log(`       AI Summary: ${e.classification.summary}`);
            }
            console.log();
        });

        const realCount = stored.filter(e => e.classification?.category === "real").length;
        const noiseCount = stored.length - realCount;
        console.log(`   📊 ${realCount} real, ${noiseCount} noise (from last 10 stored)`);
    }

    // ── 6. Trigger a test digest ──────────────────────────────────────────────
    console.log("\n📊 Step 4: Triggering a test digest...");
    const EmailDigestLog = require("./models/EmailDigestLog");
    const now = new Date();
    const dateStr = now.toISOString().split("T")[0] + "_test_" + Date.now(); // unique key for test

    const worker = require("./services/emailDigestWorkerService");
    try {
        await worker.sendDigestToUser(
            userId,
            { slot: 1, label: "Morning", utcHour: 2, utcMinute: 30 },
            dateStr,
            now
        );
        console.log("   ✅ Test digest generated");
    } catch (err) {
        console.error("   ❌ Digest generation failed:", err.message);
    }

    // ── 7. Show digest logs ───────────────────────────────────────────────────
    console.log("\n📋 Step 5: Recent EmailDigestLogs:");
    const digests = await EmailDigestLog.find({ userId })
        .sort({ deliveredAt: -1 })
        .limit(5)
        .lean();

    if (digests.length === 0) {
        console.log("   No digest logs yet.");
    } else {
        digests.forEach((d, i) => {
            const slots = ["", "Morning", "Afternoon", "Evening"];
            console.log(`   [${i + 1}] ${slots[d.digestSlot] || "?"} digest — ${d.digestDate}`);
            console.log(`       Real: ${d.realEmailCount} | Filtered: ${d.filteredCount} | Socket: ${d.socketDelivered}`);
            if (d.summaryText) {
                console.log(`       Summary: "${d.summaryText.substring(0, 100)}..."`);
            }
        });
    }

    console.log("\n✅ All tests complete!\n");
    console.log("📌 How to test the REST endpoints:");
    console.log("   GET  http://localhost:5000/api/communication/inbox            (requires Bearer token)");
    console.log("   POST http://localhost:5000/api/communication/inbox/scrape     (requires Bearer token)");
    console.log("   POST http://localhost:5000/api/communication/inbox/digest/test (requires Bearer token)");
    console.log("   GET  http://localhost:5000/api/communication/inbox/digest     (requires Bearer token)\n");

    await mongoose.disconnect();
}

main().catch(err => {
    console.error("\n💥 Fatal error:", err);
    process.exit(1);
});
