const orchestratorService = require('../services/orchestratorService');
const learningService = require('../services/learningService');
const docsAgentService = require('../services/docsAgentService');
const communicationService = require('../services/communicationService');
const actionExecutionService = require('../services/actionExecutionService');
const timeAgentController = require('./timeAgentController');
const orchestratorChatController = require('./orchestratorChatController');
const intentAnalyzer = require('../services/agents/intentAnalyzer');
const { getTemporalContext, parseRelativeTime } = require('../utils/timeHelper');

/**
 * GLOBAL IN-MEMORY ASSET STORE FOR MULTI-TURN SESSIONS
 * Persists file Buffers across clarification turns for a specific chat.
 */
const globalSessionAssets = {};

/**
 * CORE EXECUTION ENGINE: NUROTRA ORCHESTRATION ORCHESTRA (NOO)
 * Orchestrates multi-agent sequential execution with shared state.
 */

// Keywords that signal the user wants the output communicated/sent
const COMM_TRIGGER_KEYWORDS = [
    'send', 'email', 'notify', 'share', 'dispatch', 'forward',
    'deliver', 'whatsapp', 'message', 'tell', 'inform', 'ping'
];

/**
 * Detect whether the user's prompt implies a "send/notify" action.
 */
const hasCommIntent = (prompt) => {
    const lower = prompt.toLowerCase();
    return COMM_TRIGGER_KEYWORDS.some(kw => lower.includes(kw));
};

/**
 * Build a context-enriched prompt for the Communication Agent.
 * Injects the document ID and name from shared context so dispatch_output
 * can resolve the deliverable without searching chat history.
 */
const buildCommPrompt = (originalPrompt, sharedContext) => {
    const outputs = sharedContext.outputs || {};
    
    // Find the most recent document produced by the docs/action agent
    let docContext = '';
    for (const [stepKey, stepResult] of Object.entries(outputs)) {
        if (stepResult?.document?._id) {
            const docId = stepResult.document._id;
            const docName = stepResult.document.name || 'Generated Document';
            const baseUrl = process.env.VITE_API_URL || 'http://localhost:5000';
            docContext = `\n\n[DELIVERABLE CONTEXT]\nDocument ID: ${docId}\nDocument Name: ${docName}\nDownload Link: ${baseUrl}/api/workspace/download/${docId}`;
            break;
        }
    }
    
    return originalPrompt + docContext;
};

const executeTask = async (req, res) => {
    let { prompt, guardDecision, history = [], chatId = null } = req.body;
    const userId = req.user?._id;
    const uploadedFiles = req.files || []; // Files from multer

    // STEP 0: Guard Layer Validation
    if (guardDecision && guardDecision.response_strategy === 'ROUTE_TO_SYSTEM') {
        // Continue to NOO
    } else if (guardDecision) {
        return res.status(200).json({ success: true, bypassed: true, message: "Handled by Guard Layer." });
    }

    if (!prompt) return res.status(400).json({ error: "Prompt required." });

    // Initialize SSE Stream
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const sendUpdate = (phase, content, isThought = false, extra = {}) => {
        res.write(`data: ${JSON.stringify({ phase, content, isThought, data: extra })}\n\n`);
    };

    try {
        await runMission({
            prompt,
            history,
            chatId,
            userId,
            uploadedFiles,
            sendUpdate,
            user: req.user
        });
        res.end();
    } catch (error) {
        console.error('[Orchestrator] NOO Pipeline Crash:', error);
        sendUpdate('error', 'Critical mission failure. Emergency shutdown initiated.', true, { error: error.message });
        res.end();
    }
};

/**
 * STANDALONE MISSION RUNNER
 * Can be called by the HTTP controller OR the Temporal Worker.
 */
