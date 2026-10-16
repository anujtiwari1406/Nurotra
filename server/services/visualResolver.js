/**
 * visualResolver.js
 * Decides whether to generate an SVG chart, pass raw data for native charting, or fetch a photo from Unsplash.
 */

const generateDiagramSVG = require('./diagramGenerators');
const safeFetch = globalThis.fetch || require('node-fetch');
const UNSPLASH_KEY = process.env.UNSPLASH_ACCESS_KEY;

const imageService = require('./imageService');

function extractSearchKeywords(query, fallbackTitle) {
    return imageService.extractSearchKeywords(query, fallbackTitle);
}

async function fetchPhotoVisual(query, usedUrlsSet = new Set(), slideIndex = 0) {
    const result = await imageService.getIntelligentImage(query, {
        usedUrlsSet,
        slideIndex
    });

    if (result && result.url) {
        return {
            type: 'photo',
            url: result.url,
            credit: result.license || result.provider || 'Visual Asset',
            isAI: result.isAI
        };
    }
    return null;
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

    const query = visual.photo_query || visual.query || visual.imageQuery || visual.image_query || visual.searchTopic || null;
    if (visual.category === 'photo' || visual.needed || query) {
        const effectiveQuery = query || "educational diagram concept";
        return await fetchPhotoVisual(effectiveQuery, usedUrlsSet, slideIndex);
    }

    return null;
}

module.exports = { resolveVisual, fetchPhotoVisual };
