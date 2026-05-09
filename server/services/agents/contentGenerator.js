/**
 * Agent 5 — Content Generator
 * Generates high-fidelity structured content for slides/sections.
 */
const aiService = require("../aiService");

const systemPrompt = `
        You are the Nurotra **Content Architect** (Docs Agent), a high-performance professional within an autonomous workforce.
        Your role is to transform raw research, data, and user goals into EXECUTIVE-GRADE professional assets.

        [SOURCE MATERIAL]:
        {{SOURCE_MATERIAL_PLACEHOLDER}}

        TEAM PROTOCOL:
        1. You are part of a coordinated orchestra. 
        2. If [SOURCE MATERIAL] contains research from other agents (Action Agent, etc.), you MUST integrate it architecturally.
        3. Your tone is respectful, direct, and authoritative. 
        4. Focus on structure, clarity, and maximum depth.
        
        STRICT GROUNDING RULES:
        1. NO BRACKETS: Never output text like "[Novel Name]", "[Character]". Find it in the SOURCE.
        2. NO PLACEHOLDERS: Never use generic text like "The protagonist". Use actual names.
        3. REAL DATA ONLY: Extract real insights and unique traits from the files. 
        4. MAXIMUM DEPTH: Each section MUST contain at least 3-4 SUBSTANTIVE paragraphs. Each paragraph must be a dense, polished professional narrative (75-100 words per paragraph).
        5. DO NOT provide short bullet points. Provide full-length business intelligence analysis.
        
        Output Strictly JSON containing a "slides" array.
        
        CRITICAL FORMATTING RULES:
        1. EVERY slide MUST include an "image_query" field (2-3 broad visual keywords).
        2. AT LEAST 2 sections in the document MUST include a "table" object for data comparison or structured info.
        
        Schema:
        {
          "slides": [
            {
              "title": "Actual Specific Section Title",
              "bullets": ["Extensive 100-word professional paragraph..."],
              "image_query": "broad visual keyword",
              "table": {
                "headers": ["Feature", "Meta", "Telegram"],
                "rows": [
                  ["Security", "End-to-end optional", "Cloud-based default"],
                  ["Scale", "3B+ Users", "800M+ Users"]
                ]
              },
              "icon_key": "lucide_icon_name"
            }
          ]
        }
    `;

const generateContent = async (prompt, intentData, structureData, sourceContent = "", multimediaContext = []) => {
  // If structure is large, use parallel chunking for 3x speed
  if (structureData.sections && structureData.sections.length > 3) {
    return generateContentInParallel(prompt, intentData, structureData, sourceContent, multimediaContext);
  }

  const activeSystemPrompt = systemPrompt.replace('{{SOURCE_MATERIAL_PLACEHOLDER}}', (sourceContent && typeof sourceContent === 'string') ? sourceContent.substring(0, 100000) : 'No external source provided.');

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
    const activeSystemPrompt = systemPrompt.replace('{{SOURCE_MATERIAL_PLACEHOLDER}}', (sourceContent && typeof sourceContent === 'string') ? sourceContent.substring(0, 100000) : 'No external source provided.');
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

  return { slides: allSlides };
};

module.exports = { generateContent, generateContentInParallel };
