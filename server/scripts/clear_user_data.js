const mongoose = require('mongoose');
const User = require('../models/User');
const TimeTask = require('../models/TimeTask');
const ScheduledTask = require('../models/ScheduledTask');
const Chat = require('../models/Chat');

const MONGO_URI = 'mongodb+srv://nurotra435_db_user:Mr9RsL5eIu12GjSm@nurotra-cluster.o3narnr.mongodb.net/?retryWrites=true&w=majority&appName=Nurotra-Cluster';
const TARGET_EMAIL = 'photostiwari0812@gmail.com'; // Based on delete_pending_tasks.js

async function clearUserData() {
    try {
        console.log('🔌 Connecting to MongoDB...');
        await mongoose.connect(MONGO_URI);
        console.log('✅ Connected!\n');

        const user = await User.findOne({ email: TARGET_EMAIL });
        if (!user) {
            console.log(`❌ No user found with email: ${TARGET_EMAIL}`);
            return;
        }
        console.log(`👤 Found user: ${user.name} (ID: ${user._id})\n`);

        // 1. Delete all Chats
        const chatRes = await Chat.deleteMany({ userId: user._id });
        console.log(`🗑️  Deleted ${chatRes.deletedCount} Chat(s).`);

        // 2. Delete pending TimeTasks
        const taskRes = await TimeTask.deleteMany({ 
            userId: user._id, 
            status: 'pending' 
        });
        console.log(`🗑️  Deleted ${taskRes.deletedCount} Pending TimeTask(s).`);

        // 3. Delete triage/Scheduled Tasks
        const schedRes = await ScheduledTask.deleteMany({ 
            userId: user._id, 
            status: 'requires_input' 
        });
        console.log(`🗑️  Deleted ${schedRes.deletedCount} ScheduledTask(s) (Triage State).`);

        console.log('\n✨ Database successfully cleared for your account!');

    } catch (err) {
        console.error('❌ Error:', err.message);
    } finally {
        await mongoose.disconnect();
        console.log('🔌 Disconnected from MongoDB.');
    }
}

clearUserData();
