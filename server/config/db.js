const mongoose = require("mongoose");

const connectDB = async () => {
    const maskedUri = process.env.MONGO_URI ? process.env.MONGO_URI.replace(/:([^@]+)@/, ':****@') : 'UNDEFINED';
    console.log(`[DB Debug] Connecting to: ${maskedUri}`);
    
    // Enable buffering so small reconnects don't crash queries
    mongoose.set('bufferCommands', true);
    
    try {
        await mongoose.connect(process.env.MONGO_URI, {
            serverSelectionTimeoutMS: 30000,
            connectTimeoutMS: 30000,
            socketTimeoutMS: 45000,
            family: 4,
            tls: true,
            directConnection: false
        });
        console.log("✅ MongoDB Connected...");
    } catch (err) {
        console.error("❌ MongoDB Connection Error:", err.message);
        // Do not throw here so server can potentially restart or handle it, 
        // but it's better to let Mongoose try to reconnect.
    }
};

module.exports = connectDB;
