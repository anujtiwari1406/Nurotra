// Strict Integration Test for Email Consent & Modification Workflow
// Run using: node test_consent_workflow.js

const path = require('path');
const assert = require('assert');
const axios = require('axios');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

// 1. Load Environment Variables
process.env.NODE_ENV = 'test';
dotenv.config();

// Define API URL
const PORT = process.env.PORT || 5000;
const BASE_URL = `http://localhost:${PORT}`;

// 2. Stub/Mock the sendEmail utility to intercept consent links
const sendEmailPath = require.resolve('./utils/sendEmail');
let capturedEmail = null;

require.cache[sendEmailPath] = {
    id: sendEmailPath,
    filename: sendEmailPath,
    loaded: true,
    exports: async (options) => {
        console.log(`\n📬 [TEST STUB] Email Intercepted!`);
        console.log(`- To: ${options.email}`);
        console.log(`- Subject: ${options.subject}`);
        
        // Extract links using regex
        const approveMatch = options.message.match(/href="([^"]+\?decision=approve)"/);
        const rejectMatch = options.message.match(/href="([^"]+\?decision=reject)"/);
        const modifyMatch = options.message.match(/href="([^"]+\/modify)"/);

        capturedEmail = {
            to: options.email,
            subject: options.subject,
            approveLink: approveMatch ? approveMatch[1] : null,
            rejectLink: rejectMatch ? rejectMatch[1] : null,
            modifyLink: modifyMatch ? modifyMatch[1] : null,
            html: options.message
        };

        console.log(`- Extracted Links:`);
        console.log(`  * Approve Link: ${capturedEmail.approveLink}`);
        console.log(`  * Modify Link:  ${capturedEmail.modifyLink}`);
        console.log(`  * Reject Link:  ${capturedEmail.rejectLink}`);
        return { id: "mock-resend-id" };
    }
};

// 3. Start Backend Server and Database Connection
console.log("🚀 Starting Nurotra backend integration test server...");
const serverFile = require('./server.js');

