/**
 * Agent 3 — Structure Planner
 * Generates a dynamic slide/section structure based on the document type.
 */
const aiService = require("../aiService");

const generateStructure = async (prompt, intentData, classificationData, sourceContent = "", multimediaContext = [], temporalContext = "") => {
  const systemPrompt = `
        You are the Nurotra Structure Planner. 
        Based on the User Intent and Classification provided, you must plan the structure of the document (Word, PPT, or Excel).
        
        [SOURCE CONTENT]: 
        ${sourceContent || 'None'}

        [TEMPORAL CONTEXT]:
        ${temporalContext || "No specific temporal context provided."}

        CRITICAL MISSION: You are a professional researcher. You MUST consult the attached PDF files to find the REAL name of the novel, the ACTUAL names of all characters, and the REAL plot details.
        
        STRICT RULES:
        1. NO BRACKETS: Never output titles like "[Novel Name]" or "Analysis of [Character]". Use the actual names from the book.
        2. NO GENERIC TITLES: Do not use "Introduction", "Character List", or "Synopsis". Use specific titles like "The Fate of Arjun in Meerut", "Riya's Ambitions and Sacrifices", etc.
        3. DYNAMIC VOLUME: Analyze the [USER PROMPT] for any explicit length constraints (e.g., "10 slides", "5 pages", "short presentation"). You MUST strictly obey this constraint. If no constraint is given, default to 6-8 distinct sections.
        4. [PROFESSOR/EDUCATIONAL MODE]: If the user intent implies education, teaching, or audience is students, you MUST include dedicated sections for "Interactive Activities", "Q&A", and "Case Studies".
        ${intentData?.academic_level ? `5. [ACADEMIC DEPTH = COMPREHENSIVE]: Because this is an academic presentation (${intentData.academic_level} level in ${intentData.subject_domain || 'general subject'}), you MUST cover every small detail. Generate significantly more slides with deeper coverage per topic section.` : `5. [PROFESSIONAL/CLIENT MODE]: If the user intent implies corporate, client-facing, or professional context, rigorously structure the document to align with stakeholder needs.`}
        
        [USER PROMPT]:
        ${prompt}
        
        [LAYOUT DICTIONARY - FOR PRESENTATIONS ONLY]:
        If the document type is a presentation, assign a specific layoutType to each section:
        TITLE_COVER    → Opening slide.
        SECTION_DIVIDER→ Chapter break.
        THREE_COLUMNS  → Compare 3 items.
        DIAGONAL_SPLIT → One big claim + supporting visual side.
        BIG_FACT       → Single shocking stat.
        PROCESS_FLOW   → Sequential steps.
        DATA_GRID      → Structured comparison.
        QUADRANT       → 2×2 matrix.
        TIMELINE       → Chronological events.
        DASHBOARD      → Multi-metric overview.
        QUOTE          → Pull quote.
        BULLETS        → Supporting detail (DEFAULT).
        IMAGE_FULL     → Visual impact.
        
        Respond ONLY with a JSON object containing a "sections" array.
        Example: { "sections": [{ "title": "Arjun's Early Struggles in the Novel", "objective": "Detail his background and arrival...", "layoutType": "BULLETS", "imageQuery": "Arjun arriving in Meerut" }] }
    `;

  const extendedPrompt = `
        Original Prompt: ${prompt}
        Intent Data: ${JSON.stringify(intentData)}
        Classification: ${JSON.stringify(classificationData)}
    `;

  try {
    let text = await aiService.generateWithFallback(extendedPrompt, systemPrompt, [], multimediaContext);

    // Cleanup and repair
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      text = jsonMatch[0];
    } else {
      text = text.replace(/```json|```/g, "").trim();
    }

    try {
      return JSON.parse(aiService.repairJson(text));
    } catch (parseErr) {
      console.error("[Agent 3] JSON Parse Failed after repair attempt.");
      throw parseErr;
    }
  } catch (error) {
    console.error("[Agent 3] Structure Planning failed:", error.message);
    throw error;
  }
};

module.exports = { generateStructure };
