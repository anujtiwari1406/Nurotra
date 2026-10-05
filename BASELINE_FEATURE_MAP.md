# Nurotra Baseline Feature Map

This document establishes the current baseline of the Nurotra system architecture and feature set prior to any performance refactoring or architectural modifications.

---

## 1. Major User-Facing Features & Orchestrator Flows
**Feature:** Chat/Orchestrator Execution
- **Trigger:** User sends a natural language message in the UI.
- **API/Worker:** `/api/orchestrator` / `orchestratorController.runMission`
- **Database:** Reads `User`, `NuroMemory`, `Contact`, `Chat`, `Message`; writes new `Message`, `MissionExecution`.
- **Redis:** Potential session cache; no heavy data caching identified.
- **LLM Calls:** Sequential cascade (`intentAnalyzer`, `classifier`, `contentGenerator`, `temporalPlanner`).
- **Queue Involvement:** None directly (handled synchronously) unless delayed/scheduled.
- **Expected Result:** Live Socket.IO stream of thought process, followed by final action execution or document generation.
- **State Transitions:** `pending` -> `analyzing` -> `executing` -> `completed`/`failed`.

## 2. Authentication Flows
- **Trigger:** User accesses `/api/auth/google` or standard login.
- **API:** `/api/auth/*` (using Passport.js Google OAuth20 and JWTs).
- **Database:** Reads/Writes `User` document.
- **LLM Calls:** None.
- **Expected Result:** JWT issued, user session established.

## 3. Document Generation Flows
- **Feature:** Autonomous Document/Presentation Creation
- **Trigger:** Explicit user request via Orchestrator or direct `/api/docs-agent` route.
- **API/Worker:** `docsAgentService`
- **Database:** Reads `User`, `NuroMemory`; writes `Document` metadata.
- **LLM Calls:** Heavy generation calls (e.g. `gpt-4o`).
- **Expected Result:** File (DOCX, PPTX, XLSX) generated using `docx`, `pptxgenjs`, `exceljs` and saved to Cloudinary/S3. Client receives a download link.

## 4. Scheduled-Task & Temporal Flows (Time Agent)
- **Feature:** Autonomous delayed task execution
- **Trigger:** User sets a future deadline, or agent detects one.
- **Worker:** `temporalWorkerService` (BullMQ) & `timeAgentService` (`setInterval`)
- **Database:** Reads/Writes `OrchestraSchedule`, `TimeTask`, `ScheduledTask`.
- **LLM Calls:** `gpt-4o-mini` (Intent parsing and execution via `runMission`).
- **Queue:** BullMQ `temporal-tasks`.
- **Expected Result:** Task executes at target time. If non-delegatable, pauses for user consent via Email/Push notification.
- **State Transitions:** `scheduled` -> `executing` -> `completed` / `awaiting_consent`.

## 5. Email Triage, Digest & Follow-up Flows
**Feature:** Gmail Scraping & Daily Digests
- **Trigger:** 15m `setInterval` (Scrape) / 5m `setInterval` (Digest slots).
- **Worker:** `emailDigestWorkerService`
- **Database:** Bulk reads `User`; Bulk writes `InboxEmail`, `EmailDigestLog`.
- **LLM Calls:** `emailTriageService` (per email), Summary Generator (per digest).
- **Expected Result:** Daily digest push/socket event sent to user.

**Feature:** Automated Email Follow-Ups
- **Trigger:** 60s `setInterval`.
- **Worker:** `followUpWorkerService`
- **Database:** Reads `CommMessage`; writes new draft `CommMessage`.
- **LLM Calls:** `gpt-4o-mini` draft generation.
- **Expected Result:** Draft follow-up created, Socket.IO notification sent to user for approval.

## 6. Action & Web Execution Flows
- **Feature:** Deep Web Execution / Form Automation
- **Trigger:** User requests external action (e.g., "Apply for job").
- **Worker:** `actionAgentService` (BullMQ)
- **Queue:** BullMQ `action-workflow-queue`
- **LLM Calls:** `parseActionIntent`, `aiService.generateWithFallback`.
- **Expected Result:** Background Playwright/Puppeteer execution or API integrations.

---

## Technical Infrastructure Baseline

### All Major API Routes
- `/api/auth` (Passport, JWT)
- `/api/orchestrator` (Mission control)
- `/api/chat`, `/api/message` (History)
- `/api/docs-agent` (Document creation)
- `/api/time-agent`, `/api/execution`, `/api/action-agent` (Agent controls)
- `/api/brand`, `/api/influencer`, `/api/match` (Domain specific routes)
- `/api/notifications` (WebPush)

### All BullMQ Queues and Workers
1. **`temporalWorkerService`**: Queue `temporal-tasks` | Concurrency: 5
2. **`actionAgentService`**: Queue `action-workflow-queue` | Concurrency: 5

### All Scheduled/Background Workers (`setInterval`)
1. **`emailDigestWorkerService`**: 15m (Scrape), 5m (Digest checks).
2. **`followUpWorkerService`**: 60s (Draft generation).
3. **`timeAgentService`**: 30s (Scheduled task polling).
4. **`orchestratorService.startProactiveAgency()`**: Unspecified interval, proactive user pings.

### All LLM Callers (OpenAI instances)
- `aiService.js` (Core wrapper)
- `intentAnalyzer.js`, `classifier.js`, `contentGenerator.js`
- `temporalPlanner.js`, `timeAgentService.js`, `docsAgentService.js`
- `emailDigestWorkerService.js`, `followUpWorkerService.js`
- `visionParser.js`

### MongoDB-Heavy Workflows
- **`emailDigestWorkerService`**: Heavy bulk querying and upserting of `InboxEmail` every 15 minutes.
- **`timeAgentService`**: Continuous polling of `ScheduledTask` and `TimeTask` every 30 seconds.

### Redis-Heavy Workflows
- **BullMQ**: Job state tracking for `temporal-tasks` and `action-workflow-queue`.
- No explicit deep caching layer (e.g. no `redis.get/set` used for LLM deduplication currently).

### WebSocket / Socket.IO Workflows
- Initialized in `server.js` and wrapped in `socketHandler.js`.
- Used extensively for **live streaming LLM thoughts** (`orchestra_update` events).
- Emits real-time alerts (`followup_alert`, `email_digest`).

---

## CURRENT VERIFICATION CAPABILITY

**What can currently be automatically tested:**
- **NOTHING.** 
- Inspection of `package.json` revealed `"test": "echo \"Error: no test specified\" && exit 1"`. There is no Jest, Mocha, or Vitest configuration. There are no automated unit tests, integration tests, or API smoke tests currently written for the backend codebase.

**What can only be manually tested:**
- **Everything.**
- Any architectural change must be verified manually by starting the local development server (`npm run dev`), logging into the UI, connecting a test Gmail account, and manually triggering the Orchestrator, Time Agent, or Docs Agent via the chat interface.

**What cannot currently be verified (even manually):**
- **Production Concurrency Scale:** We cannot manually verify how the system behaves under the load of 4 Node processes executing `setInterval` loops simultaneously. Testing this requires a dedicated load-testing script and a local Redis cluster, which do not exist in the repository.
- **LLM Fallback/Rate Limit Safety:** We cannot verify if the system gracefully recovers from OpenAI `429` responses without forcibly exhausting an API key limit.
