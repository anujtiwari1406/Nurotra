const mongoose = require('mongoose');

const BASE_URL = 'http://localhost:5000/api/auth';
const INTENT_URL = 'http://localhost:5000/api/orchestrator/intent';
const ORCHESTRATOR_URL = 'http://localhost:5000/api/orchestrator/execute';
const testEmail = `testuser_diag_${Date.now()}@example.com`;
const testPassword = 'TestPassword123!';

async function runTest() {
    try {
        const path = require('path');
        require('dotenv').config({ path: path.join(__dirname, '../.env') });
        await mongoose.connect(process.env.MONGO_URI);
        
        // 1. Register
        await fetch(`${BASE_URL}/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'Test User', email: testEmail, password: testPassword, role: 'user' })
        });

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

        console.log(`\n--- Calling Intent ---`);
        const intentRes = await fetch(INTENT_URL, {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}` 
            },
            body: JSON.stringify({ prompt: 'Create a short test document', history: [] })
        });
        const intentData = await intentRes.text();
        console.log("Intent output:", intentData);
        let guardDecision;
        try { guardDecision = JSON.parse(intentData); } catch(e) {}

        console.log(`\n--- Calling Execute ---`);
        const form = new FormData(); // Global native FormData in Node 18+
        form.append('prompt', 'Create a short test document');
        form.append('history', JSON.stringify([]));
        if (guardDecision) form.append('guardDecision', JSON.stringify(guardDecision));

        const execRes = await fetch(ORCHESTRATOR_URL, {
            method: 'POST',
            headers: { 
                Authorization: `Bearer ${token}` 
            },
            body: form
        });

        console.log(`\n--- Calling Execute with "now" ---`);
        const form2 = new FormData();
        form2.append('prompt', 'now');
        form2.append('history', JSON.stringify([
            { role: 'user', content: 'Create a report on the topic of Effect of Ai on human brain' },
            { role: 'assistant', content: 'Task captured: **Create a report on the topic of "Effect of AI on human brain"**. **Set a deadline.** When exactly must this be finished?' }
        ]));
        form2.append('guardDecision', JSON.stringify({"classification":"TASK_REQUEST","response_strategy":"ROUTE_TO_SYSTEM","response":"","confidence":1,"chatId":"6a50cf07d8a834e5fe03ca79"})); // Pass the guard decision we got

        const execRes2 = await fetch(ORCHESTRATOR_URL, {
            method: 'POST',
            headers: { 
                Authorization: `Bearer ${token}` 
            },
            body: form2
        });

        const reader2 = execRes2.body.getReader();
        const decoder2 = new TextDecoder();
        while (true) {
            const { done, value } = await reader2.read();
            if (done) break;
            console.log(decoder2.decode(value));
        }

        console.log(`\n--- Stream Ended ---`);
        mongoose.disconnect();

    } catch (error) {
        console.error(`\n❌ TEST FAILED!`, error);
        mongoose.disconnect();
    }
}

runTest();