// Helper to wait
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function runTest() {
    try {
        // Wait for database and server to boot up
        if (mongoose.connection.readyState !== 1) {
            console.log("⏳ Waiting for MongoDB connection to be established...");
            await new Promise((resolve, reject) => {
                const timeout = setTimeout(() => reject(new Error("Database connection timeout")), 25000);
                if (mongoose.connection.readyState === 1) {
                    clearTimeout(timeout);
                    resolve();
                }
                mongoose.connection.once('connected', () => {
                    clearTimeout(timeout);
                    resolve();
                });
                mongoose.connection.once('error', (err) => {
                    clearTimeout(timeout);
                    reject(err);
                });
            });
            console.log("✅ Database connection established.");
        }

        const TimeTask = require('./models/TimeTask');
        const User = require('./models/User');
        const temporalWorker = require('./services/temporalWorkerService');

        console.log("\n🔍 Finding test user...");
        const user = await User.findOne({});
        if (!user) {
            throw new Error("No user found in the database. Please register a user first.");
        }
        console.log(`Found test user: ${user.email}`);

        // Clean up any stale tests
        await TimeTask.deleteMany({ title: /^CRITICAL TEST:/ });

        // --- TEST 1: CRITICAL TASK - REQUIRES CONSENT ---
        console.log("\n==============================================");
        console.log("📋 TEST 1: Creating Critical (Non-Delegatable) Task");
        console.log("==============================================");
        
        const criticalTask = await TimeTask.create({
            userId: user._id,
            title: "CRITICAL TEST: Prepare quarterly financial presentation",
            description: "Compile Q2 balance sheets and draft PDF report.",
            deadline: new Date(Date.now() + 1000), // Due in 1 second
            isDelegatable: false, // Critical (needs consent)
            status: 'pending'
        });
        console.log(`Created Critical Task: ${criticalTask._id}`);

        console.log("\n⏳ Waiting for task deadline to pass...");
        await sleep(2000);

        console.log("\n⏰ Triggering Scheduler Polling...");
        // Manually trigger processDueTasks to ensure immediate run
        await temporalWorker.processDueTasks();

        // Check if task status updated to awaiting_consent in MongoDB
        const updatedTask1 = await TimeTask.findById(criticalTask._id);
        console.log(`Task status in DB: ${updatedTask1.status}`);
        assert.strictEqual(updatedTask1.status, 'awaiting_consent', 'Task status should update to awaiting_consent');
        console.log("✅ Database status verification: PASSED");

        // Verify email was sent and links captured
        assert.ok(capturedEmail, 'Consent email should have been sent/captured');
        assert.ok(capturedEmail.approveLink, 'Approve link should be present');
        assert.ok(capturedEmail.modifyLink, 'Modify link should be present');
        assert.ok(capturedEmail.rejectLink, 'Reject link should be present');
        console.log("✅ Email link generation: PASSED");

        // --- TEST 2: SIMULATING USER CLICKING "MODIFY & RESCHEDULE" ---
        console.log("\n==============================================");
        console.log("📋 TEST 2: Simulating 'Modify & Reschedule' Page Access");
        console.log("==============================================");

        // Make HTTP GET request to the modify link
        const modifyUrl = capturedEmail.modifyLink;
        console.log(`GET Request to: ${modifyUrl}`);
        const modifyRes = await axios.get(modifyUrl);
        
        assert.strictEqual(modifyRes.status, 200);
        assert.ok(modifyRes.data.includes('Modify Task'), 'Should render the modification form');
        assert.ok(modifyRes.data.includes(criticalTask.title), 'Form should be pre-populated with task title');
        console.log("✅ Modify form rendering: PASSED");

        // --- TEST 3: SUBMITTING THE MODIFICATION FORM ---
        console.log("\n==============================================");
        console.log("📋 TEST 3: Submitting Modification Form");
        console.log("==============================================");

        const saveUrl = modifyUrl.replace('/modify', '/save');
        const newTitle = "CRITICAL TEST: Updated board presentation";
        const newDescription = "Updated Instructions: Compile Q2 and Q3 balance sheets.";
        const newDeadline = new Date(Date.now() + 600000).toISOString().slice(0, 16); // 10 minutes in future

        console.log(`POST Request to: ${saveUrl}`);
        const saveRes = await axios.post(saveUrl, new URLSearchParams({
            title: newTitle,
            deadline: newDeadline,
            description: newDescription
        }), {
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
        });

        assert.strictEqual(saveRes.status, 200);
        assert.ok(saveRes.data.includes('Task Rescheduled'), 'Should render the success page');
        console.log("✅ Form submission success page: PASSED");

        // Verify task updates in database
        const rescheduledTask = await TimeTask.findById(criticalTask._id);
        console.log(`Rescheduled Task in DB:`);
        console.log(`- Title: ${rescheduledTask.title}`);
        console.log(`- Description: ${rescheduledTask.description}`);
        console.log(`- Status: ${rescheduledTask.status}`);
        console.log(`- Deadline: ${rescheduledTask.deadline}`);

        assert.strictEqual(rescheduledTask.title, newTitle);
        assert.strictEqual(rescheduledTask.description, newDescription);
        assert.strictEqual(rescheduledTask.status, 'pending'); // should reset to pending
        console.log("✅ Task database update and status reset: PASSED");

        // --- TEST 4: APPROVING TASK EXECUTION ---
        console.log("\n==============================================");
        console.log("📋 TEST 4: Simulating Consent Approval");
        console.log("==============================================");

        // Manually expire the task again to trigger another consent email
        rescheduledTask.deadline = new Date(Date.now() - 1000);
        await rescheduledTask.save();
        
        capturedEmail = null; // reset email spy
        await temporalWorker.processDueTasks();

        assert.ok(capturedEmail, 'Consent email should have been sent again');
        
        // Click Approve
        const approveUrl = capturedEmail.approveLink;
        console.log(`GET Request to: ${approveUrl}`);
        const approveRes = await axios.get(approveUrl);

        assert.strictEqual(approveRes.status, 200);
        assert.ok(approveRes.data.includes('Task Approved Successfully'), 'Should render success landing page');
        console.log("✅ Approval page rendering: PASSED");

        // Verify task status in database transitioned to failsafe execution status
        const approvedTask = await TimeTask.findById(criticalTask._id);
        console.log(`Approved Task Status in DB: ${approvedTask.status}`);
        assert.strictEqual(approvedTask.status, 'autonomous_failsafe_triggered');
        console.log("✅ Approved task status update: PASSED");

        // Clean up
        await TimeTask.deleteMany({ title: /^CRITICAL TEST:/ });
        console.log("\n🎉 ALL TESTS PASSED SUCCESSFULLY! The email consent, modification, and execution workflow is fully verified.");
        process.exit(0);

    } catch (err) {
        console.error("\n❌ TEST FAILED:", err.message);
        if (err.response) {
            console.error("HTTP Response Error Data:", err.response.data);
        }
        process.exit(1);
    }
}

runTest();
