require('dotenv').config();
const mongoose = require('mongoose');
const ScheduledTask = require('./models/ScheduledTask');
const TimeTask = require('./models/TimeTask');

async function deleteAllPending() {
    try {
        console.log('Connecting to MongoDB...');
        await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/nurotra');
        const res1 = await ScheduledTask.deleteMany({});
        const res2 = await TimeTask.deleteMany({});
        console.log(`✅ Success: Deleted ${res1.deletedCount} ScheduledTasks and ${res2.deletedCount} TimeTasks.`);
        process.exit(0);
    } catch (e) {
        console.error('Failed to delete pending tasks:', e);
        process.exit(1);
    }
}

deleteAllPending();
