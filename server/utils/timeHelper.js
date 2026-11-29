/**
 * Time Helper Utility
 * Provides centralized temporal context for AI agents.
 */

const getTemporalContext = () => {
    const now = new Date();

    // Format options for a rich human-readable string
    const options = {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZoneName: 'short'
    };

    const humanReadable = now.toLocaleString('en-US', options);
    const localIsoDate = now.toLocaleDateString('en-CA'); // 'en-CA' gives YYYY-MM-DD format
    const dayOfWeek = now.toLocaleDateString('en-US', { weekday: 'long' });

    // Calculate relative dates for better grounding
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 1);

    return `
[TEMPORAL_CONTEXT]
Current Time (UTC): ${now.toUTCString()}
Today's Date: ${localIsoDate} (${dayOfWeek})
User's Local Suggestion: ${humanReadable}
Yesterday was: ${yesterday.toLocaleDateString('en-CA')}
Tomorrow is: ${tomorrow.toLocaleDateString('en-CA')}
Month: ${now.toLocaleString('en-US', { month: 'long' })}
Year: ${now.getFullYear()}

CRITICAL: If the user says "now" or "immediately", set deadline to "now".
`.trim();
};

/**
 * Resolves a semantic date from a reference string
 * (Simplified version of what the LLM will actually do, 
 * but useful for deterministic checks)
 */
const resolveSemanticDate = (text) => {
    const now = new Date();
    const lower = text.toLowerCase();

    if (lower.includes('today')) return now;
    if (lower.includes('yesterday')) {
        const d = new Date(now);
        d.setDate(now.getDate() - 1);
        return d;
    }
    if (lower.includes('tomorrow')) {
        const d = new Date(now);
        d.setDate(now.getDate() + 1);
        return d;
    }
    return now;
};

/**
 * Parses time strings like "10 seconds", "1 minute", "2pm", "14:00"
 * Returns a Date object for the calculated time.
 */
const parseRelativeTime = (text) => {
    // [FIX] If the text is a valid parseable absolute date/time string, return it directly.
    // Otherwise, regex matching might intercept numeric ISO fields (e.g. HH:MM) and shift the date/time incorrectly.
    if (text && (text.includes('-') || text.includes('/')) && !isNaN(Date.parse(text))) {
        return new Date(text);
    }

    const now = new Date();
    const lower = text.toLowerCase().trim();

    // 0. Handle "now" or "immediate"
    if (lower === 'now' || lower === 'immediate' || lower === 'asap') {
        return now;
    }

    // 1. Handle explicit relative durations first (e.g. "after 3 minutes", "in 5 mins", "3 mins")
    const explicitRelMatch = lower.match(/(?:\b(?:in|after)\s+)?(\d+)\s*(sec(?:ond)?s?|s|min(?:ute)?s?|m|hours?|hrs?|h|days?|d)\b/);
    if (explicitRelMatch && (lower.includes('in ') || lower.includes('after ') || lower.includes('min') || lower.includes('sec') || lower.includes('hour') || !lower.includes(':'))) {
        const value = parseInt(explicitRelMatch[1], 10);
        const unit = explicitRelMatch[2];
        const target = new Date(now);
        if (unit.startsWith('s')) target.setSeconds(now.getSeconds() + value);
        else if (unit.startsWith('m')) target.setMinutes(now.getMinutes() + value);
        else if (unit.startsWith('h')) target.setHours(now.getHours() + value);
        else if (unit.startsWith('d')) target.setDate(now.getDate() + value);
        return target;
    }

    // 2. Handle "X am/pm" or "at X am/pm"
    const amPmMatch = lower.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/);
    if (amPmMatch) {
        const target = new Date(now);
        let hours = parseInt(amPmMatch[1], 10);
        const minutes = amPmMatch[2] ? parseInt(amPmMatch[2], 10) : 0;
        const ampm = amPmMatch[3];

        if (ampm === 'pm' && hours < 12) hours += 12;
        if (ampm === 'am' && hours === 12) hours = 0;

        target.setHours(hours, minutes, 0, 0);

        // If the time is in the past for today, assume tomorrow
        if (target < now && (lower.includes('tomorrow') || !lower.includes('today'))) {
            target.setDate(now.getDate() + 1);
        }
        return target;
    }

    // 3. Handle HH:MM (smart 12h/24h inference if no am/pm is given)
    const timeMatch = lower.match(/(\d{1,2}):(\d{2})/);
    if (timeMatch) {
        const rawHours = parseInt(timeMatch[1], 10);
        const minutes = parseInt(timeMatch[2], 10);
        const target = new Date(now);
        target.setHours(rawHours, minutes, 0, 0);

        // If user typed "7:51" in the evening (without am/pm) and 07:51 is past but 19:51 is upcoming today, use 19:51
        if (target < now && rawHours >= 1 && rawHours <= 11) {
            const pmTarget = new Date(now);
            pmTarget.setHours(rawHours + 12, minutes, 0, 0);
            if (pmTarget >= now) {
                return pmTarget;
            }
        }
        if (target < now) target.setDate(now.getDate() + 1);
        return target;
    }

    // 4. Fallback Relative "X mins", "X secs"
    const relMatch = lower.match(/(\d+)\s*(sec|s|min|m|hour|h|day|d)/);
    if (relMatch) {
        const value = parseInt(relMatch[1]);
        const unit = relMatch[2];
        const target = new Date(now);
        if (unit.startsWith('s')) target.setSeconds(now.getSeconds() + value);
        else if (unit.startsWith('m')) target.setMinutes(now.getMinutes() + value);
        else if (unit.startsWith('h')) target.setHours(now.getHours() + value);
        else if (unit.startsWith('d')) target.setDate(now.getDate() + value);
        return target;
    }

    return now;
};

