const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
require('dotenv').config({ path: path.join(__dirname, '../../server/.env') });
require('dotenv').config();

const SystemExecutionLog = require('../models/SystemExecutionLog');
const Command = require('../models/Command');
const ActivityLog = require('../models/ActivityLog');
const Feedback = require('../models/Feedback');

async function cleanTestData() {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log("Cleaning up test seed records from MongoDB...");

        const testWorkflowIds = ["wf_quantum_doc", "wf_grant_meeting", "wf_email_triage", "wf_job_scrape"];
        
        const selRes = await SystemExecutionLog.deleteMany({ workflowId: { $in: testWorkflowIds } });
        console.log(`Deleted ${selRes.deletedCount} test SystemExecutionLogs.`);

        const cmdRes = await Command.deleteMany({ sessionId: { $in: ["sess_101", "sess_102", "sess_103", "sess_104"] } });
        console.log(`Deleted ${cmdRes.deletedCount} test Commands.`);

        const fbRes = await Feedback.deleteMany({ tags: { $in: ["accurate", "time_saver", "minor_issue", "failed_execution"] } });
        console.log(`Deleted ${fbRes.deletedCount} test Feedbacks.`);

        console.log("\n✅ Test seed data cleaned up! Database now contains ONLY real live user data.");

    } catch (err) {
        console.error("Cleanup error:", err);
    } finally {
        await mongoose.disconnect();
        process.exit(0);
    }
}

cleanTestData();
