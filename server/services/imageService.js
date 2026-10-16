const axios = require("axios");

// Keywords to determine if the query requires an academic/technical diagram
const diagramKeywords = [
    "diagram", "architecture", "lifecycle", "algorithm", 
    "model", "framework", "structure", "tree", "graph", 
    "sort", "search", "network", "normalization", "flowchart",
    "schematic", "workflow", "process", "hierarchy", "roadmap", "pipeline"
];

/**
 * Strips noisy introductory text and extracts 2-4 strong topical keywords.
 * Prevents search failure caused by verbose section headings.
 */
const extractSearchKeywords = (query, fallback = "business technology") => {
    if (!query || typeof query !== 'string') return fallback;

    const raw = query
        .replace(/^(section|chapter|part|slide)\s*\d+[:.-]?\s*/gi, '')
        .replace(/\b(principle of|introduction to|overview of|definition of|key takeaway|why it matters|business logic|real company example|types of|functions of|basics of|importance of|a deep dive into|understanding|fundamentals of)\b/gi, '')
        .replace(/[^\w\s-]/g, ' ')
        .trim();

    const stopWords = new Set(['and', 'for', 'the', 'with', 'that', 'this', 'about', 'from', 'into', 'what', 'how', 'when', 'where', 'why', 'are', 'was', 'were', 'been', 'will', 'your', 'their']);
    const words = raw.split(/\s+/).filter(w => w.length > 2 && !stopWords.has(w.toLowerCase()));

    if (words.length > 0) {
        return words.slice(0, 4).join(' ');
    }
    return fallback;
};

const determineImageType = (query) => {
    if (!query) return "photo";
    const lowerQuery = String(query).toLowerCase();
    const isDiagram = diagramKeywords.some(keyword => lowerQuery.includes(keyword));
    return isDiagram ? "diagram" : "photo";
};

const fetchFromWikimedia = async (query, isDiagram = false, usedUrlsSet = new Set()) => {
    try {
        const searchTerm = isDiagram && !query.toLowerCase().includes("diagram") ? `${query} diagram` : query;
        const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(searchTerm)}&gsrnamespace=6&prop=imageinfo&iiprop=url|extmetadata&format=json&gsrlimit=6`;
        const response = await axios.get(url, { headers: { 'User-Agent': 'Nurotra/1.0 (Educational Doc Agent)' }, timeout: 7000 });
        const pages = response.data?.query?.pages;
        
        if (pages) {
            for (const pageId of Object.keys(pages)) {
                const imageInfo = pages[pageId]?.imageinfo?.[0];
                if (imageInfo && imageInfo.url) {
                    const ext = imageInfo.url.split('.').pop().toLowerCase();
                    if (['png', 'jpg', 'jpeg'].includes(ext) && !usedUrlsSet.has(imageInfo.url)) {
                        return {
                            url: imageInfo.url,
                            provider: 'Wikimedia Commons',
                            sourcePage: imageInfo.descriptionurl || 'https://commons.wikimedia.org',
                            license: imageInfo.extmetadata?.LicenseShortName?.value || 'Public Domain / Creative Commons',
                            isAI: false
                        };
                    }
                }
            }
        }
        return null;
    } catch (error) {
        console.warn("[ImageService] Wikimedia fetch failed:", error.message);
        return null;
    }
};

const fetchFromBing = async (query, usedUrlsSet = new Set()) => {
    const apiKey = process.env.BING_IMAGE_API_KEY;
    if (!apiKey) return null;

    try {
        const url = `https://api.bing.microsoft.com/v7.0/images/search?q=${encodeURIComponent(query)}&count=5&safeSearch=Moderate`;
        const response = await axios.get(url, {
            headers: { 'Ocp-Apim-Subscription-Key': apiKey },
            timeout: 7000
        });

        const results = response.data?.value;
        if (results && results.length > 0) {
            for (const result of results) {
                if (result.contentUrl && !usedUrlsSet.has(result.contentUrl)) {
                    return {
                        url: result.contentUrl,
                        provider: 'Bing Image Search',
                        sourcePage: result.hostPageUrl || '',
                        license: 'Bing Web Asset',
                        isAI: false
                    };
                }
            }
        }
        return null;
    } catch (error) {
        console.warn("[ImageService] Bing fetch failed:", error.message);
        return null;
    }
};

