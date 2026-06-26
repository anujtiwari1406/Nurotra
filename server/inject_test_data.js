require('dotenv').config();
const mongoose = require('mongoose');

mongoose.connect(process.env.MONGO_URI).then(async () => {
    console.log("Connected to DB.");
    const User = require('./models/User');
    const CommMessage = require('./models/CommMessage');

    // Find the 'om jee' user
    const user = await User.findOne({ email: 'navk59322@gmail.com' });
    if (!user) {
        console.error("User not found.");
        process.exit(1);
    }

    const USER_ID = user._id.toString();
    console.log(`Injecting test data for User: ${user.email} (ID: ${USER_ID})`);

    // Clean up old test data to prevent spam
    await CommMessage.deleteMany({ userId: USER_ID, "followUp.enabled": true });

    // 1. Create a dummy sent message that was sent "25 hours ago"
    const pastDate = new Date();
    pastDate.setHours(pastDate.getHours() - 25);

    const dummyMsg = await CommMessage.create({
        userId: USER_ID,
        direction: "sent",
        platform: "email",
        subject: "URGENT: Research Paper Review",
        body: "I have reviewed the paper. Please let me know your thoughts so we can proceed.",
        recipientEmail: "professor.smith@university.edu",
        recipientName: "Professor Smith",
        status: "sent",
        sentAt: pastDate,
        followUp: {
            enabled: true,
            intervalHours: 24,
            maxAttempts: 1,
            attemptsMade: 0,
            nextFollowUpAt: pastDate // Due immediately!
        }
    });

    console.log(`Created dummy CommMessage ${dummyMsg._id}.`);
    console.log(`The live background worker on the server will process this within 60 seconds and push the UI notification!`);

    process.exit(0);
});
