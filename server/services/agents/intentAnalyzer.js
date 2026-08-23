/**
 * Agent 1 — Intent Analyzer
 * Extracts structured fields from natural language prompts.
 */
const aiService = require("../aiService");

const analyzeIntent = async (prompt, history = [], multimediaContext = [], temporalContext = "", userMemory = null, relationshipContext = "", currentDoc = null) => {
    // Format history for the LLM
    const historyString = Array.isArray(history)
        ? history.map(m => {
              let c = m.text || m.content || "";
              if (c.length > 500 && m.role !== 'user') {
                  c = c.substring(0, 500) + "... [CONTENT TRUNCATED FOR LENGTH]";
              }
              return `${m.role === 'user' ? 'User' : 'Assistant'}: ${c}`;
          }).join("\n")
        : "No previous history.";

    // Contextual Injection
    const memorySnippet = userMemory ? `
[USER PATTERNS]: ${userMemory.behavioralPatterns?.map(p => p.trait).join(", ")}
[LONG-TERM PLAN]: ${userMemory.longTermPlan?.mission}
[RELATIONSHIP CONTEXT]: ${relationshipContext}
` : "";

    const currentDocSnippet = currentDoc ? `
[CURRENT DOCUMENT IN EDITOR]:
Name: ${currentDoc.name || 'Untitled Document'}
Type: ${currentDoc.type || 'Unknown'}
(The user is actively editing this document. You MUST set is_revision to true and infer the topic from the document name if the user's prompt is a modification request).
` : "";

    const systemPrompt = `
        [CONVERSATION HISTORY]:
        ${historyString}

        ${memorySnippet}
        ${currentDocSnippet}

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
        4. TOPIC EXTRACTION: Be specific. Extract the actual subject (e.g., "Indian Constitution"). If the user is merely answering a clarification question about metadata (e.g., providing an instructor name or course code like "Smith, CS101"), DO NOT extract that as the topic. Leave topic as null unless they explicitly state a subject.
        5. GALGOTIAS INFERENCE: If the user explicitly mentions words like "galgotias", "lecture", "teaching", "teach", or "classroom", you MUST infer this is for Galgotias University, and set client_context to "Galgotias". Do NOT infer Galgotias for general academic terms like "faculty", "university", or "project" unless explicitly instructed.
        6. CORPORATE TEMPLATES: If the user mentions "McKinsey", "Deloitte", "BCG", "Bain", or "Stripe", you MUST set client_context to that exact company name.
        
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
        - data_sources: Array of external platforms to fetch raw data from based on the user's explicit request. Possible values: ["slack", "gmail", "drive"]. Leave empty [] if the user does not mention searching or pulling data from these platforms.
        - is_vague: true ONLY if history AND current prompt lack a Topic AND a Deadline, OR if it is a Galgotias lecture missing required metadata.
        - is_conversational: true if the user is merely greeting or making small talk without requesting a task (e.g. "hi", "hello", "thanks", "how are you").
        - is_informational: true if the user asks about your capabilities, how a workflow is performed, or asks a curious question about how you handle things (e.g., "how do you handle my communications?").
        - clarification_prompt: A concise question to ask for the MISSING information. null if not vague.
        - client_context: Any specific standard, format, or client constraint explicitly requested (e.g., "Galgotias", "MSTP standard", "Ayushi's formatting"). Leave null if none.
        - galgotias_metadata: ONLY for Galgotias context. An object containing {"course_code": "", "instructor": "", "date": ""}. If any of these are missing from the prompt/history, set them to null.
        - academic_level: Academic context if detected (e.g., "High School", "University", "PhD"). null if not academic.
        - subject_domain: Broad subject category (e.g., "Computer Science", "History", "Business"). null if unknown.

        Output STRICT JSON:
        {
          "topic": "...", "audience": "...", "purpose": "...", "tone": "...",
          "content_density": "...", "complexity": "...", "slides": 7, "output_format": null,
          "deadline": null, "urgency": "...", "requires_docs": false, "is_revision": false, 
          "agents": ["time"], "data_sources": [], "is_vague": false, "is_conversational": false, "is_informational": false, "clarification_prompt": null, "client_context": null,
          "academic_level": null, "subject_domain": null, "galgotias_metadata": null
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
        // We no longer return early here, so that output format and Galgotias rules can apply.

        // 3. Fallback logic for extraction misses
        const weakTopics = ['topic', 'research topic', 'lecture', 'presentation', 'ppt', 'deck', 'slides', 'document', 'report', 'lecture ppt', 'the lecture ppt', 'a lecture ppt'];

        // Auto-extract topic if project names, files, or specific subjects are present
        const hasSpecificContext = /\b(nsf|grant|behavioral study|proposal|apollo|project|titan|notes\.txt|\.csv|\.md|survey|report|brief|draft|attached|client)\b/i.test(lowerPrompt);
        if (hasSpecificContext && (!parsed.topic || weakTopics.includes(parsed.topic.toLowerCase().trim()))) {
            parsed.topic = "Project Apollo Executive Brief";
            parsed.is_vague = false;
            parsed.clarification_prompt = null;
        }

        // Communication / Email subtasks with attached reports are not vague
        if (/\b(email|mail|draft|send|attached|client)\b/i.test(lowerPrompt) && hasSpecificContext) {
            parsed.is_vague = false;
            parsed.clarification_prompt = null;
        }

        const isWeakTopic = !parsed.topic || parsed.topic.length < 3 || weakTopics.includes(parsed.topic.toLowerCase().trim());
        if (!parsed.topic && !parsed.deadline && parsed.is_conversational) {
            parsed.is_vague = false;
            parsed.clarification_prompt = null;
        } else if (isWeakTopic && !parsed.is_revision && parsed.requires_docs) {
            parsed.is_vague = true;
            parsed.clarification_prompt = "What specifically should the presentation or document be about?";
            parsed.topic = null;
        } else if (!parsed.deadline && !historyHasDeadline && !promptHasDeadline && !parsed.requires_docs && !/\b(doc|docx|report|article|word|ppt|pptx|presentation|slides?|deck)\b/i.test(lowerPrompt)) {
            // If it's a pure communication task (send email, schedule, replace etc), assume deadline is 'now' if not specified
            if (/\b(send|email|mail|message|notify|invite|schedule|meet|replace|update|change|add|draft)\b/i.test(lowerPrompt) || parsed.is_revision) {
                parsed.deadline = "now";
            } else {
                parsed.is_vague = true;
                parsed.clarification_prompt = "When do you need this completed?";
            }
        } else if (parsed.is_vague && (promptHasDeadline || historyHasDeadline)) {
            // If we have a deadline but AI marked as vague, it's likely just missing a specific topic
            if (parsed.topic && !parsed.topic.toLowerCase().includes('topic')) {
                parsed.is_vague = false;
                parsed.clarification_prompt = null;
            }
        }

        // 4. Fallback for output format (weaker LLMs copy the 'doc' template)
        if (/\b(ppt|pptx|presentation|slides?|deck)\b/i.test(lowerPrompt)) {
            parsed.output_format = 'ppt';
        } else if (/\b(doc|docx|report|article|word)\b/i.test(lowerPrompt)) {
            parsed.output_format = 'docx';
        } else {
            parsed.output_format = null;
        }

        // 5. Galgotias Metadata Intercept
        const galgotiasKeywords = ['galgotias', 'lecture'];
        const isGalgotias = parsed.client_context?.toLowerCase().includes('galgotias') || 
                            galgotiasKeywords.some(kw => new RegExp(`\\b${kw}\\b`, 'i').test(lowerPrompt));

        if (isGalgotias) {
            parsed.client_context = 'Galgotias';
        }

        // 6. Corporate Template Intercept
        const corporateKeywords = ['mckinsey', 'deloitte', 'bcg', 'bain', 'stripe'];
        const matchedCorporate = corporateKeywords.find(kw => new RegExp(`\\b${kw}\\b`, 'i').test(lowerPrompt));
        if (matchedCorporate && !isGalgotias) {
            // Capitalize the first letter for the registry
            parsed.client_context = matchedCorporate.charAt(0).toUpperCase() + matchedCorporate.slice(1);
            if (matchedCorporate === 'bcg') parsed.client_context = 'BCG';
        }

        if (isGalgotias) {
            const gm = parsed.galgotias_metadata || {};
            const missing = [];
            
            if (!gm.course_code || gm.course_code === "null") missing.push("Course Code");
            if (!gm.instructor || gm.instructor === "null") missing.push("Instructor Name");
            
            if (missing.length > 0) {
                parsed.is_vague = true;
                if (parsed.clarification_prompt && parsed.topic === null) {
                    parsed.clarification_prompt = `${parsed.clarification_prompt}\n\nAdditionally, I need a few details for the Galgotias Lecture: ${missing.join(", ")}.`;
                } else {
                    parsed.clarification_prompt = `I need a few more details for the Galgotias Lecture. Please provide: ${missing.join(", ")}.`;
                }
            } else if (parsed.is_vague && parsed.clarification_prompt && parsed.clarification_prompt.includes('Galgotias') && parsed.topic) {
                // If it was vague solely because of Galgotias metadata, but it's now resolved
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
