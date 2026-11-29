/**
 * cloudExportService.js
 * Same Word/Excel/PPT generation logic as localExportService,
 * but returns a Buffer in memory instead of writing to disk.
 */
const { S3Client, PutObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

const {
    Document, Packer, Paragraph, TextRun, HeadingLevel,
    AlignmentType, UnderlineType,
    Table, TableRow, TableCell, WidthType, BorderStyle,
    LevelFormat, convertInchesToTwip,
    Header, Footer, PageNumber, NumberFormat,
    PageBreak, ShadingType,
    ImageRun
} = require("docx");
const https = require("https");
const http = require("http");
const pptxgen = require("pptxgenjs");
const ExcelJS = require('exceljs');
const qrcode = require('qrcode');
const fs = require('fs');
const path = require('path');
const { resolveVisual, selectBalancedImageIndices } = require('./visualResolver');

/**
 * Robustly fetches an image and returns it as a Base64 string for embedding.
 * Fixes the "Red X" remote path issue in Node.js.
 */
const fetchImageAsBase64 = async (url) => {
    try {
        const response = await fetch(url);
        if (!response.ok) return null;
        const arrayBuffer = await response.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const contentType = response.headers.get('content-type') || 'image/jpeg';
        return `data:${contentType};base64,${buffer.toString('base64')}`;
    } catch (err) {
        console.error("Cloud Image Fetch Failure:", err.message);
        return null;
    }
};
// dashboardExportService is now required inside generateBuffer to avoid circular dependency
// const dashboardExportService = require('./dashboardExportService');

// ==========================================
// HELPERS
// ==========================================

const getLuminance = (hex) => {
    const rgb = hex.replace('#', '');
    const r = parseInt(rgb.substring(0, 2), 16);
    const g = parseInt(rgb.substring(2, 4), 16);
    const b = parseInt(rgb.substring(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};

const getContrastColor = (hex) => getLuminance(hex) > 0.6 ? '333333' : 'FFFFFF';

// Returns an array of TextRun objects with placeholders highlighted yellow
// Also applies inline bold/italic/underline styles to matching substrings
const parseTextWithPlaceholders = (text, style = {}) => {
    if (!text) return [new TextRun("")];

    const runs = [];
    const parts = String(text).split(/({{[^}]+}})/g);

    parts.forEach(part => {
        if (!part) return;

        const isPlaceholder = /^{{(.+)}}$/.test(part);

        if (isPlaceholder) {
            const innerText = part.replace(/^{{|}}$/g, '');
            // Skip known dynamic tokens that are handled separately
            if (['page_number', 'file_name'].includes(innerText)) {
                runs.push(new TextRun({ text: `[${innerText}]`, font: style.font || "Calibri", size: style.fontSize || 24 }));
                return;
            }
            runs.push(new TextRun({
                text: `[${innerText}]`,
                highlight: "yellow",
                bold: true,
                font: style.font || "Calibri",
                size: style.fontSize || 24,
            }));
        } else {
            const boldPhrases = style.bold || [];
            const italicPhrases = style.italic || [];
            const underlinePhrases = style.underline || [];

            if (boldPhrases.length === 0 && italicPhrases.length === 0 && underlinePhrases.length === 0) {
                runs.push(new TextRun({ text: part, font: style.font || "Calibri", size: style.fontSize || 24 }));
            } else {
                let remaining = part;
                while (remaining.length > 0) {
                    let earliestIdx = remaining.length;
                    let earliestPhrase = null;
                    let phraseStyles = {};

                    const allPhrases = [
                        ...boldPhrases.map(p => ({ text: p, bold: true })),
                        ...italicPhrases.map(p => ({ text: p, italics: true })),
                        ...underlinePhrases.map(p => ({ text: p, underline: { type: UnderlineType.SINGLE } }))
                    ];

                    for (const phrase of allPhrases) {
                        const idx = remaining.toLowerCase().indexOf(phrase.text.toLowerCase());
                        if (idx !== -1 && idx < earliestIdx) {
                            earliestIdx = idx;
                            earliestPhrase = phrase.text;
                            phraseStyles = { ...phraseStyles, ...phrase };
                            delete phraseStyles.text;
                        }
                    }

                    if (earliestPhrase === null) {
                        runs.push(new TextRun({ text: remaining, font: style.font || "Calibri", size: style.fontSize || 24 }));
                        break;
                    }

                    if (earliestIdx > 0) {
                        runs.push(new TextRun({ text: remaining.substring(0, earliestIdx), font: style.font || "Calibri", size: style.fontSize || 24 }));
                    }

                    const matchedText = remaining.substring(earliestIdx, earliestIdx + earliestPhrase.length);
                    runs.push(new TextRun({ text: matchedText, ...phraseStyles, font: style.font || "Calibri", size: style.fontSize || 24 }));
                    remaining = remaining.substring(earliestIdx + earliestPhrase.length);
                }
            }
        }
    });

    return runs.length > 0 ? runs : [new TextRun({ text: String(text), font: "Calibri", size: 24 })];
};

const axios = require("axios");

/**
 * Node.js image fetcher - gets Image Buffer and MIME type for ImageRun
 */
const fetchImageAsBuffer = async (url, retries = 2) => {
    for (let i = 0; i <= retries; i++) {
        try {
            if (!url) return null;
            const response = await axios.get(url, {
                responseType: 'arraybuffer',
                timeout: 15000,
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
                    'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8'
                }
            });
            const buffer = Buffer.from(response.data);
            const contentType = response.headers['content-type'] || 'image/jpeg';
            console.log(`[CloudExport] Fetched image: ${url.substring(0, 50)}... (${buffer.length} bytes, ${contentType})`);
            return { buffer, contentType };
        } catch (error) {
            console.error(`[CloudExport] Image fetch failed (Attempt ${i + 1}/${retries + 1}) for ${url}: ${error.message}`);
            if (i === retries) return null;
            await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1))); 
        }
    }
    return null;
};

const buildBorders = (color = "CCCCCC") => ({
    top: { style: BorderStyle.SINGLE, size: 1, color },
    bottom: { style: BorderStyle.SINGLE, size: 1, color },
    left: { style: BorderStyle.SINGLE, size: 1, color },
    right: { style: BorderStyle.SINGLE, size: 1, color },
});

const calcFormula = (values, operation) => {
    const nums = values.map(v => parseFloat(v)).filter(n => !isNaN(n));
    if (nums.length === 0) return '-';
    switch (operation?.toUpperCase()) {
        case 'SUM': return nums.reduce((a, b) => a + b, 0).toLocaleString();
        case 'AVERAGE': return (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2);
        case 'MIN': return Math.min(...nums).toLocaleString();
        case 'MAX': return Math.max(...nums).toLocaleString();
        case 'COUNT': return nums.length.toString();
        default: return nums.reduce((a, b) => a + b, 0).toLocaleString();
    }
};

const renderFormulaTable = (block) => {
    const borders = buildBorders("999999");
    const hasFormulas = block.formulas && Array.isArray(block.formulas) && block.formulas.length > 0;
    const allCols = hasFormulas ? [...block.headers, ...block.formulas.map(f => f.column)] : block.headers;
    const totalCols = allCols.length;
    const cellWidth = Math.floor(100 / totalCols);

    const shading = block.conditionalShading || {};
    const numericCols = {};
    block.rows.forEach(row => {
        const cells = Array.isArray(row) ? row : Object.values(row);
        cells.forEach((cell, ci) => {
            const n = parseFloat(cell);
            if (!isNaN(n)) {
                if (!numericCols[ci]) numericCols[ci] = [];
                numericCols[ci].push(n);
            }
        });
    });
    const colMax = {};
    const colMin = {};
    Object.entries(numericCols).forEach(([ci, vals]) => {
        colMax[ci] = Math.max(...vals);
        colMin[ci] = Math.min(...vals);
    });

    const headerRow = new TableRow({
        tableHeader: true,
        children: allCols.map(h => new TableCell({
            children: [new Paragraph({
                children: [new TextRun({ text: String(h), bold: true, font: "Calibri", size: 20 })],
                spacing: { after: 40 }
            })],
            borders,
            width: { size: cellWidth, type: WidthType.PERCENTAGE },
            shading: { fill: "2F4F8F", type: ShadingType.CLEAR }
        }))
    });

    const dataRows = block.rows.map(row => {
        const cells = Array.isArray(row) ? row : Object.values(row);
        const formulaCells = hasFormulas ? block.formulas.map(f => calcFormula(cells.slice(1), f.operation)) : [];
        const allCellValues = [...cells, ...formulaCells];

        return new TableRow({
            children: allCellValues.map((cell, ci) => {
                const num = parseFloat(cell);
                const isMax = !isNaN(num) && colMax[ci] !== undefined && num === colMax[ci];
                const isMin = !isNaN(num) && colMin[ci] !== undefined && num === colMin[ci] && colMax[ci] !== colMin[ci];
                let fill = "FFFFFF";
                let textColor = "000000";
                if (isMax && shading.highlightMax) { fill = shading.highlightMax.replace('#', ''); textColor = "145A32"; }
                else if (isMin && shading.highlightMin) { fill = shading.highlightMin.replace('#', ''); textColor = "922B21"; }

                return new TableCell({
                    children: [new Paragraph({
                        children: [new TextRun({ text: String(cell ?? ''), font: "Calibri", size: 20, color: textColor, bold: isMax || isMin })],
                        spacing: { after: 40 }
                    })],
                    borders,
                    width: { size: cellWidth, type: WidthType.PERCENTAGE },
                    shading: { fill }
                });
            })
        });
    });

    let totalsRow = null;
    if (hasFormulas) {
        const allNumericCols = block.rows.map(r => Array.isArray(r) ? r : Object.values(r));
        const formulaResults = block.formulas.map(f => ({
            label: f.column,
            value: calcFormula(allNumericCols.map(r => r.slice(1)).flat(), f.operation)
        }));
        const labelCell = new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: "TOTAL / AVG", bold: true, font: "Calibri", size: 20, color: "FFFFFF" })] })],
            borders, shading: { fill: "2F4F8F" }
        });
        const valueCells = block.headers.slice(1).map(() => new TableCell({ children: [new Paragraph({ text: '' })], borders, shading: { fill: "E8F4FD" } }));
        const formulaValueCells = formulaResults.map(fr => new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: fr.value, bold: true, font: "Calibri", size: 20, color: "1A5276" })] })],
            borders, shading: { fill: "D6EAF8" }
        }));
        totalsRow = new TableRow({ children: [labelCell, ...valueCells, ...formulaValueCells] });
    }

    const rows = [headerRow, ...dataRows];
    if (totalsRow) rows.push(totalsRow);
    return new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } });
};

const getAlignment = (align) => {
    switch ((align || '').toLowerCase()) {
        case 'center': return AlignmentType.CENTER;
        case 'right': return AlignmentType.RIGHT;
        case 'justify': return AlignmentType.JUSTIFIED;
        default: return AlignmentType.LEFT;
    }
};

const getHeadingLevel = (level) => {
    switch (level) {
        case 1: return HeadingLevel.HEADING_1;
        case 2: return HeadingLevel.HEADING_2;
        case 3: return HeadingLevel.HEADING_3;
        default: return HeadingLevel.HEADING_1;
    }
};

