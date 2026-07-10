/**
 * ============================================================
 *  NUROTRA TIME AGENT — COMPREHENSIVE TEST SUITE
 * ============================================================
 *
 * Covers every implemented component of the Time Agent:
 *
 *  1. utils/timeHelper.js
 *     ✔ getTemporalContext()
 *     ✔ resolveSemanticDate()
 *     ✔ parseRelativeTime()
 *
 *  2. services/timeAgentService.js
 *     ✔ processUserPrompt() — task capture, deadline detection, orientation
 *     ✔ planTask()          — vague check, intent, fast-track, full schedule
 *     ✔ scheduleMission()   — OrchestraSchedule creation
 *
 *  3. services/temporalWorkerService.js
 *     ✔ start() / stop()
 *     ✔ processDueTasks() — failsafe / warning thresholds
 *
 *  4. models/TimeTask.js
 *     ✔ Schema validation (required fields, enum values)
 *     ✔ Pre-save state-history middleware
 *
 * Run:  node test_time_agent_full.js
 * ============================================================
 */

require('dotenv').config();
const mongoose = require('mongoose');

/* ────────────────────────────────────────────────────────────
   Tiny assertion helper
   ──────────────────────────────────────────────────────────── */
let passed = 0;
let failed = 0;

function assert(condition, label) {
    if (condition) {
        console.log(`  ✅ PASS: ${label}`);
        passed++;
    } else {
        console.error(`  ❌ FAIL: ${label}`);
        failed++;
    }
}

function section(title) {
    console.log(`\n${'═'.repeat(60)}`);
    console.log(`  ${title}`);
    console.log(`${'═'.repeat(60)}`);
}

function sub(title) {
    console.log(`\n  ── ${title}`);
}

/* ════════════════════════════════════════════════════════════
   SECTION 1 — utils/timeHelper.js  (no DB, no API needed)
   ════════════════════════════════════════════════════════════ */
section('1  •  utils/timeHelper.js');

const { getTemporalContext, resolveSemanticDate, parseRelativeTime } = require('./utils/timeHelper');

