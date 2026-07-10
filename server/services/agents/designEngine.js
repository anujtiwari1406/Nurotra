/**
 * Agent 6 — Design Intelligence Engine
 * Maps content to layouts, selects visual assets, and hydrates images from Unsplash.
 */
const { searchImageFromUnsplash } = require("../aiService");

const ICON_MAPPING = {
    "ai": "mdi:robot",
    "finance": "mdi:chart-line",
    "healthcare": "mdi:medical-bag",
    "education": "mdi:school",
    "cloud": "mdi:cloud",
    "data": "mdi:database",
    "startup": "mdi:rocket-launch",
    "strategy": "mdi:lightbulb-on"
};

const LAYOUTS = [
    "text_image",
    "image_text",
    "two_column",
    "grid_cards",
    "icon_cards",
    "timeline",
    "chart_layout",
    "hero"
];

const selectDesign = (slideContent) => {
    let layout = "two_column";

    const bullets = slideContent.bullets || [];
    const title = slideContent.title || "";

    if (bullets.length > 5) layout = "grid_cards";
    if (title.toLowerCase().includes("process") || title.toLowerCase().includes("workflow")) layout = "timeline";
    if (bullets.some(b => b.includes("%") || b.match(/\d+/))) layout = "chart_layout";

    if (Math.random() > 0.7) {
        layout = LAYOUTS[Math.floor(Math.random() * LAYOUTS.length)];
    }

    return {
        layout,
        icon: ICON_MAPPING[slideContent.icon_key] || "mdi:circle-medium",
        image_query: slideContent.image_query
    };
};

const processDesign = (generatedSlides) => {
    if (!Array.isArray(generatedSlides)) return [];
    return generatedSlides.map(slide => ({
        ...slide,
        design: selectDesign(slide)
    }));
};

/**
 * Simplifies a complex query into 2-3 high-relevance keywords
 * that are more likely to return results on stock photo APIs.
 */
const simplifyQuery = (query) => {
    if (!query) return null;
    // Remove common filler/generic words
    const stopWords = new Set([
        'the', 'a', 'an', 'of', 'in', 'on', 'for', 'and', 'or', 'to', 'with',
        'its', 'their', 'this', 'that', 'from', 'by', 'as', 'is', 'are', 'was',
        'professional', 'report', 'project', 'create', 'document', 'overview',
        'introduction', 'conclusion', 'summary', 'analysis', 'detailed', 'comprehensive'
    ]);
    const words = query.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(w => !stopWords.has(w) && w.length > 2);
    // Return the first 2-3 meaningful words
    return words.slice(0, 3).join(' ') || query.split(' ').slice(0, 2).join(' ');
};

/**
 * VISUAL HYDRATION ENGINE
 * Resolves `image_query` on each slide to a real Unsplash image URL.
 * Uses a deduplication set to guarantee every section gets a UNIQUE image.
 * Implements a multi-tier fallback strategy:
 *   1. Try the original image_query
 *   2. Try a simplified version (2-3 core keywords)
 *   3. Try just the section title
 *   4. Skip gracefully (no crash)
 */
const hydrateVisuals = async (slides, intentData = {}) => {
    if (!Array.isArray(slides) || slides.length === 0) return slides;

    console.log(`[DesignEngine] Hydrating visuals for ${slides.length} sections...`);
    const isAcademic = !!intentData.academic_level;
    const academicContext = isAcademic ? (intentData.subject_domain || intentData.topic || "") : "";

    const usedUrls = new Set();
    const hydrated = [];

    for (const slide of slides) {
        // [NEW] Respect structural visual routing
        if (slide.visual && slide.visual.type && slide.visual.type !== 'illustration') {
            console.log(`[DesignEngine] Skipping hydration for "${slide.title}" (visual type: ${slide.visual.type})`);
            hydrated.push(slide);
            continue;
        }

        const rawQuery = slide.image_query || slide.design?.image_query;
        const titleQuery = slide.title;

        // Build a prioritized list of queries to try
        const queries = [];
        if (rawQuery) {
            queries.push(isAcademic ? `${rawQuery} ${academicContext}`.trim() : rawQuery);
            const simplified = simplifyQuery(rawQuery);
            if (simplified && simplified !== rawQuery) queries.push(isAcademic ? `${simplified} ${academicContext}`.trim() : simplified);
        }
        if (titleQuery) {
            const simplifiedTitle = simplifyQuery(titleQuery);
            if (simplifiedTitle) queries.push(isAcademic ? `${simplifiedTitle} ${academicContext}`.trim() : simplifiedTitle);
        }
        
        // Final Global Fallback
        queries.push(isAcademic ? `academic education ${academicContext}`.trim() : "business professional");

        let imageUrl = null;

        // Try each query in order until one succeeds
        for (const query of queries) {
            try {
                imageUrl = await searchImageFromUnsplash(query, usedUrls);
                if (imageUrl) {
                    usedUrls.add(imageUrl);
                    console.log(`[DesignEngine] ✅ Image sourced for "${query}" (${usedUrls.size} unique)`);
                    break;
                }
            } catch (err) {
                console.warn(`[DesignEngine] ⚠️ Query "${query}" failed:`, err.message);
            }
        }

        if (imageUrl) {
            hydrated.push({ ...slide, image_url: imageUrl });
        } else {
            console.warn(`[DesignEngine] ❌ All queries failed for section: "${titleQuery}"`);
            hydrated.push(slide);
        }
    }

    const successCount = hydrated.filter(s => s.image_url).length;
    const uniqueCount = usedUrls.size;
    console.log(`[DesignEngine] Visual hydration complete: ${successCount}/${slides.length} images sourced (${uniqueCount} unique).`);

    return hydrated;
};

module.exports = { processDesign, hydrateVisuals, ICON_MAPPING };
