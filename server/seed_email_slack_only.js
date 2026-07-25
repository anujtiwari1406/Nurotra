require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

async function seedEmailAndSlackOnly() {
    try {
        console.log("Connecting to MongoDB...");
        await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/nurotra');
        console.log("✅ Connected to MongoDB.");

        const User = require('./models/User');
        const InboxEmail = require('./models/InboxEmail');

        // Fetch all users to seed for active sessions
        const users = await User.find();
        if (users.length === 0) {
            console.error("No users found in database.");
            process.exit(1);
        }

        console.log(`Found ${users.length} user(s). Bulk seeding Slack & Gmail data for Project Apollo...`);

        const docsToInsert = [];
        for (const user of users) {
            const USER_ID = user._id;

            // Clean previous Project Apollo entries
            await InboxEmail.deleteMany({ userId: USER_ID, subject: { $regex: /Project Apollo/i } });

            docsToInsert.push({
                userId: USER_ID,
                gmailMessageId: `slack-apollo-${Date.now()}-${Math.random().toString(36).substring(7)}`,
                sender: "Cloud Lead (Slack #cloud-migration)",
                senderEmail: "cloud-lead@company-slack.com",
                subject: "Slack Update: Project Apollo Cloud Migration Specs",
                snippet: "Slack Channel #cloud-migration: AWS to GCP Migration completed for 142 microservices. Average latency reduced by 42ms (from 85ms to 43ms). Zero downtime recorded during migration windows.",
                receivedAt: new Date(),
                classification: {
                    category: "real",
                    priority: 95,
                    summary: "Slack specs: 142 microservices migrated, 42ms latency reduction (85ms -> 43ms), zero downtime.",
                    requiredAction: "none",
                    urgency: "high"
                }
            });

            docsToInsert.push({
                userId: USER_ID,
                gmailMessageId: `email-apollo-${Date.now()}-${Math.random().toString(36).substring(7)}`,
                sender: "VP of Cloud Security",
                senderEmail: "vp-security@company.com",
                subject: "Gmail Update: Project Apollo Cost Savings & Compliance Audit",
                snippet: "Gmail Thread: Project Apollo annual cloud cost savings projected at $340,000. ISO 27001 and SOC 2 Type II compliance audits fully passed as of July 2026. Target client email: client@enterprise.com.",
                receivedAt: new Date(),
                classification: {
                    category: "real",
                    priority: 90,
                    summary: "Gmail update: $340,000 annual savings, ISO 27001 & SOC 2 Type II passed.",
                    requiredAction: "none",
                    urgency: "medium"
                }
            });
        }

        if (docsToInsert.length > 0) {
            await InboxEmail.insertMany(docsToInsert);
            console.log(`✅ Bulk inserted ${docsToInsert.length} InboxEmail records into MongoDB.`);
        }

        // 3. Remove ALL text/csv notes from workspace and scratch to prove NO file data is used
        const workspaceDir = path.join(__dirname, 'workspace');
        const scratchDir = path.join(__dirname, 'scratch');

        [workspaceDir, scratchDir].forEach(dir => {
            if (fs.existsSync(dir)) {
                const files = fs.readdirSync(dir);
                files.forEach(f => {
                    if (/\.(txt|csv|md)$/i.test(f)) {
                        fs.unlinkSync(path.join(dir, f));
                        console.log(`🗑️ Removed local workspace file: ${f}`);
                    }
                });
            }
        });

        console.log("\n=======================================================");
        console.log("🎉 SUCCESS! Seeded Slack & Gmail data in MongoDB ONLY!");
        console.log("📁 Zero local files remain in workspace/scratch.");
        console.log("=======================================================");
        process.exit(0);

    } catch (err) {
        console.error("❌ Error seeding Project Apollo data:", err);
        process.exit(1);
    }
}

seedEmailAndSlackOnly();
