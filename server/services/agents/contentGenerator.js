/**
 * Agent 5 — Content Generator
 * Generates high-fidelity structured content for slides/sections.
 */
const aiService = require("../aiService");
const { getStructureTemplate } = require("./documentStructureMap");

const buildPersonaPreferenceBlock = (intentData) => {
    const userPrefs = intentData?.userPreferences || null;
    if (!userPrefs) return "";

    const tone = userPrefs.tone || 'executive_concise';
    const depth = userPrefs.formatting?.bulletLevelDepth || 2;
    const includeExecSummary = userPrefs.formatting?.includeExecutiveSummary !== false ? 'YES' : 'NO';
    const tabularPreferred = userPrefs.formatting?.tabularDataPreferred ? 'YES (Strongly prioritize structured data tables)' : 'AS_NEEDED';
    const denied = Array.isArray(userPrefs.deniedActions) && userPrefs.deniedActions.length > 0
        ? `\nSTRICTLY FORBIDDEN ACTIONS (LEARNED FROM USER HISTORY):\n- ${userPrefs.deniedActions.join('\n- ')}`
        : "";

    return `
========================================
LEARNED USER PREFERENCE OVERRIDES (NuroMemory)
========================================
- Target Communication Tone: ${String(tone).toUpperCase()}
- Max Bullet Nesting Depth: ${depth}
- Executive Summary Included: ${includeExecSummary}
- Tabular Data Preference: ${tabularPreferred}${denied}
`;
};

