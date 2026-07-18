const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');
const dns = require('dns');

if (dns.setDefaultResultOrder) {
    dns.setDefaultResultOrder('ipv4first');
}

dotenv.config({ path: path.join(__dirname, '.env') });

const CommMessage = require('./models/CommMessage');
const Contact = require('./models/Contact');

async function main() {
    await mongoose.connect(process.env.MONGO_URI);
    console.log("💾 Connected to MongoDB.");

    const messages = await CommMessage.find().sort({ createdAt: -1 }).limit(10);
    console.log(`🔍 Found ${messages.length} recent communication messages in database:\n`);

    for (const msg of messages) {
        console.log(`----------------------------------------------------------------`);
        console.log(`✉️ Message ID: ${msg._id}`);
        console.log(`Recipient: ${msg.recipientEmail} (${msg.recipientName})`);
        console.log(`Subject: "${msg.subject}"`);
        console.log(`Status: ${msg.status} | Platform: ${msg.platform} | Created At: ${msg.createdAt}`);
        console.log(`Body Snippet: ${msg.body ? msg.body.substring(0, 200) + '...' : 'None'}`);
        console.log(`Attachments: ${msg.attachments && msg.attachments.length > 0 ? msg.attachments.map(a => a.filename).join(', ') : 'None'}`);
    }

    await mongoose.connection.close();
}

main().catch(err => {
    console.error(err);
    mongoose.connection.close();
});
