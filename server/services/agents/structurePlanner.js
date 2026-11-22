/**
 * Agent 3 — Structure Planner
 * Generates a dynamic slide/section structure based on the document type.
 */
const aiService = require("../aiService");

const generateStructure = async (prompt, intentData, classificationData, sourceContent = "", multimediaContext = [], temporalContext = "", originalSections = []) => {
  const systemPrompt = `
        You are the Nurotra Structure Planner. 
        Based on the User Intent and Classification provided, you must plan the structure of the document (Word, PPT, or Excel).
        
        [SOURCE CONTENT]: 
        ${sourceContent || 'None'}

        [TEMPORAL CONTEXT]:
        ${temporalContext || "No specific temporal context provided."}

        CRITICAL MISSION: You are a professional researcher and document architect. If [SOURCE CONTENT] contains verified data, performance updates, or metrics from Slack, Google Drive, or integrations, you MUST plan document sections specifically covering those actual findings, metrics, and updates (e.g. Executive Performance, Revenue & Growth Metrics, User Acquisition, Budget Allocation).
        
        STRICT RULES:
        1. NO BRACKETS OR PLACEHOLDERS: Never output generic descriptions like "Description of the incident" or "Definition of greenwashing". You MUST use your expert knowledge to write the ACTUAL content and specific titles.
        2. NO GENERIC TITLES: Do not use "Introduction", "Overview", or "History". Use specific titles like "The 2015 Volkswagen Emissions Scandal", "Why Consumers Distrust Green Labels", etc.
        3. DYNAMIC VOLUME & MULTI-SLIDE EXPANSION (CRITICAL): Read the [USER PROMPT] carefully. The final presentation will act as a detailed textbook for students. Each slide can physically hold a MAXIMUM of 2 detailed concepts before visually overflowing. Therefore, you MUST generate a massive number of slides. You MUST NEVER compress a complex topic into a single slide. Every major topic or concept MUST be expanded across multiple consecutive slides (e.g., Slide A: Steps 1-2, Slide B: Steps 3-4). DO NOT merge massive amounts of information into single slides. If no slide count is specified, default to 20-30 slides to ensure deep, exhaustive coverage without cramming. The number of topics on an AGENDA does NOT restrict the number of slides.
        4. [CURRICULUM MODE]: If the user intent implies education, teaching, lecture, or training, YOU MUST switch to Curriculum Mode.
           - Do NOT map one topic to one slide.
           - Identify the natural sub-components of the topic (e.g., for "Methodologies", you should have slides for Definition, Need, Types like Agile/Waterfall, Advantages, Disadvantages, Comparison).
           - Generate a completely natural and comprehensive slide sequence based on what students actually need to learn about this specific topic.
           - EXHAUSTIVE ENUMERATION: When a topic has multiple "Types" or "Categories" (e.g., Methodologies, Frameworks, Algorithms), you MUST exhaustively cover ALL major types. Do not just pick 2 examples and move on.
           - MULTI-SLIDE PER TYPE (CRITICAL): A single sub-type (e.g., 'Agile') contains too much information (Definition, Workflow, Pros, Cons, Examples) to fit on one slide. Therefore, you MUST allocate AT LEAST 2 SLIDES PER TYPE (e.g., Slide 1: Agile Definition & Workflow, Slide 2: Agile Advantages & Disadvantages). DO NOT cram all details of a methodology into a single slide.
           - SLIDE COUNT RULE: Allocate as many slides as necessary to fully explain the concept in depth.
           - CONTENT DENSITY RULE: If a slide would contain multiple independent concepts, or if a single concept has extensive details (pros/cons/examples), YOU MUST SPLIT the content into additional consecutive slides.
        ${intentData?.domainRules ? `5. [STRICT PEDAGOGY FRAMEWORK ALIGNMENT]: You have been assigned the '${intentData.domainRules.templateName}' pedagogy framework.
        The framework requires the following analytical angles for EVERY major topic:
        ${JSON.stringify(intentData.domainRules.structure, null, 2)}
        CRITICAL: You MUST explicitly map these framework elements across MULTIPLE slides. Do NOT just plan one slide per topic.
        CRITICAL EXCEPTION: If the user explicitly provides their own detailed structure, headings, or outline in the [USER PROMPT] or [SOURCE CONTENT], YOU MUST IGNORE THIS PEDAGOGY FRAMEWORK and strictly follow the user's provided structure. Create slides that exactly match the user's headings and subheadings without adding artificial 'Input/Output' elements.` : `5. [PROFESSIONAL/CLIENT MODE]: If the user intent implies corporate, client-facing, or professional context, rigorously structure the document to align with stakeholder needs.`}
        ${intentData?.client_context === 'Galgotias' ? `6. [GALGOTIAS STRICT FORMAT]: Topic 1 MUST be the COVER and AGENDA. The agenda slide MUST be titled 'key concepts of session no.X' where X is the session number, and contain the presentation's HIGH-LEVEL MAIN TOPICS (MAX 8 topics, e.g., Definition, Need, Types, Comparison). Do NOT list sub-types in the Agenda. The last two items in the AGENDA bullets MUST be 'Activities (Group Activities)' and 'Review and Reflections'. Topic 2 MUST be 'LEARNING_OUTCOMES' containing EXACTLY two items. IMPORTANT: You MUST generate AT LEAST 2 to 3 explanatory slides for EVERY SINGLE main topic listed in the agenda. However, for a main topic like 'Types', you MUST generate as many slides as there are sub-types (e.g., 5-7 slides just for the various types). The last two slides of the presentation MUST be 'EMPTY_ACTIVITY' and 'EMPTY_REVIEW' with no content.` : ''}
        7. EXHAUSTIVE TOPIC DECOMPOSITION (CRITICAL): If a topic contains a well-known finite list
           (e.g., "14 Principles of Management", "7 OSI Layers", "5 Porter's Forces", "Maslow's 5 Levels",
           "4 Ps of Marketing", "5 Functions of Management"), you MUST create SEPARATE SLIDES for
           EVERY SINGLE item in that list. Do NOT group 3-4 items into one slide.
           Each item/principle/layer gets its own dedicated slide with its own detailed objective.
           For example, "14 Principles of Management" MUST generate 14 individual principle slides
           PLUS introduction, overview, comparison, and summary slides (totaling ~18-20 slides for that topic alone).
           Similarly, "Functions of Management" MUST have separate slides for Planning, Organizing,
           Staffing, Directing, Controlling, and Coordinating — NOT a single slide with a table listing all of them.
        8. [DOCUMENT EDITING / REVISION MODE] (CRITICAL): If the [USER PROMPT] asks to edit, update, or add a specific section to an existing document, YOU MUST OUTPUT the ENTIRE preserved structure PLUS the exact requested new sections/topics. You MUST NOT delete or omit the original sections from your JSON output. If the user asks to add "Pricing" at the end, you MUST output the JSON containing ALL original sections exactly as provided, followed by the new topics/slides for "Pricing".
        
        
        [USER PROMPT]:
        ${prompt}
        
        [LAYOUT DICTIONARY - FOR PRESENTATIONS ONLY]:
        If the document type is a presentation, assign a specific layoutType to each section:
        TITLE_COVER    → Opening slide.
        SECTION_DIVIDER→ Chapter break.
        THREE_COLUMNS  → Compare 3 items.
        IMAGE_SPLIT    → Split 50/50 between text and illustrative image. Use this on conceptual or less text-dense slides to keep students engaged!
        BIG_FACT       → Single shocking stat.
        PROCESS_FLOW   → Sequential steps.
        CONCEPT_MAP    → Connected concepts or high-level strategic breakdowns.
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
        
        Respond ONLY with a JSON object containing a "topics" array.
        Example:
        {
          "topics": [
            {
              "topic_name": "Data Collection",
              "required_elements": ["Definition", "Why It Matters", "Process", "Example", "Common Misconception"],
              "slides": [
                { "framework_element": "Definition", "layoutType": "BULLETS", "objective": "Explain what Data Collection means..." },
                { "framework_element": "Process", "layoutType": "PROCESS_FLOW", "objective": "Detail the 5 steps..." },
                { "framework_element": "Example", "layoutType": "IMAGE_SPLIT", "objective": "Walk through a real world example..." }
              ]
            }
          ]
        }
        CRITICAL: For every element in "required_elements", you MUST generate at least one corresponding slide in the "slides" array. Do not skip elements.
    `;

  const requestedSlideCount = intentData?.slides ? parseInt(intentData.slides, 10) : 0;
  const extendedPrompt = `
        Original Prompt: ${prompt}
        Intent Data: ${JSON.stringify(intentData)}
        Classification: ${JSON.stringify(classificationData)}
        ${requestedSlideCount > 0 ? `CRITICAL USER INSTRUCTION: The user explicitly requested EXACTLY ${requestedSlideCount} slides. You MUST plan EXACTLY ${requestedSlideCount} slides in total.` : ''}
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
      
      // ALGORITHMIC EXPANSION SAFETY NET & FLATTENING
      let flatSections = [];
      
      if (parsedStruct.topics && Array.isArray(parsedStruct.topics)) {
          for (const t of parsedStruct.topics) {
              if (!t.slides) t.slides = [];
              if (!t.required_elements) t.required_elements = [];
              
              // Validation: structurally enforce that all required elements get a slide
              if (t.slides.length < t.required_elements.length) {
                  console.warn(`[Agent 3] Topic ${t.topic_name} failed element coverage. Expected ${t.required_elements.length}, got ${t.slides.length}. Padding missing elements.`);
                  const missingElements = t.required_elements.slice(t.slides.length);
                  for (const missing of missingElements) {
                      t.slides.push({
                          framework_element: missing,
                          objective: `Detailed explanation of ${missing} for ${t.topic_name}`,
                          layoutType: "BULLETS"
                      });
                  }
              }

              for (const s of t.slides) {
                  flatSections.push({
                      title: t.topic_name && s.framework_element && !['TITLE_COVER', 'AGENDA', 'LEARNING_OUTCOMES', 'EMPTY_ACTIVITY', 'EMPTY_REVIEW'].includes(s.layoutType) 
                          ? `${t.topic_name}: ${s.framework_element}` 
                          : (s.framework_element || t.topic_name || "Slide"),
                      objective: s.objective || "",
                      layoutType: s.layoutType || "BULLETS",
                      imageQuery: s.imageQuery || ""
                  });
              }
          }
          parsedStruct.sections = flatSections;
          delete parsedStruct.topics;
      } else if (parsedStruct.sections) {
          // Fallback if LLM ignored schema
          flatSections = parsedStruct.sections;
      }

      // [CRITICAL FIX]: Enforce Strict Order for University/Galgotias Contexts
      if (intentData?.client_context === 'Galgotias') {
          const front = [];
          const middle = [];
          const back = [];
          
          for (const s of parsedStruct.sections) {
              if (['TITLE_COVER', 'AGENDA', 'LEARNING_OUTCOMES'].includes(s.layoutType)) {
                  front.push(s);
              } else if (['EMPTY_ACTIVITY', 'EMPTY_REVIEW'].includes(s.layoutType)) {
                  back.push(s);
              } else {
                  middle.push(s);
              }
          }
          
          // Auto-inject missing structural slides if the AI forgot them
          if (!front.find(s => s.layoutType === 'TITLE_COVER')) {
              front.push({ title: intentData.topic || "Presentation", objective: "Cover Page", layoutType: "TITLE_COVER" });
          }
          if (!front.find(s => s.layoutType === 'AGENDA')) {
              front.push({ title: "Session Agenda", objective: "Session Outline", layoutType: "AGENDA" });
          }
          if (!front.find(s => s.layoutType === 'LEARNING_OUTCOMES')) {
              front.push({ title: "Learning Outcomes", objective: "Expected Outcomes", layoutType: "LEARNING_OUTCOMES" });
          }
          if (!back.find(s => s.layoutType === 'EMPTY_ACTIVITY')) {
              back.push({ title: "Activities", objective: "Group Activity", layoutType: "EMPTY_ACTIVITY" });
          }
          if (!back.find(s => s.layoutType === 'EMPTY_REVIEW')) {
              back.push({ title: "Review", objective: "Review and Reflection", layoutType: "EMPTY_REVIEW" });
          }
          
          // Ensure perfect sorting within the structural blocks
          front.sort((a, b) => {
              const order = { 'TITLE_COVER': 1, 'AGENDA': 2, 'LEARNING_OUTCOMES': 3 };
              return (order[a.layoutType] || 0) - (order[b.layoutType] || 0);
          });
          
          back.sort((a, b) => {
              const order = { 'EMPTY_ACTIVITY': 1, 'EMPTY_REVIEW': 2 };
              return (order[a.layoutType] || 0) - (order[b.layoutType] || 0);
          });
          
          parsedStruct.sections = [...front, ...middle, ...back];
      }

      const userRequestedCount = intentData?.slides ? parseInt(intentData.slides, 10) : 0;
      let targetSlideCount = userRequestedCount;
      
      // Do not apply default slide counts if this is a revision, because we need to preserve existing slides
      if (targetSlideCount === 0 && !intentData?.is_revision && (intentData?.academic_level || intentData?.client_context === 'Galgotias')) {
          targetSlideCount = 12; // Default to 12 slides for academic/Galgotias if user did not specify slide count
      }

      // 1. If LLM generated fewer slides than target, expand to ensure minimum slide count floor
      if (targetSlideCount > 0 && parsedStruct.sections && parsedStruct.sections.length < targetSlideCount) {
        console.log(`[Agent 3] Expanding sections to meet requested slide count floor. Target: ${targetSlideCount}, Actual: ${parsedStruct.sections.length}`);
        let deficit = targetSlideCount - parsedStruct.sections.length;
        let lastContentIndex = parsedStruct.sections.length - 1;
        
        while(lastContentIndex > 0 && 
              (parsedStruct.sections[lastContentIndex].layoutType === 'EMPTY_ACTIVITY' || 
               parsedStruct.sections[lastContentIndex].layoutType === 'EMPTY_REVIEW')) {
            lastContentIndex--;
        }
        
        const baseSection = parsedStruct.sections[lastContentIndex] || parsedStruct.sections[0];
        if (baseSection) {
            let insertIndex = 3; 
            for (let i = 0; i < deficit; i++) {
                if (insertIndex > parsedStruct.sections.length - 3) {
                    insertIndex = 3; 
                }
                const sectionToExtend = parsedStruct.sections[insertIndex];
                
                parsedStruct.sections.splice(insertIndex + 1, 0, {
                    title: sectionToExtend.title + ` (Continued)`,
                    objective: `Detailed continuation and deeper explanation of ${sectionToExtend.title}`,
                    layoutType: "BULLETS",
                    imageQuery: sectionToExtend.imageQuery || ""
                });
                
                insertIndex += 2; 
            }
        }
      }

      // 2. CONTENT COMPLETENESS PRIORITY:
      if (intentData?.is_revision && originalSections && originalSections.length > 0) {
          // The LLM often stubbornly refuses to output the old sections, only outputting the new ones.
          // We will programmatically check if it dropped the original sections and prepend them if missing.
          const newTitles = parsedStruct.sections.map(s => s.title.toLowerCase());
          const originalFirstTitle = originalSections[0].title ? originalSections[0].title.toLowerCase() : "";
          
          // If the new structure doesn't start with the first original slide, it probably dropped the old structure.
          if (originalFirstTitle && !newTitles.includes(originalFirstTitle)) {
              console.log(`[Agent 3] LLM omitted original structure. Programmatically preserving ${originalSections.length} old sections.`);
              // We check if the user asked to REPLACE something. If they just said "add", we append to the end (or before conclusion).
              let insertIndex = originalSections.length;
              // If the original has "Conclusion" slides, we might want to insert the new slides BEFORE the conclusion.
              const conclusionIndex = originalSections.findIndex(s => s.title && s.title.toLowerCase().includes('conclusion'));
              if (conclusionIndex !== -1) {
                  insertIndex = conclusionIndex;
              }
              
              const mergedSections = [...originalSections];
              mergedSections.splice(insertIndex, 0, ...parsedStruct.sections);
              parsedStruct.sections = mergedSections;
          }
      }

      console.log(`[Agent 3] Final Structure Planned: ${parsedStruct.sections?.length} slides (Content Completeness Preserved).`);
      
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
