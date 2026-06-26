require('dotenv').config();
const mongoose = require('mongoose');

mongoose.connect(process.env.MONGO_URI).then(async () => {
    const EmailDigestLog = require('./models/EmailDigestLog');
    const InboxEmail = require('./models/InboxEmail');
    const USER_ID = '69452fbd39afdc269c7ceb5f';

    const digests = await EmailDigestLog.find({ userId: USER_ID }).sort({ deliveredAt: -1 }).limit(3).lean();
    console.log(`\n📋 Digest logs in DB: ${digests.length}\n`);
    for (const d of digests) {
        console.log(`  Slot: ${d.digestSlot} (${['','Morning','Afternoon','Evening'][d.digestSlot]}) | Date: ${d.digestDate}`);
        console.log(`  Real: ${d.realEmailCount} | Filtered: ${d.filteredCount} | Seen: ${d.isSeenByUser}`);
        console.log(`  Summary: ${d.summaryText?.substring(0, 100)}`);
        console.log(`  Top emails (${d.topEmails?.length || 0}):`);
        (d.topEmails || []).forEach(e => console.log(`    - ${e.sender} | ${e.subject}`));
        console.log();
    }

    const counts = await InboxEmail.aggregate([
        { $match: { userId: new mongoose.Types.ObjectId(USER_ID) } },
        { $group: { _id: '$classification.category', count: { $sum: 1 } } }
    ]);
    console.log('📊 InboxEmail categories in DB:');
    counts.forEach(c => console.log(`  ${c._id}: ${c.count}`));

    process.exit(0);
}).catch(e => { console.error(e.message); process.exit(1); });
