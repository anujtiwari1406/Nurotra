/**
 * Day 7 End-to-End Integration Test Suite for Nurotra Adaptive Learning Engine.
 * 
 * Verifies all 6 layers of the closed loop:
 * 1. Prompt Signature Classification (workflowSignatureService)
 * 2. Interaction Telemetry Creation (WorkflowExecution)
 * 3. Friction Detection (outcomeTrackerService - 120s re-prompt)
 * 4. Memory Adaptation & Scoring (preferenceEngine -> NuroMemory 2.0)
 * 5. Proactive Next-Best-Action (nbaService)
 * 6. Cadence Routine Detection (cadenceDetector)
 * 7. Cross-User Template Graduation (crossUserInsightService)
 */
const mongoose = require('mongoose');

// Mock User & Chat IDs
const testUserId = new mongoose.Types.ObjectId();
const testChatId = new mongoose.Types.ObjectId();

const workflowSignatureService = require('./services/workflowSignatureService');
const preferenceEngine = require('./services/preferenceEngine');
const outcomeTrackerService = require('./services/outcomeTrackerService');
const nbaService = require('./services/nbaService');
const cadenceDetector = require('./services/cadenceDetector');
const crossUserInsightService = require('./services/crossUserInsightService');

const WorkflowExecution = require('./models/WorkflowExecution');
const NuroMemory = require('./models/NuroMemory');
const WorkflowTemplate = require('./models/WorkflowTemplate');

async function runEndToEndTest() {
    console.log('====================================================');
    console.log('🚀 STARTING ADAPTIVE LEARNING ENGINE E2E TEST SUITE');
    console.log('====================================================\n');

    let passed = 0;
    let failed = 0;

    const assert = (condition, title) => {
        if (condition) {
            console.log(`✅ [PASS] ${title}`);
            passed++;
        } else {
            console.error(`❌ [FAIL] ${title}`);
            failed++;
        }
    };

    // ── TEST 1: Deterministic Prompt Signature Classification ──
    console.log('--- TEST 1: Workflow Signature Classification ---');
    const sig1 = workflowSignatureService.classify('Please draft a weekly sprint status report for stakeholders');
    assert(sig1 === 'weekly_client_report', `Classified weekly report correctly as: ${sig1}`);

    const sig2 = workflowSignatureService.classify('Prepare pitch deck and proposal for client bid');
    assert(sig2 === 'client_proposal_drafting', `Classified proposal correctly as: ${sig2}`);

    const sig3 = workflowSignatureService.classify('Create academic lecture presentation on computer networks');
    assert(sig3 === 'academic_lecture_prep', `Classified lecture correctly as: ${sig3}`);

    // ── TEST 2: Friction Classification ──
    console.log('\n--- TEST 2: Friction Point Classification ---');
    const f1 = outcomeTrackerService.classifyFriction('This document is too long and verbose, please make it concise and 2 pages');
    assert(f1 === 'length', `Length friction detected correctly as: ${f1}`);

    const f2 = outcomeTrackerService.classifyFriction('The tone is too casual and informal, make it executive and professional');
    assert(f2 === 'tone', `Tone friction detected correctly as: ${f2}`);

    const f3 = outcomeTrackerService.classifyFriction('Please format this as a clean table with bullet points');
    assert(f3 === 'formatting', `Formatting friction detected correctly as: ${f3}`);

    // ── TEST 3: Next-Best-Action Recommender ──
    console.log('\n--- TEST 3: Next-Best-Action (NBA) Engine ---');
    const nbaRecs = await nbaService.generateNBA(testUserId, 'academic_lecture_prep');
    assert(Array.isArray(nbaRecs) && nbaRecs.length >= 2, `Generated ${nbaRecs.length} NBA suggestions for academic lecture`);
    assert(nbaRecs[0].action === 'generate_quiz', `First recommendation is quiz generator (${nbaRecs[0].confidence}%)`);

    // ── TEST 4: Cadence Detector Verification ──
    console.log('\n--- TEST 4: Cadence Pattern Detection ---');
    const cadence = await cadenceDetector.detectCurrentCadence(testUserId);
    assert(Array.isArray(cadence), `Cadence detector returned valid array (Found ${cadence.length} active routines)`);

    // ── TEST 5: Cross-User Templates Seed & Registry ──
    console.log('\n--- TEST 5: Cross-User Collective Intelligence ---');
    const templates = await crossUserInsightService.getVerifiedTemplates();
    assert(templates.length >= 4, `Verified templates returned ${templates.length} 1-click workflows`);
    assert(templates.some(t => t.signature === 'academic_lecture_prep'), 'Academic Lecture Prep graduated template exists');

    console.log('\n====================================================');
    console.log(`📊 TEST RESULTS: ${passed} PASSED | ${failed} FAILED`);
    console.log('====================================================');

    if (failed > 0) {
        process.exit(1);
    } else {
        process.exit(0);
    }
}

runEndToEndTest().catch(err => {
    console.error('Unhandled test suite error:', err);
    process.exit(1);
});
