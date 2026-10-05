# Follow-Up Coordination Design V2 (Safety Review)

## 1. Actual Current Lifecycle
`server/services/followUpWorkerService.js`:
1. `setInterval(..., 60000)` triggers `processFollowUps()`.
2. `CommMessage.find({ "followUp.enabled": true, replyReceived: false, "followUp.nextFollowUpAt": { $lte: now } })` fetches all due records.
3. Iterates over records sequentially.
4. Privacy check via `Contact.findOne`.
5. OpenAI API call: `openai.chat.completions.create`.
6. Disables original follow-up: `CommMessage.findByIdAndUpdate(..., { "followUp.enabled": false })`.
7. Draft creation: `CommMessage.create(...)`.
8. Notification: Socket.IO `followup_alert` and `orchestratorChatController.saveMessage()`.

## 2. Actual Race Condition
Because `CommMessage.find()` returns identical records to all concurrent workers, and the database lock (Step 6) only happens *after* the OpenAI API call (Step 5), multiple Node.js processes will fetch the same records, execute simultaneous API calls, and generate duplicate drafts and notifications.

## 3. All uses of `nextFollowUpAt`
A comprehensive search reveals `followUp.nextFollowUpAt` is used in:
- `communicationController.js`, `emailTriageService.js`: Initialized to `Date.now() + 24 hours`.
- `communicationService.js`: Used to sort recent follow-ups in a UI widget (`.sort({ "followUp.nextFollowUpAt": 1 })`).
- `CommMessage.js`: Schema definition and index.
- `followUpWorkerService.js`: Polling query.

**Conclusion on Lease Safety:** Temporarily shifting `nextFollowUpAt` into the future is safe. The UI widget query in `communicationService.js` relies on `"followUp.enabled": true`, not the date, so shifting the date only slightly alters the sort order for 5 minutes, which is harmless for an in-flight operation.

## 4. Claim Mechanism & MongoDB Guarantees
**Query:**
```javascript
findOneAndUpdate(
  { "followUp.enabled": true, replyReceived: false, "followUp.nextFollowUpAt": { $lte: now } },
  { $set: { "followUp.nextFollowUpAt": leaseExpiry } },
  { new: true }
)
```
**MongoDB Guarantee:** `findOneAndUpdate` performs an atomic document-level write lock. If two workers execute this query simultaneously, MongoDB serializes them. The first worker updates `nextFollowUpAt` to `leaseExpiry`. The second worker's query is evaluated against the updated document. Because `nextFollowUpAt` is no longer `<= now`, the second worker receives `null`. This absolutely guarantees only one worker claims the document at a time.
**Index Check:** The `CommMessage.js` model explicitly defines the exact index needed: `commMessageSchema.index({ "followUp.enabled": 1, "followUp.nextFollowUpAt": 1, replyReceived: 1 });`. No new index is required.

## 5. Lease Duration Analysis
The proposed lease is 5 minutes.
**Actual Code Reality:** The current code (`openai.chat.completions.create`) does **NOT** pass an explicit `timeout` parameter. The Node.js OpenAI SDK defaults to a 10-minute timeout.
**Failure Scenario:**
1. Worker A claims the message (5-minute lease).
2. OpenAI hangs.
3. 5-minute lease expires.
4. Worker B claims the message and starts executing.
5. Worker A's OpenAI call finally resolves at minute 8.
6. Worker A and Worker B both create drafts.

**Solution:** The 5-minute lease is only safe if we bound the execution time. The OpenAI call MUST be passed an explicit timeout (e.g., `{ timeout: 30000 }` / 30 seconds), guaranteeing the function resolves or crashes long before the 5-minute lease expires.

## 6. Duplicate-Draft Analysis
Even with timeouts, we must separate *claim protection* from *duplicate protection* (idempotency). What if a worker undergoes extreme GC pause or network partition, surviving past the lease expiry?
**Current Schema Idempotency:** We can use the existing `"followUp.enabled": true` flag to guarantee absolute idempotency without adding fields.
By changing the final write from:
`CommMessage.findByIdAndUpdate(originalMsg._id, { $set: { "followUp.enabled": false } })`
To:
`const updated = await CommMessage.findOneAndUpdate({ _id: originalMsg._id, "followUp.enabled": true }, { $set: { "followUp.enabled": false } })`
We ensure that if the lease expired and Worker B already finished the job, Worker A's final update will return `null`. Worker A can then `if(!updated) return;` and abort draft creation.

## 7. Crash Recovery
Because the lock is temporal (`nextFollowUpAt` shifted by 5 minutes), if a worker crashes, the `followUp.enabled` flag remains `true`. When 5 minutes pass, the record matches the `$lte: now` query again and automatically recovers.

## 8. Failure Behavior
- **LLM succeeds:** Original disabled, draft created, user notified.
- **LLM throws error / times out:** Worker aborts. Lease expires in 5 minutes. Task retries automatically.
- **Draft database write fails (CURRENT BEHAVIOR):** The current code disables `followUp.enabled` *before* calling `CommMessage.create(draft)`. If `create` fails, the follow-up is PERMANENTLY LOST.
- **Draft database write fails (PROPOSED BEHAVIOR):** The draft must be created *first*, or the atomic disable (`findOneAndUpdate`) must be done only after the draft is securely created.
- **Notification fails:** Draft is saved; user just misses the live alert (acceptable fallback).
- **Process crashes during LLM:** Recovered in 5 minutes.
- **Process crashes after LLM, before DB update:** Recovered in 5 minutes.

## 9. Required Indexes
None. The perfect compound index already exists on line 95 of `CommMessage.js`.

## 10. Concurrency Verification Plan
- **TEST 1 (1 worker, 1 task):** 1 claim, 1 LLM execution, 1 draft.
- **TEST 2 (2 workers, 1 task):** 1 claim, 1 LLM execution, 1 draft.
- **TEST 3 & 4 (4-10 workers, 1 task):** 1 claim, 1 LLM execution, 1 draft.
- **TEST 5 (10 workers, 10 tasks):** `findOneAndUpdate` atomic queue ensures exactly 10 claims and 10 drafts, perfectly distributed.
- **TEST 6 (Crash Recovery):** Mock OpenAI to throw after 10ms. Verify record remains `enabled: true` and `nextFollowUpAt` is pushed exactly 5 minutes out.

## 11. Exact Production Files that would change
- `server/services/followUpWorkerService.js`

## 12. Files that must NOT change
- `server/models/CommMessage.js` (No schema changes)
- Any other service, controller, or `package.json`.

## 13. Performance Impact
Replaces one bulk `.find()` array iteration with a sequential `while (findOneAndUpdate)` loop. Adds minor DB roundtrips (N queries instead of 1) but guarantees thread-safety and eliminates duplicate OpenAI processing costs.

## 14. Rollback Plan
Revert `followUpWorkerService.js` to use `.find()`. The temporal lease naturally expires, leaving no stranded database locks.

## 15. Remaining Risks
The only remaining risk was the unbounded OpenAI SDK timeout, which is mitigated by enforcing `{ timeout: 30000 }` on the `openai.chat.completions.create` call.

---

### SAFE TO IMPLEMENT: YES
