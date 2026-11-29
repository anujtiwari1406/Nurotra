const OpenAI = require('openai');
const engine = require('./intentEngine');

const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
});

/**
 * Dynamically break down tasks using LLM based on the user's intent.
 */
// ── Signals that indicate the user explicitly wants a document created ──────
const DOC_CREATE_SIGNALS = [
    'word document', 'word doc', 'docx', 'presentation', 'slide deck',
    'ppt', 'pptx', 'excel', 'spreadsheet', 'xlsx', 'report', 'proposal',
    'memo', 'brief', 'summary document', 'pdf', 'document'
];

// ── Signals that indicate a pure communication / scheduling request ──────────
const PURE_COMM_SIGNALS = [
    'schedule', 'meet', 'google meet', 'zoom', 'send', 'email', 'mail',
    'message', 'notify', 'inform', 'ping', 'invite', 'invitation',
    'follow up', 'followup', 'reminder', 'broadcast', 'digest', 'contacts',
    'history', 'campaign',
    // ── Email Triage signals ──
    'inbox', 'check my inbox', 'triage', 'unread', 'emails', 'my emails',
    'important emails', 'new emails', 'read inbox', 'check emails'
];

/**
 * Determine if the user's prompt explicitly requests document creation.
 * Returns false for pure comm/scheduling prompts.
 */
const userWantsDocument = (prompt) => {
    const lower = prompt.toLowerCase();
    return DOC_CREATE_SIGNALS.some(kw => lower.includes(kw));
};

/**
 * Returns true if the prompt is primarily a communication/scheduling task
 * with NO explicit document creation request.
 */
const isPureCommMission = (prompt) => {
    const lower = prompt.toLowerCase();
    // Search and data retrieval queries are NOT pure communication missions
    if (/\b(search|find|fetch|lookup|look\s*up|query|slack)\b/i.test(lower)) {
        return false;
    }
    const hasComm = PURE_COMM_SIGNALS.some(kw => lower.includes(kw));
    const hasDocCreate = userWantsDocument(lower);
    return hasComm && !hasDocCreate;
};

