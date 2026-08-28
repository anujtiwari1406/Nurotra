require('dotenv').config();
const mongoose = require('mongoose');

mongoose.connect(process.env.MONGO_URI).then(async () => {
    const MissionExecution = require('./models/MissionExecution');
    
    console.log("Total MissionExecutions:", await MissionExecution.countDocuments());
    
    const stats = await MissionExecution.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]);
    console.log('Mission states:', stats);
    
    process.exit(0);
});
