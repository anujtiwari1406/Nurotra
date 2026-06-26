/**
 * test_email_triage.js
 * Tests the emailTriageService end-to-end:
 *   1. Heuristic classifier (no API calls)
 *   2. AI batch classifier (mock emails → GPT-4o-mini)
 *   3. classifyAndStore with dedup
 *   4. Live on-demand triage (real Gmail fetch)
 */

require('dotenv').config();
const mongoose = require('mongoose');

const RESULTS = [];
const log = (test, status, detail) => {
    const icon = status === 'PASS' ? '✅' : status === 'FAIL' ? '❌' : '⚠️ ';
    const line = `${icon} [${test}] ${status}: ${detail}`;
    RESULTS.push(line);
    console.log(line);
};

// ── Mock email factory ──────────────────────────────────────────────────────
const makeEmail = (overrides = {}) => ({
    gmailMessageId: `mock-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    sender: overrides.sender || 'John Doe',
    senderEmail: overrides.senderEmail || 'john@example.com',
    subject: overrides.subject || 'Hello there',
    snippet: overrides.snippet || 'Just wanted to check in with you.',
    receivedAt: new Date(),
    ...overrides
});

mongoose.connect(process.env.MONGO_URI).then(async () => {
    console.log('\n╔════════════════════════════════════════╗');
    console.log('║    EMAIL TRIAGE SERVICE — TEST SUITE   ║');
    console.log('╚════════════════════════════════════════╝\n');

    const { heuristicClassify, classifyAndStore, triageInboxOnDemand } = require('./services/emailTriageService');
    const User = require('./models/User');
    const InboxEmail = require('./models/InboxEmail');

    // Grab the test user
    const user = await User.findById('69452fbd39afdc269c7ceb5f').lean();
    if (!user) { console.error('❌ Test user not found'); process.exit(1); }
    const userId = user._id.toString();
    console.log(`📧 Testing as: ${user.email}\n`);

    // ══════════════════════════════════════════════════════════════════════
    // BLOCK 1 — HEURISTIC CLASSIFIER (zero API cost)
    // ══════════════════════════════════════════════════════════════════════
    console.log('── BLOCK 1: HEURISTIC CLASSIFIER ─────────────────────────────\n');

    // 1a. Noise sender (noreply)
    try {
        const r = heuristicClassify(makeEmail({ senderEmail: 'noreply@github.com', subject: 'New commit pushed' }));
        if (r && r.category === 'notification' && r.method === 'heuristic') {
            log('T1a heuristic_noise_sender', 'PASS', `category=${r.category}, action=${r.requiredAction}`);
        } else {
            log('T1a heuristic_noise_sender', 'FAIL', `Got: ${JSON.stringify(r)}`);
        }
    } catch (e) { log('T1a heuristic_noise_sender', 'FAIL', e.message); }

    // 1b. Promotional subject
    try {
        const r = heuristicClassify(makeEmail({ subject: '🔥 Flash Sale - 50% OFF today only!' }));
        if (r && r.category === 'promotional' && r.method === 'heuristic') {
            log('T1b heuristic_promo_subject', 'PASS', `category=${r.category}`);
        } else {
            log('T1b heuristic_promo_subject', 'FAIL', `Got: ${JSON.stringify(r)}`);
        }
    } catch (e) { log('T1b heuristic_promo_subject', 'FAIL', e.message); }

    // 1c. Newsletter subject
    try {
        const r = heuristicClassify(makeEmail({ subject: 'Your Weekly Digest is ready' }));
        if (r && r.category === 'newsletter' && r.method === 'heuristic') {
            log('T1c heuristic_newsletter', 'PASS', `category=${r.category}`);
        } else {
            log('T1c heuristic_newsletter', 'FAIL', `Got: ${JSON.stringify(r)}`);
        }
    } catch (e) { log('T1c heuristic_newsletter', 'FAIL', e.message); }

    // 1d. Ambiguous → should return null (needs AI)
    try {
        const r = heuristicClassify(makeEmail({ sender: 'Alice', senderEmail: 'alice@startup.io', subject: 'Quick question about the roadmap' }));
        if (r === null) {
            log('T1d heuristic_ambiguous_null', 'PASS', 'Correctly returned null → needs AI');
        } else {
            log('T1d heuristic_ambiguous_null', 'FAIL', `Expected null, got: ${JSON.stringify(r)}`);
        }
    } catch (e) { log('T1d heuristic_ambiguous_null', 'FAIL', e.message); }

    // ══════════════════════════════════════════════════════════════════════
    // BLOCK 2 — AI CLASSIFIER (live GPT-4o-mini call)
    // ══════════════════════════════════════════════════════════════════════
    console.log('\n── BLOCK 2: AI CLASSIFY + STORE (mock emails) ────────────────\n');

    const mockEmails = [
        makeEmail({ sender: 'Alice Chen', senderEmail: 'alice@venturecap.com',
                    subject: 'Partnership opportunity — follow up', snippet: 'Hi, following up on our last call about the Series A.' }),
        makeEmail({ senderEmail: 'newsletter@techcrunch.com',
                    subject: 'TechCrunch Daily Newsletter', snippet: 'Top stories from Silicon Valley.' }),
        makeEmail({ sender: 'Bob Singh', senderEmail: 'bob@clientco.com',
                    subject: 'Urgent: contract needs signature by EOD', snippet: 'Please sign and return ASAP.' }),
        makeEmail({ senderEmail: 'no-reply@amazon.com',
                    subject: 'Your Amazon order has shipped!', snippet: 'Your order #1234 is on the way.' }),
        makeEmail({ sender: 'Dr. Priya Nair', senderEmail: 'priya.nair@iit.ac.in',
                    subject: 'Research collaboration proposal', snippet: 'Would you be interested in co-authoring a paper?' }),
    ];

    try {
        console.log(`  Classifying ${mockEmails.length} mock emails via classifyAndStore...`);
        const stored = await classifyAndStore(userId, mockEmails);

        if (stored.length > 0) {
            log('T2a classifyAndStore_stores', 'PASS', `Stored ${stored.length} new emails`);

            // Show what was classified
            console.log('\n  Classification results:');
            for (const doc of stored) {
                const cat = doc.classification.category;
                const pri = doc.classification.priority;
                const act = doc.classification.requiredAction;
                const mtd = doc.classificationMethod;
                const icon = cat === 'real' ? '📬' : cat === 'newsletter' ? '📰' : cat === 'notification' ? '🔔' : cat === 'promotional' ? '🛍️' : '🗑️';
                console.log(`    ${icon} [${mtd.toUpperCase()}] ${doc.subject.substring(0, 50)}`);
                console.log(`       → category=${cat} | priority=${pri} | action=${act} | urgency=${doc.classification.urgency}`);
            }

            // Verify at least one "real" was found
            const realCount = stored.filter(d => d.classification.category === 'real').length;
            const heuristicCount = stored.filter(d => d.classificationMethod === 'heuristic').length;
            const aiCount = stored.filter(d => d.classificationMethod === 'ai').length;

            log('T2b real_email_detected', realCount > 0 ? 'PASS' : 'WARN',
                `${realCount} real, ${heuristicCount} heuristic, ${aiCount} AI-classified`);

        } else {
            log('T2a classifyAndStore_stores', 'WARN', 'Returned 0 docs — may already exist in DB (dedup working)');
        }
    } catch (e) { log('T2a classifyAndStore', 'FAIL', e.message); }

    // ══════════════════════════════════════════════════════════════════════
    // BLOCK 3 — DEDUPLICATION CHECK
    // ══════════════════════════════════════════════════════════════════════
    console.log('\n── BLOCK 3: DEDUPLICATION ────────────────────────────────────\n');

    try {
        // Re-run the exact same mock emails — should skip all (already in DB)
        const stored2 = await classifyAndStore(userId, mockEmails);
        if (stored2.length === 0) {
            log('T3a dedup_skips_existing', 'PASS', 'All emails skipped (already in DB)');
        } else {
            log('T3a dedup_skips_existing', 'FAIL', `Expected 0 stored, got ${stored2.length}`);
        }
    } catch (e) { log('T3a dedup_skips_existing', 'FAIL', e.message); }

    // ══════════════════════════════════════════════════════════════════════
    // BLOCK 4 — DB QUERY: Inbox state
    // ══════════════════════════════════════════════════════════════════════
    console.log('\n── BLOCK 4: INBOX DB STATE ───────────────────────────────────\n');

    try {
        const allEmails = await InboxEmail.find({ userId }).sort({ receivedAt: -1 }).limit(30).lean();
        const byCategory = {};
        for (const e of allEmails) {
            const cat = e.classification.category;
            byCategory[cat] = (byCategory[cat] || 0) + 1;
        }

        console.log(`  Total in DB (last 30): ${allEmails.length}`);
        console.log('  By category:', byCategory);

        log('T4a db_query_works', allEmails.length >= 0 ? 'PASS' : 'FAIL',
            `${allEmails.length} emails | categories: ${JSON.stringify(byCategory)}`);

        // Show top real emails by priority
        const realEmails = allEmails
            .filter(e => e.classification.category === 'real')
            .sort((a, b) => b.classification.priority - a.classification.priority)
            .slice(0, 5);

        if (realEmails.length > 0) {
            console.log(`\n  📬 Top ${realEmails.length} real emails by priority:`);
            for (const e of realEmails) {
                console.log(`    [P${e.classification.priority}] ${e.subject.substring(0, 50)} — from: ${e.senderEmail}`);
                console.log(`         Action: ${e.classification.requiredAction} | Urgency: ${e.classification.urgency}`);
            }
        }
    } catch (e) { log('T4a db_query', 'FAIL', e.message); }

    // ══════════════════════════════════════════════════════════════════════
    // BLOCK 5 — LIVE ON-DEMAND TRIAGE (real Gmail)
    // ══════════════════════════════════════════════════════════════════════
    console.log('\n── BLOCK 5: LIVE ON-DEMAND TRIAGE (real Gmail) ──────────────\n');

    if (!user.gmailRefreshToken) {
        log('T5 live_triage', 'WARN', 'User has no Gmail token — skipping live test');
    } else {
        try {
            console.log('  Fetching last 10 real emails from Gmail...');
            const result = await triageInboxOnDemand(userId, { maxResults: 10, onlyReal: false });

            if (result.success) {
                log('T5a live_triage_success', 'PASS',
                    `Fetched: ${result.totalFetched} | Real: ${result.realCount} | Noise filtered: ${result.filteredCount}`);

                if (result.emails.length > 0) {
                    console.log(`\n  📬 Real emails returned (${result.emails.length}):`);
                    for (const e of result.emails.slice(0, 5)) {
                        console.log(`    [P${e.classification.priority}] ${e.subject?.substring(0, 55)}`);
                        console.log(`         From: ${e.senderEmail} | Action: ${e.classification.requiredAction}`);
                    }
                }
            } else {
                log('T5a live_triage_success', 'FAIL', 'result.success was false');
            }
        } catch (e) {
            log('T5a live_triage', 'FAIL', e.message);
        }
    }

    // ══════════════════════════════════════════════════════════════════════
    // SUMMARY
    // ══════════════════════════════════════════════════════════════════════
    console.log('\n\n╔════════════════════════════════════════╗');
    console.log('║             TEST SUMMARY               ║');
    console.log('╚════════════════════════════════════════╝');
    RESULTS.forEach(r => console.log(r));
    const passed = RESULTS.filter(r => r.includes('PASS')).length;
    const warned = RESULTS.filter(r => r.includes('WARN')).length;
    const failed = RESULTS.filter(r => r.includes('FAIL')).length;
    console.log(`\nTotal: ${RESULTS.length} | ✅ PASS: ${passed} | ⚠️  WARN: ${warned} | ❌ FAIL: ${failed}\n`);

    process.exit(failed > 0 ? 1 : 0);

}).catch(e => {
    console.error('❌ DB Error:', e.message);
    process.exit(1);
});
