const axios = require('axios');

async function extractTextFromImages(multimediaContext, userPrompt = "") {
    if (!multimediaContext || multimediaContext.length === 0) {
        return "";
    }

    const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
    if (!OPENAI_API_KEY) {
        console.warn('OPENAI_API_KEY missing, skipping vision parsing.');
        return "";
    }

    try {
        const messages = [
            {
                role: "user",
                content: [
                    { type: "text", text: `Please carefully analyze these images and extract all relevant information, readable text, structured data, and context to answer this user prompt: "${userPrompt}". 
CRITICAL RULES FOR EXTRACTION:
1. STRICT ACCURACY: Do not invent, estimate, or round numbers. If a chart has bars between gridlines, state the exact visually estimated number (e.g., "approx 95") but DO NOT round it to a clean 100 unless it explicitly aligns with 100.
2. AMBIGUITY & MISSING LABELS: If a chart lacks a title, axis labels, or units, YOU MUST EXPLICITLY STATE THIS. Do not invent a unit like "millions of dollars" or a title. Report exactly what is visible (e.g., "Bar Alpha=72 (unitless, no y-axis label)").
3. DEGRADED/BLURRY IMAGES: If the image quality is low, blurry, or degraded, you MUST explicitly note that the image quality limits precision, and hedge your extracted numbers accordingly. Do not output high-confidence numbers if you cannot read them clearly.` }
                ]
            }
        ];

        for (const media of multimediaContext) {
            // Assuming media contains a base64 string or url
            if (media.url) {
                messages[0].content.push({
                    type: "image_url",
                    image_url: { url: media.url }
                });
            } else if (media.data) {
                // If base64
                const mimeType = media.mimeType || "image/jpeg";
                messages[0].content.push({
                    type: "image_url",
                    image_url: { url: `data:${mimeType};base64,${media.data}` }
                });
            }
        }

        const res = await axios.post("https://api.openai.com/v1/chat/completions", {
            model: "gpt-4o",
            messages: messages,
            max_tokens: 1500
        }, {
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${OPENAI_API_KEY}`
            }
        });

        const data = res.data;
        
        if (data.choices && data.choices.length > 0) {
            return `\n[IMAGE EXTRACTION CONTEXT]:\n${data.choices[0].message.content}\n`;
        }
        return "";

    } catch (error) {
        console.error("Vision API parsing failed:", error);
        return ""; // Fail gracefully
    }
}

module.exports = { extractTextFromImages };
