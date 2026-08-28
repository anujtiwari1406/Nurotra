require('dotenv').config();
const mongoose = require('mongoose');

mongoose.connect(process.env.MONGO_URI).then(async () => {
    try {
        const User = require('./models/User');
        const user = await User.findOne({ email: 'ashishsingh@galgotiasuniversity.edu.in' }).lean();
        
        if (!user) {
            console.log("User not found!");
            process.exit(0);
        }
        
        console.log("User found:");
        console.log("ID:", user._id);
        console.log("Tokens exist?", !!user.googleTokens);
        console.log("Is active flag?", user.isActive !== undefined ? user.isActive : 'Not defined in schema');
        
        process.exit(0);
    } catch (e) {
        console.error(e);
        process.exit(1);
    }
});
