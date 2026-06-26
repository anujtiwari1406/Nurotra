/**
 * test_triage_manual.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Live manual inspector for the Email Triage system.
 *
 * What it does:
 *   1. Logs into the running server (gets a JWT)
 *   2. Hits /api/communication/inbox  → shows what's currently in the DB
 *   3. Hits /api/communication/inbox/scrape → triggers a LIVE Gmail scrape
 *   4. Polls DB directly for 30s to show emails arriving in real-time
 *   5. Prints a final triage report sorted by priority
 *
 * Usage:
 *   node test_triage_manual.js
 *   node test_triage_manual.js --no-scrape    (skip Gmail scrape, just inspect DB)
 *   node test_triage_manual.js --clear        (delete all stored emails first — fresh start)
 * ─────────────────────────────────────────────────────────────────────────────
 */

require('dotenv').config();
const http      = require('http');
const mongoose  = require('mongoose');
const jwt       = require('jsonwebtoken');

const BASE_URL  = 'http://localhost:5000';
const TEST_USER_ID = '69452fbd39afdc269c7ceb5f'; // navk59322@gmail.com

const NO_SCRAPE = process.argv.includes('--no-scrape');
const CLEAR_DB  = process.argv.includes('--clear');

// ── Colours ──────────────────────────────────────────────────────────────────
const C = {
    reset:  '\x1b[0m',
    bold:   '\x1b[1m',
    dim:    '\x1b[2m',
    green:  '\x1b[32m',
    yellow: '\x1b[33m',
    red:    '\x1b[31m',
    cyan:   '\x1b[36m',
    blue:   '\x1b[34m',
    magenta:'\x1b[35m',
    white:  '\x1b[37m',
};

const col  = (c, s) => `${C[c]}${s}${C.reset}`;
const bold = s => `${C.bold}${s}${C.reset}`;
const dim  = s => `${C.dim}${s}${C.reset}`;

function divider(label = '', ch = '─') {
    const w = 70;
    if (!label) { console.log(col('dim', ch.repeat(w))); return; }
    const pad = Math.max(0, w - label.length - 4);
    const half = Math.floor(pad / 2);
    console.log(col('cyan', `${'─'.repeat(half)}  ${label}  ${'─'.repeat(pad - half)}`));
}

// ── HTTP helper ──────────────────────────────────────────────────────────────
function request(method, path, body = null, token = null) {
    return new Promise((resolve, reject) => {
        const payload = body ? JSON.stringify(body) : null;
        const opts = {
            hostname: 'localhost',
            port: 5000,
            path,
            method,
            headers: {
                'Content-Type': 'application/json',
                ...(token  ? { Authorization: `Bearer ${token}` } : {}),
                ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
            }
        };
        const req = http.request(opts, res => {
            let data = '';
            res.on('data', d => data += d);
            res.on('end', () => {
                try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
                catch { resolve({ status: res.statusCode, body: data }); }
            });
        });
        req.on('error', reject);
        if (payload) req.write(payload);
        req.end();
    });
}

// ── Category display helpers ──────────────────────────────────────────────────
const CAT_ICON = { real: '📬', newsletter: '📰', notification: '🔔', promotional: '🛍️', spam: '🗑️', unclassified: '❓' };
const CAT_COL  = { real: 'green', newsletter: 'yellow', notification: 'dim', promotional: 'magenta', spam: 'red', unclassified: 'dim' };
const URG_COL  = { high: 'red', medium: 'yellow', low: 'dim', none: 'dim' };
const ACT_COL  = { reply: 'red', review: 'yellow', archive: 'dim', none: 'dim' };

function printEmail(e, idx) {
    const cat  = e.classification?.category  || 'unclassified';
    const pri  = e.classification?.priority  ?? '?';
    const urg  = e.classification?.urgency   || 'none';
    const act  = e.classification?.requiredAction || 'none';
    const meth = e.classificationMethod || '?';
    const icon = CAT_ICON[cat] || '❓';
    const catStr = col(CAT_COL[cat] || 'dim', cat.padEnd(14));
    const urgStr = col(URG_COL[urg] || 'dim', urg.padEnd(8));
    const actStr = col(ACT_COL[act] || 'dim', act.padEnd(8));
    const priStr = col(pri >= 70 ? 'green' : pri >= 40 ? 'yellow' : 'dim', `P${String(pri).padStart(3, '0')}`);

    console.log(`  ${col('dim', String(idx+1).padStart(2))}. ${icon} ${priStr}  ${catStr}  urg:${urgStr}  act:${actStr}  [${col('dim', meth)}]`);
    console.log(`      ${bold(e.subject?.substring(0, 60) || '(no subject)')}`);
    console.log(`      ${dim('from:')} ${e.senderEmail || e.sender || '?'}  ${dim('|')}  ${dim(e.classification?.summary?.substring(0, 70) || '')}`);
    console.log();
}

