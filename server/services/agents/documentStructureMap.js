/**
 * Document Structure Routing Map
 * Provides specific structural templates and slide sequences for different document types.
 * Helps prevent the LLM from using a generic default structure for everything.
 */

const DOCUMENT_STRUCTURES = {
    pitch_deck: {
        description: "A startup or product pitch deck to investors or clients.",
        slide_sequence: [
            "title — dark bg, large centered text, tagline",
            "problem — stat callout left, description right",
            "solution — 3-icon grid with labels",
            "market_size — large number callout, TAM/SAM/SOM",
            "product — screenshot left, 3 bullet features right",
            "traction — timeline or chart",
            "team — photo grid with names/roles",
            "ask — dark bg, single centered CTA"
        ]
    },
    status_report: {
        description: "A professional project or team status report.",
        slide_sequence: [
            "title — date and project name",
            "executive_summary — 3 KPI callouts",
            "progress — horizontal timeline",
            "risks — two-column table",
            "next_steps — numbered list with owners"
        ]
    },
    training_deck: {
        description: "An educational presentation or workshop material.",
        slide_sequence: [
            "title — dark bg, bold title",
            "agenda — simple bulleted list",
            "concept_intro — definition left, graphic right",
            "example — real-world scenario (two-column)",
            "practice — activity or quiz layout",
            "summary — key takeaways checklist"
        ]
    },
    technical_architecture: {
        description: "A presentation explaining software systems, code, or engineering.",
        slide_sequence: [
            "title — dark bg, system name",
            "overview — high-level bullet summary",
            "architecture_diagram — full-bleed image",
            "core_components — 3-column feature grid",
            "code_example — ide-style dark code block",
            "performance — data table or chart",
            "next_steps — bulleted list"
        ]
    },
    default_presentation: {
        description: "A standard professional presentation.",
        slide_sequence: [
            "title — dark bg, large centered text",
            "executive_summary — stat callout and bullets",
            "key_points — two-column comparison or list",
            "deep_dive — detailed text with image",
            "data_insight — chart or data table",
            "conclusion — dark bg, summary bullets"
        ]
    },
    galgotias_lecture: {
        description: "An official Galgotias University Lecture presentation.",
        slide_sequence: [
            "Slide 1: TITLE_COVER — Course, Session, Instructor info",
            "Slide 2: BULLETS — Session Outline",
            "Slide 3: BULLETS — Learning Outcomes (LO 1 and LO 2)",
            "Slide 4: THREE_COLUMNS — Core Concepts",
            "Slide 5: DIAGONAL_SPLIT — Detailed Explanation",
            "Slide 6: IMAGE_FULL — Learning Activity 1 (Requires QR Code)",
            "Slide 7: IMAGE_FULL — Learning Activity 2 (Requires QR Code)",
            "Slide 8: IMAGE_FULL — Review and Reflection (Requires QR Code)"
        ]
    }
};

/**
 * Get the structure template for a given intent or topic.
 * @param {string} intentTopic - The topic, intent classification, or user request.
 * @returns {Object} The matched structure template or default.
 */
const getStructureTemplate = (intentTopic = "", clientContext = "") => {
    const topic = intentTopic.toLowerCase();
    
    if (clientContext === "Galgotias" || topic.includes("galgotias")) return DOCUMENT_STRUCTURES.galgotias_lecture;
    if (topic.includes("pitch") || topic.includes("investor")) return DOCUMENT_STRUCTURES.pitch_deck;
    if (topic.includes("status") || topic.includes("report") || topic.includes("update")) return DOCUMENT_STRUCTURES.status_report;
    if (topic.includes("training") || topic.includes("education") || topic.includes("course") || topic.includes("lesson")) return DOCUMENT_STRUCTURES.training_deck;
    if (topic.includes("technical") || topic.includes("architecture") || topic.includes("code") || topic.includes("system")) return DOCUMENT_STRUCTURES.technical_architecture;
    
    return DOCUMENT_STRUCTURES.default_presentation;
};

module.exports = { DOCUMENT_STRUCTURES, getStructureTemplate };
