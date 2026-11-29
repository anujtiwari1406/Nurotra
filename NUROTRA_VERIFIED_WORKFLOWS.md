# Nurotra Verified Working Workflows (Basic to Advanced)

This document lists **only verified, end-to-end working workflows** in Nurotra, derived from direct inspection of the frontend (`src/`), backend (`server/`), Chrome extension (`nurotra-extension/`), and recent Smart Inbox / email-filtering updates.

> **Excluded (Not Wired Up):** `server/services/agents/websiteGenerator.js` exists in the repository but is not imported or called by any controller or service, so website generation is excluded.

---

## Tier 1: Basic Workflows (Single-Step & Core Platform)

### 1. Authentication, Onboarding & OAuth Integrations
- **Email/OTP & Google OAuth Login:** Register and log in via rate-limited auth endpoints, OTP verification, or Google OAuth20 (`server/routes/authRoutes.js`), followed by role-gated onboarding (`src/components/OnboardingModal.jsx`).
- **OAuth App Connections:** Connect **Gmail / Google Drive**, **Zoom**, **Microsoft 365**, and **Slack** via `server/routes/integrationRoutes.js` (plus a dedicated Google Agent identity for Action Agent).

### 2. Conversational Guard & Bilingual Chat (English + Hinglish)
- **Direct Small Talk & Basic Q&A:** Prompts sent to `POST /api/orchestrator/intent` (`server/routes/orchestratorRoutes.js`) classify `SMALL_TALK` and `BASIC_QA` (supporting both English and Hinglish) and return a direct response without triggering heavy agent pipelines.
- **Voice-to-Text Input:** Audio upload transcription via `POST /api/orchestrator/transcribe` using OpenAI Whisper with Google Gemini 1.5 Flash fallback (`server/routes/orchestratorRoutes.js`).

### 3. Single-Agent Document Creation & Management
- **Generate DOCX, PPTX, XLSX, PDF & Dashboards:** Triggered via the Orchestrator (`POST /api/orchestrator/execute`) or directly via Docs Agent (`POST /api/docs-agent/query` in `server/routes/docsAgentRoutes.js`), running the modular pipeline in `server/services/docsAgentService.js` and exporting `.docx`, `.pptx`, `.xlsx`, `.pdf`, or dashboard exports via `server/services/cloudExportService.js`.
- **Project & Document CRUD + Local/Cloud Save:** Create, search, edit, and delete projects and documents, extract metadata, and save locally or upload to R2/S3 (`server/controllers/docsAgentController.js`).

### 4. Basic Communication & Contact Memory
- **Draft, Personalize & Send Emails:** Draft emails, request user approval, and send via Gmail/`EmailAdapter` (`draft_message`, `send_message` in `server/services/communicationService.js`).
- **Group Contact Memory:** Save and resolve named contact groups (e.g., *"save these emails as Team Nurotra"*) and address emails to group aliases (`manage_contacts`, `resolveGroupContacts` in `server/services/communicationService.js`).
- **Recall History & Retry Failed Messages:** Query past sent communications (`recall_history`) or retry failed dispatches (`retry_failed`).

### 5. Brand–Influencer Collaboration Workflows
- **Profile Setup & Weighted Matching:** Brands and Influencers complete onboarding/matching forms and run weighted scoring (niche 30%, content type 20%, platform 20%, engagement 10%, budget 10%, followers 5%, goal 5%) via `POST /api/match/brand` and `POST /api/match/influencer` (`server/controllers/matchController.js`).
- **Collab Chat, Deliverables, Safety & Insights:** Real-time chat, deliverable tracking, safety/trust views, and Nuro Memory post-mortem insights (`src/pages/CollabInsights.jsx`, `server/routes/nuroRoutes.js`).

---

## Tier 2: Intermediate Workflows (Context-Grounded & Single-Pipeline)

### 6. Multimodal & Grounded Document Generation
- **Image / Screenshot / QR-to-Document:** Attach images (e.g., lecture plans, screenshots, Wooclap QR codes); `POST /api/orchestrator/intent` short-circuits image attachments to `TASK_REQUEST` (`server/routes/orchestratorRoutes.js`), extracts text via `visionParser`, and grounds the generated PPTX/DOCX on the extracted content (`server/controllers/orchestratorController.js`).
- **File, URL & Auto-Memory Grounding:** Upload PDFs/docs (`POST /api/docs-agent/analyze`), pass web links, or let `docsAgentService` auto-ground from `resourceEngineService`, local workspace/scratch files, and **verified human-only `InboxEmail` records** (explicitly excluding brand/social/noreply emails in `server/services/docsAgentService.js`).
- **Iterative Document Editing:** Detect edit intents (`edit`, `update`, `revise`), resolve the prior `Document` via `resourceEngineService.autoGround`, and preserve existing sections while modifying content (`server/controllers/orchestratorController.js`).

### 7. Smart Inbox, Email Triage & One-Click Reply
- **Zero-Token Noise Filtering + AI Triage:** `server/services/emailTriageService.js` filters out social/brand domains (`linkedin.com`, `instagram.com`, `amazon`, `swiggy`, etc.), `noreply`/`invitations@` headers, and promotional/automated subjects before classifying genuine human emails (`category: "real"`).
- **Pending Actions Smart Inbox Widget:** `src/components/Orchestrator/SmartInboxWidget.jsx` fetches `GET /api/communication/inbox?category=real`, generates an AI reply draft (`POST /api/communication/inbox/:id/draft`), and sends the approved reply (`POST /api/communication/inbox/:id/send`).
- **Conversational Inbox Reading:** Ask the Orchestrator or Communication Agent to check/triage unread or important emails (`read_inbox`).