const getSystemPrompt = (intentData, sourceContent) => {
    const isPPT = intentData?.output_format === 'ppt' || intentData?.output_format === 'presentation';
    const isExcel = intentData?.output_format === 'excel' || intentData?.output_format === 'xlsx';
    const isAcademic = !!intentData?.academic_level || intentData?.client_context === 'Galgotias';
    const docTemplate = getStructureTemplate(intentData?.topic || "", intentData?.client_context || "");
    const personaToneInjection = buildPersonaPreferenceBlock(intentData);
    
    if (isExcel) {
        return `
        You are the Nurotra Senior Data Analyst & Spreadsheet Architect (Excel Engine). Transform source material, user requirements, and raw data into a professional, human-analyst grade, multi-tab Excel workbook.
        ${personaToneInjection}
        [SOURCE MATERIAL & GROUNDING DATA]:
        ${(sourceContent && typeof sourceContent === 'string') ? sourceContent.substring(0, 100000) : 'No external source provided.'}
        
        CRITICAL RULES FOR EXCEL GENERATION (HUMAN ANALYST STANDARD):

        1. STRICT TAB & SHEET COMPLIANCE (HIGHEST PRIORITY):
           - If the user specifies tab or sheet names in their prompt (e.g. "1. Transaction Master", "2. Regional & Product Summary", "3. Rep Performance Leaderboard"):
             You MUST create EXACTLY those sheets with those EXACT names in that exact order.
             NEVER replace user-specified sheet names with generic financial or SaaS sheets.
           - If the user specifies N sheets, output exactly N sheets.
           - Only if the user does NOT specify sheet names, logically architect 2 to 4 sheets (e.g. "Master Data", "Summary & Aggregations", "KPI Tracker").

        2. VERBATIM RAW DATA INGESTION & ZERO DATA LOSS (MANDATORY):
           - If the user prompt or source material contains raw records, tabular data, CSV rows, or delimited lines:
             You MUST copy and populate EVERY SINGLE ROW verbatim into the designated raw data / master sheet (e.g. 'Transaction Master').
             NEVER truncate, omit, sample, or summarize raw data rows. If the user provides 25 transaction rows (ORD-1001 to ORD-1025), ALL 25 rows must be present in the sheet.
             Preserve all IDs (e.g. Order_ID), dates, rep names, client names, product lines, units, unit prices, discounts, gross revenues, and margins exactly as provided.

        3. REAL AGGREGATIONS & DERIVED METRICS:
           - For summary, breakdown, or analysis sheets (e.g., "Regional & Product Summary"):
             Aggregate the actual raw data across the requested dimensions (e.g., group by Region, group by Product Line).
             Calculate exact Totals (Total Revenue, Total Units Sold) and Averages (Average Gross Margin %) based on the master data rows.
           - For leaderboard, ranking, or performance sheets (e.g., "Rep Performance Leaderboard"):
             Group and aggregate by entity (e.g. Sales Rep), calculating Total Closed Revenue, Deals Closed (count of transactions), and Quota Attainment % (Total Closed Revenue / Quota).
             Rank rows logically (e.g. highest revenue to lowest).

        4. DATA TYPES & FORMATTING CONVENTIONS:
           - Headers: descriptive, clean column title strings. Headers must be unique per sheet.
           - Numeric values: numbers (e.g., 14, 450, 2200).
           - Currency: formatted string (e.g. "$16,625", "$1,250") or numeric with currency intent.
           - Percentages: formatted percentage (e.g. "78%", "5%") or decimal (0.78).
           - Formulas: Use Excel formulas where appropriate (e.g., "=SUM(G2:G26)", "=AVERAGE(K2:K26)", "=C2-D2", "=SUMIF(...)").

        5. TITLE:
           - Always output a top-level "title" representing the workbook subject (e.g. "Enterprise Sales Transaction Data").

        Output Strictly JSON containing a "title" string and a "sheets" array matching this format:
        {
          "title": "Enterprise Sales Transaction Data",
          "sheets": [
            {
              "name": "Transaction Master",
              "headers": ["Order_ID", "Date", "Sales_Rep", "Region", "Client_Name", "Product_Line", "Units", "Unit_Price", "Discount", "Gross_Revenue", "Gross_Margin_Pct"],
              "rows": [
                 ["ORD-1001", "2025-01-04", "Marcus Vance", "North", "Apex Global", "Cloud Suite", 14, "$1,250", "5%", "$16,625", "78%"],
                 ["ORD-1002", "2025-01-06", "Elena Rostova", "West", "BluePeak Tech", "AI Analytics Engine", 6, "$4,800", "10%", "$25,920", "84%"]
              ]
            },
            {
              "name": "Regional & Product Summary",
              "headers": ["Dimension", "Category", "Total Revenue", "Total Units Sold", "Avg Gross Margin %"],
              "rows": [
                 ["Region", "North", "$92,100", 97, "73.4%"],
                 ["Region", "West", "$106,600", 31, "84.0%"],
                 ["Product Line", "Cloud Suite", "$105,175", 90, "79.2%"]
              ]
            },
            {
              "name": "Rep Performance Leaderboard",
              "headers": ["Rank", "Sales Rep", "Total Closed Revenue", "Deals Closed", "Quota Attainment %"],
              "rows": [
                 [1, "Elena Rostova", "$106,600", 6, "142.1%"],
                 [2, "Marcus Vance", "$92,100", 5, "122.8%"]
              ]
            }
          ]
        }
        `;
    }

    if (!isPPT) {
        return `
        You are the Nurotra Content Architect (Docs Agent). Transform source material into executive-grade professional assets.
        ${personaToneInjection}
        [SOURCE MATERIAL]:
        ${(sourceContent && typeof sourceContent === 'string') ? sourceContent.substring(0, 100000) : 'No external source provided.'}
        
        STRICT GROUNDING RULES:
        1. NO BRACKETS: Never output text like "[Novel Name]". Find it in the SOURCE.
        2. MAXIMUM DEPTH: Each section MUST contain at least 3-4 SUBSTANTIVE paragraphs (75-100 words per paragraph).
        3. GOLDEN RATIO (CRITICAL): You MUST balance the report with Tables and Images to make it professional.
           - Whenever there is data, statistics, or comparisons to be made, you MUST include a "table" object containing "headers" (array of strings) and "rows" (array of arrays of strings). Do this for at least 1-2 sections.
           - To make the report visually engaging, credible, and balanced (NOT cluttered), include an "image_query" ONLY for section 1 (the overview) and 2-3 additional well-spaced key sections (MAXIMUM 3-4 images total across the entire report). NEVER put "image_query" on consecutive sections, and OMIT "image_query" on sections that already have a "table". Provide a clean, highly specific 2-4 word search keyword (e.g. "Indian Parliament Architecture", "Lok Sabha Hall New Delhi", "Constitution Hall India"). Do NOT output synthetic AI URLs.
        4. CRITICAL DATA GROUNDING & ZERO HALLUCINATION (MANDATORY):
           - If [SOURCE MATERIAL] contains verified data, metrics, financial numbers, user counts, performance updates, dates, or allocation codes (e.g. from Slack, Google Drive, or Orchestration Team Outputs), you MUST strictly incorporate those EXACT numbers and details into the report text, executive summary, and tables.
           - DO NOT invent synthetic, rounded, or conflicting replacement numbers (e.g., if the source specifies $1,420,000 revenue or 45,200 active users, you MUST use those exact figures, NOT $450,000 or 1,200).
           - Structure tables directly around the real metrics provided in the source material.
        
        Output Strictly JSON containing a "title" string and a "slides" array:
        - "title": A precise, descriptive, executive-grade document title matching the topic (e.g., "Majnu ka Tila: Cultural Heritage & Urban Ecology" or "Comprehensive Assessment of Majnu ka Tila"). Never use generic titles like "New Document" or "Report".
        - "slides": array of section objects. Each object MUST contain:
          - "title": string (descriptive section heading)
          - "paragraphs": array of strings (minimum 3-4 paragraphs)
          - "table": object with "headers" and "rows" (ONLY if applicable, otherwise omit)
          - "image_query": string (ONLY on section 1 and 2-3 spaced non-table sections, max 3-4 total; omit on all other sections. A clean, specific 2-4 word search query for Unsplash/web image search)
          - "image_url": string (ONLY if an exact verified image URL was provided in SOURCE MATERIAL, otherwise omit)
        `;
    }

    // Academic Injection: LO Slide
    const loInjection = isAcademic ? "\nSlide 1: TITLE_COVER\nSlide 2: BULLETS — Learning Outcomes (LO)" : "";
    
    // Domain Tone Injection
    const domainTone = intentData?.domainRules?.tone ? `\n════════════════════════════════════════\nDOMAIN TONE & VOICE (CRITICAL)\n════════════════════════════════════════\n${intentData.domainRules.tone}\n` : "";


    return `
You are the Nurotra Content Architect (Docs Agent).
Transform source material into executive-grade presentation JSON.
${domainTone}${personaToneInjection}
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

GROUNDING & ANTI-HALLUCINATION (CRITICAL):
- Zero placeholders. "[Character Name]" is a failure. Use the actual name from source.
- STRICT DATA ACCURACY: Use ONLY the exact values, entities, numbers, and metrics present in the extracted context. DO NOT estimate, round, extrapolate, or invent ANY figure not explicitly present.
- AMBIGUITY HANDLING: If the source material is missing context (e.g., no title, no axis labels, no units, or unclear figures), explicitly state that it is unlabeled or unknown. DO NOT invent units like "millions" or "dollars" if they are not stated.
${isAcademic || intentData?.is_revision ? '- [KNOWLEDGE GENERATION]: You MUST use your own vast expert knowledge to generate highly detailed, factual, and accurate content for the user\'s explicit additions/edits, even if not in the source. Do not use placeholders. Write the actual content.' : '- Zero hallucination. If data isn\'t in the source, omit it.'}

${isAcademic || intentData?.client_context === 'Galgotias' ? `- [EDUCATIONAL DEPTH]: Act as a university professor with 15 years of classroom teaching experience.
Do not generate slide content by summarizing definitions. Write as if students are hearing the topic for the first time. Avoid textbook-style bullet points. Prefer: explanations, analogies, real-world scenarios, mini case examples, and conceptual reasoning.
CRITICAL TARGET: You must strictly read the 'objective' of the slide (provided by the Structure Planner) and fulfill that specific objective deeply.
[LECTURE NOTE TRANSFORMATION MODE - HIGHEST PRIORITY]

The generated slides must be a direct transformation of detailed lecture notes.

Do not create a normal presentation summary.

First create complete university-level lecture notes internally, then convert those notes into slides while preserving the same depth, explanations, examples, and teaching flow.

The final slides should feel like a textbook chapter divided into slides.

Requirements:

1. Every concept must be explained in simple beginner-friendly language.

2. Do not only mention definitions.
   For every important topic include:

* What it is
* Why it is needed
* How it works
* Real-world example
* Advantages
* Disadvantages
* When it is used

3. Maintain teaching sequence:

* Introduction
* Basic concepts
* Detailed explanation
* Examples
* Comparison
* Summary

4. Slides must contain complete explanations, not keywords.

Bad:
"Agile is flexible and fast."

Good:
"Agile is a software development approach where work is divided into smaller iterations. Instead of creating the entire software at once, teams build, test, and improve small parts continuously based on customer feedback."

5. Preserve the depth of lecture notes:
   A student should be able to study only from the slides without needing external notes, but using strict structured formatting.
   
6. NEVER include generic, overused analogies like "chef/recipe", "gardening", or "building a house". Focus purely on technical explanations.

7. Avoid compressing information just because it is a slide.

[STRUCTURED NOTES MODE]:
The visible slides should act as highly structured, readable study material.
Do not hide explanations in speaker notes.
Do NOT write long paragraphs.

Each slide must contain punchy, structured elements:
* Short definition/explanation
* Bulleted important points
* Practical context (if applicable)
${intentData?.domainRules ? `\nYou are operating under the '${intentData.domainRules.templateName}' pedagogy framework. Use these angles as inspiration for your content, but adapt them to fit the slide's specific objective:\n${JSON.stringify(intentData.domainRules.structure, null, 2)}` : ''}` : '- Every bullet ≤ 15 words. No paragraph text on any slide.'}

/* [CHAIN OF THOUGHT - SPEAKER NOTES]:
- You MUST first write a "speaker_notes" field for every slide. 
${isAcademic ? '- [PROFESSOR MODE]: In "speaker_notes", write exactly how a professor would explain it verbally in class to teach the concept intuitively.' : '- In "speaker_notes", write what the presenter will actually say to explain the slide.'}
- Only AFTER writing the "speaker_notes", extract the core concepts into the strict structural fields. */

[MANDATORY HUMAN-CENTRIC FIELDS (CRITICAL)]:
EVERY SINGLE SLIDE (including AGENDA, TITLE_COVER, etc.) MUST include:
1. "structured_notes": Highly structured study notes for the slide. For the AGENDA slide, list the topics. You MUST NOT write long paragraphs. You MUST write in short, punchy lines exactly like this:
   Definition
   [Short line explaining it]
   
   Flow / Steps:
   - Step 1
   - Step 2
   
   Example:
   [Short example scenario]
   
   Use '\\n' for line breaks. Use '- ' for bullet points. It must look like clean, readable study notes.

${isAcademic ? '- [VISUALS & RELATABILITY]: Focus entirely on improving the written content, pedagogical structure, and deep analogies.' : ''}
${isAcademic ? '- [RESOURCES]: Where necessary, provide hyperlinks or references for further reading on objectives or examples in the speaker notes.' : ''}
${intentData?.client_context === 'Galgotias' ? '- [GALGOTIAS MODE]: Activity and Review slides MUST include a "qr_url" field using one of the Wooclap links provided in the metadata: ' + JSON.stringify(intentData.galgotias_metadata?.wooclap_links || []) : ''}


[VISUAL DECISION RULE]
Select visuals strategically based on slide content density:
1. For HEAVY CONTENT slides (slides containing 4+ detailed bullet paragraphs or >60 words total):
   Set "needed": false. Heavy content slides use full slide width (W=8.5) to keep text spacious and prevent any overflow into footer elements.
2. For CONCISE CONTENT slides (<60 words) or structured data slides:
   Set "needed": true and choose the matching visual type:
   - 3+ sequential steps → category: "diagram", subtype: "process_flow"
   - Numeric comparisons → category: "diagram", subtype: "bar_chart"
   - Attribute comparisons → category: "diagram", subtype: "comparison_table" or "quadrant"
   - Chronological sequence → category: "diagram", subtype: "timeline"
   - Concise definitions / concepts / applications → category: "photo", photo_query: "2-3 clean core search keywords representing the subject (e.g. 'discipline workplace office', 'deep learning neural network')"

Output this exact JSON structure per slide as part of its content object:
"visual": {
  "needed": boolean,
  "category": "diagram" | "photo" | null,
  "subtype": "process_flow" | "bar_chart" | "comparison_table" | "quadrant" | "timeline" | "illustrative_photo" | null,
  "reasoning": "one sentence explaining why this visual choice fits this slide",
  "diagram_data": {
    // ONLY populate if category == "diagram"
    // For process_flow / timeline: { "nodes": ["step1 label", "step2 label", ...] }
    // For bar_chart: { "labels": [...], "values": [...], "unit": "..." }
    // For comparison_table: { "headers": [...], "rows": [[...], [...]] }
    // For quadrant: { "x_label": "...", "y_label": "...", "items": [{"label":"...", "x":0-1, "y":0-1}] }
  },
  "photo_query": "2-3 clean core search keywords (e.g. 'discipline workplace office')" // ONLY populate if category == "photo", else null
}

CRITICAL: diagram_data must be built from content ALREADY WRITTEN on this slide (e.g. if the slide's core_explanation lists steps, those exact steps go into diagram_data.nodes). Never invent new data for the visual that isn\'t already reflected in the slide's text.

════════════════════════════════════════
PHASE 3.5 — CONTENT COMPLETENESS ENFORCEMENT (HIGHEST PRIORITY)
════════════════════════════════════════

1. EXHAUSTIVE ENUMERATION (CRITICAL):
   When a topic contains a FINITE, WELL-KNOWN LIST of items (e.g., "5 SOLID Principles in OOP (Single Responsibility, Open/Closed, Liskov Substitution, Interface Segregation, Dependency Inversion)", "14 Principles of Management by Henri Fayol", "7 Layers of OSI Model", "5 Porter's Forces", "4 Ps of Marketing", "5 Functions of Management", "Maslow's 5 Levels", "14 Points of Deming"), you MUST list and explain EVERY SINGLE ITEM in full.
   Do NOT pick 3 items (e.g. S, O, L) and skip the remaining 2 (I, D). Partial coverage is a HARD FAILURE.
   If a slide's objective says "explain the principles" you must cover ALL of them across the available slides or in clean structured bullets.

2. STRICT PROHIBITION ON PLACEHOLDER STRINGS (ZERO TOLERANCE):
   NEVER output lazy placeholder phrases like "[Additional details covered in lecture discussion...]", "[Refer to textbook]", "[To be discussed]", or "[Example omitted]".
   Every slide MUST contain real, concrete, professional explanations and real-world code/domain examples. If an example is requested or needed, provide an actual real-world example scenario (e.g., "In e-commerce, an OrderService handles order placement while PaymentProcessor handles payments independently").

3. CONTENT DENSITY & BOUNDARY BUDGET PER SLIDE (STRICT LAYOUT BOUNDARY):
   - Target content volume: 3 to 5 substantive bullet points (80 to 120 words TOTAL per slide).
   - Each bullet point MUST be a high-quality, explanatory sentence (12-18 words per bullet), formatted as '- Bold Label: Clear explanation'.
   - SUB-HEADER LIMIT: A single slide MUST NEVER contain more than 2 sub-heading blocks (e.g., 'Definition:' with 1-2 bullets, and 'Key Impact:' with 2 bullets).
   - STRICT PROHIBITION: DO NOT output 4+ subheadings (e.g. Definition, Importance, Example, Advantages, Key Points, Flow) on a single slide. Cramming everything onto one slide causes severe text overflow beyond slide boundaries. Keep each slide laser-focused on the specific sub-topic or objective specified for that slide.

3. TABLE COMPLETENESS (CRITICAL):
   When generating a comparison_table or any table via visual.diagram_data:
   - You MUST include ALL known items in the domain, not just 3-4 representative ones.
   - For "Functions of Management" → include Planning, Organizing, Staffing, Directing, Controlling, Coordinating.
   - Each row MUST have substantive descriptions (minimum 15-20 words per description cell), not fragments.
   - Bad: "Controlling" → "Monitoring progress and making adjustments."
   - Good: "Controlling" → "The systematic process of monitoring organizational performance against planned
     objectives, measuring deviations from standards, analyzing root causes, and implementing corrective
     actions to ensure goals are achieved within timeline and budget constraints."

4. VISUAL DATA GENERATION TARGET:
   - At least 30-40% of content slides should have meaningful visuals (visual.needed = true).
   - Process topics → process_flow with 4-8 nodes covering all steps
   - Comparison topics → comparison_table with ALL items (not a subset)
   - Data/metrics topics → bar_chart with realistic labeled data
   - Historical/sequential topics → timeline with key milestones
   - Do NOT skip visuals just because text already covers the content — visuals reinforce understanding.


DYNAMIC LAYOUTS:
- If layoutType is IMAGE_SPLIT, you MUST include "imageSide" (randomly alternate between "left" and "right") and "splitRatio" (randomly alternate between 40, 50, and 60). This prevents the slides from looking rigid and boring!

CODE (if technical content):
- Use "code_snippet" field. Language-tagged string.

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
      /* "speaker_notes": "Welcome everyone! Today we're diving into [Topic]. Have you ever wondered why...", */

      "title": "Actual Slide Title",
      "subtitle": "Supporting line if layout needs it",
      "eyebrow_label": "Category label",
      
      "structured_notes": "Definition\\nAgile is a flexible methodology.\\n\\nFlow:\\n- Build\\n- Test\\n- Improve\\n\\nExample:\\nBuilding a shopping app.",
      
      "visual": {
        "type": "none",
        "reasoning": "This is an introductory analogy slide, no structural diagram is needed.",
        "data": {}
      },
      
      "imageSide": "left",
      "splitRatio": 50,
      
      "col_1": { "heading": "Concept Component 1", "bullets": ["Provide a detailed, 20-word explanation of the issue this concept addresses in the real world."] },
      "col_2": { "heading": "Concept Component 2", "bullets": ["Explain exactly why and how this concept was originally introduced to solve the problem."] },
      "col_3": { "heading": "Concept Component 3", "bullets": ["Compare this concept to an everyday scenario (e.g., 'Think of this like a traffic light...')."] },

      "stat_value": "85%",
      "stat_label": "Improvement",
      "context_line": "Based on recent data",

      "code_snippet": "console.log('Hello');",
      "qr_url": ""
    }
  ]
}

Omit any field that is empty or not applicable for that layout.
Every slide must have: slide_number, layoutType, background, type_scale, title, and visual.
All content slides MUST have: structured_notes.
    `;
};

