const mongoose = require('mongoose');
const assert = require('assert');
const au = require('../utils/analyticsUtils');
const SystemExecutionLog = require('../models/SystemExecutionLog');
const Feedback = require('../models/Feedback');
const User = require('../models/User');

async function runTests() {
    console.log(`Starting Analytics Phase 4 Tests...`);
    
    const path = require('path');
    require('dotenv').config({ path: path.join(__dirname, '../.env') });
    require('dotenv').config({ path: path.join(__dirname, '../../server/.env') });
    require('dotenv').config();
    await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/nurotra');
    
    try {
        const testUserId = new mongoose.Types.ObjectId();
        
        // --- 1. Feedback Stats & Taxonomy ---
        console.log(`\n--- 1. Testing Feedback Stats & Breakdowns ---`);
        await Feedback.insertMany([
            { userId: testUserId, agentType: "DocsAgent", feature: "doc_create", rating: 5, feedbackText: "Awesome!", tags: ["fast"] },
            { userId: testUserId, agentType: "DocsAgent", feature: "doc_create", rating: 1, feedbackText: "Failed export", tags: ["bug"] },
            { userId: testUserId, agentType: "ActionAgent", feature: "action_web_scraping", rating: 2, feedbackText: "Too slow", tags: ["slow"] }
        ]);

        const fbStats = await au.getFeedbackStats({ from: new Date(Date.now() - 100000), to: new Date(Date.now() + 100000) });
        assert.ok(fbStats.averageRating > 0, "Average rating should be computed");
        assert.strictEqual(fbStats.totalSubmissions, 3, "Total submissions should be 3");
        assert.ok(Array.isArray(fbStats.byAgent), "byAgent breakdown should be an array");
        assert.ok(Array.isArray(fbStats.byFeature), "byFeature breakdown should be an array");
        assert.ok(Array.isArray(fbStats.lowRatingComplaints), "lowRatingComplaints should be an array");
        assert.strictEqual(fbStats.lowRatingComplaints.length, 2, "Low rating complaints (rating <= 2) should be 2");

        console.log("Feedback stats logic passed.");

        // --- 2. Error Stats & Recovery Rate ---
        console.log(`\n--- 2. Testing Error Stats & Recovery Rate ---`);
        await SystemExecutionLog.insertMany([
            // Failed execution
            { userId: testUserId, agentType: "DocsAgent", state: "Failed", steps: [{ label: "Parse PDF", status: "failed", message: "Timeout Error" }] },
            // Retried execution that succeeded
            { userId: testUserId, agentType: "ActionAgent", state: "Completed", steps: [{ label: "Scrape Web", status: "retrying", retryCount: 1, methodSwitched: true }] }
        ]);

        const errStats = await au.getErrorStats({ from: new Date(Date.now() - 100000), to: new Date(Date.now() + 100000) });
        assert.strictEqual(errStats.methodSwitchedCount, 1, "Method switched count should be 1");
        assert.strictEqual(errStats.recoveryRate, 100, "Recovery rate for retried executions that completed should be 100%");
        assert.ok(errStats.errorRate >= 0, "Error rate should be non-negative");

        console.log("Error stats logic passed.");

        // --- 3. Engagement Stats ---
        console.log(`\n--- 3. Testing Engagement Stats ---`);
        const engagement = await au.getEngagementStats({ from: new Date(Date.now() - 100000), to: new Date(Date.now() + 100000) });
        assert.ok(engagement.dau !== undefined, "DAU should be present");
        assert.ok(engagement.wau !== undefined, "WAU should be present");
        assert.ok(engagement.mau !== undefined, "MAU should be present");
        assert.ok(engagement.stickiness !== undefined, "Stickiness ratio should be present");

        console.log("Engagement stats logic passed.");

        console.log(`\n✅ ALL PHASE 4 TESTS PASSED!`);

        // Clean up
        await Feedback.deleteMany({ userId: testUserId });
        await SystemExecutionLog.deleteMany({ userId: testUserId });

    } catch (error) {
        console.error(`\n❌ TEST FAILED!`);
        console.error(error);
    } finally {
        await mongoose.disconnect();
    }
}

runTests();
