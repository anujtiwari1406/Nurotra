const fetch = require('node-fetch'); // Ensure node-fetch is available

async function extractTextFromImages(multimediaContext) {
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
                    { type: "text", text: "Please extract all readable text, structured data, course codes, instructor names, and context from these images. If it is a lecture plan, syllabus, or QR code, be thorough." }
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

        const res = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${OPENAI_API_KEY}`
            },
            body: JSON.stringify({
                model: "gpt-4o",
                messages: messages,
                max_tokens: 500
            })
        });

        const data = await res.json();
        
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
