# Scheduled Work Coordination Audit

## 1. Executive Summary
This audit provides a comprehensive analysis of Nurotra's scheduled and background tasks to determine behavior when scaled across multiple Node.js processes. 
**CONFIRMED FINDING:** The application relies entirely on uncoordinated `setInterval` loops for its primary background workflows (`emailDigestWorkerService`, `followUpWorkerService`, `timeAgentService`, `temporalWorkerService`). If scaled to multiple processes, this architecture guarantees duplicate executions, overlapping LLM requests, and duplicate database writes.

## 2. Complete Scheduled-Work Inventory

| Service / Location | Mechanism | Trigger Frequency | Purpose |
| :--- | :--- | :--- | :--- |
| **`timeAgentService.js`** | `setInterval` | 30s | Polls `ScheduledTask` for execution. |
| **`temporalWorkerService.js`** | `setInterval` | 10s | Fallback polling for BullMQ (checks `OrchestraSchedule` & `TimeTask`). |
| **`followUpWorkerService.js`** | `setInterval` | 60s | Drafts email follow-ups for pending `CommMessage` records. |
| **`emailDigestWorkerService.js`**| `setInterval` | 15m (Scrape), 5m (Digest)| Scrapes Gmail and generates LLM summaries. |
| **`orchestratorService.js`** | `setInterval` | 5m | Proactive agency loop (currently dummy implementation). |
| **`browserAgentService.js`** | `setInterval` | Heartbeats | Playwright session cleanup / heartbeat. |
| **`orchestratorController.js`** | `setInterval` | Heartbeats | Emits socket heartbeats during long-running execution. |

## 3. Execution Lifecycle Analysis

### A. `followUpWorkerService.js`
- **TRIGGER:** `setInterval` every 60s.
- **FETCH:** `CommMessage.find({ status: 'pending_followup' })`
- **SELECT TASK:** Iterates through results.
- **CLAIM/LOCK:** NONE.
- **LLM/API CALL:** `openai.chat.completions.create` (Drafts email).
- **DATABASE WRITE:** `CommMessage.findByIdAndUpdate(msg._id, { status: 'draft_ready' })`
- **NOTIFICATION:** Socket.IO emit to user.
- **COMPLETE:** Moves to next message.
- **RACE WINDOW (CONFIRMED):** `FETCH → LLM CALL → DATABASE WRITE`. The window is the duration of the OpenAI call. Multiple processes will fetch the same pending records and generate duplicate LLM drafts simultaneously.

### B. `temporalWorkerService.js` (Fallback Loop)
- **TRIGGER:** `setInterval` every 10s.
- **FETCH:** `OrchestraSchedule.find({ status: 'scheduled' })`
- **CLAIM/LOCK:** `task.status = 'executing'; await task.save();`
- **LLM/API CALL:** `orchestratorController.runMission`
- **DATABASE WRITE:** `task.status = 'completed'; await task.save();`
- **RACE WINDOW (CONFIRMED):** `FETCH → CLAIM`. The window is the time between `.find()` and `.save()`. If two processes run simultaneously, both will fetch the record, set it to `executing` in memory, save it, and then both will execute the mission.

## 4. Multi-Process Behavior

**Assume 4 Node.js Processes:**
- **Can multiple processes execute the same task?** **CONFIRMED YES.** 
- **Can multiple LLM calls be generated?** **CONFIRMED YES.** `followUpWorkerService` and `emailDigestWorkerService` will generate 4 LLM calls for a single task.
- **Can duplicate database writes occur?** **CONFIRMED YES.** 
- **Can duplicate notifications occur?** **CONFIRMED YES.** Socket.IO emits and emails are sent directly from the unguarded loops.
- **Can a task be lost?** **THEORETICAL.** If a DB race condition causes an overwrite to a completed state before execution finishes.
- **Can a task become permanently stuck?** **CONFIRMED YES.** In `temporalWorkerService`, if a process crashes during `executeTask`, the task remains in `status: 'executing'` forever.
- **What happens if the process crashes during execution?** **CONFIRMED.** The task is stuck executing. There is no heartbeat or TTL monitoring.

## 5. Race-Condition Analysis
The most dangerous pattern identified is **FETCH → LLM CALL → CLAIM**:
In `followUpWorkerService` and `emailDigestWorkerService`, the system queries the database for work, performs an expensive, slow API call to OpenAI, and *then* writes the result to the DB. During that slow API call, the other 3 Node processes will wake up, query the database, see the same work as "pending", and initiate their own duplicate LLM calls.

## 6. Redis Architecture Audit
- **Redis Clients:** Used exclusively by BullMQ (`new Queue`, `new Worker`).
- **Connections:** Reused effectively for BullMQ.
- **Key Patterns:** BullMQ standard prefixes (`bull:temporal-tasks:*`).
- **Distributed-Lock Libraries:** None installed (No `redlock`).
- **Connection Pooling:** Handled internally by BullMQ/ioredis.
- **Can it support coordination?** **CONFIRMED.** The existing Redis infrastructure can support coordination natively via BullMQ repeatable jobs or simple `SET NX` locks without adding new dependencies.

