const mongoose = require('mongoose');
const assert = require('assert');
const au = require('../utils/analyticsUtils');
const SystemExecutionLog = require('../models/SystemExecutionLog');
const ActivityLog = require('../models/ActivityLog');
const User = require('../models/User');

async function runTests() {
    console.log(`Starting Analytics Phase 3 Tests...`);
    
    // Connect to DB directly
    require('dotenv').config({ path: '../.env' });
    await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/nurotra');
    
    try {
        const testUserId = new mongoose.Types.ObjectId();
        
        // --- 1. MultiAgentCombinations & Sequences ---
        console.log(`\n--- 1. Testing Agent Combinations and Sequences ---`);
        
        // Insert dummy execution logs
        await SystemExecutionLog.insertMany([
            { userId: testUserId, agentType: "Orchestrator", isMultiAgent: true, agentsInvolved: ["ActionAgent", "DocsAgent"], timestamp: new Date() },
            { userId: testUserId, agentType: "Orchestrator", isMultiAgent: true, agentsInvolved: ["DocsAgent", "ActionAgent"], timestamp: new Date() },
            { userId: testUserId, agentType: "Orchestrator", isMultiAgent: true, agentsInvolved: ["ActionAgent", "CommAgent", "DocsAgent"], timestamp: new Date() }
        ]);

        const combinations = await au.getMultiAgentCombinations({ from: new Date(Date.now() - 100000), to: new Date(Date.now() + 100000) });
        const sequences = await au.getAgentSequences({ from: new Date(Date.now() - 100000), to: new Date(Date.now() + 100000) });
        
        // Validate combinations (order independent)
        const pairCombination = combinations.find(c => c.agents.includes("ActionAgent") && c.agents.includes("DocsAgent") && c.agents.length === 2);
        assert.strictEqual(pairCombination.count, 2, "Combinations should be order-independent");

        // Validate sequences (order dependent)
        const seq1 = sequences.find(s => s.sequence.join(',') === "ActionAgent,DocsAgent");
        const seq2 = sequences.find(s => s.sequence.join(',') === "DocsAgent,ActionAgent");
        assert.strictEqual(seq1.count, 1, "Sequences should be order-dependent");
        assert.strictEqual(seq2.count, 1, "Sequences should be order-dependent");

        console.log("Combinations & Sequences logic passed.");

        // --- 2. Feature Funnel ---
        console.log(`\n--- 2. Testing Feature Funnel ---`);
        await ActivityLog.insertMany([
            { userId: testUserId, eventType: "action_submitted", timestamp: new Date() },
            { userId: testUserId, eventType: "output_viewed", timestamp: new Date() }
        ]);
        
        const funnel = await au.getFeatureFunnel({ from: new Date(Date.now() - 100000), to: new Date(Date.now() + 100000) });
        
        const submittedStep = funnel.find(f => f.step === "action_submitted");
        assert.ok(submittedStep.count >= 1, "Action submitted count should be at least 1");
        
        const viewedStep = funnel.find(f => f.step === "feature_viewed");
        assert.strictEqual(viewedStep.count, 0, "Feature viewed should be 0 (Pending Instrumentation)");
        assert.strictEqual(viewedStep.pending, true, "Feature viewed should be marked pending");

        console.log("Feature Funnel logic passed.");

        console.log(`\n✅ ALL TESTS PASSED!`);

        // Clean up
        await SystemExecutionLog.deleteMany({ userId: testUserId });
        await ActivityLog.deleteMany({ userId: testUserId });

    } catch (error) {
        console.error(`\n❌ TEST FAILED!`);
        console.error(error);
    } finally {
        await mongoose.disconnect();
    }
}

runTests();
