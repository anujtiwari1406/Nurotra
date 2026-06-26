require('dotenv').config();
const mongoose = require('mongoose');

mongoose.connect(process.env.MONGO_URI).then(async () => {
    const emailTriageService = require('./services/emailTriageService');
    const User = require('./models/User');

    const users = await User.find({ gmailRefreshToken: { $exists: true, $ne: null } });
    
    for (const user of users) {
        console.log(`\n=========================================`);
        console.log(`Trying User: ${user.email} (ID: ${user._id})`);
        
        try {
            const result = await emailTriageService.triageInboxOnDemand(user._id.toString(), { maxResults: 10 });
            console.log(`✅ Scrape SUCCESS for ${user.email}`);
            console.log(`Total new emails fetched: ${result.totalFetched}`);
            console.log(`Newly classified as REAL: ${result.realCount}`);
            
            const highUrgent = result.emails.filter(e => e.classification.urgency === 'high');
            if (highUrgent.length > 0) {
                console.log(`🚨 Found ${highUrgent.length} highly urgent emails! Auto-Hold should have fired.`);
                highUrgent.forEach(e => {
                    console.log(` - Subject: ${e.subject}`);
                    console.log(`   Auto-Hold Sent: ${e.autoHoldSent}`);
                });
            } else {
                console.log('No highly urgent emails found in this batch.');
            }
        } catch (err) {
            console.error(`❌ Scrape FAILED for ${user.email}: ${err.message}`);
        }
    }

    process.exit(0);
}).catch(e => {
    console.error(e);
    process.exit(1);
});
