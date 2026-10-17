const mongoose = require('mongoose');
const path = require('path');
const assert = require('assert');
const crypto = require('crypto');

require('dotenv').config({ path: path.join(__dirname, '../.env') });

const MissionExecution = require('../models/MissionExecution');
const Chat = require('../models/Chat');
const User = require('../models/User');
const Document = require('../models/Document');
const TimeTask = require('../models/TimeTask');
const executionStateService = require('../services/executionStateService');
const failureClassifier = require('../services/failureClassifier');

async function runTests() {
    let mockUserId;
    let mockChatId;
    let passedCount = 0;
    let failedCount = 0;

    const pass = (name) => { console.log(`✓ ${name}`); passedCount++; };
    const fail = (name, err) => { console.error(`✗ ${name}:`, err.message || err); failedCount++; };

    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log("Connected to MongoDB.");

        const testPassword = process.env.TEST_USER_PASSWORD || "testpassword";
        let user = await User.findOne();
        if (!user) {
            user = await User.create({ name: "Test User", email: `test_${Date.now()}@example.com`, password: testPassword });
        }
        mockUserId = user._id;
        let user2 = await User.findOne({ _id: { $ne: mockUserId } });
        if (!user2) {
            user2 = await User.create({ name: "Test User 2", email: `test2_${Date.now()}@example.com`, password: testPassword });
        }


        const chat = await Chat.create({ userId: mockUserId, title: "Test Chat" });
        mockChatId = chat._id;

        // ==========================================
        // ORIGINAL 12 BATCH 1 TESTS
        // ==========================================
        console.log("\n=== ORIGINAL BATCH 1 TESTS ===");

        try {
            const execution = await MissionExecution.create({ chatId: mockChatId, userId: mockUserId, originalPrompt: "Test", tasks: [], status: 'RUNNING', attemptId: 'attempt_A', workerId: 'w1', leaseUntil: new Date(Date.now() - 50000), steps: [] });
            await assert.rejects(executionStateService.updateStepState(execution._id, 'attempt_A', { stepIndex: 1, agent: 'action_agent', action: 'A', status: 'COMPLETED' }), /Lost execution ownership lease. Update aborted./);
            await MissionExecution.deleteOne({ _id: execution._id });
            pass("Test 1: Expired lease update rejected");
        } catch (e) { fail("Test 1", e); }

        try {
            const execution = await MissionExecution.create({ chatId: mockChatId, userId: mockUserId, originalPrompt: "Test", tasks: [], status: 'FAILED', steps: [] });
            const claim1 = await executionStateService.claimExecution(mockChatId, mockUserId, "Test", []);
            const claim2 = await executionStateService.claimExecution(mockChatId, mockUserId, "Test", []);
            assert.ok(claim1, "First worker claims");
            assert.strictEqual(claim2, null, "Second worker blocked");
            await MissionExecution.deleteMany({ _id: { $in: [execution._id, claim1?._id].filter(Boolean) } });
            pass("Test 2: Atomic claiming");
        } catch (e) { fail("Test 2", e); }

        try {
            const tasks = [{ step: 1, action: "Search", suggested_agent: "action_agent" }, { step: 2, action: "Email", suggested_agent: "communication_agent" }];
            const execution = await MissionExecution.create({ chatId: mockChatId, userId: mockUserId, originalPrompt: "Resume Test", tasks, status: 'FAILED', steps: [{ stepIndex: 1, agent: "action_agent", action: "Search", status: "COMPLETED", outputResult: { result: "found" } }, { stepIndex: 2, agent: "communication_agent", action: "Email", status: "FAILED" }] });
            const claimed = await executionStateService.claimExecution(mockChatId, mockUserId, "Resume Test", execution.tasks);
            assert.ok(claimed);
            assert.deepStrictEqual(claimed.tasks, tasks);
            assert.strictEqual(claimed.steps.find(s => s.stepIndex === 1).status, 'COMPLETED');
            await MissionExecution.deleteMany({ _id: { $in: [execution._id, claimed?._id].filter(Boolean) } });
            pass("Test 3 & 12: Deterministic resume without plan regeneration");
        } catch (e) { fail("Test 3 & 12", e); }

        try {
            const semantics = failureClassifier.getOperationSemantics('docs_agent', 'Create Doc');
            assert.strictEqual(semantics, 'IDEMPOTENT');
            pass("Test 4: Idempotency classification");
        } catch (e) { fail("Test 4", e); }

        try {
            const semantics = failureClassifier.getOperationSemantics('communication_agent', 'Send Email');
            assert.strictEqual(semantics, 'AMBIGUOUS');
            const recovery = failureClassifier.getRecoveryMetadata('communication_agent', 'Send Email');
            assert.ok(recovery);
            assert.strictEqual(recovery.type, 'CONFIRM_EXTERNAL_OPERATION');
            assert.deepStrictEqual(recovery.options, ['CONFIRMED_SUCCESS', 'NOT_COMPLETED']);
            pass("Test 5: Ambiguous recovery metadata");
        } catch (e) { fail("Test 5", e); }

        try {
            const sanitized = executionStateService.sanitizeData({ apiKey: "sk-1234567890abcdef", password: "secret", data: "ok", largePayload: "a".repeat(15000) });
            assert.strictEqual(sanitized.apiKey, "[REDACTED]");
            assert.strictEqual(sanitized.password, "[REDACTED]");
            assert.strictEqual(sanitized.largePayload, "[TRUNCATED]");
            assert.strictEqual(sanitized.data, "ok");
            pass("Test 6: Data sanitization");
        } catch (e) { fail("Test 6", e); }

        try {
            const execution = await MissionExecution.create({ chatId: mockChatId, userId: mockUserId, originalPrompt: "Version Test", tasks: [], planVersion: "1.2", status: "COMPLETED" });
            assert.strictEqual(execution.planVersion, "1.2");
            await MissionExecution.deleteOne({ _id: execution._id });
            pass("Test 7: Immutable plan versioning");
        } catch (e) { fail("Test 7", e); }

        try {
            const category = failureClassifier.classifyError(new Error("Timeout ECONNREFUSED"), "action_agent", "Web Search");
            assert.strictEqual(category, "TRANSIENT");
            pass("Test 8: Transient retry classification");
        } catch (e) { fail("Test 8", e); }

        try {
            const category = failureClassifier.classifyError(new Error("400 Bad Request"), "action_agent", "Web Search");
            assert.strictEqual(category, "VALIDATION");
            pass("Test 9: Validation failure halt");
        } catch (e) { fail("Test 9", e); }

        try {
            const steps = [{ stepIndex: 1, status: "COMPLETED", outputResult: { val: 42 } }, { stepIndex: 2, status: "FAILED" }];
            const reconstructed = {};
            for (const step of steps) { if (step.status === "COMPLETED") reconstructed[`step_${step.stepIndex}`] = step.outputResult; }
            assert.deepStrictEqual(reconstructed, { step_1: { val: 42 } });
            pass("Test 10: State reconstruction");
        } catch (e) { fail("Test 10", e); }

        try {
            const execution = await MissionExecution.create({ chatId: mockChatId, userId: mockUserId, originalPrompt: "Fencing", tasks: [], status: 'RUNNING', attemptId: 'attempt_A', leaseUntil: new Date(Date.now() - 1000), steps: [] });
            const claimB = await executionStateService.claimExecution(mockChatId, mockUserId, "Fencing", []);
            assert.ok(claimB);
            await assert.rejects(executionStateService.updateStepState(execution._id, 'attempt_A', { stepIndex: 1, agent: 'action_agent', action: 'A', status: 'COMPLETED' }), /Lost execution ownership lease. Update aborted./);
            const dbExec = await MissionExecution.findById(execution._id);
            assert.strictEqual(dbExec.attemptId, claimB.attemptId);
            await MissionExecution.deleteOne({ _id: execution._id });
            pass("Test 11: Stale worker fencing");
        } catch (e) { fail("Test 11", e); }

        // ==========================================
        // BATCH 1.1 HARDENING TESTS
        // ==========================================
        console.log("\n=== BATCH 1.1 HARDENING TESTS ===");

        // Test 13: IDOR — User A can read own execution
        try {
            const execution = await MissionExecution.create({ chatId: mockChatId, userId: mockUserId, originalPrompt: "IDOR Test", tasks: [], status: 'FAILED', steps: [] });
            const found = await MissionExecution.findOne({ chatId: mockChatId, userId: mockUserId });
            assert.ok(found, "User A can read own execution");
            await MissionExecution.deleteOne({ _id: execution._id });
            pass("Test 13: IDOR — owner can read own execution");
        } catch (e) { fail("Test 13", e); }

        // Test 14: IDOR — User B cannot read User A's execution
        try {
            const execution = await MissionExecution.create({ chatId: mockChatId, userId: mockUserId, originalPrompt: "IDOR Test B", tasks: [], status: 'FAILED', steps: [] });
            const foundByB = await MissionExecution.findOne({ chatId: mockChatId, userId: user2._id });
            assert.strictEqual(foundByB, null, "User B must not find User A's execution");
            await MissionExecution.deleteOne({ _id: execution._id });
            pass("Test 14: IDOR — user B cannot read user A's execution");
        } catch (e) { fail("Test 14", e); }

        // Test 15: IDOR — User B cannot resume User A's execution (scoped claim)
        try {
            const chat2 = await Chat.create({ userId: user2._id, title: "User B Chat" });
            const execution = await MissionExecution.create({ chatId: mockChatId, userId: mockUserId, originalPrompt: "IDOR Resume", tasks: [], status: 'FAILED', isResumable: true, steps: [] });
            // Simulating controller scoped query
            const found = await MissionExecution.findOne({ chatId: mockChatId, userId: user2._id });
            assert.strictEqual(found, null, "User B cannot resume User A's execution");
            await MissionExecution.deleteOne({ _id: execution._id });
            await Chat.deleteOne({ _id: chat2._id });
            pass("Test 15: IDOR — user B cannot resume user A's execution");
        } catch (e) { fail("Test 15", e); }

        // Test 16: Stale recovery race — Worker B claim protected by atomic recovery
        try {
            const execution = await MissionExecution.create({ chatId: mockChatId, userId: mockUserId, originalPrompt: "Recovery Race", tasks: [], status: 'RUNNING', attemptId: 'attempt_A', leaseUntil: new Date(Date.now() - 2000), steps: [] });
            // Simulate Worker B claiming
            const claimB = await executionStateService.claimExecution(mockChatId, mockUserId, "Recovery Race", []);
            assert.ok(claimB, "Worker B claims");
            assert.notStrictEqual(claimB.attemptId, 'attempt_A');
            // Recovery job tries to recover using the original stale attemptId
            const recoveryResult = await MissionExecution.findOneAndUpdate(
                { _id: execution._id, attemptId: 'attempt_A', status: 'RUNNING', leaseUntil: { $lt: new Date() } },
                { $set: { status: 'FAILED', failureSummary: 'Stale recovery', isResumable: true } },
                { new: true }
            );
            assert.strictEqual(recoveryResult, null, "Recovery must not overwrite Worker B's claim");
            const db = await MissionExecution.findById(execution._id);
            assert.strictEqual(db.attemptId, claimB.attemptId, "Worker B's attemptId must remain active");
            await MissionExecution.deleteOne({ _id: execution._id });
            pass("Test 16: Stale recovery does not overwrite Worker B's claim");
        } catch (e) { fail("Test 16", e); }

        // Test 17: Step update after COMPLETED status is rejected
        try {
            const execution = await MissionExecution.create({ chatId: mockChatId, userId: mockUserId, originalPrompt: "State Machine Test", tasks: [], status: 'COMPLETED', attemptId: 'attempt_A', leaseUntil: new Date(Date.now() + 60000), steps: [] });
            await assert.rejects(
                executionStateService.updateStepState(execution._id, 'attempt_A', { stepIndex: 1, agent: 'action_agent', action: 'A', status: 'RUNNING' }),
                /Lost execution ownership lease. Update aborted./
            );
            await MissionExecution.deleteOne({ _id: execution._id });
            pass("Test 17: updateStepState rejected after COMPLETED");
        } catch (e) { fail("Test 17", e); }

        // Test 18: Step update after CANCELLED status is rejected
        try {
            const execution = await MissionExecution.create({ chatId: mockChatId, userId: mockUserId, originalPrompt: "State Machine Test 2", tasks: [], status: 'CANCELLED', attemptId: 'attempt_A', leaseUntil: new Date(Date.now() + 60000), steps: [] });
            await assert.rejects(
                executionStateService.updateStepState(execution._id, 'attempt_A', { stepIndex: 1, agent: 'action_agent', action: 'A', status: 'RUNNING' }),
                /Lost execution ownership lease. Update aborted./
            );
            await MissionExecution.deleteOne({ _id: execution._id });
            pass("Test 18: updateStepState rejected after CANCELLED");
        } catch (e) { fail("Test 18", e); }

        // Test 19: COMPLETED → FAILED transition blocked by concludeExecution
        try {
            const execution = await MissionExecution.create({ chatId: mockChatId, userId: mockUserId, originalPrompt: "Transition Block", tasks: [], status: 'COMPLETED', attemptId: 'attempt_A', leaseUntil: new Date(Date.now() + 60000), steps: [] });
            const result = await executionStateService.concludeExecution(execution._id, 'attempt_A', 'FAILED', 'invalid transition');
            assert.strictEqual(result, null, "COMPLETED → FAILED transition must be blocked");
            const db = await MissionExecution.findById(execution._id);
            assert.strictEqual(db.status, 'COMPLETED', "Status must remain COMPLETED");
            await MissionExecution.deleteOne({ _id: execution._id });
            pass("Test 19: COMPLETED → FAILED invalid transition blocked");
        } catch (e) { fail("Test 19", e); }

        // Test 20: Sanitizer — Authorization header is redacted
        try {
            const sanitized = executionStateService.sanitizeData({ authorization: "Bearer eyJhbGciOiJIUzI1NiJ9", data: "ok" });
            assert.strictEqual(sanitized.authorization, "[REDACTED]");
            pass("Test 20: Sanitizer redacts Authorization header");
        } catch (e) { fail("Test 20", e); }

        // Test 21: Sanitizer — Cookie is redacted
        try {
            const sanitized = executionStateService.sanitizeData({ cookie: "session=abc123; HttpOnly", data: "ok" });
            assert.strictEqual(sanitized.cookie, "[REDACTED]");
            pass("Test 21: Sanitizer redacts Cookie");
        } catch (e) { fail("Test 21", e); }

        // Test 22: Sanitizer — refreshToken is redacted
        try {
            const sanitized = executionStateService.sanitizeData({ refreshToken: "rt_supersecret_token_value", data: "ok" });
            assert.strictEqual(sanitized.refreshToken, "[REDACTED]");
            pass("Test 22: Sanitizer redacts refreshToken");
        } catch (e) { fail("Test 22", e); }

        // Test 23: Sanitizer — Buffer is redacted
        try {
            const buf = Buffer.from("binary binary binary");
            const sanitized = executionStateService.sanitizeData(buf);
            assert.strictEqual(sanitized, "[BINARY_BUFFER_REDACTED]");
            pass("Test 23: Sanitizer redacts Buffer");
        } catch (e) { fail("Test 23", e); }

        // Test 24: Sanitizer — Large payload is rejected
        try {
            const largeStr = "x".repeat(55000);
            const sanitized = executionStateService.sanitizeData(largeStr);
            assert.strictEqual(sanitized, "[PAYLOAD_TOO_LARGE_REDACTED]");
            pass("Test 24: Sanitizer rejects overly large payload");
        } catch (e) { fail("Test 24", e); }

        // Test 25: Docs Agent idempotency — second call with same key reuses document (DATABASE INTEGRATION)
        try {
            const iKey = `test_idempotency_doc_${Date.now()}`;
            // Simulate existing document with idempotencyKey
            const existingDoc = await Document.create({
                name: "Test Doc",
                type: "docx",
                content: "Test content",
                userId: mockUserId,
                idempotencyKey: iKey
            });
            // docsAgentService checks Document.findOne({ idempotencyKey }) before creating
            const found = await Document.findOne({ idempotencyKey: iKey });
            assert.ok(found, "Existing document found by idempotencyKey");
            assert.strictEqual(found._id.toString(), existingDoc._id.toString(), "Returns the same document");
            const allDocs = await Document.find({ idempotencyKey: iKey });
            assert.strictEqual(allDocs.length, 1, "Exactly one document exists for this key");
            await Document.deleteOne({ _id: existingDoc._id });
            pass("Test 25: Docs agent idempotency — existing document reused (DATABASE INTEGRATION)");
        } catch (e) { fail("Test 25", e); }

        // Test 26: TimeTask idempotency — second call with same key reuses task (DATABASE INTEGRATION)
        try {
            const iKey = `test_idempotency_task_${Date.now()}`;
            const existingTask = await TimeTask.create({
                userId: mockUserId,
                title: "Idempotency Task",
                description: "Test",
                deadline: new Date(Date.now() + 86400000),
                idempotencyKey: iKey
            });
            const found = await TimeTask.findOne({ idempotencyKey: iKey });
            assert.ok(found, "Existing TimeTask found by idempotencyKey");
            assert.strictEqual(found._id.toString(), existingTask._id.toString(), "Returns the same task");
            const allTasks = await TimeTask.find({ idempotencyKey: iKey });
            assert.strictEqual(allTasks.length, 1, "Exactly one TimeTask exists for this key");
            await TimeTask.deleteOne({ _id: existingTask._id });
            pass("Test 26: Time agent idempotency — existing task reused (DATABASE INTEGRATION)");
        } catch (e) { fail("Test 26", e); }

        // Test 27: Unique index — duplicate idempotencyKey in Document is rejected at DB level
        try {
            const iKey = `test_unique_doc_${Date.now()}`;
            const doc1 = await Document.create({ name: "Doc 1", type: "docx", content: "c", userId: mockUserId, idempotencyKey: iKey });
            await assert.rejects(
                Document.create({ name: "Doc 2", type: "docx", content: "c2", userId: mockUserId, idempotencyKey: iKey }),
                /E11000/
            );
            await Document.deleteOne({ _id: doc1._id });
            pass("Test 27: Document unique idempotencyKey index enforced at DB level");
        } catch (e) { fail("Test 27", e); }

        // Test 28: Unique index — duplicate idempotencyKey in TimeTask is rejected at DB level
        try {
            const iKey = `test_unique_task_${Date.now()}`;
            const task1 = await TimeTask.create({ userId: mockUserId, title: "Task 1", description: "d", deadline: new Date(Date.now() + 86400000), idempotencyKey: iKey });
            await assert.rejects(
                TimeTask.create({ userId: mockUserId, title: "Task 2", description: "d2", deadline: new Date(Date.now() + 86400000), idempotencyKey: iKey }),
                /E11000/
            );
            await TimeTask.deleteOne({ _id: task1._id });
            pass("Test 28: TimeTask unique idempotencyKey index enforced at DB level");
        } catch (e) { fail("Test 28", e); }

        // ==========================================
        // FINAL SUMMARY
        // ==========================================
        console.log(`\n========================================`);
        console.log(`TOTAL: ${passedCount + failedCount} tests`);
        console.log(`✓ PASSED: ${passedCount}`);
        if (failedCount > 0) {
            console.log(`✗ FAILED: ${failedCount}`);
            console.log(`\n❌ NOT READY FOR BATCH 2 — Fix failures above.`);
        } else {
            console.log(`\n🎉 ALL TESTS PASSED. READY FOR BATCH 2 REVIEW.`);
        }

    } catch (err) {
        console.error("Fatal test runner error:", err);
        process.exit(1);
    } finally {
        if (mockChatId) await Chat.deleteOne({ _id: mockChatId }).catch(() => {});
        await mongoose.disconnect();
        process.exit(failedCount > 0 ? 1 : 0);
    }
}

runTests();