function printStats(emails) {
    const cats = {};
    let aiCount = 0, heurCount = 0, highUrgCount = 0, replyCount = 0;
    for (const e of emails) {
        const cat = e.classification?.category || 'unclassified';
        cats[cat] = (cats[cat] || 0) + 1;
        if (e.classificationMethod === 'ai')        aiCount++;
        if (e.classificationMethod === 'heuristic') heurCount++;
        if (e.classification?.urgency === 'high')   highUrgCount++;
        if (e.classification?.requiredAction === 'reply') replyCount++;
    }

    console.log(`  ${bold('Total:')} ${emails.length}  ${dim('|')}  ${col('green','📬 real:')} ${cats.real||0}  ${col('yellow','📰 newsletter:')} ${cats.newsletter||0}  ${col('dim','🔔 notification:')} ${cats.notification||0}  ${col('magenta','🛍️ promo:')} ${cats.promotional||0}  ${col('red','🗑️ spam:')} ${cats.spam||0}`);
    console.log(`  ${bold('Method:')} AI-classified: ${col('cyan', aiCount)}  |  Heuristic: ${col('cyan', heurCount)}`);
    console.log(`  ${bold('Action:')} Needs reply: ${col('red', replyCount)}  |  High urgency: ${col('red', highUrgCount)}`);
}

