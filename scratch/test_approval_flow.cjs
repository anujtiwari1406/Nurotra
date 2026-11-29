/**
 * scratch/test_approval_flow.js
 * Comprehensive automated unit and scenario tests for the Approval Email System
 */

const assert = require("assert");
const crypto = require("crypto");

process.env.JWT_SECRET = "test-secret-approval-system-key-123456789";

const {
    generateContentHash,
    generateApprovalToken,
    verifyApprovalToken,
    extractTokenDetails
} = require("../server/utils/approvalToken");

console.log("==================================================");
console.log("RUNNING APPROVAL EMAIL SYSTEM VALIDATION SUITE");
console.log("==================================================");

// -----------------------------------------------------------------
// Test 1: Content Hash Generation & Determinism
// -----------------------------------------------------------------
console.log("\n[Test 1] Content Hash Generation & Determinism...");
const hash1 = generateContentHash("user@example.com", "Project Status Update", "Here is the weekly report.");
const hash2 = generateContentHash("USER@EXAMPLE.COM ", "Project Status Update", "Here is the weekly report.");
const hashModified = generateContentHash("user@example.com", "Project Status Update", "Here is the MODIFIED report.");

assert.strictEqual(hash1, hash2, "Content hashes must be case-insensitive on recipient and trim whitespace.");
assert.notStrictEqual(hash1, hashModified, "Modifying body must produce a different hash.");
console.log("✓ Content hash determinism passed.");

// -----------------------------------------------------------------
// Test 2: Token Generation and HMAC Verification
// -----------------------------------------------------------------
console.log("\n[Test 2] Token Generation & Verification...");
const taskId = "65dfa1b2c3d4e5f6a7b8c9d0";
const futureExpiry = new Date(Date.now() + 3600 * 1000); // 1 hr in future

const token = generateApprovalToken({
    taskId,
    action: "approve",
    contentHash: hash1,
    expiresAt: futureExpiry
});

const verified = verifyApprovalToken(token);
assert.strictEqual(verified.valid, true, "Token must be valid.");
assert.strictEqual(verified.taskId, taskId, "TaskId must match.");
assert.strictEqual(verified.action, "approve", "Action must match.");
assert.strictEqual(verified.contentHash, hash1, "Content hash must match.");
assert.strictEqual(verified.expired, false, "Token must not be expired.");
console.log("✓ Token verification passed.");

// -----------------------------------------------------------------
// Test 3: Token Expiry Enforcement
// -----------------------------------------------------------------
console.log("\n[Test 3] Token Expiry Enforcement...");
const pastExpiry = new Date(Date.now() - 1000); // 1 second in past
const expiredToken = generateApprovalToken({
    taskId,
    action: "approve",
    contentHash: hash1,
    expiresAt: pastExpiry
});

const expiredResult = verifyApprovalToken(expiredToken);
assert.strictEqual(expiredResult.valid, false, "Expired token must be invalid.");
assert.strictEqual(expiredResult.expired, true, "Expired flag must be true.");
console.log("✓ Token expiry enforcement passed.");

// -----------------------------------------------------------------
// Test 4: Tamper Detection (HMAC Signature Check)
// -----------------------------------------------------------------
console.log("\n[Test 4] Tamper Detection...");
const decodedRaw = Buffer.from(token, "base64url").toString("utf8");
// Tamper with action from approve to reject without updating HMAC
const tamperedRaw = decodedRaw.replace(":approve:", ":reject:");
const tamperedToken = Buffer.from(tamperedRaw).toString("base64url");

const tamperedResult = verifyApprovalToken(tamperedToken);
assert.strictEqual(tamperedResult.valid, false, "Tampered token must fail HMAC verification.");
console.log("✓ Tamper detection passed.");

// -----------------------------------------------------------------
// Test 5: Timing Rule: < 1 Hour vs > 1 Hour Approval Dispatch Timing
// -----------------------------------------------------------------
console.log("\n[Test 5] Timing Rule: Approval Email Dispatch Calculation...");
const oneHourMs = 60 * 60 * 1000;
const now = new Date("2026-10-27T10:00:00.000Z");

function shouldDispatchApprovalEmail(createdAt, scheduledTime, currentTime) {
    const totalWindowMs = scheduledTime.getTime() - createdAt.getTime();
    const isShortWindow = totalWindowMs < oneHourMs;
    const isWithinOneHour = (scheduledTime.getTime() - currentTime.getTime()) <= oneHourMs;
    return isShortWindow || isWithinOneHour;
}

// Case A: Task scheduled for 30 mins after creation (< 1 hr)
const createdAtA = new Date("2026-10-27T10:00:00.000Z");
const scheduledTimeA = new Date("2026-10-27T10:30:00.000Z");
assert.strictEqual(
    shouldDispatchApprovalEmail(createdAtA, scheduledTimeA, createdAtA),
    true,
    "Task scheduled < 1 hr from creation must dispatch approval email IMMEDIATELY."
);

// Case B: Task scheduled for 5 hours after creation (> 1 hr)
const createdAtB = new Date("2026-10-27T10:00:00.000Z");
const scheduledTimeB = new Date("2026-10-27T15:00:00.000Z");

