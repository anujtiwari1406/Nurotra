/**
 * Document Structure Routing Map
 * Provides specific structural templates and slide sequences for different document types.
 * Helps prevent the LLM from using a generic default structure for everything.
 */

const DOCUMENT_STRUCTURES = {
    pitch_deck: {
        description: "A startup or product pitch deck to investors or clients.",
        slide_sequence: [
            "Slide 1: TITLE_COVER — dark bg, large centered text, tagline",
            "Slide 2: IMAGE_SPLIT — problem stat callout left, image right",
            "Slide 3: THREE_COLUMNS — solution 3-icon grid with labels",
            "Slide 4: BIG_FACT — large number callout, TAM/SAM/SOM",
            "Slide 5: IMAGE_SPLIT — product features left, image right",
            "Slide 6: DATA_GRID — traction timeline or chart",
            "Slide 7: IMAGE_SPLIT — team photo grid with names/roles",
            "Slide 8: TITLE_COVER — dark bg, single centered CTA ask"
        ]
    },
    status_report: {
        description: "A professional project or team status report.",
        slide_sequence: [
            "Slide 1: TITLE_COVER — date and project name",
            "Slide 2: BULLETS — executive summary 3 KPI callouts",
            "Slide 3: PROCESS_FLOW — horizontal timeline",
            "Slide 4: IMAGE_SPLIT — risks two-column text with image",
            "Slide 5: BULLETS — next steps numbered list with owners"
        ]
    },
    training_deck: {
        description: "An educational presentation or workshop material.",
        slide_sequence: [
            "Slide 1: TITLE_COVER — dark bg, bold title",
            "Slide 2: BULLETS — agenda simple bulleted list",
            "Slide 3: IMAGE_SPLIT — concept intro left, image right",
            "Slide 4: IMAGE_SPLIT — real-world example left, image right",
            "Slide 5: IMAGE_FULL — practice activity or quiz layout",
            "Slide 6: BULLETS — summary key takeaways checklist"
        ]
    },
    technical_architecture: {
        description: "A presentation explaining software systems, code, or engineering.",
        slide_sequence: [
            "Slide 1: TITLE_COVER — dark bg, system name",
            "Slide 2: BULLETS — high-level bullet summary",
            "Slide 3: IMAGE_FULL — architecture diagram full-bleed",
            "Slide 4: THREE_COLUMNS — 3-column feature grid",
            "Slide 5: BULLETS — ide-style dark code block",
            "Slide 6: DATA_GRID — performance data table or chart",
            "Slide 7: BULLETS — next steps bulleted list"
        ]
    },
    default_presentation: {
        description: "A standard professional presentation.",
        slide_sequence: [
            "Slide 1: TITLE_COVER — dark bg, large centered text",
            "Slide 2: BIG_FACT — stat callout and bullets",
            "Slide 3: IMAGE_SPLIT — key points text left, image right",
            "Slide 4: IMAGE_SPLIT — deep dive text left, image right",
            "Slide 5: DATA_GRID — chart or data table",
            "Slide 6: TITLE_COVER — dark bg, summary bullets"
        ]
    },
    galgotias_lecture: {
        description: "An official Galgotias University Lecture presentation.",
        slide_sequence: [
            "Slide 1: TITLE_COVER — Course, Session, Instructor info",
            "Slide 2: BULLETS — Session Outline",
            "Slide 3: BULLETS — Learning Outcomes (LO 1 and LO 2)",
            "Slide 4: IMAGE_SPLIT — Core Concepts (Text on left, relevant Image on right)",
            "Slide 5: IMAGE_SPLIT — Detailed Explanation (Text on left, relevant Image on right)",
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
