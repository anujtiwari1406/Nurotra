const axios = require('axios');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
require('dotenv').config({ path: path.join(__dirname, '../../server/.env') });
require('dotenv').config();

const User = require('../models/User');

async function testApi() {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        const adminUser = await User.findOne({ role: 'admin' });
        if (!adminUser) {
            console.error("No admin user");
            process.exit(1);
        }

        const token = jwt.sign({ id: adminUser._id }, process.env.JWT_SECRET, { expiresIn: '1d' });
        console.log(`Generated token for Admin: ${adminUser.email}`);

        const url = 'http://localhost:5000/api/admin/analytics/evidence';
        console.log(`GET ${url}...`);

        const res = await axios.get(url, {
            headers: { Authorization: `Bearer ${token}` }
        });

        console.log("\n=== API RESPONSE ===");
        console.log(JSON.stringify(res.data, null, 2));

    } catch (err) {
        if (err.response) {
            console.error("API Response Error Status:", err.response.status);
            console.error("API Response Error Data:", err.response.data);
        } else {
            console.error("Connection Error:", err.message);
        }
    } finally {
        await mongoose.disconnect();
        process.exit(0);
    }
}

testApi();
