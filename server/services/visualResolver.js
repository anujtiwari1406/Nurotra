/**
 * visualResolver.js
 * Decides whether to generate an SVG chart, pass raw data for native charting, or fetch a photo from Unsplash.
 */

const generateDiagramSVG = require('./diagramGenerators');
const safeFetch = globalThis.fetch || require('node-fetch');
const UNSPLASH_KEY = process.env.UNSPLASH_ACCESS_KEY;

function extractSearchKeywords(query, fallbackTitle) {
    const raw = String(query || fallbackTitle || "educational concept")
        .toLowerCase()
        .replace(/\b(principle of|introduction to|overview of|definition of|key takeaway|why it matters|business logic|real company example|types of|functions of|basics of|importance of)\b/gi, '')
        .replace(/\b(definition|overview|introduction|key takeaway|why it matters|business logic|real company example|importance)\b/gi, '')
        .replace(/[^\w\s]/g, ' ')
        .trim();

    const words = raw.split(/\s+/).filter(w => w.length > 2 && !['and', 'for', 'the', 'with', 'that', 'this', 'about', 'from'].includes(w));
    if (words.length > 0) {
        return words.slice(0, 3).join(' ');
    }
    return "business technology";
}

async function fetchPhotoVisual(query, usedUrlsSet = new Set(), slideIndex = 0) {
    const rawQuery = String(query || "educational concept");
    const cleanTerm = extractSearchKeywords(rawQuery);

    // 1. Unsplash API (If Access Key Provided)
    if (UNSPLASH_KEY) {
        try {
            const res = await safeFetch(
                `https://api.unsplash.com/search/photos?query=${encodeURIComponent(cleanTerm)}&per_page=5`,
                { headers: { Authorization: `Client-ID ${UNSPLASH_KEY}` } }
            );
            const data = await res.json();
            if (data.results && data.results.length > 0) {
                for (const item of data.results) {
                    const imgUrl = item.urls?.regular;
                    if (imgUrl && !usedUrlsSet.has(imgUrl)) {
                        usedUrlsSet.add(imgUrl);
                        return {
                            type: 'photo',
                            url: imgUrl,
                            credit: `Photo by ${item.user?.name || 'Contributor'} on Unsplash`,
                        };
                    }
                }
            }
        } catch (err) {
            console.error('Unsplash fetch failed:', err.message);
        }
    }

    // 2. Openverse Real Stock Photo Engine (Primary HD Stock Photos, No Watermarks)
    try {
        const openverseUrl = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(cleanTerm)}&page_size=10`;
        const ovRes = await safeFetch(openverseUrl, {
            headers: { 'User-Agent': 'Nurotra/1.0 (Presentation Engine)' }
        });
        if (ovRes.ok) {
            const ovData = await ovRes.json();
            if (ovData.results && ovData.results.length > 0) {
                for (const item of ovData.results) {
                    const imgUrl = item.url;
                    if (imgUrl && !imgUrl.endsWith('.svg') && !imgUrl.endsWith('.gif') && !usedUrlsSet.has(imgUrl)) {
                        usedUrlsSet.add(imgUrl);
                        return {
                            type: 'photo',
                            url: imgUrl,
                            credit: `Photo by ${item.creator || 'Contributor'} via Openverse`
                        };
                    }
                }
            }
        }
    } catch (e) {
        console.error('Openverse fetch error:', e.message);
    }

    // 3. Wikimedia Educational Diagram & Figure Engine
    try {
        const wikiUrl = `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url&generator=search&gsrsearch=${encodeURIComponent(cleanTerm + ' diagram')}&gsrlimit=8`;
        const wikiRes = await safeFetch(wikiUrl, {
            headers: { 'User-Agent': 'NurotraPresentationApp/1.0' }
        });
        if (wikiRes.ok) {
            const wikiData = await wikiRes.json();
            const pages = wikiData.query?.pages || {};
            for (const key in pages) {
                const info = pages[key]?.imageinfo?.[0];
                const imgUrl = info?.url;
                if (imgUrl && (imgUrl.endsWith('.jpg') || imgUrl.endsWith('.png') || imgUrl.endsWith('.jpeg')) && !usedUrlsSet.has(imgUrl)) {
                    usedUrlsSet.add(imgUrl);
                    return {
                        type: 'photo',
                        url: imgUrl,
                        credit: 'Wikimedia Educational Library'
                    };
                }
            }
        }
    } catch (e) {}

    // 4. Photorealistic AI Engine Fallback (Strict No-Text Prompt & Slide-Unique Seed)
    const seed = Math.floor(Math.random() * 100000) + (slideIndex * 31415);
    const noTextPrompt = `Photorealistic high resolution stock photo of ${cleanTerm}, sharp focus, modern clean background, corporate photography, 8k, no text, no words, no letters, no logos, no handwriting`;
    const pollinationsUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(noTextPrompt)}?width=800&height=500&nologo=true&seed=${seed}`;

    usedUrlsSet.add(pollinationsUrl);
    return {
        type: 'photo',
        url: pollinationsUrl,
        credit: 'Generated via Nurotra AI Visual Engine'
    };
}

async function resolveVisual(visual, usedUrlsSet = new Set(), slideIndex = 0) {
    if (!visual) return null;

    if (visual.category === 'diagram') {
        return {
            type: 'diagram',
            subtype: visual.subtype,
            data: visual.diagram_data,
        };
    }

    if (visual.category === 'photo' || visual.photo_query || visual.needed) {
        const query = visual.photo_query || visual.query || "educational diagram concept";
        return await fetchPhotoVisual(query, usedUrlsSet, slideIndex);
    }

    return null;
}

module.exports = { resolveVisual, fetchPhotoVisual };