const rescueToFormat = (docData, ext) => {
    const { rawStructure, type, content } = docData;

    // If rawStructure is a string, parse it, otherwise use it as is. 
    // If it's missing, use docData itself as the structure.
    let rescued;
    if (rawStructure) {
        rescued = typeof rawStructure === 'string' ? JSON.parse(rawStructure) : JSON.parse(JSON.stringify(rawStructure));
    } else {
        rescued = JSON.parse(JSON.stringify(docData));
    }

    if (docData.sheets && (!rescued.sheets || !Array.isArray(rescued.sheets) || rescued.sheets.length === 0)) {
        rescued.sheets = docData.sheets;
    }

    // [CRITICAL FIX]: Bubble up intent context for templating logic
    if (rescued.intent) {
        if (rescued.intent.client_context) rescued.client_context = rescued.intent.client_context;
        if (rescued.intent.galgotias_metadata) rescued.galgotias_metadata = rescued.intent.galgotias_metadata;
    }

    // [CRITICAL FIX]: Guarantee high-precision title resolution matching topic
    if (!rescued.title || /^(new document|document|report|untitled document)$/i.test(String(rescued.title).trim())) {
        const candidate = docData.title 
            || rescued.topic 
            || rescued.intent?.topic 
            || docData.topic
            || (docData.name ? String(docData.name).replace(/\.(docx?|pptx?|xlsx?|pdf)$/i, '').replace(/^[_-]+|[_-]+$/g, '').trim() : null);

        if (candidate && !/^(new document|document|report|untitled document)$/i.test(String(candidate).trim())) {
            rescued.title = candidate;
        }
    }

    if (ext === '.docx' || ext === '.pdf') {
        // [CRITICAL FIX] If we have hydrated slides (which contain image_urls), 
        // we MUST map them to sections to ensure images are included in the buffer.
        // Previously, this skipped if 'sections' already existed, which resulted in 
        // image-less documents during communication fallbacks.
        if ((!rescued.sections || rescued.sections.length === 0) && rescued.slides && (Array.isArray(rescued.slides) && rescued.slides.length > 0)) {
            rescued.sections = rescued.slides.map((s, idx) => {
                const rawTextSources = s.paragraphs || s.bullets || s.bullet_points || s.content || s.text || [];
                const textArray = Array.isArray(rawTextSources) ? rawTextSources : [rawTextSources];
                const blocks = [];

                if (idx > 0 && ext === '.pdf') {
                    blocks.push({ type: 'page_break' });
                }

                if (s.subtitle) {
                    blocks.push({ type: 'styled_paragraph', text: String(s.subtitle) });
                }

                const bullets = s.bullets || s.bullet_points;
                if (bullets && Array.isArray(bullets) && bullets.length > 0) {
                    blocks.push({ type: 'bullet', items: bullets.map(b => String(b)) });
                }

                textArray.filter(b => typeof b === 'string' && b.trim().length > 0 && (!bullets || !bullets.includes(b))).forEach(b => {
                    blocks.push({ type: 'paragraph', text: String(b) });
                });

                if (s.bigFact) {
                    blocks.push({ type: 'styled_paragraph', text: `${s.bigFact.value || ''} — ${s.bigFact.label || ''}` });
                }

                if (s.quote || s.quote_text) {
                    blocks.push({ type: 'styled_paragraph', text: `"${s.quote || s.quote_text}"` });
                }

                // Use the hydrated Unsplash image_url if available
                const imageUrl = s.image_url || null;
                const imageQuery = s.image_query || s.imageQuery || null;

                if (imageUrl && !imageUrl.includes('loremflickr') && !imageUrl.includes('example.com')) {
                    blocks.push({
                        type: 'image',
                        url: imageUrl,
                        caption: imageQuery || s.title || '',
                        width: 500,
                        height: 300
                    });
                }

                // Support tables in slides
                if (s.table && s.table.headers && s.table.rows) {
                    blocks.push({
                        type: 'table',
                        headers: s.table.headers,
                        rows: s.table.rows
                    });
                }

                return {
                    heading: s.title || s.heading || `Slide ${idx + 1}`,
                    level: 1,
                    blocks,
                    image_url: imageUrl,
                    image_query: imageQuery
                };
            });
        } else if (rescued.sections && Array.isArray(rescued.sections) && rescued.slides && Array.isArray(rescued.slides)) {
            // Synchronize image metadata from slides if sections exist but lack image metadata
            rescued.sections.forEach((sec, idx) => {
                const s = rescued.slides[idx];
                if (s) {
                    if (!sec.image_query && (s.image_query || s.imageQuery)) {
                        sec.image_query = s.image_query || s.imageQuery;
                    }
                    if (!sec.image_url && s.image_url) {
                        sec.image_url = s.image_url;
                    }
                }
            });
        }

        if (!rescued.sections || !Array.isArray(rescued.sections) || rescued.sections.length === 0) {
            const rawContent = content || rescued.content || docData.content || "";
            if (rawContent && rawContent.includes('#')) {
                const parts = rawContent.split(/\n(?=#{1,3}\s)/);
                rescued.sections = parts.map((part, pIdx) => {
                    const lines = part.trim().split('\n');
                    const headingLine = lines[0] || "";
                    const heading = headingLine.replace(/^#{1,3}\s+/, '').trim();
                    const body = lines.slice(1).join('\n').trim();
                    const bodyBlocks = body.split('\n\n').filter(p => p.trim()).map(p => {
                        if (/^[-*]\s+/.test(p)) {
                            return { type: 'bullet', items: p.split('\n').map(li => li.replace(/^[-*]\s+/, '').trim()).filter(Boolean) };
                        }
                        return { type: 'paragraph', text: p.trim() };
                    });
                    return {
                        heading: heading || (pIdx === 0 ? String(rescued.title || docData.name || "Overview") : `Section ${pIdx + 1}`),
                        level: headingLine.startsWith('##') ? 2 : 1,
                        blocks: bodyBlocks.length > 0 ? bodyBlocks : [{ type: 'paragraph', text: body || "" }]
                    };
                });
            } else {
                rescued.sections = [{
                    heading: String(rescued.title || docData.name || "Document"),
                    level: 1,
                    blocks: [{ type: 'paragraph', text: String(rawContent || "") }]
                }];
            }
        }
    }
    if (ext === '.xlsx' && (!rescued.sheets || !Array.isArray(rescued.sheets) || rescued.sheets.length === 0)) {
        if (rescued.slides && Array.isArray(rescued.slides) && rescued.slides.length > 0) {
            rescued.sheets = rescued.slides.map((s, idx) => {
                const sheetName = String(s.name || s.title || `Sheet ${idx + 1}`).substring(0, 30).replace(/[\[\]\?\*\/\\\:]/g, '');
                // [FIX] Sheet objects from LLM have direct .headers/.rows (not nested under .table)
                if (s.headers && Array.isArray(s.headers) && s.rows && Array.isArray(s.rows)) {
                    return { name: sheetName, headers: s.headers, rows: s.rows.length > 0 ? s.rows : [["Data", "N/A"]] };
                }
                const headers = s.table?.headers || ["Metric / Parameter", "Value / Detail"];
                let rows = s.table?.rows;
                if (!rows || !Array.isArray(rows) || rows.length === 0) {
                    const bulletList = s.paragraphs || s.bullets || s.bullet_points || [];
                    const items = Array.isArray(bulletList) ? bulletList : [String(bulletList)];
                    rows = items.map((item, i) => [`Line ${i + 1}`, String(item)]);
                }
                return { name: sheetName, headers, rows: rows.length > 0 ? rows : [["Data", "N/A"]] };
            });
        } else if (rescued.sections && Array.isArray(rescued.sections) && rescued.sections.length > 0) {
            rescued.sheets = rescued.sections.map((sec, idx) => {
                const sheetName = String(sec.heading || `Section ${idx + 1}`).substring(0, 30).replace(/[\[\]\?\*\/\\\:]/g, '');
                const headers = ["Block Type", "Content Detail"];
                const rows = (sec.blocks || []).map(b => [String(b.type || "paragraph"), String(b.text || JSON.stringify(b))]);
                return { name: sheetName, headers, rows: rows.length > 0 ? rows : [["Content", "N/A"]] };
            });
        } else {
            const summaryRows = [];
            if (rescued.title || docData.name) summaryRows.push(["Title", rescued.title || docData.name]);
            if (type) summaryRows.push(["Document Type", type]);

            const contentRows = content ? String(content).split('\n')
                .filter(l => l.trim())
                .map(l => {
                    const clean = l.trim().replace(/^[-*#\d.]+\s+/, '');
                    return ["Content Node", clean];
                }) : [["Info", "Generated Excel Data Model"]];

            rescued.sheets = [{
                name: "Document Data Model",
                headers: ["Context", "DataValue"],
                rows: [...summaryRows, ...contentRows]
            }];
        }
    }
    if (ext === '.pptx' && (!rescued.slides || rescued.slides.length === 0)) {
        rescued.slides = [{
            title: String(rescued.title || "Slide"),
            bullets: content ? String(content).split('\n').filter(l => l.trim()).slice(0, 5) : ["Generated Slide"]
        }];
    }
    return rescued;
};

/**
 * Normalizes document structure by detecting Markdown-style images
 * in text blocks and converting them into dedicated image blocks.
 */
const normalizeContent = (data) => {
    if (!data || !data.sections || !Array.isArray(data.sections)) return;

    data.sections.forEach(sec => {
        let newBlocks = [];
        const processText = (text, originalBlock = {}) => {
            const regex = /!\[([^\]]*)\]\(([^)]+)\)/g;
            let lastIndex = 0;
            let match;
            let found = false;

            while ((match = regex.exec(text)) !== null) {
                found = true;
                const before = text.substring(lastIndex, match.index);
                if (before.trim()) {
                    newBlocks.push({ ...originalBlock, type: originalBlock.type || 'paragraph', text: before.trim() });
                }
                newBlocks.push({ type: 'image', url: match[2], caption: match[1] });
                lastIndex = regex.lastIndex;
            }

            if (found) {
                const after = text.substring(lastIndex);
                if (after.trim()) {
                    newBlocks.push({ ...originalBlock, type: originalBlock.type || 'paragraph', text: after.trim() });
                }
                return true;
            }
            return false;
        };

        if (sec.blocks && Array.isArray(sec.blocks)) {
            sec.blocks.forEach(block => {
                if ((block.type === 'paragraph' || block.type === 'styled_paragraph') && block.text) {
                    if (!processText(block.text, block)) {
                        newBlocks.push(block);
                    }
                } else {
                    newBlocks.push(block);
                }
            });
            sec.blocks = newBlocks;
        } else if (sec.content) {
            if (processText(sec.content)) {
                sec.blocks = newBlocks;
                delete sec.content;
            }
        }
    });
};

// ==========================================
// CORE BUFFER GENERATORS (in-memory, no fs)
// ==========================================

const generateWordBuffer = async (data) => {
    const { title, titleStyle, sections, header, footer, watermark } = data;
    const docChildren = [];

    const numberingConfig = {
        config: [{
            reference: "nurotra-numbering",
            levels: [{
                level: 0,
                format: LevelFormat.DECIMAL,
                text: "%1.",
                alignment: AlignmentType.START,
                style: { paragraph: { indent: { left: convertInchesToTwip(0.5), hanging: convertInchesToTwip(0.25) } } }
            }]
        }]
    };

    const tStyle = titleStyle || {};

    // [CRITICAL FIX]: Guarantee high-precision title matching the topic (never "New Document")
    let resolvedTitle = title;
    if (!resolvedTitle || /^(new document|document|report|untitled document)$/i.test(String(resolvedTitle).trim())) {
        resolvedTitle = data.topic 
            || data.intent?.topic 
            || (data.name ? String(data.name).replace(/\.(docx?|pptx?|xlsx?|pdf)$/i, '').replace(/[_-]/g, ' ').trim() : null)
            || (sections && sections[0] && sections[0].heading ? String(sections[0].heading).replace(/^introduction\s+(to\s+)?/i, '').split(':')[0].trim() : null)
            || "Executive Report";
    }

    docChildren.push(new Paragraph({
        children: [new TextRun({
            text: String(resolvedTitle),
            bold: tStyle.bold !== false,
            font: tStyle.font || "Calibri",
            size: tStyle.fontSize || 32,
        })],
        heading: HeadingLevel.TITLE,
        alignment: getAlignment(tStyle.align || 'center'),
        spacing: { after: 300 }
    }));

    const imageService = require("./imageService");
    const usedImageUrls = new Set();
    let totalImages = 0;

    if (sections && Array.isArray(sections)) {
        // [CRITICAL FIX]: Ensure text from sec.content is never dropped or overshadowed by blocks/images
        sections.forEach(sec => {
            if (sec.content) {
                const hasTextBlocks = Array.isArray(sec.blocks) && sec.blocks.some(b => 
                    ['paragraph', 'styled_paragraph', 'bullet_list', 'numbered_list', 'callout', 'table', 'quote'].includes(b.type)
                );
                if (!hasTextBlocks) {
                    const textParagraphs = String(sec.content)
                        .split('\n')
                        .map(p => p.trim())
                        .filter(Boolean)
                        .map(p => ({ type: 'paragraph', text: p }));
                    
                    if (textParagraphs.length > 0) {
                        if (!sec.blocks || !Array.isArray(sec.blocks)) {
                            sec.blocks = textParagraphs;
                        } else {
                            const imageBlocks = sec.blocks.filter(b => b.type === 'image');
                            const otherBlocks = sec.blocks.filter(b => b.type !== 'image');
                            sec.blocks = [...otherBlocks, ...textParagraphs, ...imageBlocks];
                        }
                    }
                }
            }
        });

        const selectedImageIndices = selectBalancedImageIndices(sections, { maxImages: 4, minSpacing: 3 });

        // Prune excess image blocks on non-selected sections and collect existing image URLs to avoid duplicates
        sections.forEach((sec, idx) => {
            if (!sec.blocks || !Array.isArray(sec.blocks)) {
                sec.blocks = [];
                return;
            }
            if (!selectedImageIndices.has(idx)) {
                sec.blocks = sec.blocks.filter(b => b.type !== 'image');
                return;
            }
            sec.blocks.forEach(b => {
                if (b.type === 'image' && b.url && !b.url.includes('example.com')) {
                    usedImageUrls.add(b.url);
                    totalImages++;
                }
            });
        });

        // Ensure balanced key sections have authentic images (Unsplash/Wikimedia first, AI fallback)
        for (let i = 0; i < sections.length; i++) {
            if (!selectedImageIndices.has(i)) continue;
            const sec = sections[i];
            if (!sec.blocks) sec.blocks = [];
            const hasImageBlock = sec.blocks.some(b => b.type === 'image' && b.url && !b.url.includes('example.com'));
            
            // If selected section doesn't have an image block yet, hydrate one
            if (!hasImageBlock) {
                const queryCandidate = sec.image_query 
                    || sec.imageQuery
                    || (sec.image_url && sec.image_url.includes('pollinations.ai/prompt/') ? decodeURIComponent(sec.image_url.split('/prompt/')[1]?.split('?')[0] || '') : null)
                    || (sec.heading ? `${sec.heading} ${data.topic || resolvedTitle || ''}` : null);

                if (queryCandidate) {
                    try {
                        const cleanQuery = queryCandidate.replace(/[_-]/g, ' ').replace(/\s+/g, ' ').trim();
                        const result = await imageService.getIntelligentImage(cleanQuery, {
                            usedUrlsSet: usedImageUrls,
                            sectionTitle: sec.heading,
                            topic: data.topic || resolvedTitle,
                            slideIndex: i
                        });

                        if (result && result.url) {
                            usedImageUrls.add(result.url);
                            sec.image_url = result.url;
                            sec.blocks.push({
                                type: 'image',
                                url: result.url,
                                caption: `${sec.heading || cleanQuery} (${result.provider || 'Visual'})`,
                                width: 500,
                                height: 300
                            });
                            totalImages++;
                        }
                    } catch (err) {
                        console.warn(`[CloudExport] Failed auto-hydrating image for section "${sec.heading}":`, err.message);
                    }
                }
            }
        }

        for (let secIdx = 0; secIdx < sections.length; secIdx++) {
            const sec = sections[secIdx];
            if (sec.heading) {
                docChildren.push(new Paragraph({
                    text: String(sec.heading),
                    heading: getHeadingLevel(sec.level || 1),
                    spacing: { before: 240, after: 120 }
                }));
            }
            if (sec.blocks && Array.isArray(sec.blocks)) {
                let sectionHasImage = false;
                for (const block of sec.blocks) {
                    try {
                        switch (block.type) {
                            case 'styled_paragraph': {
                                const s = block.style || {};
                                docChildren.push(new Paragraph({
                                    children: parseTextWithPlaceholders(block.text, s),
                                    style: block.style_name || "Normal",
                                    alignment: getAlignment(s.align),
                                    spacing: { after: 120 }
                                }));
                                break;
                            }
                            case 'author_section': {
                                docChildren.push(new Paragraph({
                                    children: [
                                        new TextRun({ text: block.author || "Contributor", bold: true, color: "2F4F8F", size: 24 }),
                                        ...(block.role ? [new TextRun({ text: ` (${block.role})`, italics: true, size: 20 })] : [])
                                    ],
                                    spacing: { before: 200, after: 100 }
                                }));
                                if (block.blocks) {
                                    for (const sub of block.blocks) {
                                        if (sub.type === 'paragraph') {
                                            docChildren.push(new Paragraph({ children: parseTextWithPlaceholders(sub.text), spacing: { after: 100 } }));
                                        }
                                    }
                                }
                                break;
                            }
                            case 'toc': {
                                docChildren.push(new Paragraph({ text: block.title || "Table of Contents", heading: HeadingLevel.HEADING_1, spacing: { after: 200 } }));
                                docChildren.push(new Paragraph({ children: [new TextRun({ text: "[Table of Contents will be generated automatically in MS Word]", italics: true, color: "888888" })] }));
                                break;
                            }
                            case 'paragraph': {
                                docChildren.push(new Paragraph({
                                    children: parseTextWithPlaceholders(block.text, block.style || {}),
                                    spacing: { after: 120 }
                                }));
                                break;
                            }
                            case 'bullet': {
                                (block.items || []).forEach(item => {
                                    docChildren.push(new Paragraph({ children: parseTextWithPlaceholders(item), bullet: { level: 0 }, spacing: { after: 60 } }));
                                });
                                break;
                            }
                            case 'numbered': {
                                (block.items || []).forEach(item => {
                                    docChildren.push(new Paragraph({ children: parseTextWithPlaceholders(item), numbering: { reference: "nurotra-numbering", level: 0 }, spacing: { after: 60 } }));
                                });
                                break;
                            }
                            case 'subheading': {
                                docChildren.push(new Paragraph({ text: block.text || "", heading: getHeadingLevel(block.level || 2), spacing: { before: 200, after: 100 } }));
                                break;
                            }
                            case 'table': {
                                if (block.headers && block.rows) {
                                    const borders = buildBorders("999999");
                                    const headerRow = new TableRow({
                                        children: block.headers.map(h => new TableCell({
                                            children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, size: 22 })] })],
                                            borders, shading: { fill: "E8E8E8" }
                                        }))
                                    });
                                    const dataRows = block.rows.map(row => new TableRow({
                                        children: (Array.isArray(row) ? row : Object.values(row)).map(cell => new TableCell({
                                            children: [new Paragraph({ children: parseTextWithPlaceholders(String(cell || '')) })],
                                            borders
                                        }))
                                    }));
                                    docChildren.push(new Table({ rows: [headerRow, ...dataRows], width: { size: 100, type: WidthType.PERCENTAGE } }));
                                }
                                break;
                            }
                            case 'formula_table': {
                                if (block.headers && block.rows) docChildren.push(renderFormulaTable(block));
                                break;
                            }
                            case 'cover_page': {
                                docChildren.push(new Paragraph({ text: "", spacing: { after: 800 } }));
                                if (block.logo_url) {
                                    const img = await fetchImageAsBuffer(block.logo_url);
                                    const imgBuf = img?.buffer || (Buffer.isBuffer(img) ? img : null);
                                    if (imgBuf) docChildren.push(new Paragraph({ children: [new ImageRun({ data: imgBuf, transformation: { width: 150, height: 80 } })], alignment: AlignmentType.CENTER }));
                                }
                                docChildren.push(new Paragraph({ children: [new TextRun({ text: block.title || title || "Report", bold: true, size: 56 })], alignment: AlignmentType.CENTER }));
                                if (block.subtitle) docChildren.push(new Paragraph({ children: [new TextRun({ text: block.subtitle, size: 32, italics: true })], alignment: AlignmentType.CENTER }));
                                docChildren.push(new Paragraph({ children: [new PageBreak()] }));
                                break;
                            }
                            case 'page_break': {
                                docChildren.push(new Paragraph({ children: [new PageBreak()] }));
                                break;
                            }
                            case 'chart':
                            case 'graph': {
                                const titleText = `📊 Chart: ${block.title || data.graph_config?.title || 'Data Visualization'}`;
                                docChildren.push(new Paragraph({
                                    children: [new TextRun({ text: titleText, bold: true, size: 24, color: "2F4F8F" })],
                                    spacing: { before: 240, after: 120 }
                                }));

                                const graphData = block.data || data.graph_config?.data;
                                if (graphData && Array.isArray(graphData)) {
                                    const borders = buildBorders("CCCCCC");
                                    const headerRow = new TableRow({
                                        children: [
                                            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: block.type || 'Category', bold: true, size: 20 })] })], shading: { fill: "E0E6ED" }, borders: borders }),
                                            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Value', bold: true, size: 20 })] })], shading: { fill: "E0E6ED" }, borders: borders })
                                        ]
                                    });
                                    const dataRows = graphData.map(d => new TableRow({
                                        children: [
                                            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: String(d.name || ''), size: 20 })] })], borders: borders }),
                                            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: String(d.value || ''), size: 20 })] })], borders: borders })
                                        ]
                                    }));
                                    docChildren.push(new Table({ rows: [headerRow, ...dataRows], width: { size: 100, type: WidthType.PERCENTAGE } }));
                                    docChildren.push(new Paragraph({ text: "", spacing: { after: 240 } }));
                                }
                                break;
                            }
                            case 'image': {
                                let imgUrl = block.url || sec.image_url || data.image_url;
                                const isExampleUrl = imgUrl && (imgUrl.includes('example.com') || imgUrl.includes('placeholder') || imgUrl.includes('localhost') || imgUrl.includes('nurotra.com'));

                                if (imgUrl && !isExampleUrl) {
                                    let imgResult = await fetchImageAsBuffer(imgUrl);

                                    // If primary fetch failed (timeout, 402, dead link), attempt real web search fallback
                                    if ((!imgResult || !imgResult.buffer) && (block.caption || sec.heading || sec.image_query)) {
                                        try {
                                            const fallbackQuery = sec.image_query || block.caption || sec.heading;
                                            console.warn(`[CloudExport] Primary image fetch failed for ${imgUrl}, trying intelligent fallback for "${fallbackQuery}"...`);
                                            const fallbackResult = await imageService.getIntelligentImage(fallbackQuery, {
                                                usedUrlsSet: usedImageUrls,
                                                sectionTitle: sec.heading,
                                                topic: data.topic || resolvedTitle
                                            });
                                            if (fallbackResult && fallbackResult.url) {
                                                imgResult = await fetchImageAsBuffer(fallbackResult.url);
                                            }
                                        } catch (fallbackErr) {
                                            console.warn(`[CloudExport] Fallback image fetch failed:`, fallbackErr.message);
                                        }
                                    }

                                    if (imgResult && imgResult.buffer) {
                                        docChildren.push(new Paragraph({ 
                                            children: [
                                                new ImageRun({ 
                                                    data: imgResult.buffer, 
                                                    transformation: { 
                                                        width: block.width || 500, 
                                                        height: block.height || 300 
                                                    } 
                                                })
                                            ], 
                                            alignment: AlignmentType.CENTER,
                                            spacing: { before: 200, after: 200 }
                                        }));
                                        if (block.caption) {
                                            docChildren.push(new Paragraph({ 
                                                children: [new TextRun({ text: block.caption, italics: true, size: 18, color: "666666" })], 
                                                alignment: AlignmentType.CENTER,
                                                spacing: { after: 200 }
                                            }));
                                        }
                                        sectionHasImage = true;
                                    } else {
                                        console.warn(`[CloudExport] Skipping image due to fetch failure: ${imgUrl}`);
                                    }
                                }
                                break;
                            }
                        }
                    } catch (e) { console.warn("Skip block", e.message); }
                }

                // SAFETY NET: If this selected section has an image_url or image_query but no image block was rendered,
                // inject it now. This guarantees that selected sections needing visuals always embed them.
                if (selectedImageIndices.has(secIdx) && !sectionHasImage && (sec.image_url || sec.image_query)) {
                    try {
                        let finalUrl = sec.image_url;
                        if (!finalUrl || finalUrl.includes('example.com') || finalUrl.includes('loremflickr')) {
                            const res = await imageService.getIntelligentImage(sec.image_query || sec.heading, {
                                usedUrlsSet: usedImageUrls,
                                sectionTitle: sec.heading,
                                topic: data.topic || resolvedTitle
                            });
                            if (res && res.url) finalUrl = res.url;
                        }

                        if (finalUrl) {
                            const imgResult = await fetchImageAsBuffer(finalUrl);
                            if (imgResult && imgResult.buffer) {
                                docChildren.push(new Paragraph({ 
                                    children: [
                                        new ImageRun({ 
                                            data: imgResult.buffer, 
                                            transformation: { width: 500, height: 300 } 
                                        })
                                    ], 
                                    alignment: AlignmentType.CENTER,
                                    spacing: { before: 200, after: 200 }
                                }));
                                docChildren.push(new Paragraph({ 
                                    children: [new TextRun({ text: sec.heading || '', italics: true, size: 18, color: "666666" })], 
                                    alignment: AlignmentType.CENTER, 
                                    spacing: { after: 200 } 
                                }));
                            }
                        }
                    } catch (e) { console.warn("[WordGen] Safety net image failed:", e.message); }
                }
            }
            // [CRITICAL FIX]: Safety net if sec.content exists and no text block was rendered
            if (sec.content) {
                const hasRenderedText = Array.isArray(sec.blocks) && sec.blocks.some(b => 
                    ['paragraph', 'styled_paragraph', 'bullet_list', 'numbered_list', 'callout', 'table', 'quote'].includes(b.type)
                );
                if (!hasRenderedText) {
                    String(sec.content).split('\n').filter(p => p.trim()).forEach(p => {
                        docChildren.push(new Paragraph({ children: parseTextWithPlaceholders(p), spacing: { after: 120 } }));
                    });
                }
            }
        }
    }

    const headerContent = new Header({
        children: [new Paragraph({
            children: [
                ...(watermark ? [new TextRun({ text: `⚠ ${watermark}  `, color: "CC0000", bold: true, size: 18 })] : []),
                new TextRun({ text: String(header || ""), size: 18 })
            ],
            alignment: AlignmentType.RIGHT
        })]
    });

    const footerContent = new Footer({
        children: [new Paragraph({
            children: [
                new TextRun({ text: String(footer || "").replace('{{file_name}}', data.fileName || ''), size: 18 }),
                new TextRun({ text: " Page ", size: 18 }),
                new TextRun({ children: [PageNumber.CURRENT], size: 18 })
            ],
            alignment: AlignmentType.CENTER
        })]
    });

    const doc = new Document({
        numbering: numberingConfig,
        sections: [{
            headers: { default: headerContent },
            footers: { default: footerContent },
            children: docChildren,
        }]
    });

    return await Packer.toBuffer(doc);
};

