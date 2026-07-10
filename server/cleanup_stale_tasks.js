require('dotenv').config();
const mongoose = require('mongoose');
const TimeTask = require('./models/TimeTask');

mongoose.connect(process.env.MONGO_URI).then(async () => {
    console.log('✅ Connected to MongoDB\n');

    const now = new Date();

    // Show all stale tasks first
    const stale = await TimeTask.find({
        status: { $in: ['pending', 'in-progress', 'shifted', 'autonomous_failsafe_triggered'] },
        deadline: { $lte: now }
    });

    console.log(`🔍 Found ${stale.length} stale task(s) with past deadlines still in active status:\n`);
    stale.forEach(t => {
        console.log(`  ❌ [${t.status}] "${t.title}"`);
        console.log(`     Deadline was: ${t.deadline.toLocaleString()}`);
    });

    if (stale.length === 0) {
        console.log('  (none found — DB is clean)');
        process.exit(0);
    }

    // Mark them all as completed so the TemporalWorker stops looping on them
    const result = await TimeTask.updateMany(
        {
            status: { $in: ['pending', 'in-progress', 'shifted', 'autonomous_failsafe_triggered'] },
            deadline: { $lte: now }
        },
        { $set: { status: 'completed' } }
    );

    console.log(`\n✅ SUCCESS: Marked ${result.modifiedCount} stale task(s) as "completed".`);
    console.log('🛑 Failsafe spam loop will now STOP on next server start.\n');

    process.exit(0);
}).catch(err => {
    console.error('❌ DB Error:', err.message);
    process.exit(1);
});
