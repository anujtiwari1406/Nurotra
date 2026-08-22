const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
require('dotenv').config({ path: path.join(__dirname, '../../server/.env') });
require('dotenv').config();

const User = require('../models/User');
const SystemExecutionLog = require('../models/SystemExecutionLog');
const ActivityLog = require('../models/ActivityLog');

async function inspectData() {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log("=== USER LIFECYCLE BREAKDOWN ===");
        const lifecycleBreakdown = await User.aggregate([
            { $group: { _id: "$nurotraLifecycle", count: { $sum: 1 } } }
        ]);
        console.log(lifecycleBreakdown);

        console.log("\n=== ONBOARDING COMPLETED BREAKDOWN ===");
        const onboardingBreakdown = await User.aggregate([
            { $group: { _id: "$onboarding_completed", count: { $sum: 1 } } }
        ]);
        console.log(onboardingBreakdown);

        console.log("\n=== SYSTEM EXECUTION LOGS STATE BREAKDOWN ===");
        const selBreakdown = await SystemExecutionLog.aggregate([
            { $group: { _id: "$state", count: { $sum: 1 } } }
        ]);
        console.log(selBreakdown);

        console.log("\n=== TOTAL ACTIVITY LOGS BY EVENT TYPE ===");
        const actBreakdown = await ActivityLog.aggregate([
            { $group: { _id: "$eventType", count: { $sum: 1 } } }
        ]);
        console.log(actBreakdown);

    } catch (err) {
        console.error(err);
    } finally {
        await mongoose.disconnect();
        process.exit(0);
    }
}

inspectData();
