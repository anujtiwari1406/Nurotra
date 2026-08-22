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

async function checkMongoData() {
    try {
        const mongoUri = process.env.MONGO_URI;
        console.log(`Connecting to MongoDB Atlas...`);
        await mongoose.connect(mongoUri);

        console.log("\n=== MONGO DATABASE COLLECTION COUNTS ===");
        const userCount = await User.countDocuments();
        const commandCount = await Command.countDocuments();
        const sessionCount = await Session.countDocuments();
        const activityCount = await ActivityLog.countDocuments();
        const executionCount = await SystemExecutionLog.countDocuments();
        const feedbackCount = await Feedback.countDocuments();

        console.log(`- Users: ${userCount}`);
        console.log(`- Commands: ${commandCount}`);
        console.log(`- Sessions: ${sessionCount}`);
        console.log(`- ActivityLogs: ${activityCount}`);
        console.log(`- SystemExecutionLogs: ${executionCount}`);
        console.log(`- Feedbacks: ${feedbackCount}`);

        console.log("\n=== SAMPLE USERS ===");
        const users = await User.find().select("email role onboarding_completed nurotraLifecycle createdAt").limit(5);
        console.log(users);

        console.log("\n=== SAMPLE SYSTEM EXECUTION LOGS ===");
        const logs = await SystemExecutionLog.find().limit(3);
        console.log(logs);

        console.log("\n=== SAMPLE COMMANDS ===");
        const commands = await Command.find().limit(3);
        console.log(commands);

    } catch (err) {
        console.error("Error inspecting MongoDB:", err);
    } finally {
        await mongoose.disconnect();
        process.exit(0);
    }
}

checkMongoData();