const generateExcelBuffer = async (data) => {
    const workbook = new ExcelJS.Workbook();
    const sheets = data.sheets || [{ name: 'Data', rows: [["No content"]] }];
    const usedSheetNames = new Set();
    const usedTableNames = new Set();

    // Professional tab palette
    const tabPalette = ['FF1B365D', 'FF007A78', 'FF4A154B', 'FF1A365D', 'FF7B341E', 'FF2C5282'];

    // Helper: format, convert and type each data cell
    const formatCellTypeAndStyle = (cell) => {
        if (cell.value === null || cell.value === undefined) return;
        let val = cell.value;

        // Skip if already an object formula
        if (typeof val === 'object' && val !== null && val.formula) return;

        if (typeof val === 'string') {
            const trimmed = val.trim();

            // 1. Formula string e.g. "=SUM(G2:G26)" or "=C2-D2"
            if (trimmed.startsWith('=')) {
                cell.value = { formula: trimmed.substring(1).trim() };
                cell.alignment = { horizontal: 'right', vertical: 'middle' };
                return;
            }

            // 2. Currency e.g. "$16,625", "$1,250.00", "($500)"
            const curMatch = trimmed.match(/^([$€£¥₹])\s*\(?([-\d,]+(\.\d+)?)\)?$/);
            if (curMatch) {
                const num = parseFloat(curMatch[2].replace(/,/g, ''));
                if (!isNaN(num)) {
                    const isNeg = trimmed.includes('(') || curMatch[2].startsWith('-');
                    cell.value = isNeg ? -Math.abs(num) : num;
                    cell.numFmt = curMatch[3] !== undefined ? '"$"#,##0.00;[Red]("$"#,##0.00);"-"' : '"$"#,##0;[Red]("$"#,##0);"-"';
                    cell.alignment = { horizontal: 'right', vertical: 'middle' };
                    return;
                }
            }

            // 3. Percentage e.g. "78%", "5.5%"
            const pctMatch = trimmed.match(/^([-\d,]+(\.\d+)?)%$/);
            if (pctMatch) {
                const num = parseFloat(pctMatch[1].replace(/,/g, ''));
                if (!isNaN(num)) {
                    cell.value = num / 100;
                    cell.numFmt = (pctMatch[2] !== undefined && pctMatch[2].length > 1) ? '0.0%' : '0%';
                    cell.alignment = { horizontal: 'right', vertical: 'middle' };
                    return;
                }
            }

            // 4. Pure integer or decimal number (avoid converting Order IDs like "ORD-1001" or dates "2025-01-04")
            if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(trimmed) || (/^-?\d+(\.\d+)?$/.test(trimmed) && !/^\d{4}-\d{2}-\d{2}$/.test(trimmed))) {
                const num = parseFloat(trimmed.replace(/,/g, ''));
                if (!isNaN(num)) {
                    cell.value = num;
                    if (trimmed.includes('.')) {
                        cell.numFmt = '#,##0.00';
                    } else if (Math.abs(num) >= 1000) {
                        cell.numFmt = '#,##0';
                    }
                    cell.alignment = { horizontal: 'right', vertical: 'middle' };
                    return;
                }
            }

            // 5. Date YYYY-MM-DD
            if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
                cell.alignment = { horizontal: 'center', vertical: 'middle' };
                return;
            }

            cell.alignment = { horizontal: 'left', vertical: 'middle' };
        } else if (typeof val === 'number') {
            cell.alignment = { horizontal: 'right', vertical: 'middle' };
        }
    };

    for (let sheetIdx = 0; sheetIdx < sheets.length; sheetIdx++) {
        const s = sheets[sheetIdx];

        // 1. Sanitize & Ensure Unique Sheet Name
        let baseName = String(s.name || 'Sheet').substring(0, 31).replace(/[\[\]\?\*\/\\\:]/g, '');
        let sheetName = baseName;
        let counter = 1;
        while (usedSheetNames.has(sheetName.toLowerCase())) {
            sheetName = (baseName.substring(0, 26) + ` (${counter++})`).replace(/[\[\]\?\*\/\\\:]/g, '');
        }
        usedSheetNames.add(sheetName.toLowerCase());

        const sheet = workbook.addWorksheet(sheetName, {
            properties: { tabColor: { argb: tabPalette[sheetIdx % tabPalette.length] } }
        });

        // Freeze top header row so headers stay visible on scroll
        sheet.views = [{ state: 'frozen', xSplit: 0, ySplit: 1, activeCell: 'A2' }];

        // 2. Prepare Headers and Rows
        const rawHeaders = (s.headers && Array.isArray(s.headers) && s.headers.length > 0) ? s.headers : ['Data'];
        
        // Deduplicate column headers so ExcelJS addTable never throws on duplicate names
        const seenCols = new Set();
        const headers = rawHeaders.map((h, i) => {
            let col = String(h || `Column_${i + 1}`).trim();
            if (!col) col = `Column_${i + 1}`;
            let uniqueCol = col;
            let dup = 1;
            while (seenCols.has(uniqueCol.toLowerCase())) {
                uniqueCol = `${col} (${dup++})`;
            }
            seenCols.add(uniqueCol.toLowerCase());
            return uniqueCol;
        });

        const rows = (s.rows && Array.isArray(s.rows) && s.rows.length > 0)
            ? s.rows.map(r => Array.isArray(r) ? r : Object.values(r))
            : [['No data available']];

        // Ensure all rows match header length
        const sanitizedRows = rows.map(r => {
            const arr = Array.isArray(r) ? r : [String(r)];
            while (arr.length < headers.length) arr.push('');
            return arr.slice(0, headers.length);
        });

        // 3. Unique Table Name across entire workbook
        let baseTableName = `Table_${sheetName.replace(/[^a-zA-Z0-9]/g, '_')}`;
        if (!baseTableName.startsWith('Table_')) baseTableName = 'Table_' + baseTableName;
        let tableName = baseTableName;
        let tblCounter = 1;
        while (usedTableNames.has(tableName.toLowerCase())) {
            tableName = `${baseTableName}_${tblCounter++}`;
        }
        usedTableNames.add(tableName.toLowerCase());

        try {
            sheet.addTable({
                name: tableName,
                ref: 'A1',
                headerRow: true,
                totalsRow: false,
                style: {
                    theme: 'TableStyleMedium2',
                    showRowStripes: true,
                },
                columns: headers.map(h => ({ name: h, filterButton: true })),
                rows: sanitizedRows,
            });
        } catch (tableErr) {
            console.warn(`[Excel Export] Table generation failed for ${sheetName}, falling back to styled cells:`, tableErr.message);
            const headerRow = sheet.addRow(headers);
            headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
            headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B365D' } };
            sanitizedRows.forEach(r => sheet.addRow(r));
        }

        // 4. Header & Data Cell Styling & Typing Pass
        sheet.getRow(1).height = 28;

        sheet.eachRow((row, rowNumber) => {
            if (rowNumber > 1) {
                row.height = 20;

                // Format each cell
                row.eachCell({ includeEmpty: true }, (cell) => {
                    formatCellTypeAndStyle(cell);
                });

                // Check for summary/total rows
                let isSummaryRow = false;
                row.eachCell((cell) => {
                    const text = String(cell.value || '').toLowerCase();
                    if (text === 'total' || text.startsWith('total ') || text.includes('grand total') || text.startsWith('average')) {
                        isSummaryRow = true;
                    }
                });

                if (isSummaryRow) {
                    row.font = { bold: true };
                    row.eachCell((cell) => {
                        cell.border = {
                            top: { style: 'thin', color: { argb: 'FF999999' } },
                            bottom: { style: 'double', color: { argb: 'FF333333' } }
                        };
                    });
                }
            }
        });

        // 5. Auto-fit column widths (with comfortable padding)
        sheet.columns.forEach(column => {
            let maxLen = 12;
            column.eachCell({ includeEmpty: true }, (cell) => {
                let cellStr = '';
                if (cell.value !== null && cell.value !== undefined) {
                    if (typeof cell.value === 'object' && cell.value.formula) {
                        cellStr = String(cell.value.formula || '');
                    } else if (cell.numFmt && String(cell.numFmt).includes('$')) {
                        cellStr = '$' + String(cell.value);
                    } else {
                        cellStr = String(cell.value);
                    }
                }
                if (cellStr.length > maxLen) maxLen = cellStr.length;
            });
            column.width = Math.min(Math.max(maxLen + 4, 14), 50);
        });
    }

    return await workbook.xlsx.writeBuffer();
};