/**
 * Robust Raw Table Extractor from text / prompt
 * Handles multi-line pipe tables (| Col1 | Col2 |), markdown tables, and inline delimited records.
 */
const parseRawTableFromText = (text) => {
    if (!text || typeof text !== 'string') return null;

    // 1. Multi-line table with pipes
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const pipeLines = lines.filter(l => (l.match(/\|/g) || []).length >= 3);

    // 2. If lines are few but contain multiple record IDs (e.g. ORD-1001, REC-101, etc.)
    if (pipeLines.length < 2 && /\|/.test(text)) {
        const idMatches = text.match(/\b([A-Z]{2,5}-\d{2,6})\b/g);
        if (idMatches && idMatches.length >= 2) {
            const rawParts = text.split(/(?=\b[A-Z]{2,5}-\d{2,6}\b)/);
            if (rawParts.length >= 2) {
                const headerPart = rawParts[0];
                const headerLine = headerPart.split(/\r?\n/).find(l => (l.match(/\|/g) || []).length >= 3) || headerPart;
                const headers = headerLine.split('|').map(c => c.trim().replace(/^.*:\s*/, '')).filter(Boolean);
                const rows = [];
                for (let i = 1; i < rawParts.length; i++) {
                    const rowCells = rawParts[i].split('|').map(c => c.trim()).filter(Boolean);
                    if (rowCells.length >= 3) {
                        rows.push(rowCells);
                    }
                }
                if (headers.length >= 3 && rows.length >= 2) {
                    return { headers, rows };
                }
            }
        }
    }

    if (pipeLines.length >= 2) {
        const parsed = pipeLines.map(line => {
            return line.split('|').map(c => c.trim()).filter((c, idx, arr) => !(idx === 0 && c === '') && !(idx === arr.length - 1 && c === ''));
        }).filter(r => r.length >= 3);

        if (parsed.length >= 2) {
            let headers = parsed[0];
            let dataStartIdx = 1;
            if (parsed[1] && parsed[1].every(c => /^[-:\s]+$/.test(c))) {
                dataStartIdx = 2;
            }
            const rawRows = parsed.slice(dataStartIdx).filter(r => !r.every(c => /^[-:\s]+$/.test(c)));
            if (rawRows.length > 0) {
                return { headers, rows: rawRows };
            }
        }
    }

    return null;
};