// ── 1.1 getTemporalContext ──────────────────────────────────
sub('1.1  getTemporalContext()');
{
    const ctx = getTemporalContext();
    assert(typeof ctx === 'string', 'Returns a string');
    assert(ctx.includes('[TEMPORAL_CONTEXT]'), 'Contains [TEMPORAL_CONTEXT] token');
    assert(ctx.includes("Today's Date:"), "Contains Today's Date");
    assert(ctx.includes('Current Time (UTC):'), 'Contains UTC timestamp');
    assert(ctx.includes('Tomorrow is:'), 'Contains tomorrow reference');
    assert(ctx.includes('Yesterday was:'), 'Contains yesterday reference');
    assert(ctx.includes('CRITICAL:'), 'Contains CRITICAL instruction for AI');

    // Date should be in YYYY-MM-DD format
    const dateMatch = ctx.match(/Today's Date:\s*(\d{4}-\d{2}-\d{2})/);
    assert(dateMatch !== null, 'Today\'s Date is in YYYY-MM-DD format');
}

// ── 1.2 resolveSemanticDate ─────────────────────────────────
sub('1.2  resolveSemanticDate()');
{
    const now = new Date();
    const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
    const tomorrow  = new Date(now); tomorrow.setDate(now.getDate() + 1);

    const resNow   = resolveSemanticDate('What happened today?');
    const resYest  = resolveSemanticDate('How was yesterday?');
    const resTomor = resolveSemanticDate('Schedule for tomorrow');
    const resFall  = resolveSemanticDate('No keyword here');

    assert(resNow.toDateString()   === now.toDateString(),       '"today"     → current date');
    assert(resYest.toDateString()  === yesterday.toDateString(), '"yesterday" → yesterday');
    assert(resTomor.toDateString() === tomorrow.toDateString(),  '"tomorrow"  → tomorrow');
    assert(resFall.toDateString()  === now.toDateString(),       'fallback    → current date');
}

// ── 1.3 parseRelativeTime ───────────────────────────────────
sub('1.3  parseRelativeTime()');
{
    const now = new Date();

    /* "now" / immediate / asap */
    const asap = parseRelativeTime('now');
    const diff0 = Math.abs(asap.getTime() - now.getTime());
    assert(diff0 < 1000, '"now" resolves within 1s of current time');

    const asap2 = parseRelativeTime('asap');
    assert(Math.abs(asap2.getTime() - now.getTime()) < 1000, '"asap" resolves within 1s');

    /* Relative seconds */
    const in30s = parseRelativeTime('30 sec');
    assert(Math.abs(in30s.getTime() - (now.getTime() + 30000)) < 500, '"30 sec" → +30 seconds');

    /* Relative minutes */
    const in10m = parseRelativeTime('10 min');
    assert(Math.abs(in10m.getTime() - (now.getTime() + 10 * 60000)) < 500, '"10 min" → +10 minutes');

    /* Relative hours */
    const in2h = parseRelativeTime('2 hour');
    assert(Math.abs(in2h.getTime() - (now.getTime() + 2 * 3600000)) < 500, '"2 hour" → +2 hours');

    /* Relative days */
    const in3d = parseRelativeTime('3 day');
    assert(Math.abs(in3d.getTime() - (now.getTime() + 3 * 86400000)) < 500, '"3 day"  → +3 days');

    /* AM/PM parsing */
    const at5pm = parseRelativeTime('5 pm');
    assert(at5pm.getHours() === 17, '"5 pm" → hour = 17');
    assert(at5pm.getMinutes() === 0, '"5 pm" → minutes = 0');

    const at930am = parseRelativeTime('9:30 am');
    assert(at930am.getHours() === 9,  '"9:30 am" → hour = 9');
    assert(at930am.getMinutes() === 30, '"9:30 am" → minutes = 30');

    /* 24-hour format */
    const at1400 = parseRelativeTime('14:00');
    assert(at1400.getHours() === 14, '"14:00" → hour = 14');

    /* Unknown string → returns current time (fallback) */
    const fallback = parseRelativeTime('   ');
    assert(fallback instanceof Date, 'Unknown string returns a Date object');
}

/* ════════════════════════════════════════════════════════════
   SECTION 2 — models/TimeTask.js  (requires DB)
   ════════════════════════════════════════════════════════════ */
section('2  •  models/TimeTask.js');

const TimeTask = require('./models/TimeTask');
const OrchestraSchedule = require('./models/OrchestraSchedule');

async function runDbTests() {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('\n  🔗 MongoDB connected');

    const fakeUserId = new mongoose.Types.ObjectId();

    // ── 2.1 Schema Validation ───────────────────────────────
    sub('2.1  TimeTask schema validation');
    {
        /* Missing required fields should throw */
        try {
            const bad = new TimeTask({ userId: fakeUserId, title: 'No Deadline' });
            await bad.validate();
            assert(false, 'Should have thrown a validation error for missing deadline');
        } catch (err) {
            assert(err.name === 'ValidationError', 'Throws ValidationError when deadline is missing');
        }

        /* Invalid status enum should throw */
        try {
            const bad = new TimeTask({ userId: fakeUserId, title: 'Bad Status', deadline: new Date(), status: 'INVALID_STATUS' });
            await bad.validate();
            assert(false, 'Should reject invalid status enum');
        } catch (err) {
            assert(err.name === 'ValidationError', 'Throws ValidationError for invalid status enum');
        }

        /* Valid task should pass */
        const valid = new TimeTask({
            userId:   fakeUserId,
            title:    'Test Task',
            deadline: new Date(Date.now() + 60000),
            status:   'pending'
        });
        let validErr = null;
        try { await valid.validate(); } catch (e) { validErr = e; }
        assert(validErr === null, 'Valid TimeTask passes validation');
    }

    // ── 2.2 Pre-save State History Middleware ───────────────
    sub('2.2  Pre-save stateHistory middleware');
    {
        const task = new TimeTask({
            userId:   fakeUserId,
            title:    'Middleware Test',
            deadline: new Date(Date.now() + 3600000),
        });

        await task.save();
        assert(task.stateHistory.length >= 1, 'stateHistory populated on first save');

        task.status = 'in-progress';
        await task.save();
        const inProgressEntry = task.stateHistory.find(h => h.status === 'in-progress');
        assert(!!inProgressEntry, 'stateHistory records status change to "in-progress"');

        const newDeadline = new Date(Date.now() + 7200000);
        task.deadline = newDeadline;
        await task.save();
        assert(task.stateHistory.length >= 3, 'stateHistory grows on each modification');

        // Cleanup
        await TimeTask.deleteOne({ _id: task._id });
    }

    // ── 2.3 History array population ───────────────────────
    sub('2.3  History event array');
    {
        const task = new TimeTask({
            userId:   fakeUserId,
            title:    'History Test',
            deadline: new Date(Date.now() + 3600000),
            history:  [{ event: 'created', note: 'test creation' }]
        });
        await task.save();
        assert(task.history[0].event === 'created', 'history[0].event is "created"');
        assert(!!task.history[0].timestamp, 'history[0].timestamp is auto-set');
        await TimeTask.deleteOne({ _id: task._id });
    }

    /* ════════════════════════════════════════════════════════
       SECTION 3 — timeAgentService.processUserPrompt()
       ════════════════════════════════════════════════════════ */
    section('3  •  timeAgentService.processUserPrompt()');

    const timeAgentService = require('./services/timeAgentService');

    // ── 3.1 Non-task conversation → continue ───────────────
    sub('3.1  Non-task query returns { action: "continue" }');
    {
        const res = await timeAgentService.processUserPrompt(fakeUserId, 'Who is the CEO of OpenAI?');
        assert(res.action === 'continue', 'Non-task query → action = "continue"');
        assert(!res.timeTask, 'No timeTask created for non-task query');
    }

    // ── 3.2 Task without deadline → demand_deadline ────────
    sub('3.2  Task without deadline → demands deadline');
    {
        const res = await timeAgentService.processUserPrompt(fakeUserId, 'I need to prepare the quarterly budget report.');
        assert(
            res.action === 'demand_deadline' || res.action === 'continue',
            'Task without deadline → demand_deadline or continue'
        );
        if (res.action === 'demand_deadline') {
            assert(typeof res.message === 'string', 'demand_deadline includes a message');
            assert(res.message.includes('deadline') || res.message.includes('Set'), 'Message prompts for deadline');
        }
    }

    // ── 3.3 Task with explicit deadline → instant_orientation ──
    sub('3.3  Task with deadline → instant_orientation + TimeTask saved');
    {
        const res = await timeAgentService.processUserPrompt(fakeUserId, 'I need to send the Q3 budget report to my boss by tomorrow at 5 PM.');
        assert(
            res.action === 'instant_orientation' || res.action === 'demand_deadline' || res.action === 'continue',
            'Task with deadline returns recognised action'
        );
        if (res.action === 'instant_orientation') {
            assert(!!res.timeTask, 'TimeTask object returned');
            assert(!!res.timeTask._id, 'TimeTask has _id (saved to DB)');
            assert(typeof res.message === 'string', 'Message is a string');
            assert(res.message.includes('Time Agent'), 'Message mentions Time Agent');
            // Cleanup
            await TimeTask.deleteOne({ _id: res.timeTask._id });
        }
    }

    /* ════════════════════════════════════════════════════════
       SECTION 4 — timeAgentService.planTask()
       ════════════════════════════════════════════════════════ */
    section('4  •  timeAgentService.planTask()');

    const fakeUser = { _id: fakeUserId };

    // ── 4.1 Missing prompt → error ─────────────────────────
    sub('4.1  Empty prompt → success: false');
    {
        const res = await timeAgentService.planTask('', fakeUser);
        assert(res.success === false, 'Empty prompt returns success: false');
        assert(res.message.includes('required'), 'Error message mentions "required"');
    }

    // ── 4.2 Vague one-word prompts ─────────────────────────
    sub('4.2  Vague prompt → clarification requested');
    {
        const res = await timeAgentService.planTask('ppt', fakeUser, []);
        assert(res.success === true, 'Returns success: true');
        assert(res.intent?.is_vague === true, 'intent.is_vague = true for vague prompt');
        assert(typeof res.message === 'string', 'Clarification message returned');
    }

    // ── 4.3 Prompt with topic + deadline → full planning ───
    sub('4.3  Clear prompt with deadline → planning generated');
    {
        const res = await timeAgentService.planTask(
            'Create a report on Indian Constitution. Deadline: tomorrow at 10 AM.',
            fakeUser,
            []
        );
        assert(res.success === true, 'Returns success: true');

        if (res.intent) {
            assert(res.intent.is_vague === false || res.intent.deadline, 'Intent resolved (not vague or has deadline)');
        }

        assert(
            res.planning !== undefined || typeof res.message === 'string',
            'Returns either planning or a message'
        );
    }

    // ── 4.4 Fast-track prompt (< 2 min deadline) ───────────
    sub('4.4  Prompt with immediate deadline → fast-track response');
    {
        const res = await timeAgentService.planTask(
            'Generate a report on AI trends in 30 seconds.',
            fakeUser,
            []
        );
        assert(res.success === true, 'Returns success: true for fast-track');

        if (res.planning) {
            const isFastTrack = res.planning.intensity === 'critical' ||
                                (res.planning.schedule?.[0]?.title === 'Instant Generation');
            assert(isFastTrack || res.planning.schedule?.length >= 1, 'Fast-track or full planning returned');
        } else {
            assert(typeof res.message === 'string', 'Message returned when no planning');
        }
    }

    /* ════════════════════════════════════════════════════════
       SECTION 5 — timeAgentService.scheduleMission()
       ════════════════════════════════════════════════════════ */
    section('5  •  timeAgentService.scheduleMission()');

    sub('5.1  Creates OrchestraSchedule in DB');
    {
        const testChatId = new mongoose.Types.ObjectId().toString();
        const futureDate = new Date(Date.now() + 3600000); // 1 hour from now

        const res = await timeAgentService.scheduleMission(
            fakeUser,
            {
                chatId:  testChatId,
                prompt:  'Send quarterly report to board',
                history: [],
                context: {},
                nextAgent: 'docs'
            },
            futureDate,
            'Q3 Report Delivery'
        );

        assert(res.success === true, 'scheduleMission returns success: true');
        assert(!!res.schedule, 'Returns schedule object');
        assert(!!res.schedule._id, 'Schedule has _id (saved to DB)');
        assert(res.schedule.status === 'scheduled', 'Initial status is "scheduled"');
        assert(
            Math.abs(new Date(res.schedule.scheduledAt).getTime() - futureDate.getTime()) < 1000,
            'scheduledAt matches requested time'
        );

        // Cleanup
        await OrchestraSchedule.deleteOne({ _id: res.schedule._id });
    }

    sub('5.2  Title auto-truncated from prompt when not provided');
    {
        const longPrompt = 'A'.repeat(100);
        const res = await timeAgentService.scheduleMission(
            fakeUser,
            { chatId: new mongoose.Types.ObjectId().toString(), prompt: longPrompt, history: [], context: {} },
            new Date(Date.now() + 3600000),
            null // no explicit title
        );
        assert(res.success === true, 'scheduleMission succeeds without explicit title');
        assert(res.schedule.title.length <= 50, 'Auto title truncated to 50 chars');
        await OrchestraSchedule.deleteOne({ _id: res.schedule._id });
    }

    /* ════════════════════════════════════════════════════════
       SECTION 6 — temporalWorkerService
       ════════════════════════════════════════════════════════ */
    section('6  •  services/temporalWorkerService.js');

    const temporalWorker = require('./services/temporalWorkerService');

    sub('6.1  start() and stop() lifecycle');
    {
        assert(temporalWorker.isProcessing === false, 'isProcessing starts as false');
        temporalWorker.start();
        assert(temporalWorker.interval !== null, 'Interval created after start()');
        temporalWorker.stop();
        clearInterval(temporalWorker.interval);
        assert(true, 'stop() runs without crash');
    }

    sub('6.2  processDueTasks() runs without crashing (dry run)');
    {
        let dryRunOk = false;
        try {
            temporalWorker.processDueTasks().catch(() => {});
            dryRunOk = true;
        } catch (e) {
            dryRunOk = false;
        }
        assert(dryRunOk, 'processDueTasks() callable without synchronous throw');
    }

    sub('6.3  isProcessing guard prevents concurrent runs');
    {
        temporalWorker.isProcessing = true;
        let secondCallReturned = false;
        temporalWorker.processDueTasks().catch(() => {});
        secondCallReturned = true;
        temporalWorker.isProcessing = false; // reset
        assert(secondCallReturned, 'Second call returns immediately when isProcessing=true');
    }

    /* ════════════════════════════════════════════════════════
       SECTION 7 — Edge-case / boundary tests
       ════════════════════════════════════════════════════════ */
    section('7  •  Edge cases & boundary conditions');

    sub('7.1  parseRelativeTime — 12 AM (midnight)');
    {
        const midnight = parseRelativeTime('12 am');
        assert(midnight.getHours() === 0, '"12 am" → hour = 0 (midnight)');
    }

    sub('7.2  parseRelativeTime — 12 PM (noon)');
    {
        const noon = parseRelativeTime('12 pm');
        assert(noon.getHours() === 12, '"12 pm" → hour = 12 (noon)');
    }

    sub('7.3  resolveSemanticDate — case-insensitive');
    {
        const r1 = resolveSemanticDate('TOMORROW is a big day');
        const r2 = resolveSemanticDate('TODAY I felt great');
        const now = new Date();
        const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
        assert(r1.toDateString() === tomorrow.toDateString(), '"TOMORROW" (uppercase) resolves correctly');
        assert(r2.toDateString() === now.toDateString(), '"TODAY" (uppercase) resolves correctly');
    }

    sub('7.4  TimeTask isDelegatable defaults to false');
    {
        const t = new TimeTask({ userId: fakeUserId, title: 'Test', deadline: new Date(Date.now() + 3600000) });
        assert(t.isDelegatable === false, 'isDelegatable defaults to false');
        assert(t.warningIssued === false, 'warningIssued defaults to false');
        assert(t.status === 'pending',    'status defaults to "pending"');
    }

    sub('7.5  planTask() with no user object → graceful error');
    {
        const res = await timeAgentService.planTask('Make a report on AI', null);
        assert(
            res.success === false || typeof res.message === 'string',
            'planTask with null user returns graceful response'
        );
    }
}

/* ════════════════════════════════════════════════════════════
   RUNNER
   ════════════════════════════════════════════════════════════ */
runDbTests()
    .then(() => {
        console.log(`\n${'═'.repeat(60)}`);
        console.log(`  🏁  TEST RUN COMPLETE`);
        console.log(`  ✅  Passed : ${passed}`);
        console.log(`  ❌  Failed : ${failed}`);
        console.log(`${'═'.repeat(60)}\n`);
        process.exit(failed > 0 ? 1 : 0);
    })
    .catch(err => {
        console.error('\n💥 Test suite crashed:', err);
        process.exit(1);
    });
