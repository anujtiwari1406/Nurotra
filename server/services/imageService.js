const axios = require("axios");

// Keywords to determine if the query requires an academic/technical diagram
const diagramKeywords = [
    "diagram", "architecture", "lifecycle", "algorithm", 
    "model", "framework", "structure", "tree", "graph", 
    "sort", "search", "network", "normalization"
];

const determineImageType = (query) => {
    const lowerQuery = query.toLowerCase();
    const isDiagram = diagramKeywords.some(keyword => lowerQuery.includes(keyword));
    return isDiagram ? "diagram" : "photo";
};

const fetchFromWikimedia = async (query) => {
    try {
        const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query + ' diagram')}&gsrnamespace=6&prop=imageinfo&iiprop=url|extmetadata&format=json&gsrlimit=3`;
        const response = await axios.get(url, { headers: { 'User-Agent': 'Nurotra/1.0' } });
        const pages = response.data?.query?.pages;
        
        if (pages) {
            for (const pageId of Object.keys(pages)) {
                const imageInfo = pages[pageId]?.imageinfo?.[0];
                if (imageInfo && imageInfo.url) {
                    const ext = imageInfo.url.split('.').pop().toLowerCase();
                    if (['png', 'jpg', 'jpeg', 'gif'].includes(ext)) {
                        return {
                            url: imageInfo.url,
                            provider: 'Wikimedia Commons',
                            sourcePage: imageInfo.descriptionurl || 'https://commons.wikimedia.org',
                            license: imageInfo.extmetadata?.LicenseShortName?.value || 'Public Domain / Creative Commons'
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

const fetchFromBing = async (query) => {
    const apiKey = process.env.BING_IMAGE_API_KEY;
    if (!apiKey) return null;

    try {
        const url = `https://api.bing.microsoft.com/v7.0/images/search?q=${encodeURIComponent(query)}&count=3&safeSearch=Moderate`;
        const response = await axios.get(url, {
            headers: { 'Ocp-Apim-Subscription-Key': apiKey }
        });

        const results = response.data?.value;
        if (results && results.length > 0) {
            const firstResult = results[0];
            return {
                url: firstResult.contentUrl,
                provider: 'Bing Image Search',
                sourcePage: firstResult.hostPageUrl || '',
                license: 'Check source page for licensing'
            };
        }
        return null;
    } catch (error) {
        console.warn("[ImageService] Bing fetch failed:", error.message);
        return null;
    }
};

// Removed Google Images Scraper to ensure no unauthorized scraping

const fetchFromUnsplash = async (query) => {
    try {
        const accessKey = process.env.UNSPLASH_ACCESS_KEY;
        if (!accessKey) {
            return {
                url: `https://images.unsplash.com/photo-1542744173-8e7e53415bb0?q=80&w=1000&auto=format&fit=crop&sig=${encodeURIComponent(query)}`,
                provider: 'Unsplash (Fallback)',
                sourcePage: 'https://unsplash.com',
                license: 'Unsplash License'
            };
        }

        const response = await axios.get("https://api.unsplash.com/search/photos", {
            params: {
                query,
                per_page: 3,
                orientation: "landscape"
            },
            headers: {
                Authorization: `Client-ID ${accessKey}`
            }
        });

        if (response.data?.results?.length > 0) {
            const firstResult = response.data.results[0];
            return {
                url: firstResult.urls.regular,
                provider: 'Unsplash',
                sourcePage: firstResult.links.html,
                license: 'Unsplash License'
            };
        }

        return null;
    } catch (error) {
        console.warn("[ImageService] Unsplash fetch failed:", error.message);
        return null;
    }
};

/**
 * Intelligently selects and fetches an image based on the query content.
 * @param {string} query The search query.
 * @returns {Promise<{url: string, provider: string, sourcePage: string, license: string} | null>}
 */
const getIntelligentImage = async (query) => {
    if (!query) return null;

    const imageType = determineImageType(query);
    console.log(`[ImageService] Query: "${query}" -> Type: ${imageType}`);

    let result = null;

    if (imageType === 'diagram') {
        // Priority for diagrams: Wikimedia -> Bing -> Unsplash
        result = await fetchFromWikimedia(query);
        if (!result) result = await fetchFromBing(query);
        if (!result) result = await fetchFromUnsplash(query);
    } else {
        // Priority for photos: Unsplash -> Bing -> Wikimedia
        result = await fetchFromUnsplash(query);
        if (!result) result = await fetchFromBing(query);
        if (!result) result = await fetchFromWikimedia(query);
    }

    if (!result) {
        console.warn(`[ImageService] Exhausted all providers for query: "${query}"`);
    } else {
        console.log(`[ImageService] Successfully fetched from ${result.provider}`);
    }

    return result;
};

module.exports = {
    getIntelligentImage,
    fetchFromUnsplash,
    fetchFromWikimedia,
    fetchFromBing
};
