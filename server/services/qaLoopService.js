/**
 * QA Loop Service
 * Post-generation validation for all document types.
 * 
 * Flow:
 * 1. Structural Validation — checks the generated buffer without external tools
 * 2. Visual Validation (optional) — LibreOffice → PDF → images → LLM inspection
 * 3. Self-Correction — if issues found, reports them back so the pipeline can retry
 * 
 * Gracefully degrades on Windows where LibreOffice/pdftoppm may not be available.
 */
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execSync, exec } = require("child_process");
const util = require("util");
const execAsync = util.promisify(exec);

// Check platform capabilities once at startup
const isLinux = os.platform() === "linux";
let hasLibreOffice = false;
let hasPdftoppm = false;

try {
    if (isLinux) {
        execSync("which libreoffice", { encoding: "utf-8", timeout: 5000 });
        hasLibreOffice = true;
        console.log("[QA] LibreOffice detected — visual validation enabled");
    }
} catch { hasLibreOffice = false; }

try {
    if (isLinux) {
        execSync("which pdftoppm", { encoding: "utf-8", timeout: 5000 });
        hasPdftoppm = true;
        console.log("[QA] pdftoppm detected — image conversion enabled");
    }
} catch { hasPdftoppm = false; }

if (!isLinux) {
    console.log("[QA] Running on Windows — visual validation will be skipped, structural validation active");
}

/**
 * Validate a PPTX buffer.
 * @param {Buffer} buffer - The generated PPTX file buffer
 * @param {Object} expectedData - The data model used for generation (slides array, etc.)
 * @returns {{ passed: boolean, issues: string[], details: Object }}
 */
const validatePPTX = async (buffer, expectedData = {}) => {
    const issues = [];
    const details = { format: "pptx" };

    // 1. Size check
    if (!buffer || buffer.length < 10000) {
        issues.push(`File too small (${buffer ? buffer.length : 0} bytes) — likely empty or corrupt`);
    }
    details.fileSize = buffer ? buffer.length : 0;

    // 2. Slide count check (from expected data)
    const expectedSlides = expectedData.slides ? expectedData.slides.length : 0;
    details.expectedSlides = expectedSlides;

    if (expectedSlides > 0) {
        // 3. Content quality checks on the data model
        let emptyTitleCount = 0;
        let longBulletCount = 0;
        let missingContentSlides = 0;

        for (const slide of (expectedData.slides || [])) {
            // Title check
            if (!slide.title || slide.title.trim().length === 0) {
                emptyTitleCount++;
            }

            // Bullet length check (for presentation format)
            if (slide.bullets && Array.isArray(slide.bullets)) {
                for (const bullet of slide.bullets) {
                    const wordCount = String(bullet).split(/\s+/).length;
                    if (wordCount > 25) {
                        longBulletCount++;
                    }
                }
            }

            // Empty slide check (accounting for various layout types)
            const hasBullets = slide.bullets && slide.bullets.length > 0;
            const hasCode = slide.code_snippet && slide.code_snippet.trim();
            const hasTable = slide.table && slide.table.headers;
            const hasText = slide.text && slide.text.trim();
            const hasThreeCols = slide.threeColumns || slide.col_1;
            const hasDataGrid = slide.dataGrid;
            const hasBigFact = slide.bigFact || slide.stat_value || slide.stat_label;
            const hasProcess = slide.processFlow || slide.steps;
            const hasQuote = slide.quote_text;
            const hasCoreExplanation = (slide.core_explanation && String(slide.core_explanation).trim()) || (slide.structured_notes && String(slide.structured_notes).trim());
            const isSectionDivider = slide.layoutType === 'SECTION_DIVIDER' || slide.layoutType === 'TITLE_COVER' || slide.layoutType === 'IMAGE_FULL' || slide.layoutType === 'EMPTY_ACTIVITY' || slide.layoutType === 'EMPTY_REVIEW';
            
            if (!hasBullets && !hasCode && !hasTable && !hasText && !hasThreeCols && !hasDataGrid && !hasBigFact && !hasProcess && !hasQuote && !hasCoreExplanation && !isSectionDivider) {
                missingContentSlides++;
            }

            // Table integrity check
            if (slide.table && slide.table.headers && slide.table.rows) {
                const headerCount = slide.table.headers.length;
                for (const row of slide.table.rows) {
                    const cells = Array.isArray(row) ? row : Object.values(row);
                    if (cells.length !== headerCount) {
                        issues.push(`Table column mismatch in slide "${slide.title}": headers=${headerCount}, row cells=${cells.length}`);
                    }
                }
            }
        }

        if (emptyTitleCount > 0) {
            issues.push(`${emptyTitleCount} slide(s) have empty titles`);
        }
        if (longBulletCount > 3) {
            issues.push(`${longBulletCount} bullets exceed 25 words — presentation text should be concise`);
        }
        if (missingContentSlides > 1) {
            issues.push(`${missingContentSlides} slides have no content (no bullets, code, table, or text)`);
        }

        details.emptyTitles = emptyTitleCount;
        details.longBullets = longBulletCount;
        details.emptySlides = missingContentSlides;
    }

    // 4. Visual validation (Linux only)
    details.visualCheckPerformed = false;
    if (hasLibreOffice && hasPdftoppm && buffer && buffer.length > 10000) {
        try {
            const visualResult = await performVisualCheck(buffer, "pptx");
            details.visualCheckPerformed = true;
            details.pageCount = visualResult.pageCount;
            if (visualResult.issues.length > 0) {
                issues.push(...visualResult.issues);
            }
        } catch (err) {
            console.warn("[QA] Visual check failed (non-fatal):", err.message);
        }
    }

    const passed = issues.length === 0;
    console.log(`[QA] PPTX Validation: ${passed ? "✅ PASSED" : "❌ FAILED"} (${issues.length} issues)`);
    if (!passed) {
        issues.forEach(issue => console.log(`  - ${issue}`));
    }

    return { passed, issues, details };
};

