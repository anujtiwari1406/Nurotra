# Follow-Up Coordination Design

## 1. Current Execution Lifecycle
The `followUpWorkerService.js` currently operates as follows:
1. **Trigger:** `setInterval` wakes up `processFollowUps()` every 60 seconds.
2. **Fetch:** `CommMessage.find({ "followUp.enabled": true, replyReceived: false, "followUp.nextFollowUpAt": { $lte: now } })` retrieves an array of due messages.
3. **Execute:** Iterates through the array, calling `executeFollowUp()`.
4. **LLM Call:** Pauses execution to wait for `openai.chat.completions.create`.
5. **Database Finalize:** `CommMessage.findByIdAndUpdate(..., { $set: { "followUp.enabled": false }})`
6. **Database Create:** Saves the newly generated follow-up draft.
7. **Notify:** Emits a Socket.IO alert and saves a chat message to the user.

## 2. Exact Race Condition
The fatal race window occurs exactly between **Step 2 (Fetch)** and **Step 5 (Database Finalize)**.
- `CommMessage.find()` reads records into memory but does NOT lock them in the database.
- The OpenAI API call takes 1.5 - 3.5 seconds.
- In a scaled environment (e.g., 4 Node.js processes), all 4 instances will trigger their `setInterval` simultaneously.
- All 4 instances will fetch the exact same due messages, generate 4 concurrent LLM calls for the same message, write 4 duplicate drafts to the database, and bombard the user with 4 Socket.IO notifications.

## 3. Proposed Minimal Coordination Mechanism (Atomic MongoDB Update)
We do not need to install Redis locks or BullMQ. We can use MongoDB's native atomic `findOneAndUpdate()` coupled with a clever use of the existing `"followUp.nextFollowUpAt"` field to implement an implicit "lease" lock.

Instead of fetching all records at once, the worker will use a `while(true)` loop to atomically fetch and claim one record at a time by pushing its deadline into the future.

**Proposed Logic (`followUpWorkerService.js`):**
```javascript
let originalMsg;
while (true) {
    // Atomic Claim: Fetch ONE record and push its deadline 5 minutes into the future
    originalMsg = await CommMessage.findOneAndUpdate(
        { 
            "followUp.enabled": true, 
            replyReceived: false, 
            "followUp.nextFollowUpAt": { $lte: new Date() } 
        },
        { 
            // The Claim: Hide this record from other workers for 5 minutes (the "lease")
            $set: { "followUp.nextFollowUpAt": new Date(Date.now() + 5 * 60 * 1000) } 
        },
        { new: true }
    );
    
    if (!originalMsg) break; // No more due records available

    await this.executeFollowUp(originalMsg);
}
```

## 4. Crash/Recovery Behavior
This design inherently handles process crashes without adding new schema fields:
- **Process crashes immediately after claim (during LLM call):** The record's `nextFollowUpAt` was shifted 5 minutes into the future. Its `followUp.enabled` flag is still `true`. When 5 minutes elapse, the record will once again match the query (`$lte: new Date()`) and another active process will pick it up automatically.
- **No permanent stuck states:** There is no explicit "locked" boolean that could get stuck on `true`. The lock is purely temporal.

## 5. Feature Preservation Analysis
- **Follow-up detection:** Operates identically; relies on the same boolean flags.
- **LLM draft generation:** Unchanged.
- **Draft storage & Notification:** Unchanged.
- **Retry behavior:** Improved. If OpenAI times out, the 5-minute temporal shift acts as a natural backoff/retry mechanism.

## 6. Failure Scenarios
- **LLM Fails (e.g., 429 Too Many Requests):** The code currently catches the error and logs it. Because we shifted the deadline by 5 minutes, it will automatically retry in 5 minutes instead of the next 60-second tick, helping alleviate rate limits.
- **Database Write Fails (Draft creation):** `enabled` is never set to false. The temporal lock expires in 5 minutes and it is safely retried.
- **Duplicate Prevention:** `findOneAndUpdate` is atomic at the database level. If 4 Node instances attempt to claim the same record simultaneously, MongoDB will only return the record to 1 instance. The other 3 instances will receive `null` or a different record.

## 7. Concurrency Verification Plan
To verify this locally without touching production code or hitting the OpenAI API, we can use a standalone Node script:
- **TEST 1 (Basic Execution):** Insert a mock `CommMessage`. Call `processFollowUps()`. Verify 1 draft is created.
- **TEST 2 (Concurrency Integrity):** Write a script that executes `processFollowUps()` 10 times concurrently via `Promise.all()`. Mock the OpenAI library to just `await setTimeout(2000)`. Assert that exactly 1 draft is created and exactly 1 worker received the record.
- **TEST 3 (Crash Recovery):** Mock the OpenAI library to `throw new Error("Crash!")`. Run the worker. Verify that the original message retains `"followUp.enabled": true` and `"followUp.nextFollowUpAt"` is exactly `now + 5 minutes`.

## 8. Files that would be modified
- `server/services/followUpWorkerService.js` (Replacing lines 38-43 with the `while/findOneAndUpdate` loop).

## 9. Files that must NOT be modified
- Database schema (`CommMessage.js`).
- ANY other worker service.
- `package.json` (no new dependencies).

## 10. Expected performance impact
- **Read Latency:** Replaces one bulk `.find()` with sequential `.findOneAndUpdate()` calls. For a queue of 10 items, this is 10 fast queries instead of 1. Given the low-throughput nature of daily follow-ups, this impact is invisible.
- **OpenAI Load:** Massive optimization. Eliminates 300% overhead by destroying duplicate concurrent executions.

## 11. Rollback plan
To roll back, simply replace the `while` loop with the previous `.find()` block. Because no database schema migrations are performed, the codebase can be downgraded seamlessly without causing data corruption or stranded locks.

---

### SAFE TO IMPLEMENT?
**YES.**
This design cleanly resolves the critical concurrency race condition using existing atomic MongoDB operators and existing schema fields. It inherently provides crash recovery through temporal shifting, prevents OpenAI duplicate charges, and preserves all current user-facing application logic.
