const aiService = require("../aiService");

/**
 * Agent 2.5 — Pedagogy Engine
 * Classifies the educational domain and returns a strict instructional framework.
 */
const getDomainTemplate = async (topic, intentData) => {
    try {
        const systemPrompt = `
        You are the Nurotra Pedagogy Engine.
        Classify the following topic into one of these strict educational domains:
        1. "CS_DATA_SCIENCE" (Computer Science, AI, Data Science, IT)
        2. "ENGINEERING" (Mechanical, Electrical, Civil, Physics, Hard Sciences)
        3. "BUSINESS" (Business, Management, Strategy, Startups)
        4. "FINANCE" (Finance, Economics, Accounting, Investing)
        5. "PSYCHOLOGY" (Psychology, Behavioral Science, Sociology)
        6. "MARKETING" (Marketing, Advertising, Sales, Funnels)
        7. "MEDICINE" (Medicine, Healthcare, Biology, Anatomy)
        8. "LAW" (Law, Legal Studies, Policy)
        9. "GENERAL_HUMANITIES" (History, Literature, Arts, General Topics)

        Topic: "${topic}"
        Context: "${intentData?.client_context || 'General Academic'}"

        Respond ONLY with the exact domain key (e.g. "CS_DATA_SCIENCE"). Nothing else.
        `;

        const domainRaw = await aiService.generateWithFallback("Please classify the domain based on the instructions.", systemPrompt, [], []);
        const domain = domainRaw.trim().toUpperCase();

        const templates = {
            "CS_DATA_SCIENCE": {
                name: "Computer Science / AI / Data Science",
                structure: [
                    "Definition: [What is it?]",
                    "Problem It Solves: [Why do we need it?]",
                    "Input: [What data goes in?]",
                    "Process / Mechanism: [What happens internally?]",
                    "Output: [What comes out?]",
                    "Real Example: [A concrete, relatable example]",
                    "Industry Application: [How big tech uses this]",
                    "Limitation: [A technical drawback]",
                    "Common Student Mistake: [What students confuse this with]"
                ],
                visualRequirement: "For every major concept, MUST generate a 'visual_instruction' array for a PROCESS_FLOW diagram (e.g. ['Input', 'Training', 'Model', 'Prediction']). CRITICAL: Do NOT artificially compress lists to match the example length. You MUST include ALL necessary technical steps (e.g., 5, 7, or 9 steps) required for 100% technical accuracy.",
                tone: "Analytical, precise, and highly objective. Emphasize algorithmic efficiency, computational constraints, and exact technical definitions. Avoid fluffy marketing speak.",
                reviewQuestions: [
                    "Are the technical mechanisms explicitly described step-by-step, or vaguely hand-waved?",
                    "Does the limitation cover actual computational/edge-cases rather than just generic 'it takes time'?"
                ]
            },
            "ENGINEERING": {
                name: "Engineering & Hard Sciences",
                structure: [
                    "Concept: [Definition]",
                    "Physical/Technical Principle: [The underlying physics/math]",
                    "Components: [What parts make it up?]",
                    "Working Mechanism: [How does it operate?]",
                    "Real System Example: [A real-world machine or system]",
                    "Advantages: [Why use this?]",
                    "Limitations: [Physical constraints or drawbacks]",
                    "Practical Application: [Where is it used?]"
                ],
                visualRequirement: "For every major concept, MUST generate a 'visual_instruction' array for a SYSTEM_DIAGRAM (e.g. ['Energy Source', 'Turbine', 'Generator', 'Grid']). CRITICAL: Do NOT artificially compress lists to match the example length. You MUST include ALL necessary technical steps required for 100% technical accuracy.",
                tone: "Rigorous, systematic, and grounded in physical reality. Emphasize forces, constraints, safety factors, and mathematical principles.",
                reviewQuestions: [
                    "Is the underlying physics/math principle explicitly connected to how the mechanism operates?",
                    "Are the limitations framed around realistic physical constraints (e.g., thermodynamics, material strength)?"
                ]
            },
            "BUSINESS": {
                name: "Business & Management",
                structure: [
                    "Problem: [The market or organizational pain point]",
                    "Why It Matters: [Impact on revenue or efficiency]",
                    "Business Logic: [The core theory or framework]",
                    "Real Company Example: [How a specific company used this]",
                    "Strategic Implications: [Long-term effects]",
                    "Risks: [What could go wrong]",
                    "Key Takeaway: [Core lesson for managers]"
                ],
                visualRequirement: "For every major concept, MUST generate a 'visual_instruction' array for a CONCEPT_MAP (e.g. ['Problem', 'Strategy', 'Execution', 'ROI']). CRITICAL: Do NOT artificially compress lists to match the example length. You MUST include ALL necessary technical steps required for 100% technical accuracy.",
                tone: "Strategic, high-level, and ROI-focused. Emphasize competitive advantage, market positioning, leadership dynamics, and bottom-line impact.",
                reviewQuestions: [
                    "Is the business logic tied directly to tangible outcomes like revenue, cost savings, or market share?",
                    "Does the real company example focus on actionable strategic maneuvers rather than just naming a brand?"
                ]
            },
            "FINANCE": {
                name: "Finance & Economics",
                structure: [
                    "Definition: [What is the metric or concept?]",
                    "Formula/Calculation: [How is it derived?]",
                    "Interpretation: [What does a high/low number mean?]",
                    "Real Company Example: [Use real numbers from a known company]",
                    "Risks: [Why this metric can be misleading]",
                    "Investor Perspective: [How Wall Street views this]",
                    "Decision Impact: [How it affects business choices]"
                ],
                visualRequirement: "For every major concept, MUST generate a 'visual_instruction' array for a DATA_FLOW (e.g. ['Revenue', 'COGS', 'Gross Margin', 'Net Income']). CRITICAL: Do NOT artificially compress lists to match the example length. You MUST include ALL necessary technical steps required for 100% technical accuracy.",
                tone: "Quantitative, risk-averse, and highly structured. Emphasize data, metrics, market efficiency, and the time-value of money.",
                reviewQuestions: [
                    "Are the financial metrics or formulas explained clearly and interpreted accurately?",
                    "Does the investor perspective accurately reflect Wall Street's focus on risk vs. return?"
                ]
            },
            "PSYCHOLOGY": {
                name: "Psychology & Behavioral Science",
                structure: [
                    "Misconception: [What people wrongly believe]",
                    "Why Humans Behave This Way: [Evolutionary or social reason]",
                    "Cognitive Mechanism: [The brain/mind process]",
                    "Everyday Analogy: [A highly relatable scenario]",
                    "Experiment/Research Example: [Famous study proving this]",
                    "Practical Application: [How to use this in daily life]",
                    "Key Insight: [Core psychological takeaway]"
                ],
                visualRequirement: "For every major concept, MUST generate a 'visual_instruction' array for a CAUSAL_CHAIN (e.g. ['Stimulus', 'Cognitive Bias', 'Irrational Action', 'Result']). CRITICAL: Do NOT artificially compress lists to match the example length. You MUST include ALL necessary technical steps required for 100% technical accuracy.",
                tone: "Empathetic, research-driven, and human-centric. Emphasize cognitive biases, evolutionary context, and empirical studies.",
                reviewQuestions: [
                    "Is the cognitive mechanism grounded in actual behavioral science or neurology rather than pop-psychology?",
                    "Does the experiment/research example reference a plausible or famous empirical study?"
                ]
            },
            "MARKETING": {
                name: "Marketing",
                structure: [
                    "Concept: [Definition]",
                    "Consumer Psychology: [Why the customer cares]",
                    "The Strategy: [How it is executed]",
                    "Real Campaign Example: [A famous ad or brand move]",
                    "Metrics for Success: [How it is measured]",
                    "Common Pitfall: [Why campaigns fail]",
                    "Key Takeaway: [Core lesson for marketers]"
                ],
                visualRequirement: "For every major concept, MUST generate a 'visual_instruction' array for a FUNNEL (e.g. ['Awareness', 'Interest', 'Desire', 'Action']). CRITICAL: Do NOT artificially compress lists to match the example length. You MUST include ALL necessary technical steps required for 100% technical accuracy.",
                tone: "Persuasive, creative, and consumer-focused. Emphasize brand perception, psychological triggers, and campaign ROI.",
                reviewQuestions: [
                    "Is the consumer psychology explicitly linked to why the customer cares about the concept?",
                    "Are the metrics for success actually measurable marketing KPIs (e.g., CAC, LTV, Conversion Rate)?"
                ]
            }
        };

        // Default to Psychology if not matched or if General Humanities
        const template = templates[domain] || templates["PSYCHOLOGY"];
        return {
            domain: domain,
            templateName: template.name,
            structure: template.structure,
            visualRequirement: template.visualRequirement
        };

    } catch (error) {
        console.error("[Pedagogy Engine] Classification failed:", error.message);
        // Fallback to psychology structure
        return {
            domain: "GENERAL",
            templateName: "General Pedagogy",
            structure: [
                "Common Misconception: [What students get wrong]",
                "The 'Why': [Historical reason or core problem]",
                "Real-World Analogy: [Relatable comparison]",
                "The Core Takeaway: [The concept explained intuitively]"
            ],
            visualRequirement: "",
            tone: "Clear, engaging, and highly accessible. Use conversational yet professional language suitable for a general audience.",
            reviewQuestions: [
                "Is the analogy genuinely relatable and easy for a layperson to understand?",
                "Is the core takeaway clear and free of unnecessary jargon?"
            ]
        };
    }
};

module.exports = { getDomainTemplate };