/**
 * Validate a DOCX buffer.
 * @param {Buffer} buffer - The generated DOCX file buffer
 * @param {Object} expectedData - The data model used for generation
 * @returns {{ passed: boolean, issues: string[], details: Object }}
 */
const validateDOCX = async (buffer, expectedData = {}) => {
    const issues = [];
    const details = { format: "docx" };

    // 1. Size check
    if (!buffer || buffer.length < 5000) {
        issues.push(`File too small (${buffer ? buffer.length : 0} bytes) — likely empty or corrupt`);
    }
    details.fileSize = buffer ? buffer.length : 0;

    // 2. Section/content checks
    const sections = expectedData.sections || expectedData.slides || [];
    details.sectionCount = sections.length;

    let emptyHeadings = 0;
    let placeholderCount = 0;
    let emptySections = 0;

    for (const section of sections) {
        // Heading check
        const heading = section.heading || section.title;
        if (!heading || heading.trim().length === 0) {
            emptyHeadings++;
        }

        // Placeholder check — scan all text content for brackets like [Company Name]
        const textContent = JSON.stringify(section);
        const bracketMatches = textContent.match(/\[[A-Z][a-zA-Z\s]+\]/g);
        if (bracketMatches) {
            // Filter out known safe patterns like [TABLE] or [IMAGE]
            const suspiciousPlaceholders = bracketMatches.filter(m =>
                !["[TABLE]", "[IMAGE]", "[CHART]", "[GRAPH]", "[TOC]", "[RESOURCE", "[FILE", "[SYSTEM", "[CONTEXT"].some(safe => m.startsWith(safe))
            );
            placeholderCount += suspiciousPlaceholders.length;
        }

        // Empty section check
        const blocks = section.blocks || [];
        const bullets = section.bullets || [];
        const paragraphs = section.paragraphs || [];
        if (blocks.length === 0 && bullets.length === 0 && paragraphs.length === 0 && !section.content) {
            emptySections++;
        }
    }

    if (emptyHeadings > 0) {
        issues.push(`${emptyHeadings} section(s) have empty headings`);
    }
    if (placeholderCount > 2) {
        issues.push(`${placeholderCount} suspicious placeholder brackets found (e.g. [Company Name]) — should be real content`);
    }
    if (emptySections > 0) {
        issues.push(`${emptySections} section(s) have no content blocks`);
    }

    details.emptyHeadings = emptyHeadings;
    details.placeholders = placeholderCount;
    details.emptySections = emptySections;

    // 3. Visual validation (Linux only)
    details.visualCheckPerformed = false;
    if (hasLibreOffice && hasPdftoppm && buffer && buffer.length > 5000) {
        try {
            const visualResult = await performVisualCheck(buffer, "docx");
            details.visualCheckPerformed = true;
            details.pageCount = visualResult.pageCount;
            if (visualResult.issues.length > 0) {
                issues.push(...visualResult.issues);
            }
        } catch (err) {
            console.warn("[QA] Visual check failed (non-fatal):", err.message);
        }
    }

    const passed = issues.length === 0;
    console.log(`[QA] DOCX Validation: ${passed ? "✅ PASSED" : "❌ FAILED"} (${issues.length} issues)`);
    if (!passed) {
        issues.forEach(issue => console.log(`  - ${issue}`));
    }

    return { passed, issues, details };
};

