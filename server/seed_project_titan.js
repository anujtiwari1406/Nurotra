require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

async function seedProjectTitan() {
    try {
        console.log("Connecting to MongoDB...");
        await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/nurotra');
        console.log("✅ Connected to MongoDB.");

        const User = require('./models/User');
        const InboxEmail = require('./models/InboxEmail');

        let user = await User.findOne();
        if (!user) {
            user = await User.create({
                name: "Test User",
                email: "user@example.com",
                password: "password123"
            });
        }
        const USER_ID = user._id;

        // Clean previous Project Titan entries
        await InboxEmail.deleteMany({ userId: USER_ID, subject: { $regex: /Project Titan/i } });

        // 1. Seed Slack Channel Message (Slack Integration Data)
        await InboxEmail.create({
            userId: USER_ID,
            gmailMessageId: `slack-titan-${Date.now()}`,
            sender: "Lead Hardware Engineer (Slack #project-titan)",
            senderEmail: "hardware-lead@techcorp.com",
            subject: "Slack Update: Project Titan AI Surveillance Hardware Specs",
            snippet: "Slack Summary from #project-titan: Hardware testing complete. Battery life reached 18 hours. 4K Thermal sensors fully calibrated with 99.4% detection accuracy.",
            receivedAt: new Date(),
            classification: {
                category: "real",
                priority: 95,
                summary: "Slack hardware test results: 18h battery, 4K thermal sensors, 99.4% accuracy.",
                requiredAction: "none",
                urgency: "high"
            }
        });

        // 2. Seed Gmail Email Thread (Gmail Integration Data)
        await InboxEmail.create({
            userId: USER_ID,
            gmailMessageId: `email-titan-${Date.now()}`,
            sender: "VP of Product",
            senderEmail: "vp-product@techcorp.com",
            subject: "Gmail Update: Project Titan Commercial Launch Timeline & Pricing",
            snippet: "Gmail Thread: The commercial release for Project Titan is scheduled for November 15. Initial tier pricing is set at $12,500/unit with enterprise subscription model.",
            receivedAt: new Date(),
            classification: {
                category: "real",
                priority: 90,
                summary: "Gmail release date: Nov 15. Tier 1 pricing: $12,500 per unit + enterprise sub.",
                requiredAction: "none",
                urgency: "medium"
            }
        });

        console.log("📩 Seeded Slack & Gmail data into MongoDB for Project Titan!");

        // Also write local workspace file
        const workspaceDir = path.join(__dirname, 'workspace');
        if (!fs.existsSync(workspaceDir)) fs.mkdirSync(workspaceDir, { recursive: true });

        const titanNotes = `# Project Titan - Confidential Executive Brief
- Product: AI Security & Thermal Surveillance System
- Battery Life: 18 hours continuous operation
- Thermal Accuracy: 99.4% target detection
- Launch Date: November 15
- Pricing: $12,500/unit enterprise tier
`;
        fs.writeFileSync(path.join(workspaceDir, 'project_titan_notes.txt'), titanNotes);
        console.log("📝 Created project_titan_notes.txt in workspace.");

        console.log("\n=======================================================");
        console.log("🎉 Project Titan Metadata Seeded Successfully!");
        console.log("=======================================================");
        process.exit(0);

    } catch (err) {
        console.error("❌ Error seeding Project Titan data:", err);
        process.exit(1);
    }
}

seedProjectTitan();
