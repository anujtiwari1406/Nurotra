require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

async function seedClientWorkflowData() {
    try {
        console.log("Connecting to MongoDB...");
        await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/nurotra');
        console.log("✅ Connected to MongoDB.");

        const User = require('./models/User');
        const InboxEmail = require('./models/InboxEmail');
        const CommMessage = require('./models/CommMessage');

        let user = await User.findOne();
        if (!user) {
            user = await User.create({
                name: "Test User",
                email: "user@example.com",
                password: "password123"
            });
        }
        const USER_ID = user._id;

        // Seed reference emails from Gmail / Slack in InboxEmail
        await InboxEmail.deleteMany({ userId: USER_ID, subject: { $regex: /Q3 Marketing Strategy|Client Feedback/i } });
        
        await InboxEmail.create({
            userId: USER_ID,
            gmailMessageId: `slack-sync-${Date.now()}-1`,
            sender: "Marketing Director (Slack Channel #marketing)",
            senderEmail: "marketing@company.com",
            subject: "Q3 Marketing Strategy - Target Audiences & Budget",
            snippet: "Our Q3 campaign budget is $75,000. Primary focus: Digital Influencer Outreach and LinkedIn B2B Ad Campaign. Goal: 30% increase in leads.",
            receivedAt: new Date(),
            classification: { category: "real", priority: 90, summary: "Q3 Marketing budget & strategy highlights.", requiredAction: "none", urgency: "medium" }
        });

        await InboxEmail.create({
            userId: USER_ID,
            gmailMessageId: `email-sync-${Date.now()}-2`,
            sender: "Client Operations Team",
            senderEmail: "client@acmecorp.com",
            subject: "Client Feedback on Q2 Deliverables & Requirements for Q3",
            snippet: "Acme Corp wants the Q3 report to emphasize ROI metrics, conversion funnels, and executive summary recommendations.",
            receivedAt: new Date(),
            classification: { category: "real", priority: 85, summary: "Client requirements for Q3 report.", requiredAction: "none", urgency: "medium" }
        });

        console.log("📩 Seeded reference Slack & Gmail messages into database.");

        // Also create a local reference file in workspace
        const workspaceDir = path.join(__dirname, 'workspace');
        if (!fs.existsSync(workspaceDir)) fs.mkdirSync(workspaceDir, { recursive: true });

        const refContent = `# Q3 Marketing & Client Reference Data
- Budget: $75,000
- Channels: LinkedIn Ads, Influencer Outreach
- Target Client: Acme Corp (client@acmecorp.com)
- Focus Metrics: ROI, Lead Conversion Funnel, Executive Recommendations
`;
        fs.writeFileSync(path.join(workspaceDir, 'q3_marketing_notes.txt'), refContent);
        console.log("📝 Seeded q3_marketing_notes.txt into workspace.");

        console.log("\n=======================================================");
        console.log("🎉 Client Report Workflow Data Seeded Successfully!");
        console.log("=======================================================");
        process.exit(0);

    } catch (err) {
        console.error("❌ Error seeding data:", err);
        process.exit(1);
    }
}

seedClientWorkflowData();
