# OpenAI Workload & Concurrency Audit

## Executive Summary
This audit traces every code path in the Nurotra repository that initiates LLM calls. It calculates the maximum theoretical concurrency under scale (4 Node processes) and identifies severe architectural bottlenecks including "duplicate execution storms" caused by unguarded `setInterval` loops running across multiple Node instances.

## 1. Core Worker & Service Definitions

### A. BullMQ Workers
BullMQ inherently uses Redis for job locking, meaning jobs are distributed safely across Node processes.

**1. `temporalWorkerService`**
- **Trigger:** BullMQ queue `temporal-tasks` & MongoDB polling fallback.
- **Concurrency:** `5` (hardcoded).
- **Scale (4 Nodes):** Max 20 simultaneous jobs.
- **LLM Usage:** Invokes `orchestratorController.runMission`, which branches into `intentAnalyzer`, `timeAgent`, `docsAgent`, etc. (Multiple sequential calls per job).

**2. `actionAgentService` (Worker)**
- **Trigger:** BullMQ queue `action-workflow-queue`.
- **Concurrency:** `5` (hardcoded).
- **Scale (4 Nodes):** Max 20 simultaneous jobs.
- **LLM Usage:** Calls `aiService.generateWithFallback()` for intent parsing and rule extraction.

### B. setInterval Workers
These workers run background polling loops. **CRITICAL FINDING:** None of these implement Redis distributed locks (e.g., `redlock`), meaning if 4 Node processes are running, *all 4 processes execute the same loops simultaneously*.

**3. `emailDigestWorkerService`**
- **Trigger:** `setInterval` every 15 mins (Scraper) & every 5 mins (Digest).
- **LLM Usage:** 
  1. `classifyAndStore` (via `emailTriageService`) for EVERY fetched email.
  2. `_generateDigestSummary` (`gpt-4o-mini`) for every user with pending emails.
- **Scale (4 Nodes):** If 50 users have emails, all 4 processes fetch them, triggering `4 * 50 = 200` overlapping LLM requests to summarize the exact same data.

**4. `followUpWorkerService`**
- **Trigger:** `setInterval` every 60 seconds.
- **LLM Usage:** Iterates `CommMessage.find()` for due follow-ups and calls `openai.chat.completions.create` (`gpt-4o-mini`) to generate a draft.
- **Scale (4 Nodes):** Because the DB lock (`findByIdAndUpdate`) happens *after* the OpenAI call, all 4 processes will grab the same pending follow-up, make 4 simultaneous LLM calls, and generate 4 duplicate draft emails.

**5. `timeAgentService` (ScheduledTaskWorker)**
- **Trigger:** `setInterval` every 30 seconds.
- **LLM Usage:** Iterates `ScheduledTask.find()` and triggers `runMission` on due tasks.
- **Scale (4 Nodes):** All 4 processes will grab the same pending task. `runMission` will be executed 4 times concurrently for the same task.

### C. Synchronous API Routes
- **`orchestratorRoutes`, `chatRoutes`, `docsAgentRoutes`:** Triggered by user HTTP requests.
- **LLM Usage:** Direct user interaction. Max concurrency equals active user count.

---

## 2. Theoretical Maximum Concurrent LLM Requests

We calculate the maximum simultaneous OpenAI connections established by the backend, assuming an active queue, 50 users due for email digests, and 10 follow-ups due.

| Metric | 1 Node Process | 2 Node Processes | 4 Node Processes (Target) |
| :--- | :--- | :--- | :--- |
| **BullMQ Jobs (Temporal + Action)** | 10 | 20 | 40 |
| **Email Digest Summaries** | 50 | 100 | 200 |
| **Follow-Up Drafts** | 10 | 20 | 40 |
| **TimeAgent Missions** | 5 | 10 | 20 |
| **User HTTP Requests (Assumed peak)** | 20 | 40 | 80 |
| **TOTAL SIMULTANEOUS LLM CALLS** | **95** | **190** | **380** |

**Conclusion:** At 4 Node processes, the system can attempt up to **380 simultaneous LLM calls**. 
With an OpenAI Tier 1/2 limit of 500 Requests Per Minute (RPM), this burst will immediately trigger `429 Too Many Requests` rate limiting.

---

## 3. Bottleneck & Risk Identification

### CONFIRMED Risks
* **Duplicate LLM Calls & Retry Storms:** The `setInterval` workers (`emailDigestWorker`, `followUpWorker`, `timeAgentService`) do not use distributed locks. Running multiple Node instances causes duplicate fetches, duplicate LLM processing, and duplicate DB writes.
* **Request Bursts:** `emailDigestWorkerService` uses sequential `await` loops per user, but across 4 nodes, it generates massive instantaneous bursts of `gpt-4o-mini` calls when a slot opens (e.g., exactly at 08:00).
* **Missing Global Rate Limiter:** The backend has no central outgoing rate limiter (e.g., `p-limit` or Redis token bucket) regulating the total outbound requests to OpenAI.
* **API Key Sharing:** All workers, processes, and HTTP routes share the exact same `process.env.OPENAI_API_KEY`, meaning a background worker burst will crash live user chat experiences.

### PROBABLE Risks
* **Excessive Token Consumption:** Duplicate executions of `runMission` and `emailTriageService` due to the `setInterval` overlap will result in 4x token billing costs.
* **Queue Buildup:** If OpenAI responds with 429s, BullMQ will apply its exponential backoff. Because the queue concurrency is shared, new jobs will stall behind retrying jobs.

### THEORETICAL Risks
* **Memory Exhaustion:** Fetching and parsing massive JSONs from 380 simultaneous LLM connections across 4 instances may spike Node.js heap memory beyond 4GB, triggering OOM crashes.
