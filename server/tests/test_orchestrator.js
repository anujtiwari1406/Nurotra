const mongoose = require('mongoose');

const BASE_URL = 'http://localhost:5000/api/auth';
const INTENT_URL = 'http://localhost:5000/api/orchestrator/intent';
const ORCHESTRATOR_URL = 'http://localhost:5000/api/orchestrator/execute';
const testEmail = `testuser_diag_${Date.now()}@example.com`;
const testPassword = 'TestPassword123!';

async function runTest() {
    try {
        console.log(`Starting test...`);
        require('dotenv').config({ path: '../.env' });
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

        const reader = execRes.body.getReader();
        const decoder = new TextDecoder();
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            console.log(decoder.decode(value));
        }

        console.log(`\n--- Stream Ended ---`);
        mongoose.disconnect();

    } catch (error) {
        console.error(`\n❌ TEST FAILED!`, error);
        mongoose.disconnect();
    }
}

runTest();