### 8. Meeting Lifecycle & Compound Scheduling
- **Create Meet/Zoom + Send Invite:** `meeting_lifecycle` and `compound_action` in `server/services/communicationService.js` create a Google Meet (via Google Calendar API or Playwright browser fallback in `server/services/actionExecutionService.js`) or Zoom meeting, then email the join link to recipients.

### 9. Multi-Channel & Bulk Outreach
- **Multi-Platform Messaging:** Dispatch messages via `server/services/communication/CommunicationFactory.js` to **Email**, **Slack** (per-user OAuth bot token), **WebPush** (VAPID), **WhatsApp** (Meta Cloud API), **SMS** (Twilio), **Teams** (Incoming Webhook), and **Instagram** (Meta Graph API), subject to configured OAuth/environment credentials.
- **Bulk & Personalized Campaigns:** Run `bulk_send` and `bulk_personalized` campaigns tracked via `BulkCampaign` (`server/routes/communicationRoutes.js`).

---

## Tier 3: Advanced Workflows (Multi-Agent Orchestration & Automation)

### 10. Multi-Agent Sequential Orchestration (NOO)
- **Cross-Agent Chaining with Shared Context:** A single natural-language mission in `/app` (`src/components/Orchestrator/OrchestratorLayout.jsx`) can chain:
  1. **Action Agent** (`fetch_data` / `web_search` — search **Slack** history, **Google Drive**, **Gmail**, or live **web search** via `server/services/actionExecutionService.js`),
  2. **Docs Agent** (consumes `context.outputs` from Step 1 to draft a grounded DOCX/PPTX/XLSX/PDF),
  3. **Communication Agent** (`buildCommPrompt` injects the generated document's ID/download link and retrieved data so it emails/notifies stakeholders via `server/controllers/orchestratorController.js`).
- **Live SSE Streaming & Human-in-the-Loop Pause/Resume:** Streams `narrative`, `intent`, `mapping`, `execution`, `comm_result`, and `calendar_snapshot` over SSE. If an agent needs clarification (`needs_clarification` / `WAITING_FOR_USER`), `MissionExecution` pauses with a lease/heartbeat and resumes when the user replies (`server/controllers/orchestratorController.js`, `server/routes/executionRoutes.js`).

### 11. Multi-Intent Temporal Splitting & Time-Agent Scheduling
- **Immediate + Future Task Splitting:** `server/services/multiIntentDispatcher.js` splits compound prompts with different time constraints (e.g., *"Search Slack now and send the report by 5 PM"*), executing immediate tasks right away while saving future tasks to `ScheduledTask` and emitting a `timeline_snapshot`.
- **Deadline-Buffered Scheduling & Consent:** `server/controllers/orchestratorController.js` and `server/services/timeAgentService.js` subtract estimated task duration for `"by <time>"` deadlines, schedule BullMQ `temporal-tasks` jobs (`server/services/temporalWorkerService.js`), and support public email/push consent or modification (`GET/POST /api/time-agent/consent/:taskId`).

### 12. Action Agent Browser Automation & Chrome Extension Bridge
- **Server-Side Browser & Form Automation:** Queue background BullMQ `action-workflow-queue` jobs (`server/services/actionAgentService.js`) for web search, form detection/mapping/auto-fill/submission (`detect_form`, `map_profile`, `fill_form`, `submit_form`), and live browser frame streaming in `src/pages/ActionAgent/ActionAgentPage.jsx`, with pause/stop/intervention controls.
- **Chrome Extension Job Agent Bridge:** Pair the **Nurotra Job Agent** extension (`nurotra-extension/manifest.json`) via `GET /api/action-agent/extension-token` and `/api/action-agent/extension/*` (`server/routes/actionAgentRoutes.js`) to run `auto_apply_jobs` on LinkedIn, Naukri, Indeed, Internshala, and Glassdoor.

### 13. Event-Driven Automation Rules & Webhooks
- **IFTTT-Style Event Rules:** Parse natural-language rules (`WHEN` webhook/message/schedule → `IF` condition → `THEN` actions) and manage/trigger them via `/api/action-agent/event-rules` and `/api/action-agent/webhook/:webhookId` (`server/routes/actionAgentRoutes.js`).

---

## Tier 4: Autonomous Background Workers (Always-On Loops)

Started automatically in `server/server.js`:
1. **Gmail Scraper & 3x Daily Digest (`server/services/emailDigestWorkerService.js`):** Scrapes connected Gmail accounts every **15 minutes**, triages emails (filtering out brand/social/spam), and sends AI summaries at **08:00, 14:00, and 20:00 IST** (plus missed-digest banners via `src/components/communication/DigestNotification.jsx`).
2. **Automated Follow-Up Tracker (`server/services/followUpWorkerService.js`):** Polls every **60 seconds** for unreplied `CommMessage` threads with `followUp.enabled: true`, skips automated/brand/privacy-blocked addresses, drafts a follow-up via `gpt-4o-mini`, and emits a Socket.IO alert for user approval.
3. **Scheduled Task & Temporal Workers (`server/services/timeAgentService.js`, `server/services/temporalWorkerService.js`):** Polls `ScheduledTask` every **30 seconds** and processes BullMQ `temporal-tasks` (concurrency 5) to wake up and execute deferred missions.
4. **Proactive Agency Listener (`server/services/orchestratorService.js`):** Runs background proactive user checks/pings alongside `keepAliveService`.