const getPPTTheme = (themeName) => {
    const themes = {
        'Modern': { color: '1A1A1A', accent: '00D2D3', font: 'Montserrat', bg: 'FFFFFF', altBg: 'F5F6FA', headingFont: 'Montserrat', bodyFont: 'Open Sans' },
        'Corporate': { color: '2D3436', accent: '0984E3', font: 'Helvetica', bg: 'FFFFFF', altBg: 'ECF0F1', headingFont: 'Helvetica-Bold', bodyFont: 'Helvetica' },
        'Dark': { color: 'FFFFFF', accent: '00CEC9', font: 'Montserrat', bg: '1E272E', altBg: '2D3436', headingFont: 'Montserrat', bodyFont: 'Open Sans' },
        'Creative': { color: '2D3436', accent: '6C5CE7', font: 'Montserrat', bg: 'FFFFFF', altBg: 'F8F9FA', headingFont: 'Montserrat', bodyFont: 'Montserrat' },
        'Luxury': { color: 'D4AF37', accent: 'D4AF37', font: 'Playfair Display', bg: '1A1A1A', altBg: '2D3436', headingFont: 'Playfair Display', bodyFont: 'Lora' },
        'MSTP': { color: '111111', accent: '003366', font: 'Arial', bg: 'FFFFFF', altBg: 'F2F2F2', headingFont: 'Georgia', bodyFont: 'Arial' },
        'Vibrant': { color: 'FFFFFF', accent: 'FF007F', font: 'Montserrat', bg: '4834D4', altBg: '686DE0', headingFont: 'Montserrat', bodyFont: 'Open Sans' }
    };
    return themes[themeName] || themes['Modern'];
};

const CORPORATE_TEMPLATES = {
    'McKinsey': {
        palette: { accent: '0055A4', bg: 'FFFFFF', slideAccent: '051C2C', font: 'Arial' },
        logoUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/36/McKinsey_%26_Company_logo.svg/2560px-McKinsey_%26_Company_logo.svg.png'
    },
    'Deloitte': {
        palette: { accent: '86BC25', bg: '000000', slideAccent: '86BC25', font: 'Segoe UI' },
        logoUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/5/56/Deloitte.svg/1200px-Deloitte.svg.png'
    },
    'BCG': {
        palette: { accent: '005642', bg: 'FFFFFF', slideAccent: '005642', font: 'Helvetica' },
        logoUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/8/86/Boston_Consulting_Group_20xx_logo.svg/1024px-Boston_Consulting_Group_20xx_logo.svg.png'
    },
    'Bain': {
        palette: { accent: 'CC0000', bg: 'FFFFFF', slideAccent: '111111', font: 'Helvetica' },
        logoUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e6/Bain_and_Company_logo.svg/1200px-Bain_and_Company_logo.svg.png'
    },
    'Stripe': {
        palette: { accent: '635BFF', bg: 'F6F9FC', slideAccent: '0A2540', font: 'Arial' },
        logoUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/ba/Stripe_Logo%2C_revised_2016.svg/2560px-Stripe_Logo%2C_revised_2016.svg.png'
    }
};

/**
 * Shortens an overly long topic specifically for the Title Cover slide to prevent
 * text overflow and overlapping with metadata, while strictly preserving 100% of the core meaning.
 * Per requirement: This runs ONLY when placing the title onto the slide, keeping the original
 * topic untouched everywhere else in the pipeline.
 */
