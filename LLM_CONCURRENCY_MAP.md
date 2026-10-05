# LLM Concurrency Map

This map outlines the complete structure of OpenAI/LLM callers across the Nurotra architecture.

## 1. BullMQ Worker Mapping (Safe Scaling)
BullMQ workers use Redis for distributed locks. Adding Node processes safely distributes this workload.

```text
Worker: temporalWorkerService (Concurrency: 5)
 └── Job: execute-orchestrator-task
      └── orchestratorController.runMission
           ├── LLM Call 1: intentAnalyzer.analyzeIntent [Model: gpt-4-turbo/o]
           ├── LLM Call 2: temporalPlanner.generateTimeline [Model: gpt-4o]
           └── LLM Call 3: docsAgentService.generateFullDocument [Model: gpt-4o]

Worker: actionAgentService (Concurrency: 5)
 └── Job: execute-workflow
      ├── LLM Call 1: parseActionIntent [Model: fallback-enabled (gpt-4o)]
      └── LLM Call 2: getDynamicSuggestions [Model: gpt-4o-mini]
```

## 2. setInterval Worker Mapping (UNSAFE Scaling)
These workers do not use distributed locks. Running across 4 Node processes creates 4x duplicate requests for every branch simultaneously.

```text
Service: emailDigestWorkerService (Interval: 15min / 5min)
 ├── Scraper Loop (Max 50 Users/cycle)
 │    └── emailTriageService.classifyAndStore
 │         └── LLM Call: openai.chat.completions [Model: gpt-4o-mini] (Called per new email)
 │
 └── Digest Loop (Triggered at 08:00, 14:00, 20:00)
      └── _generateDigestSummary
           └── LLM Call: openai.chat.completions [Model: gpt-4o-mini] (Called per user)

Service: followUpWorkerService (Interval: 60s)
 └── Pending Follow-ups Loop (No upper limit)
      └── executeFollowUp
           └── LLM Call: openai.chat.completions [Model: gpt-4o-mini] (Called per pending follow-up)

Service: timeAgentService (Interval: 30s)
 └── Scheduled Task Polling
      └── orchestratorController.runMission
           └── (Triggers full suite of Intent/Planning/Content Generation LLM calls per due task)
```

## 3. Synchronous HTTP Route Mapping (User-Driven)
These scale linearly with user traffic and share the exact same API key and rate limit bucket as the background workers.

```text
Route: /api/orchestrator
 └── Controller: orchestratorController.runMission
      └── (Multiple sequential LLM calls)

Route: /api/chat
 └── Controller: orchestratorChatController.saveMessage
      └── (Context evaluation LLM calls)

Route: /api/docs-agent
 └── Controller: docsAgentRoutes (Endpoints for creation)
      └── LLM Call: gpt-4o document generation
```

## Config Parameter Audit per Caller

| Caller | Provider | Retry Config | Timeout | Rate Limiting | Synchronous |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **BullMQ Jobs** | OpenAI | `attempts: 3` (BullMQ) | None enforced on API call | None | Async Background |
| **emailDigestWorker** | OpenAI | None (Fails silently/fallback) | None | `INTER_USER_DELAY_MS` | Async Background |
| **followUpWorker** | OpenAI | None (Retries on next minute) | None | None | Async Background |
| **timeAgentService** | OpenAI | None | None | None | Async Background |
| **HTTP Routes** | OpenAI | None | Axios default | None | Sync (Blocks response) |

## Key Architectural Findings
- **No Timeout Configuration:** LLM calls do not have explicit `timeout` arguments passed to the OpenAI SDK, meaning they can hang indefinitely if the provider is unresponsive, locking up the worker slot.
- **No Retries on Intervals:** The `setInterval` workers don't use internal retries; they just rely on the next interval loop. However, due to the lack of locks, 4 processes hitting the DB simultaneously causes race conditions where multiple drafts are generated for a single follow-up. 
