require('dotenv').config();
const mongoose = require('mongoose');

mongoose.connect(process.env.MONGO_URI).then(async () => {
    const User = require('./models/User');
    const CommMessage = require('./models/CommMessage');
    const CommRule = require('./models/CommRule');
    const Contact = require('./models/Contact');
    const Meeting = require('./models/Meeting');

    console.log('\n====== NUROTRA COMM AGENT AUDIT ======\n');

    // 1. Find Gmail connected users
    const gmailUsers = await User.find(
        { gmailRefreshToken: { $exists: true, $ne: null } },
        'email _id gmailRefreshToken'
    ).lean();
    console.log(`[1] Gmail Connected Users: ${gmailUsers.length}`);
    gmailUsers.forEach(u => console.log(`    → ${u.email} (ID: ${u._id})`));

    // 2. Find Avant's account
    const avant = await User.findOne(
        { email: { $in: ['avantchoudhary341@gmail.com', 'nurotra435@gmail.com', 'avant@nurotra.com'] } },
        'email _id gmailRefreshToken'
    ).lean();
    console.log(`\n[2] Avant's Account:`, avant ? `${avant.email} | Gmail: ${!!avant.gmailRefreshToken}` : 'NOT FOUND');

    // 3. Recent messages
    const msgCount = await CommMessage.countDocuments({});
    console.log(`\n[3] Total CommMessages in DB: ${msgCount}`);
    const recentMsgs = await CommMessage.find({}).sort({ createdAt: -1 }).limit(3).lean();
    recentMsgs.forEach(m => console.log(`    → [${m.direction}] to ${m.recipientEmail} | status: ${m.status}`));

    // 4. Contacts
    const contactCount = await Contact.countDocuments({});
    console.log(`\n[4] Total Contacts in DB: ${contactCount}`);

    // 5. Rules
    const ruleCount = await CommRule.countDocuments({});
    console.log(`\n[5] Total CommRules in DB: ${ruleCount}`);

    // 6. Meetings
    const meetingCount = await Meeting.countDocuments({});
    console.log(`\n[6] Total Meetings in DB: ${meetingCount}`);

    // 7. Any user with most activity
    const activeUser = await CommMessage.aggregate([
        { $group: { _id: '$userId', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 1 }
    ]);
    if (activeUser.length > 0) {
        const u = await User.findById(activeUser[0]._id, 'email gmailRefreshToken').lean();
        console.log(`\n[7] Most Active User: ${u?.email} | Messages: ${activeUser[0].count} | Gmail: ${!!u?.gmailRefreshToken}`);
    }

    console.log('\n====================================\n');
    process.exit(0);
}).catch(e => {
    console.error('DB Error:', e.message);
    process.exit(1);
});
