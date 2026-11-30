const orchestratorService = require('../services/orchestratorService');
const learningService = require('../services/learningService');
const docsAgentService = require('../services/docsAgentService');
const communicationService = require('../services/communicationService');
const actionExecutionService = require('../services/actionExecutionService');
const timeAgentController = require('./timeAgentController');
const orchestratorChatController = require('./orchestratorChatController');
const intentAnalyzer = require('../services/agents/intentAnalyzer');
const multiIntentDispatcher = require('../services/multiIntentDispatcher');
const { getTemporalContext, parseRelativeTime, computeSmartExecutionTime } = require('../utils/timeHelper');
const TimeTask = require('../models/TimeTask');
const ScheduledTask = require('../models/ScheduledTask');
const { getBackendUrl } = require("../utils/urlHelper");
const visionParser = require('../services/visionParser');

const executionStateService = require('../services/executionStateService');
const failureClassifier = require('../services/failureClassifier');
const MissionExecution = require('../models/MissionExecution');
const WorkflowExecution = require('../models/WorkflowExecution');
const workflowSignatureService = require('../services/workflowSignatureService');
const NuroMemory = require('../models/NuroMemory');

const emitEndSessionDebrief = async (userId, sendUpdate) => {
    try {
        const topTasks = await TimeTask.find({ 
            userId, 
            status: { $in: ['pending', 'in-progress'] } 
        })
        .sort({ deadline: 1 })
        .limit(4);

        if (topTasks && topTasks.length > 0) {
            sendUpdate('debrief_snapshot', 'End of Session Debrief', false, { tasks: topTasks });
        }
    } catch (e) {
        console.error("Failed to emit debrief:", e);
    }
};

/**
 * GLOBAL IN-MEMORY ASSET STORE FOR MULTI-TURN SESSIONS
 * Persists file Buffers across clarification turns for a specific chat.
 */
const globalSessionAssets = {};

/**
 * CORE EXECUTION ENGINE: NUROTRA ORCHESTRATION ORCHESTRA (NOO)
 * Orchestrates multi-agent sequential execution with shared state.
 */

// Keywords that signal the user wants the output communicated/sent or wants to read inbox
const COMM_TRIGGER_KEYWORDS = [
    'send', 'email', 'notify', 'share', 'dispatch', 'forward',
    'deliver', 'whatsapp', 'message', 'inform', 'ping',
    'history', 'contacts', 'contact', 'digest', 'follow-up', 'followup',
    'follow up', 'broadcast', 'campaign', 'draft', 'meeting', 'reminder',
    // ── Email Triage ──
    'inbox', 'check my inbox', 'triage', 'unread', 'my emails',
    'important emails', 'new emails', 'read inbox', 'check emails'
];

/**
 * Detect whether the user's prompt implies a "send/notify" action.
 */
const hasCommIntent = (prompt) => {
    const lower = prompt.toLowerCase();
    // Do not treat "tell me ..." queries as an external communication/email send request
    if (/\btell\s+me\b/.test(lower) && !/\b(send|email|mail|broadcast|forward|message\s+[a-z]+|notify)\b/.test(lower)) {
        return COMM_TRIGGER_KEYWORDS.some(kw => kw !== 'message' && lower.includes(kw));
    }
    return COMM_TRIGGER_KEYWORDS.some(kw => lower.includes(kw));
};

/**
 * Build a context-enriched prompt for the Communication Agent.
 * Injects the document ID and name from shared context so dispatch_output
 * can resolve the deliverable without searching chat history.
 */
const buildCommPrompt = async (originalPrompt, sharedContext, userId = null) => {
    const outputs = sharedContext.outputs || {};
    
    // Find the most recent document produced by the docs/action agent
    let docContext = '';
    for (const [stepKey, stepResult] of Object.entries(outputs)) {
        if (stepResult?.document?._id) {
            const docId = stepResult.document._id;
            const docName = stepResult.document.name || 'Generated Document';
            const baseUrl = getBackendUrl();
            let contentSnippet = '';
            if (stepResult.document.content) {
                const raw = typeof stepResult.document.content === 'string' ? stepResult.document.content : JSON.stringify(stepResult.document.content);
                contentSnippet = `\nDocument Content / Notes:\n${raw.substring(0, 3500)}`;
            }
            docContext = `\n\n[DELIVERABLE CONTEXT]\nDocument ID: ${docId}\nDocument Name: ${docName}\nDownload Link: ${baseUrl}/api/workspace/download/${docId}${contentSnippet}`;
            break;
        }
    }

    // If outputs is empty (e.g. user clicked an NBA follow-up action in a new turn), resolve the user's latest deliverable
    // ONLY if the prompt actually references a document/report/deliverable/attachment (never inject stale docs into unrelated emails/meeting invites)
    const promptMentionsDoc = /\b(report|document|doc|docx|pdf|xlsx|ppt|pptx|presentation|slides?|file|sheet|deliverable|attach|it)\b/i.test(originalPrompt || '');
    const isStandaloneMeeting = /\b(meeting\s+link|meeting\s+invitation|meeting\s+invite|google\s*meet|zoom|calendar\s+invite)\b/i.test(originalPrompt || '')
        && !/\b(report|document|doc|docx|pdf|xlsx|ppt|pptx|presentation|slides?|file|sheet|deliverable|attach)\b/i.test(originalPrompt || '');
    if (!docContext && userId && promptMentionsDoc && !isStandaloneMeeting) {
        try {
            const Document = require('../models/Document');
            const recentDoc = await Document.findOne({ userId }).sort({ createdAt: -1 });
            if (recentDoc) {
                const baseUrl = getBackendUrl();
                let contentSnippet = '';
                if (recentDoc.content) {
                    const raw = typeof recentDoc.content === 'string' ? recentDoc.content : JSON.stringify(recentDoc.content);
                    contentSnippet = `\nDocument Content / Notes:\n${raw.substring(0, 3500)}`;
                }
                docContext = `\n\n[DELIVERABLE CONTEXT FROM PRECEDING RUN]\nDocument ID: ${recentDoc._id}\nDocument Name: ${recentDoc.name}\nDownload Link: ${baseUrl}/api/workspace/download/${recentDoc._id}${contentSnippet}`;
            }
        } catch (e) {
            console.warn('[Orchestrator] Could not resolve preceding deliverable:', e.message);
        }
    }

    // Include any verified real data retrieved from Slack, Drive, or external platforms
    let dataContext = '';
    for (const [stepKey, stepResult] of Object.entries(outputs)) {
        if (stepResult?.data?.answer || stepResult?.data?.extractedText) {
            const raw = stepResult.data.answer || stepResult.data.extractedText;
            if (typeof raw === 'string' && raw.trim()) {
                dataContext = `\n\n[VERIFIED DATA RETRIEVED FROM INTEGRATIONS (USE THESE ACTUAL VALUES IN SUMMARY/EMAIL)]:\n${raw.substring(0, 2000)}`;
                break;
            }
        }
    }
    
    return originalPrompt + docContext + dataContext;
};