const fetchFromOpenverse = async (query, usedUrlsSet = new Set()) => {
    try {
        const openverseUrl = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=6`;
        const response = await axios.get(openverseUrl, {
            headers: { 'User-Agent': 'Nurotra/1.0 (Presentation & Report Engine)' },
            timeout: 7000
        });

        const results = response.data?.results;
        if (results && results.length > 0) {
            for (const item of results) {
                const imgUrl = item.url;
                if (imgUrl && !imgUrl.endsWith('.svg') && !imgUrl.endsWith('.gif') && !usedUrlsSet.has(imgUrl)) {
                    return {
                        url: imgUrl,
                        provider: 'Openverse',
                        sourcePage: item.foreign_landing_url || 'https://openverse.org',
                        license: item.license || 'Creative Commons',
                        isAI: false
                    };
                }
            }
        }
        return null;
    } catch (e) {
        console.warn("[ImageService] Openverse fetch error:", e.message);
        return null;
    }
};

const fetchFromUnsplash = async (query, usedUrlsSet = new Set()) => {
    try {
        const accessKey = process.env.UNSPLASH_ACCESS_KEY;
        if (!accessKey) {
            return null;
        }

        const response = await axios.get("https://api.unsplash.com/search/photos", {
            params: {
                query,
                per_page: 6,
                orientation: "landscape"
            },
            headers: {
                Authorization: `Client-ID ${accessKey}`
            },
            timeout: 7000
        });

        const results = response.data?.results;
        if (results && results.length > 0) {
            for (const result of results) {
                const imgUrl = result.urls?.regular || result.urls?.small;
                const baseId = imgUrl ? imgUrl.split('?')[0] : '';
                if (imgUrl && !usedUrlsSet.has(imgUrl) && (!baseId || !usedUrlsSet.has(baseId))) {
                    if (baseId) usedUrlsSet.add(baseId);
                    usedUrlsSet.add(imgUrl);
                    return {
                        url: imgUrl,
                        provider: 'Unsplash',
                        sourcePage: result.links?.html || 'https://unsplash.com',
                        license: `Photo by ${result.user?.name || 'Contributor'} on Unsplash`,
                        isAI: false
                    };
                }
            }
        }

        return null;
    } catch (error) {
        console.warn("[ImageService] Unsplash fetch failed:", error.message);
        return null;
    }
};

/**
 * High-precision AI image generator fallback.
 * Strictly used ONLY when all real web searches (Unsplash, Wikimedia, Bing, Openverse) return zero results.
 */
const generatePreciseAIImage = (cleanQuery, options = {}) => {
    const seed = Math.floor(Math.random() * 100000) + ((options.slideIndex || 0) * 31415);
    const contextTopic = options.topic ? `related to ${options.topic}` : "";
    const prompt = `Professional high-resolution authentic photography of ${cleanQuery} ${contextTopic}, realistic corporate and academic editorial photo, clean modern composition, natural cinematic lighting, 8k, highly detailed, sharp focus, no text, no words, no letters, no watermark, no distorted objects, no artificial look`;
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1200&height=675&nologo=true&seed=${seed}`;

    return {
        url,
        provider: 'Nurotra AI Visual (Precision Fallback)',
        sourcePage: 'https://pollinations.ai',
        license: 'Generated Visual Asset',
        caption: cleanQuery,
        isAI: true
    };
};

/**
 * Intelligently selects and fetches an image:
 * 1. Cleans noise from query.
 * 2. Cascades through real web sources (Unsplash -> Wikimedia -> Bing -> Openverse).
 * 3. Falls back to precise, tightly-grounded AI generation only if no real image is found.
 * 
 * @param {string} query The raw search query or section title.
 * @param {Object} options Configuration { usedUrlsSet: Set, slideIndex: number, topic: string, sectionTitle: string }
 * @returns {Promise<{url: string, provider: string, sourcePage: string, license: string, isAI: boolean} | null>}
 */
const getIntelligentImage = async (query, options = {}) => {
    if (!query) return null;

    const usedUrlsSet = options.usedUrlsSet || new Set();
    const cleanQuery = extractSearchKeywords(query, options.topic || "business technology");
    const imageType = determineImageType(query + " " + (options.sectionTitle || ""));

    console.log(`[ImageService] Sourcing image for "${query}" -> Clean Query: "${cleanQuery}" (Type: ${imageType})`);

    let result = null;

    if (imageType === 'diagram') {
        // Priority for technical diagrams & schemas:
        // 1. Wikimedia Commons (educational diagrams, architectures, flowcharts)
        result = await fetchFromWikimedia(cleanQuery, true, usedUrlsSet);
        // 2. Bing Image Search (if key provided)
        if (!result) result = await fetchFromBing(`${cleanQuery} diagram`, usedUrlsSet);
        // 3. Unsplash
        if (!result) result = await fetchFromUnsplash(cleanQuery, usedUrlsSet);
        // 4. Openverse
        if (!result) result = await fetchFromOpenverse(`${cleanQuery} diagram`, usedUrlsSet);
    } else {
        // Priority for real-world photos & concepts:
        // 1. Unsplash (Primary high-res stock photography)
        result = await fetchFromUnsplash(cleanQuery, usedUrlsSet);
        // 2. Wikimedia Commons
        if (!result) result = await fetchFromWikimedia(cleanQuery, false, usedUrlsSet);
        // 3. Bing Image Search
        if (!result) result = await fetchFromBing(cleanQuery, usedUrlsSet);
        // 4. Openverse
        if (!result) result = await fetchFromOpenverse(cleanQuery, usedUrlsSet);
    }

    // 5. IF NO REAL IMAGE FOUND: Precise AI Fallback
    if (!result) {
        console.log(`[ImageService] No web search matches found for "${cleanQuery}". Generating precise AI fallback.`);
        result = generatePreciseAIImage(cleanQuery, options);
    } else {
        console.log(`[ImageService] Successfully found real web image via ${result.provider} for "${cleanQuery}"`);
    }

    if (result && result.url) {
        usedUrlsSet.add(result.url);
    }

    return result;
};

module.exports = {
    getIntelligentImage,
    extractSearchKeywords,
    determineImageType,
    fetchFromUnsplash,
    fetchFromWikimedia,
    fetchFromBing,
    fetchFromOpenverse,
    generatePreciseAIImage
};