// ── Main ─────────────────────────────────────────────────────────────────────
async function main() {
    console.clear();
    console.log();
    console.log(bold(col('cyan', '╔══════════════════════════════════════════════════════════════════════╗')));
    console.log(bold(col('cyan', '║           NUROTRA  ·  EMAIL TRIAGE  ·  MANUAL INSPECTOR             ║')));
    console.log(bold(col('cyan', '╚══════════════════════════════════════════════════════════════════════╝')));
    console.log();

    // ── 1. Connect to DB + generate JWT (no password needed) ─────────────────
    divider('STEP 1 · Connecting & Authenticating');
    process.stdout.write('  Connecting to MongoDB ... ');
    await mongoose.connect(process.env.MONGO_URI);
    console.log(col('green', 'OK ✓'));

    const token = jwt.sign({ id: TEST_USER_ID }, process.env.JWT_SECRET, { expiresIn: '1h' });
    console.log(`  JWT generated for user ${col('cyan', TEST_USER_ID)}`);

    // Verify server is reachable
    process.stdout.write(`  Server health check at ${col('cyan', BASE_URL)} ... `);
    try {
        const hc = await request('GET', '/api/communication/inbox?limit=1', null, token);
        if (hc.status === 200) console.log(col('green', 'OK ✓'));
        else { console.log(col('yellow', `HTTP ${hc.status}`)); console.log('  ', hc.body); }
    } catch (e) {
        console.log(col('red', 'ERROR'));
        console.error(`  Cannot reach server — is it running?\n  ${e.message}`);
        process.exit(1);
    }
    console.log();

    // ── 2. Clear DB if requested ─────────────────────────────────────────────
    if (CLEAR_DB) {
        divider('STEP 2 · Clearing stored emails (--clear flag)');
        const InboxEmail = require('./models/InboxEmail');
        const del = await InboxEmail.deleteMany({ userId: TEST_USER_ID });
        console.log(`  ${col('yellow', `Deleted ${del.deletedCount} emails from DB.`)}`);
        console.log();
    }

    // ── 3. Current inbox state from API ──────────────────────────────────────
    divider('STEP 3 · Current Inbox (from DB via API)');
    try {
        const res = await request('GET', '/api/communication/inbox?limit=50', null, token);
        if (res.status !== 200) {
            console.log(col('red', `  API error ${res.status}:`), res.body);
        } else {
            const emails = res.body.emails || res.body.data || [];
            const total  = res.body.total  || emails.length;
            console.log(`  ${col('dim', `${total} email(s) stored in DB right now`)}\n`);

            if (emails.length === 0) {
                console.log(`  ${col('dim', '(empty — no emails stored yet)')}`);
            } else {
                printStats(emails);
                console.log();

                // Show top real emails
                const real = emails.filter(e => e.classification?.category === 'real')
                                   .sort((a,b) => (b.classification?.priority||0) - (a.classification?.priority||0));
                if (real.length) {
                    console.log(`  ${bold('Top real emails by priority:')}\n`);
                    real.slice(0, 8).forEach((e, i) => printEmail(e, i));
                }
            }
        }
    } catch (e) { console.log(col('red', `  Fetch failed: ${e.message}`)); }

    // ── 4. Trigger live scrape ────────────────────────────────────────────────
    if (!NO_SCRAPE) {
        divider('STEP 4 · Triggering Live Gmail Scrape');
        process.stdout.write(`  POST /api/communication/inbox/scrape ... `);
        try {
            const res = await request('POST', '/api/communication/inbox/scrape', {}, token);
            if (res.status === 200 || res.status === 202) {
                console.log(col('green', 'Scrape triggered ✓'));
                const d = res.body;
                if (d.fetched !== undefined)
                    console.log(`  ${col('dim','Fetched from Gmail:')} ${col('cyan', d.fetched)}  ${col('dim','newly classified:')} ${col('cyan', d.newlySaved)}`);
                if (d.message) console.log(`  ${col('dim', d.message)}`);
            } else {
                console.log(col('yellow', `Status ${res.status}`));
                console.log('  ', res.body);
            }
        } catch (e) { console.log(col('red', `ERROR: ${e.message}`)); }
        console.log();

        // ── 5. Real-time poll ──────────────────────────────────────────────────
        divider('STEP 5 · Watching Inbox (polling for 30s)');
        console.log(`  ${dim('New emails will appear below as the scraper classifies them...')}\n`);

        const seen = new Set();

        // Pre-seed seen with existing emails
        try {
            const pre = await request('GET', '/api/communication/inbox?limit=100', null, token);
            (pre.body.emails || pre.body.data || []).forEach(e => seen.add(e._id));
        } catch {}

        let elapsed = 0;
        const INTERVAL = 3000;
        const LIMIT = 30000;
        let newFound = 0;

        await new Promise(resolve => {
            const timer = setInterval(async () => {
                elapsed += INTERVAL;
                process.stdout.write(`\r  ${col('dim', `[${elapsed/1000}s]`)} Watching... `);

                try {
                    const res = await request('GET', '/api/communication/inbox?limit=100', null, token);
                    const all = res.body.emails || res.body.data || [];

                    const fresh = all.filter(e => !seen.has(e._id));
                    if (fresh.length > 0) {
                        console.log(); // newline after the progress indicator
                        for (const e of fresh) {
                            seen.add(e._id);
                            newFound++;
                            printEmail(e, newFound - 1);
                        }
                    }
                } catch {}

                if (elapsed >= LIMIT) {
                    clearInterval(timer);
                    process.stdout.write('\r' + ' '.repeat(60) + '\r'); // clear line
                    resolve();
                }
            }, INTERVAL);
        });

        console.log(`  ${col('green', `✓ Watch complete — ${newFound} new email(s) arrived during scrape`)}`);
        console.log();
    }

    // ── 6. Final triage report ────────────────────────────────────────────────
    divider('FINAL REPORT · Triage Summary');
    try {
        const res = await request('GET', '/api/communication/inbox?limit=100', null, token);
        const all = res.body.emails || res.body.data || [];

        console.log();
        printStats(all);
        console.log();

        const real = all.filter(e => e.classification?.category === 'real')
                        .sort((a,b) => (b.classification?.priority||0) - (a.classification?.priority||0));

        if (real.length > 0) {
            console.log(`  ${bold(`📬 All Real Emails (${real.length}) — sorted by priority:`)}\n`);
            real.forEach((e, i) => printEmail(e, i));
        }

        const noise = all.filter(e => e.classification?.category !== 'real');
        if (noise.length > 0) {
            console.log(`  ${bold(`🔕 Noise / Filtered (${noise.length}):`)}\n`);
            noise.slice(0, 5).forEach((e, i) => printEmail(e, i));
            if (noise.length > 5) console.log(`  ${dim(`... and ${noise.length - 5} more`)}\n`);
        }

        // Quick action list
        const needsReply = real.filter(e => e.classification?.requiredAction === 'reply');
        if (needsReply.length > 0) {
            divider('ACTION REQUIRED · Needs Reply');
            console.log();
            for (const e of needsReply) {
                console.log(`  ${col('red','→')} ${bold(e.subject?.substring(0, 55))}  ${col('dim','from:')} ${e.senderEmail}`);
                console.log(`    ${col('dim', e.classification?.summary || e.snippet?.substring(0, 80) || '')}`);
                console.log();
            }
        }

    } catch (e) { console.log(col('red', `  Report failed: ${e.message}`)); }

    divider();
    console.log(`\n  ${col('green','Done!')}  Run with ${col('cyan','--no-scrape')} to skip Gmail fetch, or ${col('cyan','--clear')} to wipe the inbox.\n`);
    process.exit(0);
}

main().catch(e => {
    console.error(col('red', '\n❌ Unexpected error:'), e.message);
    process.exit(1);
});
