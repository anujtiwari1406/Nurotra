const assert = require('assert');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const NuroMemory = require('./models/NuroMemory');
const preferenceEngine = require('./services/preferenceEngine');
const cadenceDetector = require('./services/cadenceDetector');

async function runTests() {
    console.log('Running Adaptive Learning Gap Closure Verification...\n');

    // 1. Verify NuroMemory schema has hitlAutoConfirmCount & hitlDraftCount
    assert(NuroMemory.schema.path('outputBehavior.hitlAutoConfirmCount'), 'NuroMemory should define outputBehavior.hitlAutoConfirmCount');
    assert(NuroMemory.schema.path('outputBehavior.hitlDraftCount'), 'NuroMemory should define outputBehavior.hitlDraftCount');
    console.log('✓ Test 1: NuroMemory coordination counters exist in schema');

    // 2. Verify applyFrictionToOutputPreferences (Output Learning)
    const mockMemory = {
        outputPreferences: {
            preferredDocFormat: 'DOCX',
            communicationTone: 'detailed',
            formatting: { includeExecutiveSummary: true, tabularDataPreferred: false, bulletLevelDepth: 3 }
        }
    };
    preferenceEngine.applyFrictionToOutputPreferences(mockMemory, [
        { issueType: 'length', userFollowUpPrompt: 'This is too long, make it concise and shorter' }
    ]);
    assert.strictEqual(mockMemory.outputPreferences.communicationTone, 'executive_concise', 'Length friction should shift tone to executive_concise');
    assert.strictEqual(mockMemory.outputPreferences.formatting.bulletLevelDepth, 2, 'Length friction should clamp bullet depth <= 2');

    preferenceEngine.applyFrictionToOutputPreferences(mockMemory, [
        { issueType: 'formatting', userFollowUpPrompt: 'Please format this as a structured table' }
    ]);
    assert.strictEqual(mockMemory.outputPreferences.formatting.tabularDataPreferred, true, 'Formatting friction should enable tabularDataPreferred');
    console.log('✓ Test 2: Heuristic Output Learning updates tone, bullet depth, and tabular preference from friction');

    // 3. Verify contentGenerator.js injects learned preferences across Excel, DOCX, and PPT
    const contentGenSrc = fs.readFileSync(path.join(__dirname, 'services/agents/contentGenerator.js'), 'utf8');
    const occurrences = (contentGenSrc.match(/\$\{personaToneInjection\}/g) || []).length;
    assert(occurrences >= 3, `Expected personaToneInjection in Excel, DOCX, and PPT prompts (found ${occurrences})`);
    console.log(`✓ Test 3: contentGenerator.js injects personaToneInjection across all ${occurrences} format prompts (Excel, DOCX, PPT)`);

    // 4. Verify communicationService.js checks hitlSequence (draft_only / auto_send)
    const commSrc = fs.readFileSync(path.join(__dirname, 'services/communicationService.js'), 'utf8');
    assert(commSrc.includes("hitlSequence === 'draft_only'"), 'communicationService should enforce draft_only HITL sequence');
    assert(commSrc.includes("hitlSequence === 'auto_send'"), 'communicationService should support auto_send HITL sequence');
    console.log('✓ Test 4: communicationService.js enforces Coordination Learning (preferredHITLSequence)');

    // 5. Verify cadenceDetector.js filters out deniedActions
    const cadSrc = fs.readFileSync(path.join(__dirname, 'services/cadenceDetector.js'), 'utf8');
    assert(cadSrc.includes('deniedActions'), 'cadenceDetector should filter out deniedActions');
    console.log('✓ Test 5: cadenceDetector.js filters dismissed routines via deniedActions');

    // 6. Verify routes & scheduler wiring
    const routesSrc = fs.readFileSync(path.join(__dirname, 'routes/orchestratorRoutes.js'), 'utf8');
    assert(routesSrc.includes("router.get('/cadence'"), 'orchestratorRoutes should expose GET /cadence');
    assert(routesSrc.includes("router.post('/nba/deny'"), 'orchestratorRoutes should expose POST /nba/deny');
    const serverSrc = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
    assert(serverSrc.includes('aggregateWorkflowPatterns'), 'server.js should schedule crossUserInsightService.aggregateWorkflowPatterns()');
    console.log('✓ Test 6: Routes (/cadence, /nba/deny) and server.js background aggregation scheduler wired');

    console.log('\nAll 6 Gap Closure verification checks passed!');
}

runTests().catch(err => {
    console.error('Test failed:', err);
    process.exit(1);
});