/**
 * Validate an XLSX buffer.
 * @param {Buffer} buffer - The generated XLSX file buffer
 * @param {Object} expectedData - The data model used for generation
 * @returns {{ passed: boolean, issues: string[], details: Object }}
 */
const validateXLSX = async (buffer, expectedData = {}) => {
    const issues = [];
    const details = { format: "xlsx" };

    // 1. Size check
    if (!buffer || buffer.length < 3000) {
        issues.push(`File too small (${buffer ? buffer.length : 0} bytes) — likely empty or corrupt`);
    }
    details.fileSize = buffer ? buffer.length : 0;

    // 2. Structural validation using ExcelJS reload
    if (buffer && buffer.length >= 3000) {
        try {
            const ExcelJS = require("exceljs");
            const workbook = new ExcelJS.Workbook();
            await workbook.xlsx.load(buffer);

            details.sheetCount = workbook.worksheets.length;

            if (workbook.worksheets.length === 0) {
                issues.push("No worksheets found in the generated file");
            }

            for (const sheet of workbook.worksheets) {
                const rowCount = sheet.rowCount;
                details[`sheet_${sheet.name}_rows`] = rowCount;

                if (rowCount < 2) {
                    issues.push(`Sheet "${sheet.name}" has only ${rowCount} row(s) — expected data rows`);
                }

                // Check for formula errors
                sheet.eachRow((row) => {
                    row.eachCell((cell) => {
                        const val = String(cell.value || "");
                        if (val.startsWith("#REF!") || val.startsWith("#NAME?") || val.startsWith("#VALUE!") || val.startsWith("#DIV/0!")) {
                            issues.push(`Formula error at ${cell.address} in sheet "${sheet.name}": ${val}`);
                        }
                    });
                });
            }
        } catch (err) {
            issues.push(`Failed to reload XLSX for validation: ${err.message}`);
        }
    }

    // 3. Data model checks
    const sheets = expectedData.sheets || [];
    for (const sheet of sheets) {
        if (sheet.headers && sheet.rows) {
            const headerCount = sheet.headers.length;
            for (let i = 0; i < sheet.rows.length; i++) {
                const row = sheet.rows[i];
                const cells = Array.isArray(row) ? row : Object.values(row);
                if (cells.length !== headerCount) {
                    issues.push(`Sheet "${sheet.name}" row ${i + 1}: column count ${cells.length} doesn't match headers ${headerCount}`);
                }
            }
        }

        // Sheet name validation
        if (sheet.name && sheet.name.length > 31) {
            issues.push(`Sheet name "${sheet.name}" exceeds 31 character limit`);
        }
    }

    const passed = issues.length === 0;
    console.log(`[QA] XLSX Validation: ${passed ? "✅ PASSED" : "❌ FAILED"} (${issues.length} issues)`);
    if (!passed) {
        issues.forEach(issue => console.log(`  - ${issue}`));
    }

    return { passed, issues, details };
};

