/**
 * Nurotra Access Control — Domain Filter
 *
 * EMAIL RESTRICTION HAS BEEN REMOVED.
 * We no longer gate on email domain (gmail, yahoo, etc.).
 * Access is now controlled by ROLE/PROFESSION at the onboarding gate.
 *
 * This file is kept for:
 *   - Explicit individual bans (USER_BLACKLIST)
 *   - Team whitelist (kept for reference, no longer used for domain gating)
 */


const USER_BLACKLIST = [
    "ashishsingh@galgotiasuniversity.edu.in"
];

/**
 * Checks if an email is explicitly banned.
 * Returns false (banned) only if the email is in USER_BLACKLIST.
 * All other emails are allowed.
 *
 * @param {string} email
 * @returns {boolean} true if allowed, false if banned
 */
const isDomainAllowed = (email) => {
    if (!email) return false;
    const normalizedEmail = email.toLowerCase().trim();
    // Explicit individual ban
    if (USER_BLACKLIST.includes(normalizedEmail)) {
        return false;
    }
    // Everyone else passes — role gate at onboarding handles the rest
    return true;
};

module.exports = {
    isDomainAllowed,
    USER_BLACKLIST
};
