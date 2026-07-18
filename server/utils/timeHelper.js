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
    
    // 1. Handle "X am/pm" or "at X am/pm"
    const amPmMatch = lower.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/);
    if (amPmMatch) {
        const target = new Date(now);
        let hours = parseInt(amPmMatch[1]);
        const minutes = amPmMatch[2] ? parseInt(amPmMatch[2]) : 0;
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

    // 2. Handle HH:MM (24-hour)
    const timeMatch = lower.match(/(\d{1,2}):(\d{2})/);
    if (timeMatch) {
        const target = new Date(now);
        target.setHours(parseInt(timeMatch[1]), parseInt(timeMatch[2]), 0, 0);
        if (target < now) target.setDate(now.getDate() + 1);
        return target;
    }

    // 3. Handle Relative "X mins", "X secs"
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

module.exports = {
    getTemporalContext,
    resolveSemanticDate,
    parseRelativeTime
};
