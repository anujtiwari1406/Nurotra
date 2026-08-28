require('dotenv').config();
const OpenAI = require("openai");

async function testAll() {
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    
    // Simulate cases where userName is known or unknown
    const testCases = [
        { name: "Anuj Tiwari", type: "generateDraft (communicationController)" },
        { name: null, type: "generateDraft (communicationController) [NO NAME]" },
        { name: "Anuj Tiwari", type: "executeBulkSend (communicationService)" },
        { name: null, type: "executeBulkSend (communicationService) [NO NAME]" }
    ];

    for (const test of testCases) {
        let prompt = "";
        
        if (test.type.includes("generateDraft")) {
            const signOffRule = (test.name)
                ? `\n5. End the reply with the user's name: ${test.name}`
                : `\n5. Do not include any placeholders like [Your Name]. If you do not know the user's name, simply sign off with a generic closing like "Best regards," and nothing else.`;
            
            prompt = `You are a professional assistant for an academic/professor. 
Write a draft reply to the following email.
CRITICAL RULES:
1. Guess the relationship (Junior/Student, Peer/Colleague, Senior/VIP) based on the sender's name, email domain, and email content.
2. Adapt the tone accordingly.
3. Draft a complete, professional reply.
4. Output ONLY the reply text, no quotes or explanations.${signOffRule}

Email Details:
From: Test User <test@example.com>
Subject: Need meeting
Content: Let's meet tomorrow.`;

        } else if (test.type.includes("executeBulkSend")) {
            const signOffRule = (test.name)
                ? ` Ensure the email is signed off with the user's name: ${test.name}`
                : ` Do not include any placeholders like [Your Name]. If you do not know the user's name, simply sign off with a generic closing like "Best regards,".`;
            
            prompt = `Personalize this message for john@example.com. Keep it professional but add a personal touch. Original: "Hi, let's connect.". Context: Follow up. Return ONLY the personalized message text.${signOffRule}`;
        }

        console.log(`\n\n=== Testing: ${test.type} ===`);
        console.log(`--- PROMPT ---`);
        console.log(prompt);
        console.log(`--------------`);
        
        try {
            const response = await openai.chat.completions.create({
                model: "gpt-4o-mini",
                messages: [{ role: "user", content: prompt }],
                temperature: 0.3
            });
            console.log("--- OUTPUT ---");
            console.log(response.choices[0].message.content.trim());
        } catch (e) {
            console.log("Error:", e.message);
        }
    }
}

testAll();