const executeTask = async (req, res) => {
    let { prompt, guardDecision, history = [], chatId = null } = req.body;
    
    if (typeof guardDecision === 'string') {
        try { guardDecision = JSON.parse(guardDecision); } catch(e) {}
    }
    if (typeof history === 'string') {
        try { history = JSON.parse(history); } catch(e) { history = []; }
    }
    const normalizeHistory = (list) => {
        return (Array.isArray(list) ? list : []).map(h => {
            const role = (h.role === 'user' || h.type === 'user') ? 'user' : 'assistant';
            const content = h.content || h.text || h.result?.message || h.result?.commData?.draft || '';
            return { role, content };
        }).filter(h => h.content);
    };
    history = normalizeHistory(history);

    const userId = req.user?._id;
    const uploadedFiles = req.files || []; // Files from multer

    // STEP 0: Guard Layer Validation
    // If guardDecision is present and strategy is ROUTE_TO_SYSTEM, continue to NOO.
    // The /intent endpoint already saved the user message, so we skip saving it again.
    const guardAlreadySaved = !!(guardDecision && guardDecision.response_strategy === 'ROUTE_TO_SYSTEM');

    if (guardDecision && guardDecision.response_strategy !== 'ROUTE_TO_SYSTEM') {
        return res.status(200).json({ success: true, bypassed: true, message: "Handled by Guard Layer." });
    }

    if (!prompt) return res.status(400).json({ error: "Prompt required." });

    // Initialize SSE Stream
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (res.flushHeaders) {
        res.flushHeaders();
    }

    let isClientConnected = true;
    res.on('close', () => {
        if (!res.writableEnded) {
            isClientConnected = false;
            console.log(`[Orchestrator] Client connection closed / aborted prematurely for user ${userId}, chat ${chatId}`);
        }
    });

    const isCancelled = () => !isClientConnected;

    const sendUpdate = (phase, content, isThought = false, extra = {}) => {
        if (!isClientConnected || res.writableEnded) return;
        try {
            res.write(`data: ${JSON.stringify({ phase, content, isThought, data: extra })}\n\n`);
            if (res.flush) res.flush();
        } catch (writeErr) {
            console.error(`[Orchestrator] sendUpdate write error on phase ${phase}:`, writeErr.message);
        }
    };

    try {
        // [NEW] Triage Reply Interceptor
        const isNewCommand = prompt.length > 60 || /^\s*Nurotra/i.test(prompt) || /\b(1\.|2\.|step 1|search|generate|create|dispatch)\b/i.test(prompt);
        if (isNewCommand) {
            // Clean up any stale triage tasks from previous sessions
            await ScheduledTask.deleteMany({ userId, status: 'requires_input' });
        }

        const pendingTriageTasks = await ScheduledTask.find({ userId, status: 'requires_input' });
        if (!isNewCommand && pendingTriageTasks.length > 0) {
            
            const aiService = require('../services/aiService');
            const checkPrompt = `
You have queued tasks waiting for missing details:
${pendingTriageTasks.map(t => `- Task ID: ${t._id}, Need: ${t.clarificationPrompt}`).join('\\n')}

User's new message: "${prompt}"

Does the user's message provide info for ANY of these tasks, OR does it tell you to ignore/skip the missing details (e.g., "just go with it", "ignore it", "no more details")?
If YES (it is a reply providing context OR refusing to provide more context):
Output strict JSON:
{
  "isReply": true,
  "updates": [
    {
      "taskId": "<task id>",
      "isFullyAnswered": <true or false. Set to TRUE if the user answered the missing questions, OR if they explicitly told you to ignore/skip the remaining questions (e.g. "just go with it"). If they only answered ONE question and didn't tell you to ignore the rest, set to FALSE.>,
      "remainingQuestions": "<if false, what is strictly required and still missing?>",
      "extractedDetails": "<the details they provided, or 'User declined to provide more details'>"
    }
  ],
  "message": "<Generate a short conversational response confirming receipt. If all tasks are now fully answered, just say 'Great, I have everything I need!' Do NOT ask more questions unless absolutely necessary.>"
}

If NO (it is a completely unrelated brand new task, like 'search the web'):
Output strict JSON: {"isReply": false}
`;
            let triageCheckStr = await aiService.generateWithFallback(prompt, checkPrompt, [], [], { forceJson: true });
            triageCheckStr = triageCheckStr.replace(/```json|```/g, "").trim();
            try {
                const parsedCheck = JSON.parse(triageCheckStr);
                if (parsedCheck.isReply) {
                    sendUpdate('narrative', 'Processing triage reply...', true);
                    
                    if (parsedCheck.updates && parsedCheck.updates.length > 0) {
                        for (const update of parsedCheck.updates) {
                            const taskToUpdate = pendingTriageTasks.find(t => t._id.toString() === update.taskId);
                            if (taskToUpdate) {
                                taskToUpdate.rawPrompt += ` (User details: ${update.extractedDetails})`;
                                if (update.isFullyAnswered) {
                                    taskToUpdate.status = 'pending';
                                } else {
                                    taskToUpdate.status = 'requires_input';
                                    taskToUpdate.clarificationPrompt = update.remainingQuestions;
                                }
                                await taskToUpdate.save();
                            }
                        }
                    } else {
                        // Fallback if AI didn't provide specific updates array
                        for (const t of pendingTriageTasks) {
                            t.rawPrompt += ` (User context: ${prompt})`;
                            t.status = 'pending';
                            await t.save();
                        }
                    }
                    
                    const finalMsg = parsedCheck.message || "I've noted those details. Please provide any remaining missing info.";
                    sendUpdate('chatter', finalMsg, false, { agent: 'orchestrator', role: 'assistant' });
                    
                    if (chatId) {
                        await orchestratorChatController.saveMessage(chatId, null, finalMsg);
                    }
                    sendUpdate('complete', 'Triage reply processed.', true, { chatId });
                    return res.end();
                }
            } catch (e) {
                console.error('[Orchestrator] Failed to parse triage check:', e);
            }
        }

        // [NEW] Multi-Intent Dispatcher Interception
        sendUpdate('narrative', 'Analyzing prompt for multi-task / temporal constraints...', true);
        const subTasks = await multiIntentDispatcher.splitPromptIntents(prompt, history);
        
        const isMultiTask = subTasks.length > 1;
        const hasFutureTasks = subTasks.some(t => t.execution_time && t.execution_time.toLowerCase() !== 'now');

        const immediateSubTasks = subTasks.filter(t => !t.execution_time || t.execution_time.toLowerCase() === 'now');
        const futureSubTasks = subTasks.filter(t => t.execution_time && t.execution_time.toLowerCase() !== 'now');

        if (futureSubTasks.length > 0) {
            sendUpdate('narrative', `Detected ${immediateSubTasks.length} immediate task(s) and ${futureSubTasks.length} scheduled task(s)...`, true);
            
            const scheduledTasks = [];
            for (const t of futureSubTasks) {
                let { scheduledAt } = computeSmartExecutionTime(t.raw_prompt, t.execution_time);
                if (!scheduledAt || isNaN(scheduledAt.getTime())) scheduledAt = new Date();

                const isEmailTask = t.target_agent === 'communication_agent' || /\b(email|mail|send.*email|send.*mail)\b/i.test(t.raw_prompt);
                const emailMatch = t.raw_prompt.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);

                const taskDoc = new ScheduledTask({
                    userId,
                    rawPrompt: t.raw_prompt,
                    targetAgent: t.target_agent || 'docs_agent',
                    scheduledTime: scheduledAt,
                    status: isEmailTask ? 'pending_approval' : 'pending',
                    requiresApproval: isEmailTask,
                    emailDetails: {
                        to: emailMatch ? emailMatch[1] : "",
                        subject: isEmailTask ? `Scheduled Email: ${t.raw_prompt.substring(0, 40)}` : "",
                        body: t.raw_prompt
                    },
                    missingMetadataKeys: [],
                    clarificationPrompt: null,
                    taskPayload: {
                        raw_prompt: t.raw_prompt,
                        target_agent: t.target_agent,
                        execution_time: t.execution_time
                    }
                });
                await taskDoc.save();
                scheduledTasks.push(taskDoc);
            }
            
            // Emit schedule timeline for the future tasks
            sendUpdate('timeline_snapshot', 'Scheduled Timeline Updated', false, { 
                tasks: scheduledTasks,
                requires_input: false
            });
            
            sendUpdate('chatter', `📅 Locked in ${futureSubTasks.length} task(s) on your schedule. Executing immediate tasks now...`, false, { agent: 'orchestrator', role: 'assistant' });

            // If there are immediate tasks, execute them NOW in real-time!
            if (immediateSubTasks.length > 0) {
                const immediatePrompt = immediateSubTasks.map(t => t.raw_prompt).join('\n');
                await runMission({
                    prompt: immediatePrompt,
                    history,
                    chatId,
                    userId,
                    uploadedFiles,
                    sendUpdate,
                    user: req.user,
                    skipSaveUserMessage: guardAlreadySaved,
                    context: { isImmediate: true },
                    isCancelled
                });
            } else {
                sendUpdate('complete', 'Tasks scheduled successfully.', true, { chatId });
            }
            if (!res.writableEnded) {
                return res.end();
            }
            return;
        }

        // If single task and meant for 'now', run normal mission
        await runMission({
            prompt,
            history,
            chatId,
            userId,
            uploadedFiles,
            sendUpdate,
            user: req.user,
            skipSaveUserMessage: guardAlreadySaved,
            isCancelled
        });
        if (!res.writableEnded) {
            res.end();
        }
    } catch (error) {
        console.error('[Orchestrator] NOO Pipeline Crash:', error);
        sendUpdate('error', 'Critical mission failure. Emergency shutdown initiated.', true, { error: error.message });
        if (!res.writableEnded) {
            res.end();
        }
    }
};

