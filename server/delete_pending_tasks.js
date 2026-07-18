/**
 * Script: delete_pending_tasks.js
 * Purpose: Delete all 'pending' status TimeTasks for a given user email.
 */

const mongoose = require('mongoose');
const User = require('./models/User');
const TimeTask = require('./models/TimeTask');

const MONGO_URI = 'mongodb+srv://nurotra435_db_user:Mr9RsL5eIu12GjSm@nurotra-cluster.o3narnr.mongodb.net/?retryWrites=true&w=majority&appName=Nurotra-Cluster';
const TARGET_EMAIL = 'photostiwari0812@gmail.com';

async function deletePendingTasks() {
    try {
        console.log('🔌 Connecting to MongoDB...');
        await mongoose.connect(MONGO_URI);
        console.log('✅ Connected!\n');

        // Find the user by email
        const user = await User.findOne({ email: TARGET_EMAIL });
        if (!user) {
            console.log(`❌ No user found with email: ${TARGET_EMAIL}`);
            return;
        }
        console.log(`👤 Found user: ${user.name} (ID: ${user._id})`);

        // Count pending tasks before deletion
        const pendingCount = await TimeTask.countDocuments({
            userId: user._id,
            status: 'pending'
        });
        console.log(`📋 Found ${pendingCount} pending task(s) for this user.\n`);

        if (pendingCount === 0) {
            console.log('ℹ️  No pending tasks to delete.');
            return;
        }

        // Delete all pending tasks
        const result = await TimeTask.deleteMany({
            userId: user._id,
            status: 'pending'
        });

        console.log(`🗑️  Successfully deleted ${result.deletedCount} pending task(s) for ${TARGET_EMAIL}.`);

    } catch (err) {
        console.error('❌ Error:', err.message);
    } finally {
        await mongoose.disconnect();
        console.log('\n🔌 Disconnected from MongoDB.');
    }
}

deletePendingTasks();
