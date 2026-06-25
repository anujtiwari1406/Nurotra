/**
 * visualResolver.js
 * Decides whether to generate an SVG chart, pass raw data for native charting, or fetch a photo from Unsplash.
 */

const generateDiagramSVG = require('./diagramGenerators');
const fetch = require('node-fetch'); // Ensure node-fetch is available if using Node < 18
const UNSPLASH_KEY = process.env.UNSPLASH_ACCESS_KEY;

async function fetchUnsplashImage(query) {
    if (!UNSPLASH_KEY) {
        console.warn('Unsplash key missing, skipping photo fetch.');
        return null;
    }
    
    try {
        const res = await fetch(
            `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&per_page=1`,
            { headers: { Authorization: `Client-ID ${UNSPLASH_KEY}` } }
        );
        const data = await res.json();
        if (!data.results || data.results.length === 0) return null; // no match -> no image, never force a wrong one
        
        return {
            type: 'photo',
            url: data.results[0].urls.regular,
            credit: `Photo by ${data.results[0].user.name} on Unsplash`,
        };
    } catch (err) {
        console.error('Unsplash fetch failed:', err);
        return null; // fail closed to no image, never fall back to scraping
    }
}

async function resolveVisual(visual) {
    if (!visual || !visual.needed) return null;

    if (visual.category === 'diagram') {
        // Route to local generator or native instruction 
        return {
            type: 'diagram',
            subtype: visual.subtype,
            data: visual.diagram_data,
        };
    }

    if (visual.category === 'photo' && visual.photo_query) {
        return await fetchUnsplashImage(visual.photo_query);
    }

    return null;
}

module.exports = { resolveVisual };
