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
        1. NO BRACKETS OR PLACEHOLDERS: Never output generic descriptions like "Description of the incident" or "Definition of greenwashing". You MUST use your expert knowledge to write the ACTUAL content and specific titles.
        2. NO GENERIC TITLES: Do not use "Introduction", "Overview", or "History". Use specific titles like "The 2015 Volkswagen Emissions Scandal", "Why Consumers Distrust Green Labels", etc.
        3. DYNAMIC VOLUME & MULTI-SLIDE EXPANSION (CRITICAL): Read the [USER PROMPT] carefully. The final presentation will act as a detailed textbook for students. Each slide can physically hold a MAXIMUM of 2 detailed concepts before visually overflowing. Therefore, you MUST generate a massive number of slides. You MUST NEVER compress a complex topic into a single slide. Every major topic or concept MUST be expanded across multiple consecutive slides (e.g., Slide A: Steps 1-2, Slide B: Steps 3-4). DO NOT merge massive amounts of information into single slides. If no slide count is specified, default to 20-30 slides to ensure deep, exhaustive coverage without cramming. The number of topics on an AGENDA does NOT restrict the number of slides.
        4. [CURRICULUM MODE]: If the user intent implies education, teaching, lecture, or training, YOU MUST switch to Curriculum Mode.
           - Do NOT map one topic to one slide.
           - For EACH major topic, evaluate and generate a separate section (slide) for as many of these subtopics as relevant: Introduction/Definition, Why it exists, Core Concepts, Components, Process or Workflow, Examples, Visual Explanation, Applications, Advantages, Limitations, Comparisons, Common Mistakes or Misconceptions, and Summary.
           - SLIDE COUNT RULE: slide_count ≈ number_of_teachable_concepts. Allocate as many slides as necessary to fully explain a concept.
           - CONTENT DENSITY RULE: If a slide would contain multiple independent concepts, workflows, algorithm families, or examples, YOU MUST SPLIT the content into additional consecutive slides. Optimize for learner understanding and deep retention, NOT for a minimum slide count.
        ${intentData?.domainRules ? `5. [STRICT PEDAGOGY FRAMEWORK ALIGNMENT]: You have been assigned the '${intentData.domainRules.templateName}' pedagogy framework.
        The framework requires the following analytical angles for EVERY major topic:
        ${JSON.stringify(intentData.domainRules.structure, null, 2)}
        CRITICAL: You MUST explicitly map these framework elements across MULTIPLE slides. Do NOT just plan one slide per topic. For example, if the topic is "Machine Learning", you must plan Slide A: "Machine Learning: Definition & Problem Solved", Slide B: "Machine Learning: Process & Mechanism", Slide C: "Machine Learning: Limitations & Common Mistakes". The slide titles MUST clearly reflect which part of the framework they are covering.` : `5. [PROFESSIONAL/CLIENT MODE]: If the user intent implies corporate, client-facing, or professional context, rigorously structure the document to align with stakeholder needs.`}
        ${intentData?.client_context === 'Galgotias' ? `6. [GALGOTIAS STRICT FORMAT]: Slide 1 MUST be 'TITLE_COVER'. Slide 2 MUST be 'AGENDA' titled 'key concepts of session no.X' where X is the session number, and contain a 'bullets' array of the presentation's topics (MAX 8 topics). The last two items in the AGENDA bullets MUST be 'Activities (Group Activities)' and 'Review and Reflections'. Slide 3 MUST be 'LEARNING_OUTCOMES' containing EXACTLY two items in its 'bullets' array (representing Learning Outcome 1 and 2). IMPORTANT: You MUST generate AT LEAST 2 to 3 explanatory slides (using text-heavy layouts like BULLETS or THREE_COLUMNS, DO NOT use images) for EVERY SINGLE TOPIC listed in the agenda. The last two slides of the presentation MUST be 'EMPTY_ACTIVITY' (titled 'Activities (Group Activities)') and 'EMPTY_REVIEW' (titled 'Review and Reflections') with no content.` : ''}
        
        [USER PROMPT]:
        ${prompt}
        
        [LAYOUT DICTIONARY - FOR PRESENTATIONS ONLY]:
        If the document type is a presentation, assign a specific layoutType to each section:
        TITLE_COVER    → Opening slide.
        SECTION_DIVIDER→ Chapter break.
        THREE_COLUMNS  → Compare 3 items.
        IMAGE_SPLIT    → DO NOT USE THIS. The user explicitly wants to ignore images on slides and focus on deep text content. Use BULLETS or THREE_COLUMNS instead.
        BIG_FACT       → Single shocking stat.
        PROCESS_FLOW   → Use this when the pedagogical rules require a visual instruction chain (e.g. A -> B -> C -> D). Renders a sequential block diagram.
        CONCEPT_MAP    → Use this for connected concepts or high-level strategic breakdowns. Renders interconnected boxes.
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
      let targetSlideCount = intentData?.slides ? parseInt(intentData.slides, 10) : 0;
      if (targetSlideCount === 0 && (intentData?.academic_level || intentData?.client_context === 'Galgotias')) {
          targetSlideCount = 15; // FORCE minimum 15 slides for academic presentations
      }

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
            // Distribute expanded sections evenly among the content slides
            let insertIndex = 3; // start after LEARNING_OUTCOMES
            for (let i = 0; i < deficit; i++) {
                // Find a content section to duplicate
                if (insertIndex > parsedStruct.sections.length - 3) {
                    insertIndex = 3; // wrap around
                }
                const sectionToExtend = parsedStruct.sections[insertIndex];
                
                parsedStruct.sections.splice(insertIndex + 1, 0, {
                    title: sectionToExtend.title + ` (Continued)`,
                    objective: `Detailed continuation and deeper explanation of ${sectionToExtend.title}`,
                    layoutType: "BULLETS",
                    imageQuery: sectionToExtend.imageQuery || ""
                });
                
                insertIndex += 2; // skip the one we just inserted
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
