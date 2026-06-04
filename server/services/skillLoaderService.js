/**
 * Skill Loader Service
 * Reads the relevant .md skill file from /server/skills/ and caches it.
 * The LLM reads this before generating any document.
 */
const fs = require("fs");
const path = require("path");

// In-memory cache so we don't re-read from disk every time
const skillCache = new Map();

const SKILL_DIR = path.join(__dirname, "..", "skills");

const SKILL_MAP = {
    ppt: "pptx.md",
    pptx: "pptx.md",
    presentation: "pptx.md",
    doc: "docx.md",
    docx: "docx.md",
    word: "docx.md",
    report: "docx.md",
    excel: "xlsx.md",
    xlsx: "xlsx.md",
    spreadsheet: "xlsx.md"
};

/**
 * Get the skill content for a given output format.
 * @param {string} format - e.g. 'pptx', 'docx', 'xlsx', 'ppt', 'word', etc.
 * @returns {string} The full .md skill file content, or empty string if not found.
 */
const getSkill = (format) => {
    const normalizedFormat = (format || "").toLowerCase().trim();
    const skillFile = SKILL_MAP[normalizedFormat];

    if (!skillFile) {
        console.warn(`[SkillLoader] No skill file mapped for format: "${normalizedFormat}"`);
        return "";
    }

    // Return cached if available
    if (skillCache.has(skillFile)) {
        console.log(`[SkillLoader] Loaded ${skillFile} from cache`);
        return skillCache.get(skillFile);
    }

    // Read from disk
    const filePath = path.join(SKILL_DIR, skillFile);
    try {
        if (!fs.existsSync(filePath)) {
            console.warn(`[SkillLoader] Skill file not found: ${filePath}`);
            return "";
        }

        const content = fs.readFileSync(filePath, "utf-8");
        skillCache.set(skillFile, content);
        console.log(`[SkillLoader] Loaded ${skillFile} from disk (${content.length} chars)`);
        return content;
    } catch (err) {
        console.error(`[SkillLoader] Failed to read skill file ${filePath}:`, err.message);
        return "";
    }
};

/**
 * Clear the skill cache (useful if skill files are updated at runtime).
 */
const clearCache = () => {
    skillCache.clear();
    console.log("[SkillLoader] Cache cleared");
};

/**
 * List all available skill files.
 * @returns {string[]} Array of skill file names
 */
const listSkills = () => {
    try {
        if (!fs.existsSync(SKILL_DIR)) return [];
        return fs.readdirSync(SKILL_DIR).filter(f => f.endsWith(".md"));
    } catch (err) {
        console.error("[SkillLoader] Failed to list skills:", err.message);
        return [];
    }
};

module.exports = { getSkill, clearCache, listSkills };
