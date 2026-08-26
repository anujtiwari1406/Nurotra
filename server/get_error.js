const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: 'c:/Users/HP/Desktop/Nurotra/server/.env' });

const SystemExecutionLog = require('c:/Users/HP/Desktop/Nurotra/server/models/SystemExecutionLog');
const ActivityLog = require('c:/Users/HP/Desktop/Nurotra/server/models/ActivityLog');

async function run() {
    try {
        console.log("Connecting to MongoDB:", process.env.MONGO_URI);
        await mongoose.connect(process.env.MONGO_URI);
        console.log("Connected.");

        console.log("\n--- System Execution Logs ---");
        const execs = await SystemExecutionLog.find().sort({ timestamp: -1 }).limit(10).lean();
        for (const exec of execs) {
            console.log(`\nID: ${exec._id}`);
            console.log(`Agent: ${exec.agentType} | State: ${exec.state}`);
            console.log(`Narrative: ${exec.userNarrative}`);
            console.log(`System Log: ${exec.systemLog}`);
            console.log(`Steps:`, JSON.stringify(exec.steps, null, 2));
            console.log(`Metadata:`, JSON.stringify(exec.metadata, null, 2));
        }

        console.log("\n--- Activity Logs ---");
        const activities = await ActivityLog.find().sort({ timestamp: -1 }).limit(10).lean();
        for (const act of activities) {
            console.log(`\nID: ${act._id}`);
            console.log(`Action: ${act.action}`);
            console.log(`Details: ${act.details}`);
        }

    } catch (e) {
        console.error("Error running script:", e);
    } finally {
        await mongoose.disconnect();
    }
}

run();
