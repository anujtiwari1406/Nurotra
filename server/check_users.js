require('dotenv').config();
const mongoose = require('mongoose');
mongoose.connect(process.env.MONGO_URI).then(async () => {
    const User = require('./models/User');
    const users = await User.find({ gmailRefreshToken: { $exists: true, $ne: null } }).sort({ updatedAt: -1 });
    console.log(`Found ${users.length} users with Gmail tokens.`);
    for (const u of users) {
        console.log(`- ID: ${u._id} | Email: ${u.email} | Last Updated: ${u.updatedAt}`);
    }
    process.exit(0);
});
