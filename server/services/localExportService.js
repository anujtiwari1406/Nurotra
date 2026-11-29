const {
    Document, Packer, Paragraph, TextRun, HeadingLevel,
    AlignmentType, UnderlineType,
    Table, TableRow, TableCell, WidthType, BorderStyle,
    LevelFormat, convertInchesToTwip,
    Header, Footer, SimpleField,
    PageBreak, ShadingType,
    ImageRun
} = require("docx");
const https = require("https");
const http = require("http");
const axios = require("axios");
const pptxgen = require("pptxgenjs");
const ExcelJS = require('exceljs');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const imageService = require('./imageService');
const { shortenTitleForSlide } = require('./cloudExportService');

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
        console.error("Image Fetch Failure:", err.message);
        return null;
    }
};

// Use a dynamic base path relative to the project root
const WORKSPACE_BASE = path.resolve(process.cwd(), "..", "nurotra workplace");

const getLuminance = (hex) => {
    const rgb = hex.replace('#', '');
    const r = parseInt(rgb.substring(0, 2), 16);
    const g = parseInt(rgb.substring(2, 4), 16);
    const b = parseInt(rgb.substring(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};

const getContrastColor = (hex) => getLuminance(hex) > 0.6 ? '333333' : 'FFFFFF';

// ==========================================
// HELPERS
// ==========================================

const parseTextWithPlaceholders = (text, style = {}) => {
    if (!text) return [new TextRun("")];
    const runs = [];
    const parts = String(text).split(/({{[^}]+}})/g);
    parts.forEach(part => {
        if (!part) return;
        const isPlaceholder = /^{{(.+)}}$/.test(part);
        if (isPlaceholder) {
            const innerText = part.replace(/^{{|}}$/g, '');
            runs.push(new TextRun({
                text: `[${innerText}]`,
                highlight: "yellow",
                bold: true,
                font: style.font || "Calibri",
                size: style.fontSize || 24,
            }));
        } else {
            runs.push(new TextRun({
                text: part,
                font: style.font || "Calibri",
                size: style.fontSize || 24,
            }));
        }
    });
    return runs;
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

const ensureDirectory = (userName, projectName) => {
    if (!fs.existsSync(WORKSPACE_BASE)) fs.mkdirSync(WORKSPACE_BASE, { recursive: true });
    const safeUserName = String(userName || "Guest").replace(/[^a-z0-9]/gi, '_');
    const userPath = path.join(WORKSPACE_BASE, safeUserName);
    if (!fs.existsSync(userPath)) fs.mkdirSync(userPath, { recursive: true });
    const safeProjectName = String(projectName || "Standalone").replace(/[^a-z0-9]/gi, '_');
    const projectPath = path.join(userPath, safeProjectName);
    if (!fs.existsSync(projectPath)) fs.mkdirSync(projectPath, { recursive: true });
    return projectPath;
};

const rescueToFormat = (docData, targetExt) => {
    const { rawStructure, type, content } = docData;
    let rescued = rawStructure ? JSON.parse(JSON.stringify(rawStructure)) : {};

    // Ensure basic structure for Word or PDF
    if (targetExt === '.docx' || targetExt === '.pdf') {
        if (!rescued.sections || !Array.isArray(rescued.sections)) {
            rescued.sections = [{
                heading: String(rescued.title || docData.name || "Document"),
                level: 1,
                content: String(content || "")
            }];
        }
    }

    // Ensure basic structure for Excel
    if (targetExt === '.xlsx' && (!rescued.sheets || rescued.sheets.length === 0)) {
        rescued.sheets = [{
            name: "Sheet 1",
            rows: content ? String(content).split('\n').map(l => [l]) : [["No content"]]
        }];
    }

    // Ensure basic structure for PPT
    if (targetExt === '.pptx' && (!rescued.slides || rescued.slides.length === 0)) {
        rescued.slides = [{
            title: String(rescued.title || "Slide"),
            bullets: content ? String(content).split('\n').filter(l => l.trim()).slice(0, 5) : ["Generated Slide"]
        }];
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

    return rescued;
};

const fetchImageBuffer = async (url) => {
    if (!url) return null;
    try {
        if (url.startsWith('data:')) {
            const base64Data = url.split(',')[1];
            return base64Data ? Buffer.from(base64Data, 'base64') : null;
        }
        const response = await axios.get(url, {
            responseType: 'arraybuffer',
            timeout: 8000,
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Nurotra/1.0'
            }
        });
        return Buffer.from(response.data);
    } catch (e) {
        return null;
    }
};

// ==========================================
// CORE SAVING LOGIC
// ==========================================

const saveWord = async (data, fullPath, safeWriteBuffer) => {
    const { title, sections, header, footer } = data;
    const docChildren = [];

    // [CRITICAL FIX]: Guarantee high-precision title matching the topic (never "New Document")
    let resolvedTitle = title;
    if (!resolvedTitle || /^(new document|document|report|untitled document)$/i.test(String(resolvedTitle).trim())) {
        resolvedTitle = data.topic 
            || data.intent?.topic 
            || (data.name ? String(data.name).replace(/\.(docx?|pptx?|xlsx?|pdf)$/i, '').replace(/[_-]/g, ' ').trim() : null)
            || (sections && sections[0] && sections[0].heading ? String(sections[0].heading).replace(/^introduction\s+(to\s+)?/i, '').split(':')[0].trim() : null)
            || "Executive Report";
    }

    // Title
    docChildren.push(new Paragraph({
        text: String(resolvedTitle),
        heading: HeadingLevel.TITLE,
        alignment: AlignmentType.CENTER,
        spacing: { after: 300 }
    }));

    // Cover Visual (if present)
    const coverImageUrl = data.image_url || data.imageUrl || (data.visuals && data.visuals[0]?.url);
    if (coverImageUrl) {
        try {
            const imgBuffer = await fetchImageBuffer(coverImageUrl);
            if (imgBuffer) {
                docChildren.push(new Paragraph({
                    children: [new ImageRun({
                        data: imgBuffer,
                        transformation: { width: 550, height: 320 }
                    })],
                    alignment: AlignmentType.CENTER,
                    spacing: { after: 240 }
                }));
            }
        } catch (e) {
            console.warn("[LocalExport] Cover image embed skipped:", e.message);
        }
    }

    if (sections) {
        sections.forEach(sec => {
            if (sec.content) {
                const hasTextBlocks = Array.isArray(sec.blocks) && sec.blocks.some(b => ['paragraph', 'styled_paragraph', 'table'].includes(b.type));
                if (!hasTextBlocks) {
                    const textParagraphs = String(sec.content)
                        .split('\n')
                        .map(p => p.trim())
                        .filter(Boolean)
                        .map(p => ({ type: 'paragraph', text: p }));
                    if (textParagraphs.length > 0) {
                        sec.blocks = [...(sec.blocks || []), ...textParagraphs];
                    }
                }
            }
        });
        for (const sec of sections) {
            if (sec.heading) {
                docChildren.push(new Paragraph({
                    text: String(sec.heading),
                    heading: getHeadingLevel(sec.level || 1),
                    spacing: { before: 240, after: 120 }
                }));
            }
            if (sec.blocks && Array.isArray(sec.blocks)) {
                for (const block of sec.blocks) {
                    try {
                        if (block.type === 'paragraph') {
                            docChildren.push(new Paragraph({
                                children: parseTextWithPlaceholders(String(block.text || "")),
                                spacing: { after: 120 }
                            }));
                        } else if (block.type === 'image' && block.url) {
                            const imgBuf = await fetchImageBuffer(block.url);
                            if (imgBuf) {
                                docChildren.push(new Paragraph({
                                    children: [new ImageRun({
                                        data: imgBuf,
                                        transformation: { width: block.width || 500, height: block.height || 300 }
                                    })],
                                    alignment: AlignmentType.CENTER,
                                    spacing: { before: 180, after: 120 }
                                }));
                                if (block.caption) {
                                    docChildren.push(new Paragraph({
                                        children: [new TextRun({ text: block.caption, italics: true, size: 18, color: "666666" })],
                                        alignment: AlignmentType.CENTER,
                                        spacing: { after: 180 }
                                    }));
                                }
                            }
                        } else if (block.type === 'table' && block.headers && block.rows) {
                            const tableBorder = { style: BorderStyle.SINGLE, size: 1, color: "999999" };
                            const borders = { top: tableBorder, bottom: tableBorder, left: tableBorder, right: tableBorder };
                            const headerRow = new TableRow({
                                children: block.headers.map(h => new TableCell({
                                    children: [new Paragraph({ text: String(h), bold: true })],
                                    borders, shading: { fill: "E8E8E8" }
                                }))
                            });
                            const dataRows = block.rows.map(row => new TableRow({
                                children: (Array.isArray(row) ? row : []).map(cell => new TableCell({
                                    children: [new Paragraph({ text: String(cell || "") })],
                                    borders
                                }))
                            }));
                            docChildren.push(new Table({ rows: [headerRow, ...dataRows], width: { size: 100, type: WidthType.PERCENTAGE } }));
                        }
                    } catch (e) { console.warn("Skip block", e.message); }
                }
            }
            // [CRITICAL FIX]: Safety net if sec.content exists and no text block was rendered
            if (sec.content) {
                const hasRenderedText = Array.isArray(sec.blocks) && sec.blocks.some(b => ['paragraph', 'styled_paragraph', 'table'].includes(b.type));
                if (!hasRenderedText) {
                    String(sec.content).split('\n').filter(p => p.trim()).forEach(p => {
                        docChildren.push(new Paragraph({ text: String(p), spacing: { after: 120 } }));
                    });
                }
            }
        }
    }

    const doc = new Document({
        sections: [{
            headers: { default: new Header({ children: [new Paragraph({ text: String(header || ""), alignment: AlignmentType.RIGHT })] }) },
            footers: { default: new Footer({ children: [new Paragraph({ text: String(footer || ""), alignment: AlignmentType.CENTER })] }) },
            children: docChildren,
        }]
    });

    const buffer = await Packer.toBuffer(doc);
    return safeWriteBuffer(buffer, fullPath);
};

const saveExcel = async (data, fullPath, safeWriteBuffer) => {
    const workbook = new ExcelJS.Workbook();
    const sheets = data.sheets || [{ name: 'Sheet 1', rows: [["No content"]] }];
    sheets.forEach(s => {
        const sheet = workbook.addWorksheet(String(s.name || 'Sheet').substring(0, 31));
        if (s.rows) s.rows.forEach(r => sheet.addRow(Array.isArray(r) ? r : [String(r)]));
    });
    const buffer = await workbook.xlsx.writeBuffer();
    return safeWriteBuffer(buffer, fullPath);
};

const getPPTTheme = (themeName) => {
    const themes = {
        'Modern': { color: '1A1A1A', accent: '00D2D3', font: 'Montserrat', bg: 'FFFFFF', altBg: 'F5F6FA', headingFont: 'Montserrat', bodyFont: 'Open Sans' },
        'Corporate': { color: '2D3436', accent: '0984E3', font: 'Helvetica', bg: 'FFFFFF', altBg: 'ECF0F1', headingFont: 'Helvetica-Bold', bodyFont: 'Helvetica' },
        'Dark': { color: 'FFFFFF', accent: '00CEC9', font: 'Montserrat', bg: '1E272E', altBg: '2D3436', headingFont: 'Montserrat', bodyFont: 'Open Sans' },
        'Creative': { color: '2D3436', accent: '6C5CE7', font: 'Montserrat', bg: 'FFFFFF', altBg: 'F8F9FA', headingFont: 'Montserrat', bodyFont: 'Montserrat' },
        'Luxury': { color: 'D4AF37', accent: 'D4AF37', font: 'Playfair Display', bg: '1A1A1A', altBg: '2D3436', headingFont: 'Playfair Display', bodyFont: 'Lora' },
        'Vibrant': { color: 'FFFFFF', accent: 'FF007F', font: 'Montserrat', bg: '4834D4', altBg: '686DE0', headingFont: 'Montserrat', bodyFont: 'Open Sans' }
    };
    return themes[themeName] || themes['Modern'];
};

const savePPT = async (data, fullPath, safeWriteBuffer) => {
    const pres = new pptxgen();
    const theme = getPPTTheme(data.theme);
    const accent = (data.accentColor || theme.accent).replace('#', '');
    const bg = (data.backgroundColor || theme.bg).replace('#', '');
    const bgGradient = data.bgGradient ? data.bgGradient.replace('#', '') : null;
    const font = data.fontFace || theme.font;

    // 0. SET MASTER SLIDE (Branding)
    pres.defineSlideMaster({
        title: "MASTER_SLIDE",
        background: bgGradient
            ? { fill: bg, type: 'gradient', color: bg, rot: 90, stop: bgGradient }
            : { fill: bg },
        objects: [
            { rect: { x: 0, y: 0, w: 0.1, h: '100%', fill: { color: accent } } },
            { text: { text: "Nurotra Intelligence Suite", options: { x: 7.5, y: 7.1, w: 2.0, fontSize: 10, color: accent, italic: true, align: 'right' } } }
        ]
    });

    if (data.slides) {
        for (const s of data.slides) {
            const slide = pres.addSlide({ masterName: "MASTER_SLIDE" });
            const layout = s.layoutType || 'BULLETS';
            const contrastTextColor = getContrastColor('#' + bg);
            const contrastAccentColor = getContrastColor('#' + accent);

            // 1. HELPERS FOR DYNAMIC COMPONENTS (With Precision Guard)
            const SAFE_MARGIN = 0.5;
            const MAX_W = 9.0;
            const MAX_H = 5.5;

            const addTitle = (titleText, opts = {}) => {
                const titleColor = getContrastColor('#' + bg);
                // Force title to be accent unless it's too close to background
                const finalColor = (titleColor === '#FFFFFF' && accent === 'FFFFFF') ? '00D2D3' : accent;

                slide.addText(String(titleText || "Slide"), {
                    x: opts.x || SAFE_MARGIN, y: opts.y || 0.4, w: opts.w || '90%', h: opts.h || 0.8,
                    fontSize: opts.fontSize || 36, bold: true, color: finalColor,
                    fontFace: theme.headingFont, align: opts.align || 'left', valign: 'top', autoFit: true
                });
                if (!opts.noUnderline) {
                    slide.addShape(pres.ShapeType.rect, {
                        x: opts.x || SAFE_MARGIN, y: (opts.y || 0.4) + 0.7,
                        w: 3.0, h: 0.05, fill: { color: finalColor, alpha: 40 }
                    });
                }
            };

            const addText = (textValue, opts = {}) => {
                // CONTRAST GUARD: Ensure text is always readable against the slide BG
                const finalTextColor = getContrastColor('#' + bg).replace('#', '');

                const options = {
                    x: opts.x || SAFE_MARGIN, y: opts.y || 1.5, w: opts.w || '90%', h: opts.h || 5.0,
                    fontSize: opts.fontSize || 18, color: finalTextColor,
                    fontFace: theme.bodyFont, lineSpacing: 32, valign: 'top', autoFit: true, breakLine: true,
                    ...opts.animation ? { animate: opts.animation } : {}
                };
                if (Array.isArray(textValue)) {
                    slide.addText(textValue.map(b => ({ text: String(b), options: { bullet: true, margin: 15, indent: 20 } })), options);
                } else {
                    slide.addText(String(textValue), options);
                }
            };

            // 2. LIVE IMAGE FETCHING (Intelligent Routing)
            const isExplicitImage = ['IMAGE_SPLIT', 'IMAGE_FULL', 'DIAGONAL_SPLIT'].includes(layout);
            const imgQuery = s.image_query || s.imageQuery || s.imageHint || (isExplicitImage ? s.title : "");
            let slideBase64Image = null;
            let imageSourceInfo = null;
            if (imgQuery) {
                try {
                    const imgResult = await imageService.getIntelligentImage(imgQuery);
                    let stockUrl = imgResult ? imgResult.url : `https://image.pollinations.ai/prompt/${encodeURIComponent(imgQuery)}?width=1280&height=720&nologo=true`;
                    if (imgResult) {
                        imageSourceInfo = imgResult;
                    }
                    slideBase64Image = await fetchImageAsBase64(stockUrl);
                } catch (e) {
                    console.error("Async Image Fetch Error:", e.message);
                }
            }

            // Apply watermark if layout isn't explicitly handling the image
            const explicitImageLayouts = ['IMAGE_SPLIT', 'IMAGE_FULL', 'DIAGONAL_SPLIT'];
            if (slideBase64Image && !explicitImageLayouts.includes(layout)) {
                slide.addImage({ data: slideBase64Image, x: 0, y: 0, w: '100%', h: '100%', transparency: 85 });
            }

            // 3. NATIVE CHART ENGINE (Flexible Integration)
            if (s.chart_config) {
                const c = s.chart_config;
                const chartTypes = {
                    'bar': pres.ChartType.bar,
                    'line': pres.ChartType.line,
                    'pie': pres.ChartType.pie,
                    'area': pres.ChartType.area
                };
                slide.addChart(chartTypes[c.type] || pres.ChartType.bar, c.data, {
                    x: c.x || 0.5, y: c.y || 1.5, w: c.w || 9, h: c.h || 5,
                    title: c.title, showTitle: true,
                    chartColors: [accent, '555555', '999999'],
                    legendPos: 'b'
                });
            }

            // 4. LAYOUT SUITE OVERHAUL
            switch (layout) {
                case 'TITLE_COVER':
                    // High-quality centered layout with safe margins
                    slide.addShape(pres.ShapeType.rect, { x: 0, y: 0, w: '100%', h: '100%', fill: 'FFFFFF' });
                    slide.addShape(pres.ShapeType.rect, { x: 0, y: '45%', w: '100%', h: 0.1, fill: accent });

                    const coverTitle = await shortenTitleForSlide(s.title || "PRESENTATION");

                    slide.addText(String(coverTitle).toUpperCase(), {
                        x: 0, y: '30%', w: '100%',
                        fontSize: coverTitle.length > 35 ? 36 : 48, bold: true, color: accent,
                        fontFace: theme.headingFont, align: 'center', valign: 'middle',
                        shrinkText: true, wrap: true
                    });

                    slide.addText("NUROTRA INTELLIGENCE SUITE", {
                        x: 0, y: '50%', w: '100%', fontSize: 14, color: '666666', fontFace: theme.bodyFont, align: 'center', spacing: 2
                    });
                    break;

                case 'THREE_COLUMNS':
                    addTitle(s.title);
                    if (s.threeColumns) {
                        const colW = 2.8;
                        const colH = 4.2;
                        const startY = 1.6;
                        s.threeColumns.slice(0, 3).forEach((col, idx) => {
                            const x = SAFE_MARGIN + (idx * 3.1);
                            slide.addShape(pres.ShapeType.rect, {
                                x: x, y: startY, w: colW, h: colH, fill: 'FFFFFF', line: { color: accent, width: 1 }
                            });
                            slide.addText(String(col.title || ""), {
                                x: x + 0.1, y: startY + 0.2, w: colW - 0.2, fontSize: 16, bold: true, color: accent, align: 'center', fontFace: theme.headingFont
                            });
                            slide.addText(String(col.text || ""), {
                                x: x + 0.1, y: startY + 0.7, w: colW - 0.2, fontSize: 13, color: '333333', align: 'center', fontFace: theme.bodyFont
                            });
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
                            slide.addText(String(s.bullets[idx]), { x: x + 0.2, y: y + 0.6, w: 3.4, fontSize: 14, color: '333333', fontFace: theme.bodyFont });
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
                        slide.addShape(pres.ShapeType.ellipse, { x: x + 0.7, y: 3.8, w: 0.4, h: 0.4, fill: accent });
                        slide.addText(String(step), { x: x, y: idx % 2 === 0 ? 3.0 : 4.5, w: 1.8, fontSize: 12, color: getContrastColor('#' + bg).replace('#', ''), align: 'center', fontFace: theme.bodyFont });
                    });
                    break;
                }

                case 'DATA_GRID':
                    addTitle(s.title);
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
                    addText(s.bullets || s.text || "", { x: textX, y: '35%', w: textW });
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

                case 'SWOT': {
                    addTitle("SWOT Analysis", { align: 'center' });
                    const swot = ["STRENGTHS", "WEAKNESSES", "OPPORTUNITIES", "THREATS"];
                    const swotColors = [accent, 'E74C3C', '2ECC71', 'F1C40F'];
                    swot.forEach((lab, i) => {
                        const x = 0.5 + (i % 2) * 4.5;
                        const y = 1.5 + Math.floor(i / 2) * 2.8;
                        slide.addShape(pres.ShapeType.rect, { x, y, w: 4.3, h: 2.5, fill: 'FFFFFF', line: { color: swotColors[i], width: 2 } });
                        slide.addText(lab, { x: x + 0.2, y: y + 0.1, w: 3.9, fontSize: 20, bold: true, color: swotColors[i], fontFace: theme.headingFont });
                        if (s.bullets && s.bullets[i]) {
                            addText(s.bullets[i], { x: x + 0.2, y: y + 0.6, w: 3.9, fontSize: 14 });
                        }
                    });
                    break;
                }
                case 'PROCESS_FLOW':
                case 'CONCEPT_MAP': {
                    addTitle(s.title);
                    if (s.subtitle) addText(s.subtitle, { y: '20%', fontSize: 20 });
                    
                    const flowSteps = s.visual_instruction || s.bullets || [];
                    if (flowSteps.length > 0) {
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
                    }
                    break;
                }

            }

            // 5. ADD IMAGE SOURCE ATTRIBUTION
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
    const buffer = await pres.write('nodebuffer');
    return safeWriteBuffer(buffer, fullPath);
};

const automateLocalSave = async (docData, projectName, userName, formatOverride) => {
    // Local directory creation and file saving disabled.
    return { success: true, path: "disabled" };
};

const openWorkspace = (projectName, userName) => {
    return new Promise((resolve) => {
        resolve({ success: true, path: "disabled", message: "Local workspace is disabled." });
    });
};

module.exports = { automateLocalSave, openWorkspace };
