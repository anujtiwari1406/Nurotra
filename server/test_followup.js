require('dotenv').config();
const mongoose = require('mongoose');
const { getOpenAI } = require('./services/followUpWorkerService'); // Wait, getOpenAI is not exported
const OpenAI = require("openai");

async function runTest() {
    console.log("Testing Follow Up Prompt Generation...");
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    
    // Simulate user with NO name
    let userName = null;
    
    const signOffRule = (userName && userName.trim() !== "" && userName.toLowerCase() !== "user" && userName.toLowerCase() !== "the user")
        ? `End the email with the user's name: ${userName}`
        : `Do not include any placeholders like [Your Name]. If you do not know the user's name, simply sign off with a generic closing like "Best regards," and nothing else.`;
    
    const prompt = `You are a professional assistant. The user sent an email 24 hours ago and hasn't received a reply. 
Draft a polite, short 1-2 sentence follow-up email.
Original subject: Project Docs Agent v1.0
Original message: I hope this message finds you well. Attached are the docs.
Recipient: Avant

CRITICAL RULES:
- Return ONLY the body of the follow-up email, no quotes or intro.
- ${signOffRule}`;

    console.log("--- PROMPT ---");
    console.log(prompt);
    console.log("--------------");

    try {
        const response = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: [{ role: "user", content: prompt }],
            temperature: 0.3
        });
        
        console.log("--- GENERATED DRAFT ---");
        console.log(response.choices[0].message.content.trim());
        console.log("-----------------------");
        process.exit(0);
    } catch (e) {
        console.error("Error calling OpenAI:", e.message);
        process.exit(1);
    }
}

runTest();
