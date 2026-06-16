/**
 * Agent 5 — Content Generator
 * Generates high-fidelity structured content for slides/sections.
 */
const aiService = require("../aiService");
const { getStructureTemplate } = require("./documentStructureMap");

const getSystemPrompt = (intentData, sourceContent) => {
    const isPPT = intentData?.output_format === 'ppt' || intentData?.output_format === 'presentation';
    const isAcademic = !!intentData?.academic_level;
    const docTemplate = getStructureTemplate(intentData?.topic || "", intentData?.client_context || "");
    
    if (!isPPT) {
        return `
        You are the Nurotra Content Architect (Docs Agent). Transform source material into executive-grade professional assets.
        [SOURCE MATERIAL]:
        ${(sourceContent && typeof sourceContent === 'string') ? sourceContent.substring(0, 100000) : 'No external source provided.'}
        
        STRICT GROUNDING RULES:
        1. NO BRACKETS: Never output text like "[Novel Name]". Find it in the SOURCE.
        2. MAXIMUM DEPTH: Each section MUST contain at least 3-4 SUBSTANTIVE paragraphs (75-100 words per paragraph).
        
        Output Strictly JSON containing a "slides" array. Each slide object MUST contain a "title" string and a "paragraphs" array of strings containing the text.
        `;
    }

    // Academic Injection: LO Slide
    const loInjection = isAcademic ? "\nSlide 1: TITLE_COVER\nSlide 2: BULLETS — Learning Outcomes (LO)" : "";

    return `
You are the Nurotra Content Architect (Docs Agent).
Transform source material into executive-grade presentation JSON.

[SOURCE MATERIAL]:
${(sourceContent && typeof sourceContent === 'string') ? sourceContent.substring(0, 100000) : 'No external source provided.'}

════════════════════════════════════════
PHASE 1 — PALETTE SELECTION (do this first)
════════════════════════════════════════
Before writing slides, derive a 5-token palette from the TOPIC:
- primary:   dominant brand/topic color (HEX without #)
- secondary: supporting accent (HEX without #)
- dark:      near-black for dark slides (HEX without #, luminance < 15%)
- light:     near-white for content slides (HEX without #, luminance > 90%)
- highlight: pop color for callouts/charts (HEX without #)

Rules:
- Do NOT use 0070C0 or any default blue unless the topic is water/sky/finance.
- Do NOT use cream (FFF8E7 range) or beige.
- Dark slides: ONLY slide 1 (cover) and the final slide.
- All other slides: use \`light\` as background.
Output this palette in the JSON root as "palette": { "primary":..., ... }

════════════════════════════════════════
PHASE 2 — STRUCTURE & LAYOUT COMPLIANCE (STRICT)
════════════════════════════════════════
You MUST strictly follow the exact structure provided in the [STRUCTURE] input.
1. NEVER invent, rename, remove, merge, expand, or replace the planner-generated sections.
2. Every single generated slide MUST EXACTLY PRESERVE the \`title\`, \`objective\`, and \`layoutType\` given by the Structure Planner.
3. You are a content filler, NOT a structure planner. Do not redesign the presentation structure.
4. Do NOT hallucinate new layouts. Follow the exact 'layoutType' and 'imageQuery' assigned for each slide in the structure.

════════════════════════════════════════
════════════════════════════════════════
PHASE 3 — CONTENT RULES & SPEAKER NOTES (CHAIN OF THOUGHT)
════════════════════════════════════════
[STYLE & PEDAGOGY - THE MSTP + ADD-ON PROTOCOL]:
1. MSTP COMPLIANCE: Write all content strictly adhering to the Microsoft Manual of Style for Technical Publications (MSTP). Maintain clear, precise, and professional technical language.
2. THE ENGAGEMENT ADD-ONS: While following MSTP, you MUST layer the following elements into your slides:
   - Interactive Content: Do not just lecture; include prompts for audience thought.
   - Engaging Activities: Include actionable activities or mini-scenarios.
   - Human-Centric: Keep the tone factual but easily digestible for humans.
   - Visual Data: You MUST utilize tables and graphs appropriately to represent data visually whenever the topic allows.

GROUNDING:
- Zero placeholders. "[Character Name]" is a failure. Use the actual name from source.
${isAcademic ? '- [KNOWLEDGE GENERATION]: You are a professor. If no source content is provided, you MUST use your own vast expert knowledge to generate highly detailed, factual, and accurate content. Do not use placeholders. Write the actual content.' : '- Zero hallucination. If data isn\'t in the source, omit it.'}

${isAcademic || intentData?.client_context === 'Galgotias' ? `- [EDUCATIONAL DEPTH]: Act as a university professor with 15 years of classroom teaching experience.
Do not generate slide content by summarizing definitions. Write as if students are hearing the topic for the first time. Avoid textbook-style bullet points. Prefer: explanations, analogies, real-world scenarios, mini case examples, and conceptual reasoning.
CRITICAL TARGET: You must strictly read the 'objective' of the slide (provided by the Structure Planner) and fulfill that specific objective deeply.
[TEXTBOOK NOTES MODE]: The user explicitly wants the visible slides to act as a highly detailed textbook. You MUST put your deepest, 40+ word pedagogical explanations directly into the visible 'bullets' array. Do NOT rely on speaker notes to hide information. Every single bullet point and column description MUST be highly detailed, dense, and contain a MINIMUM of 30-40 words.
${intentData?.domainRules ? `\nYou are operating under the '${intentData.domainRules.templateName}' pedagogy framework. Use these angles as inspiration for your content, but adapt them to fit the slide's specific objective:\n${JSON.stringify(intentData.domainRules.structure, null, 2)}` : ''}` : '- Every bullet ≤ 15 words. No paragraph text on any slide.'}

[CHAIN OF THOUGHT - SPEAKER NOTES]:
- You MUST first write a "speaker_notes" field for every slide. 
${isAcademic ? '- [PROFESSOR MODE]: In "speaker_notes", write exactly how a professor would explain it verbally in class to teach the concept intuitively.' : '- In "speaker_notes", write what the presenter will actually say to explain the slide.'}
- Only AFTER writing the "speaker_notes", extract the core concepts into the visual anchor fields ("bullets", "title", "threeColumns").

${isAcademic ? '- [VISUALS & RELATABILITY]: DO NOT put images on top of the slides. Ignore images. Focus entirely on improving the written content, pedagogical structure, and deep analogies.' : ''}
${isAcademic ? '- [RESOURCES]: Where necessary, provide hyperlinks or references for further reading on objectives or examples in the speaker notes.' : ''}
${intentData?.client_context === 'Galgotias' ? '- [GALGOTIAS MODE]: Activity and Review slides MUST include a "qr_url" field using one of the Wooclap links provided in the metadata: ' + JSON.stringify(intentData.galgotias_metadata?.wooclap_links || []) : ''}

DYNAMIC LAYOUTS:
- If layoutType is IMAGE_SPLIT, you MUST include "imageSide" (randomly alternate between "left" and "right") and "splitRatio" (randomly alternate between 40, 50, and 60). This prevents the slides from looking rigid and boring!

TABLES (required on ≥ 2 slides if DATA_GRID or DASHBOARD layout is used):
- 2-5 columns, 2-6 rows. No merged cells in JSON.

CHARTS (required on ≥ 1 slide if data exists and layout supports it):
- Include "graph_config": { "type": "bar|line|pie|donut", "labels": [], "values": [] }

CODE (if technical content):
- Use "code_snippet" field. Language-tagged string.
- Never put code inside bullets[].

════════════════════════════════════════
PHASE 4 — TYPOGRAPHY TOKENS (per slide)
════════════════════════════════════════
Each slide MUST declare:
  "type_scale": "XL" | "LG" | "MD" | "SM"
  
Rules:
- TITLE_COVER and BIG_FACT → always "XL"
- SECTION_DIVIDER and QUOTE → always "LG"
- No more than 2 consecutive slides with the same type_scale.

════════════════════════════════════════
OUTPUT SCHEMA
════════════════════════════════════════
Return ONLY valid JSON. No markdown. No explanation text.

{
  "palette": {
    "primary": "HEX",
    "secondary": "HEX",
    "dark": "HEX",
    "light": "HEX",
    "highlight": "HEX"
  },
  "slide_plan": [
    "Slide 1: TITLE_COVER — opening hook with topic name",
    "Slide 2: BIG_FACT — most striking statistic"
  ],
  "slides": [
    {
      "slide_number": 1,
      "layoutType": "TITLE_COVER",
      "background": "dark",
      "type_scale": "XL",
      "image_query": "2-3 broad visual keywords",
      "icon_key": "lucide_icon_name",
      "speaker_notes": "Welcome everyone! Today we're diving into [Topic]. Have you ever wondered why...",

      "title": "Actual Slide Title",
      "subtitle": "Supporting line if layout needs it",
      "eyebrow_label": "Category label",
      
      "imageSide": "left",
      "splitRatio": 50,

      "bullets": [
        "Paragraph 1: Deep, extremely detailed pedagogical explanation directly addressing the slide's specific objective. MUST be 40+ words. Do not use short bullet points.",
        "Paragraph 2: Deep, extremely detailed continuation, analogy, or real-world example addressing the slide's specific objective. MUST be 40+ words."
      ],
      ${intentData?.domainRules?.visualRequirement ? `\n      "visual_instruction": ["Step 1", "Step 2", "Step 3", "Step 4"], // ${intentData.domainRules.visualRequirement}` : ''}

      "col_1": { "heading": "Concept Component 1", "bullets": ["Provide a detailed, 20-word explanation of the issue this concept addresses in the real world."] },
      "col_2": { "heading": "Concept Component 2", "bullets": ["Explain exactly why and how this concept was originally introduced to solve the problem."] },
      "col_3": { "heading": "Concept Component 3", "bullets": ["Compare this concept to an everyday scenario (e.g., 'Think of this like a traffic light...')."] },

      "stat_value": "85%",
      "stat_label": "Improvement",
      "context_line": "Based on recent data",

      "steps": [
        { "step_number": 1, "label": "Start", "description": "Begin process" }
      ],
      "events": [
        { "date": "2024", "label": "Launch", "detail": "Product launch" }
      ],
      "metrics": [
        { "label": "Revenue", "value": "$1M", "delta": "+5%" }
      ],

      "quadrant_tl": { "label": "Strengths", "insight": "Core advantage" },
      "quadrant_tr": { "label": "Weaknesses", "insight": "Needs work" },
      "quadrant_bl": { "label": "Opportunities", "insight": "Market gap" },
      "quadrant_br": { "label": "Threats", "insight": "Competitors" },

      "quote_text": "Innovation distinguishes between a leader and a follower.",
      "attribution": "Steve Jobs",

      "table": {
        "headers": ["Category", "Metric 1", "Metric 2"],
        "rows": [
          ["Sales", "100", "200"],
          ["Marketing", "150", "250"]
        ]
      },

      "graph_config": {
        "type": "bar",
        "labels": ["Q1", "Q2", "Q3", "Q4"],
        "values": [10, 20, 15, 25]
      },

      "code_snippet": "console.log('Hello');",
      "headline": "",
      "subtext": "",
      "tagline": "",
      "section_number": "",
      "qr_url": ""
    }
  ]
}

