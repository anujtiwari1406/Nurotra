const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
require('dotenv').config({ path: path.join(__dirname, '../../server/.env') });
require('dotenv').config();

const User = require('../models/User');
const Command = require('../models/Command');
const Session = require('../models/Session');
const ActivityLog = require('../models/ActivityLog');
const SystemExecutionLog = require('../models/SystemExecutionLog');
const Feedback = require('../models/Feedback');

async function seedAnalyticsData() {
    try {
        const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/nurotra';
        console.log(`Connecting to MongoDB at: ${mongoUri}...`);
        await mongoose.connect(mongoUri);

        const adminUser = await User.findOne({ role: 'admin' }) || await User.findOne();
        if (!adminUser) {
            console.error("No user found in DB. Please create a user first.");
            process.exit(1);
        }

        const userId = adminUser._id;
        console.log(`Seeding analytics data attached to user: ${adminUser.email} (${userId})...`);

        const now = new Date();
        const daysAgo = (d) => new Date(now.getTime() - d * 86400000);

        // 1. Seed Users & Organizations
        console.log("Seeding sample users and organizations...");
        await User.updateMany(
            { _id: userId },
            { 
                $set: { 
                    userType: "professor", 
                    organization: { name: "Stanford University", type: "university" },
                    nurotraLifecycle: "power_user"
                } 
            }
        );

        // 2. Seed Commands
        console.log("Seeding Commands...");
        await Command.deleteMany({ userId });
        const commands = await Command.insertMany([
            { userId, sessionId: "sess_101", originalText: "Generate research paper summary on Quantum Computing", commandText: "Generate research paper summary on Quantum Computing", status: "completed", submittedAt: daysAgo(2) },
            { userId, sessionId: "sess_102", originalText: "Schedule team meeting for grant review", commandText: "Schedule team meeting for grant review", status: "completed", submittedAt: daysAgo(5) },
            { userId, sessionId: "sess_103", originalText: "Extract email data and send status report", commandText: "Extract email data and send status report", status: "completed", submittedAt: daysAgo(8) },
            { userId, sessionId: "sess_104", originalText: "Scrape job application portal and auto-fill forms", commandText: "Scrape job application portal and auto-fill forms", status: "completed", submittedAt: daysAgo(12) }
        ]);

        // 3. Seed SystemExecutionLogs (Workflows, Agents, Multi-Agent Coordination)
        console.log("Seeding SystemExecutionLogs...");
        await SystemExecutionLog.deleteMany({ userId });
        await SystemExecutionLog.insertMany([
            {
                userId,
                sessionId: "sess_101",
                commandId: commands[0]._id,
                workflowId: "wf_quantum_doc",
                state: "Completed",
                agentType: "Orchestrator",
                isMultiAgent: true,
                agentsInvolved: ["DocsAgent", "ActionAgent"],
                agentHandoffs: [{ from: "DocsAgent", to: "ActionAgent", at: daysAgo(2) }],
                durationMs: 4500,
                timeSavedEstimate: 1800000, // 30 mins
                timeSavedManualMs: 2400000,
                timeSavedMethod: "agent_heuristic",
                outputGenerated: true,
                outputViewed: true,
                timestamp: daysAgo(2),
                steps: [
                    { label: "Analyze PDF", status: "completed", retryCount: 0 },
                    { label: "Extract Summary", status: "completed", retryCount: 0 }
                ]
            },
            {
                userId,
                sessionId: "sess_102",
                commandId: commands[1]._id,
                workflowId: "wf_grant_meeting",
                state: "Completed",
                agentType: "TimeAgent",
                isMultiAgent: true,
                agentsInvolved: ["TimeAgent", "CommAgent"],
                agentHandoffs: [{ from: "TimeAgent", to: "CommAgent", at: daysAgo(5) }],
                durationMs: 3200,
                timeSavedEstimate: 1200000, // 20 mins
                timeSavedManualMs: 1800000,
                timeSavedMethod: "category_average",
                outputGenerated: true,
                outputViewed: true,
                timestamp: daysAgo(5),
                steps: [
                    { label: "Find Free Slots", status: "completed", retryCount: 0 },
                    { label: "Send Invites", status: "completed", retryCount: 0 }
                ]
            },
            {
                userId,
                sessionId: "sess_103",
                commandId: commands[2]._id,
                workflowId: "wf_email_triage",
                state: "Completed",
                agentType: "CommAgent",
                isMultiAgent: false,
                agentsInvolved: ["CommAgent"],
                durationMs: 2100,
                timeSavedEstimate: 900000, // 15 mins
                timeSavedManualMs: 1200000,
                timeSavedMethod: "agent_heuristic",
                outputGenerated: true,
                outputViewed: true,
                timestamp: daysAgo(8),
                steps: [
                    { label: "Parse Inbox", status: "completed", retryCount: 0 }
                ]
            },
            {
                userId,
                sessionId: "sess_104",
                commandId: commands[3]._id,
                workflowId: "wf_job_scrape",
                state: "Failed",
                agentType: "ActionAgent",
                isMultiAgent: true,
                agentsInvolved: ["ActionAgent", "DocsAgent"],
                durationMs: 8000,
                timeSavedEstimate: 0,
                timestamp: daysAgo(12),
                steps: [
                    { label: "Connect to Portal", status: "failed", message: "CAPTCHA Blocked Request", retryCount: 2, methodSwitched: true }
                ]
            }
        ]);

        // 4. Seed ActivityLogs (Events & Features)
        console.log("Seeding ActivityLogs...");
        await ActivityLog.deleteMany({ userId });
        await ActivityLog.insertMany([
            { userId, eventType: "command_submitted", timestamp: daysAgo(2), metadata: { featureName: "doc_summarize" } },
            { userId, eventType: "feature_used", timestamp: daysAgo(2), metadata: { featureName: "doc_summarize" } },
            { userId, eventType: "output_viewed", timestamp: daysAgo(2), metadata: { featureName: "doc_summarize" } },
            { userId, eventType: "command_submitted", timestamp: daysAgo(5), metadata: { featureName: "time_scheduling" } },
            { userId, eventType: "feature_used", timestamp: daysAgo(5), metadata: { featureName: "time_scheduling" } },
            { userId, eventType: "output_viewed", timestamp: daysAgo(5), metadata: { featureName: "time_scheduling" } },
            { userId, eventType: "command_submitted", timestamp: daysAgo(8), metadata: { featureName: "comm_email_analysis" } },
            { userId, eventType: "feature_used", timestamp: daysAgo(8), metadata: { featureName: "comm_email_analysis" } },
            { userId, eventType: "command_submitted", timestamp: daysAgo(12), metadata: { featureName: "action_web_scraping" } },
            { userId, eventType: "feature_used", timestamp: daysAgo(12), metadata: { featureName: "action_web_scraping" } }
        ]);

        // 5. Seed Feedback & Ratings
        console.log("Seeding Feedback...");
        await Feedback.deleteMany({ userId });
        await Feedback.insertMany([
            { userId, agentType: "DocsAgent", feature: "doc_summarize", rating: 5, feedbackText: "Extremely helpful paper summary!", tags: ["accurate", "fast"], submittedAt: daysAgo(2) },
            { userId, agentType: "TimeAgent", feature: "time_scheduling", rating: 5, feedbackText: "Saved me 30 minutes of calendar checking.", tags: ["time_saver"], submittedAt: daysAgo(5) },
            { userId, agentType: "CommAgent", feature: "comm_email_analysis", rating: 4, feedbackText: "Good extraction, but missed one recipient.", tags: ["minor_issue"], submittedAt: daysAgo(8) },
            { userId, agentType: "ActionAgent", feature: "action_web_scraping", rating: 1, feedbackText: "Failed to bypass site security.", tags: ["failed_execution"], submittedAt: daysAgo(12) }
        ]);

        console.log("\n✅ ALL SAMPLE ANALYTICS DATA SEEDED SUCCESSFULLY!");

    } catch (err) {
        console.error("\n❌ SEEDING ERROR:", err);
    } finally {
        await mongoose.disconnect();
        process.exit(0);
    }
}

seedAnalyticsData();
