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
        5. GALGOTIAS INFERENCE: ONLY if the user explicitly mentions "galgotias" (case-insensitive), you MUST infer this is for Galgotias University, and set client_context to "Galgotias". Do NOT infer Galgotias for general academic terms like "lecture", "teaching", "teach", "classroom", "university", or "faculty" unless "galgotias" is explicitly present in the prompt.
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
        - slides: number requested by user (e.g. 10), or null if not explicitly mentioned.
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
          "content_density": "...", "complexity": "...", "slides": null, "output_format": null,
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

        // 3b. Deterministic Slide Count Extraction (e.g. "10 slides", "7 slide", "deck of 12", "15 slide ppt")
        const slideMatch = lowerPrompt.match(/\b(\d{1,2})\s*(-|\s)?\s*(slides?|pages?|deck|ppt|pptx)\b/i) ||
                           lowerPrompt.match(/\b(slides?|pages?|deck|ppt|pptx)\s+(of\s+)?(\d{1,2})\b/i);
        if (slideMatch) {
            const num = parseInt(slideMatch[1] || slideMatch[3], 10);
            if (!isNaN(num) && num >= 3 && num <= 50) {
                parsed.slides = num;
            }
        }

        // 4. Fallback for output format (weaker LLMs copy the 'doc' template)
        if (/\b(ppt|pptx|presentation|slides?|deck)\b/i.test(lowerPrompt)) {
            parsed.output_format = 'ppt';
        } else if (/\b(doc|docx|report|article|word)\b/i.test(lowerPrompt)) {
            parsed.output_format = 'docx';
        } else if (/\b(spreadsheet|spreadsheets|excel|xlsx?|csv|workbook|data\s*sheet)\b/i.test(lowerPrompt)) {
            parsed.output_format = 'xlsx';
            parsed.requires_docs = true;
        } else {
            parsed.output_format = null;
        }

        // 1. Check if history or prompt contains a deadline
        const hasDeadlineRegex = /\b(now|asap|immediately|at|by|in)\b/i;
        const historyHasDeadline = Array.isArray(history) && history.some(m => {
            const hText = (m.text || m.content || "").toLowerCase();
            return hasDeadlineRegex.test(hText) || /\d+/.test(hText);
        });

        const promptHasDeadline = hasDeadlineRegex.test(lowerPrompt);

        // 2. DETERMINISTIC SPECIFICITY SIGNALS — these override LLM extraction failures
        // This is critical for production where a weaker/fallback AI model may fail to extract a topic.

        // Signal A: Domain-specific keywords that indicate a clearly defined data/document task
        const hasDataKeywords = /\b(student|students|mark|marks|grade|grades|score|scores|subject|subjects|column|columns|row|rows|employee|employees|salary|payroll|revenue|budget|expense|inventory|product|products|sales|quarterly|annual|monthly|weekly|teacher|faculty|attendance|result|results)\b/i.test(lowerPrompt);

        // Signal B: File/project context keywords (expanded from old hasSpecificContext)
        const hasProjectKeywords = /\b(nsf|grant|behavioral study|proposal|apollo|project|titan|notes\.txt|\.csv|\.md|survey|brief|draft|attached|client|dataset|database|table|chart|graph|pivot)\b/i.test(lowerPrompt);

        // Signal C: Numeric specificity — "10 students", "5 subjects", "3 columns" etc.
        const hasNumericSpecificity = /\d+/.test(lowerPrompt) &&
            /\b(student|employee|subject|column|row|item|record|field|mark|score|grade|product|month|week|day|year|person|people|team|member|department)\b/i.test(lowerPrompt);

        // Signal D: Detailed prompt — a long, multi-word prompt is rarely genuinely vague
        const wordCount = lowerPrompt.split(/\s+/).filter(Boolean).length;
        const isDetailedPrompt = lowerPrompt.length > 60 && wordCount >= 10;

        // Signal E: Clear action with a data noun — "create a spreadsheet with marks"
        const hasActionWithDataNoun = /\b(create|make|generate|build|prepare|produce|design)\b.{0,40}\b(spreadsheet|table|chart|list|report|database|tracker|schedule|plan|form)\b/i.test(lowerPrompt);

        const isSpecificEnough = hasDataKeywords || hasProjectKeywords || hasNumericSpecificity || isDetailedPrompt || hasActionWithDataNoun;

        // Auto-infer topic deterministically when LLM missed it but context is clear
        const inferTopicFromPrompt = () => {
            if (/\b(transaction|transactions|orders?|sales|revenue|quota|deals?)\b/i.test(lowerPrompt)) return 'Enterprise Sales Report';
            if (/\b(student|students|marks?|grades?|scores?)\b/i.test(lowerPrompt)) return 'Student Marks Data';
            if (/\b(employee|employees|salary|salaries|payroll)\b/i.test(lowerPrompt)) return 'Employee Payroll Data';
            if (/\b(inventory|warehouse\s*stock|stock\s*levels?|reorder|sku\b)\b/i.test(lowerPrompt)) return 'Product Inventory';
            if (/\b(budget|expense|expenses|cost|costs|capex|opex)\b/i.test(lowerPrompt)) return 'Budget Data';
            if (/\b(attendance|present|absent)\b/i.test(lowerPrompt)) return 'Attendance Record';
            if (/\b(schedule|timetable|calendar)\b/i.test(lowerPrompt)) return 'Schedule';
            if (hasProjectKeywords) return 'Project Data';
            return null;
        };

        // 3. Fallback logic for extraction misses
        const weakTopics = ['topic', 'research topic', 'lecture', 'presentation', 'ppt', 'deck', 'slides', 'document', 'report', 'lecture ppt', 'the lecture ppt', 'a lecture ppt'];

        // If LLM missed the topic but the prompt is specific enough, recover deterministically
        const isWeakTopic = !parsed.topic || parsed.topic.length < 3 || weakTopics.includes(parsed.topic.toLowerCase().trim());
        if (isWeakTopic && isSpecificEnough) {
            const inferredTopic = inferTopicFromPrompt();
            if (inferredTopic) {
                parsed.topic = inferredTopic;
            }
            // Clear any vagueness the LLM might have set
            parsed.is_vague = false;
            parsed.clarification_prompt = null;
        }

        // Communication / Email subtasks with context are not vague
        if (/\b(email|mail|draft|send|attached|client)\b/i.test(lowerPrompt) && (hasProjectKeywords || hasDataKeywords)) {
            parsed.is_vague = false;
            parsed.clarification_prompt = null;
        }

        const isWeakTopicFinal = !parsed.topic || parsed.topic.length < 3 || weakTopics.includes(parsed.topic.toLowerCase().trim());

        if (!parsed.topic && !parsed.deadline && parsed.is_conversational) {
            parsed.is_vague = false;
            parsed.clarification_prompt = null;
        } else if (isWeakTopicFinal && !parsed.is_revision && parsed.requires_docs && !isSpecificEnough) {
            // ONLY flag as vague if there is genuinely no specific context at all
            parsed.is_vague = true;
            parsed.clarification_prompt = "What specifically should the presentation or document be about?";
            parsed.topic = null;
        } else if (!parsed.deadline && !historyHasDeadline && !promptHasDeadline) {
            // If it's a communication, draft, or action task, assume deadline is 'now' if not specified
            if (/\b(send|email|mail|message|notify|invite|schedule|meet|replace|update|change|add|draft|announcement|broadcast)\b/i.test(lowerPrompt) || parsed.is_revision) {
                parsed.deadline = "now";
            } else if (!parsed.requires_docs && !/\b(doc|docx|report|article|word|ppt|pptx|presentation|slides?|deck|spreadsheet|excel|csv|xlsx)\b/i.test(lowerPrompt) && !isSpecificEnough) {
                parsed.is_vague = true;
                parsed.clarification_prompt = "When do you need this completed?";
            }
        } else if (parsed.is_vague && (promptHasDeadline || historyHasDeadline || isSpecificEnough)) {
            // If we have enough context or a deadline, override LLM's vagueness flag
            if (isSpecificEnough || (parsed.topic && !parsed.topic.toLowerCase().includes('topic'))) {
                parsed.is_vague = false;
                parsed.clarification_prompt = null;
            }
        }

        // 4. Fallback for output format (weaker LLMs copy the 'doc' template)
        if (/\b(ppt|pptx|presentation|slides?|deck)\b/i.test(lowerPrompt)) {
            parsed.output_format = 'ppt';
        } else if (/\b(doc|docx|report|article|word)\b/i.test(lowerPrompt)) {
            parsed.output_format = 'docx';
        } else if (/\b(spreadsheet|spreadsheets|excel|xlsx?|csv|workbook|data\s*sheet)\b/i.test(lowerPrompt)) {
            parsed.output_format = 'xlsx';
            parsed.requires_docs = true;
        } else {
            parsed.output_format = null;
        }

        // 5. Galgotias Metadata Intercept - STRICTLY ONLY for Galgotias University
        const isGalgotias = parsed.client_context?.toLowerCase().includes('galgotias') || 
                            /\bgalgotias\b/i.test(lowerPrompt);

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
            const promptLower = (prompt || "").toLowerCase().trim();
            const isQRDeniedInPrompt = 
                /\b(exclude|without|no|skip|don'?t|drop|remove|omit)\b.*\b(qr|wooclap)\b/i.test(promptLower) ||
                /\b(qr|wooclap)\b.*\b(exclude|skip|omit|remove|drop|none)\b/i.test(promptLower) ||
                /\b(proceed|continue|do|generate)\s+without\b/i.test(promptLower) ||
                /\b(exclude the qr|no qr|skip qr|without qr|exclude qr)\b/i.test(promptLower);

            if (!parsed.galgotias_metadata) parsed.galgotias_metadata = {};
            if (isQRDeniedInPrompt) {
                parsed.galgotias_metadata.exclude_qr = true;
            }

            // Deterministic extraction for course code and instructor name from prompt text
            const courseCodeMatch = lowerPrompt.match(/(?:course\s*code|course|code)\s*[:=\-]?\s*([a-z0-9]+)/i);
            const instructorMatch = prompt.match(/(?:instructor\s*(?:name)?|faculty|prof(?:essor)?)\s*[:=\-]?\s*([a-zA-Z\s]+?)(?:$|,|\n|\s*(?:course|date|wooclap))/i);
            if (courseCodeMatch && (!parsed.galgotias_metadata.course_code || parsed.galgotias_metadata.course_code === "null")) {
                parsed.galgotias_metadata.course_code = courseCodeMatch[1].trim();
            }
            if (instructorMatch && (!parsed.galgotias_metadata.instructor || parsed.galgotias_metadata.instructor === "null")) {
                parsed.galgotias_metadata.instructor = instructorMatch[1].trim();
            }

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