const shortenTitleForSlide = async (rawTitle) => {
    if (!rawTitle || typeof rawTitle !== 'string') return "Presentation";
    const trimmed = rawTitle.trim();
    const words = trimmed.split(/\s+/).filter(Boolean);

    // If it's already reasonably compact (<= 42 chars and <= 6 words), no shortening needed
    if (trimmed.length <= 42 && words.length <= 6) {
        return trimmed;
    }

    try {
        const { generateWithFallback } = require('./aiService');
        const systemPrompt = `You are an expert academic presentation editor.
Your task is to shorten an overly long presentation topic so it fits cleanly as a title slide headline.

STRICT RULES:
1. TARGET LENGTH: 4 to 7 words (under 40 characters).
2. PRESERVE 100% OF THE CORE MEANING: Do NOT drop essential concepts or underdeliver. If the topic connects two major ideas (e.g. "evolution of AI models leading to modern Generative AI"), keep both concepts intact (e.g. "Evolution of AI to Generative AI" or "Evolution of AI Models & Generative AI").
3. DO NOT UNDERDELIVER: Maintain full academic and professional authority.
4. OUTPUT ONLY THE CONDENSED TITLE: No quotation marks, no markdown bold/italics, no trailing punctuation, no explanations.`;

        const userPrompt = `Shorten this lecture topic for the title cover slide headline: "${trimmed}"`;
        let shortened = await generateWithFallback(userPrompt, systemPrompt);

        if (shortened && typeof shortened === 'string') {
            shortened = shortened.replace(/^["'`*#]+|["'`*#]+$/g, '').trim();
            shortened = shortened.replace(/[.:]+$/, '').trim();
            if (shortened.length > 3 && shortened.length < trimmed.length) {
                console.log(`[cloudExportService] Shortened title cover for slide: "${trimmed}" -> "${shortened}"`);
                return shortened;
            }
        }
    } catch (err) {
        console.warn("[cloudExportService] AI title shortening fallback triggered:", err.message);
    }

    // Heuristic Fallback: Strip common verbose introductory phrases
    let fallback = trimmed
        .replace(/^(a\s+)?(comprehensive\s+)?(study|overview|introduction|analysis|discussion|exploration|examination)\s+(of|on|about)\s+/i, '')
        .replace(/^(major\s+)?(stages|phases|steps)\s+(in\s+the|of)\s+/i, '')
        .replace(/^(the\s+)?evolution\s+of\s+/i, 'Evolution of ')
        .replace(/\s+leading\s+to\s+/i, ' to ')
        .replace(/\s+with\s+a\s+focus\s+on\s+/i, ' & ')
        .trim();

    if (fallback.length > 48) {
        const fbWords = fallback.split(/\s+/);
        let accumulated = "";
        for (const w of fbWords) {
            if ((accumulated + " " + w).trim().length > 44) break;
            accumulated = (accumulated + " " + w).trim();
        }
        if (accumulated.length > 10) fallback = accumulated;
    }

    return fallback || trimmed;
};

const generatePPTBuffer = async (data) => {
    const pres = new pptxgen();
    
    // Check if a strict Corporate Template was requested
    const corpBrand = CORPORATE_TEMPLATES[data.client_context];
    
    const theme = getPPTTheme(data.theme);
    
    // If corporate template exists, OVERRIDE the AI's generated palette completely.
    const accent = corpBrand ? corpBrand.palette.accent : (data.accentColor || theme.accent).replace('#', '');
    const bg = corpBrand ? corpBrand.palette.bg : (data.backgroundColor || theme.bg).replace('#', '');
    const bgGradient = data.bgGradient ? data.bgGradient.replace('#', '') : null;
    const globalFont = corpBrand ? corpBrand.palette.font : (theme.font || "Montserrat");

    // 0. SET MASTER SLIDE (Branding)
    if (data.client_context === 'Galgotias') {
        const galgotiasLogo = fs.existsSync(path.join(__dirname, '../assets/galgotias_logo.png')) ? path.join(__dirname, '../assets/galgotias_logo.png') : null;
        const gscaleLogo = fs.existsSync(path.join(__dirname, '../assets/gscale_logo.png')) ? path.join(__dirname, '../assets/gscale_logo.png') : null;
        
        pres.defineSlideMaster({
            title: "MASTER_SLIDE",
            background: { fill: 'FFFFFF' },
            objects: [
                ...(galgotiasLogo ? [{ image: { path: galgotiasLogo, x: 0.2, y: 0.1, w: 2.5, h: 0.7 } }] : []),
                ...(gscaleLogo ? [{ image: { path: gscaleLogo, x: 8.8, y: 0.1, w: 0.8, h: 0.8 } }] : []),
                { text: { text: "Galgotias-Student Centered Active Learning Ecosystem & Date " + (data.galgotias_metadata?.date || "19-11-2025"), options: { x: 0.5, y: 5.3, w: 8.0, h: 0.3, fontSize: 10, color: '888888', align: 'center', valign: 'middle' } } },
                { text: { text: "1", options: { x: 9.0, y: 5.3, w: 0.5, h: 0.3, fontSize: 10, color: '888888', align: 'right', valign: 'middle' } } }
            ]
        });
    } else if (corpBrand) {
        // Strict Corporate Branding Injection
        pres.defineSlideMaster({
            title: "MASTER_SLIDE",
            background: { fill: bg },
            objects: [
                { rect: { x: 0, y: 0, w: 0.1, h: '100%', fill: { color: accent } } },
                // Corporate Logo (pulled directly from their URL)
                { text: { text: data.client_context + " Confidential", options: { x: 7.0, y: 5.3, w: 2.5, fontSize: 9, color: accent, align: 'right' } } }
            ]
        });
    } else {
        pres.defineSlideMaster({
            title: "MASTER_SLIDE",
            background: bgGradient
                ? { fill: bg, type: 'gradient', color: bg, rot: 90, stop: bgGradient }
                : { fill: bg },
            objects: [
                { rect: { x: 0, y: 0, w: 0.1, h: '100%', fill: { color: accent } } },
                { text: { text: "Nurotra Intelligence Suite", options: { x: 7.5, y: 5.3, w: 2.0, fontSize: 10, color: accent, italic: true, align: 'right' } } }
            ]
        });
    }

    if (data.slides) {
        const usedImageUrls = new Set();
        let slideIndex = 0;

        for (const s of data.slides) {
            slideIndex++;
            const slide = pres.addSlide({ masterName: "MASTER_SLIDE" });
            let layout = s.layoutType || 'BULLETS';
            const font = corpBrand ? globalFont : (s.fontFace || theme.font || "Montserrat");
            const slideAccent = corpBrand ? corpBrand.palette.slideAccent : (s.slide_color ? s.slide_color.replace('#', '') : accent);
            const contrastTextColor = getContrastColor('#' + bg).replace('#', '');
            const contrastAccentColor = getContrastColor('#' + slideAccent).replace('#', '');
            // Automatically darken bright accents if the background is very light (e.g., white)
            const safeAccentForLightBg = (getLuminance(slideAccent) > 0.6 && getLuminance(bg) > 0.8) ? '1A1A1A' : slideAccent;
            const SAFE_MARGIN = 0.5;

            // 1. HELPERS FOR DYNAMIC COMPONENTS
            const addTitle = (titleText, opts = {}) => {
                const textStr = String(titleText || "Slide");
                const isGalgotias = data.client_context === 'Galgotias';
                slide.addText(textStr, {
                    x: opts.x || (isGalgotias ? 2.8 : SAFE_MARGIN), 
                    y: opts.y || (isGalgotias ? 0.2 : 0.4), 
                    w: opts.w || (isGalgotias ? 5.9 : '90%'), 
                    h: opts.h || (isGalgotias ? 0.8 : 0.8),
                    fontSize: opts.fontSize || (isGalgotias ? 24 : 36), 
                    bold: true, color: (isGalgotias ? '000000' : contrastTextColor),
                    fontFace: theme.headingFont, 
                    align: opts.align || (isGalgotias ? 'center' : 'left'), 
                    valign: 'middle',
                    wrap: true, autoFit: true, breakLine: true
                });
            };

            const addText = (textValue, opts = {}) => {
                const isGalgotias = data.client_context === 'Galgotias';
                // [FIX] Galgotias footer is at y:5.3 — content must stay above it.
                // Default heights: Galgotias 3.4 (1.4+3.4=4.8, safe above 5.3), Standard 5.0
                const options = {
                    x: opts.x || SAFE_MARGIN, y: opts.y || (isGalgotias ? 1.4 : 1.5), w: opts.w || '90%', h: opts.h || (isGalgotias ? 3.4 : 5.0),
                    fontSize: opts.fontSize || 16, color: contrastTextColor,
                    fontFace: theme.bodyFont, lineSpacing: opts.lineSpacing || 20, valign: 'top', autoFit: true, breakLine: true,
                    ...opts.animation ? { animate: opts.animation } : {}
                };
                if (Array.isArray(textValue)) {
                    slide.addText(textValue.map(b => ({ text: String(b), options: { bullet: true, margin: 15, indent: 20 } })), options);
                } else {
                    slide.addText(String(textValue), options);
                }
            };

            // Analyze text volume of slide to prevent text overflow on heavy slides
            const rawContentStr = String(s.structured_notes || s.core_explanation || (s.bullets ? s.bullets.join('\n') : ''));
            const wordCount = rawContentStr.split(/\s+/).filter(Boolean).length;
            const charCount = rawContentStr.length;
            const rawLinesCount = rawContentStr.split(/\n|\\n/).map(l => l.trim()).filter(Boolean).length;
            
            // Heavy content condition: > 60 words OR > 350 chars OR > 5 long bullet paragraphs
            const isHeavyContentSlide = wordCount > 60 || charCount > 350 || (rawLinesCount >= 5 && wordCount > 45);

            // 2. CONTEXTUAL VISUAL ENGINE
            const structuralLayouts = ['TITLE_COVER', 'AGENDA', 'LEARNING_OUTCOMES', 'EMPTY_ACTIVITY', 'EMPTY_REVIEW', 'SECTION_DIVIDER', 'BIG_FACT', 'QUOTE'];
            const skipVisualRendering = structuralLayouts.includes(layout);

            let resolvedVisual = await resolveVisual(s.visual, usedImageUrls, slideIndex);

            // [AUTOMATIC VISUAL FALLBACK]
            // Auto-generate fallback side image ONLY for light/moderate slides
            // (skip for heavy content slides so text gets full width W=8.5 and doesn't spill past footer)
            if (!resolvedVisual && !skipVisualRendering && !isHeavyContentSlide) {
                const searchTopic = s.photo_query || s.imageQuery || s.title || (data.intentData?.topic || "educational concept");
                resolvedVisual = await resolveVisual({
                    needed: true,
                    category: 'photo',
                    photo_query: searchTopic
                }, usedImageUrls, slideIndex);
            }

            // Suppress side photo on heavy content slides to allow full width (W=8.5) text layout
            if (isHeavyContentSlide && resolvedVisual && resolvedVisual.type === 'photo') {
                resolvedVisual = null;
            }

            let slideBase64Image = null;
            let imageSourceInfo = null;

            // Determine if slide has substantial text
            const isGalgotiasCtx = data.client_context === 'Galgotias';
            const hasBulletsData = s.bullets && s.bullets.length > 0;
            const hasCoreText = s.structured_notes || s.core_explanation;
            const hasTextContent = hasBulletsData || hasCoreText;
            const isNativeVisual = resolvedVisual && resolvedVisual.type === 'diagram' && ['bar_chart', 'comparison_table'].includes(resolvedVisual.subtype);
            
            // By default, visuals exist on the right half. If empty slide, take the center.
            const fullWidthLayouts = ['DATA_GRID', 'THREE_COLUMNS', 'CONCEPT_MAP', 'PROCESS_FLOW', 'TIMELINE'];
            const isFullWidthVisual = fullWidthLayouts.includes(layout) || !hasTextContent;
            
            const visualX = isFullWidthVisual ? 1.0 : 5.2; // Move slightly right to prevent overlap
            const visualW = isFullWidthVisual ? 8.0 : 4.3; // Reduce width to prevent overlap
            const visualY = 1.6;
            const visualH = isGalgotiasCtx ? 3.3 : 4.5;
            
            if (resolvedVisual && !skipVisualRendering) {
                if (resolvedVisual.type === 'photo') {
                    try {
                        slideBase64Image = await fetchImageAsBase64(resolvedVisual.url);
                        imageSourceInfo = { source: resolvedVisual.credit };
                    } catch (e) {
                        console.error("Cloud Photo Fetch Error:", e.message);
                    }
                } else if (resolvedVisual.type === 'diagram') {
                    try {
                        if (resolvedVisual.subtype === 'bar_chart') {
                            // NATIVE CHART ENGINE
                            const cData = resolvedVisual.data;
                            if (cData && cData.labels && cData.values) {
                                slide.addChart(pres.ChartType.bar, [{ name: cData.unit || '', labels: cData.labels, values: cData.values }], {
                                    x: visualX, y: visualY, w: visualW, h: visualH,
                                    title: s.title, showTitle: true,
                                    chartColors: [accent, '555555', '999999'],
                                    legendPos: 'b'
                                });
                            }
                        } else if (resolvedVisual.subtype === 'comparison_table') {
                            // NATIVE TABLE ENGINE
                            const tData = resolvedVisual.data;
                            if (tData && tData.headers && tData.rows) {
                                // Cap at max 7 rows to prevent table from spilling into footer
                                const displayRows = tData.rows.slice(0, 7);
                                const tableFontSize = displayRows.length <= 4 ? 11 : 9.5;
                                const tableRows = [
                                    tData.headers.map(h => ({ text: String(h), options: { bold: true, color: 'FFFFFF', fill: accent, fontSize: tableFontSize } })),
                                    ...displayRows.map(row => (Array.isArray(row) ? row : Object.values(row)).map(cell => ({ text: String(cell), options: { fontSize: tableFontSize, color: '333333' } })))
                                ];
                                slide.addTable(tableRows, { x: visualX, y: visualY, w: visualW, h: visualH, fontSize: tableFontSize, color: '333333' });
                            }
                        } else {
                            // process_flow, timeline, quadrant -> generated PNG base64
                            const generateDiagramSVG = require('./diagramGenerators');
                            slideBase64Image = await generateDiagramSVG(resolvedVisual.subtype, resolvedVisual.data);
                        }
                    } catch (diagErr) {
                        console.error("Diagram Generation Error:", diagErr.message);
                    }
                }
            }

            // Apply watermark if layout isn't explicitly handling the image
            const explicitImageLayouts = ['IMAGE_SPLIT', 'IMAGE_FULL', 'DIAGONAL_SPLIT', 'QUADRANT', 'PROCESS_FLOW', 'TIMELINE', 'CONCEPT_MAP', 'DASHBOARD', 'FUNNEL', 'SECTION_DIVIDER'];
            
            // [FIX] Dynamic Layout Fallback: If layout expects an image but none is needed, downgrade to full-width text
            if (!slideBase64Image && explicitImageLayouts.includes(layout)) {
                layout = 'BULLETS';
            }

            if (slideBase64Image && !explicitImageLayouts.includes(layout)) {
                slide.addImage({ data: slideBase64Image, x: visualX, y: visualY, w: visualW, h: visualH });
            }


            // 4. LAYOUT SUITE OVERHAUL
            switch (layout) {
                case 'TITLE_COVER':
                    if (data.client_context === 'Galgotias') {
                        const coverTitle = await shortenTitleForSlide(s.title || data.title || "Untitled");

                        // Dynamic font size calculation so it NEVER overflows into y: 3.2
                        let titleFontSize = 40;
                        if (coverTitle.length > 45 || coverTitle.split(/\s+/).length > 7) {
                            titleFontSize = 30;
                        } else if (coverTitle.length > 25 || coverTitle.split(/\s+/).length > 4) {
                            titleFontSize = 34;
                        }

                        slide.addText(String(coverTitle), {
                            x: 0.5, y: 1.4, w: 9.0, h: 1.5,
                            fontSize: titleFontSize, bold: true, color: '000000',
                            fontFace: font, align: 'left', valign: 'top',
                            shrinkText: true, wrap: true, autoFit: true, breakLine: true
                        });
                        
                        const meta = data.galgotias_metadata || {};
                        const metaText = [
                            { text: "Session No.: ", options: { bold: true } },
                            { text: String(meta.session || "1") + "\n" },
                            { text: "Course Name: ", options: { bold: true } },
                            { text: String(meta.course_name || "") + "\n" },
                            { text: "Course Code: ", options: { bold: true } },
                            { text: String(meta.course_code || "") + "\n" },
                            { text: "Instructor Name: ", options: { bold: true } },
                            { text: String(meta.instructor || "") + "\n" },
                            { text: "Duration: ", options: { bold: true } },
                            { text: String(meta.duration || "50 Minutes") + "\n" },
                            { text: "Date of Conduction of Class: ", options: { bold: true } },
                            { text: String(meta.date || "") }
                        ];
                        
                        slide.addText(metaText, {
                            x: 0.5, y: 3.2, w: 6.0, h: 2.0,
                            fontSize: 14, color: '000000',
                            fontFace: font, align: 'left', valign: 'top', lineSpacing: 18
                        });
                    } else {
                        const coverTitle = await shortenTitleForSlide(s.title || data.title || "Untitled");
                        slide.addShape(pres.ShapeType.rect, { x: 0, y: 0, w: '40%', h: '100%', fill: accent });
                        slide.addShape(pres.ShapeType.rect, { x: '40%', y: 0, w: '60%', h: '100%', fill: bg });

                        let titleFontSize = 50;
                        if (coverTitle.length > 40) titleFontSize = 36;
                        else if (coverTitle.length > 25) titleFontSize = 42;

                        slide.addText(String(coverTitle), {
                            x: '45%', y: '32%', w: '50%', h: '25%',
                            fontSize: titleFontSize, bold: true, color: contrastTextColor,
                            fontFace: font, align: 'left', valign: 'middle',
                            shrinkText: true, wrap: true, autoFit: true
                        });
                        const eyebrowLabel = s.eyebrow_label || s.category || "";
                        if (eyebrowLabel) {
                            slide.addText(eyebrowLabel, {
                                x: '45%', y: '26%', w: '50%', fontSize: 14, color: contrastTextColor, fontFace: font, italic: true
                            });
                        }
                    }
                    break;

                case 'AGENDA':
                    addTitle(s.title || "Session Agenda");
                    let agendaItems = [];
                    if (s.bullets && s.bullets.length > 0) {
                        agendaItems = s.bullets;
                    } else if (s.structured_notes) {
                        // [FIX] Only use SHORT lines as agenda items (topic names).
                        // Filter out long paragraphs/explanations that would create text soup.
                        agendaItems = s.structured_notes.split(/\\n|\n/)
                            .map(l => l.replace(/^[-•*\d.]+\s*/, '').trim())
                            .filter(l => l && l.length > 3 && l.length < 60 
                                && !l.toLowerCase().includes('overview')
                                && !l.endsWith('.')
                                && !l.includes('is a ')
                                && !l.includes('refers to'));
                    }
                    if (agendaItems.length > 0) {
                        const colors = ['F26E2B', '359336', '0FA9DA', '9B3186'];
                        // [FIX] Calculate spacing to fit within safe zone (above footer at y:5.3)
                        const maxItems = Math.min(agendaItems.length, 8);
                        const availableHeight = 3.2; // from y:1.8 to y:5.0 (above footer)
                        const itemSpacing = Math.min(0.45, availableHeight / maxItems);
                        let startY = 1.8;
                        agendaItems.slice(0, maxItems).forEach((b, idx) => {
                            const yPos = startY + (idx * itemSpacing);
                            slide.addText(String(idx + 1 + " " + b), {
                                x: 1.0, y: yPos, w: 8.0, h: 0.35,
                                fontSize: 15, color: '000000',
                                fontFace: font, align: 'left', valign: 'middle',
                                shrinkText: true
                            });
                            slide.addShape(pres.ShapeType.line, {
                                x: 1.0, y: yPos + 0.3, w: 7.0, h: 0,
                                line: { color: colors[idx % colors.length], width: 1.5 }
                            });
                        });
                    }
                    break;

                case 'LEARNING_OUTCOMES':
                    addTitle(s.title || "Learning Outcomes");
                    let loItems = [];
                    if (s.bullets && s.bullets.length > 0) {
                        loItems = s.bullets;
                    } else if (s.structured_notes) {
                        loItems = s.structured_notes.split('\n').map(l => l.replace(/^[-\d.]+\s*/, '').trim()).filter(l => l && l.length > 10 && !l.includes(':'));
                    }
                    const lo1 = loItems[0] || "Understand the core concepts and principles of the topic.";
                    const lo2 = loItems[1] || "Apply the methodologies effectively in real-world scenarios.";

                    slide.addShape(pres.ShapeType.roundRect, { 
                        x: 0.5, y: 1.5, w: 8.0, h: 1.2, 
                        fill: 'ED7D31', rectRadius: 0.1 
                    });
                    slide.addText(String(lo1), {
                        x: 0.6, y: 1.6, w: 7.8, h: 1.0,
                        fontSize: 20, bold: true, color: 'FFFFFF',
                        fontFace: font, align: 'left', valign: 'middle'
                    });

                    slide.addShape(pres.ShapeType.downArrow, {
                        x: 7.5, y: 2.2, w: 0.8, h: 1.2,
                        fill: 'FADCD1', line: { type: 'none' }
                    });

                    slide.addShape(pres.ShapeType.roundRect, {
                        x: 1.5, y: 2.9, w: 8.0, h: 1.2,
                        fill: '2F7533', rectRadius: 0.1
                    });
                    slide.addText(String(lo2), {
                        x: 1.6, y: 3.0, w: 7.8, h: 1.0,
                        fontSize: 20, bold: true, color: 'FFFFFF',
                        fontFace: font, align: 'left', valign: 'middle'
                    });
                    break;

                case 'EMPTY_ACTIVITY':
                case 'EMPTY_REVIEW':
                    addTitle(s.title || (layout === 'EMPTY_ACTIVITY' ? "Activities (Group Activities)" : "Review and Reflections"));
                    break;

                case 'DIAGONAL_SPLIT':
                    slide.addShape(pres.ShapeType.rtTriangle, { x: 0, y: 0, w: '100%', h: '100%', fill: accent, flipH: true });
                    slide.addText(String(s.title || ""), {
                        x: 0.5, y: '70%', w: '90%', fontSize: 44, bold: true, color: contrastAccentColor, fontFace: font
                    });
                    if (s.bullets) {
                        slide.addText(s.bullets[0] || "", { x: 0.5, y: '85%', w: '90%', fontSize: 20, color: contrastAccentColor, fontFace: font, italic: true });
                    }
                    break;

                case 'THREE_COLUMNS':
                    addTitle(s.title);
                    if (isNativeVisual) break; // Fix: Don't double render fallback columns if native comparison table exists

                    
                    // Fallback for LLM hallucinating col_1, col_2, col_3 instead of threeColumns
                    if (!s.threeColumns && (s.col_1 || s.col_2 || s.col_3)) {
                        s.threeColumns = [
                            s.col_1 || {},
                            s.col_2 || {},
                            s.col_3 || {}
                        ].map(c => ({
                            title: c.heading || c.title || "",
                            text: (c.bullets || []).join('\n') || c.text || ""
                        }));
                    }
                    
                    if (s.threeColumns) {
                        const colW = 2.8;
                        const colH = 4.2;
                        const startY = 1.6;
                        s.threeColumns.slice(0, 3).forEach((col, idx) => {
                            const x = SAFE_MARGIN + (idx * 3.1);
                            slide.addShape(pres.ShapeType.rect, { x, y: startY, w: colW, h: colH, fill: 'FFFFFF', line: { color: slideAccent, width: 1 } });
                            slide.addText(String(col.title || ""), { 
                                x: x + 0.1, y: startY + 0.2, w: colW - 0.2, h: 0.6,
                                fontSize: 16, bold: true, color: safeAccentForLightBg, align: 'center', valign: 'middle', 
                                fontFace: theme.headingFont, wrap: true, shrinkText: true 
                            });
                            slide.addText(String(col.text || ""), { 
                                x: x + 0.1, y: startY + 0.8, w: colW - 0.2, h: colH - 1.0, 
                                fontSize: 13, color: '333333', align: 'center', valign: 'top', 
                                fontFace: theme.bodyFont, wrap: true, breakLine: true, shrinkText: true 
                            });
                        });
                    }
                    break;

                case 'DATA_GRID':
                    addTitle(s.title);
                    if (isNativeVisual) break; // Fix: Don't double render fallback grid if native comparison table exists

                    // Normalize: if LLM gave a table instead of dataGrid, convert it
                    if (!s.dataGrid && s.table && s.table.headers && s.table.rows) {
                        s.dataGrid = s.table.rows.slice(0, 8).map(row => {
                            const cells = Array.isArray(row) ? row : Object.values(row);
                            return { label: cells[0] || "", value: cells[1] || "", detail: cells[2] || "" };
                        });
                        // Render as table instead for data_grid with tables
                        if (!s.dataGrid.length) s.dataGrid = null;
                    }
                    if (s.dataGrid) {
                        s.dataGrid.slice(0, 8).forEach((item, idx) => {
                            const row = Math.floor(idx / 4);
                            const col = idx % 4;
                            const x = SAFE_MARGIN + (col * 2.3);
                            const y = 1.6 + (row * 2.1);
                            slide.addShape(pres.ShapeType.rect, { x, y, w: 2.1, h: 1.8, fill: 'FFFFFF', line: { color: 'EEEEEE' } });
                            slide.addText(String(item.label || ""), { x: x + 0.1, y: y + 0.2, w: 1.9, fontSize: 11, bold: true, color: accent, fontFace: theme.headingFont, align: 'center' });
                            slide.addText(String(item.value || ""), { x: x + 0.1, y: y + 0.7, w: 1.9, fontSize: 22, bold: true, color: '1A1A1A', fontFace: theme.bodyFont, align: 'center' });
                        });
                    }
                    break;

                case 'BIG_FACT':
                    addTitle(s.title || s.stat_label || "");
                    // Normalize LLM hallucinated field names → bigFact
                    if (!s.bigFact && (s.stat_value || s.bigFact_value)) {
                        s.bigFact = { value: s.stat_value || s.bigFact_value || "—", label: s.stat_label || s.context_line || s.title || "" };
                    }
                    if (s.bigFact) {
                        slide.addText(String(s.bigFact.value || "0%"), {
                            x: 0, y: 2.0, w: '100%', h: 2.5,
                            fontSize: 70, bold: true, color: safeAccentForLightBg,
                            fontFace: font, align: 'center', valign: 'middle',
                            wrap: true, shrinkText: true
                        });
                        slide.addText(String(s.bigFact.label || "Key Metric"), {
                            x: 0, y: 5.0, w: '100%', h: 1.0,
                            fontSize: 24, color: contrastTextColor,
                            fontFace: font, align: 'center', valign: 'top',
                            wrap: true, shrinkText: true
                        });
                    }
                    break;

                case 'PROCESS_FLOW':
                    addTitle(s.title || "Process");
                    // Normalize LLM hallucinated field names
                    if (!s.processFlow && s.steps) {
                        s.processFlow = s.steps.map(st => ({ label: st.label || st.title || "", detail: st.description || st.detail || "" }));
                    }
                    if (s.processFlow) {
                        s.processFlow.slice(0, 4).forEach((step, idx) => {
                            const x = SAFE_MARGIN + (idx * 2.45);
                            slide.addShape(pres.ShapeType.roundRect, { x, y: 2.5, w: 2.2, h: 2.5, fill: 'FFFFFF', line: { color: accent, width: 2 }, rectRadius: 0.2 });
                            slide.addText(String(step.label || ""), { x: x + 0.1, y: 2.6, w: 2.0, fontSize: 16, bold: true, color: accent, align: 'center', fontFace: font });
                            slide.addText(String(step.detail || ""), { x: x + 0.1, y: 3.2, w: 2.0, h: 1.5, fontSize: 12, color: '333333', align: 'center', fontFace: font, valign: 'top' });
                            if (idx < 3) slide.addShape(pres.ShapeType.rightArrow, { x: x + 2.25, y: 3.5, w: 0.2, h: 0.2, fill: accent });
                        });
                    }
                    break;

                case 'QUADRANT': {
                    addTitle(s.title, { align: 'center' });
                    const quadrantLabels = s.quadrant_labels || ["Strength", "Weakness", "Projected", "Risk"];
                    [0, 1, 2, 3].forEach(idx => {
                        const row = Math.floor(idx / 2);
                        const col = idx % 2;
                        const x = SAFE_MARGIN + 0.5 + (col * 4.0);
                        const y = 1.6 + (row * 2.5);
                        slide.addShape(pres.ShapeType.rect, { x, y, w: 3.8, h: 2.3, fill: 'FFFFFF', line: { color: accent, width: 1 } });
                        slide.addText(quadrantLabels[idx], { x: x + 0.2, y: y + 0.1, w: 3.4, fontSize: 16, bold: true, color: accent, fontFace: theme.headingFont });
                        if (s.bullets && s.bullets[idx]) {
                            slide.addText(String(s.bullets[idx]), { 
                                x: x + 0.2, y: y + 0.6, w: 3.4, h: 1.5, 
                                fontSize: 14, color: '333333', fontFace: theme.bodyFont,
                                autoFit: true, breakLine: true, wrap: true, valign: 'top'
                            });
                        }
                    });
                    break;
                }

                case 'TIMELINE': {
                    addTitle(s.title);
                    const steps = s.timeline_steps || s.bullets || [];
                    slide.addShape(pres.ShapeType.line, { x: SAFE_MARGIN, y: 4.0, w: 9.0, h: 0, line: { color: accent, width: 3 } });
                    steps.slice(0, 5).forEach((step, idx) => {
                        const x = SAFE_MARGIN + (idx * 1.8);
                        const stepStr = typeof step === 'object' ? `${step.date || step.label || ''}\n${step.detail || step.title || step.text || ''}`.trim() : String(step);
                        slide.addShape(pres.ShapeType.ellipse, { x: x + 0.7, y: 3.8, w: 0.4, h: 0.4, fill: accent });
                        slide.addText(stepStr, { x: x, y: idx % 2 === 0 ? 3.0 : 4.5, w: 1.8, fontSize: 12, color: contrastTextColor, align: 'center', fontFace: theme.bodyFont });
                    });
                    break;
                }

                case 'DASHBOARD':
                    addTitle(s.title || "Performance Dashboard", { align: 'center' });
                    if (s.dashboardMetrics) {
                        s.dashboardMetrics.slice(0, 4).forEach((metric, idx) => {
                            const col = idx % 2;
                            const row = Math.floor(idx / 2);
                            const x = SAFE_MARGIN + 0.5 + (col * 4.4);
                            const y = 1.6 + (row * 2.2);
                            slide.addShape(pres.ShapeType.roundRect, { x, y, w: 4.0, h: 1.8, fill: 'F8F9FA', line: { color: 'E0E0E0', width: 1 }, rectRadius: 0.1 });
                            slide.addText(String(metric.label || "Metric"), { x: x + 0.2, y: y + 0.2, w: 3.6, fontSize: 16, color: '666666', fontFace: font });
                            slide.addText(String(metric.value || "0"), { x: x + 0.2, y: y + 0.6, w: 3.6, fontSize: 40, bold: true, color: safeAccentForLightBg, fontFace: font });
                            if (metric.trend) {
                                const isPositive = String(metric.trend).includes('+');
                                slide.addText(String(metric.trend), { x: x + 0.2, y: y + 1.3, w: 3.6, fontSize: 14, bold: true, color: isPositive ? '27AE60' : 'C0392B', fontFace: font });
                            }
                        });
                    }
                    break;

                case 'SECTION_DIVIDER':
                    slide.addShape(pres.ShapeType.rect, { x: 0, y: 0, w: '25%', h: '100%', fill: accent });
                    slide.addText(String(s.title || "Section"), {
                        x: '30%', y: '40%', w: '65%', h: '20%',
                        fontSize: 60, bold: true, color: contrastTextColor,
                        fontFace: font, align: 'left', valign: 'middle'
                    });
                    slide.addShape(pres.ShapeType.rect, { x: '30%', y: '65%', w: 2.0, h: 0.1, fill: accent });
                    break;

                case 'QUOTE': {
                    // Normalize LLM hallucinated field names
                    if (!s.title && s.quote_text) s.title = s.quote_text;
                    if (!s.bullets && s.attribution) s.bullets = ["", s.attribution];
                    slide.addShape(pres.ShapeType.rect, { x: '10%', y: '20%', w: 0.1, h: '60%', fill: accent });
                    slide.addText(String(`"${s.title || s.bullets?.[0] || 'Quote'}"`), {
                        x: '15%', y: '25%', w: '75%', h: '40%',
                        fontSize: 48, italic: true, bold: true, color: contrastTextColor,
                        fontFace: font, align: 'left', valign: 'middle'
                    });
                    if (s.bullets && s.bullets.length > 1) {
                        slide.addText(String(s.bullets[1]), {
                            x: '15%', y: '65%', w: '75%', fontSize: 24, bold: true, color: safeAccentForLightBg, fontFace: font
                        });
                    }
                    break;
                }

                case 'IMAGE_SPLIT': {
                    const splitPos = s.splitRatio || 50; // percentage
                    const imgOnLeft = s.imageSide !== 'right';
                    const textX = imgOnLeft ? (splitPos + 5) + '%' : '5%';
                    const textW = (100 - splitPos - 10) + '%';
                    const imgX = imgOnLeft ? '0%' : (100 - splitPos) + '%';

                    if (slideBase64Image) {
                        slide.addImage({ data: slideBase64Image, x: imgX, y: 0, w: splitPos + '%', h: '100%' });
                    }
                    slide.addText(String(s.title || ""), { x: textX, y: '20%', w: textW, fontSize: 32, bold: true, color: accent, fontFace: theme.headingFont });
                    const splitText = s.structured_notes || s.core_explanation || (s.bullets && s.bullets.length > 0 ? s.bullets : s.text) || "";
                    addText(splitText, { x: textX, y: '35%', w: textW });
                    break;
                }

                case 'IMAGE_FULL':
                    if (slideBase64Image) {
                        slide.addImage({ data: slideBase64Image, x: 0, y: 0, w: '100%', h: '100%' });
                    }
                    slide.addText(String(s.title || ""), {
                        x: 0, y: '80%', w: '100%', h: 1.0,
                        fontSize: 40, bold: true, color: 'FFFFFF',
                        fontFace: font, align: 'center', fill: { color: '000000', transparency: 60 }
                    });
                    break;

                case 'PROCESS_FLOW':
                case 'CONCEPT_MAP': {
                    addTitle(s.title);
                    if (s.subtitle) addText(s.subtitle, { y: '20%', fontSize: 20 });
                    
                    const flowSteps = s.visual_instruction || s.bullets || [];
                    if (Array.isArray(flowSteps) && flowSteps.length > 0) {
                        const stepWidth = 80 / flowSteps.length;
                        flowSteps.forEach((step, idx) => {
                            const xPos = 10 + (idx * stepWidth);
                            slide.addShape(pres.ShapeType.rect, { 
                                x: `${xPos}%`, y: '40%', w: `${stepWidth - 2}%`, h: '25%', 
                                fill: accent, 
                                line: { color: 'FFFFFF', width: 2 } 
                            });
                            slide.addText(String(step), { 
                                x: `${xPos}%`, y: '40%', w: `${stepWidth - 2}%`, h: '25%', 
                                fontSize: 18, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle' 
                            });
                            
                            // Draw connecting arrow if not last step
                            if (idx < flowSteps.length - 1) {
                                slide.addShape(pres.ShapeType.rightArrow, {
                                    x: `${xPos + stepWidth - 2.5}%`, y: '48%', w: '3%', h: '8%',
                                    fill: 'AAAAAA', line: { color: 'AAAAAA' }
                                });
                            }
                        });
                    } else {
                        // Fallback: render text content if flow steps array is empty so slide is NEVER blank
                        const fallbackContent = s.structured_notes || s.core_explanation || s.bullets || "";
                        if (fallbackContent) addText(fallbackContent, { y: 1.6 });
                    }
                    break;
                }



                case 'BULLETS':
                default: {
                    addTitle(s.title);
                    const hasCodeBlock = s.code_snippet && typeof s.code_snippet === 'string' && s.code_snippet.trim();
                    const hasSlideTable = s.table && s.table.headers && s.table.rows;
                    
                    let currentY = 1.6; // start below title
                    
                    // Determine text block width dynamically based on visuals
                    const hasVisualOnRight = (slideBase64Image || isNativeVisual) && hasTextContent && !explicitImageLayouts.includes(layout);
                    const textW = hasVisualOnRight ? 4.3 : 8.5; // if visual, half width. Else full width
                    
                    // [FIX] Calculate safe content height based on context
                    // Galgotias footer at y:5.3, so max bottom = 5.0. Height = 5.0 - currentY
                    const isGalgotiasCtx = data.client_context === 'Galgotias';
                    const safeContentH = isGalgotiasCtx ? (5.0 - currentY) : 4.8;
                    
                    if (s.structured_notes || s.core_explanation) {
                        const contentToRender = String(s.structured_notes || s.core_explanation);
                        
                        // Parse raw content lines
                        let rawLines = contentToRender.split(/\n|\\n/).map(l => l.trim()).filter(Boolean);
                        
                        // 1. Estimate visual lines based on text length and container width
                        let totalEstVisualLines = 0;
                        const charsPerLine = textW < 5.0 ? 40 : 80;
                        rawLines.forEach(line => {
                            totalEstVisualLines += Math.max(1, Math.ceil(line.length / charsPerLine));
                        });

                        // 2. Dynamic Typography & Line Spacing Scaling based on volume
                        let headingFontSize = 14;
                        let bodyFontSize = 12.5;
                        let lineSpacingPt = 15;
                        let maxAllowedLines = 14;

                        if (isGalgotiasCtx) {
                            if (totalEstVisualLines <= 5) {
                                headingFontSize = 13;
                                bodyFontSize = 11.5;
                                lineSpacingPt = 14;
                                maxAllowedLines = 8;
                            } else if (totalEstVisualLines <= 8) {
                                headingFontSize = 12;
                                bodyFontSize = 10.5;
                                lineSpacingPt = 12.5;
                                maxAllowedLines = 9;
                            } else if (totalEstVisualLines <= 12) {
                                headingFontSize = 11;
                                bodyFontSize = 10;
                                lineSpacingPt = 11.5;
                                maxAllowedLines = 10;
                            } else {
                                headingFontSize = 10;
                                bodyFontSize = 9.5;
                                lineSpacingPt = 11;
                                maxAllowedLines = 11;
                            }
                        } else {
                            if (totalEstVisualLines <= 8) {
                                headingFontSize = 14;
                                bodyFontSize = 13;
                                lineSpacingPt = 16;
                            } else if (totalEstVisualLines <= 12) {
                                headingFontSize = 12.5;
                                bodyFontSize = 11.5;
                                lineSpacingPt = 14;
                            } else {
                                headingFontSize = 11;
                                bodyFontSize = 10;
                                lineSpacingPt = 12;
                            }
                        }

                        // 3. Hard Safety Limit / Physical Visual Line Truncation Guard to prevent footer collision
                        let wasTruncated = false;
                        let accumulatedEstLines = 0;
                        const safeRawLines = [];
                        
                        for (const line of rawLines) {
                            const lineEst = Math.max(1, Math.ceil(line.length / charsPerLine));
                            if (accumulatedEstLines + lineEst > maxAllowedLines) {
                                wasTruncated = true;
                                break;
                            }
                            safeRawLines.push(line);
                            accumulatedEstLines += lineEst;
                        }
                        rawLines = safeRawLines;

                        const textObjects = [];
                        let isFirstElement = true;

                        for (const line of rawLines) {
                            const trimmed = line.trim();
                            if (!trimmed) continue;
                            
                            // Lines ending with ':' are sub-headings → bold, clean single line break
                            if (trimmed.endsWith(':') && trimmed.length < 80 && !trimmed.startsWith('-')) {
                                const headingText = (isFirstElement ? '' : '\n') + trimmed + '\n';
                                textObjects.push({ 
                                    text: headingText, 
                                    options: { bold: true, fontSize: headingFontSize, color: safeAccentForLightBg, fontFace: theme.headingFont, breakLine: true } 
                                });
                            }
                            // Lines starting with '- ' or '• ' or '* ' are bullet points
                            else if (trimmed.startsWith('- ') || trimmed.startsWith('• ') || trimmed.startsWith('* ')) {
                                const bulletText = trimmed.replace(/^[-•*]\s*/, '');
                                const colonSplit = bulletText.match(/^([^:]{3,40}):\s*(.+)$/);
                                if (colonSplit) {
                                    textObjects.push({ text: '  • ' + colonSplit[1] + ': ', options: { bold: true, fontSize: bodyFontSize, color: contrastTextColor, fontFace: theme.bodyFont, breakLine: false } });
                                    textObjects.push({ text: colonSplit[2] + '\n', options: { fontSize: bodyFontSize, color: contrastTextColor, fontFace: theme.bodyFont, breakLine: true } });
                                } else {
                                    textObjects.push({ text: '  • ' + bulletText + '\n', options: { fontSize: bodyFontSize, color: contrastTextColor, fontFace: theme.bodyFont, breakLine: true } });
                                }
                            }
                            // Numbered items
                            else if (/^\d+[.)]\s/.test(trimmed)) {
                                textObjects.push({ text: '  ' + trimmed + '\n', options: { fontSize: bodyFontSize, color: contrastTextColor, fontFace: theme.bodyFont, breakLine: true } });
                            }
                            // Regular text
                            else {
                                textObjects.push({ text: trimmed + '\n', options: { fontSize: bodyFontSize, color: contrastTextColor, fontFace: theme.bodyFont, breakLine: true } });
                            }
                            isFirstElement = false;
                        }

                        if (textObjects.length > 0) {
                            slide.addText(textObjects, {
                                x: SAFE_MARGIN, y: currentY, w: textW, h: safeContentH,
                                lineSpacing: lineSpacingPt, valign: 'top', wrap: true, autoFit: true, breakLine: true
                            });
                        } else {
                            slide.addText(contentToRender, {
                                x: SAFE_MARGIN, y: currentY, w: textW, h: safeContentH,
                                fontSize: bodyFontSize, color: contrastTextColor, fontFace: theme.bodyFont,
                                lineSpacing: lineSpacingPt, valign: 'top', wrap: true, autoFit: true, breakLine: true
                            });
                        }
                    } else {
                        // Absolute fallback for plain bullets
                        let b = s.bullets || s.text || s.content || s.description || s.details || [];
                        addText(b, { h: safeContentH, w: textW, fontSize: 13, lineSpacing: 15 });
                    }
                    
                    // Render visual data if present
                    if (s.visual && s.visual.type === 'process_flow' && Array.isArray(s.visual.data)) {
                        const flowSteps = s.visual.data;
                        const stepWidth = 8.0 / Math.max(1, flowSteps.length);
                        const flowY = isGalgotiasCtx ? 3.9 : 4.5;
                        const flowH = isGalgotiasCtx ? 1.0 : 1.2;
                        flowSteps.slice(0, 5).forEach((step, idx) => {
                            const x = SAFE_MARGIN + (idx * stepWidth);
                            const stepText = typeof step === 'string' ? step : step.label || step.title || JSON.stringify(step);
                            slide.addShape(pres.ShapeType.rect, { x, y: flowY, w: stepWidth - 0.2, h: flowH, fill: accent, line: { color: 'FFFFFF' } });
                            slide.addText(String(stepText), { x, y: flowY, w: stepWidth - 0.2, h: flowH, fontSize: 12, color: 'FFFFFF', align: 'center', valign: 'middle' });
                        });
                    }
                    break;
                }
            }

            // 5. CODE SNIPPET RENDERING (IDE-style dark code block)
            if (s.code_snippet && typeof s.code_snippet === 'string' && s.code_snippet.trim()) {
                let codeContent = s.code_snippet.trim();
                
                // Truncate excessively long code
                const lines = codeContent.split('\n');
                const maxLines = 18;
                if (lines.length > maxLines) {
                    codeContent = lines.slice(0, maxLines).join('\n') + '\n\n// ... (Code truncated for slide brevity) ...';
                }

                const hasBullets = s.bullets && Array.isArray(s.bullets) && s.bullets.length > 0;
                const codeY = hasBullets ? 4.0 : 1.8;
                
                // Ensure code box doesn't overflow slide bottom (5.0 max Y for Galgotias)
                const maxH = (isGalgotiasCtx ? 4.9 : 7.1) - codeY;
                const codeH = hasBullets ? Math.min(2.8, maxH) : Math.min(4.8, maxH);

                // Dark background box (VS Code Dark+ theme)
                slide.addShape(pres.ShapeType.roundRect, {
                    x: SAFE_MARGIN, y: codeY, w: 9.0, h: codeH,
                    fill: { color: '1E1E1E' },
                    line: { color: '3C3C3C', width: 1 },
                    rectRadius: 0.1
                });

                // Code editor title bar
                slide.addShape(pres.ShapeType.rect, {
                    x: SAFE_MARGIN, y: codeY, w: 9.0, h: 0.35,
                    fill: { color: '2D2D2D' }
                });

                // macOS-style window dots (red, yellow, green)
                slide.addShape(pres.ShapeType.ellipse, { x: SAFE_MARGIN + 0.15, y: codeY + 0.1, w: 0.15, h: 0.15, fill: { color: 'FF5F56' } });
                slide.addShape(pres.ShapeType.ellipse, { x: SAFE_MARGIN + 0.38, y: codeY + 0.1, w: 0.15, h: 0.15, fill: { color: 'FFBD2E' } });
                slide.addShape(pres.ShapeType.ellipse, { x: SAFE_MARGIN + 0.61, y: codeY + 0.1, w: 0.15, h: 0.15, fill: { color: '27C93F' } });

                // Code text in monospaced font
                slide.addText(codeContent, {
                    x: SAFE_MARGIN + 0.2, y: codeY + 0.45, w: 8.6, h: codeH - 0.55,
                    fontSize: 11, fontFace: 'Consolas',
                    color: 'D4D4D4', valign: 'top',
                    lineSpacing: 18, paraSpaceAfter: 2,
                    wrap: true, breakLine: true, shrinkText: true
                });
            }

            // 6. TABLE RENDERING ON SLIDE (Clean alternating-row table)
            if (s.table && s.table.headers && s.table.rows) {
                const hasBullets = s.bullets && Array.isArray(s.bullets) && s.bullets.length > 0;
                const hasCode = s.code_snippet && typeof s.code_snippet === 'string' && s.code_snippet.trim();
                let tableY = 1.8;
                if (hasBullets) tableY = isGalgotiasCtx ? 3.4 : 4.0;
                if (hasCode) tableY = Math.max(tableY, isGalgotiasCtx ? 3.4 : 4.0);

                const tableRows = [];

                // Header row with accent color
                tableRows.push(s.table.headers.map(h => ({
                    text: String(h || ''),
                    options: { bold: true, color: 'FFFFFF', fill: { color: accent }, fontSize: 11, fontFace: theme.bodyFont, align: 'center' }
                })));

                // Data rows with zebra striping
                s.table.rows.forEach((row, rowIdx) => {
                    const cells = Array.isArray(row) ? row : Object.values(row);
                    tableRows.push(cells.map(cell => ({
                        text: String(cell || ''),
                        options: { fontSize: 10, color: '333333', fill: { color: rowIdx % 2 === 0 ? 'F8F9FA' : 'FFFFFF' }, fontFace: theme.bodyFont }
                    })));
                });

                slide.addTable(tableRows, {
                    x: SAFE_MARGIN, y: tableY, w: 9.0,
                    border: { type: 'solid', pt: 0.5, color: 'DDDDDD' },
                    colW: Array(s.table.headers.length).fill(9.0 / s.table.headers.length),
                    autoPage: false
                });
            }

            // 7. GALGOTIAS QR CODE RENDERING
            if (s.is_activity || s.qr_url || String(s.title || '').toLowerCase().includes('activity') || String(s.title || '').toLowerCase().includes('reflection')) {
                try {
                    let qrDataUri;
                    
                    // If user uploaded images, pop the first one for this slide
                    if (data.assetMap && Object.keys(data.assetMap).length > 0) {
                        // Find the first image file
                        const imageKeys = Object.keys(data.assetMap).filter(k => k.match(/\.(png|jpg|jpeg|gif)$/i));
                        if (imageKeys.length > 0) {
                            const firstKey = imageKeys[0];
                            const buffer = data.assetMap[firstKey];
                            delete data.assetMap[firstKey]; // Pop it so next activity gets next image
                            
                            qrDataUri = `data:image/png;base64,${buffer.toString('base64')}`;
                            console.log(`[PPTX] Bound uploaded image ${firstKey} to slide ${s.title}`);
                        }
                    } 
                    
                    // Fallback to generating QR code if no image was uploaded but a URL exists
                    if (!qrDataUri && s.qr_url && s.qr_url.startsWith('http')) {
                        qrDataUri = await qrcode.toDataURL(s.qr_url, { width: 150, margin: 1 });
                    }

                    if (qrDataUri) {
                        // Place QR code in the bottom right area of the slide
                        slide.addImage({ data: qrDataUri, x: 8.0, y: 5.5, w: 1.5, h: 1.5 });
                        slide.addText("Scan for Activity", { x: 8.0, y: 7.1, w: 1.5, fontSize: 10, align: 'center', color: '333333', fontFace: theme.bodyFont });
                    }
                } catch (qrErr) {
                    console.warn(`[PPTX] Failed to render QR/uploaded image`, qrErr.message);
                }
            }

            // 8. ADD SPEAKER NOTES (For Engaging Lectures)
            if (s.speaker_notes) {
                try {
                    slide.addNotes(String(s.speaker_notes));
                } catch (notesErr) {
                    console.warn(`[PPTX] Failed to add speaker notes`, notesErr.message);
                }
            }

            // 9. ADD IMAGE SOURCE ATTRIBUTION
            if (imageSourceInfo) {
                try {
                    const attributionText = `Image Source: ${imageSourceInfo.provider} | License: ${imageSourceInfo.license}`;
                    slide.addText(attributionText, {
                        x: 0.1, y: 7.2, w: 7.0, fontSize: 8, color: '888888', fontFace: theme.bodyFont, align: 'left'
                    });
                } catch (attrErr) {
                    console.warn(`[PPTX] Failed to add image attribution`, attrErr.message);
                }
            }
        }
    }

    return await pres.write('nodebuffer');
};

// ==========================================
// MAIN EXPORT
// ==========================================

const PDFDocument = require("pdfkit");

const cleanPDFText = (txt) => {
    if (!txt) return '';
    return String(txt)
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/_([^_]+)_/g, '$1')
        .replace(/`([^`]+)`/g, '$1');
};

const renderPDFTable = (doc, block) => {
    if (!block.headers || !block.rows || !block.headers.length) return;

    const headers = block.headers.map(h => cleanPDFText(typeof h === 'string' ? h : (h?.label || h?.property || String(h || ''))));
    const rows = block.rows.map(row => (Array.isArray(row) ? row : Object.values(row)).map(c => cleanPDFText(String(c ?? ''))));

    const leftMargin = doc.page.margins.left || 50;
    const rightMargin = doc.page.margins.right || 50;
    const bottomMargin = doc.page.margins.bottom || 50;
    const pageWidth = doc.page.width;
    const pageHeight = doc.page.height;
    const availableWidth = pageWidth - leftMargin - rightMargin;
    const colCount = Math.max(headers.length, 1);
    const colWidth = availableWidth / colCount;
    const cellPadding = 6;

    // Check if we have enough room for header and at least 1 row
    const minRequiredHeight = 70;
    if (doc.y + minRequiredHeight > pageHeight - bottomMargin) {
        doc.addPage();
    }

    const drawHeader = () => {
        const headerY = doc.y;
        doc.font('Helvetica-Bold').fontSize(10);

        let maxHeaderH = 22;
        for (const h of headers) {
            const hHeight = doc.heightOfString(h, { width: colWidth - cellPadding * 2 });
            if (hHeight + cellPadding * 2 > maxHeaderH) {
                maxHeaderH = hHeight + cellPadding * 2;
            }
        }

        doc.save();
        doc.fillColor('#2d3436');
        doc.rect(leftMargin, headerY, availableWidth, maxHeaderH).fill();
        doc.restore();

        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(10);
        headers.forEach((h, i) => {
            const cellX = leftMargin + i * colWidth + cellPadding;
            const textY = headerY + cellPadding;
            doc.text(h, cellX, textY, {
                width: colWidth - cellPadding * 2,
                align: 'left'
            });
        });

        doc.y = headerY + maxHeaderH;
        doc.x = leftMargin;
    };

    drawHeader();

    // Draw rows
    doc.font('Helvetica').fontSize(9);
    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
        const row = rows[rIdx];

        doc.font('Helvetica').fontSize(9);
        let maxRowH = 20;
        for (let cIdx = 0; cIdx < colCount; cIdx++) {
            const cellText = row[cIdx] || '';
            const cellH = doc.heightOfString(cellText, { width: colWidth - cellPadding * 2 });
            if (cellH + cellPadding * 2 > maxRowH) {
                maxRowH = cellH + cellPadding * 2;
            }
        }

        if (doc.y + maxRowH > pageHeight - bottomMargin) {
            doc.addPage();
            drawHeader();
            doc.font('Helvetica').fontSize(9);
        }

        const rowY = doc.y;

        // Subtle alternating row background
        if (rIdx % 2 === 1) {
            doc.save();
            doc.fillColor('#f8f9fa');
            doc.rect(leftMargin, rowY, availableWidth, maxRowH).fill();
            doc.restore();
        }

        // Row bottom border
        doc.save();
        doc.strokeColor('#e9ecef').lineWidth(0.5);
        doc.moveTo(leftMargin, rowY + maxRowH).lineTo(leftMargin + availableWidth, rowY + maxRowH).stroke();
        doc.restore();

        // Draw cell texts
        doc.fillColor('#2d3436');
        for (let cIdx = 0; cIdx < colCount; cIdx++) {
            const cellText = row[cIdx] || '';
            const cellX = leftMargin + cIdx * colWidth + cellPadding;
            const textY = rowY + cellPadding;
            doc.text(cellText, cellX, textY, {
                width: colWidth - cellPadding * 2,
                align: 'left'
            });
        }

        doc.y = rowY + maxRowH;
        doc.x = leftMargin;
    }

    doc.moveDown(0.8);
    doc.x = leftMargin;
};

const generatePDFBuffer = async (data) => {
    return new Promise(async (resolve, reject) => {
        try {
            const doc = new PDFDocument({ margin: 50, size: 'A4', bufferPages: true });
            const buffers = [];
            doc.on('data', buffers.push.bind(buffers));
            doc.on('end', () => resolve(Buffer.concat(buffers)));

            const { title, sections, watermark, header, footer } = data;

            // Safe watermark helper preserving cursor position
            const renderWatermark = () => {
                if (!watermark) return;
                const savedX = doc.x;
                const savedY = doc.y;
                doc.save();
                doc.opacity(0.08).fontSize(50).font('Helvetica-Bold').fillColor('#e74c3c');
                doc.rotate(-45, { origin: [300, 400] });
                doc.text(watermark, 100, 400, { align: 'center', width: 400 });
                doc.restore();
                doc.x = savedX;
                doc.y = savedY;
            };

            // Helper for page numbers and footers
            doc.on('pageAdded', () => {
                renderWatermark();
            });

            // Watermark for first page
            renderWatermark();

            // Title
            let resolvedTitle = title;
            if (!resolvedTitle || /^(new document|document|report|untitled document)$/i.test(String(resolvedTitle).trim())) {
                resolvedTitle = data.topic 
                    || data.intent?.topic 
                    || (data.name ? String(data.name).replace(/\.(docx?|pptx?|xlsx?|pdf)$/i, '').replace(/[_-]/g, ' ').trim() : null)
                    || (sections && sections[0] && sections[0].heading ? String(sections[0].heading).replace(/^introduction\s+(to\s+)?/i, '').split(':')[0].trim() : null);
            }
            if (resolvedTitle) {
                doc.fontSize(24).font('Helvetica-Bold').fillColor('#2d3436').text(cleanPDFText(resolvedTitle), { align: 'center' });
                doc.moveDown(1.5);
            }

            if (sections && Array.isArray(sections)) {
                for (const sec of sections) {
                    if (sec.heading) {
                        const fontSize = sec.level === 1 ? 18 : 14;
                        if (doc.y + 60 > doc.page.height - doc.page.margins.bottom) {
                            doc.addPage();
                        }
                        doc.fontSize(fontSize).font('Helvetica-Bold').fillColor('#2d3436').text(cleanPDFText(sec.heading));
                        doc.moveDown(0.5);
                    }

                    if (sec.blocks && Array.isArray(sec.blocks)) {
                        for (const block of sec.blocks) {
                            switch (block.type) {
                                case 'cover_page':
                                    doc.addPage();
                                    doc.moveDown(4);
                                    if (block.logo_url) {
                                        try {
                                            const logoResult = await fetchImageAsBuffer(block.logo_url);
                                            const logoBuffer = logoResult?.buffer || (Buffer.isBuffer(logoResult) ? logoResult : null);
                                            if (logoBuffer) {
                                                try {
                                                    doc.image(logoBuffer, { fit: [150, 80], align: 'center' });
                                                    doc.x = doc.page.margins.left;
                                                } catch (renderErr) {
                                                    console.warn('[PDFExport] Logo rendering failed:', renderErr.message);
                                                }
                                            }
                                        } catch (logoErr) {
                                            console.warn('[PDFExport] Logo fetch failed:', logoErr.message);
                                        }
                                    }
                                    doc.fontSize(32).font('Helvetica-Bold').text(cleanPDFText(block.title || title || 'Report'), { align: 'center' });
                                    if (block.subtitle) doc.fontSize(16).font('Helvetica-Oblique').text(cleanPDFText(block.subtitle), { align: 'center' });
                                    doc.addPage();
                                    break;
                                case 'author_section':
                                    doc.fontSize(12).font('Helvetica-Bold').fillColor('#2f4f8f').text(cleanPDFText(block.author || 'Author'));
                                    if (block.role) doc.fontSize(10).font('Helvetica-Oblique').fillColor('#636e72').text(cleanPDFText(block.role));
                                    doc.moveDown(0.5);
                                    if (block.blocks) {
                                        for (const sub of block.blocks) {
                                            if (sub.type === 'paragraph') doc.fontSize(11).font('Helvetica').fillColor('#000').text(cleanPDFText(sub.text));
                                        }
                                    }
                                    break;
                                case 'toc':
                                    doc.fontSize(18).font('Helvetica-Bold').text(cleanPDFText(block.title || 'Table of Contents'));
                                    doc.moveDown(0.5);
                                    doc.fontSize(12).font('Helvetica').text("[Generated structure will follow...]");
                                    doc.moveDown();
                                    break;
                                case 'paragraph':
                                case 'styled_paragraph': {
                                    const fontSize = block.style?.fontSize ? Math.floor(block.style.fontSize / 2) : 11;
                                    if (doc.y + 25 > doc.page.height - doc.page.margins.bottom) {
                                        doc.addPage();
                                    }
                                    doc.fontSize(fontSize).font('Helvetica').fillColor('#2d3436').text(cleanPDFText(block.text || ''), { align: 'justify', lineGap: 2 });
                                    break;
                                }
                                case 'bullet':
                                    (block.items || []).forEach(item => {
                                        if (doc.y + 20 > doc.page.height - doc.page.margins.bottom) doc.addPage();
                                        doc.fontSize(11).font('Helvetica').fillColor('#2d3436').text(`• ${cleanPDFText(item)}`, { indent: 20 });
                                    });
                                    break;
                                case 'numbered':
                                    (block.items || []).forEach((item, idx) => {
                                        if (doc.y + 20 > doc.page.height - doc.page.margins.bottom) doc.addPage();
                                        doc.fontSize(11).font('Helvetica').fillColor('#2d3436').text(`${idx + 1}. ${cleanPDFText(item)}`, { indent: 20 });
                                    });
                                    break;
                                case 'subheading':
                                    if (doc.y + 40 > doc.page.height - doc.page.margins.bottom) doc.addPage();
                                    doc.fontSize(13).font('Helvetica-Bold').fillColor('#2d3436').text(cleanPDFText(block.text || ''));
                                    break;
                                case 'table':
                                case 'formula_table':
                                    renderPDFTable(doc, block);
                                    break;
                                case 'image': {
                                    const imgUrl = block.url || data.image_url;
                                    const isExampleUrl = imgUrl && (imgUrl.includes('example.com') || imgUrl.includes('placeholder') || imgUrl.includes('localhost') || imgUrl.includes('nurotra.com'));

                                    if (imgUrl && !isExampleUrl) {
                                        try {
                                            const imgResult = await fetchImageAsBuffer(imgUrl);
                                            const rawBuffer = imgResult?.buffer || (Buffer.isBuffer(imgResult) ? imgResult : null);
                                            if (rawBuffer) {
                                                try {
                                                    const maxImgH = 220;
                                                    const estimatedNeeded = maxImgH + (block.caption ? 35 : 15);
                                                    if (doc.y + estimatedNeeded > doc.page.height - doc.page.margins.bottom) {
                                                        doc.addPage();
                                                    }
                                                    
                                                    const imgAvailW = doc.page.width - doc.page.margins.left - doc.page.margins.right;
                                                    doc.image(rawBuffer, { fit: [imgAvailW, maxImgH], align: 'center' });
                                                    doc.x = doc.page.margins.left;
                                                    
                                                    if (block.caption) {
                                                        doc.moveDown(0.3);
                                                        doc.fontSize(9).font('Helvetica-Oblique').fillColor('#636e72').text(cleanPDFText(block.caption), {
                                                            align: 'center',
                                                            width: imgAvailW
                                                        });
                                                        doc.x = doc.page.margins.left;
                                                    }
                                                } catch (renderErr) {
                                                    console.warn('[PDFExport] doc.image rendering failed, falling back to caption:', renderErr.message);
                                                    if (block.caption) {
                                                        doc.fontSize(9).font('Helvetica-Oblique').fillColor('#555').text(`[Visual: ${cleanPDFText(block.caption)}]`, { align: 'center' });
                                                    }
                                                }
                                            } else if (block.caption) {
                                                doc.fontSize(9).font('Helvetica-Oblique').fillColor('#888').text(`[Visual: ${cleanPDFText(block.caption)}]`, { align: 'center' });
                                            }
                                        } catch (fetchErr) {
                                            console.warn('[PDFExport] Image fetch error:', fetchErr.message);
                                            if (block.caption) {
                                                doc.fontSize(9).font('Helvetica-Oblique').fillColor('#888').text(`[Visual: ${cleanPDFText(block.caption)}]`, { align: 'center' });
                                            }
                                        }
                                    } else if (block.caption) {
                                        doc.fontSize(9).font('Helvetica-Oblique').fillColor('#888').text(`[Visual: ${cleanPDFText(block.caption)}]`, { align: 'center' });
                                    }
                                    break;
                                }
                                case 'page_break':
                                    doc.addPage();
                                    break;
                            }
                            doc.moveDown(0.6);
                        }
                    }
                    if (sec.content) {
                        const hasRenderedText = Array.isArray(sec.blocks) && sec.blocks.some(b => 
                            ['paragraph', 'styled_paragraph', 'bullet', 'numbered', 'table', 'formula_table'].includes(b.type)
                        );
                        if (!hasRenderedText) {
                            if (doc.y + 30 > doc.page.height - doc.page.margins.bottom) doc.addPage();
                            doc.fontSize(11).font('Helvetica').fillColor('#2d3436').text(cleanPDFText(String(sec.content)), { align: 'justify', lineGap: 2 });
                            doc.moveDown(0.6);
                        }
                    }
                }
            }

            // Footer / Page numbers
            let pages = doc.bufferedPageRange();
            for (let i = 0; i < pages.count; i++) {
                doc.switchToPage(i);
                doc.page.margins.bottom = 0;
                doc.fontSize(8).font('Helvetica').fillColor('grey').text(
                    `Page ${i + 1} of ${pages.count}`,
                    50,
                    doc.page.height - 35,
                    { align: 'center', width: doc.page.width - 100, lineBreak: false }
                );
                if (footer) {
                    doc.text(
                        footer.replace('{{file_name}}', data.fileName || ''),
                        50,
                        doc.page.height - 48,
                        { align: 'center', width: doc.page.width - 100, lineBreak: false }
                    );
                }
            }

            doc.end();
        } catch (err) {
            reject(err);
        }
    });
};

/**
 * Generate a file buffer from document data without touching disk.
 * @param {Object} docData - The document object (name, type, content, rawStructure)
 * @param {string} formatOverride - Optional: 'docx', 'xlsx', 'pptx'
 * @returns {{ buffer: Buffer, ext: string, mimeType: string, fileName: string }}
 */
const generateBuffer = async (docData, formatOverride) => {
    const type = docData.type || 'docx';
    // Normalize format input
    let normalizedFormat = formatOverride ? formatOverride.toLowerCase().replace('.', '') : null;
    if (normalizedFormat === 'pbi') normalizedFormat = 'xlsx';
    if (normalizedFormat === 'doc' || normalizedFormat === 'word' || normalizedFormat === 'docs' || normalizedFormat === 'report') normalizedFormat = 'docx';
    if (normalizedFormat === 'ppt' || normalizedFormat === 'presentation' || normalizedFormat === 'slides') normalizedFormat = 'pptx';
    if (normalizedFormat === 'xls' || normalizedFormat === 'excel' || normalizedFormat === 'sheet') normalizedFormat = 'xlsx';

    // Choose final format based on override or document default
    const finalFormat = normalizedFormat || (type === 'excel' ? 'xlsx' : type === 'ppt' ? 'pptx' : type === 'dashboard' ? 'xlsx' : 'docx');
    const ext = '.' + finalFormat;

    const mimeMap = {
        '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        '.pdf': 'application/pdf'
    };

    const mimeType = mimeMap[ext] || 'application/octet-stream';
    let cleanBase = String(docData.name || docData.title || "Document").replace(/\.(docx?|pptx?|xlsx?|pdf)$/i, '').replace(/[<>:"/\\|?*]/g, '_').trim();
    if (!cleanBase) cleanBase = "Document";
    const fileName = `${cleanBase}${ext}`;

    // Handle Dashboard specialized export
    if (type === 'dashboard') {
        const dashboardExportService = require('./dashboardExportService');
        const dashboardStructure = typeof docData.rawStructure === 'string' ? JSON.parse(docData.rawStructure) : docData.rawStructure;
        const buffer = await dashboardExportService.exportDashboard(dashboardStructure, finalFormat.replace('.', ''));
        return { buffer, ext, mimeType, fileName };
    }

    const structure = rescueToFormat(docData, ext);
    normalizeContent(structure);

    let buffer;
    if (ext === '.xlsx') buffer = await generateExcelBuffer(structure);
    else if (ext === '.pptx') buffer = await generatePPTBuffer(structure);
    else if (ext === '.pdf') buffer = await generatePDFBuffer(structure);
    else buffer = await generateWordBuffer(structure);

    return { buffer, ext, mimeType, fileName };
};


// ==========================================
// R2 CLOUD STORAGE INTEGRATION
// ==========================================

const getS3Client = () => {
    if (!process.env.R2_ENDPOINT || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY) {
        return null;
    }
    return new S3Client({
        region: 'auto',
        endpoint: process.env.R2_ENDPOINT,
        credentials: {
            accessKeyId: process.env.R2_ACCESS_KEY_ID,
            secretAccessKey: process.env.R2_SECRET_ACCESS_KEY
        }
    });
};

const exportAndUpload = async (docName, type, rawStructure, preGeneratedBuffer = null) => {
    const s3Client = getS3Client();
    if (!s3Client) {
        console.warn('[CloudExport] R2 credentials not provided, falling back to on-the-fly generation');
        return null; // Return null so the system knows to fallback to old behavior
    }

    if (type === 'doc' || type === 'word') type = 'docx';
    else if (type === 'ppt') type = 'pptx';
    else if (type === 'excel') type = 'xlsx';
    if (!['docx', 'pptx', 'xlsx', 'pdf'].includes(type)) type = 'docx';

    let buffer = preGeneratedBuffer;
    
    if (!buffer) {
        const ext = `.${type}`;
        const docData = { rawStructure, name: docName, type };
        
        const structure = rescueToFormat(docData, ext);
        normalizeContent(structure);

        // Bubble up intent manually if it exists for direct generator calls
        const intentData = (rawStructure && rawStructure.intent) || {};
        structure.client_context = structure.client_context || intentData.client_context || rawStructure?.client_context;
        structure.galgotias_metadata = structure.galgotias_metadata || intentData.galgotias_metadata || rawStructure?.galgotias_metadata;

        if (ext === '.xlsx') buffer = await generateExcelBuffer(structure);
        else if (ext === '.pptx') buffer = await generatePPTBuffer(structure);
        else buffer = await generateWordBuffer(structure);
    }

    const cleanDocName = String(docName || "Document").replace(/\.(docx?|pptx?|xlsx?|pdf)$/i, '').replace(/[^a-zA-Z0-9]/g, '_');
    const key = `workspace/${Date.now()}-${cleanDocName}.${type}`;
    const bucket = process.env.R2_BUCKET_NAME || 'nurotra-workspace';
    
    const command = new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: buffer,
        ContentType: type === 'docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' 
            : type === 'pptx' ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
            : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    
    await s3Client.send(command);
    console.log(`[CloudExport] Successfully uploaded ${key} to R2 bucket ${bucket}`);
    return key;
};

const generateSignedUrl = async (key) => {
    if (!key) return null;
    const s3Client = getS3Client();
    if (!s3Client) return null;
    
    const bucket = process.env.R2_BUCKET_NAME || 'nurotra-workspace';
    const command = new GetObjectCommand({ Bucket: bucket, Key: key });
    
    // URL expires in 1 hour
    return await getSignedUrl(s3Client, command, { expiresIn: 3600 });
};

module.exports = {
    generateBuffer,
    generateWordBuffer,
    generateExcelBuffer,
    generatePPTBuffer,
    generatePDFBuffer,
    exportAndUpload,
    generateSignedUrl,
    shortenTitleForSlide
};

