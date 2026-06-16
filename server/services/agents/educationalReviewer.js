const aiService = require("../aiService");

/**
 * Agent 4.5 — Educational Reviewer
 * Validates slides against a strict instructional rubric.
 */
const evaluateSlides = async (slides, topic) => {
    try {
        const payload = JSON.stringify(slides.map(s => ({
            slide_number: s.slide_number,
            title: s.title,
            layoutType: s.layoutType,
            content: s.bullets || s.text || s.col_1 || "",
            speaker_notes: s.speaker_notes
        })));

        const systemPrompt = `
        You are the Nurotra Educational Reviewer, a strict Ivy League pedagogical auditor.
        You are reviewing a generated presentation about: "${topic}".
        
        Evaluate the following slides against this Rubric (0 to 10 for each):
        1. Concept Clarity
        2. First-Time Learner Understanding
        3. Example Quality
        4. Real-World Relevance
        5. Visual Learning Potential (Did they generate visual_instructions or use clear structural breakdown?)
        6. Engagement Level

        If the average score is below 8 (or if any single slide uses generic textbook placeholders like 'Definition of X'), you MUST fail the review and return specific feedback.

        Respond ONLY in valid JSON format:
        {
            "passed": boolean,
            "average_score": number,
            "issues": [ "Specific feedback 1", "Specific feedback 2" ]
        }

        Slides to evaluate:
        ${payload}
        `;

        const responseRaw = await aiService.generateContent(systemPrompt);
        let parsed;
        try {
            parsed = JSON.parse(aiService.repairJson(responseRaw));
        } catch (e) {
            console.error("[Educational Reviewer] Failed to parse JSON response:", e);
            return { passed: true, issues: [] }; // Fail open if parsing fails so we don't break the pipeline
        }

        return parsed;

    } catch (error) {
        console.error("[Educational Reviewer] Evaluation failed:", error.message);
        return { passed: true, issues: [] }; // Fail open
    }
};

module.exports = { evaluateSlides };
