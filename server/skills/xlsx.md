# XLSX Skill File — Nurotra Docs Agent

## Library: ExcelJS (Node.js)

### Installation
```
npm install exceljs
```

### Core Pattern
```javascript
const ExcelJS = require("exceljs");

const workbook = new ExcelJS.Workbook();
const sheet = workbook.addWorksheet("Report");

// Add data
sheet.addRow(["Month", "Revenue", "Expenses", "Profit"]);
sheet.addRow(["Jan", 50000, 30000, "=B2-C2"]);
sheet.addRow(["Feb", 60000, 32000, "=B3-C3"]);

// Generate buffer
const buffer = await workbook.xlsx.writeBuffer();

// Write to disk
await workbook.xlsx.writeFile("/workspace/output.xlsx");
```

---

## API Reference — Key Methods

### Worksheet Creation
```javascript
const sheet = workbook.addWorksheet("Sheet Name", {
    properties: { tabColor: { argb: "FF00D2D3" } },
    pageSetup: { paperSize: 9, orientation: "landscape" }  // A4
});
```

### Adding Rows
```javascript
// Simple
sheet.addRow(["A", "B", "C"]);

// With values
const row = sheet.addRow({ col1: "Value1", col2: "Value2" });
row.font = { bold: true };
```

### Cell Styling
```javascript
const cell = sheet.getCell("A1");
cell.value = "Header Text";
cell.font = { bold: true, color: { argb: "FFFFFFFF" }, name: "Arial", size: 12 };
cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E2761" } };
cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
cell.border = {
    top: { style: "thin", color: { argb: "FF999999" } },
    bottom: { style: "thin", color: { argb: "FF999999" } },
    left: { style: "thin", color: { argb: "FF999999" } },
    right: { style: "thin", color: { argb: "FF999999" } }
};
```

### Column Widths
```javascript
// By letter
sheet.getColumn("A").width = 20;

// By index
sheet.getColumn(1).width = 20;

// Auto-fit heuristic
sheet.columns.forEach(column => {
    let maxLen = 10;
    column.eachCell({ includeEmpty: true }, (cell) => {
        const len = cell.value ? String(cell.value).length : 0;
        if (len > maxLen) maxLen = len;
    });
    column.width = Math.min(maxLen + 2, 50);
});
```

### Formal Tables (Excel ListObjects)
```javascript
// Power BI and pivot tables love formal tables
sheet.addTable({
    name: "SalesData",
    ref: "A1",
    headerRow: true,
    totalsRow: false,
    style: {
        theme: "TableStyleMedium2",
        showRowStripes: true
    },
    columns: [
        { name: "Month" },
        { name: "Revenue" },
        { name: "Expenses" },
        { name: "Profit" }
    ],
    rows: [
        ["Jan", 50000, 30000, 20000],
        ["Feb", 60000, 32000, 28000]
    ]
});
```

### Formulas
```javascript
// Cell formula
sheet.getCell("D2").value = { formula: "B2-C2" };

// SUM
sheet.getCell("B10").value = { formula: "SUM(B2:B9)" };

// AVERAGE
sheet.getCell("B11").value = { formula: "AVERAGE(B2:B9)" };

// IF
sheet.getCell("E2").value = { formula: 'IF(D2>0,"Profit","Loss")' };

// VLOOKUP
sheet.getCell("F2").value = { formula: 'VLOOKUP(A2,Sheet2!A:B,2,FALSE)' };
```

### Conditional Formatting
```javascript
sheet.addConditionalFormatting({
    ref: "D2:D100",
    rules: [
        {
            type: "cellIs",
            operator: "greaterThan",
            formulae: [0],
            style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: "FF27AE60" } } }
        },
        {
            type: "cellIs",
            operator: "lessThan",
            formulae: [0],
            style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: "FFC0392B" } } }
        }
    ]
});
```

### Number Formatting
```javascript
// Currency
sheet.getCell("B2").numFmt = '$#,##0.00';

// Percentage
sheet.getCell("C2").numFmt = '0.00%';

// Date
sheet.getCell("A2").numFmt = 'yyyy-mm-dd';
```

### Merging Cells
```javascript
sheet.mergeCells("A1:D1");
```

### Freezing Panes
```javascript
sheet.views = [{ state: "frozen", xSplit: 0, ySplit: 1 }];  // Freeze header row
```

---

## Nurotra Sheet Structure

The content generator produces a structure like:
```json
{
    "sheets": [
        {
            "name": "Sales Report",
            "headers": ["Month", "Revenue", "Expenses", "Profit"],
            "rows": [
                ["Jan", 50000, 30000, 20000],
                ["Feb", 60000, 32000, 28000]
            ]
        }
    ]
}
```

Multiple sheets are supported. Each sheet becomes a separate worksheet.

---

## Content Generation Rules

### For XLSX documents, the LLM MUST:
1. **Real data**: Generate realistic numerical data — never use 0 or placeholder values
2. **Proper headers**: Descriptive, unique column names
3. **Formulas**: Use formulas for derived columns (Profit = Revenue - Expenses)
4. **Multiple sheets**: Use separate sheets for different data categories
5. **Sheet names**: Max 31 characters, no special chars `[ ] ? * / \ :`

### Data Quality
- Numeric columns should contain numbers, not strings
- Dates should be in ISO format (YYYY-MM-DD)
- Currency values should have proper number formatting
- Percentage values should be decimals (0.15 not "15%")

---

## QA Checklist

After generating an XLSX:
1. ✅ File size > 3KB (not empty)
2. ✅ At least one sheet exists with data
3. ✅ Headers are present in row 1
4. ✅ No `#REF!`, `#NAME?`, `#VALUE!` formula errors
5. ✅ Numeric cells actually contain numbers (not strings)
6. ✅ Sheet names are unique and within 31 chars
7. ✅ Column widths are reasonable (not default 8.43)
8. ✅ Reload the file with ExcelJS and verify structure matches expected