/**
 * Intent-aware temporal scheduler:
 * - "within X min", "in next X min", "before X min", "by <time>", or "in X min" (completion deadline)
 *   -> subtracts an execution buffer so the workflow finishes BEFORE the user's deadline
 *      (e.g., "in next 5 min" / "within 5 min" => timer set to 3 min, leaving 2 min to execute).
 * - "after X min", "at <time>" (delayed start)
 *   -> waits the full requested duration / until the exact clock time (0 buffer).
 */
const computeSmartExecutionTime = (prompt = "", rawDeadlineStr = "") => {
    const lowerPrompt = String(prompt || "").toLowerCase();
    const targetTime = parseRelativeTime(rawDeadlineStr || prompt);
    const nowMs = Date.now();
    const windowMs = targetTime.getTime() - nowMs;

    if (windowMs <= 0) {
        return { scheduledAt: new Date(nowMs), deadlineAt: targetTime, mode: "immediate", bufferMinutes: 0 };
    }

    // Delayed-start phrases: user explicitly wants execution to START after X or at exact time
    const isDelayedStart =
        /\bafter\s+\d+\s*(sec|s|min|m|hour|hr|h|day|d)/i.test(lowerPrompt) ||
        (/\bat\s+\d{1,2}(:\d{2})?\s*(am|pm)?\b/i.test(lowerPrompt) && !/\b(within|before|by|until|in\s+(?:the\s+)?next)\b/i.test(lowerPrompt));

    // Deadline/completion-window phrases: user wants it DONE within/before X
    const isDeadlineWindow =
        !isDelayedStart &&
        (/\b(within|before|by|until)\b/i.test(lowerPrompt) ||
            /\bin\s+(?:the\s+)?next\s+\d+/i.test(lowerPrompt) ||
            /\bin\s+\d+\s*(sec|s|min|m|hour|hr|h)\b/i.test(lowerPrompt));

    if (!isDeadlineWindow) {
        return { scheduledAt: targetTime, deadlineAt: targetTime, mode: "delayed_start", bufferMinutes: 0 };
    }

    // Too short to schedule: execute immediately so we don't miss the deadline
    if (windowMs <= 90 * 1000) {
        return { scheduledAt: new Date(nowMs), deadlineAt: targetTime, mode: "immediate_deadline", bufferMinutes: Math.round(windowMs / 60000) };
    }

    // Proportional execution buffer:
    // For <= 12 min (e.g. 5 min -> 40% = 2 min buffer -> triggers at 3 min!)
    // For > 12 min -> 20% capped between 5 and 15 min
    let bufferMs;
    if (windowMs <= 12 * 60 * 1000) {
        bufferMs = Math.max(90 * 1000, Math.round(windowMs * 0.4));
    } else {
        bufferMs = Math.min(15 * 60 * 1000, Math.max(5 * 60 * 1000, Math.round(windowMs * 0.2)));
    }

    const scheduledMs = Math.max(nowMs, targetTime.getTime() - bufferMs);
    return {
        scheduledAt: new Date(scheduledMs),
        deadlineAt: targetTime,
        mode: "deadline_buffered",
        bufferMinutes: Math.round(bufferMs / 60000)
    };
};

module.exports = {
    getTemporalContext,
    resolveSemanticDate,
    parseRelativeTime,
    computeSmartExecutionTime
};
