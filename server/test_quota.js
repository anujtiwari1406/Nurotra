require('dotenv').config();
const OpenAI = require('openai');

async function testQuota() {
    const apiKey = process.env.OPENAI_API_KEY;
    console.log(`Testing API Key: ${apiKey ? (apiKey.substring(0, 10) + '...') : 'MISSING'}`);
    
    if (!apiKey) {
        console.error('Error: OPENAI_API_KEY is missing in .env');
        process.exit(1);
    }

    const openai = new OpenAI({ apiKey });

    try {
        console.log('Sending test request to GPT-4o-mini...');
        const response = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: [{ role: "user", content: "Say 'API is active'" }],
            max_tokens: 5
        });
        console.log('SUCCESS: ', response.choices[0].message.content);
    } catch (err) {
        console.error('API TEST FAILED!');
        console.error('Error Type:', err.constructor.name);
        console.error('Error Message:', err.message);
        if (err.status) console.error('Status Code:', err.status);
    }
}

testQuota();
