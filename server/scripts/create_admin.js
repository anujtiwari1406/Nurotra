const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
require('dotenv').config({ path: path.join(__dirname, '../../server/.env') });
require('dotenv').config();
const User = require('../models/User');

const email = process.argv[2];
const password = process.argv[3] || process.env.DEFAULT_ADMIN_PASSWORD;

if (email && !password) {
    console.error("ERROR: Password must be provided as an argument or via DEFAULT_ADMIN_PASSWORD environment variable.");
    process.exit(1);
}

async function makeAdmin() {
    try {
        const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/nurotra';
        console.log(`Connecting to MongoDB...`);
        await mongoose.connect(mongoUri);

        if (email) {
            let user = await User.findOne({ email: email.toLowerCase().trim() });
            if (user) {
                user.role = 'admin';
                user.onboarding_completed = true;
                await user.save();
                console.log(`\n SUCCESS: Updated existing user "${user.email}" to role: 'admin'!`);
            } else {
                user = new User({
                    name: 'Admin User',
                    email: email.toLowerCase().trim(),
                    password: password,
                    role: 'admin',
                    uniqueId: `admin_${Date.now()}`,
                    onboarding_completed: true
                });
                await user.save();
                console.log(`\n SUCCESS: Created NEW Admin User!`);
                console.log(`- Email: ${user.email}`);
                console.log(`- Password: [REDACTED]`);
                console.log(`- Role: admin`);
            }
        } else {
            const latestUser = await User.findOne().sort({ createdAt: -1 });
            if (!latestUser) {
                console.log(`\n No users found in database. Please specify an email: node scripts/create_admin.js admin@example.com`);
            } else {
                latestUser.role = 'admin';
                latestUser.onboarding_completed = true;
                await latestUser.save();
                console.log(`\n SUCCESS: Promoted latest user "${latestUser.email}" to role: 'admin'!`);
            }
        }
    } catch (err) {
        console.error(`\n ERROR:`, err.message);
    } finally {
        await mongoose.disconnect();
        process.exit(0);
    }
}

makeAdmin();
