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
        3. DYNAMIC VOLUME (CRITICAL): Read the [USER PROMPT] carefully for any slide count requests (e.g., "12 slides", "make 15 slides"). You MUST generate EXACTLY that many sections (slides). The number of topics on an AGENDA does NOT restrict the number of slides; you MUST use multiple slides to thoroughly explain a single topic to meet the requested slide count and provide deep explanations. If no count is specified, default to 10-12 sections.
        4. [PROFESSOR/EDUCATIONAL MODE]: If the user intent implies education, teaching, or audience is students, you MUST include dedicated sections for "Interactive Activities", "Q&A", and "Case Studies".
        ${intentData?.academic_level ? `5. [ACADEMIC DEPTH = COMPREHENSIVE]: Because this is an academic presentation (${intentData.academic_level} level in ${intentData.subject_domain || 'general subject'}), you MUST cover every small detail. Generate significantly more slides with deeper coverage per topic section.` : `5. [PROFESSIONAL/CLIENT MODE]: If the user intent implies corporate, client-facing, or professional context, rigorously structure the document to align with stakeholder needs.`}
        ${intentData?.client_context === 'Galgotias' ? `6. [GALGOTIAS STRICT FORMAT]: Slide 1 MUST be 'TITLE_COVER'. Slide 2 MUST be 'AGENDA' titled 'key concepts of session no.X' where X is the session number, and contain a 'bullets' array of the presentation's topics (MAX 8 topics). The last two items in the AGENDA bullets MUST be 'Activities (Group Activities)' and 'Review and Reflections'. Slide 3 MUST be 'LEARNING_OUTCOMES' containing EXACTLY two items in its 'bullets' array (representing Learning Outcome 1 and 2). IMPORTANT: The maximum of 8 topics for the AGENDA slide ONLY applies to the list on that slide. It DOES NOT limit the total number of slides. Distribute your content across multiple explanatory slides per topic as needed to hit the user's requested total slide count. The last two slides of the presentation MUST be 'EMPTY_ACTIVITY' (titled 'Activities (Group Activities)') and 'EMPTY_REVIEW' (titled 'Review and Reflections') with no content.` : ''}
        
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
        AGENDA         → Numbered list of topics for session outline.
        LEARNING_OUTCOMES → Specifically for displaying 2 learning objectives.
        EMPTY_ACTIVITY → Empty slide for professor's group activity.
        EMPTY_REVIEW   → Empty slide for professor's review.
        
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
      let parsedStruct = JSON.parse(aiService.repairJson(text));
      
      // ALGORITHMIC EXPANSION SAFETY NET
      // If the user requested a specific slide count, ensure we actually generate that many sections.
      const targetSlideCount = intentData?.slides ? parseInt(intentData.slides, 10) : 0;
      if (targetSlideCount > 0 && parsedStruct.sections && parsedStruct.sections.length < targetSlideCount) {
        console.log(`[Agent 3] Expanding truncated sections. Target: ${targetSlideCount}, Actual: ${parsedStruct.sections.length}`);
        let deficit = targetSlideCount - parsedStruct.sections.length;
        let lastContentIndex = parsedStruct.sections.length - 1;
        
        // Find the last content section (skip EMPTY_ACTIVITY or EMPTY_REVIEW or special ending slides)
        while(lastContentIndex > 0 && 
              (parsedStruct.sections[lastContentIndex].layoutType === 'EMPTY_ACTIVITY' || 
               parsedStruct.sections[lastContentIndex].layoutType === 'EMPTY_REVIEW')) {
            lastContentIndex--;
        }
        
        const baseSection = parsedStruct.sections[lastContentIndex] || parsedStruct.sections[0];
        if (baseSection) {
            // Insert expanded sections right after the last content section
            for (let i = 0; i < deficit; i++) {
                parsedStruct.sections.splice(lastContentIndex + 1, 0, {
                    title: baseSection.title + ` (Continued)`,
                    objective: `Detailed continuation and deeper explanation of ${baseSection.title}`,
                    layoutType: "BULLETS",
                    imageQuery: baseSection.imageQuery || ""
                });
            }
        }
      }
      
      return parsedStruct;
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