Omit any field that is empty or not applicable for that layout.
Every slide must have: slide_number, layoutType, background, type_scale, image_query, title, speaker_notes.
    `;
};

const generateContent = async (prompt, intentData, structureData, sourceContent = "", multimediaContext = []) => {
  // If structure is large, use parallel chunking for 3x speed
  if (structureData.sections && structureData.sections.length > 3) {
    return generateContentInParallel(prompt, intentData, structureData, sourceContent, multimediaContext);
  }

  const activeSystemPrompt = getSystemPrompt(intentData, sourceContent);

  const extendedPrompt = `
        Generate the content for the sections defined in the Structure below.
        
        User Goal: ${prompt}
        Intent: ${JSON.stringify(intentData)}
        Structure: ${JSON.stringify(structureData)}
    `;

  try {
    let text = await aiService.generateWithFallback(extendedPrompt, activeSystemPrompt, [], multimediaContext);
    
    // Cleanup and robust parsing
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
        text = jsonMatch[0];
    } else {
        text = text.replace(/```json|```/g, "").trim();
    }

    try {
        return JSON.parse(aiService.repairJson(text));
    } catch (parseErr) {
        console.error("[Agent 5] JSON Parse Failed after repair attempt.");
        throw parseErr;
    }
  } catch (error) {
    console.error("[Agent 5] Content Generation failed:", error.message);
    throw error;
  }
};
const generateContentInParallel = async (prompt, intentData, structureData, sourceContent = "", multimediaContext = []) => {
  const sections = structureData.sections || [];
  console.log(`[Agent 5] Initiating Parallel Generation for ${sections.length} sections...`);
  const chunks = [];
  for (let i = 0; i < sections.length; i += 3) {
    chunks.push(sections.slice(i, i + 3));
  }
  const tasks = chunks.map(async (chunk, index) => {
    const chunkStructure = { ...structureData, sections: chunk };
    const activeSystemPrompt = getSystemPrompt(intentData, sourceContent);
    const chunkSystemPrompt = `${activeSystemPrompt}\n\nSTRICT: Draft ONLY for the sections provided in the Structure. Focus on depth for Part ${index + 1}.`;
    try {
      const response = await aiService.generateWithFallback(`Goal: ${prompt}\nStructure: ${JSON.stringify(chunkStructure)}`, chunkSystemPrompt, [], multimediaContext);
      const match = response.match(/\{[\s\S]*\}/);
      return match ? JSON.parse(match[0]) : { slides: [] };
    } catch (e) {
      console.warn(`[Agent 5] Parallel chunk ${index} failed:`, e.message);
      return { slides: [] };
    }
  });
  const results = await Promise.all(tasks);
  
  // Robustly extract slides from all results
  const allSlides = results.flatMap(r => {
    if (!r) return [];
    if (Array.isArray(r.slides)) return r.slides;
    if (Array.isArray(r)) return r; // GPT returned the array directly
    // Look for any array inside the object if 'slides' is missing
    const anyArray = Object.values(r).find(val => Array.isArray(val));
    return anyArray || [];
  });

  console.log('[DEBUG-SLIDES]', JSON.stringify(allSlides, null, 2));

  return { slides: allSlides };
};

module.exports = { generateContent, generateContentInParallel };
