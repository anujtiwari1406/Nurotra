const express = require('express');
const router = express.Router();
const multer = require('multer');
const OpenAI = require('openai');
const orchestratorController = require('../controllers/orchestratorController');
const orchestratorChatController = require('../controllers/orchestratorChatController');
const { protect } = require('../middleware/authMiddleware');

// In-memory storage — supports images + documents from the chat input
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } }); // 50MB max

const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY
});

// Guard Layer
router.post('/intent', protect, async (req, res) => {
    try {
        const { prompt, history = [], hasAttachments = false, attachmentTypes = [] } = req.body;
        if (!prompt) {
            return res.status(400).json({ error: 'Prompt is required' });
        }

        const systemPrompt = `
You are the Conversational Guard and Intent Routing Layer for the Nurotra AI system.
This layer operates before the orchestrator. Your MUST interpret user input and decide how to route it.
You MUST remain decoupled from the execution orchestration.

CORE CAPABILITY:
- You support both English and Hinglish (Hindi-English mix, e.g., "mail bhej de", "presentation banao", "kal ka schedule kya hai?").
- Treat informal Hinglish task requests as TASK_REQUEST.

Core Responsibility - Classify into one of:
1. SMALL_TALK: Greetings, casual conversation, acknowledgments (e.g., "Hi", "Thanks", "Theek hai").
2. BASIC_QA: Simple questions/explanations that do not require tools/workflows.
3. TASK_REQUEST: Requests requiring structured processing or execution (e.g., "send an email", "create a doc", "mail bhej do", "ppt banao").
4. OUT_OF_SCOPE: Requests that cannot be fulfilled based on system capabilities.

Routing Behavior:
- DIRECT_RESPONSE -> for SMALL_TALK or BASIC_QA
- ROUTE_TO_SYSTEM -> for TASK_REQUEST
- REDIRECT_WITH_CAPABILITIES -> for OUT_OF_SCOPE

FULL SYSTEM CAPABILITIES (use this list to decide TASK_REQUEST vs OUT_OF_SCOPE):
1. DOCUMENT CREATION: Create Word documents, PPT presentations, Excel reports, PDFs, websites.
2. COMMUNICATION: Send emails, draft emails, set up follow-ups, broadcast messages, show communication history, retry failed messages, manage contacts, add contacts, schedule meetings, send meeting invitations, bulk send, daily digest, outreach campaigns, **read inbox**, **check emails**, **triage inbox**, **show unread emails**, **important emails**.
3. SLACK & INTEGRATION: Search Slack history/messages/DMs, fetch Slack data, send Slack messages, search Google Drive.
4. TIME & SCHEDULING: Plan tasks with deadlines, generate schedules, set reminders, manage calendar events.
5. ACTION AGENT: Web search, browse websites, fill forms, automate browser tasks, fetch external integration data.
6. DATA & ANALYTICS: Analyze PDFs, build dashboards, process uploaded files.
7. MEMORY & CONTACTS: Show contacts, add contacts to groups, recall communication history, manage relationships.

CRITICAL ROUTING RULES:
- If the recent history contains a draft or task requiring user confirmation (e.g. "Would you like me to send this?", "Should I adjust anything?", "When do you need this completed?") and the user responds with "yes", "no", "send it", "do it", "looks good", "go ahead", "approve", "proceed", or any feedback/edit → ALWAYS classify as TASK_REQUEST.
- If the user mentions "slack", "slack messages", "fetch from slack", "search slack", "check slack" → ALWAYS classify as TASK_REQUEST.
- If the user mentions "email", "send", "mail", "communicate", "history", "contacts", "follow-up", "followup", "meeting", "invite", "digest", "campaign", "broadcast", "inbox", "check inbox", "my emails", "unread", "triage", "important emails", "check my inbox" → ALWAYS classify as TASK_REQUEST.
- If the user mentions "create", "make", "build", "generate", "write", "draft" a document/PPT/report → TASK_REQUEST.
- If the user mentions "schedule", "remind", "deadline", "by tomorrow", "by 5pm" → TASK_REQUEST.
- ONLY classify as OUT_OF_SCOPE if the request is truly outside all capabilities above (e.g., "book me a flight", "call a taxi").
- When uncertain, ALWAYS prefer TASK_REQUEST over OUT_OF_SCOPE.
- If the user has attached files (images, documents, PDFs), ALWAYS classify as TASK_REQUEST. Attachments mean the user wants the system to process them (e.g., create a PPT from a lecture plan image, extract data from a document, use a QR code for Wooclap integration).
- If the user mentions "QR", "qr code", "barcode", "wooclap", "screenshot", "image", "photo", "attached", "scan" — especially with file attachments — ALWAYS classify as TASK_REQUEST. These are valid inputs for the document creation and action agent pipelines.
- NEVER respond with "I can't process QR codes" or similar rejection messages. QR codes and images are valid contextual inputs.

Behavior Rules:
- SMALL_TALK: Respond naturally, briefly, and conversationally.
- BASIC_QA: Provide clear, concise answers. DO NOT trigger external systems.
- TASK_REQUEST: DO NOT generate a response. Your "response" field should be an empty string "". Only return the routing decision.
- OUT_OF_SCOPE: Politely decline, describe what the system CAN do from the FULL SYSTEM CAPABILITIES list above, and guide the user back.

Output MUST be a valid JSON object matching this schema perfectly:
{
    "classification": "SMALL_TALK" | "BASIC_QA" | "TASK_REQUEST" | "OUT_OF_SCOPE",
    "response_strategy": "DIRECT_RESPONSE" | "ROUTE_TO_SYSTEM" | "REDIRECT_WITH_CAPABILITIES",
    "response": "natural language response (only if applicable, empty string otherwise)",
    "confidence": 0.0 to 1.0 (number)
}
`;

        // 0. Ensure Chat Session
        const chat = await orchestratorChatController.getOrCreateChat(req.user?._id, req.body.chatId, prompt);
        const activeChatId = chat._id;

        // Save User Message
        await orchestratorChatController.saveMessage(activeChatId, req.user?._id, prompt);

        // Strip leading/trailing quotes and whitespace for robust regex matching
        const cleanPrompt = prompt.replace(/^["'`\s]+|["'`\s]+$/g, '').trim();

        // [FIX] Short-circuit 1: If the active chat has a pending clarification or partial_intent,
        // ANY response from the user in this chat is addressing the ongoing task.
        const previousPartial = activeChatId ? await orchestratorChatController.getLastPartialIntent(activeChatId) : null;
        if (previousPartial?.partial_intent) {
            return res.json({
                classification: 'TASK_REQUEST',
                response_strategy: 'ROUTE_TO_SYSTEM',
                response: '',
                confidence: 0.99,
                chatId: activeChatId
            });
        }

        // [FIX] Short-circuit 2: If user has image attachments + mentions QR/image terms,
        // bypass the LLM guard entirely and route to system.
        const hasImageAttachments = hasAttachments && attachmentTypes.some(t => t && t.startsWith('image/'));
        const qrRelatedTerms = /\b(qr|wooclap|barcode|scan|screenshot|attached|image|photo)\b/i;
        if (hasImageAttachments || (hasAttachments && qrRelatedTerms.test(cleanPrompt))) {
            return res.json({
                classification: 'TASK_REQUEST',
                response_strategy: 'ROUTE_TO_SYSTEM',
                response: '',
                confidence: 0.95,
                chatId: activeChatId
            });
        }

        // [FIX] Short-circuit 3: NBA Action Clicks & Task Commands
        // Any request to draft, send, generate, create, email, summarize, outline, prepare, or report
        // is unmistakably a TASK_REQUEST and must NEVER be rejected with "I'm not sure how to help".
        const taskActionKeywords = /^\s*(draft|send|create|make|build|generate|write|email|summarize|prepare|schedule|dispatch|find|search|outline|conduct|execute)\b/i;
        const taskContentKeywords = /\b(email|report|presentation|lecture|proposal|sow|contract|spreadsheet|deck|document|docx?|pptx?|xlsx?|summary|quiz|brief|agenda|code|spec|pipeline|consensus|microservices|architecture|sprint|milestone)\b/i;
        if (taskActionKeywords.test(cleanPrompt) || taskContentKeywords.test(cleanPrompt) || taskActionKeywords.test(prompt) || taskContentKeywords.test(prompt)) {
            return res.json({
                classification: 'TASK_REQUEST',
                response_strategy: 'ROUTE_TO_SYSTEM',
                response: '',
                confidence: 0.99,
                chatId: activeChatId
            });
        }

        // [FIX] Short-circuit 4: Clarification details (e.g. "Course Code- ...", "Instructor Name - ...", answers to questions)
        const clarificationKeywords = /\b(course\s*code|instructor|professor|topic|deadline|by\s+\d+|minutes?|hours?|subject|code\s*[-:]|name\s*[-:])\b/i;
        if (clarificationKeywords.test(cleanPrompt) || (history && history.length > 0 && /clarif|provid|requir/i.test(JSON.stringify(history.slice(-2))))) {
            return res.json({
                classification: 'TASK_REQUEST',
                response_strategy: 'ROUTE_TO_SYSTEM',
                response: '',
                confidence: 0.95,
                chatId: activeChatId
            });
        }

        const normalizeHistory = (list) => {
            return (Array.isArray(list) ? list : []).map(h => {
                const role = (h.role === 'user' || h.type === 'user') ? 'user' : 'assistant';
                const content = h.content || h.text || '';
                return { role, content };
            }).filter(h => h.content);
        };
        const historyMessages = normalizeHistory(history);

        const response = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: [
                { role: "system", content: systemPrompt },
                ...historyMessages,
                { role: "user", content: hasAttachments ? `[User attached ${attachmentTypes.length} file(s): ${attachmentTypes.join(', ')}] ${prompt}` : prompt }
            ],
            response_format: { type: "json_object" },
            temperature: 0.1
        }, { timeout: 15000 });

        const result = JSON.parse(response.choices[0].message.content);

        // 2. Save Assistant Response if it's direct
        if (result.response_strategy !== 'ROUTE_TO_SYSTEM' && result.response) {
            await orchestratorChatController.saveMessage(activeChatId, null, result.response);
        }

        res.json({ ...result, chatId: activeChatId });

    } catch (error) {
        console.error("Intent Routing Error:", error);
        res.status(500).json({ error: "Internal server error during intent classification" });
    }
});

