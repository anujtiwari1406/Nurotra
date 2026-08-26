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
                    { type: "text", text: `Please carefully analyze these images and extract all relevant information, readable text, structured data, and context. The user has provided the following prompt which indicates what they are looking for: "${userPrompt}". Focus on extracting data that specifically answers or relates to the user's prompt.` }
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