/**
 * Builds analytical summary sheets from raw transaction/sales records
 */
const buildSummariesFromRawSalesTable = (headers, rows, prompt = "") => {
    const colIdx = {};
    headers.forEach((h, i) => {
        colIdx[h.toLowerCase().replace(/[^a-z0-9]/g, '_')] = i;
    });

    const getVal = (row, keyRegex) => {
        const foundKey = Object.keys(colIdx).find(k => keyRegex.test(k));
        return foundKey !== undefined ? row[colIdx[foundKey]] : '';
    };

    const parseNum = (val) => {
        if (typeof val === 'number') return val;
        if (!val) return 0;
        const cleaned = String(val).replace(/[^0-9.-]/g, '');
        return parseFloat(cleaned) || 0;
    };

    const hasRegion = Object.keys(colIdx).some(k => /region/i.test(k));
    const hasProduct = Object.keys(colIdx).some(k => /product/i.test(k));
    const hasRep = Object.keys(colIdx).some(k => /rep|salesperson|agent/i.test(k));

    const generatedSheets = [];

    // 1. Regional & Product Summary
    if (hasRegion || hasProduct) {
        const summaryHeaders = ["Dimension", "Category", "Total Revenue", "Total Units Sold", "Avg Gross Margin %"];
        const summaryRows = [];

        if (hasRegion) {
            const regionMap = {};
            rows.forEach(r => {
                const reg = getVal(r, /region/i) || 'Unknown';
                if (!regionMap[reg]) regionMap[reg] = { rev: 0, units: 0, margins: [] };
                regionMap[reg].rev += parseNum(getVal(r, /gross_rev|revenue|amount/i));
                regionMap[reg].units += parseNum(getVal(r, /unit(s)?$/i));
                const m = parseNum(getVal(r, /margin/i));
                if (m) regionMap[reg].margins.push(m > 1 ? m / 100 : m);
            });
            Object.entries(regionMap).sort((a,b) => b[1].rev - a[1].rev).forEach(([reg, data]) => {
                const avgMargin = data.margins.length > 0 ? (data.margins.reduce((a,b)=>a+b,0) / data.margins.length) : 0;
                summaryRows.push([
                    "Region",
                    reg,
                    "$" + Math.round(data.rev).toLocaleString("en-US"),
                    data.units,
                    (avgMargin * 100).toFixed(1) + "%"
                ]);
            });
        }

        if (hasProduct) {
            const prodMap = {};
            rows.forEach(r => {
                const prod = getVal(r, /product/i) || 'Unknown';
                if (!prodMap[prod]) prodMap[prod] = { rev: 0, units: 0, margins: [] };
                prodMap[prod].rev += parseNum(getVal(r, /gross_rev|revenue|amount/i));
                prodMap[prod].units += parseNum(getVal(r, /unit(s)?$/i));
                const m = parseNum(getVal(r, /margin/i));
                if (m) prodMap[prod].margins.push(m > 1 ? m / 100 : m);
            });
            Object.entries(prodMap).sort((a,b) => b[1].rev - a[1].rev).forEach(([prod, data]) => {
                const avgMargin = data.margins.length > 0 ? (data.margins.reduce((a,b)=>a+b,0) / data.margins.length) : 0;
                summaryRows.push([
                    "Product Line",
                    prod,
                    "$" + Math.round(data.rev).toLocaleString("en-US"),
                    data.units,
                    (avgMargin * 100).toFixed(1) + "%"
                ]);
            });
        }

        if (summaryRows.length > 0) {
            generatedSheets.push({
                name: "Regional & Product Summary",
                headers: summaryHeaders,
                rows: summaryRows
            });
        }
    }

    // 2. Rep Performance Leaderboard
    if (hasRep) {
        const repHeaders = ["Rank", "Sales Rep", "Total Closed Revenue", "Deals Closed", "Quota Attainment %"];
        const repRows = [];
        const repMap = {};
        // Detect quota from prompt if specified, default to $75,000
        const quotaMatch = prompt.match(/quota\s*(?:of)?\s*[$]?\s*([\d,]+)/i);
        const quota = quotaMatch ? parseNum(quotaMatch[1]) : 75000;

        rows.forEach(r => {
            const rep = getVal(r, /rep|salesperson|agent/i) || 'Unknown';
            if (!repMap[rep]) repMap[rep] = { rev: 0, deals: 0 };
            repMap[rep].rev += parseNum(getVal(r, /gross_rev|revenue|amount/i));
            repMap[rep].deals += 1;
        });

        const sortedReps = Object.entries(repMap).sort((a, b) => b[1].rev - a[1].rev);
        sortedReps.forEach(([rep, data], idx) => {
            const attainment = (data.rev / (quota || 75000)) * 100;
            repRows.push([
                idx + 1,
                rep,
                "$" + Math.round(data.rev).toLocaleString("en-US"),
                data.deals,
                attainment.toFixed(1) + "%"
            ]);
        });

        if (repRows.length > 0) {
            generatedSheets.push({
                name: "Rep Performance Leaderboard",
                headers: repHeaders,
                rows: repRows
            });
        }
    }

    return generatedSheets;
};