/**
 * STANDALONE MISSION RUNNER
 * Can be called by the HTTP controller OR the Temporal Worker.
 */
const runMission = async ({ prompt, history = [], chatId = null, userId, sendUpdate, user, context = null, uploadedFiles = [], skipSaveUserMessage = false, isCancelled = null }) => {
    let activeChatId = chatId;
    let sharedContext = context || {
        outputs: {},
        userId,
        workflowId: null,
        socket: null, 
        workflowTitle: prompt.substring(0, 50) + "..."
    };

    // CEO SAFETY: Ensure outputs, userId, and tasks exist for immediate/resumed missions
    if (!sharedContext.outputs) sharedContext.outputs = {};
    if (!sharedContext.userId && userId) sharedContext.userId = userId;
    if (context && context.tasks && !sharedContext.tasks) {
        sharedContext.tasks = context.tasks;
    }

    // STEP -1: Session Initialization
    if (userId) {
        const chat = await orchestratorChatController.getOrCreateChat(userId, activeChatId, prompt);
        activeChatId = chat._id;
        sharedContext.workflowId = activeChatId;
        // Only save the user message if the Guard Layer hasn't already done so.
        // This prevents duplicate messages when /intent is called before /execute.
        if (!skipSaveUserMessage) {
            const attachedFilenames = uploadedFiles.map(f => f.originalname);
            await orchestratorChatController.saveMessage(activeChatId, userId, prompt, "text");
            
            // Announce uploaded files in the stream so the UI can display them
            if (attachedFilenames.length > 0) {
                sendUpdate('narrative', `📎 Received ${attachedFilenames.length} file(s): ${attachedFilenames.join(', ')}`, false);
            }
        }

        // ── ADAPTIVE LEARNING: Passive Reaction Sensor (Phase 2) ──
        // Check if user re-prompted within 120s to capture friction point
        try {
            const outcomeTrackerService = require('../services/outcomeTrackerService');
            outcomeTrackerService.trackPotentialRePrompt(userId, activeChatId, prompt).catch(() => {});
            // Heuristic Denial Learning: capture explicit "never suggest / stop recommending" commands
            const denyMatch = String(prompt || '').match(/\b(?:never|don'?t|do not|stop)\s+(?:suggest(?:ing)?|recommend(?:ing)?|include|show(?:ing)?|send(?:ing)?)\s+([^.!?\n]{3,60})/i);
            if (denyMatch && denyMatch[1]) {
                const preferenceEngine = require('../services/preferenceEngine');
                preferenceEngine.recordDeniedAction(userId, denyMatch[1].trim(), 'explicit_chat_command', prompt.substring(0, 120)).catch(() => {});
            }
        } catch (otErr) {}
    }

    // Initialize Global Asset Store for this Chat
    if (activeChatId && !globalSessionAssets[activeChatId]) {
        globalSessionAssets[activeChatId] = {};
    }

    const assetMap = activeChatId ? globalSessionAssets[activeChatId] : {};
    
    // NEW VISION PARSER LOGIC
    let visionExtractedText = "";
    if (uploadedFiles && uploadedFiles.length > 0) {
        const multimediaContext = uploadedFiles.map(f => ({
            data: f.buffer.toString('base64'),
            mimeType: f.mimetype
        }));
        sendUpdate('narrative', 'Analyzing uploaded images with Vision AI...', true);
        visionExtractedText = await visionParser.extractTextFromImages(multimediaContext, prompt);
        
        for (const f of uploadedFiles) {
            assetMap[f.originalname] = f.buffer;
        }
    }
    
    const enrichedPrompt = prompt + visionExtractedText;

    // Time Agent interception moved down to preserve partial_intent

    // STEP 1: Intent Analysis
    const [intentResult, docTypeResult, riskResult] = await Promise.all([
        orchestratorService.engine.classifyIntent(enrichedPrompt),
        orchestratorService.engine.detectDocType(enrichedPrompt),
        orchestratorService.engine.detectRisk(enrichedPrompt)
    ]);
    
    const consolidatedIntent = {
        ...intentResult,
        docType: docTypeResult.type,
        isHighRisk: riskResult.isHighRisk
    };

    sendUpdate('intent', 'Intent fully mapped.', true, consolidatedIntent);

    // STEP 2: Task Breakdown was moved below to use fully merged intent

    // The Time Agent UI Card emission block was moved down after tasks array is fully defined.

    const temporalContext = getTemporalContext();

    // COMM FAST-PATH: If all tasks are communication_agent tasks, skip the Docs Agent
    // vagueness check entirely. Comm tasks like "show history", "show contacts",
    // "give me digest" are perfectly valid with no document topic or deadline.
    // However, if the prompt explicitly asks to create a document/presentation/lecture, we MUST run intentAnalyzer
    // so that topic, academic_level, client_context, and depth parameters are preserved.
    const isCommOnlyMission = sharedContext.tasks && sharedContext.tasks.length > 0 && sharedContext.tasks.every(t => t.suggested_agent === 'communication_agent');
    const hasCommKeyword = hasCommIntent(prompt);
    const hasDocKeyword = /\b(ppt|pptx|presentation|slides?|deck|lecture|powerpoint|word|doc|docx|report|article|proposal|memo|brief|excel|sheet|xlsx|spreadsheet|pdf|document)\b/i.test(prompt);
    const hasTimeKeyword = /\b(in|at|by|tomorrow|today|seconds?|minutes?|hours?|days?|weeks?|months?)\b/i.test(prompt);

    let analyzerResult = { is_vague: false };
    if (!isCommOnlyMission && (hasDocKeyword || !hasCommKeyword || hasTimeKeyword)) {
        analyzerResult = await intentAnalyzer.analyzeIntent(enrichedPrompt, history, [], temporalContext);
    }
    
    // ── PARTIAL INTENT MERGE: Check if we have a previous clarification state in history ──
    let mergedIntentData = analyzerResult;
    const cleanPromptText = prompt.replace(/^["'`\s]+|["'`\s]+$/g, '').trim();
    const isNewDistinctMission = /^\s*(draft|send|create|make|build|generate|write|email|summarize|prepare|schedule|outline)\b/i.test(cleanPromptText) && 
        cleanPromptText.length > 25 &&
        !/^(course|instructor|code\s*[-:]|name\s*[-:]|here\s+is|yes|no|skip|proceed|continue)/i.test(cleanPromptText);

    if (isNewDistinctMission && activeChatId) {
        // Clear stale partial intent from previous turns so it does not trap this new mission
        await orchestratorChatController.clearPartialIntent(activeChatId);
    }

    const previousPartial = (!isNewDistinctMission && activeChatId) ? await orchestratorChatController.getLastPartialIntent(activeChatId) : null;
    if (previousPartial?.partial_intent) {
        const prev = previousPartial.partial_intent;

        // Deterministic extraction for Galgotias metadata from user reply
        const promptLower = (prompt || "").toLowerCase().trim();
        const courseCodeMatch = promptLower.match(/(?:course\s*code|course|code)\s*[:=\-]?\s*([a-z0-9]+)/i);
        const instructorMatch = prompt.match(/(?:instructor\s*(?:name)?|faculty|prof(?:essor)?)\s*[:=\-]?\s*([a-zA-Z\s]+?)(?:$|,|\n|\s*(?:course|date|wooclap))/i);
        
        const extractedCourseCode = courseCodeMatch ? courseCodeMatch[1].trim() : null;
        const extractedInstructor = instructorMatch ? instructorMatch[1].trim() : null;

        // Deep merge: new data overrides old, but old fields are preserved if new is falsy
        mergedIntentData = {
            ...prev,
            ...analyzerResult,
            topic: analyzerResult.topic || prev.topic,
            output_format: analyzerResult.output_format || prev.output_format,
            slides: analyzerResult.slides || prev.slides || null,
            audience: analyzerResult.audience || prev.audience,
            purpose: prev.purpose || analyzerResult.purpose,
            // Merge galgotias_metadata specifically, preventing nulls from overriding existing values
            galgotias_metadata: {
                course_code: extractedCourseCode || analyzerResult.galgotias_metadata?.course_code || prev.galgotias_metadata?.course_code,
                instructor: extractedInstructor || analyzerResult.galgotias_metadata?.instructor || prev.galgotias_metadata?.instructor,
                date: analyzerResult.galgotias_metadata?.date || prev.galgotias_metadata?.date,
                exclude_qr: analyzerResult.galgotias_metadata?.exclude_qr || prev.galgotias_metadata?.exclude_qr || false,
                wooclap_links: (analyzerResult.galgotias_metadata?.wooclap_links && analyzerResult.galgotias_metadata.wooclap_links.length > 0)
                                ? analyzerResult.galgotias_metadata.wooclap_links
                                : (prev.galgotias_metadata?.wooclap_links || [])
            },
            // If the user provided metadata in the new turn, it's no longer vague
            is_vague: analyzerResult.is_vague,
            client_context: analyzerResult.client_context || prev.client_context,
            clarification_prompt: analyzerResult.clarification_prompt || prev.clarification_prompt,
        };
        // Also re-run general vagueness check: if topic was restored and there is no missing deadline, it's not vague
        if (mergedIntentData.topic && mergedIntentData.topic.length >= 3 && mergedIntentData.clarification_prompt?.includes('task be about')) {
            mergedIntentData.is_vague = false;
            mergedIntentData.clarification_prompt = null;
        }

        // Also re-run the vagueness check: if galgotias_metadata is now complete, clear vagueness
        if (mergedIntentData.client_context === 'Galgotias') {
            const promptLower = (prompt || "").toLowerCase().trim();
            const isQRDeniedInPrompt = 
                /\b(exclude|without|no|skip|don'?t|drop|remove|omit)\b.*\b(qr|wooclap)\b/i.test(promptLower) ||
                /\b(qr|wooclap)\b.*\b(exclude|skip|omit|remove|drop|none)\b/i.test(promptLower) ||
                /\b(proceed|continue|do|generate)\s+without\b/i.test(promptLower) ||
                /\b(exclude the qr|no qr|skip qr|without qr|exclude qr)\b/i.test(promptLower);

            const gm = mergedIntentData.galgotias_metadata || {};
            if (isQRDeniedInPrompt) {
                gm.exclude_qr = true;
                mergedIntentData.galgotias_metadata.exclude_qr = true;
            }

            const hasWooclap = gm.wooclap_links && gm.wooclap_links.length > 0;
            const hasUploads = Object.keys(assetMap).length > 0;
            const isQRExcluded = gm.exclude_qr || isQRDeniedInPrompt || false;
            const hasWooclapOrExcluded = hasWooclap || hasUploads || isQRExcluded;
            
            console.log('[DEBUG-GALGOTIAS]', {
                course_code: gm.course_code,
                instructor: gm.instructor,
                hasWooclap,
                hasUploads,
                isQRExcluded,
                hasWooclapOrExcluded,
                assetMapKeys: Object.keys(assetMap),
                is_vague_before: mergedIntentData.is_vague
            });
            
            if (gm.course_code && gm.course_code !== "null" && gm.instructor && gm.instructor !== "null" && hasWooclapOrExcluded) {
                if (!mergedIntentData.topic) {
                    mergedIntentData.is_vague = true;
                    mergedIntentData.clarification_prompt = "Thanks! Lastly, what specifically should the presentation be about?";
                } else {
                    mergedIntentData.is_vague = false;
                    mergedIntentData.clarification_prompt = null;
                }
            } else {
                const missing = [];
                if (!gm.course_code || gm.course_code === "null") missing.push("Course Code");
                if (!gm.instructor || gm.instructor === "null") missing.push("Instructor Name");
                if (!hasWooclapOrExcluded) missing.push("Wooclap event code (or simply attach your QR screenshots using the + button)");
                
                if (missing.length > 0) {
                    mergedIntentData.is_vague = true;
                    mergedIntentData.clarification_prompt = `I need a few more details for the Galgotias Lecture. Please provide: ${missing.join(", ")}.`;
                }
            }
        }
        console.log('[NOO] Merged partial_intent from history:', JSON.stringify(mergedIntentData.galgotias_metadata));
        
        if (prev.shared_context && !context) {
            sharedContext.tasks = prev.shared_context.tasks;
            sharedContext.outputs = prev.shared_context.outputs || {};
            sharedContext.originalPrompt = prev.shared_context.originalPrompt; // [FIX] Restore original prompt
            sharedContext.isResumed = true;
            console.log('[NOO] Restored shared_context tasks, outputs, and originalPrompt from partial_intent');
        }
    }
    
    // CEO REQUIREMENT: Handle Informational Intent
    if (mergedIntentData.is_informational && !sharedContext.isResumed && !mergedIntentData.topic && !mergedIntentData.clarification_prompt) {
        const aiService = require('../services/aiService');
        const historyString = Array.isArray(history) 
            ? history.map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text || m.content || ""}`).join("\\n")
            : "";
        const systemPrompt = `You are Nurotra Orchestrator, an advanced AI executive assistant. The user is asking an informational or curious question about your capabilities or workflows. Answer them clearly and concisely, explaining how you perform tasks like communications, generating presentations, or scheduling. Do not ask for details to execute a task, just explain how you work.\\n\\n[CONVERSATION HISTORY]:\\n${historyString}`;
        
        const chatResponse = await aiService.generateWithFallback(
            enrichedPrompt, 
            systemPrompt, 
            [],
            [],
            { forceJson: false }
        );
        if (activeChatId) {
            await orchestratorChatController.saveMessage(activeChatId, null, chatResponse);
        }
        sendUpdate('complete', chatResponse, false, { chatId: activeChatId, isChat: true });
        return;
    }
    
    // CEO REQUIREMENT: Handle Conversational Intent
    if (mergedIntentData.is_conversational && !sharedContext.isResumed && !mergedIntentData.topic && !mergedIntentData.clarification_prompt) {
        const aiService = require('../services/aiService');
        const historyString = Array.isArray(history) 
            ? history.map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text || m.content || ""}`).join("\\n")
            : "";
        const systemPrompt = `You are Nurotra Orchestrator, an advanced AI executive assistant. The user is greeting you or making small talk. Reply politely, naturally, and briefly (1-2 sentences). Maintain a professional but human vibe. Offer your help with their work or tasks if appropriate, but do NOT repetitively use the exact phrase "assist you with a mission today". Keep the conversation fluid and natural.\\n\\n[CONVERSATION HISTORY]:\\n${historyString}`;
        
        const chatResponse = await aiService.generateWithFallback(
            prompt, 
            systemPrompt, 
            [],
            [],
            { forceJson: false }
        );
        if (activeChatId) {
            await orchestratorChatController.saveMessage(activeChatId, null, chatResponse);
        }
        sendUpdate('complete', chatResponse, false, { chatId: activeChatId, isChat: true });
        return;
    }
    
    if (!sharedContext.isResumed) {
        sendUpdate('narrative', 'Mission Control initialized. Establishing secure team link', true);
    }

    // STEP 0: Omnipresent Task Capture (Time Agent)
    // Moved here AFTER Intent Analysis so we can save the mergedIntentData if Time Agent interrupts!
    if (!sharedContext.isResumed && !sharedContext.isAutonomousFailsafe && !sharedContext.isImmediate) {
        const timeAgentService = require('../services/timeAgentService');
        try {
            const timeResponse = await timeAgentService.processUserPrompt(userId, prompt, history);
            if (timeResponse.action === 'demand_deadline' || timeResponse.action === 'demand_topic') {
                sendUpdate('thought', 'Mission requires a temporal anchor. Pausing for user input.', true);
                sendUpdate('chatter', timeResponse.message, false, { agent: 'time_agent', role: 'assistant' });
                if (activeChatId) {
                    const attachedFilenames = uploadedFiles.map(f => f.originalname);
                    mergedIntentData.shared_context = {
                        tasks: sharedContext.tasks || null,
                        outputs: sharedContext.outputs || {},
                        originalPrompt: sharedContext.originalPrompt || prompt, // [FIX] Store original prompt
                        is_paused: true
                    };
                    await orchestratorChatController.saveMessageWithIntent(
                        activeChatId, null,
                        timeResponse.message,
                        mergedIntentData,      // <── Save the intent so follow-ups have context!
                        attachedFilenames
                    );
                }
                sendUpdate('complete', 'Awaiting deadline.', false, { chatId: activeChatId });
                return; // Halt mission execution, wait for user to reply
            } else if (timeResponse.action === 'instant_orientation') {
                sharedContext.timeTask = timeResponse.timeTask;
                sharedContext.timeMessage = timeResponse.message;
            }
        } catch (e) {
            console.error("[NOO] Time Agent interception failed:", e);
        }
    }

    // CEO REQUIREMENT: Handle Confusion/Vagueness - STOP and ask user
    if (mergedIntentData.is_vague && mergedIntentData.clarification_prompt && !sharedContext.isResumed) {
        sendUpdate('thought', 'Mission parameters are underspecified. Pausing for human intelligence sync.', true);
        sendUpdate('narrative', mergedIntentData.clarification_prompt, false);
        // Save the clarifying question WITH the partial_intent so next turn can resume
        if (activeChatId) {
            const attachedFilenames = uploadedFiles.map(f => f.originalname);
            mergedIntentData.shared_context = {
                tasks: sharedContext.tasks,
                outputs: sharedContext.outputs,
                originalPrompt: sharedContext.originalPrompt || prompt // [FIX] Store original prompt
            };
            await orchestratorChatController.saveMessageWithIntent(
                activeChatId, null,
                mergedIntentData.clarification_prompt,
                mergedIntentData,      // <── This is the partial_intent being saved
                attachedFilenames
            );
        }
        // CRITICAL: Send the chatId back so the frontend can attach it to the next turn.
        // Without this, the frontend creates a new chat on every follow-up, losing all memory.
        sendUpdate('complete', 'Awaiting clarification.', false, { chatId: activeChatId });
        // End execution early to wait for user response
        return; 
    }
    
    // [FIX] Phase 1: State Rehydration from MissionExecution instead of volatile sharedContext
    let pendingExecution = null;
    if (activeChatId && !isNewDistinctMission) {
        pendingExecution = await MissionExecution.findOne({
            chatId: activeChatId,
            status: { $in: ['PENDING', 'FAILED', 'PAUSED', 'WAITING_FOR_USER'] }
        });
    }

    if (pendingExecution && pendingExecution.tasks && pendingExecution.tasks.length > 0) {
        console.log(`[NOO] Rehydrating state from MissionExecution ${pendingExecution._id}`);
        sharedContext.tasks = pendingExecution.tasks;
        sharedContext.originalPrompt = pendingExecution.originalPrompt;
        sharedContext.isResumed = true;
        
        // Rehydrate outputs from completed steps
        sharedContext.outputs = {};
        for (const step of pendingExecution.steps) {
            if (step.status === 'COMPLETED' && step.outputResult) {
                sharedContext.outputs[`step_${step.stepIndex}`] = step.outputResult;
            }
        }
    }

    // STEP 2: Task Breakdown (Moved here to use the FULLY MERGED intent, avoiding hallucinated plans on short replies)
    // [FIX] Preserve the full original prompt as missionPrompt so that it survives resumes/clarifications.
    const missionPrompt = sharedContext.originalPrompt || prompt;
    if (!sharedContext.originalPrompt) {
        sharedContext.originalPrompt = prompt;
    }
    let tasks = sharedContext.tasks;
    if (!tasks) {
        // [FIX] Only bypass breakDownTask if the prompt is purely document generation with no search or communication intent.
        const hasSearchKeyword = /\b(search|find online|look up|research|browse|fetch|slack|gmail)\b/i.test(missionPrompt);
        if (['ppt', 'pptx', 'docx', 'word', 'report', 'website', 'excel', 'xlsx'].includes(mergedIntentData.output_format) && !hasCommKeyword && !hasSearchKeyword) {
            // [FIX] When vision-extracted text is available, enrich the task description
            // so the DocsAgent gets the real topic from the image, not a hallucinated one.
            let cleanTopic = mergedIntentData.topic;
            if (!cleanTopic || cleanTopic.length > 80) {
                if (/\b(transaction|transactions|orders?|sales|revenue|quota|deal|deals)\b/i.test(missionPrompt)) {
                    cleanTopic = 'Enterprise Sales Report';
                } else {
                    cleanTopic = missionPrompt.substring(0, 60).replace(/[.:\n].*$/, '').trim() || 'Data Report';
                }
            }
            const enrichedTopic = visionExtractedText 
                ? `${cleanTopic}. USE THE FOLLOWING EXTRACTED IMAGE DATA AS THE PRIMARY SOURCE: ${visionExtractedText.substring(0, 2000)}`
                : cleanTopic;
            tasks = [
                { step: 1, action: "Professional Drafting", description: `Create ${mergedIntentData.output_format.toUpperCase()} on ${enrichedTopic}.`, suggested_agent: "docs_agent", is_delayed: false }
            ];
        } else {
            tasks = await orchestratorService.breakDownTask(missionPrompt, mergedIntentData);
        }
    }
    sendUpdate('mapping', tasks, true); // Show the plan immediately
    
    // Only schedule if we are NOT already being triggered by the worker, NOT explicitly immediate,
    // and NOT a meeting/invite request where the clock time is the meeting start time rather than a delayed trigger.
    const isMeetingStartOnly = /\b(meeting\s+invitation|meeting\s+invite|meeting\s+link|google\s*meet|zoom|calendar\s+invite|schedule\s+a?\s*(call|meeting|meet))\b/i.test(missionPrompt || '')
        && !/\b(in|after)\s+\d+\s*(sec|second|min|minute|hour|hr)s?\b/i.test(missionPrompt || '')
        && (new Set((missionPrompt.match(/\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/gi) || []).map(c => c.toLowerCase().replace(/\s+/g, '')))).size <= 1;

    if (analyzerResult.deadline && analyzerResult.deadline.toLowerCase() !== 'now' && !sharedContext.isResumed && !sharedContext.isAutonomousFailsafe && !sharedContext.isImmediate && !isMeetingStartOnly) {
        const { scheduledAt, deadlineAt, mode, bufferMinutes } = computeSmartExecutionTime(missionPrompt, analyzerResult.deadline);
        console.log(`[NOO] Temporal Intent: mode=${mode}, deadline=${deadlineAt.toLocaleTimeString()}, triggerAt=${scheduledAt.toLocaleTimeString()}, buffer=${bufferMinutes}m`);

        // If the trigger time is more than 10 seconds into the future, park the mission
        if (scheduledAt.getTime() - Date.now() > 10000) {
            const timeAgentService = require('../services/timeAgentService');
            const scheduleResult = await timeAgentService.scheduleMission(user, {
                prompt: missionPrompt, history, context: { ...sharedContext, tasks }, chatId: activeChatId
            }, scheduledAt, `Mission: ${missionPrompt.substring(0, 30)}...`);

            if (!scheduleResult?.success) {
                sendUpdate('error', `Failed to schedule mission: ${scheduleResult?.message || 'Database error'}`, false);
                return;
            }

            // Prevent dual-scheduler split-brain: mark linked TimeTask completed since OrchestraSchedule owns this execution
            if (sharedContext.timeTask?._id) {
                await TimeTask.updateOne(
                    { _id: sharedContext.timeTask._id },
                    {
                        $set: { status: 'completed' },
                        $push: { history: { event: 'completed', note: `Delegated to OrchestraSchedule (${scheduleResult.schedule?._id})` } }
                    }
                ).catch(() => {});
            }
            
            const bufferNote = mode === 'deadline_buffered' && bufferMinutes > 0
                ? ` (Triggering ${bufferMinutes} min early at ${scheduledAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} so it finishes before your ${deadlineAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} deadline.)`
                : '';

            const responses = [
                `Calendar locked in.${bufferNote} I'll track this timeline and execute right on schedule.`,
                `The Nurotra Space Calendar is synced.${bufferNote} I will monitor the clock and execute automatically.`
            ];
            const finalMsg = responses[Math.floor(Math.random() * responses.length)];
            
            // 1. Emit the Nurotra Space Calendar visual snapshot
            sendUpdate('calendar_snapshot', 'Calendar Updated', false, { scheduledAt: scheduledAt.toISOString(), deadlineAt: deadlineAt.toISOString() });

            // 2. Send chat confirmation
            sendUpdate('chatter', finalMsg, false, { agent: 'time_agent', role: 'assistant' });
            
            if (activeChatId) {
                await orchestratorChatController.saveMessage(activeChatId, null, finalMsg, "calendar_snapshot", {
                    taskId: scheduleResult.schedule ? scheduleResult.schedule._id : null,
                    scheduledAt: scheduledAt.toISOString(),
                    taskTitle: missionPrompt.substring(0, 30) + "..."
                });
            }
            
            return; // Terminate current execution; the worker will wake it up
        }
    }

    // --- LEASE CLAIM & INITIALIZATION ---
    let activeExecution = null;
    let attemptId = sharedContext.resumedExecutionAttemptId;

    if (!attemptId) {
        activeExecution = await executionStateService.claimExecution(activeChatId, userId, missionPrompt, tasks);
        if (!activeExecution) {
            sendUpdate('error', 'Execution is already running or claimed by another worker.', true);
            return;
        }
        attemptId = activeExecution.attemptId;
    } else {
        activeExecution = await MissionExecution.findOne({ chatId: activeChatId, attemptId });
    }

    const executionId = activeExecution._id;
    const missionStartTime = Date.now();

    // ── ADAPTIVE LEARNING ENGINE: SENSOR & CONTEXT INJECTION (Sprint 1) ──
    const workflowSignature = workflowSignatureService.classify(missionPrompt, mergedIntentData);
    const signatureProfession = workflowSignatureService.getProfessionForSignature(workflowSignature);

    // Inject learned preferences into sharedContext so worker agents can consume them
    try {
        if (userId) {
            const memory = await NuroMemory.findOne({ userId }).lean();
            if (memory) {
                if (memory.outputPreferences) {
                    sharedContext.userPreferences = {
                        format: memory.outputPreferences.preferredDocFormat || 'DOCX',
                        tone: memory.outputPreferences.communicationTone || 'executive_concise',
                        formatting: memory.outputPreferences.formatting || { bulletLevelDepth: 2, includeExecutiveSummary: true },
                        hitlSequence: memory.outputBehavior?.preferredHITLSequence || 'approve_then_send',
                        deniedActions: (memory.deniedActions || []).map(d => d.action)
                    };
                }
                if (memory.workflowAffinities && memory.workflowAffinities.length > 0) {
                    const currentAffinity = memory.workflowAffinities.find(w => w.signature === workflowSignature);
                    if (currentAffinity) {
                        sharedContext.workflowContext = {
                            runCount: currentAffinity.runCount,
                            preferredOutputFormat: currentAffinity.preferredOutputFormat,
                            avgSatisfaction: currentAffinity.avgSatisfactionScore
                        };
                    }
                }
            }
        }
    } catch (memInjectErr) {
        console.warn('[AdaptiveLearning] Context injection non-fatal warning:', memInjectErr.message);
    }

    // Start heartbeat interval (10s)
    const heartbeatInterval = setInterval(async () => {
        try {
            const success = await executionStateService.sendHeartbeat(executionId, attemptId);
            if (!success) {
                console.error(`[LEASING] Heartbeat failed. Lease lost for execution ${executionId}`);
                clearInterval(heartbeatInterval);
            }
        } catch (err) {
            console.error(`[LEASING] Heartbeat error:`, err);
        }
    }, 10000);

    // --- SEQUENTIAL EXECUTION LOOP ---
    let deliverables = [];
    let executionFailed = false;
    let finalStatus = 'COMPLETED';
    let failureSummary = null;

    try {
        for (const task of tasks) {
            if (isCancelled && isCancelled()) {
                console.log(`[NOO] Client aborted/disconnected. Cancelling execution ${executionId} before step ${task.step}.`);
                executionFailed = true;
                finalStatus = 'CANCELLED';
                failureSummary = 'Client disconnected or request was aborted.';
                break;
            }

            const agent = task.suggested_agent;
            const agentLabel = agent.replace('_', ' ').toUpperCase();
            
            // Check if step completed in execution history
            const existingStep = activeExecution.steps.find(s => s.stepIndex === task.step);
            if (existingStep && existingStep.status === 'COMPLETED') {
                console.log(`[NOO] Skipping already completed task: step_${task.step} (${agentLabel})`);
                // Ensure output is in sharedContext for downstream steps
                sharedContext.outputs[`step_${task.step}`] = existingStep.outputResult;
                continue;
            }

            let stepSuccess = false;
            let retryCount = 0;
            const maxRetries = 3;
            let lastError = null;

            while (retryCount < maxRetries && !stepSuccess) {
                if (isCancelled && isCancelled()) {
                    console.log(`[NOO] Client aborted/disconnected during retry. Cancelling execution ${executionId}.`);
                    executionFailed = true;
                    finalStatus = 'CANCELLED';
                    failureSummary = 'Client disconnected or request was aborted.';
                    break;
                }

                sendUpdate('narrative', `Orchestrating ${agentLabel} for "${task.action}"${retryCount > 0 ? ` (Retry ${retryCount}/${maxRetries})` : ''}`, false);

                // Update step status to RUNNING in DB
                await executionStateService.updateStepState(executionId, attemptId, {
                    stepIndex: task.step,
                    agent,
                    action: task.action,
                    status: 'RUNNING'
                });

                let result = null;
                try {
                    const timeoutPromise = new Promise((_, reject) => 
                        setTimeout(() => reject(new Error('Agent execution timed out after 600s')), 600000)
                    );
                    
                    let executionPromise = Promise.resolve();
                    const stepIdempotencyKey = `${executionId}:${task.step}`;
                    if (agent === 'docs_agent') {
                        let currentDoc = null;
                        const isEditRequest = /\b(edit|update|modify|change|revise|rewrite)\b/i.test(missionPrompt) || /\b(edit|update|modify|change|revise|rewrite)\b/i.test(task.action);
                        
                        if (isEditRequest) {
                            const resourceEngineService = require('../services/resourceEngineService');
                            const Document = require('../models/Document');
                            const groundedResources = await resourceEngineService.autoGround(userId, missionPrompt);
                            const fileResource = groundedResources.find(res => res.type === 'file' && res.refId);
                            
                            if (fileResource) {
                                currentDoc = await Document.findById(fileResource.refId);
                                if (currentDoc) {
                                    sendUpdate('narrative', `Resolved document for editing: ${currentDoc.name}`, false);
                                }
                            }
                        }

                        executionPromise = docsAgentService.executeTask(missionPrompt, {
                            ...task,
                            context: sharedContext,
                            files: uploadedFiles,
                            assetMap,
                            intentData: mergedIntentData,
                            idempotencyKey: stepIdempotencyKey,
                            currentDoc
                        }, user, (log) => {
                            sendUpdate('execution', log, false);
                        }).then(res => {
                            if (res && res.document) {
                                deliverables.push({ id: res.document._id, name: res.document.name, type: res.type || 'Document' });
                            }
                            return res;
                        });
                    } 
                    else if (agent === 'action_agent') {
                        sharedContext.originalPrompt = sharedContext.originalPrompt || missionPrompt || prompt;
                        sharedContext.topic = sharedContext.topic || mergedIntentData?.topic;
                        executionPromise = actionExecutionService.executeStep({ ...task, idempotencyKey: stepIdempotencyKey }, sharedContext);
                    }
                    else if (agent === 'communication_agent') {
                        const enrichedCommPrompt = await buildCommPrompt(missionPrompt, sharedContext, userId);
                        const contextObjects = { outputs: sharedContext.outputs, userPreferences: sharedContext.userPreferences };
                        executionPromise = communicationService.processMessage(userId, enrichedCommPrompt, history, contextObjects).then(res => {
                            if (!res?.needs_clarification && !res?.is_vague) {
                                const commAction = res?.action || {};
                                const isDraft = res?.intent === 'draft_message' || !!commAction?.draft;
                                const status = isDraft ? 'drafted' : (commAction?.success ? 'sent' : 'failed');
                                sendUpdate('comm_result', res?.message || 'Outreach complete.', false, {
                                    agent, 
                                    platform: commAction?.results?.[0]?.platform || 'email',
                                    status,
                                    intent: res?.intent,
                                    message: res?.message,
                                    draft: commAction?.draft || res?.message,
                                    recipients: commAction?.recipients || [],
                                    isDraft
                                });
                            }
                            return res;
                        });
                    }

                    result = await Promise.race([executionPromise, timeoutPromise]);
                    
                    if (result?.needs_clarification || result?.is_vague) {
                        const clarifyMsg = result.message || result.clarification_prompt || "I need more details to proceed with this specific task.";
                        sendUpdate('thought', `${agentLabel} requires additional input. Pausing mission.`, true);
                        sendUpdate('narrative', clarifyMsg, false);
                        
                        // Mark step as WAITING_FOR_USER
                        await executionStateService.updateStepState(executionId, attemptId, {
                            stepIndex: task.step,
                            agent,
                            action: task.action,
                            status: 'WAITING_FOR_USER',
                            outputResult: result
                        });

                        await executionStateService.concludeExecution(executionId, attemptId, 'WAITING_FOR_USER');
                        clearInterval(heartbeatInterval);

                        if (activeChatId) {
                            mergedIntentData.shared_context = {
                                tasks: sharedContext.tasks || null,
                                outputs: sharedContext.outputs || {},
                                originalPrompt: sharedContext.originalPrompt || prompt,
                                is_paused: true
                            };
                            await orchestratorChatController.saveMessageWithIntent(
                                activeChatId, null,
                                clarifyMsg,
                                mergedIntentData,
                                uploadedFiles.map(f => f.originalname)
                            );
                        } else {
                            await orchestratorChatController.saveMessage(activeChatId, null, clarifyMsg);
                        }
                        
                        return; // Stop execution
                    }

                    // Upstream Data-Gate: If a mandatory external data fetch returned empty/failed, halt downstream generation to prevent hallucination
                    if (agent === 'action_agent' && result?.success === false && result?.metadata?.emptyResult) {
                        const emptyMsg = result.message || 'External data source returned no records.';
                        sendUpdate('narrative', `⚠️ ${emptyMsg} Halting downstream report generation to prevent fabricated metrics.`, false);
                        sharedContext.outputs[`step_${task.step}`] = result;
                        await executionStateService.updateStepState(executionId, attemptId, {
                            stepIndex: task.step,
                            agent,
                            action: task.action,
                            status: 'FAILED',
                            error: emptyMsg,
                            outputResult: result
                        });
                        executionFailed = true;
                        finalStatus = 'FAILED';
                        failureSummary = emptyMsg;
                        stepSuccess = true;
                        break;
                    }

                    // Success!
                    stepSuccess = true;
                    sharedContext.outputs[`step_${task.step}`] = {
                        ...result,
                        draftText: result?.action?.draft || (result?.intent === 'draft_message' ? result?.message : undefined),
                        isDraft: result?.intent === 'draft_message' || !!result?.action?.draft
                    };
                    sendUpdate('subtask_complete', `✓ Step ${task.step} (${agentLabel}) completed`, false);

                    // Update checkpoint in DB
                    await executionStateService.updateStepState(executionId, attemptId, {
                        stepIndex: task.step,
                        agent,
                        action: task.action,
                        status: 'COMPLETED',
                        outputResult: result,
                        idempotencyKey: `${executionId}:${task.step}`
                    });

                } catch (err) {
                    console.error(`[NOO] Agent ${agent} failed (attempt ${retryCount + 1}):`, err);
                    lastError = err;
                    const failureCategory = failureClassifier.classifyError(err, agent, task.action);

                    if (failureCategory === 'TRANSIENT' || failureCategory === 'RATE_LIMIT') {
                        retryCount++;
                        if (retryCount < maxRetries) {
                            const delay = retryCount * 2000;
                            sendUpdate('narrative', `Transient error: ${err.message}. Retrying in ${delay / 1000}s...`, false);
                            await new Promise(r => setTimeout(r, delay));
                        } else {
                            // Max retries exceeded
                            await executionStateService.updateStepState(executionId, attemptId, {
                                stepIndex: task.step,
                                agent,
                                action: task.action,
                                status: 'FAILED',
                                failureCategory,
                                error: err.message
                            });
                            throw err;
                        }
                    } else if (failureCategory === 'AMBIGUOUS') {
                        const recovery = failureClassifier.getRecoveryMetadata(agent, task.action);
                        await executionStateService.updateStepState(executionId, attemptId, {
                            stepIndex: task.step,
                            agent,
                            action: task.action,
                            status: 'WAITING_FOR_USER',
                            failureCategory,
                            error: err.message,
                            recovery
                        });
                        
                        finalStatus = 'WAITING_FOR_USER';
                        failureSummary = `Ambiguous action failure: ${err.message}`;
                        executionFailed = true;
                        break;
                    } else {
                        // Permanent or Auth
                        await executionStateService.updateStepState(executionId, attemptId, {
                            stepIndex: task.step,
                            agent,
                            action: task.action,
                            status: 'FAILED',
                            failureCategory,
                            error: err.message
                        });
                        throw err;
                    }
                }
            }

            if (executionFailed) {
                break;
            }
        }
    } catch (err) {
        executionFailed = true;
        finalStatus = 'FAILED';
        failureSummary = err.message;
    }

    clearInterval(heartbeatInterval);

    if (executionFailed) {
        await executionStateService.concludeExecution(executionId, attemptId, finalStatus, failureSummary);

        // ── ADAPTIVE LEARNING: Log Failure Telemetry (Non-blocking) ──
        try {
            if (userId) {
                await WorkflowExecution.create({
                    userId,
                    missionExecutionId: executionId,
                    chatId: activeChatId,
                    workflowSignature,
                    profession: signatureProfession,
                    rawPrompt: missionPrompt,
                    detectedIntents: [mergedIntentData?.intent || 'general_task'],
                    toolsInvoked: tasks.map(t => t.suggested_agent),
                    executionTimeMs: Date.now() - missionStartTime,
                    outcome: 'rejected',
                    frictionPoints: [{
                        issueType: 'runtime_error',
                        userFollowUpPrompt: failureSummary || 'Execution failed',
                        detectedAt: new Date()
                    }],
                    errorDetails: {
                        errorCode: finalStatus,
                        message: failureSummary
                    }
                });
            }
        } catch (telemFailErr) {
            console.warn('[AdaptiveLearning] Failed to log failure telemetry:', telemFailErr.message);
        }

        if (!isCancelled || !isCancelled()) {
            sendUpdate('error', `Mission aborted: ${failureSummary}`, true);
        }
        return;
    }

    // Success conclusion
    await executionStateService.concludeExecution(executionId, attemptId, 'COMPLETED');

    if (sharedContext.timeTask?._id) {
        await TimeTask.updateOne(
            { _id: sharedContext.timeTask._id },
            { $set: { status: 'completed' } }
        ).catch(() => {});
    }

    let finalSummary = "Mission accomplished. All specialized tasks were completed successfully.";
    try {
        finalSummary = await orchestratorService.synthesizeFinalResult(missionPrompt, sharedContext.outputs);
    } catch (synthErr) {
        console.error("[Orchestrator] Final summary synthesis failed:", synthErr.message);
    }

    // ── ADAPTIVE LEARNING: Record Success Telemetry & Feed Closed Loop ──
    try {
        if (userId) {
            let primaryArtifactType = 'NONE';
            if (deliverables && deliverables.length > 0) {
                const firstType = String(deliverables[0].type || '').toUpperCase();
                if (['DOCX', 'PPTX', 'XLSX', 'EMAIL', 'TEXT', 'WEBSITE'].includes(firstType)) {
                    primaryArtifactType = firstType;
                } else if (firstType.includes('PPT') || firstType.includes('PRESENTATION')) {
                    primaryArtifactType = 'PPTX';
                } else if (firstType.includes('DOC') || firstType.includes('WORD')) {
                    primaryArtifactType = 'DOCX';
                } else if (firstType.includes('SHEET') || firstType.includes('EXCEL')) {
                    primaryArtifactType = 'XLSX';
                } else {
                    primaryArtifactType = 'DOCX';
                }
            }

            const workflowExec = await WorkflowExecution.create({
                userId,
                missionExecutionId: executionId,
                chatId: activeChatId,
                workflowSignature,
                profession: signatureProfession,
                rawPrompt: missionPrompt,
                detectedIntents: [mergedIntentData?.intent || 'general_task'],
                toolsInvoked: tasks.map(t => t.suggested_agent),
                artifactType: primaryArtifactType,
                executionTimeMs: Date.now() - missionStartTime,
                outcome: 'accepted' // Default state; updated if downloaded/shared or re-prompted within 120s
            });

            // Asynchronously update affinity and cadence patterns in NuroMemory (Non-blocking)
            setImmediate(async () => {
                try {
                    const preferenceEngine = require('../services/preferenceEngine');
                    await preferenceEngine.updatePreferences(userId, workflowExec);
                } catch (prefErr) {
                    console.warn('[AdaptiveLearning] Background preference update failed:', prefErr.message);
                }
            });
        }
    } catch (telemErr) {
        console.warn('[AdaptiveLearning] Telemetry recording failed (non-critical):', telemErr.message);
    }

    if (userId && finalSummary) {
        try {
            await orchestratorChatController.saveMessage(activeChatId, null, finalSummary);
            await orchestratorChatController.clearPartialIntent(activeChatId);
        } catch (saveErr) {
            console.error("[Orchestrator] Save final message failed:", saveErr.message);
        }
    }

    try {
        await emitEndSessionDebrief(userId, sendUpdate);
    } catch (debriefErr) {
        console.error("[Orchestrator] Debrief failed:", debriefErr.message);
    }

    // Clean deliverables to ensure lightweight, valid JSON
    const cleanDeliverables = (deliverables || []).map(d => ({
        id: String(d.id || d._id || ''),
        name: d.name || 'Generated Deliverable',
        type: d.type || 'Document'
    }));

    // ── ADAPTIVE LEARNING: Generate Next-Best-Action (NBA) Recommendations (Phase 5) ──
    let recommendedNextActions = [];
    try {
        const nbaService = require('../services/nbaService');
        const primaryDeliverable = cleanDeliverables[0] || null;
        const nbaContext = {
            deliverable: primaryDeliverable,
            topic: mergedIntentData?.topic || (primaryDeliverable?.name ? primaryDeliverable.name.replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ') : null),
            docType: mergedIntentData?.output_format || (primaryDeliverable?.type ? primaryDeliverable.type.toLowerCase() : 'docx'),
            summary: finalSummary,
            missionPrompt: missionPrompt,
            hasDraft: Object.values(sharedContext.outputs || {}).some(o => o?.isDraft)
        };
        recommendedNextActions = await nbaService.generateNBA(userId, workflowSignature, nbaContext);
    } catch (nbaErr) {
        console.warn('[AdaptiveLearning] NBA generation error (non-fatal):', nbaErr.message);
    }

    // Ensure any open execution card in the UI is finalized
    sendUpdate('execution', 'Orchestration:Completed', false, { complete: true, step: 1 });

    sendUpdate('complete', finalSummary, true, { 
        chatId: activeChatId,
        deliverables: cleanDeliverables,
        workflowSignature,
        nextBestActions: recommendedNextActions
    });
};

// Wrap runMission with an outer error boundary so unexpected errors
// (e.g. in setup code before the execution loop) cannot leave the
// execution permanently RUNNING.
const _rawRunMission = runMission;
const runMissionSafe = async (args) => {
    let _executionId = null;
    let _attemptId = null;
    try {
        await _rawRunMission(args);
    } catch (outerErr) {
        console.error('[NOO] Uncaught outer runMission error:', outerErr.message);
        // Attempt safe failure marking — only if this worker still owns the execution
        if (_executionId && _attemptId) {
            try {
                // concludeExecution will no-op if another worker owns it (status check inside)
                await executionStateService.concludeExecution(_executionId, _attemptId, 'FAILED', outerErr.message);
            } catch (e) {
                console.error('[NOO] Could not safely conclude execution after outer error:', e.message);
            }
        }
        // Forward error to SSE stream if possible
        try { args.sendUpdate('error', `Unexpected mission error: ${outerErr.message}`, true); } catch (_) {}
    }
};

module.exports = { executeTask, runMission: runMissionSafe };
