require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

async function seedData() {
    try {
        console.log("Connecting to MongoDB...");
        await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/nurotra');
        console.log("✅ Connected to MongoDB.");

        const User = require('./models/User');
        const InboxEmail = require('./models/InboxEmail');
        const CommMessage = require('./models/CommMessage');
        const TimeTask = require('./models/TimeTask');

        // Find or fallback to a default user
        let user = await User.findOne();
        if (!user) {
            console.log("No existing user found, creating a test user...");
            user = await User.create({
                name: "Test Professor",
                email: "professor@university.edu",
                password: "password123"
            });
        }

        const USER_ID = user._id;
        console.log(`👤 Operating for User: ${user.email} (${USER_ID})`);

        // 1. Seed InboxEmail (Urgent Email from Department Head)
        const emailMessageId = `nsf-grant-urgent-${Date.now()}`;
        await InboxEmail.deleteMany({ userId: USER_ID, subject: { $regex: /NSF Grant/i } });
        
        const urgentEmail = await InboxEmail.create({
            userId: USER_ID,
            gmailMessageId: emailMessageId,
            sender: "Department Head",
            senderEmail: "depthead@university.edu",
            subject: "URGENT: NSF Grant Proposal Deadline Moved Up",
            snippet: "The NSF Grant proposal deadline has been moved up to tomorrow morning. Please submit your draft.",
            receivedAt: new Date(),
            classification: {
                category: "real",
                priority: 95,
                summary: "NSF Grant deadline moved up to tomorrow.",
                requiredAction: "reply",
                urgency: "high"
            },
            autoHoldSent: true
        });
        console.log(`📩 Created InboxEmail record: "${urgentEmail.subject}"`);

        // 2. Seed CommMessage (Holding Reply Sent)
        await CommMessage.deleteMany({ userId: USER_ID, subject: { $regex: /Holding Reply/i } });
        const holdingReply = await CommMessage.create({
            userId: USER_ID,
            direction: "sent",
            platform: "email",
            subject: "Re: URGENT: NSF Grant Proposal Deadline Moved Up (Holding Reply)",
            body: "Hello Dept Head, I am working on the grant proposal draft right now and will send it over shortly.",
            recipientEmail: "depthead@university.edu",
            recipientName: "Department Head",
            status: "sent",
            sentAt: new Date()
        });
        console.log(`📤 Created CommMessage record: Holding Reply sent to Dept Head.`);

        // 3. Seed TimeTask (9:00 AM Deep Work Block to be canceled)
        const deepWorkDeadline = new Date();
        deepWorkDeadline.setHours(9, 0, 0, 0);

        await TimeTask.deleteMany({ userId: USER_ID, title: { $regex: /Deep Work/i } });
        const deepWorkTask = await TimeTask.create({
            userId: USER_ID,
            title: "Deep Work - Focus Block",
            description: "Scheduled focus time for research and grant writing.",
            status: "pending",
            deadline: deepWorkDeadline,
            estimatedDurationMinutes: 120,
            isDelegatable: true
        });
        console.log(`📅 Created TimeTask record: "Deep Work - Focus Block" at 9:00 AM.`);

        // 4. Create Mock Workspace Files on Disk
        const scratchDir = path.join(__dirname, 'scratch');
        const workspaceDir = path.join(__dirname, 'workspace');

        if (!fs.existsSync(scratchDir)) fs.mkdirSync(scratchDir, { recursive: true });
        if (!fs.existsSync(workspaceDir)) fs.mkdirSync(workspaceDir, { recursive: true });

        // CSV File
        const csvContent = `StudentID,StudyHours,TestScore,FocusLevel,Group
S001,4.5,88,High,Control
S002,2.0,65,Low,Control
S003,5.0,94,High,Treatment
S004,3.5,78,Medium,Treatment
S005,1.5,55,Low,Control
S006,4.0,85,High,Treatment
S007,4.8,92,High,Treatment
S008,2.5,70,Medium,Control
`;
        fs.writeFileSync(path.join(scratchDir, 'student_survey_v3.csv'), csvContent);
        fs.writeFileSync(path.join(workspaceDir, 'student_survey_v3.csv'), csvContent);
        console.log(`📊 Created CSV file: student_survey_v3.csv`);

        // Research Notes
        const notesContent = `# Behavioral Study Notes - NSF Grant Reference

## Objective
Investigate cognitive load and behavioral attention spans during digital learning sessions.

## Methodology Summary
- **Sample Size:** N=50 undergraduate students over 6 weeks.
- **Intervention:** Gamified micro-interviews vs passive lectures.
- **Metrics Collected:** Self-reported focus scores, study hours, pre/post test performance.

## Key Preliminary Findings
1. Strong positive correlation between dedicated study hours and test scores (r = 0.82).
2. Students in the Treatment group displayed higher focus retention during 50-minute lectures.
`;
        fs.writeFileSync(path.join(scratchDir, 'behavioral_study_notes.txt'), notesContent);
        fs.writeFileSync(path.join(workspaceDir, 'behavioral_study_notes.txt'), notesContent);
        console.log(`📝 Created Notes file: behavioral_study_notes.txt`);

        // Rubric File
        const rubricContent = `# Standard University Grant Proposal Rubric

## Evaluation Criteria
1. **Academic Tone & Rigor (30 pts):** Clear, objective, scholarly language without informal phrasing.
2. **Methodology & Data Transparency (30 pts):** Quantitative evidence supported by clear data distributions and visual charts.
3. **Budget & Feasibility (20 pts):** Feasible timeline and clear deliverable outcomes.
4. **Visual Clarity & Formatting (20 pts):** Legible diagrams, labeled axes, structured tables.
`;
        fs.writeFileSync(path.join(scratchDir, 'grant_rubric.md'), rubricContent);
        fs.writeFileSync(path.join(workspaceDir, 'grant_rubric.md'), rubricContent);
        console.log(`📋 Created Rubric file: grant_rubric.md`);

        console.log("\n=======================================================");
        console.log("🎉 SUCCESS! All metadata fed into MongoDB & Disk!");
        console.log("=======================================================");
        process.exit(0);

    } catch (err) {
        console.error("❌ Error seeding metadata:", err);
        process.exit(1);
    }
}

seedData();
