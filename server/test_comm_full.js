require('dotenv').config();
const mongoose = require('mongoose');

const RESULTS = [];
const log = (test, status, detail) => {
    const icon = status === 'PASS' ? '✅' : status === 'FAIL' ? '❌' : '⚠️';
    const line = `${icon} [${test}] ${status}: ${detail}`;
    RESULTS.push(line);
    console.log(line);
};

mongoose.connect(process.env.MONGO_URI).then(async () => {
    const communicationService = require('./services/communicationService');
    const User = require('./models/User');

    // Use the Gmail-connected user
    const user = await User.findById('69452fbd39afdc269c7ceb5f').lean();
    if (!user) { console.error('Test user not found'); process.exit(1); }
    console.log(`\nTesting as: ${user.email} (Gmail: ${!!user.gmailRefreshToken})\n`);
    const userId = user._id.toString();

    // ── TEST 1: Draft Message ─────────────────────────────────────────────
    console.log('\n── BATCH 1: DRAFT & SEND ──\n');
    try {
        const r = await communicationService.processMessage(
            userId,
            'Draft a professional email to navk59322@gmail.com telling them that the quarterly report is ready and will be shared soon',
            []
        );
        if (r.message && r.message.length > 20) {
            log('T1 draft_message', 'PASS', `Intent: ${r.intent} | Draft length: ${r.message.length} chars`);
        } else {
            log('T1 draft_message', 'FAIL', `Unexpected response: ${JSON.stringify(r).substring(0, 100)}`);
        }
    } catch (e) { log('T1 draft_message', 'FAIL', e.message); }

    // ── TEST 2: Send Message ──────────────────────────────────────────────
    try {
        const r = await communicationService.processMessage(
            userId,
            'Send a quick email to nurotra435@gmail.com saying: Nurotra Communication Agent test is running successfully.',
            []
        );
        if (r.intent === 'send_message' || r.intent === 'general_chat') {
            log('T2 send_message', r.action?.success ? 'PASS' : 'WARN', 
                `Intent: ${r.intent} | ${r.message?.substring(0, 80)}`);
        } else {
            log('T2 send_message', 'WARN', `Intent: ${r.intent} | ${r.message?.substring(0, 80)}`);
        }
    } catch (e) { log('T2 send_message', 'FAIL', e.message); }

    // ── TEST 3: Recall History ────────────────────────────────────────────
    console.log('\n── BATCH 2: HISTORY & MEMORY ──\n');
    try {
        const r = await communicationService.processMessage(
            userId,
            'Show me my recent communication history',
            []
        );
        log('T3 recall_history', r.intent === 'recall_history' ? 'PASS' : 'WARN',
            `Intent: ${r.intent} | ${r.message?.substring(0, 80)}`);
    } catch (e) { log('T3 recall_history', 'FAIL', e.message); }

    // ── TEST 4: Daily Digest ──────────────────────────────────────────────
    try {
        const r = await communicationService.processMessage(
            userId,
            'Give me my communication digest for today',
            []
        );
        log('T4 daily_digest', r.intent === 'daily_digest' ? 'PASS' : 'WARN',
            `Intent: ${r.intent} | ${r.message?.substring(0, 80)}`);
    } catch (e) { log('T4 daily_digest', 'FAIL', e.message); }

    // ── TEST 5: Setup Followup ────────────────────────────────────────────
    console.log('\n── BATCH 3: FOLLOW-UP & RETRY ──\n');
    try {
        const r = await communicationService.processMessage(
            userId,
            'Set up a follow-up for nurotra435@gmail.com if they do not reply within 24 hours',
            []
        );
        log('T5 setup_followup', r.intent === 'setup_followup' ? 'PASS' : 'WARN',
            `Intent: ${r.intent} | ${r.message?.substring(0, 80)}`);
    } catch (e) { log('T5 setup_followup', 'FAIL', e.message); }

    // ── TEST 6: Retry Failed ──────────────────────────────────────────────
    try {
        const r = await communicationService.processMessage(
            userId,
            'Retry any failed emails',
            []
        );
        log('T6 retry_failed', r.intent === 'retry_failed' ? 'PASS' : 'WARN',
            `Intent: ${r.intent} | ${r.message?.substring(0, 80)}`);
    } catch (e) { log('T6 retry_failed', 'FAIL', e.message); }

    // ── TEST 7: Manage Contacts ───────────────────────────────────────────
    console.log('\n── BATCH 4: CONTACTS ──\n');
    try {
        const r = await communicationService.processMessage(
            userId,
            'Show me my contacts',
            []
        );
        log('T7 manage_contacts (list)', r.intent === 'manage_contacts' ? 'PASS' : 'WARN',
            `Intent: ${r.intent} | ${r.message?.substring(0, 80)}`);
    } catch (e) { log('T7 manage_contacts', 'FAIL', e.message); }

    try {
        const r = await communicationService.processMessage(
            userId,
            'Add tarunija.chandra@galgotiasuniversity.edu.in as a contact named Dr Tarunija in the professors group',
            []
        );
        log('T8 manage_contacts (add)', r.intent === 'manage_contacts' ? 'PASS' : 'WARN',
            `Intent: ${r.intent} | ${r.message?.substring(0, 80)}`);
    } catch (e) { log('T8 manage_contacts add', 'FAIL', e.message); }

    // ── TEST 9: Bulk Personalized ─────────────────────────────────────────
    console.log('\n── BATCH 5: BULK & CAMPAIGN ──\n');
    try {
        const r = await communicationService.processMessage(
            userId,
            'Send a personalized message to nurotra435@gmail.com saying Nurotra is now live and we would love your feedback',
            []
        );
        log('T9 bulk/send', ['bulk_send','bulk_personalized','send_message'].includes(r.intent) ? 'PASS' : 'WARN',
            `Intent: ${r.intent} | ${r.message?.substring(0, 80)}`);
    } catch (e) { log('T9 bulk send', 'FAIL', e.message); }

    // ── TEST 10: Meeting Lifecycle ────────────────────────────────────────
    console.log('\n── BATCH 6: MEETING ──\n');
    try {
        const r = await communicationService.processMessage(
            userId,
            'Schedule a Google Meet with nurotra435@gmail.com tomorrow at 3 PM to discuss the product demo',
            []
        );
        log('T10 meeting_lifecycle', ['meeting_lifecycle','meeting_comm'].includes(r.intent) ? 'PASS' : 'WARN',
            `Intent: ${r.intent} | ${r.message?.substring(0, 80)}`);
    } catch (e) { log('T10 meeting', 'FAIL', e.message); }

    // ── TEST 11: Broadcast ────────────────────────────────────────────────
    console.log('\n── BATCH 7: BROADCAST ──\n');
    try {
        const r = await communicationService.processMessage(
            userId,
            'Broadcast to nurotra435@gmail.com that the quarterly analysis report is complete and ready for review',
            []
        );
        log('T11 broadcast', r.intent === 'broadcast_completion' ? 'PASS' : 'WARN',
            `Intent: ${r.intent} | ${r.message?.substring(0, 80)}`);
    } catch (e) { log('T11 broadcast', 'FAIL', e.message); }

    // ── SUMMARY ───────────────────────────────────────────────────────────
    console.log('\n\n====== TEST SUMMARY ======');
    RESULTS.forEach(r => console.log(r));
    const passed = RESULTS.filter(r => r.includes('PASS')).length;
    const warned = RESULTS.filter(r => r.includes('WARN')).length;
    const failed = RESULTS.filter(r => r.includes('FAIL')).length;
    console.log(`\nTotal: ${RESULTS.length} | ✅ PASS: ${passed} | ⚠️ WARN: ${warned} | ❌ FAIL: ${failed}`);
    console.log('=========================\n');

    process.exit(0);
}).catch(e => {
    console.error('DB Error:', e.message);
    process.exit(1);
});