/**
 * Visual check pipeline: LibreOffice → PDF → pdftoppm → images
 * Only runs on Linux with the required tools installed.
 * 
 * @param {Buffer} buffer - The file buffer
 * @param {string} ext - File extension ('pptx', 'docx')
 * @returns {{ pageCount: number, imagePaths: string[], issues: string[] }}
 */
const performVisualCheck = async (buffer, ext) => {
    const workDir = path.join(os.tmpdir(), `nurotra_qa_${Date.now()}`);
    fs.mkdirSync(workDir, { recursive: true });

    const issues = [];
    let pageCount = 0;
    const imagePaths = [];

    try {
        // 1. Write buffer to temp file
        const inputFile = path.join(workDir, `input.${ext}`);
        fs.writeFileSync(inputFile, buffer);

        // 2. Convert to PDF via LibreOffice headless
        await execAsync(`libreoffice --headless --convert-to pdf --outdir "${workDir}" "${inputFile}"`, {
            timeout: 30000,
            encoding: "utf-8"
        });

        const pdfFile = path.join(workDir, "input.pdf");
        if (!fs.existsSync(pdfFile)) {
            issues.push("LibreOffice conversion to PDF failed — no output file");
            return { pageCount: 0, imagePaths: [], issues };
        }

        // 3. Convert PDF pages to images
        await execAsync(`pdftoppm -jpeg -r 150 "${pdfFile}" "${path.join(workDir, 'page')}"`, {
            timeout: 30000,
            encoding: "utf-8"
        });

        // 4. Count generated page images
        const files = fs.readdirSync(workDir).filter(f => f.startsWith("page-") && f.endsWith(".jpg"));
        pageCount = files.length;
        files.forEach(f => imagePaths.push(path.join(workDir, f)));

        console.log(`[QA] Visual check: ${pageCount} pages rendered from ${ext}`);

        // 5. Basic page count sanity
        if (pageCount === 0) {
            issues.push("No pages rendered — file may be empty or corrupt");
        }

    } catch (err) {
        issues.push(`Visual check error: ${err.message}`);
    } finally {
        // Cleanup (async, don't block)
        setTimeout(() => {
            try {
                fs.rmSync(workDir, { recursive: true, force: true });
            } catch { /* ignore cleanup errors */ }
        }, 5000);
    }

    return { pageCount, imagePaths, issues };
};

/**
 * Main validation entry point — routes to format-specific validator.
 * @param {Buffer} buffer - Generated file buffer
 * @param {string} format - 'pptx', 'docx', 'xlsx'
 * @param {Object} expectedData - The data model used for generation
 * @returns {{ passed: boolean, issues: string[], details: Object }}
 */
const validate = async (buffer, format, expectedData = {}) => {
    const f = (format || "").toLowerCase();

    switch (f) {
        case "ppt":
        case "pptx":
        case "presentation":
            return validatePPTX(buffer, expectedData);

        case "doc":
        case "docx":
        case "word":
        case "report":
            return validateDOCX(buffer, expectedData);

        case "excel":
        case "xlsx":
        case "spreadsheet":
            return validateXLSX(buffer, expectedData);

        default:
            console.warn(`[QA] No validator for format: ${f}`);
            return { passed: true, issues: [], details: { format: f, message: "No validator available" } };
    }
};

module.exports = {
    validate,
    validatePPTX,
    validateDOCX,
    validateXLSX,
    performVisualCheck
};