const runMission = async ({ prompt, history = [], chatId = null, userId, sendUpdate, user, context = null, uploadedFiles = [] }) => {
    let activeChatId = chatId;
    let sharedContext = context || {
        outputs: {},
        userId,
        workflowId: null,
        socket: null, 
        workflowTitle: prompt.substring(0, 50) + "..."
    };

    // CEO SAFETY: Ensure outputs and tasks exist for resumed missions
    if (!sharedContext.outputs) sharedContext.outputs = {};
    if (context && context.tasks && !sharedContext.tasks) {
        sharedContext.tasks = context.tasks;
    }

    // STEP -1: Session Initialization
    if (userId) {
        const chat = await orchestratorChatController.getOrCreateChat(userId, activeChatId, prompt);
        activeChatId = chat._id;
        sharedContext.workflowId = activeChatId;
        const attachedFilenames = uploadedFiles.map(f => f.originalname);
        await orchestratorChatController.saveMessage(activeChatId, userId, prompt, "text");
        
        // Announce uploaded files in the stream so the UI can display them
        if (attachedFilenames.length > 0) {
            sendUpdate('narrative', `📎 Received ${attachedFilenames.length} file(s): ${attachedFilenames.join(', ')}`, false);
        }
    }

    // Initialize Global Asset Store for this Chat
    if (activeChatId && !globalSessionAssets[activeChatId]) {
        globalSessionAssets[activeChatId] = {};
    }

    // In-memory asset store for this mission: filename -> Buffer
    // Includes files from current turn AND any referenced from a previous partial_intent turn
    const assetMap = activeChatId ? globalSessionAssets[activeChatId] : {};
    for (const f of uploadedFiles) {
        assetMap[f.originalname] = f.buffer;
    }

    // STEP 1: Intent Analysis
    const [intentResult, docTypeResult, riskResult] = await Promise.all([
        orchestratorService.engine.classifyIntent(prompt),
        orchestratorService.engine.detectDocType(prompt),
        orchestratorService.engine.detectRisk(prompt)
    ]);
    
    const consolidatedIntent = {
        ...intentResult,
        docType: docTypeResult.type,
        isHighRisk: riskResult.isHighRisk
    };

    sendUpdate('intent', 'Intent fully mapped.', true, consolidatedIntent);

    // STEP 2: Task Breakdown was moved below to use fully merged intent

    const temporalContext = getTemporalContext();
    const analyzerResult = await intentAnalyzer.analyzeIntent(prompt, history, [], temporalContext);
    
    // ── PARTIAL INTENT MERGE: Check if we have a previous clarification state in history ──
    let mergedIntentData = analyzerResult;
    const previousPartial = activeChatId ? await orchestratorChatController.getLastPartialIntent(activeChatId) : null;
    if (previousPartial?.partial_intent) {
        const prev = previousPartial.partial_intent;
        // Deep merge: new data overrides old, but old fields are preserved if new is falsy
        mergedIntentData = {
            ...prev,
            ...analyzerResult,
            topic: prev.topic || analyzerResult.topic,
            output_format: prev.output_format || analyzerResult.output_format,
            audience: prev.audience || analyzerResult.audience,
            purpose: prev.purpose || analyzerResult.purpose,
            // Merge galgotias_metadata specifically, preventing nulls from overriding existing values
            galgotias_metadata: {
                course_code: analyzerResult.galgotias_metadata?.course_code || prev.galgotias_metadata?.course_code,
                instructor: analyzerResult.galgotias_metadata?.instructor || prev.galgotias_metadata?.instructor,
                date: analyzerResult.galgotias_metadata?.date || prev.galgotias_metadata?.date,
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
            const gm = mergedIntentData.galgotias_metadata || {};
            const hasWooclap = gm.wooclap_links && gm.wooclap_links.length > 0;
            const hasUploads = Object.keys(assetMap).length > 0;
            
            console.log('[DEBUG-GALGOTIAS]', {
                course_code: gm.course_code,
                instructor: gm.instructor,
                hasWooclap,
                hasUploads,
                assetMapKeys: Object.keys(assetMap),
                is_vague_before: mergedIntentData.is_vague
            });
            
            if (gm.course_code && gm.instructor && (hasWooclap || hasUploads)) {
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
                if (!hasWooclap && !hasUploads) missing.push("Wooclap event code (or simply attach your QR screenshots using the + button)");
                
                if (missing.length > 0) {
                    mergedIntentData.is_vague = true;
                    mergedIntentData.clarification_prompt = `I need a few more details for the Galgotias Lecture. Please provide: ${missing.join(", ")}.`;
                }
            }
        }
        console.log('[NOO] Merged partial_intent from history:', JSON.stringify(mergedIntentData.galgotias_metadata));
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

    // CEO REQUIREMENT: Handle Confusion/Vagueness - STOP and ask user
    if (mergedIntentData.is_vague && mergedIntentData.clarification_prompt && !sharedContext.isResumed) {
        sendUpdate('thought', 'Mission parameters are underspecified. Pausing for human intelligence sync.', true);
        sendUpdate('narrative', mergedIntentData.clarification_prompt, false);
        // Save the clarifying question WITH the partial_intent so next turn can resume
        if (activeChatId) {
            const attachedFilenames = uploadedFiles.map(f => f.originalname);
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
    
    // STEP 2: Task Breakdown (Moved here to use the FULLY MERGED intent, avoiding hallucinated plans on short replies)
    let tasks = sharedContext.tasks;
    if (!tasks) {
        // If it's explicitly a document generation, force deterministic routing to prevent LLM hallucinations
        if (['ppt', 'pptx', 'docx', 'word', 'report', 'website', 'excel', 'xlsx'].includes(mergedIntentData.output_format)) {
            tasks = [
                { step: 1, action: "Professional Drafting", description: `Create ${mergedIntentData.output_format.toUpperCase()} on ${mergedIntentData.topic || prompt}.`, suggested_agent: "docs_agent", is_delayed: false }
            ];
        } else {
            const missionPrompt = mergedIntentData.topic || prompt;
            tasks = await orchestratorService.breakDownTask(missionPrompt, mergedIntentData);
        }
    }
    sendUpdate('mapping', tasks, true); // Show the plan immediately
    
    // Only schedule if we are NOT already being triggered by the worker
    if (analyzerResult.deadline && analyzerResult.deadline.toLowerCase() !== 'now' && !sharedContext.isResumed) {
        let scheduledAt = parseRelativeTime(analyzerResult.deadline);
        
        // CEO REQUIREMENT: "Done by 2pm" not "Start at 2pm"
        // If the user uses "by", we apply a safety buffer (e.g., 10 minutes for execution)
        const isByDeadline = prompt.toLowerCase().includes('by');
        if (isByDeadline) {
            const bufferedTime = scheduledAt.getTime() - (10 * 60 * 1000); // 10 min buffer
            // Only apply buffer if it doesn't push the start time into the past
            if (bufferedTime > Date.now()) {
                scheduledAt = new Date(bufferedTime);
                console.log(`[NOO] Applying safety buffer for 'BY' deadline. New start time: ${scheduledAt.toLocaleTimeString()}`);
            } else {
                console.log(`[NOO] Safety buffer for 'BY' deadline ignored because it would push start time to the past.`);
            }
        }

        // If the deadline is more than 10 seconds into the future, park the mission
        if (scheduledAt.getTime() - Date.now() > 10000) {
            const timeAgentService = require('../services/timeAgentService');
            const scheduleResult = await timeAgentService.scheduleMission(user, {
                prompt, history, context: { ...sharedContext, tasks }, chatId: activeChatId
            }, scheduledAt, `Mission: ${prompt.substring(0, 30)}...`);

            sendUpdate('time_scheduled', `Sure, let me just mark that in our Nurotra's Calendar...`, false, {
                scheduledAt: scheduledAt.toISOString(),
                title: prompt.substring(0, 50),
                countdown: true,
                tasks: tasks // Send tasks for the calendar projection
            });
            
            const finalMsg = `Marked and here is the live Scan. I will execute your mission at ${scheduledAt.toLocaleTimeString()} to ensure delivery by ${new Date(scheduledAt.getTime() + (10 * 60 * 1000)).toLocaleTimeString()}.`;
            await orchestratorChatController.saveMessage(activeChatId, null, finalMsg);
            sendUpdate('complete', finalMsg, true, { 
                isScheduled: true, 
                scheduledAt: scheduledAt.toISOString(),
                chatId: activeChatId 
            });
            return; // Terminate current execution; the worker will wake it up
        }
    }

    // --- SEQUENTIAL EXECUTION LOOP ---
    let deliverables = [];
    for (const task of tasks) {
        const agent = task.suggested_agent;
        const agentLabel = agent.replace('_', ' ').toUpperCase();
        sendUpdate('narrative', `Orchestrating ${agentLabel} for "${task.action}"`, false);

        let result = null;
        try {
            if (agent === 'docs_agent') {
                result = await docsAgentService.executeTask(prompt, {
                    ...task,
                    context: sharedContext,
                    uploadedFiles,          // Pass Multer file buffers
                    assetMap,               // Pass the named asset map for image binding
                    intentData: mergedIntentData  // Pass merged intent with Galgotias metadata
                }, user, (log) => {
                    sendUpdate('execution', log, false);
                });
                if (result && result.document) {
                    deliverables.push({ id: result.document._id, name: result.document.name, type: result.type || 'Document' });
                }
            } 
            else if (agent === 'action_agent') {
                result = await actionExecutionService.executeStep(task, sharedContext);
            }
            else if (agent === 'communication_agent') {
                const enrichedPrompt = buildCommPrompt(prompt, sharedContext);
                const contextObjects = { outputs: sharedContext.outputs };
                result = await communicationService.processMessage(userId, enrichedPrompt, history, contextObjects);
                
                if (!result?.needs_clarification && !result?.is_vague) {
                    const commAction = result?.action || {};
                    sendUpdate('comm_result', result?.message || 'Outreach complete.', false, {
                        agent, platform: commAction?.results?.[0]?.platform || 'email',
                        status: commAction?.success ? 'sent' : 'failed',
                        message: result?.message
                    });
                }
            }
            if (result?.needs_clarification || result?.is_vague) {
                const clarifyMsg = result.message || result.clarification_prompt || "I need more details to proceed with this specific task.";
                sendUpdate('thought', `${agentLabel} requires additional input. Pausing mission.`, true);
                sendUpdate('narrative', clarifyMsg, false);
                await orchestratorChatController.saveMessage(activeChatId, null, clarifyMsg);
                return; // Stop the sequence
            }

            sharedContext.outputs[`step_${task.step}`] = result;
        } catch (err) {
            console.error(`[NOO] Agent ${agent} failed:`, err);
            sharedContext.outputs[`step_${task.step}`] = { success: false, error: err.message };
        }
    }

    const finalSummary = await orchestratorService.synthesizeFinalResult(prompt, sharedContext.outputs);
    if (userId && finalSummary) {
        await orchestratorChatController.saveMessage(activeChatId, null, finalSummary);
        // Clear any partial_intent — mission is resolved
        await orchestratorChatController.clearPartialIntent(activeChatId);
    }

    sendUpdate('complete', finalSummary, true, { 
        outputs: sharedContext.outputs,
        chatId: activeChatId,
        deliverables: deliverables
    });
};

module.exports = { executeTask, runMission };
