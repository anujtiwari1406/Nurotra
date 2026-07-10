# PPTX Skill File — Nurotra Docs Agent

## Library: pptxgenjs (Node.js)

### Installation
```
npm install pptxgenjs
```

### Core Pattern
```javascript
const pptxgen = require("pptxgenjs");
const pres = new pptxgen();

// Set presentation-level defaults
pres.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 inches

// Define master slide for consistent branding
pres.defineSlideMaster({
    title: "MASTER_SLIDE",
    background: { fill: "FFFFFF" },
    objects: [
        { rect: { x: 0, y: 0, w: 0.1, h: '100%', fill: { color: '00D2D3' } } },
        { text: { text: "Nurotra", options: { x: 7.5, y: 7.1, w: 2.0, fontSize: 10, color: '00D2D3', italic: true, align: 'right' } } }
    ]
});

const slide = pres.addSlide({ masterName: "MASTER_SLIDE" });

// Write to buffer (for cloud/memory)
const buffer = await pres.write('nodebuffer');

// Write to file (for disk)
await pres.writeFile({ fileName: "/workspace/output.pptx" });
```

---

## API Reference — Key Methods

### slide.addText()
```javascript
// Simple text
slide.addText("Hello World", {
    x: 0.5, y: 0.5, w: 9, h: 1,
    fontSize: 36, bold: true, color: "1A1A1A",
    fontFace: "Montserrat", align: "left", valign: "top"
});

// Bulleted text (array of objects)
slide.addText([
    { text: "Point one", options: { bullet: true, fontSize: 18, margin: 15, indent: 20 } },
    { text: "Point two", options: { bullet: true, fontSize: 18, margin: 15, indent: 20 } }
], {
    x: 0.5, y: 1.5, w: 9, h: 4,
    color: "333333", fontFace: "Open Sans",
    lineSpacing: 32, valign: "top"
});
```

### slide.addShape()
```javascript
// Rectangle
slide.addShape(pres.ShapeType.rect, {
    x: 0, y: 0, w: "40%", h: "100%",
    fill: { color: "1E2761" },
    line: { color: "CCCCCC", width: 1 }
});

// Rounded rectangle
slide.addShape(pres.ShapeType.roundRect, {
    x: 1, y: 2, w: 3, h: 2,
    fill: { color: "FFFFFF" },
    line: { color: "00D2D3", width: 2 },
    rectRadius: 0.2
});

// Line
slide.addShape(pres.ShapeType.line, {
    x: 0.5, y: 4, w: 9, h: 0,
    line: { color: "00D2D3", width: 3 }
});

// Ellipse (circle if w === h)
slide.addShape(pres.ShapeType.ellipse, {
    x: 1, y: 1, w: 0.4, h: 0.4,
    fill: { color: "FF5F56" }
});

// Right arrow
slide.addShape(pres.ShapeType.rightArrow, {
    x: 3, y: 3, w: 0.3, h: 0.3,
    fill: { color: "00D2D3" }
});

// Right triangle
slide.addShape(pres.ShapeType.rtTriangle, {
    x: 0, y: 0, w: "100%", h: "100%",
    fill: "1E2761", flipH: true
});
```

### slide.addImage()
```javascript
// From base64
slide.addImage({
    data: "data:image/jpeg;base64,...",
    x: 0, y: 0, w: "100%", h: "100%",
    opacity: 15  // 0-100, for watermarks/backgrounds
});

// From URL (unreliable in Node — prefer base64)
slide.addImage({
    path: "https://example.com/image.jpg",
    x: 1, y: 1, w: 5, h: 3
});
```

