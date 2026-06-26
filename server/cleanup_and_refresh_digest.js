/**
 * cleanup_and_refresh_digest.js
 * 
 * 1. Deletes all mock test emails (gmailMessageId starts with "mock-")
 * 2. Wipes ALL EmailDigestLog records for this user (so fresh ones get generated)
 * 3. Resets isNotifiedInDigest on real Gmail emails so they get picked up in next digest
 * 4. Triggers a fresh Gmail scrape via the live server API
 * 5. Triggers a fresh Evening digest so the user sees real data
 */

require('dotenv').config();
const mongoose = require('mongoose');
const http = require('http');
const jwt = require('jsonwebtoken');

const USER_ID = '69452fbd39afdc269c7ceb5f';

function apiCall(method, path, body = null) {
    return new Promise((resolve, reject) => {
        const token = jwt.sign({ id: USER_ID }, process.env.JWT_SECRET, { expiresIn: '1h' });
        const payload = body ? JSON.stringify(body) : null;
        const opts = {
            hostname: 'localhost', port: 5000, path, method,
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
                ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {})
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

async function main() {
    console.log('\n🧹 NUROTRA — Cleanup & Refresh Digest\n');

    await mongoose.connect(process.env.MONGO_URI);
    console.log('✅ MongoDB connected\n');

    const InboxEmail    = require('./models/InboxEmail');
    const EmailDigestLog = require('./models/EmailDigestLog');

    // ── STEP 1: Delete mock test emails ─────────────────────────────────────
    console.log('── STEP 1: Deleting mock test emails (gmailMessageId starts with "mock-")');
    const mockDel = await InboxEmail.deleteMany({
        userId: USER_ID,
        gmailMessageId: { $regex: /^mock-/ }
    });
    console.log(`   Deleted ${mockDel.deletedCount} mock email(s)\n`);

    // ── STEP 2: Wipe stale EmailDigestLog records ────────────────────────────
    console.log('── STEP 2: Wiping all digest log records for this user');
    const digestDel = await EmailDigestLog.deleteMany({ userId: USER_ID });
    console.log(`   Deleted ${digestDel.deletedCount} digest log(s)\n`);

    // ── STEP 3: Reset isNotifiedInDigest on remaining real Gmail emails ──────
    console.log('── STEP 3: Resetting isNotifiedInDigest on real Gmail emails');
    const resetResult = await InboxEmail.updateMany(
        { userId: USER_ID, isNotifiedInDigest: true },
        { $set: { isNotifiedInDigest: false, digestId: null } }
    );
    console.log(`   Reset ${resetResult.modifiedCount} email(s)\n`);

    // Show what's left in InboxEmail
    const remaining = await InboxEmail.find({ userId: USER_ID })
        .sort({ receivedAt: -1 })
        .select('sender senderEmail subject classification.category classification.priority gmailMessageId')
        .lean();
    console.log(`── Remaining emails in DB: ${remaining.length}`);
    for (const e of remaining.slice(0, 10)) {
        const cat = e.classification?.category || '?';
        const pri = e.classification?.priority ?? '?';
        console.log(`   [${cat}] P${pri} | ${e.subject?.substring(0, 50)} | from: ${e.senderEmail}`);
    }
    if (remaining.length > 10) console.log(`   ... and ${remaining.length - 10} more`);
    console.log();

    await mongoose.disconnect();
    console.log('✅ DB cleanup done. Disconnected from MongoDB.\n');

    // ── STEP 4: Trigger fresh Gmail scrape via live server ───────────────────
    console.log('── STEP 4: Triggering fresh Gmail scrape via API...');
    try {
        const scrapeRes = await apiCall('POST', '/api/communication/inbox/scrape');
        if (scrapeRes.status === 200) {
            console.log(`   ✅ Scrape complete: fetched=${scrapeRes.body.fetched}, newlySaved=${scrapeRes.body.newlySaved}`);
            console.log(`   ${scrapeRes.body.message}`);
        } else {
            console.log(`   ⚠️  Scrape returned HTTP ${scrapeRes.status}:`, scrapeRes.body);
        }
    } catch (e) {
        console.log(`   ❌ Scrape failed (server not running?): ${e.message}`);
    }
    console.log();

    // ── STEP 5: Trigger a fresh Evening digest ───────────────────────────────
    console.log('── STEP 5: Triggering fresh Evening digest via API...');
    try {
        const digestRes = await apiCall('POST', '/api/communication/inbox/digest/test', { slot: 'Evening' });
        if (digestRes.status === 200) {
            console.log(`   ✅ Digest triggered: ${digestRes.body.message}`);
        } else {
            console.log(`   ⚠️  Digest returned HTTP ${digestRes.status}:`, digestRes.body);
        }
    } catch (e) {
        console.log(`   ❌ Digest trigger failed: ${e.message}`);
    }

    console.log('\n🎉 Done! Refresh the browser — the digest should now show real Gmail data.\n');
    process.exit(0);
}

main().catch(e => {
    console.error('❌ Fatal error:', e.message);
    process.exit(1);
});
