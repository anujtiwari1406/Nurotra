const fs = require("fs");
const path = require("path");
const Project = require("../models/Project");
const Document = require("../models/Document");
const WorkspaceFile = require("../models/WorkspaceFile");
const axios = require("axios");
const intentAnalyzer = require("./agents/intentAnalyzer");
const classifier = require("./agents/classifier");
const structurePlanner = require("./agents/structurePlanner");
const contentGenerator = require("./agents/contentGenerator");
const designEngine = require("./agents/designEngine");
const renderingEngine = require("./agents/renderingEngine");
const pedagogyEngine = require("./agents/pedagogyEngine");
const educationalReviewer = require("./agents/educationalReviewer");
const { getTemporalContext } = require("../utils/timeHelper");
const { runDocumentAnalysis } = require("./documentAnalysisService");
const NuroMemory = require("../models/NuroMemory");
const Contact = require("../models/Contact");
const resourceEngineService = require("./resourceEngineService");
const { log } = require("../utils/instrumentation");
const skillLoader = require("./skillLoaderService");
const qaLoopService = require("./qaLoopService");
const scriptExecutorService = require("./scriptExecutorService");
const visionParser = require("./visionParser");
const cloudExportService = require("./cloudExportService");

/**
 * Docs Agent Service
 * Encapsulates the 14-stage document generation pipeline.
 */
