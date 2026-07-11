const mongoose = require('mongoose');

const BASE_URL = 'http://localhost:5000/api/auth';
const INTENT_URL = 'http://localhost:5000/api/orchestrator/intent';
const ORCHESTRATOR_URL = 'http://localhost:5000/api/orchestrator/execute';
const testEmail = `testuser_comm_${Date.now()}@example.com`;
const testPassword = 'TestPassword123!';

async function runTest() {
    try {
        const path = require('path');
        require('dotenv').config({ path: path.join(__dirname, '../.env') });
        await mongoose.connect(process.env.MONGO_URI);
        
        // 1. Register
        const regRes = await fetch(`${BASE_URL}/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'Test Comm User', email: testEmail, password: testPassword, role: 'user' })
        });
        const regData = await regRes.text();
        console.log(`Register status: ${regRes.status}, Body: ${regData}`);

        // 2. Fetch OTP
        const PendingUser = require('../models/PendingUser');
        const pendingUser = await PendingUser.findOne({ email: testEmail });
        
        // 3. Verify OTP
        const verifyRes = await fetch(`${BASE_URL}/verify-otp`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: testEmail, otp: pendingUser.otp })
        });
        const verifyData = await verifyRes.json();
        const token = verifyData.token;

        let activeChatId = null;
        const history = [];

        // helper function to simulate chatting
        async function sendTurn(prompt) {
            console.log(`\n\n=== SENDING TURN: "${prompt}" ===`);
            
            // 1. Call Intent
            const intentRes = await fetch(INTENT_URL, {
                method: 'POST',
                headers: { 
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}` 
                },
                body: JSON.stringify({ prompt, history, chatId: activeChatId })
            });
            const intentData = await intentRes.text();
            let guardDecision;
            try { guardDecision = JSON.parse(intentData); } catch(e) {}
            
            if (guardDecision?.chatId) {
                activeChatId = guardDecision.chatId;
            }

            // 2. Call Execute
            const form = new FormData();
            form.append('prompt', prompt);
            form.append('history', JSON.stringify(history));
            if (activeChatId) form.append('chatId', activeChatId);
            if (guardDecision) form.append('guardDecision', JSON.stringify(guardDecision));

            const execRes = await fetch(ORCHESTRATOR_URL, {
                method: 'POST',
                headers: { 
                    Authorization: `Bearer ${token}` 
                },
                body: form
            });

            const reader = execRes.body.getReader();
            const decoder = new TextDecoder();
            let timeAgentResponse = "";
            let commDraft = "";

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                const chunk = decoder.decode(value);
                const events = chunk.split('\n\n').filter(Boolean);
                for (const ev of events) {
                    if (ev.startsWith('data: ')) {
                        const dataStr = ev.substring(6);
                        try {
                            const dataObj = JSON.parse(dataStr);
                            console.log(`[${dataObj.phase.toUpperCase()}] ${dataObj.content}`);
                            
                            if (dataObj.phase === 'chatter' && dataObj.data?.agent === 'time_agent') {
                                timeAgentResponse = dataObj.content;
                            }
                            if (dataObj.phase === 'narrative' && dataObj.content.includes("Here's your draft")) {
                                commDraft = dataObj.content;
                            }
                            if (dataObj.phase === 'comm_result') {
                                console.log(`>>> COMM RESULT: ${JSON.stringify(dataObj.data)}`);
                            }
                        } catch (e) {
                            console.log(`[RAW CHUNK]`, chunk);
                        }
                    }
                }
            }

            // Update history for next turn
            history.push({ role: 'user', content: prompt });
            if (timeAgentResponse) {
                history.push({ role: 'assistant', content: timeAgentResponse });
            } else if (commDraft) {
                history.push({ role: 'assistant', content: commDraft });
            }
        }

        // TURN 1: Initial Request
        await sendTurn("send an email to 'tanuj1284@gmail.com'. draft the subject and body on ur own");

        // TURN 2: Confirm the draft directly
        await sendTurn("yes");

        // TURN 3: If it drafted, confirm the draft
        if (history.length > 0 && history[history.length - 1].content.includes("Here's your draft")) {
            await sendTurn("yes");
        }

        console.log(`\n=== TEST FINISHED ===`);
        mongoose.disconnect();

    } catch (error) {
        console.error(`\n❌ TEST FAILED!`, error);
        mongoose.disconnect();
    }
}

runTest();