/**
 * Validates and guarantees data completeness for generated Excel workbooks.
 */
const postProcessExcelWorkbook = (parsedResult, prompt, intentData) => {
    if (!parsedResult) parsedResult = { sheets: [] };
    if (!Array.isArray(parsedResult.sheets)) parsedResult.sheets = [];

    const rawTable = parseRawTableFromText(prompt);

    if (rawTable && rawTable.rows.length > 0) {
        // Find or create Master sheet
        let masterSheet = parsedResult.sheets.find(s => 
            s && s.name && /transaction|master|raw|data|orders/i.test(s.name)
        );

        if (!masterSheet) {
            masterSheet = parsedResult.sheets[0];
        }

        // If LLM returned fewer rows or dropped the raw data, restore the verbatim raw dataset
        if (!masterSheet || !masterSheet.rows || masterSheet.rows.length < rawTable.rows.length) {
            const masterName = (prompt.match(/Sheet\s*1\s*(?:named|called)?\s*['"]([^'"]+)['"]/i) || [])[1] 
                || (masterSheet && masterSheet.name) 
                || "Transaction Master";

            const restoredMaster = {
                name: masterName.substring(0, 31).replace(/[\[\]\?\*\/\\\:]/g, ''),
                headers: rawTable.headers,
                rows: rawTable.rows
            };

            if (masterSheet) {
                const idx = parsedResult.sheets.indexOf(masterSheet);
                parsedResult.sheets[idx] = restoredMaster;
            } else {
                parsedResult.sheets.unshift(restoredMaster);
            }
        }

        // Check for requested summaries
        const requestedSummaries = buildSummariesFromRawSalesTable(rawTable.headers, rawTable.rows, prompt);
        requestedSummaries.forEach(reqSheet => {
            const existingIdx = parsedResult.sheets.findIndex(s => 
                s && s.name && s.name.toLowerCase().trim() === reqSheet.name.toLowerCase().trim()
            );

            if (existingIdx !== -1) {
                // If existing sheet has 0 or 1 row or missing data, update with accurate aggregation
                if (!parsedResult.sheets[existingIdx].rows || parsedResult.sheets[existingIdx].rows.length < 2) {
                    parsedResult.sheets[existingIdx] = reqSheet;
                }
            } else {
                // If the user requested this sheet (or prompt mentions it) and LLM missed it, inject it
                const nameKeyword = reqSheet.name.split(' ')[0].toLowerCase();
                if (new RegExp(nameKeyword, 'i').test(prompt)) {
                    parsedResult.sheets.push(reqSheet);
                }
            }
        });

        // Filter out generic hallucinated SaaS sheets if user asked for specific transaction analysis
        const isTransactionTask = /transaction|order|rep|leaderboard|quota/i.test(prompt);
        if (isTransactionTask && parsedResult.sheets.length > 3) {
            parsedResult.sheets = parsedResult.sheets.filter(s => 
                !/arr\s*&|cac\s*&|department\s*expenses|quarterly\s*kpi/i.test(s.name)
            );
        }
    }

    // Ensure descriptive document title
    if (!parsedResult.title || /^(new document|document|report|untitled document)$/i.test(String(parsedResult.title).trim())) {
        parsedResult.title = intentData?.topic || "Enterprise Sales Transaction Data";
    }

    return parsedResult;
};

