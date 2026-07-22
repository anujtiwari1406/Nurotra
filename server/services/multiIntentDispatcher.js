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
1. If the prompt contains ONLY ONE task (e.g., "Write an essay"), return an array with exactly one object.
2. If the prompt contains MULTIPLE tasks (e.g., "Send an email at 10am AND create a doc at 2pm"), split them.
3. Extract any specific temporal constraints (e.g., "at 10 AM", "by 3 PM", "in 1 hour") into the 'execution_time' field. If no time is specified, set 'execution_time' to "now".
4. Identify the target agent: "docs_agent", "communication_agent", "time_agent", or "action_agent".
5. Keep the 'raw_prompt' as the pure instruction for that specific task.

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
        
        return parsed.tasks || [];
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
