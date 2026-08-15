require('dotenv').config({ path: __dirname + '/../.env' });
const mongoose = require('mongoose');
const User = require('../server/models/User');

async function migrate() {
    try {
        console.log('Connecting to MongoDB...');
        await mongoose.connect(process.env.MONGO_URI, {
            useNewUrlParser: true,
            useUnifiedTopology: true,
        });
        console.log('Connected to MongoDB.');

        // Update all users where onboarding_completed does not exist or is not explicitly true
        // Set it to true for all EXISTING users so they are exempted from the onboarding flow.
        const result = await User.updateMany(
            { onboarding_completed: { $exists: false } },
            { $set: { onboarding_completed: true } }
        );

        console.log(`Migration completed successfully.`);
        console.log(`Matched: ${result.matchedCount}`);
        console.log(`Modified: ${result.modifiedCount}`);

    } catch (err) {
        console.error('Migration failed:', err);
    } finally {
        await mongoose.disconnect();
        console.log('Disconnected from MongoDB.');
        process.exit(0);
    }
}

migrate();