## 7. MongoDB Claim/Locking Audit
- **Current Behavior:** Uses `.find()` followed by ORM `.save()`. This is NOT atomic.
- **Atomic Capabilities (CONFIRMED):** MongoDB supports atomic state transitions using `findOneAndUpdate`. 
  - Example: `findOneAndUpdate({ _id, status: 'pending' }, { $set: { status: 'executing', lockedAt: new Date() } })`. 
- **Existing Locks:** No execution IDs, ownership fields, lease fields, or version fields (`__v` is present via Mongoose but not actively used for optimistic concurrency control).

## 8. BullMQ Architecture Audit
- **Existing Queues:** `temporal-tasks`, `action-workflow-queue`.
- **Concurrency:** Properly configured (5).
- **Delayed Jobs:** Used in `temporalWorkerService.scheduleTask`.
- **Repeatable Jobs:** Supported by BullMQ but currently UNUSED.
- **Failure Handling:** Basic `on('failed')` listeners, but robust internal retry and stalled job recovery mechanics exist within BullMQ.
- **Potential (CONFIRMED):** All `setInterval` polling workflows (`emailDigestWorkerService`, `followUpWorkerService`, `timeAgentService`) could potentially be represented as BullMQ repeatable/delayed jobs.

## 9. Failure/Recovery Analysis
- **Crash Recovery (PROBABLE):** `temporalWorkerService` has a rudimentary crash recovery engine that looks for `MissionExecution` in `FAILED` state where `isResumable: true`. However, tasks stuck in `executing` (due to an OOM or process kill) are never recovered because they never transition to `FAILED`.
- **Lock Expiration:** Non-existent.

## 10. Coordination Strategy Comparison

### A. Redis Distributed Lock (SET NX)
- **Duplicate Prevention:** High. Prevents the fetch/execute cycle on overlapping nodes.
- **Crash Recovery:** Good. Locks have a TTL; if a process crashes, the lock expires.
- **Failure Scenarios:** Redis connectivity loss drops all locks.
- **Required Code Changes:** Wrapper function around every `setInterval` payload.

### B. Atomic MongoDB Claim (`findOneAndUpdate`)
- **Duplicate Prevention:** High. Only one query succeeds in shifting the status.
- **Crash Recovery:** Poor. Requires a separate background job to hunt for "stale" executing tasks (e.g., `lockedAt < now - 10 mins`) and reset them.
- **Required Code Changes:** Rewrite all `.find()` calls in workers.

### C. BullMQ Scheduled/Repeatable Jobs
- **Duplicate Prevention:** Absolute. BullMQ handles single-execution guarantees across nodes via Lua scripts.
- **Crash Recovery:** Automatic (Stalled job recovery).
- **Compatibility:** Excellent, as BullMQ is already in use.
- **Required Code Changes:** Moderate to High. Moving `setInterval` logic into BullMQ Queue definitions.

### D. Separate Scheduler Process
- **Duplicate Prevention:** Absolute (only 1 process exists).
- **Crash Recovery:** Requires external process monitor (PM2/Docker) to restart it.
- **Compatibility:** Disrupts current deployment architecture.

## 11. Feature-Regression Risks
- **Time Agent & Orchestrator:** Moving from MongoDB polling to BullMQ delays might shift execution timing by milliseconds, but is fundamentally safer.
- **Email Digest:** Shifting to BullMQ means the 15-minute scraper must distribute "scrape user X" sub-jobs rather than doing an `await` loop locally. Changing this could break the current rate-limit delays (`INTER_USER_DELAY_MS`).

## 12. Recommended Target Architecture
**BullMQ Repeatable Jobs (Approach C).** 
Since Redis and BullMQ are already wired into the application, replacing the unguarded `setInterval` loops with BullMQ repeatable jobs is the most robust, enterprise-grade solution. It eliminates manual locking logic and provides built-in stalled job recovery.

## 13. Minimal Migration Plan
1. Convert `followUpWorkerService` 60s interval to a BullMQ repeatable job.
2. Convert `emailDigestWorkerService` 15m/5m intervals to BullMQ repeatable jobs.
3. Remove the MongoDB polling fallback in `temporalWorkerService` entirely.
4. Convert `timeAgentService` 30s interval to BullMQ delayed/repeatable tasks.

## 14. Rollback Strategy
Keep the `setInterval` functions in the codebase but wrap them in an environment toggle (`USE_BULLMQ_SCHEDULER=true`). If BullMQ repeats fail, flip the env var back to fallback to the legacy `setInterval` loops (for 1 Node process environments).

---

## SAFE TO IMPLEMENT?
**NO.**

**Missing Information explicitly needed:**
Before migrating `emailDigestWorkerService` to BullMQ, we must understand the strict requirements around the `INTER_USER_DELAY_MS` rate limit logic. BullMQ distributes jobs concurrently, which would violate the sequential user-by-user pacing currently enforced by the `setInterval` loop. We need an explicitly defined cross-worker rate-limiting strategy for external APIs (Gmail, OpenAI) before parallelizing this workload.