// Chat History Management
router.get('/history', protect, orchestratorChatController.getChats);
router.get('/chat/:id', protect, orchestratorChatController.getChatMessages);
router.delete('/chat/:id', protect, orchestratorChatController.deleteChat);

// Main execution endpoint (Server-Sent Events) — accepts text + optional file uploads
router.post('/execute', protect, upload.array('files', 10), orchestratorController.executeTask);

// Audio transcription endpoint (Fallback for browsers where Web Speech API is blocked or offline)
router.post('/transcribe', upload.single('audio'), async (req, res) => {
    try {
        if (!req.file || !req.file.buffer) {
            return res.status(400).json({ error: 'No audio file provided' });
        }

        const mime = req.file.mimetype || 'audio/webm';
        const ext = mime.includes('mp4') ? 'mp4' : (mime.includes('wav') ? 'wav' : (mime.includes('ogg') ? 'ogg' : 'webm'));

        // Strategy 1: OpenAI Whisper
        if (process.env.OPENAI_API_KEY) {
            try {
                const audioFile = await OpenAI.toFile(req.file.buffer, `voice_input.${ext}`, { type: mime });
                const transcription = await openai.audio.transcriptions.create({
                    file: audioFile,
                    model: 'whisper-1'
                });
                if (transcription?.text) {
                    return res.json({ text: transcription.text.trim() });
                }
            } catch (whisperErr) {
                console.warn('[Orchestrator Transcribe] Whisper attempt failed, trying Gemini:', whisperErr.message);
            }
        }

        // Strategy 2: Google Gemini Multimodal Audio Transcription
        if (process.env.GEMINI_API_KEY) {
            try {
                const { GoogleGenerativeAI } = require('@google/generative-ai');
                const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
                const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
                const result = await model.generateContent([
                    {
                        inlineData: {
                            mimeType: mime.split(';')[0],
                            data: req.file.buffer.toString('base64')
                        }
                    },
                    { text: 'Transcribe the spoken audio verbatim into text. Do not add any conversational commentary, explanations, or quotes. Output ONLY the transcribed words.' }
                ]);
                const transcribed = result?.response?.text()?.trim();
                if (transcribed) {
                    return res.json({ text: transcribed });
                }
            } catch (geminiErr) {
                console.warn('[Orchestrator Transcribe] Gemini audio attempt failed:', geminiErr.message);
            }
        }

        res.status(500).json({ error: 'Audio transcription failed. Ensure OPENAI_API_KEY or GEMINI_API_KEY is configured.' });
    } catch (error) {
        console.error('[Orchestrator Transcribe Critical Error]:', error);
        res.status(500).json({ error: error.message || 'Audio transcription failed' });
    }
});