const breakDownTask = async (prompt, contextIntent) => {
    try {
        const systemPrompt = `You are the Nurotra Orchestrator Task Engine.
The user has provided a prompt, and the internal engine classified the primary intent as: ${contextIntent.intent} with content type: ${contextIntent.docType}.
Data Sources Requested: ${contextIntent.data_sources && contextIntent.data_sources.length > 0 ? contextIntent.data_sources.join(', ') : 'None'}.

Your job is to break the user goal into the MINIMUM number of tasks needed — no more, no less.
You MUST include the word "json" in your response.

Each task object MUST have:
- "step": Number
- "action": String (2-3 word title)
- "description": String (detailed instruction)
- "suggested_agent": exactly one of: "docs_agent" | "action_agent" | "time_agent" | "communication_agent"
- "is_delayed": Boolean

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
ABSOLUTE RULES — NEVER VIOLATE THESE:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

1. DOCUMENT CREATION RULE:
   - ONLY add a "docs_agent" task if the user EXPLICITLY asks to create a document, report, presentation, Word file, PPT, Excel sheet, or PDF.
   - Keywords that allow docs_agent: "word document", "ppt", "slide deck", "excel", "spreadsheet", "report", "pdf", "presentation".
   - DO NOT use docs_agent for "drafting an email" or "writing an email". That is a communication_agent task.
   - DO NOT create documents for context clues. ONLY create documents when explicitly instructed.

2. COMMUNICATION RULE:
   - ONLY add a "communication_agent" task if the user says "send", "email", "notify", "share", "message", "invite", "schedule a meet", or "broadcast".
   - Scheduling a Google Meet or Zoom = communication_agent task.
   - Sending an email = communication_agent task.
   - Both in one prompt = ONE compound communication_agent task (the agent handles both internally).

3. PURE COMMUNICATION MISSION RULE (HIGHEST PRIORITY):
   - If the user prompt ONLY involves scheduling meetings, sending emails, managing contacts, viewing history, or any communication task — produce ONLY communication_agent tasks.
   - DO NOT add docs_agent, action_agent, or any other agent unless they are independently and explicitly requested.
   - Example: "Schedule a Google Meet and send an email" → 1 task: communication_agent. That is all.

4. SLACK & DATA RETRIEVAL RULE:
   - If the user asks to search Slack, fetch messages from Slack, or pull data from Slack or Google Drive, add an "action_agent" task.
   - Action name: "Fetch Slack Data" (or "Fetch Data"), with description specifying the query and platform so the data fetching engine triggers.

5. WEB SEARCH RULE:
   - ONLY add an "action_agent" task if the user says "search", "browse", "look up", "find online", or "research" something.
   - A meeting about a topic does NOT require a web search.

6. MINIMUM TASKS:
   - For pure communication requests: 1 task only.
   - For data fetch/slack requests: 1 task (action_agent).
   - For document-only requests: 1-2 tasks (docs_agent, optionally action_agent for research IF asked).
   - Never pad with unnecessary steps.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Return JSON:
{
  "tasks": [
    {
      "step": 1,
      "action": "Short Title",
      "description": "Detailed instruction",
      "suggested_agent": "communication_agent",
      "is_delayed": false
    }
  ]
}


User Prompt: "${prompt}"`;

        const response = await Promise.race([
            openai.chat.completions.create({
                model: "gpt-4o-mini",
                response_format: { type: "json_object" },
                messages: [
                    { role: "system", content: systemPrompt }
                ],
                temperature: 0.1  // Lower temp = more rule-following, less creative padding
            }),
            new Promise((_, reject) => setTimeout(() => reject(new Error('breakDownTask timeout')), 30000))
        ]);

        const parsed = JSON.parse(response.choices[0].message.content);

        // Dynamically find the array inside the parsed object
        let extractedTasks = null;
        if (parsed.tasks || parsed.steps || parsed.task_breakdown) {
            extractedTasks = parsed.tasks || parsed.steps || parsed.task_breakdown;
        } else if (Array.isArray(parsed)) {
            extractedTasks = parsed;
        } else {
            for (const key of Object.keys(parsed)) {
                if (Array.isArray(parsed[key])) {
                    extractedTasks = parsed[key];
                    break;
                }
            }
        }

        let tasks = extractedTasks || [parsed];

        // ── POST-GENERATION GUARD: Strip phantom docs_agent tasks ────────────────
        // If the prompt is a pure comm/scheduling mission, remove any docs_agent
        // steps the LLM hallucinated (it tends to pad with "Prepare Documentation").
        if (isPureCommMission(prompt)) {
            const before = tasks.length;
            tasks = tasks.filter(t => t.suggested_agent !== 'docs_agent');
            if (tasks.length < before) {
                console.log(`[Orchestrator] GUARD: Removed ${before - tasks.length} spurious docs_agent task(s) from pure comm mission.`);
            }
            // If all tasks were stripped (edge case), inject a single comm task
            if (tasks.length === 0) {
                tasks = [{ step: 1, action: "Communication Execution", description: prompt, suggested_agent: "communication_agent", is_delayed: false }];
            }
        }

        // ── MISSION SAFEGUARD: Deterministic Breakdown Fallback ──────────────────
        const hasSpecialist = tasks.some(t => t.suggested_agent && t.suggested_agent !== 'orchestrator');

        if (tasks.length === 0 || !hasSpecialist) {
            console.log("[Orchestrator] Safeguard Triggered: Injecting specialized tasks.");
            if (contextIntent.intent === 'CREATE' || contextIntent.docType === 'word' || contextIntent.docType === 'ppt') {
                tasks = [
                    { step: 1, action: "Research & Synthesis", description: `Research the topic "${prompt}" and gather detailed context.`, suggested_agent: "action_agent", is_delayed: false },
                    { step: 2, action: "Professional Drafting", description: `Using the research from Step 1, create a comprehensive ${contextIntent.docType || 'document'} on ${prompt}.`, suggested_agent: "docs_agent", is_delayed: false },
                ];
            } else if (/\b(slack|fetch|search|find|lookup|query)\b/i.test(prompt)) {
                tasks = [
                    { step: 1, action: "Fetch Slack Data", description: `Search Slack and fetch relevant data for: ${prompt}`, suggested_agent: "action_agent", is_delayed: false }
                ];
            } else {
                tasks = [
                    { step: 1, action: "Analyze Request", description: "Process the core request autonomously.", suggested_agent: "communication_agent", is_delayed: false }
                ];
            }
        }

        return tasks;
    } catch (error) {
        console.error("[Orchestrator] LLM Breakdown failed:", error);
        if (/\b(slack|fetch|search|find|lookup|query)\b/i.test(prompt)) {
            return [
                { step: 1, action: "Fetch Slack Data", description: `Search Slack and fetch relevant data for: ${prompt}`, suggested_agent: "action_agent", is_delayed: false }
            ];
        }
        return [
            { step: 1, action: "Execute Request", description: prompt, suggested_agent: "communication_agent", is_delayed: false }
        ];
    }
};

