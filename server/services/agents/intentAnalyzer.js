/**
 * Agent 1 — Intent Analyzer
 * Extracts structured fields from natural language prompts.
 */
const aiService = require("../aiService");

const analyzeIntent = async (prompt, history = [], multimediaContext = [], temporalContext = "", userMemory = null, relationshipContext = "") => {
    // Format history for the LLM
    const historyString = Array.isArray(history)
        ? history.map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text || m.content}`).join("\n")
        : "No previous history.";

    // Contextual Injection
    const memorySnippet = userMemory ? `
[USER PATTERNS]: ${userMemory.behavioralPatterns?.map(p => p.trait).join(", ")}
[LONG-TERM PLAN]: ${userMemory.longTermPlan?.mission}
[RELATIONSHIP CONTEXT]: ${relationshipContext}
` : "";

    const systemPrompt = `
        [CONVERSATION HISTORY]:
        ${historyString}

        ${memorySnippet}

        You are the Nurotra Intent Analyzer. Extract structured information from the user prompt into JSON.
        
        [CRITICAL: CONTEXTUAL INHERITANCE]:
        1. Access the [CONVERSATION HISTORY] to identify the current objective.
        2. If a [TOPIC] was established in previous turns (e.g., "space", "AI trends"), you MUST use it for the current turn if the user is refining the same task.
        3. If [requires_docs] was true previously (e.g., user asked for a "report" or "ppt"), it MUST stay true during refinements/deadline updates.
        4. Persist the [output_format] (e.g., "report", "ppt") from the history unless the user explicitly changes it.
        5. Persist the [DEADLINE] from the history. If the user previously specified a deadline (e.g. "in 10 sec", "by 5pm"), you MUST include it in the 'deadline' field now, UNLESS the user provides a new deadline or says "now". New deadlines and "now" ALWAYS override history.
        
        CRITICAL RULES:
        1. Contextual Awareness: Check [CONVERSATION HISTORY] first. If a topic or deadline was mentioned earlier, USE IT. Do not ask for it again.
        2. Minimal Friction: If the user provides a topic and a deadline (e.g., "Report on Indian Constitution in 2 min"), is_vague MUST be false.
        3. Implicit Inference: If the user mentions "report", "article", or "constitution", output_format is "docx".
        4. TOPIC EXTRACTION: Be specific. Do not use generic terms like "Research Topic". Extract the actual subject (e.g., "Indian Constitution").
        
        [TEMPORAL CONTEXT]:
        ${temporalContext || "No specific temporal context provided."}
        
        Fields:
        - topic: The main subject. (Extract specifically, e.g. "Indian Constitution")
        - audience: Who is this for?
        - purpose: education, pitch, report, marketing, storytelling.
        - tone: professional, formal, minimal, creative.
        - content_density: visual_heavy, balanced, text_heavy.
        - complexity: beginner, intermediate, expert.
        - slides: estimated number (default 7).
        - output_format: ppt, website, report, doc.
        - deadline: Specific time/date. Output EXACTLY what the user said if it's a relative time (e.g., "in 2 min", "in 10 sec"). ONLY output "now" if the user explicitly says "now" or "immediately".
        - urgency: low, medium, high, critical. 
        - requires_docs: true if any document/report generation is implied.
        - is_revision: true if modifying existing work.
        - agents: Array of agents needed. Possible: ["time", "docs"].
        - is_vague: true ONLY if history AND current prompt lack a Topic AND a Deadline.
        - clarification_prompt: A concise question to ask for the MISSING information. null if not vague.

        Output STRICT JSON:
        {
          "topic": "...", "audience": "...", "purpose": "...", "tone": "...",
          "content_density": "...", "complexity": "...", "slides": 7, "output_format": "doc",
          "deadline": null, "urgency": "...", "requires_docs": false, "is_revision": false, 
          "agents": ["time"], "is_vague": false, "clarification_prompt": null
        }
    `;

    try {
        let text = await aiService.generateWithFallback(prompt, systemPrompt, [], multimediaContext);
        // Clean JSON
        text = text.replace(/```json|```/g, "").trim();
        const parsed = JSON.parse(text);

        const lowerPrompt = prompt.toLowerCase().trim();
        // 1. Check if history or prompt contains a deadline
        const hasDeadlineRegex = /\b(now|asap|immediately|at|by|in)\b/i;
        const historyHasDeadline = Array.isArray(history) && history.some(m => {
            const hText = (m.text || m.content || "").toLowerCase();
            return hasDeadlineRegex.test(hText) || /\d+/.test(hText);
        });

        const promptHasDeadline = hasDeadlineRegex.test(lowerPrompt);

        // 2. STERN VAGUENESS FILTER
        // If the AI already extracted a topic and a deadline, trust it.
        if (parsed.is_vague === false && parsed.topic && parsed.deadline) {
            return parsed;
        }

        // 3. Fallback logic for extraction misses
        if (!parsed.topic || parsed.topic.toLowerCase().includes('research topic') || (parsed.topic.length < 3 && !parsed.is_revision)) {
            parsed.is_vague = true;
            parsed.clarification_prompt = "What specifically should the task be about?";
        } else if (!parsed.deadline && !historyHasDeadline && !promptHasDeadline) {
            parsed.is_vague = true;
            parsed.clarification_prompt = "When do you need this completed?";
        } else if (parsed.is_vague && (promptHasDeadline || historyHasDeadline)) {
            // If we have a deadline but AI marked as vague, it's likely just missing a specific topic
            if (parsed.topic && !parsed.topic.toLowerCase().includes('topic')) {
                parsed.is_vague = false;
                parsed.clarification_prompt = null;
            }
        }

        return parsed;
    } catch (error) {
        console.error("[Agent 1] Intent Analysis failed:", error.message);
        throw error;
    }
};

module.exports = { analyzeIntent };
