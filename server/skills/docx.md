# DOCX Skill File — Nurotra Docs Agent

## Library: docx (Node.js)

### Installation
```
npm install docx
```

### Core Pattern
```javascript
const {
    Document, Packer, Paragraph, TextRun, HeadingLevel,
    AlignmentType, UnderlineType,
    Table, TableRow, TableCell, WidthType, BorderStyle,
    LevelFormat, convertInchesToTwip,
    Header, Footer, PageNumber, NumberFormat,
    PageBreak, ShadingType, ImageRun
} = require("docx");

const doc = new Document({
    numbering: {
        config: [{
            reference: "nurotra-numbering",
            levels: [{
                level: 0, format: LevelFormat.DECIMAL, text: "%1.",
                alignment: AlignmentType.START,
                style: { paragraph: { indent: { left: convertInchesToTwip(0.5), hanging: convertInchesToTwip(0.25) } } }
            }]
        }]
    },
    sections: [{
        headers: { default: headerContent },
        footers: { default: footerContent },
        children: docChildren
    }]
});

// Generate buffer
const buffer = await Packer.toBuffer(doc);

// Write to disk
const fs = require("fs");
fs.writeFileSync("/workspace/output.docx", buffer);
```

---

## API Reference — Key Constructors

### Paragraph
```javascript
// Simple paragraph
new Paragraph({
    children: [new TextRun({ text: "Body text here.", font: "Calibri", size: 24 })],
    spacing: { after: 120 }
});

// Heading
new Paragraph({
    text: "Section Title",
    heading: HeadingLevel.HEADING_1,  // Also HEADING_2, HEADING_3, TITLE
    spacing: { before: 240, after: 120 }
});

// Aligned
new Paragraph({
    children: [new TextRun("Centered text")],
    alignment: AlignmentType.CENTER  // LEFT, RIGHT, JUSTIFIED
});

// Bulleted
new Paragraph({
    children: [new TextRun("First bullet point")],
    bullet: { level: 0 },
    spacing: { after: 60 }
});

// Numbered
new Paragraph({
    children: [new TextRun("Step one")],
    numbering: { reference: "nurotra-numbering", level: 0 },
    spacing: { after: 60 }
});
```

### TextRun
```javascript
new TextRun({
    text: "Bold and italic text",
    bold: true,
    italics: true,
    underline: { type: UnderlineType.SINGLE },
    font: "Calibri",
    size: 24,         // Half-points (24 = 12pt)
    color: "2F4F8F",
    highlight: "yellow"
});
```

### Table
```javascript
const borders = {
    top: { style: BorderStyle.SINGLE, size: 1, color: "999999" },
    bottom: { style: BorderStyle.SINGLE, size: 1, color: "999999" },
    left: { style: BorderStyle.SINGLE, size: 1, color: "999999" },
    right: { style: BorderStyle.SINGLE, size: 1, color: "999999" }
};

// Header row
const headerRow = new TableRow({
    tableHeader: true,
    children: ["Feature", "Value"].map(h => new TableCell({
        children: [new Paragraph({
            children: [new TextRun({ text: h, bold: true, font: "Calibri", size: 20 })]
        })],
        borders,
        shading: { fill: "2F4F8F", type: ShadingType.CLEAR }
    }))
});

// Data row
const dataRow = new TableRow({
    children: ["Speed", "100ms"].map(cell => new TableCell({
        children: [new Paragraph({
            children: [new TextRun({ text: cell, font: "Calibri", size: 20 })]
        })],
        borders
    }))
});

new Table({
    rows: [headerRow, dataRow],
    width: { size: 100, type: WidthType.PERCENTAGE }
});
```

### ImageRun
```javascript
// From Buffer (fetched via axios)
const imgBuffer = await fetchImageAsBuffer(url);
new Paragraph({
    children: [new ImageRun({
        data: imgBuffer,
        transformation: { width: 500, height: 300 }
    })],
    alignment: AlignmentType.CENTER,
    spacing: { before: 200, after: 200 }
});
```

### Header & Footer
```javascript
const headerContent = new Header({
    children: [new Paragraph({
        children: [new TextRun({ text: "Confidential Report", size: 18 })],
        alignment: AlignmentType.RIGHT
    })]
});

const footerContent = new Footer({
    children: [new Paragraph({
        children: [
            new TextRun({ text: "Page ", size: 18 }),
            new TextRun({ children: [PageNumber.CURRENT], size: 18 })
        ],
        alignment: AlignmentType.CENTER
    })]
});
```

### Page Break
```javascript
new Paragraph({ children: [new PageBreak()] });
```

---

## Nurotra Block Types

The content generator produces sections with blocks. Each block has a `type`:

| Block Type | Purpose | Key Fields |
|---|---|---|
| `paragraph` | Body text | text, style |
| `styled_paragraph` | Styled text | text, style, style_name |
| `bullet` | Bullet list | items[] |
| `numbered` | Numbered list | items[] |
| `subheading` | Sub-section title | text, level |
| `table` | Data table | headers[], rows[][] |
| `formula_table` | Table with formulas | headers[], rows[][], formulas[], conditionalShading |
| `image` | Embedded image | url, caption, width, height |
| `chart` / `graph` | Data visualization | title, data[], type |
| `cover_page` | Cover page | title, subtitle, logo_url |
| `page_break` | Page break | (none) |
| `toc` | Table of contents | title, depth |
| `author_section` | Author attribution | author, role, blocks[] |

---

## Content Generation Rules

### For DOCX documents, the LLM MUST:
1. **MAXIMUM DEPTH**: Each section must contain 3-4 substantive paragraphs (75-100 words per paragraph)
2. **NO placeholders**: Never output `[Insert X here]` — generate real content
3. **NO brackets**: Never output `[Company Name]` — extract from source or create realistic data
4. **Professional tone**: Authoritative, direct, clear
5. **Proportions (Golden Ratio)**:
   - Written text: 50-60%
   - Tables & data: 15-20%
   - Charts & graphs: 15-20%
   - Images: 5-10%

### Text Styling
- Bold key terms using the `style.bold` array in paragraph blocks
- Use `styled_paragraph` with `style_name` for Word heading styles
- Use `subheading` blocks for H2/H3 hierarchy within sections

---

## QA Checklist

After generating a DOCX:
1. ✅ File size > 5KB (not empty)
2. ✅ Number of sections matches expected count
3. ✅ Every section has a heading
4. ✅ No paragraph contains placeholder brackets like `[...]`
5. ✅ Tables have matching header count and row cell count
6. ✅ Images (if present) have valid URLs (not example.com, not localhost)
7. ✅ Header and footer are configured
8. ✅ Visual check (if LibreOffice available): convert to PDF → verify page count and layout
