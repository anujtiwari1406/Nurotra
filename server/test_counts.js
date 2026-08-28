require('dotenv').config();
const mongoose = require('mongoose');

mongoose.connect(process.env.MONGO_URI).then(async () => {
    const SystemExecutionLog = require('./models/SystemExecutionLog');
    
    console.log("Total logs:", await SystemExecutionLog.countDocuments());
    
    const stats = await SystemExecutionLog.aggregate([{ $group: { _id: '$state', count: { $sum: 1 } } }]);
    console.log('Log states:', stats);
    
    const agentTypes = await SystemExecutionLog.aggregate([{ $group: { _id: '$agentType', count: { $sum: 1 } } }]);
    console.log('Agent types:', agentTypes);
    
    const Command = require('./models/Command');
    console.log("Total Commands:", await Command.countDocuments());
    
    process.exit(0);
});
