const mongoose = require("mongoose");

const WaitlistSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    authType: { type: String, enum: ["manual", "google"], default: "manual" },
    role: { type: String, enum: ["user", "influencer", "brand", "admin"], default: "user" },
    status: { type: String, enum: ["pending", "invited"], default: "pending" },
    createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model("Waitlist", WaitlistSchema);
