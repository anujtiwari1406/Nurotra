require('dotenv').config();
const mongoose = require('mongoose');
const EmailAdapter = require('./services/communication/adapters/EmailAdapter');
const User = require('./models/User');

(async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log("Connected to MongoDB.");

        // Find a user with a gmail refresh token
        const user = await User.findOne({ gmailRefreshToken: { $exists: true, $ne: null } });
        if (!user) {
            console.log("No user with gmailRefreshToken found.");
            process.exit(0);
        }

        console.log(`Testing with user: ${user.email} (ID: ${user._id})`);

        const adapter = new EmailAdapter();
        const result = await adapter.sendMessage(user._id, {
            recipients: ["test@example.com"],
            subject: "Test email",
            body: "This is a test email.",
            attachments: []
        });

        console.log("Result:", result);
    } catch (e) {
        console.error("Test failed:", e);
    } finally {
        process.exit(0);
    }
})();