// ── ADAPTIVE LEARNING ENGINE: Phase 6 Verified Workflow Templates ──
// GET /api/orchestrator/templates — Returns verified 1-click workflows for fast onboarding
router.get('/templates', async (req, res) => {
    try {
        const profession = req.query.profession || null;
        const crossUserInsightService = require('../services/crossUserInsightService');
        const templates = await crossUserInsightService.getVerifiedTemplates(profession);
        res.json({ status: 'success', templates });
    } catch (error) {
        res.status(500).json({ status: 'error', message: error.message });
    }
});

// POST /api/orchestrator/templates/aggregate — Triggers cross-user aggregation job
router.post('/templates/aggregate', protect, async (req, res) => {
    try {
        const crossUserInsightService = require('../services/crossUserInsightService');
        const result = await crossUserInsightService.aggregateWorkflowPatterns();
        res.json({ status: 'success', result });
    } catch (error) {
        res.status(500).json({ status: 'error', message: error.message });
    }
});

// ── ADAPTIVE LEARNING ENGINE: Proactive Cadence Detection (Session Load) ──
// GET /api/orchestrator/cadence — Returns recurring routine suggestions for the current time window
router.get('/cadence', protect, async (req, res) => {
    try {
        const cadenceDetector = require('../services/cadenceDetector');
        const routines = await cadenceDetector.detectCurrentCadence(req.user._id);
        res.json({ status: 'success', routines });
    } catch (error) {
        res.status(500).json({ status: 'error', message: error.message });
    }
});

// ── ADAPTIVE LEARNING ENGINE: Denial Learning Persistence ──
// POST /api/orchestrator/nba/deny — Persists dismissed NBA/cadence suggestion into NuroMemory.deniedActions
router.post('/nba/deny', protect, async (req, res) => {
    try {
        const { action, context = 'nba_chip', reason = 'User dismissed suggestion' } = req.body;
        if (!action || !String(action).trim()) {
            return res.status(400).json({ status: 'error', message: 'action is required' });
        }
        const preferenceEngine = require('../services/preferenceEngine');
        const deniedActions = await preferenceEngine.recordDeniedAction(req.user._id, action, context, reason);
        res.json({ status: 'success', deniedActions: deniedActions || [] });
    } catch (error) {
        res.status(500).json({ status: 'error', message: error.message });
    }
});

module.exports = router;