### slide.addTable()
```javascript
const tableRows = [
    // Header row
    [
        { text: "Feature", options: { bold: true, color: "FFFFFF", fill: { color: "00D2D3" }, fontSize: 11, align: "center" } },
        { text: "Value", options: { bold: true, color: "FFFFFF", fill: { color: "00D2D3" }, fontSize: 11, align: "center" } }
    ],
    // Data rows
    [
        { text: "Speed", options: { fontSize: 10, fill: { color: "F8F9FA" } } },
        { text: "100ms", options: { fontSize: 10, fill: { color: "F8F9FA" } } }
    ],
    [
        { text: "Accuracy", options: { fontSize: 10, fill: { color: "FFFFFF" } } },
        { text: "99.5%", options: { fontSize: 10, fill: { color: "FFFFFF" } } }
    ]
];

slide.addTable(tableRows, {
    x: 0.5, y: 2, w: 9.0,
    border: { type: "solid", pt: 0.5, color: "DDDDDD" },
    colW: [4.5, 4.5],
    autoPage: false
});
```

### slide.addChart()
```javascript
// Bar chart
slide.addChart(pres.ChartType.bar, [
    { name: "Region", labels: ["Q1", "Q2", "Q3"], values: [10, 20, 30] }
], {
    x: 0.5, y: 1.5, w: 9, h: 5,
    title: "Quarterly Revenue",
    showTitle: true,
    chartColors: ["00D2D3", "555555", "999999"],
    legendPos: "b"
});

// Other types: pres.ChartType.line, pres.ChartType.pie, pres.ChartType.area
```

---

## Nurotra Layout Types

The content generator can assign `layoutType` to each slide. Available types:

| Layout | Purpose | Key Fields |
|---|---|---|
| `TITLE_COVER` | Opening slide | title |
| `DIAGONAL_SPLIT` | Visual accent | title, bullets[0] |
| `THREE_COLUMNS` | Comparison | title, threeColumns[{title, text}] |
| `DATA_GRID` | KPI cards | title, dataGrid[{label, value}] |
| `BIG_FACT` | Impact stat | title, bigFact{value, label} |
| `PROCESS_FLOW` | Step-by-step | title, processFlow[{label, detail}] |
| `QUADRANT` | 2x2 matrix | title, quadrant_labels[], bullets[] |
| `TIMELINE` | Chronological | title, timeline_steps[] |
| `DASHBOARD` | Metrics | title, dashboardMetrics[{label, value, trend}] |
| `SECTION_DIVIDER` | Section break | title |
| `QUOTE` | Emphasis | title (the quote), bullets[1] (attribution) |
| `IMAGE_FULL` | Full-bleed image | title |
| `BULLETS` | Default | title, bullets[] |

---

## Design Rules

### Colors
- Never use pure white text on a light background — check contrast
- Use `getContrastColor(hex)` to auto-pick text color
- Accent colors should not have luminance > 0.6 on light backgrounds

### Typography
- Headings: `Montserrat` or theme `headingFont` — 28-44pt
- Body/Bullets: `Open Sans` or theme `bodyFont` — 16-20pt
- Code: `Consolas` — 11-12pt on dark background
- Never exceed 5 lines of bullet text per slide
- Each bullet: max 10-15 words

### Spacing
- `SAFE_MARGIN = 0.5` (inches from left edge)
- Title at y=0.4, content starts at y=1.5
- Always leave 0.3" bottom margin

### Code Blocks
When the slide has a `code_snippet` field:
- Dark box: `fill: '1E1E1E'`, border: `'3C3C3C'`
- Title bar: `fill: '2D2D2D'`, height 0.35"
- Traffic lights: red `FF5F56`, yellow `FFBD2E`, green `27C93F` (0.15" circles)
- Code text: `Consolas`, fontSize 11, color `D4D4D4`

---

## QA Checklist

After generating a PPTX:
1. ✅ File size > 10KB (not empty)
2. ✅ Number of slides matches expected count
3. ✅ Every slide has a title
4. ✅ No bullet exceeds 20 words
5. ✅ If `code_snippet` present, verify it rendered (not empty string)
6. ✅ If `table` present, verify headers.length matches row cell count
7. ✅ Visual check (if LibreOffice available): convert to PDF → images → inspect for overflow
