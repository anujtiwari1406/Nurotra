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

/**
 * Selects a balanced, well-spaced subset of section/slide indices that should receive an image
 * in Word/Report documents:
 * - Targets 1 overview image (section 0 if eligible) + 1 every `minSpacing` sections, capped at `maxImages` (default 4).
 * - Skips sections that already contain a table or chart/graph.
 * - Never places images on consecutive sections.
 * - Prefers sections that explicitly have an image query or image URL/block.
 */
function selectBalancedImageIndices(items, options = {}) {
    const selected = new Set();
    if (!Array.isArray(items) || items.length === 0) return selected;

    const maxImages = options.maxImages ?? 4;
    const minSpacing = options.minSpacing ?? 3;
    const targetMax = Math.min(maxImages, Math.max(1, Math.ceil(items.length / minSpacing)));

    const hasTableOrChart = (item) => {
        if (!item) return false;
        if (item.table && item.table.headers && item.table.rows) return true;
        if (Array.isArray(item.blocks)) {
            return item.blocks.some(b => ['table', 'formula_table', 'chart', 'graph'].includes(b.type));
        }
        return false;
    };

    const hasExplicitImage = (item) => {
        if (!item) return false;
        if (item.image_query || item.imageQuery) return true;
        if (item.image_url && !item.image_url.includes('example.com') && !item.image_url.includes('loremflickr')) return true;
        if (Array.isArray(item.blocks)) {
            return item.blocks.some(b => b.type === 'image' && b.url && !b.url.includes('example.com'));
        }
        return false;
    };

    const isTrailingMetaSection = (item, idx) => {
        if (idx === 0) return false;
        const title = String(item?.heading || item?.title || '').trim();
        return /^(conclusion|summary|references|appendix|bibliography)\b/i.test(title);
    };

    // Pass 1: Walk sections respecting minSpacing, skipping table/chart and trailing meta sections
    let lastSelectedIdx = -1;
    for (let i = 0; i < items.length && selected.size < targetMax; i++) {
        if (lastSelectedIdx !== -1 && (i - lastSelectedIdx) < minSpacing) continue;
        const item = items[i];
        if (hasTableOrChart(item) || isTrailingMetaSection(item, i)) continue;

        // For index 0 (overview) or sections with an explicit image hint, select immediately
        if (i === 0 || hasExplicitImage(item)) {
            selected.add(i);
            lastSelectedIdx = i;
        }
    }

    // Pass 2: If fewer than targetMax were selected (e.g., LLM omitted image_query on spaced sections),
    // fill remaining slots with eligible spaced sections that don't have tables/charts.
    if (selected.size < targetMax) {
        for (let i = 0; i < items.length && selected.size < targetMax; i++) {
            if (selected.has(i)) continue;
            const item = items[i];
            if (hasTableOrChart(item) || isTrailingMetaSection(item, i)) continue;
            const tooClose = Array.from(selected).some(selIdx => Math.abs(i - selIdx) < minSpacing);
            if (!tooClose) {
                selected.add(i);
            }
        }
    }

    return selected;
}

module.exports = { resolveVisual, fetchPhotoVisual, selectBalancedImageIndices };
