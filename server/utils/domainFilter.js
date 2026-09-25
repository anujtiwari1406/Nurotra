/**
 * Nurotra Exclusivity Domain Filter
 */

const TEAM_WHITELIST = [
    "nurotra435@gmail.com",
    "avantchoudhary341@gmail.com",
    "officialpzbeast@gmail.com",
    "mu2889128@gmail.com",
    "kruby8723@gmail.com",
    "navk59322@gmail.com",
    "novastudio17839@gmail.com",
    "pulse9822@gmail.com",
    "glow5448@gmail.com",
    "urbannest154@gmail.com",
    "tanuj1284@gmail.com",
    "a9811276227@gmail.com",
    "sksinghktr@gmail.com",
    "shobha4july@gmail.com",
    "vincy290311@gmail.com",
    "ananyadwivedi961@gmail.com",
    "guddiaka1981@gmail.com",
    "anik43462@gmail.com" , 

    "shefalikhare13@gmail.com"
];

const FREEMAIL_BLACKLIST = [
    "gmail.com",
    "yahoo.com",
    "yahoo.co.in",
    "hotmail.com",
    "outlook.com",
    "live.com",
    "aol.com",
    "icloud.com",
    "protonmail.com",
    "mail.com",
    "zoho.com",
    "yandex.com"
];

const USER_BLACKLIST = [
    "ashishsingh@galgotiasuniversity.edu.in"
];

/**
 * Checks if an email is allowed to sign up.
 * 
 * @param {string} email 
 * @returns {boolean} true if allowed, false if waitlisted
 */
const isDomainAllowed = (email) => {
    if (!email) return false;

    const normalizedEmail = email.toLowerCase().trim();

    // 0. Explicit Individual Blacklist (Bans)
    if (USER_BLACKLIST.includes(normalizedEmail)) {
        return false;
    }

    // 1. Check Team Whitelist first (Bypass)
    if (TEAM_WHITELIST.includes(normalizedEmail)) {
        return true;
    }

    // 2. Extract domain
    const parts = normalizedEmail.split("@");
    if (parts.length !== 2) return false;
    const domain = parts[1];

    // 3. Check Blacklist
    if (FREEMAIL_BLACKLIST.includes(domain)) {
        return false; // Waitlisted
    }

    // 4. Allowed (Custom domains, .edu, corporate, etc.)
    return true;
};

module.exports = {
    isDomainAllowed,
    TEAM_WHITELIST,
    FREEMAIL_BLACKLIST,
    USER_BLACKLIST
};
