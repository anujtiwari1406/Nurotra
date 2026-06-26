require('dotenv').config();
const mongoose = require('mongoose');

mongoose.connect(process.env.MONGO_URI).then(async () => {
    console.log("Connected to DB.");
    const CommMessage = require('./models/CommMessage');
    const followUpWorkerService = require('./services/followUpWorkerService');

    const User = require('./models/User');
    const user = await User.findOne({ gmailRefreshToken: { $exists: true, $ne: null } });
    if (!user) {
        console.error("No user found with a connected Gmail account.");
        process.exit(1);
    }
    const USER_ID = user._id.toString();
    console.log(`Using User: ${user.email}`);

    // 1. Create a dummy sent message that was sent "25 hours ago"
    const pastDate = new Date();
    pastDate.setHours(pastDate.getHours() - 25);

    const dummyMsg = await CommMessage.create({
        userId: USER_ID,
        direction: "sent",
        platform: "email",
        subject: "Project Update Request",
        body: "Hi Jane, could you provide an update on the project timeline?",
        recipientEmail: "jane.doe@example.com",
        recipientName: "Jane Doe",
        status: "sent",
        sentAt: pastDate,
        followUp: {
            enabled: true,
            intervalHours: 24,
            maxAttempts: 1,
            attemptsMade: 0,
            nextFollowUpAt: pastDate // Due now
        }
    });

    console.log(`Created dummy CommMessage ${dummyMsg._id} waiting for follow-up.`);

    // 2. Trigger worker
    await followUpWorkerService.processFollowUps();

    console.log("Follow-Up Worker finished processing.");
    process.exit(0);
});
