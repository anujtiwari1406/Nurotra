const aiService = require("./aiService");

/**
 * Multi-Intent Dispatcher
 * Parses a complex user prompt containing multiple disparate tasks/intents 
 * into an array of distinct, actionable sub-prompts.
 * 
 * Example: "Draft an email to John at 10 AM and write a PPT by 3 PM"
 * -> [
 *      { "raw_prompt": "Draft an email to John", "execution_time": "10:00 AM", "agent": "communication_agent" },
 *      { "raw_prompt": "Write a PPT", "execution_time": "03:00 PM", "agent": "docs_agent" }
 *    ]
 */
const splitPromptIntents = async (prompt, history = []) => {
    const systemPrompt = `
You are the Nurotra Multi-Intent Dispatcher (The Brain).
Your job is to read a complex user prompt and split it into an array of distinct, independent tasks.

CRITICAL RULES:
1. If the prompt contains tasks with DIFFERENT explicit execution times (e.g. Step 1 is immediate/now, Step 2 is "after 3 minutes", "in 5 mins", or "before 12:30 am"), SPLIT them into separate task objects so Nurotra can execute immediate tasks now and schedule future tasks for later.
2. Also if a SINGLE task has a future/relative time constraint (e.g., "send it after 3 minutes", "do this at 7:51"), set its 'execution_time' to that exact time/duration string (e.g., "after 3 minutes", "7:51") so it is scheduled instead of running immediately!
3. If all steps in a multi-step instruction share NO explicit times, keep them as a single unified task workflow with execution_time = "now".
4. TIME EXTRACTION RULE (STRICT):
   - ONLY set 'execution_time' to a specific time if THAT SPECIFIC SUB-TASK explicitly tells Nurotra WHEN TO RUN/TRIGGER the task (e.g., "before 9:50 am", "after 3 minutes", "in 5 mins", "at 9:12 PM, email...").
   - MEETING / EVENT START TIME vs EXECUTION TIME (CRITICAL): If a task asks to schedule a meeting/Google Meet/Zoom or send a meeting invitation FOR a specific time (e.g., "Schedule a Google Meet for 9:30 PM", "Send a meeting invitation to X for 9:30 PM today"), 9:30 PM is the MEETING's start time, NOT when to delay sending the invite! Set execution_time = "now" so the meeting is created and the invite is sent immediately—UNLESS the user explicitly specifies a separate earlier trigger time (e.g., "At 9:12 PM, schedule and email a meeting link for 9:30 PM" → execution_time = "9:12 PM").
   - DO NOT copy or infer execution times from neighboring steps!
   - If a sub-task (e.g. "Search my Slack and Gmail history") does NOT state its own execution time constraint, set 'execution_time' to "now".
4. Identify the target agent: "docs_agent", "communication_agent", "time_agent", or "action_agent".
   - Searching Slack, Gmail history, Google Drive, or web search belongs to "action_agent". Do NOT assign data retrieval or search to "communication_agent".
   - "communication_agent" is strictly for drafting/sending emails, broadcast messages, scheduling meetings, or managing contacts.
5. Keep the 'raw_prompt' clear and self-contained with necessary context.

Output STRICT JSON matching this schema:
{
  "tasks": [
    {
      "raw_prompt": "The specific instruction for this sub-task",
      "execution_time": "Time string or 'now'",
      "target_agent": "docs_agent|communication_agent|time_agent|action_agent"
    }
  ]
}
`;

    try {
        let text = await aiService.generateWithFallback(prompt, systemPrompt, [], [], { forceJson: true });
        text = text.replace(/```json|```/g, "").trim();
        const parsed = JSON.parse(text);
        const tasks = parsed.tasks || [];

        // Deterministic Post-Processor: Verify each task's raw_prompt actually contains a time keyword,
        // and ensure a meeting/invite start time (e.g. "meeting invitation for 9:30 PM") is NOT mistaken
        // for a delayed execution time unless a separate trigger time or relative delay is present.
        const timePattern = /\b(at|by|before|after|in\s+\d+|until|today|tomorrow|\d{1,2}:\d{2}|\d+\s*(sec|min|hour|hr|am|pm))\b/i;
        const meetingInvitePattern = /\b(meeting\s+invitation|meeting\s+invite|meeting\s+link|google\s*meet|zoom|calendar\s+invite|schedule\s+a?\s*(call|meeting|meet))\b/i;
        const relativeDelayPattern = /\b(in|after)\s+\d+\s*(sec|second|min|minute|hour|hr)s?\b/i;
        const explicitClockRegex = /\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/gi;

        for (const task of tasks) {
            if (task.execution_time && task.execution_time.toLowerCase() !== 'now') {
                if (!timePattern.test(task.raw_prompt)) {
                    console.log(`[Dispatcher Sanitizer] Overriding hallucinated time "${task.execution_time}" -> "now" for task: "${task.raw_prompt}"`);
                    task.execution_time = "now";
                } else if (meetingInvitePattern.test(task.raw_prompt) && !relativeDelayPattern.test(task.raw_prompt)) {
                    const clockMatches = prompt.match(explicitClockRegex) || [];
                    const uniqueClocks = new Set(clockMatches.map(c => c.toLowerCase().replace(/\s+/g, '')));
                    if (uniqueClocks.size <= 1) {
                        console.log(`[Dispatcher Sanitizer] Meeting start time "${task.execution_time}" detected for immediate invite -> overriding execution_time to "now"`);
                        task.execution_time = "now";
                    }
                }
            }
        }

        return tasks;
    } catch (error) {
        console.error("[Dispatcher] Failed to split intents:", error);
        // Fallback: Return as a single task if the LLM fails
        return [
            {
                raw_prompt: prompt,
                execution_time: "now",
                target_agent: "orchestrator" // Will be re-classified downstream
            }
        ];
    }
};

module.exports = {
    splitPromptIntents
};
