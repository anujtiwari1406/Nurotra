const axios = require('axios');
const mongoose = require('mongoose');

const BASE_URL = 'http://localhost:5000/api/auth';
const testEmail = `testuser_${Date.now()}@example.com`;
const testPassword = 'TestPassword123!';

async function runTests() {
    console.log(`Starting Auth Flow Tests...`);
    console.log(`Test Email: ${testEmail}`);
    
    try {
        // 1. Register
        console.log(`\n--- 1. Register User ---`);
        const regRes = await axios.post(`${BASE_URL}/register`, {
            name: 'Test User',
            email: testEmail,
            password: testPassword,
            role: 'user'
        });
        console.log(`Register response:`, regRes.data);

        // Connect to DB directly to fetch the OTP (since we can't easily mock the email send in an end-to-end test without a test env var)
        console.log(`\n--- Fetching OTP from DB ---`);
        require('dotenv').config({ path: '../.env' });
        await mongoose.connect(process.env.MONGO_URI);
        const PendingUser = require('../models/PendingUser');
        const pendingUser = await PendingUser.findOne({ email: testEmail });
        
        if (!pendingUser) {
            throw new Error("Pending user not found in DB!");
        }
        console.log(`Found OTP: ${pendingUser.otp}`);
        
        // 2. Verify OTP
        console.log(`\n--- 2. Verify OTP ---`);
        const verifyRes = await axios.post(`${BASE_URL}/verify-otp`, {
            email: testEmail,
            otp: pendingUser.otp
        });
        console.log(`Verify response:`, verifyRes.data);
        const token = verifyRes.data.token;
        
        // 3. Login
        console.log(`\n--- 3. Login User ---`);
        const loginRes = await axios.post(`${BASE_URL}/login`, {
            email: testEmail,
            password: testPassword
        });
        console.log(`Login response:`, loginRes.data);
        
        // 4. Get Me
        console.log(`\n--- 4. Get Me (using token) ---`);
        const meRes = await axios.get(`${BASE_URL}/me`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        console.log(`Me response:`, meRes.data);
        
        console.log(`\n✅ ALL TESTS PASSED!`);

        // Clean up
        const User = require('../models/User');
        await User.deleteOne({ email: testEmail });
        console.log(`Cleaned up test user.`);

    } catch (error) {
        console.error(`\n❌ TEST FAILED!`);
        if (error.response) {
            console.error(`Response Error:`, error.response.status, error.response.data);
        } else {
            console.error(error.message);
        }
    } finally {
        await mongoose.disconnect();
    }
}

runTests();
