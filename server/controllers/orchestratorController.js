const orchestratorService = require('../services/orchestratorService');
const learningService = require('../services/learningService');
const docsAgentService = require('../services/docsAgentService');
const communicationService = require('../services/communicationService');
const actionExecutionService = require('../services/actionExecutionService');
const timeAgentController = require('./timeAgentController');
const orchestratorChatController = require('./orchestratorChatController');
const intentAnalyzer = require('../services/agents/intentAnalyzer');
const { getTemporalContext, parseRelativeTime } = require('../utils/timeHelper');
const TimeTask = require('../models/TimeTask');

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
 * CORE EXECUTION ENGINE: NUROTRA ORCHESTRATION ORCHESTRA (NOO)
 * Orchestrates multi-agent sequential execution with shared state.
 */

// Keywords that signal the user wants the output communicated/sent or wants to read inbox
const COMM_TRIGGER_KEYWORDS = [
    'send', 'email', 'notify', 'share', 'dispatch', 'forward',
    'deliver', 'whatsapp', 'message', 'tell', 'inform', 'ping',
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
            sendUpdate,
            user: req.user,
            // Skip saving user message if the Guard Layer (/intent) already saved it
            skipSaveUserMessage: guardAlreadySaved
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
const runMission = async ({ prompt, history = [], chatId = null, userId, sendUpdate, user, context = null, skipSaveUserMessage = false }) => {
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
    sendUpdate('narrative', 'Mission Control initialized. Establishing secure team link', true);
    if (userId) {
        const chat = await orchestratorChatController.getOrCreateChat(userId, activeChatId, prompt);
        activeChatId = chat._id;
        sharedContext.workflowId = activeChatId;
        // Only save the user message if the Guard Layer hasn't already done so.
        // This prevents duplicate messages when /intent is called before /execute.
        if (!skipSaveUserMessage) {
            await orchestratorChatController.saveMessage(activeChatId, userId, prompt, "text");
        }
    }

    // STEP 0: Omnipresent Task Capture (Time Agent)
    // We MUST skip this if the worker is resuming a mission or triggering a failsafe,
    // otherwise the Time Agent will endlessly re-capture its own automated prompts!
    if (!sharedContext.isResumed && !sharedContext.isAutonomousFailsafe) {
        const timeAgentService = require('../services/timeAgentService');
        try {
            const timeResponse = await timeAgentService.processUserPrompt(userId, prompt);
            if (timeResponse.action === 'demand_deadline' || timeResponse.action === 'demand_topic') {
                // Use 'chatter' phase so frontend renders it as a chat message
                sendUpdate('chatter', timeResponse.message, false, { agent: 'time_agent', role: 'assistant' });
                if (activeChatId) {
                    await orchestratorChatController.saveMessage(activeChatId, null, timeResponse.message);
                }
                return; // Halt mission execution, wait for user to reply
            } else if (timeResponse.action === 'instant_orientation') {
                // Save it to context to emit AFTER we get the task breakdown!
                sharedContext.timeTask = timeResponse.timeTask;
                sharedContext.timeMessage = timeResponse.message;
                // DO NOT RETURN. Continue mission execution so the Action Agent can do its job!
            }
        } catch (e) {
            console.error("[NOO] Time Agent interception failed:", e);
        }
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

    // STEP 2: Task Breakdown (Move before scheduling so user sees the plan)
    let tasks = sharedContext.tasks;
    if (!tasks) {
        tasks = await orchestratorService.breakDownTask(prompt, consolidatedIntent);
    }
    sendUpdate('mapping', tasks, true); // Show the plan immediately

    // Emit the Time Agent UI Card now that we have the tasks array!
    if (sharedContext.timeTask) {
        // 1. Emit the main UI Card
        sendUpdate('time_scheduled', sharedContext.timeMessage, false, { 
            scheduledAt: sharedContext.timeTask.deadline,
            title: sharedContext.timeTask.title,
            tasks: tasks
        });
        
        // 2. Emit the stunning Nurotra Space Calendar visual snapshot
        sendUpdate('calendar_snapshot', 'Calendar Updated', false, { 
            scheduledAt: sharedContext.timeTask.deadline,
            taskTitle: sharedContext.timeTask.title
        });
        // 3. Emit the dynamic chat response
        const responses = [
            `That's the updated calendar and I will keep on reminding you regarding the work until it's done. You may relax now, because I don't forget, and I am there.`,
            `Calendar locked in. I'll aggressively track this timeline and handle all reminders until execution is complete. You can step away and relax—I've got this.`,
            `The Nurotra Space Calendar is synced. I will monitor the clock and remind you as the deadline approaches. You can relax now; my memory never fails, and I am always here.`
        ];
        const finalMsg = responses[Math.floor(Math.random() * responses.length)];
        sendUpdate('chatter', finalMsg, false, { agent: 'time_agent', role: 'assistant' });
        
        if (activeChatId) {
            await orchestratorChatController.saveMessage(activeChatId, null, sharedContext.timeMessage);
            await orchestratorChatController.saveMessage(activeChatId, null, finalMsg, "calendar_snapshot", {
                taskId: sharedContext.timeTask._id,
                scheduledAt: sharedContext.timeTask.deadline,
                taskTitle: sharedContext.timeTask.title
            });
        }
        
        // HALT EXECUTION! The mission is safely parked in the TimeTask database.
        // It will be triggered autonomously by the Temporal Worker when the deadline approaches.
        await emitEndSessionDebrief(userId, sendUpdate);
        sendUpdate('complete', 'Mission parked in Temporal Vault. Execution triggers autonomously.');
        return;
    }

    const temporalContext = getTemporalContext();

    // COMM FAST-PATH: If all tasks are communication_agent tasks, skip the Docs Agent
    // vagueness check entirely. Comm tasks like "show history", "show contacts",
    // "give me digest" are perfectly valid with no document topic or deadline.
    const isCommOnlyMission = tasks.length > 0 && tasks.every(t => t.suggested_agent === 'communication_agent');
    const hasCommKeyword = hasCommIntent(prompt);

    let analyzerResult = { is_vague: false };
    if (!isCommOnlyMission && !hasCommKeyword) {
        analyzerResult = await intentAnalyzer.analyzeIntent(prompt, history, [], temporalContext);
    }
    
    // CEO REQUIREMENT: Handle Confusion/Vagueness - STOP and ask user
    // (Only applies to non-communication missions)
    if (analyzerResult.is_vague && analyzerResult.clarification_prompt && !sharedContext.isResumed) {
        sendUpdate('thought', 'Mission parameters are underspecified. Pausing for human intelligence sync.', true);
        sendUpdate('narrative', analyzerResult.clarification_prompt, false);
        // Save the clarifying question to chat history
        if (activeChatId) {
            await orchestratorChatController.saveMessage(activeChatId, null, analyzerResult.clarification_prompt);
        }
        // End execution early to wait for user response
        return; 
    }
    
    // Only schedule if we are NOT already being triggered by the worker
    if (analyzerResult.deadline && analyzerResult.deadline.toLowerCase() !== 'now' && !sharedContext.isResumed && !sharedContext.isAutonomousFailsafe) {
        let scheduledAt = parseRelativeTime(analyzerResult.deadline);
        
        // CEO REQUIREMENT: "Done by 2pm" not "Start at 2pm"
        // Use the AI's mathematically calculated required time if available, otherwise default to 15 mins.
        const isByDeadline = prompt.toLowerCase().includes('by');
        if (isByDeadline) {
            const requiredMinutes = (sharedContext.timeTask && sharedContext.timeTask.estimatedDurationMinutes) 
                ? sharedContext.timeTask.estimatedDurationMinutes 
                : 15;
            
            const bufferedTime = scheduledAt.getTime() - (requiredMinutes * 60 * 1000); 
            // Only apply buffer if it doesn't push the start time into the past
            if (bufferedTime > Date.now()) {
                scheduledAt = new Date(bufferedTime);
                console.log(`[NOO] Applying dynamic safety buffer (${requiredMinutes} mins). New start time: ${scheduledAt.toLocaleTimeString()}`);
            } else {
                console.log(`[NOO] Safety buffer ignored because it would push start time to the past.`);
            }
        }

        // If the deadline is more than 10 seconds into the future, park the mission
        if (scheduledAt.getTime() - Date.now() > 10000) {
            const timeAgentService = require('../services/timeAgentService');
            const scheduleResult = await timeAgentService.scheduleMission(user, {
                prompt, history, context: { ...sharedContext, tasks }, chatId: activeChatId
            }, scheduledAt, `Mission: ${prompt.substring(0, 30)}...`);
            
            const requiredMinutes = (sharedContext.timeTask && sharedContext.timeTask.estimatedDurationMinutes) ? sharedContext.timeTask.estimatedDurationMinutes : 15;
            
            const responses = [
                `That's the updated calendar and I will keep on reminding you regarding the work until it's done. You may relax now, because I don't forget, and I am there.`,
                `Calendar locked in. I'll aggressively track this timeline and handle all reminders until execution is complete. You can step away and relax—I've got this.`,
                `The Nurotra Space Calendar is synced. I will monitor the clock and remind you as the deadline approaches. You can relax now; my memory never fails, and I am always here.`
            ];
            const finalMsg = responses[Math.floor(Math.random() * responses.length)];
            
            // 1. Emit the stunning Nurotra Space Calendar visual snapshot
            sendUpdate('calendar_snapshot', 'Calendar Updated', false, { scheduledAt: scheduledAt.toISOString() });

            // 2. We just send a simple chat message instead of a huge UI card, 
            // since the Time Agent card was already dropped in Step 2.
            sendUpdate('chatter', finalMsg, false, { agent: 'time_agent', role: 'assistant' });
            
            if (activeChatId) {
                await orchestratorChatController.saveMessage(activeChatId, null, finalMsg, "calendar_snapshot", {
                    taskId: scheduleResult.task ? scheduleResult.task._id : null,
                    scheduledAt: scheduledAt.toISOString(),
                    taskTitle: prompt.substring(0, 30) + "..."
                });
            }
            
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
                result = await docsAgentService.executeTask(prompt, { ...task, context: sharedContext }, user, (log) => {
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
    }

    await emitEndSessionDebrief(userId, sendUpdate);
    sendUpdate('complete', finalSummary, true, { 
        outputs: sharedContext.outputs,
        chatId: activeChatId,
        deliverables: deliverables
    });
};

module.exports = { executeTask, runMission };
