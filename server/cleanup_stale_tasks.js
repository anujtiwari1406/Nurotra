require('dotenv').config();
const mongoose = require('mongoose');

async function cleanupStuckTasks() {
    try {
        console.log('🔌 Connecting to MongoDB...');
        await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/nurotra');
        console.log('✅ Connected!\n');

        const TimeTask = require('./models/TimeTask');
        const ScheduledTask = require('./models/ScheduledTask');

        const timeRes = await TimeTask.deleteMany({ status: { $in: ['pending', 'requires_input', 'awaiting_consent', 'in-progress'] } });
        console.log(`🗑️ Cleared ${timeRes.deletedCount} stuck TimeTasks.`);

        const schedRes = await ScheduledTask.deleteMany({ status: { $in: ['pending', 'requires_input', 'scheduled'] } });
        console.log(`🗑️ Cleared ${schedRes.deletedCount} stuck ScheduledTasks.`);

        console.log('\n✅ System state successfully reset!');
        process.exit(0);
    } catch (err) {
        console.error('❌ Error during cleanup:', err);
        process.exit(1);
    }
}

cleanupStuckTasks();
