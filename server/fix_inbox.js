require('dotenv').config();
const mongoose = require('mongoose');
const InboxEmail = require('./models/InboxEmail');
const User = require('./models/User');
const { triageInboxOnDemand } = require('./services/emailTriageService');

async function fix() {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log("Connected to DB.");

        // 1. Delete seeded emails that clutter the inbox
        const seedSubjects = [
            /Update on Secret Project/i,
            /Cloud Migration/i,
            /Cost Savings/i,
            /Approval on the research paper/i
        ];
        
        const deleteRes = await InboxEmail.deleteMany({
            $or: seedSubjects.map(sub => ({ subject: sub }))
        });
        console.log(`Deleted ${deleteRes.deletedCount} seeded emails from Smart Inbox.`);

        // 2. Fetch the latest 25 emails for all connected users to catch any missed emails
        const users = await User.find({ gmailRefreshToken: { $exists: true, $ne: null, $ne: "" } });
        console.log(`Found ${users.length} connected users.`);

        for (const user of users) {
            console.log(`Running forced on-demand scrape for user ${user.email}...`);
            try {
                const res = await triageInboxOnDemand(user._id.toString(), { maxResults: 15 });
                console.log(`Success for ${user.email}: Fetched ${res.totalFetched}, stored ${res.realCount} real.`);
            } catch (err) {
                console.log(`Scrape failed for ${user.email}:`, err.message);
            }
        }

        console.log("Fix complete.");
        process.exit(0);
    } catch (err) {
        console.error(err);
        process.exit(1);
    }
}
fix();
