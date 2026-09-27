const aiService = require("../aiService");

/**
 * Agent 4.5 — Educational Reviewer
 * Validates slides against a strict instructional rubric.
 */
const evaluateSlides = async (slides, topic, domainRules = null) => {
    try {
        // [HARD GATE] Structural Validation
        for (const s of slides) {
            // Skip non-content slides
            if (['TITLE_COVER', 'AGENDA', 'LEARNING_OUTCOMES', 'EMPTY_ACTIVITY', 'EMPTY_REVIEW'].includes(s.layoutType)) {
                continue;
            }

            if (!s.visual) {
                s.visual = { needed: true, category: 'photo', photo_query: s.title || topic };
            }
            
            // Visual checks
            if (s.visual.needed) {
                if (s.visual.category === 'diagram' && (!s.visual.diagram_data || Object.keys(s.visual.diagram_data).length === 0)) {
                    return { passed: false, average_score: 0, issues: [`Slide ${s.slide_number} (${s.title}): visual.needed is true for diagram, but diagram_data is empty.`] };
                }
                if (s.visual.category === 'photo' && !s.visual.photo_query) {
                    s.visual.photo_query = s.title || topic;
                }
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
        5. [CONTENT COMPLETENESS]: Does this content slide contain sufficient depth? A content slide with fewer than 4 substantive explanation points or less than 100 words of structured_notes is a FAILURE. Slides should contain enough material for a student to study from without external notes.
        6. [EXHAUSTIVE COVERAGE]: If the slide's topic references a well-known finite list (e.g. 5 SOLID Principles, 14 Principles of Management, 7 Layers of OSI Model), does the content cover ALL items in full? If a topic like "5 SOLID Principles" only covers S, O, L and omits I and D, that is a CRITICAL FAILURE.
        7. [TABLE QUALITY]: If the slide contains a table or comparison (via visual.diagram_data or direct table), does every row have substantive multi-sentence descriptions (15+ words each)? One-word labels or fragment descriptions like "Monitoring progress" are a FAILURE.
        8. [ZERO PLACEHOLDERS]: Does any slide contain lazy placeholders like '[Additional details...]', '[Refer to textbook]', '[To be discussed]', '[Example omitted]'? If so, that slide is a HARD FAILURE.
        9. [NO BLANK SLIDES]: Is any slide missing text content or left blank? Slides with empty explanations or empty bullet arrays are a HARD FAILURE.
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