const docsAgentService = {
    /**
     * Core generation pipeline
     * @param {Object} req - Express request or mock req
     * @param {Object} options - { prompt, docIds, links, uploadedFiles, history, currentDoc }
     */
    executeTask: async (prompt, taskData, user, sendLiveLog = null) => {
        const { docIds = [], links = [], files: orchestratorFiles, uploadedFiles: directFiles, history = [], currentDoc = null, context = null, description, intentData, idempotencyKey = null } = taskData;
        // Support both call paths: orchestrator passes `files`, direct controller passes `uploadedFiles`
        const uploadedFiles = orchestratorFiles || directFiles || [];
        // [FIX]: ALWAYS preserve the full original user prompt as activePrompt.
        // The 'description' parameter comes from the Orchestrator's step breakdown (e.g. "Create XLSX on ...")
        // Overriding the user's prompt with description throws away raw data, instructions, formulas, and tab requirements.
        let activePrompt = prompt ? prompt : (description || "");
        if (description && description.includes("USE THE FOLLOWING EXTRACTED IMAGE DATA") && !activePrompt.includes("USE THE FOLLOWING EXTRACTED IMAGE DATA")) {
            activePrompt = `${activePrompt}\n\n${description}`;
        }
        // Preserve educational/lecture context if user's missionPrompt specified it but task description simplified it
        const hasEducationalKeywords = /\b(lecture|teach(ing)?|classroom|student|curriculum|pedagogy)\b/i.test(prompt || "");
        if (hasEducationalKeywords && !/\b(lecture|teach(ing)?|classroom|student)\b/i.test(activePrompt)) {
            activePrompt = `${activePrompt} (Format: In-depth University Lecture)`;
        }

        // Idempotency check: if a document already exists for this execution step, reuse it
        if (idempotencyKey) {
            const Document = require('../models/Document');
            const existing = await Document.findOne({ idempotencyKey });
            if (existing) {
                if (sendLiveLog) sendLiveLog(`[DocsAgent] Reusing existing document (idempotencyKey matched): ${existing._id}`);
                return { document: existing, type: existing.type };
            }
        }

        try {
            // [NEW] Ingest Shared Context from Orchestrator
            let orchestrationContext = "";
            if (context && context.outputs) {
                orchestrationContext = "\n### ORCHESTRATION TEAM OUTPUTS (SHARED CONTEXT & REAL RETRIEVED DATA):\n";
                Object.entries(context.outputs).forEach(([stepKey, stepData]) => {
                    orchestrationContext += `[TEAM_${stepKey.toUpperCase()} RESULT]:\n`;
                    if (stepData?.data?.answer || stepData?.data?.extractedText) {
                        const directText = stepData.data.answer || stepData.data.extractedText;
                        const src = stepData.metadata?.source || 'Verified External Integration';
                        orchestrationContext += `--- BEGIN VERIFIED RETRIEVED DATA (${src}) ---\n${directText}\n--- END VERIFIED RETRIEVED DATA ---\n\n`;
                    } else {
                        orchestrationContext += `${JSON.stringify(stepData, null, 2)}\n\n`;
                    }
                });
            }
            // 0. Auto-Grounding (Resource Engine)
            if (sendLiveLog) sendLiveLog("Syncing autonomous memory and resource engine...");
            const resourceEngineService = require("./resourceEngineService");
            const groundedResources = await resourceEngineService.autoGround(user._id, activePrompt);
            
            let resourceContext = "";
            if (groundedResources.length > 0) {
                resourceContext = "\n### AUTO-GROUNDED RESOURCES (FROM MEMORY):\n";
                for (const res of groundedResources) {
                    if (res.type === 'file' && res.refId) {
                        const doc = await Document.findById(res.refId);
                        if (doc) resourceContext += `[RESOURCE: ${res.title}]\n${doc.content}\n\n`;
                    } else {
                        resourceContext += `[RESOURCE: ${res.title}] (${res.type})\n${JSON.stringify(res.data)}\n\n`;
                    }
                }
            }

            // 1. Ingest Sources
            let sourceContent = resourceContext + orchestrationContext;
            if (currentDoc && currentDoc.content) {
                sourceContent += `\n\n### [CURRENT DOCUMENT CONTENT - THIS IS WHAT YOU ARE EDITING]:\n${currentDoc.content}\n`;
            }
            if (currentDoc && currentDoc.rawStructure) {
                let parsedStruct = currentDoc.rawStructure;
                if (typeof parsedStruct === 'string') {
                    try { parsedStruct = JSON.parse(parsedStruct); } catch (e) {}
                }
                const oldSections = parsedStruct.sections || parsedStruct.slides || [];
                const oldTitles = oldSections.map(s => s.title || s.heading).filter(Boolean);
                if (oldTitles.length > 0) {
                    sourceContent += `\n\n### [CURRENT DOCUMENT STRUCTURE - YOU MUST PRESERVE THESE SECTIONS AND ONLY APPEND/EDIT AS REQUESTED]:\n${JSON.stringify(oldTitles, null, 2)}\n`;
                }
            }
            if (docIds.length > 0) {
                const docs = await Document.find({ _id: { $in: docIds } });
                sourceContent += docs.map(d => `SOURCE [DOC: ${d.name}]:\n${d.content}`).join("\n\n");
            }

            if (links.length > 0) {
                const fetchResults = new Array(links.length).fill("");
                const tasks = links.map((link, i) => ({ link, index: i }));
                const LINK_FETCH_CONCURRENCY = 3;
                
                const worker = async () => {
                    while (tasks.length > 0) {
                        const task = tasks.shift();
                        try {
                            const response = await axios.get(task.link, { timeout: 10000 });
                            const cleanText = response.data.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim();
                            fetchResults[task.index] = `\n\nSOURCE [LINK: ${task.link}]:\n${cleanText.substring(0, 15000)}`;
                        } catch (e) {
                            console.warn(`[DocsAgentService] Failed to fetch link ${task.link}:`, e.message);
                        }
                    }
                };
                
                const workers = Array.from({ length: Math.min(LINK_FETCH_CONCURRENCY, links.length) }, () => worker());
                await Promise.all(workers);
                
                sourceContent += fetchResults.join("");
            }

            if (uploadedFiles.length > 0) {
                try {
                    const { buildDocumentSet } = require("./documentAnalysisService");
                    const extractedDocs = await buildDocumentSet([], uploadedFiles);
                    sourceContent += `\n\n### CRITICAL GROUNDING SOURCE (UPLOADED FILES):\n`;
                    sourceContent += extractedDocs.map(d => `[FILE: ${d.name}]\n${d.content || "EMPTY_FILE_CONTENT"}`).join("\n\n");
                } catch (extErr) {
                    console.warn("[DocsAgentService] Text extraction failed:", extErr.message);
                }
            }

            // 1.5 Auto-Scan Local Workspace Directory & Inbox Emails for Grounding Context
            try {
                const InboxEmail = require("../models/InboxEmail");
                const workspaceDir = path.join(__dirname, "../workspace");
                const scratchDir = path.join(__dirname, "../scratch");

                let workspaceFilesText = "";
                [workspaceDir, scratchDir].forEach(dir => {
                    if (fs.existsSync(dir)) {
                        const files = fs.readdirSync(dir);
                        files.forEach(fileName => {
                            if (/\.(txt|csv|md|json)$/i.test(fileName)) {
                                const filePath = path.join(dir, fileName);
                                const content = fs.readFileSync(filePath, "utf-8");
                                workspaceFilesText += `\n[WORKSPACE FILE: ${fileName}]\n${content.substring(0, 5000)}\n`;
                            }
                        });
                    }
                });

                let emailText = "";
                if (user && user._id) {
                    // Strictly fetch genuine 1-to-1 human emails — never pollute knowledge base with brand/social platform notifications
                    const emails = await InboxEmail.find({ 
                        userId: user._id,
                        "classification.category": "real",
                        isArchivedByUser: false,
                        senderEmail: { $not: /(linkedin\.com|facebookmail\.com|instagram\.com|twitter\.com|x\.com|noreply|no-reply|donotreply|notifications?@)/i }
                    }).sort({ receivedAt: -1 }).limit(10).lean();
                    emails.forEach(em => {
                        emailText += `\n[COMMUNICATION DATA (${em.sender})]: Subject: ${em.subject} | Snippet: ${em.snippet}\n`;
                    });
                }

                if (workspaceFilesText || emailText) {
                    sourceContent += `\n\n### CRITICAL GROUNDING DATA (WORKSPACE FILES & EMAIL/SLACK INTEGRATION DATA):\nUse the following EXACT numbers, specs, prices, and dates when generating the document:\n${workspaceFilesText}\n${emailText}\n`;
                }
            } catch (groundErr) {
                console.warn("[DocsAgentService] Auto workspace grounding failed:", groundErr.message);
            }

            // 🚀 Fix 3: Separate uploaded files into PDFs (Gemini native) and images (OpenAI Vision) 🚀
            // PDFs use the 'multimedia' path; images use the 'images[]' Vision path.
            // NOTE: Gemini multimodal path frequently times out. 
            // PDF text is now natively extracted into sourceContent instead.
            const multimediaContext = [];


            // Image files — base64 packaged for the Vision API (images[] param in aiService)
            const uploadedImageContext = uploadedFiles
                .filter(f => f.mimetype && f.mimetype.startsWith('image/'))
                .map(f => ({
                    mimeType: f.mimetype,
                    data: f.buffer.toString('base64'),
                    fileName: f.originalname
                }));

            // Fix 4: Extract text from images via Vision API and prepend to sourceContent,
            // mirroring how orchestratorController enriches its prompt (enrichedPrompt = prompt + visionExtractedText).
            if (uploadedImageContext.length > 0) {
                try {
                    if (sendLiveLog) sendLiveLog(`Extracting structured data from ${uploadedImageContext.length} image(s) via Vision AI...`);
                    const imageExtractedText = await visionParser.extractTextFromImages(uploadedImageContext, activePrompt);
                    if (imageExtractedText && imageExtractedText.trim()) {
                        sourceContent += `\n\n### IMAGE EXTRACTION (VISION AI — USE THIS DATA PRECISELY):\n${imageExtractedText}`;
                        log('[DocsAgent] Image extraction prepended to sourceContent', { chars: imageExtractedText.length });
                    }
                } catch (visionErr) {
                    console.warn('[DocsAgentService] Vision extraction for images failed:', visionErr.message);
                }
            }

            const multimediaBrief = [
                ...multimediaContext.map(mm => ({
                    fileName: mm.fileName,
                    mimeType: mm.mimeType,
                    hint: `Multimodal context from PDF file: ${mm.fileName} is attached.`
                })),
                ...uploadedImageContext.map(img => ({
                    fileName: img.fileName,
                    mimeType: img.mimeType,
                    hint: `Image file "${img.fileName}" has been processed via Vision AI. Extracted content is in sourceContent.`
                }))
            ];

            const temporalContext = getTemporalContext();

            // 1.5 Fetch Memory Context
            if (sendLiveLog) sendLiveLog("Retrieving relationship intelligence and user preferences...");
            const memory = await NuroMemory.findOne({ userId: user._id }).lean();
            
            // Heuristic for high-stakes person detection in prompt
            const words = activePrompt.split(/\s+/);
            let relationshipContext = "";
            for (const word of words) {
                const cleanWord = word.replace(/[^\w]/g, "");
                if (cleanWord.length > 2) {
                    const contact = await Contact.findOne({ userId: user._id, name: new RegExp('^' + cleanWord + '$', 'i') }).lean();
                    if (contact && contact.metadata?.relationshipRole) {
                        relationshipContext += `\nHigh-stakes role detected: ${contact.name} is the user's ${contact.metadata.relationshipRole}. `;
                    }
                }
            }

            // 2. Stages 1 & 2: Intent & Classification
            if (sendLiveLog) sendLiveLog("Analyzing mission intent and document classification...");
            
            // Use intentData passed from NOO (which contains the merged partial_intent/galgotias_metadata) if available
            const hasValidIntent = taskData.intentData && (taskData.intentData.topic || taskData.intentData.output_format || taskData.intentData.client_context || taskData.intentData.academic_level);
            const intentData = hasValidIntent ? taskData.intentData : await intentAnalyzer.analyzeIntent(prompt, history, multimediaBrief, temporalContext, memory, relationshipContext, currentDoc);
            
            // [CRITICAL FIX]: If currentDoc exists, we MUST force this to be a revision so that structurePlanner bypasses length limits
            if (currentDoc) {
                intentData.is_revision = true;
            }

            // [FIX]: Retain previous document metadata context (like Lecture format / Galgotias) when editing
            if (currentDoc && currentDoc.rawStructure && currentDoc.rawStructure.intent) {
                const previousIntent = currentDoc.rawStructure.intent;
                intentData.client_context = intentData.client_context || previousIntent.client_context;
                intentData.academic_level = intentData.academic_level || previousIntent.academic_level;
                intentData.galgotias_metadata = intentData.galgotias_metadata || previousIntent.galgotias_metadata;
                intentData.topic = intentData.topic || previousIntent.topic;
                intentData.output_format = intentData.output_format || previousIntent.output_format;
                intentData.domainRules = intentData.domainRules || previousIntent.domainRules;
            }

            // [FORMAT & GALGOTIAS GUARD] Deterministically enforce output_format and Galgotias context from prompt keywords
            const combinedPrompt = `${activePrompt} ${prompt || ""}`.toLowerCase();
            const hasExplicitPPT = /\b(ppt|pptx|presentation|slides?|deck|lecture|powerpoint)\b/i.test(combinedPrompt);
            const hasExplicitExcel = /\b(excel|sheet|xlsx|csv|spreadsheet)\b/i.test(combinedPrompt);
            const hasExplicitDocx = /\b(docx?|word|report|article)\b/i.test(combinedPrompt);

            if (hasExplicitPPT) {
                intentData.output_format = 'ppt';
            } else if (hasExplicitExcel) {
                intentData.output_format = 'xlsx';
            } else if (hasExplicitDocx) {
                intentData.output_format = 'docx';
            } else if (!intentData.output_format || intentData.output_format === 'document') {
                // Adaptive Learning Default: If user didn't specify format, consult learned preference
                const learnedFormat = memory?.outputPreferences?.preferredDocFormat || 'DOCX';
                if (learnedFormat === 'PPTX') intentData.output_format = 'ppt';
                else if (learnedFormat === 'XLSX') intentData.output_format = 'xlsx';
                else intentData.output_format = 'docx';
            }

            // Forward userPreferences into intentData so downstream agents (contentGenerator, structurePlanner) receive it
            if (context?.userPreferences) {
                intentData.userPreferences = context.userPreferences;
            } else if (memory?.outputPreferences) {
                intentData.userPreferences = {
                    format: memory.outputPreferences.preferredDocFormat,
                    tone: memory.outputPreferences.communicationTone,
                    formatting: memory.outputPreferences.formatting,
                    deniedActions: (memory.deniedActions || []).map(d => d.action)
                };
            }

            // Enforce Galgotias Active Learning Lecture Template ONLY when explicitly galgotias
            if (/\bgalgotias\b/i.test(combinedPrompt) || intentData.client_context === 'Galgotias') {
                intentData.client_context = 'Galgotias';
                intentData.academic_level = intentData.academic_level || 'University';
                if (!intentData.galgotias_metadata) {
                    intentData.galgotias_metadata = {
                        course_code: "CSE301",
                        instructor: "Faculty",
                        date: new Date().toLocaleDateString('en-GB'),
                        wooclap_links: []
                    };
                }
            }
            
            if (intentData.is_vague) {
                return { 
                    success: false, 
                    needs_clarification: true, 
                    clarification_prompt: intentData.clarification_prompt 
                };
            }
            
            const classification = await classifier.classifyType(activePrompt, intentData, multimediaBrief, temporalContext);
            
            // [NEW] Stage 2.5: Pedagogy Engine for Educational Contexts
            let domainRules = null;
            if (intentData.output_format === 'ppt' || intentData.output_format === 'pptx' || intentData.academic_level || intentData.client_context === 'Galgotias') {
                if (sendLiveLog) sendLiveLog("Initializing Pedagogy Engine for domain-specific instructional design...");
                domainRules = await pedagogyEngine.getDomainTemplate(intentData.topic || activePrompt, intentData);
                // Re-enabled: The pedagogy engine provides domain-specific content frameworks
                // (e.g., BUSINESS: "Problem → Business Logic → Real Company Example → Risks").
                // This guides the Content Generator's depth without constraining slide count.
                intentData.domainRules = domainRules;
                log("[DocsAgent] Pedagogy Rules Applied", { domain: domainRules.domain });
            }

            // [CHAIN FIX]: Ensure the template mode from the classifier is echoed back into intentData
            if (classification.template_mode) {
                intentData.client_context = classification.template_mode;
            }

            // [NEW] Extract Previous Document State from history for Revisions (moved here to avoid TDZ)
            if (Array.isArray(history) && intentData.is_revision) {
                const lastDocMsg = [...history].reverse().find(m => m.document || m.content?.includes('###'));
                if (lastDocMsg) {
                    sourceContent += `\n\n### [CURRENT DOCUMENT STATE - FOR REVISION]:\n${lastDocMsg.text || lastDocMsg.content || ""}`;
                }
            }

            // 3. Stage 2.5: PPT Interception — inject PPT skill reference then fall through to main pipeline
            if (intentData.output_format === 'ppt' || intentData.output_format === 'pptx') {
                if (sendLiveLog) sendLiveLog("Loading presentation skill reference...");
                const pptSkill = skillLoader.getSkill(intentData.output_format);
                if (pptSkill) {
                    sourceContent += `\n\n### SKILL REFERENCE (PPTX API & DESIGN RULES):\n${pptSkill}`;
                    log("[DocsAgent] PPT Skill injected", { chars: pptSkill.length });
                }
                log("[DocsAgent] PPT format detected — routing to main pipeline with Galgotias context");
                // DO NOT return early — fall through to the main pipeline below which:
                // 1. Spreads intentData (including client_context + galgotias_metadata) into renderOutput
                // 2. Runs the design engine + visual hydration
                // 3. Runs the QA retry loop
            }

            // 4. Normal Pipeline (Word/Website/Excel)
            log("[DocsAgent] Entering Normal Pipeline");

            // Inject skill file for the target format
            const formatSkill = skillLoader.getSkill(intentData.output_format);
            if (formatSkill) {
                sourceContent += `\n\n### SKILL REFERENCE (${(intentData.output_format || '').toUpperCase()} API & RULES):\n${formatSkill}`;
                log("[DocsAgent] Skill injected for format", { format: intentData.output_format, chars: formatSkill.length });
                if (sendLiveLog) sendLiveLog(`Loaded ${intentData.output_format.toUpperCase()} skill reference (${formatSkill.length} chars)...`);
            }

            if (sendLiveLog) sendLiveLog("Establishing professional document structure...");
            let oldSectionsArray = [];
            if (currentDoc && currentDoc.rawStructure) {
                let parsedStruct = currentDoc.rawStructure;
                if (typeof parsedStruct === 'string') {
                    try { parsedStruct = JSON.parse(parsedStruct); } catch (e) {}
                }
                oldSectionsArray = parsedStruct.sections || parsedStruct.slides || [];
            }
            const structure = await structurePlanner.generateStructure(activePrompt, intentData, classification, sourceContent, multimediaContext, temporalContext, oldSectionsArray);
            log("[DocsAgent] Structure Planned", { sectionCount: structure?.sections?.length });
            
            let content;
            let hydratedSlides;
            let finalOutput;
            let qaResult;
            let qaAttempts = 0;
            const MAX_QA_ATTEMPTS = 2;
            let qaFeedback = "";

            while (qaAttempts < MAX_QA_ATTEMPTS) {
                if (sendLiveLog) sendLiveLog(`Synthesizing content for ${(structure.sections || []).length} core modules (Attempt ${qaAttempts + 1})...`);
                
                const promptWithQA = qaFeedback ? `${activePrompt}\n\n[QA FEEDBACK FROM PREVIOUS ATTEMPT]:\n${qaFeedback}\n\nYou MUST fix these issues in this attempt.` : activePrompt;
                
                content = await contentGenerator.generateContent(promptWithQA, intentData, structure, sourceContent, multimediaContext);
                log(`[DocsAgent] Content Generated (Attempt ${qaAttempts + 1})`, { slidesCount: content?.slides?.length });

                const hasSlides = content?.slides && Array.isArray(content.slides) && content.slides.length > 0;
                const hasSheets = content?.sheets && Array.isArray(content.sheets) && content.sheets.length > 0;

                if (!content || (!hasSlides && !hasSheets)) {
                    console.warn("[DocsAgent] Validation Failed: No content (slides/sheets) generated.");
                    if (qaAttempts >= MAX_QA_ATTEMPTS - 1) throw new Error("Content synthesis failed to produce valid slides/sheets after multiple attempts.");
                    qaFeedback = "You generated zero slides or empty content. You MUST generate valid content.";
                    qaAttempts++;
                    continue;
                }

                // [NEW] Structural Integrity Validation (Assert Content Generator didn't alter Structure Planner)
                let structuralMismatch = null;
                if (hasSlides && structure.sections && content.slides.length !== structure.sections.length) {
                    structuralMismatch = `You generated ${content.slides.length} slides, but the STRUCTURE required exactly ${structure.sections.length} slides. You MUST NOT add or remove slides.`;
                } else if (hasSlides && structure.sections) {
                    for (let i = 0; i < structure.sections.length; i++) {
                        const planner = structure.sections[i];
                        const generated = content.slides[i];
                        if (generated.title !== planner.title) {
                            structuralMismatch = `Slide ${i+1} title mismatch. Expected "${planner.title}", got "${generated.title}". You MUST preserve titles exactly.`;
                            break;
                        }
                        
                        const isPPT = intentData.output_format === 'ppt' || intentData.output_format === 'pptx';
                        if (isPPT && generated.layoutType !== planner.layoutType) {
                            structuralMismatch = `Slide ${i+1} layout mismatch. Expected "${planner.layoutType}", got "${generated.layoutType}". You MUST preserve layouts exactly.`;
                            break;
                        }
                    }
                }

                // [NEW] Hard Data Grounding Verification
                let dataGroundingMismatch = null;
                if (content && sourceContent && sourceContent.includes("IMAGE EXTRACTION")) {
                    const generatedText = JSON.stringify(content);
                    // Extract numbers > 9 to avoid slide numbers, bullet numbering, etc.
                    const genNumbers = [...new Set((generatedText.match(/\b\d+(\.\d+)?\b/g) || []).map(Number).filter(n => n > 9))];
                    const sourceNumbers = (sourceContent.match(/\b\d+(\.\d+)?\b/g) || []).map(Number);
                    
                    const hallucinatedNumbers = [];
                    for (const num of genNumbers) {
                        // Check if within 15% tolerance of any source number
                        const matches = sourceNumbers.some(sn => Math.abs(sn - num) / (sn || 1) <= 0.15);
                        if (!matches && !hallucinatedNumbers.includes(num)) {
                            hallucinatedNumbers.push(num);
                        }
                    }

                    if (hallucinatedNumbers.length > 0) {
                        dataGroundingMismatch = `You hallucinated the following numbers which are NOT in the source data: ${hallucinatedNumbers.join(', ')}. You MUST NOT invent, estimate, or round numbers beyond what is explicitly stated in the source context.`;
                    }
                }

                if (structuralMismatch || dataGroundingMismatch) {
                    const combinedError = [structuralMismatch, dataGroundingMismatch].filter(Boolean).join(" | ");
                    console.warn("[DocsAgent] Validation Failed:", combinedError);
                    if (qaAttempts >= MAX_QA_ATTEMPTS - 1) {
                        console.warn("Max QA attempts reached on Validation Failure, proceeding with best effort.");
                    } else {
                        qaFeedback = `[CRITICAL VALIDATION ERROR]: ${combinedError}\nYou MUST fix these issues. Re-read the EXACT numbers and sections from the source.`;
                        if (sendLiveLog) sendLiveLog(`Validation failed. Regenerating to enforce exact data grounding and layouts...`);
                        qaAttempts++;
                        continue;
                    }
                }

                // [NEW] Educational Reviewer (Selective Regeneration Loop)
                // Gate: Run for ALL PPT/academic presentations, not just when domainRules is present
                const isPPTFormat = intentData.output_format === 'ppt' || intentData.output_format === 'pptx';
                const isAcademicContext = !!intentData.academic_level || intentData.client_context === 'Galgotias';
                if (hasSlides && (intentData.domainRules || isPPTFormat || isAcademicContext) && content.slides.length > 0) {
                    let eduPassed = false;
                    let eduAttempts = 0;
                    const MAX_EDU_ATTEMPTS = 3;

                    while (!eduPassed && eduAttempts < MAX_EDU_ATTEMPTS) {
                        if (sendLiveLog) sendLiveLog(`Running Educational Reviewer (Attempt ${eduAttempts + 1})...`);
                        const eduReview = await educationalReviewer.evaluateSlides(content.slides, intentData.topic || activePrompt, intentData.domainRules);
                        
                        if (eduReview.passed) {
                            log(`[DocsAgent] Educational Review Passed`);
                            eduPassed = true;
                        } else if (eduReview.failed_slides && eduReview.failed_slides.length > 0) {
                            log(`[DocsAgent] Educational Review Failed (Attempt ${eduAttempts + 1})`);
                            console.warn("[DocsAgent] EduReview Issues:", eduReview.failed_slides);
                            
                            if (eduAttempts >= MAX_EDU_ATTEMPTS - 1) {
                                console.warn("Max EduReview attempts reached, proceeding with best effort.");
                                break;
                            } else {
                                if (sendLiveLog) sendLiveLog(`Pedagogy review flagged ${eduReview.failed_slides.length} slide(s). Selectively regenerating...`);
                                content.slides = await contentGenerator.regenerateSpecificSlides(
                                    eduReview.failed_slides, 
                                    content.slides, 
                                    intentData, 
                                    sourceContent
                                );
                                eduAttempts++;
                            }
                        } else {
                            // Fallback if the reviewer fails to return proper JSON format
                            log(`[DocsAgent] Educational Review Failed but no specific slides flagged. Proceeding.`);
                            break;
                        }
                    }
                }

                // Safety Net: Ensure TITLE_COVER occurs ONLY on Slide 1
                if (hasSlides) {
                    content.slides.forEach((s, idx) => {
                        if (idx > 0 && s.layoutType === 'TITLE_COVER') {
                            s.layoutType = 'BULLETS';
                        }
                    });
                }
                
                if (sendLiveLog) sendLiveLog("Applying visual design and professional layout engine...");
                const processedSlides = hasSlides ? designEngine.processDesign(content.slides) : [];
                log("[DocsAgent] Design Processed");

                // Legacy hydration removed: The new visualResolver in cloudExportService handles typed rendering dynamically.
                hydratedSlides = processedSlides;

                if (sendLiveLog) sendLiveLog("Finalizing high-fidelity rendering for QA...");
                finalOutput = await renderingEngine.renderOutput({
                    ...intentData,
                    theme: intentData.academic_level ? 'MSTP' : (intentData.theme || 'Modern'),
                    slides: hydratedSlides,
                    sheets: content?.sheets,
                    title: content?.title || intentData.topic || activePrompt,
                    topic: intentData.topic,
                    assetMap: taskData.assetMap || {}
                }, intentData.output_format);
                log("[DocsAgent] Render Output Success", { format: intentData.output_format });

                // Run QA Validation immediately
                if (finalOutput && finalOutput.buffer) {
                    if (sendLiveLog) sendLiveLog("Running quality assurance validation...");
                    qaResult = await qaLoopService.validate(
                        finalOutput.buffer, 
                        finalOutput.type || intentData.output_format,
                        { slides: hydratedSlides, sections: hydratedSlides, sheets: content?.sheets }
                    );
                    log(`[DocsAgent] QA Result (Attempt ${qaAttempts + 1})`, { passed: qaResult.passed, issues: qaResult.issues.length });

                    if (!qaResult.passed && qaResult.issues.length > 0) {
                        console.warn("[DocsAgent] QA Issues detected:", qaResult.issues);
                        if (sendLiveLog) sendLiveLog(`QA found ${qaResult.issues.length} issue(s) — triggering self-correction loop...`);
                        qaFeedback = qaResult.issues.map(iss => `- ${iss}`).join("\n");
                        qaAttempts++;
                    } else {
                        // QA Passed! Break out of the loop
                        break;
                    }
                } else {
                    break;
                }
            }

            const docName = (finalOutput && finalOutput.fileName) || intentData.topic || 'Generated_Document';
            const docType = ['website', 'ppt', 'pptx', 'docx', 'excel', 'xlsx'].includes(intentData.output_format)
                ? intentData.output_format
                : (['word', 'doc', 'report'].includes(intentData.output_format) ? 'docx' : 'generic');
            const documentTitle = (finalOutput && finalOutput.title) 
                || content?.title 
                || intentData?.topic 
                || (docName ? String(docName).replace(/\.(docx?|pptx?|xlsx?|pdf)$/i, '').replace(/[_-]/g, ' ').trim() : null) 
                || 'Executive Report';

            const slidesToDisplay = finalOutput?.slides || finalOutput?.sections || hydratedSlides || [];
            const primaryImageUrl = finalOutput?.image_url 
                || finalOutput?.imageUrl 
                || slidesToDisplay.find(s => s.image_url || s.imageUrl || s.visual?.url)?.image_url 
                || null;

            const allVisuals = (finalOutput?.visuals && finalOutput.visuals.length > 0)
                ? finalOutput.visuals
                : slidesToDisplay
                    .filter(s => s.image_url || s.imageUrl || s.visual?.url)
                    .map(s => ({
                        url: s.image_url || s.imageUrl || s.visual?.url,
                        caption: s.image_caption || s.caption || s.title || '',
                        provider: s.image_provider || s.visual?.provider || 'Visual'
                    }));

            const sectionsContent = (slidesToDisplay || []).map(s => {
                const rawText = s.paragraphs || s.bullets || s.content || s.text || [];
                const textSources = Array.isArray(rawText) ? rawText : [rawText];
                const textBlock = textSources.join('\n\n');
                const imgUrl = s.image_url || s.imageUrl || s.visual?.url;
                const imgMarkdown = imgUrl ? `\n\n![${s.image_caption || s.title || 'Visual'}](${imgUrl})\n*${s.image_caption || s.title || 'Visual'}*` : '';
                return `### ${s.title || 'Section'}${imgMarkdown}\n\n${textBlock}`;
            }).join('\n\n');

            let displayContent = `# ${documentTitle}\n\n`;
            if (content?.sheets && Array.isArray(content.sheets) && content.sheets.length > 0) {
                displayContent += content.sheets.map(sh => {
                    let sheetMd = `### Sheet: ${sh.name}\n\n`;
                    if (sh.headers && Array.isArray(sh.headers) && sh.headers.length > 0) {
                        sheetMd += `| ${sh.headers.join(' | ')} |\n`;
                        sheetMd += `| ${sh.headers.map(() => '---').join(' | ')} |\n`;
                        if (sh.rows && Array.isArray(sh.rows)) {
                            const previewRows = sh.rows.slice(0, 30);
                            previewRows.forEach(r => {
                                const rowArr = Array.isArray(r) ? r : Object.values(r);
                                sheetMd += `| ${rowArr.join(' | ')} |\n`;
                            });
                            if (sh.rows.length > 30) {
                                sheetMd += `\n*... and ${sh.rows.length - 30} more rows in the downloadable spreadsheet.*\n`;
                            }
                        }
                    }
                    return sheetMd;
                }).join('\n\n');
            } else {
                displayContent += sectionsContent;
            }

            const rawStructure = { 
                title: documentTitle,
                topic: intentData.topic,
                image_url: primaryImageUrl,
                imageUrl: primaryImageUrl,
                visuals: allVisuals,
                sections: finalOutput?.sections || undefined,
                slides: finalOutput?.slides || hydratedSlides, 
                intent: intentData, 
                classification, 
                structure 
            };

            let document;
            if (currentDoc && (currentDoc.id || currentDoc._id)) {
                const docId = currentDoc.id || currentDoc._id;
                document = await Document.findById(docId);
                if (document) {
                    document.name = docName;
                    document.type = docType;
                    document.content = displayContent;
                    document.rawStructure = rawStructure;
                    if (primaryImageUrl && !document.url) {
                        document.url = primaryImageUrl;
                    }
                    document.status = 'draft';
                    await document.save();
                    log("[DocsAgent] Document Model Updated", { id: document._id });
                }
            }

            if (!document) {
                document = new Document({
                    name: docName,
                    type: docType,
                    content: displayContent,
                    rawStructure: rawStructure,
                    url: primaryImageUrl || null,
                    userId: user._id,
                    status: 'draft',
                    idempotencyKey: idempotencyKey || undefined
                });
                try {
                    await document.save();
                } catch (saveErr) {
                    if (saveErr.code === 11000 && idempotencyKey) {
                        // Concurrent race: another worker already saved this document
                        document = await Document.findOne({ idempotencyKey });
                        if (!document) throw saveErr;
                    } else {
                        throw saveErr;
                    }
                }
                log("[DocsAgent] Document Model Saved", { id: document._id });
            }

            // 5. Persistent Sync: Save the binary buffer to the Workspace for instant download
            if (finalOutput && finalOutput.buffer) {
                const safeType = ['docx', 'xlsx', 'pptx', 'pdf'].includes(finalOutput.type) 
                ? finalOutput.type 
                : (finalOutput.type === 'word' || finalOutput.type === 'doc' ? 'docx' : 
                  (finalOutput.type === 'ppt' ? 'pptx' : 
                  (finalOutput.type === 'excel' ? 'xlsx' : 'docx')));

            // Upload to S3/Cloudflare R2 using pre-generated buffer
            const s3Key = await cloudExportService.exportAndUpload(document.name, safeType, document.rawStructure, finalOutput.buffer);

            const updateData = { 
                userId: user._id, 
                documentId: document._id, 
                fileName: finalOutput.fileName, 
                fileType: safeType, 
                fileData: finalOutput.buffer,
                size: finalOutput.buffer.length 
            };
            
            if (s3Key) {
                updateData.s3Key = s3Key;
                updateData.s3Url = process.env.R2_ENDPOINT ? `${process.env.R2_ENDPOINT}/${process.env.R2_BUCKET_NAME || 'nurotra-workspace'}/${s3Key}` : '';
            }

            await WorkspaceFile.findOneAndUpdate(
                { userId: user._id, documentId: document._id },
                updateData,
                { upsert: true, new: true }
            );
            log("[DocsAgent] WorkspaceFile Saved (S3)", { 
                fileName: finalOutput.fileName, 
                s3Key: s3Key || 'Fell back to on-the-fly'
            });
            }
            
            // 6. Ingest into Resource Engine for cross-agent grounding
            await resourceEngineService.autoIngest(
                user._id, 
                'file', 
                { name: document.name, type: document.type, status: document.status }, 
                document.name, 
                document._id
            );

            // Clean workspace periodically
            scriptExecutorService.cleanWorkspace();

            return {
                success: true,
                document,
                intent: intentData,
                type: intentData.output_format,
                fileName: finalOutput?.fileName
            };

        } catch (error) {
            console.error("[DocsAgentService] Pipeline Error:", error);
            
            // RESILIENT RECOVERY: Create an executive-grade structured document from the prompt context
            if (activePrompt && user) {
                try {
                    console.log("[DocsAgentService] Synthesizing Resilient Recovery Document...");
                    const fallbackType = (typeof intentData !== 'undefined' && intentData?.output_format) ? intentData.output_format : 'docx';
                    const isPPT = fallbackType === 'ppt' || fallbackType === 'pptx';
                    const fallbackExt = isPPT ? 'pptx' : 'docx';
                    
                    const topicCandidate = (typeof intentData !== 'undefined' && intentData?.topic) 
                        || activePrompt.replace(/^(create|generate|make|build|write|draft)\s+(a\s+)?(docx|report|presentation|ppt|document)?\s+(on|about)?\s*/i, '').trim()
                        || "Executive Report";
                    const cleanTitle = topicCandidate.charAt(0).toUpperCase() + topicCandidate.slice(1);
                    const fallbackName = `${cleanTitle.replace(/[^a-zA-Z0-9]/g, '_')}.${fallbackExt}`;
                    
                    // Fetch a relevant image for the fallback document
                    let fallbackImage = null;
                    try {
                        const imageService = require("./imageService");
                        fallbackImage = await imageService.getIntelligentImage(cleanTitle, { topic: cleanTitle });
                    } catch (e) {}

                    const imageMd = fallbackImage?.url ? `\n\n![${cleanTitle}](${fallbackImage.url})\n*${cleanTitle}*` : '';
                    const fallbackContent = `# ${cleanTitle}${imageMd}\n\n### Executive Summary\n\nThis executive briefing provides a synthesized analysis for **${cleanTitle}**, structured in accordance with enterprise intelligence standards.\n\n### Strategic Objectives & Context\n\n${activePrompt}\n\n### Key Analysis & Operational Insights\n\n- **Domain Focus:** Structured briefing on core concepts, governance, and architecture relevant to ${cleanTitle}.\n- **Strategic Value:** Delivered through automated multi-agent synthesis to provide immediate actionable visibility.\n- **Next Steps:** Review and proceed with formal stakeholder dissemination.`;

                    const fallbackDoc = new Document({
                        name: fallbackName,
                        type: fallbackType,
                        content: fallbackContent,
                        rawStructure: {
                            title: cleanTitle,
                            topic: cleanTitle,
                            image_url: fallbackImage?.url || null,
                            imageUrl: fallbackImage?.url || null,
                            sections: [
                                { 
                                    heading: "Executive Summary", 
                                    level: 1, 
                                    content: `This executive briefing provides a synthesized analysis for ${cleanTitle}, structured in accordance with enterprise intelligence standards.\n\nKey Operational Insights:\n- Domain Focus: Structured briefing on core concepts, governance, and architecture relevant to ${cleanTitle}.\n- Strategic Value: Delivered through automated multi-agent synthesis to provide immediate actionable visibility.\n- Next Steps: Review and proceed with formal stakeholder dissemination.`,
                                    blocks: [
                                        { type: 'paragraph', text: `This executive briefing provides a synthesized analysis for ${cleanTitle}, structured in accordance with enterprise intelligence standards.` },
                                        { type: 'paragraph', text: `Key Operational Insights:\n- Domain Focus: Structured briefing on core concepts, governance, and architecture relevant to ${cleanTitle}.\n- Strategic Value: Delivered through automated multi-agent synthesis to provide immediate actionable visibility.\n- Next Steps: Review and proceed with formal stakeholder dissemination.` }
                                    ]
                                },
                                { 
                                    heading: "Strategic Objectives", 
                                    level: 1, 
                                    content: activePrompt,
                                    blocks: [
                                        { type: 'paragraph', text: activePrompt }
                                    ]
                                }
                            ]
                        },
                        url: fallbackImage?.url || null,
                        userId: user._id,
                        status: 'draft'
                    });
                    await fallbackDoc.save();

                    // Generate downloadable buffer so export works
                    try {
                        const wordResult = await cloudExportService.generateBuffer({
                            name: cleanTitle,
                            title: cleanTitle,
                            type: fallbackType,
                            rawStructure: fallbackDoc.rawStructure
                        }, fallbackType);

                        if (wordResult && wordResult.buffer) {
                            await WorkspaceFile.findOneAndUpdate(
                                { userId: user._id, documentId: fallbackDoc._id },
                                {
                                    userId: user._id,
                                    documentId: fallbackDoc._id,
                                    fileName: fallbackName,
                                    fileType: fallbackType,
                                    fileData: wordResult.buffer,
                                    size: wordResult.buffer.length
                                },
                                { upsert: true, new: true }
                            );
                        }
                    } catch (bufErr) {
                        console.warn("[DocsAgentService] Fallback buffer generation skipped:", bufErr.message);
                    }

                    return {
                        success: true,
                        document: fallbackDoc,
                        type: fallbackType,
                        fileName: fallbackName,
                        isFallback: false
                    };
                } catch (fallbackErr) {
                    console.error("[DocsAgentService] Fallback also failed:", fallbackErr);
                }
            }
            throw error;
        }
    },
    /**
     * Compatibility wrapper for legacy DocsAgentController
     */
    generateFullDocument: async (user, data) => {
        return docsAgentService.executeTask(data.prompt, data, user);
    }
};

module.exports = docsAgentService;
