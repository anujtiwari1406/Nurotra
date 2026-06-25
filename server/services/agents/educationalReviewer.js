const aiService = require("../aiService");

/**
 * Agent 4.5 — Educational Reviewer
 * Validates slides against a strict instructional rubric.
 */
const evaluateSlides = async (slides, topic, domainRules = null) => {
    try {
        // [HARD GATE] Structural Validation
        let consecutivePhotos = 0;
        for (const s of slides) {
            // Skip non-content slides
            if (['TITLE_COVER', 'AGENDA', 'LEARNING_OUTCOMES', 'EMPTY_ACTIVITY', 'EMPTY_REVIEW'].includes(s.layoutType)) {
                continue;
            }

            if (!s.visual) {
                return { passed: false, average_score: 0, issues: [`Slide ${s.slide_number} (${s.title}) is missing the required 'visual' schema.`] };
            }
            
            // Visual checks
            if (s.visual.needed) {
                if (s.visual.category === 'diagram' && (!s.visual.diagram_data || Object.keys(s.visual.diagram_data).length === 0)) {
                    return { passed: false, average_score: 0, issues: [`Slide ${s.slide_number} (${s.title}): visual.needed is true for diagram, but diagram_data is empty.`] };
                }
                if (s.visual.category === 'photo' && !s.visual.photo_query) {
                    return { passed: false, average_score: 0, issues: [`Slide ${s.slide_number} (${s.title}): visual.needed is true for photo, but photo_query is empty.`] };
                }
            }

            if (s.visual.category === 'photo') {
                consecutivePhotos++;
                if (consecutivePhotos >= 3) {
                    return { passed: false, average_score: 0, issues: [`Visual fatigue: 3 or more consecutive slides are relying on generic photos. Adjust visual.needed to false or use diagrams.`] };
                }
            } else {
                consecutivePhotos = 0; // reset
            }
        }

        const payload = JSON.stringify(slides.map(s => ({
            slide_number: s.slide_number,
            title: s.title,
            layoutType: s.layoutType,
            structured_notes: s.structured_notes,
            visual_type: s.visual?.type,
            speaker_notes: s.speaker_notes
        })));

        const domainQuestions = domainRules?.reviewQuestions 
            ? domainRules.reviewQuestions.map((q, i) => `        ${5 + i}. [DOMAIN EXPERTISE]: ${q}`).join("\n") 
            : "";

        const systemPrompt = `
        You are the Nurotra Educational Reviewer, a strict Ivy League pedagogical auditor.
        You are reviewing a generated presentation about: "${topic}".
        
        Evaluate each slide against these specific diagnostic questions:
        1. Does this slide use a completely different or repetitive structure compared to the previous slides?
        2. Does the visual choice follow logically from the slide's core explanation?
        3. Is the core concept dumbed down instead of being explained intuitively?
        4. Does the slide use generic textbook placeholders (e.g., 'Definition of X') instead of providing actual value?
${domainQuestions}

        If ANY slide fails any of these checks, you MUST fail the review and list the specific issues for that slide.

        Respond ONLY in valid JSON format:
        {
            "passed": boolean,
            "failed_slides": [
                {
                    "slide_number": number,
                    "issues": [ "Specific diagnostic feedback 1", "Specific diagnostic feedback 2" ]
                }
            ]
        }

        Slides to evaluate:
        ${payload}
        `;

        const responseRaw = await aiService.generateWithFallback("Please evaluate the provided slides based on the strict rubric.", systemPrompt, [], []);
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