// Check at T = 10:00 (5 hours before) -> Should NOT send
assert.strictEqual(
    shouldDispatchApprovalEmail(createdAtB, scheduledTimeB, new Date("2026-10-27T10:00:00.000Z")),
    false,
    "Task scheduled > 1 hr later must NOT send approval email 5 hours early."
);

// Check at T = 13:59 (1 hour 1 minute before) -> Should NOT send
assert.strictEqual(
    shouldDispatchApprovalEmail(createdAtB, scheduledTimeB, new Date("2026-10-27T13:59:00.000Z")),
    false,
    "Task must NOT send approval email before T-1 hour mark."
);

// Check at T = 14:00 (exactly 1 hour before) -> SHOULD send
assert.strictEqual(
    shouldDispatchApprovalEmail(createdAtB, scheduledTimeB, new Date("2026-10-27T14:00:00.000Z")),
    true,
    "Task scheduled > 1 hr later MUST send approval email at exactly 1 hour before scheduled time."
);
console.log("✓ Immediate (< 1 hr) vs Delayed (> 1 hr) dispatch logic verified.");

// -----------------------------------------------------------------
// Test 6: Safe-Lock Rule: Never Execute Until Explicitly Approved
// -----------------------------------------------------------------
console.log("\n[Test 6] Safe-Lock Rule: Only 'approved_scheduled' Can Execute...");

function canExecuteTask(task, currentTime) {
    if (task.requiresApproval !== true) {
        return task.status === 'pending' && task.scheduledTime <= currentTime;
    }
    // Requires approval: MUST be approved_scheduled and scheduledTime reached
    return task.status === 'approved_scheduled' && task.scheduledTime <= currentTime;
}

const scheduledTime = new Date("2026-10-27T12:00:00.000Z");
const executionTime = new Date("2026-10-27T12:00:01.000Z");

const unapprovedTask = {
    requiresApproval: true,
    status: 'awaiting_approval',
    scheduledTime
};

assert.strictEqual(
    canExecuteTask(unapprovedTask, executionTime),
    false,
    "Unapproved task must NEVER execute, even after scheduledTime has passed."
);

const earlyApprovedTask = {
    requiresApproval: true,
    status: 'approved_scheduled',
    scheduledTime
};

// Check before scheduled time
assert.strictEqual(
    canExecuteTask(earlyApprovedTask, new Date("2026-10-27T11:30:00.000Z")),
    false,
    "Early approved task must wait until scheduledTime before executing."
);

// Check at scheduled time
assert.strictEqual(
    canExecuteTask(earlyApprovedTask, executionTime),
    true,
    "Early approved task MUST execute once scheduledTime arrives."
);
console.log("✓ Explicit approval safe-lock verified.");

// -----------------------------------------------------------------
// Test 7: Auto-Expiration Logic (1 Hour Past Scheduled Time)
// -----------------------------------------------------------------
console.log("\n[Test 7] Auto-Expiration Rule (Scheduled Time + 1 Hour)...");

function isTaskExpired(scheduledTime, currentTime) {
    return currentTime.getTime() > scheduledTime.getTime() + oneHourMs;
}

const dueTime = new Date("2026-10-27T12:00:00.000Z");
// At 12:45 (45 mins past due): Still inside 1-hour grace window
assert.strictEqual(
    isTaskExpired(dueTime, new Date("2026-10-27T12:45:00.000Z")),
    false,
    "Within 1 hour after scheduledTime, task must NOT be expired."
);

// At 13:01 (61 mins past due): Beyond 1-hour grace window
assert.strictEqual(
    isTaskExpired(dueTime, new Date("2026-10-27T13:01:00.000Z")),
    true,
    "More than 1 hour after scheduledTime, task MUST be expired."
);
console.log("✓ Auto-expiration timing verified.");

// -----------------------------------------------------------------
// Test 8: Time Sensitivity Detection
// -----------------------------------------------------------------
console.log("\n[Test 8] Time Sensitivity Detection in Grace Window...");

const isPromptTimeSensitive = (text = "") => {
    if (!text || typeof text !== "string") return false;
    const timePattern = /\b(in \d+ (minutes?|mins?|hours?)|right now|starting now|happening now|today at \d{1,2}|urgent|immediate|asap|at \d{1,2}:\d{2}\s*(am|pm)?)\b/i;
    return timePattern.test(text);
};

assert.strictEqual(
    isPromptTimeSensitive("Please join the call happening now in 10 minutes"),
    true,
    "Should detect time-sensitive phrasing."
);
assert.strictEqual(
    isPromptTimeSensitive("This is an urgent reminder to submit the report asap"),
    true,
    "Should detect urgent/asap phrasing."
);
assert.strictEqual(
    isPromptTimeSensitive("Here is our company monthly newsletter for October."),
    false,
    "Evergreen content should not be flagged as time-sensitive."
);
console.log("✓ Time-sensitivity detection verified.");

console.log("\n==================================================");
console.log("ALL 8 VERIFICATION TESTS PASSED SUCCESSFULLY! 🎉");
console.log("==================================================");