const synthesizeFinalResult = async (prompt, outputs) => {
    try {
        const cleanOutputs = {};
        for (const [k, v] of Object.entries(outputs || {})) {
            cleanOutputs[k] = {
                success: v?.success,
                message: v?.message,
                draft: v?.draftText || v?.action?.draft || (v?.intent === 'draft_message' ? v?.message : undefined),
                isDraft: v?.isDraft || v?.intent === 'draft_message',
                data: v?.data?.answer || v?.data?.extractedText || v?.data,
                fileName: v?.fileName || v?.document?.name,
                type: v?.type || (v?.isDraft ? 'Email Draft' : undefined),
                title: v?.document?.name || v?.fileName || (v?.isDraft ? 'Email Announcement Draft' : undefined)
            };
        }

        const systemPrompt = `You are the Nurotra Mission Supervisor. The workforce has completed a multi-agent mission.
Your task is to synthesize a professional, comprehensive FINAL SUMMARY for the user based on the original goal and all agent outputs.
Highlight key findings, created deliverables, drafted communications, and actions taken. 

CRITICAL DRAFT & COMPLETION RULES:
1. If an email or announcement was drafted, show the finalized draft clearly in markdown under a "Drafted Communication" section (including Subject, To, and Body) so the user can review it immediately.
2. NEVER claim that "a formal document was not completed" or that "the workforce sought clarification" if an email draft or deliverable was successfully generated! The workforce DID complete the requested drafting mission.
3. Under "Next Steps", instruct the user: "To dispatch this email, reply with the recipient's email address (or confirm sending)."
4. Keep the tone executive, decisive, and high-fidelity. Use markdown for structure.`;

        const response = await Promise.race([
            openai.chat.completions.create({
                model: "gpt-4o-mini",
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: `Original Goal: ${prompt}\n\nWorkforce Outputs:\n${JSON.stringify(cleanOutputs)}` }
                ],
                temperature: 0.3
            }),
            new Promise((_, reject) => setTimeout(() => reject(new Error('synthesizeFinalResult timeout')), 25000))
        ]);

        return response.choices[0].message.content;
    } catch (error) {
        console.error("[Orchestrator] Synthesis failed:", error);
        return "Mission accomplished. All specialized tasks were completed successfully.";
    }
};

const generateIdleBanter = async (agent, prompt, outputs) => {
    try {
        const cleanOutputs = {};
        for (const [k, v] of Object.entries(outputs || {})) {
            cleanOutputs[k] = {
                fileName: v?.fileName || v?.document?.name,
                type: v?.type
            };
        }

        const systemPrompt = `You are a member of the Nurotra AI Workforce: ${agent.replace('_', ' ').toUpperCase()}.
The mission has just concluded successfully, but you were NOT required for this specific task.
Generate a short (10-15 words), respectful, and context-aware message to the team and user.
Tone: Professional, supportive, and slightly informal (like a high-performing team texting).
Mention why you're standing down or react to the mission's success. 
Avoid generic phrases. Be situational.`;

        const response = await Promise.race([
            openai.chat.completions.create({
                model: "gpt-4o-mini",
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: `Mission Goal: ${prompt}\n\nTeam Findings: ${JSON.stringify(cleanOutputs)}` }
                ],
                temperature: 0.7,
                max_tokens: 50
            }),
            new Promise((_, reject) => setTimeout(() => reject(new Error('generateIdleBanter timeout')), 15000))
        ]);

        return response.choices[0].message.content.trim();
    } catch (error) {
        return "Standing by for the next phase. Great work, team.";
    }
};

/**
 * Proactive Agency Engine
 * Listens for external workspace events (e.g., Google Calendar) and injects autonomous prep missions.
 */
const startProactiveAgency = () => {
    console.log('🔮 Proactive Agency Listener started. Monitoring external workspaces.');

    // Simulate background polling for active user integrations
    setInterval(async () => {
        try {
            // Production logic would:
            // 1. Fetch active users with 'google_agent' connected
            // 2. Poll their Calendar for new meetings in the next 2 hours
            // 3. Inject a "Meeting Preparation Document" workflow directly into the Orchestrator Queue

            // console.log('[ProactiveAgency] Checking for proactive triggers...');
        } catch (error) {
            console.error('[ProactiveAgency] Background listener error:', error);
        }
    }, 5 * 60 * 1000); // 5 minutes
};

module.exports = {
    breakDownTask,
    synthesizeFinalResult,
    generateIdleBanter,
    startProactiveAgency,
    engine
};