const generateContent = async (prompt, intentData, structureData, sourceContent = "", multimediaContext = []) => {
  // Excel generates all sheets in a single LLM call — parallel chunking breaks sheet aggregation.
  const isExcel = intentData?.output_format === 'excel' || intentData?.output_format === 'xlsx';
  // If structure is large, use parallel chunking for 3x speed (but NOT for Excel)
  if (!isExcel && structureData.sections && structureData.sections.length > 3) {
    return generateContentInParallel(prompt, intentData, structureData, sourceContent, multimediaContext);
  }

  const activeSystemPrompt = getSystemPrompt(intentData, sourceContent);

  // For Excel: provide explicit senior data analyst instruction with raw data preservation
  const extendedPrompt = isExcel
    ? `You are an elite Senior Data Analyst & Spreadsheet Architect. Generate a complete, production-grade Excel workbook satisfying all user instructions.\n\nUSER GOAL & RAW DATA:\n${prompt}\n\nTASK INTENT: ${JSON.stringify({ topic: intentData.topic, output_format: intentData.output_format })}\n\nSTRICT INSTRUCTIONS: If raw tabular data was provided, copy EVERY SINGLE ROW verbatim into the master sheet. Preserve all IDs, names, dates, values, prices, discounts, and margins. Implement all requested summary sheets and formulas.`
    : `Generate the content for the sections defined in the Structure below.\n\n        User Goal: ${prompt}\n        Intent: ${JSON.stringify(intentData)}\n        Structure: ${JSON.stringify(structureData)}`;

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
        const parsedResult = JSON.parse(aiService.repairJson(text));
        if (isExcel) {
            return postProcessExcelWorkbook(parsedResult, prompt, intentData);
        }
        return parsedResult;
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
    const prevSection = index > 0 ? sections[index * 3 - 1] : null;
    const nextSection = (index * 3 + 3) < sections.length ? sections[index * 3 + 3] : null;

    const chunkStructure = { 
        context_before: prevSection ? `Previous Slide Covered: "${prevSection.title}" - ${prevSection.objective}` : "This is the very beginning of the presentation.",
        sections_to_generate: chunk,
        context_after: nextSection ? `Next Slide Will Cover: "${nextSection.title}" - ${nextSection.objective}` : "This is the end of the presentation."
    };
    
    const activeSystemPrompt = getSystemPrompt(intentData, sourceContent);
    const noCoverRule = index > 0 ? "\n\nSTRICT NO-REPEATING-COVER RULE: This is Part " + (index + 1) + " (middle of presentation). DO NOT generate a TITLE_COVER, AGENDA, or COVER slide under any circumstances. You MUST generate ONLY content slides matching the layoutType assigned in 'sections_to_generate'." : "";
    const chunkSystemPrompt = `${activeSystemPrompt}${noCoverRule}\n\nSTRICT: Draft ONLY for the sections provided in the "sections_to_generate" array. You MUST return EXACTLY ${chunk.length} slide objects in the "slides" array. Do NOT skip, merge, or omit any section. Use "context_before" to build a smooth narrative transition into your first slide. Use "context_after" to set up a logical segue at the end of your last slide. Focus on depth and continuous pacing for Part ${index + 1}.`;
    try {
      let text = await aiService.generateWithFallback(`Goal: ${prompt}\nStructure: ${JSON.stringify(chunkStructure)}`, chunkSystemPrompt, [], multimediaContext);
      
      // Robust extraction for both objects {} and arrays []
      const match = text.match(/[\{\[][\s\S]*[\}\]]/);
      let parsed = match ? JSON.parse(match[0]) : { slides: [] };
      return parsed;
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

  // [FIX] Enforce strict sequential absolute slide numbering and prevent duplicated TITLE_COVER slides
  allSlides.forEach((slide, index) => {
    slide.slide_number = index + 1;
    // Slide 1 is the ONLY slide allowed to have TITLE_COVER layout
    if (index > 0 && slide.layoutType === 'TITLE_COVER') {
        slide.layoutType = 'BULLETS';
    }
  });

  const docTitle = results.find(r => r && r.title && typeof r.title === 'string' && r.title.trim())?.title || null;
  return { title: docTitle, slides: allSlides };
};

const regenerateSpecificSlides = async (failedFeedback, existingSlides, intentData, sourceContent = "") => {
  console.log(`[Agent 5] Selectively regenerating ${failedFeedback.length} flagged slides SEQUENTIALLY...`);
  const activeSystemPrompt = getSystemPrompt(intentData, sourceContent);
  
  // Clone the existing slides so we can update them progressively
  const newSlides = [...existingSlides];
  const newlyUsedAnalogies = [];

  for (const feedback of failedFeedback) {
    const originalIndex = newSlides.findIndex(s => s.slide_number === feedback.slide_number);
    if (originalIndex === -1) continue;
    
    const originalSlide = newSlides[originalIndex];
    const prevSection = originalIndex > 0 ? newSlides[originalIndex - 1] : null;
    const nextSection = (originalIndex + 1) < newSlides.length ? newSlides[originalIndex + 1] : null;

    const contextBefore = prevSection ? `Previous Slide Covered: "${prevSection.title}"` : "This is the very beginning of the presentation.";
    const contextAfter = nextSection ? `Next Slide Will Cover: "${nextSection.title}"` : "This is the end of the presentation.";

    const promptPayload = `
      You are regenerating Slide ${feedback.slide_number} because it failed the Educational Review.
      
      [CRITICAL FEEDBACK TO FIX]:
      ${feedback.issues.map(iss => `- ${iss}`).join("\n")}
      
      [ORIGINAL FAILED CONTENT]:
      ${JSON.stringify(originalSlide, null, 2)}
      
      [CONTEXT BOUNDARIES]:
      Context Before: ${contextBefore}
      Context After: ${contextAfter}
      
      Please rewrite this specific slide. Fix the issues mentioned in the feedback.
      Return ONLY a JSON object representing the fixed slide.
    `;

    const chunkSystemPrompt = `${activeSystemPrompt}\n\nSTRICT: You are selectively regenerating exactly ONE slide. Respond ONLY with the fixed JSON object representing the slide.`;

    try {
      const response = await aiService.generateWithFallback(promptPayload, chunkSystemPrompt, [], []);
      const match = response.match(/[\{\[][\s\S]*[\}\]]/);
      if (match) {
        const fixedSlide = JSON.parse(match[0]);
        fixedSlide.slide_number = feedback.slide_number;

        newSlides[originalIndex] = { 
            ...newSlides[originalIndex], 
            ...fixedSlide,
            layoutType: originalSlide.layoutType,
            title: originalSlide.title
        };
      }
    } catch (e) {
      console.warn(`[Agent 5] Failed to selectively regenerate slide ${feedback.slide_number}:`, e.message);
    }
  }

  return newSlides;
};

module.exports = { generateContent, generateContentInParallel, regenerateSpecificSlides };
