const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');
const dns = require('dns');

if (dns.setDefaultResultOrder) {
    dns.setDefaultResultOrder('ipv4first');
}

dotenv.config({ path: path.join(__dirname, '.env') });

const Message = require('./models/Message');

async function main() {
    await mongoose.connect(process.env.MONGO_URI);
    console.log("💾 Connected to MongoDB.");

    const messages = await Message.find({ partial_intent: { $ne: null } }).sort({ createdAt: -1 }).limit(3);
    console.log(`🔍 Found ${messages.length} messages with partial_intent:\n`);

    for (const m of messages) {
        console.log(`----------------------------------------------------------------`);
        console.log(`Message ID: ${m._id} | Sender: ${m.sender ? 'User' : 'System'}`);
        console.log(`Content: "${m.content}"`);
        console.log(`Partial Intent:`, JSON.stringify(m.partial_intent, null, 2));
    }

    await mongoose.connection.close();
}

main().catch(err => {
    console.error(err);
    mongoose.connection.close();
});
