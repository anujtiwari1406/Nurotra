const intentAnalyzer = require("../services/agents/intentAnalyzer");
const temporalPlanner = require("../services/agents/temporalPlanner");
const { getTemporalContext } = require("../utils/timeHelper");

const docsAgentService = require("../services/docsAgentService");
const NuroMemory = require("../models/NuroMemory");
const Contact = require("../models/Contact");

/**
 * Time Agent Planning Endpoint
 * POST /api/time-agent/plan
 */
const planTask = async (req, res) => {
    const { prompt, history = [] } = req.body;

    if (!prompt) {
        return res.status(400).json({ message: "Task prompt is required" });
    }

    try {
        // 1. Get current ground truth time
        const temporalContext = getTemporalContext();

        // 1.5 Hardcoded Vagueness Check (Pre-Agent)
        // Only trigger on first turn (history length 1 is just the welcome message)
        const lowerPrompt = prompt.toLowerCase().trim();
        const words = lowerPrompt.split(/\s+/);
        const isVaguePattern = ['report', 'ppt', 'presentation', 'doc', 'document'].some(p => lowerPrompt.includes(p)) && words.length <= 2;

        if (history.length <= 1 && (isVaguePattern || words.length < 2)) {
            const type = lowerPrompt.includes('ppt') || lowerPrompt.includes('presentation') ? 'presentation' : 'report';
            return res.json({
                success: true,
                intent: { is_vague: true, clarification_prompt: `What should the ${type} be about?` },
                planning: null,
                message: `What should the ${type} be about? I need a topic to get started.`
            });
        }

        // 2. Extract Intent (Pass history for multi-turn context)
        // 2.1 Fetch Memory Context
        const memory = await NuroMemory.findOne({ userId: req.user._id }).lean();
        
        // 2.2 Identify if any high-stakes person is mentioned
        const wordsForPerson = prompt.split(/\s+/);
        let relationshipContext = "";
        
        // Simple heuristic: if any word matches a contact name, check their role
        for (const word of wordsForPerson) {
            const cleanWord = word.replace(/[^\w]/g, "");
            if (cleanWord.length > 2) {
                const contact = await Contact.findOne({ userId: req.user._id, name: new RegExp('^' + cleanWord + '$', 'i') }).lean();
                if (contact && contact.metadata?.relationshipRole) {
                    relationshipContext += `\nHigh-stakes role detected: ${contact.name} is the user's ${contact.metadata.relationshipRole}. `;
                    if (["boss", "professor", "teacher", "client"].includes(contact.metadata.relationshipRole.toLowerCase())) {
                        relationshipContext += `ENFORCE MAXIMUM PROFESSIONALISM AND BUFFER TIME.`;
                    }
                }
            }
        }

        const intent = await intentAnalyzer.analyzeIntent(prompt, history, [], temporalContext, memory, relationshipContext);
        console.log(`[TimeAgent] Deadline: ${intent.deadline} | Docs Req: ${intent.requires_docs}`);

        // 4. Conversational Check: Handle vague schedules
        if (intent.is_vague || !intent.deadline) {
            return res.json({
                success: true,
                intent,
                planning: null,
                document: null, // NO document during qualification
                message: intent.clarification_prompt || "I need a specific deadline (e.g., 'by 5pm') to generate a detailed schedule for you. When do you need this completed?",
                coordination: {
                    agents: intent.agents || ["time"],
                    status: "waiting_for_input"
                }
            });
        }

        // 4.1 Orchestration: Generate document only after qualification is complete
        let docResult = null;
        if (intent.requires_docs || (intent.agents && intent.agents.includes("docs"))) {
            console.log(`[TimeAgent] Coordination Triggered: Starting Docs Agent for topic: ${intent.topic}`);
            try {
                // Synthesize the prompt to ensure Python microservices receive the full topic context
                // even if the user's current prompt is just a deadline update (e.g., "in 10 sec").
                const synthesizedPrompt = intent.topic
                    ? `Create a ${intent.output_format || 'presentation'} about ${intent.topic}. User's latest instruction: ${prompt}`
                    : prompt;

                docResult = await docsAgentService.generateFullDocument(req.user, {
                    prompt: synthesizedPrompt,
                    history: history
                });
            } catch (docErr) {
                console.warn("[TimeAgent] Docs coordination failed:", docErr.message);
            }
        }

        // 4.5 Fast Track Execution: Skip Planning if deadline is ultra-short (< 2 mins)
        let isFastTrack = false;
        const deadlineStr = String(intent.deadline || "").toLowerCase();
        
        // Match natural language short deadlines which LLM might return literally
        const isShortLiteral = /\b(10|20|30|40|50|60)\s*(sec|s)\b/.test(deadlineStr) || 
                               /\b(1|2)\s*(min|m)\b/.test(deadlineStr);

        if (intent.deadline) {
            const dateVal = new Date(intent.deadline);
            const timeDiff = dateVal.getTime() - Date.now();
            
            if (!isNaN(timeDiff) && timeDiff <= 120000) { // 2 minutes or less
                isFastTrack = true;
            } else if (isShortLiteral) {
                isFastTrack = true;
            }
        }

        if (isFastTrack) {
            console.log(`[TimeAgent] FAST TRACK Triggered: Skipping temporal planning for instant execution.`);
            return res.json({
                success: true,
                intent,
                planning: {
                    intensity: 'critical',
                    totalPhases: 1,
                    schedule: [
                        { timeLabel: "Now", title: "Instant Generation", description: "System has prioritized your request for immediate delivery.", status: "completed", targetDay: new Date().getDate() }
                    ]
                },
                document: docResult ? {
                    id: docResult.document._id,
                    name: docResult.document.name,
                    type: docResult.type,
                    status: 'ready'
                } : null,
                scheduledDocument: null,
                message: docResult
                    ? `Priority hand-off complete. I have skipped the planning phase to deliver your ${docResult.type} instantly. It is ready for download below. \n\n**Evaluation Phase:** Please review the document and let me know if you'd like any adjustments! I can iterate on it right away.`
                    : `I have prioritized your request for instant execution.`,
                coordination: {
                    agents: intent.agents || ["time"],
                    status: docResult ? "Document ready, priority delivered" : "Instant task marked complete"
                }
            });
        }

        // 5. Generate Temporal Schedule
        const planning = await temporalPlanner.generateTimeline(prompt, intent, temporalContext, memory, relationshipContext);
        console.log(`[TimeAgent] Schedule Generated: ${planning.totalPhases} phases.`);

        // 6. Return coordinated result to frontend
        res.json({
            success: true,
            intent,
            planning,
            document: null, // Hidden for long tasks until deadline
            scheduledDocument: docResult ? {
                id: docResult.document._id,
                name: docResult.document.name,
                type: docResult.type,
                deliverAt: intent.deadline
            } : null,
            coordination: {
                agents: intent.agents || ["time"],
                status: docResult ? "Document ready, waiting for temporal deadline" : "Standalone temporal plan"
            },
            message: docResult
                ? `I have planned your execution strategy based on the ${intent.deadline || 'requested'} deadline. Your ${docResult.type} will be securely delivered here the moment the deadline arrives. \n\nOnce delivered, I'll be waiting for your **evaluation** to make any necessary changes.`
                : `Time Agent has planned your execution strategy based on the ${intent.deadline || 'requested'} deadline.`,
            userTodos: planning.user_todos || []
        });

    } catch (error) {
        console.error("[TimeAgent] Planning failed:", error);
        res.status(500).json({ message: "Time Agent planning failed", error: error.message });
    }
};

/**
 * Get all active tasks for the Time Agent Dashboard
 * GET /api/time-agent/tasks
 */
const getTasks = async (req, res) => {
    try {
        const TimeTask = require('../models/TimeTask');
        // Fetch all non-completed tasks for the user, sorted by deadline
        const tasks = await TimeTask.find({ 
            userId: req.user._id,
            status: { $ne: 'completed' } 
        }).sort({ deadline: 1 }).lean();

        res.json({
            success: true,
            tasks
        });
    } catch (error) {
        console.error("[TimeAgent] Failed to fetch tasks:", error);
        res.status(500).json({ message: "Failed to fetch tasks", error: error.message });
    }
};

/**
 * Resume a Historical Task in a New Chat Session
 * POST /api/time-agent/resume
 */
const resumeTask = async (req, res) => {
    try {
        const { taskId } = req.body;
        if (!taskId) {
            return res.status(400).json({ success: false, message: "Task ID is required." });
        }

        const TimeTask = require('../models/TimeTask');
        const orchestratorChatController = require('./orchestratorChatController');

        const task = await TimeTask.findOne({ _id: taskId, userId: req.user._id });
        if (!task) {
            return res.status(404).json({ success: false, message: "Task not found." });
        }

        // Generate a context string based on history
        let historyContext = "";
        if (task.stateHistory && task.stateHistory.length > 0) {
            historyContext = `\n\nTask History:\n` + task.stateHistory.map(h => 
                `- [${new Date(h.modifiedAt).toLocaleDateString()}] Status: ${h.status}, Deadline: ${new Date(h.deadline).toLocaleDateString()} (${h.note})`
            ).join('\n');
        }

        const systemMessage = `I have restored the task **${task.title}** from your Time Agent Global Memory.\n\nThe current status is **${task.status}** with a deadline of **${new Date(task.deadline).toLocaleString()}**.${historyContext}\n\nHow would you like to proceed?`;

        // 1. Create a brand new chat session
        const chatPrompt = `Resume task: ${task.title}`;
        const newChat = await orchestratorChatController.getOrCreateChat(req.user._id, null, chatPrompt);

        // 2. Inject the system message into the new chat
        await orchestratorChatController.saveMessage(newChat._id, null, systemMessage, "system");

        res.json({
            success: true,
            chatId: newChat._id,
            message: "Task successfully resumed in a new session."
        });

    } catch (error) {
        console.error("[TimeAgent] Failed to resume task:", error);
        res.status(500).json({ success: false, message: "Failed to resume task.", error: error.message });
    }
};

/**
 * Handle user consent from email links
 * GET /api/time-agent/consent/:taskId
 */
const handleConsent = async (req, res) => {
    const { taskId } = req.params;
    const { decision } = req.query; // 'approve' or 'reject'

    try {
        const TimeTask = require('../models/TimeTask');
        const User = require('../models/User');
        const orchestratorController = require('./orchestratorController');

        const task = await TimeTask.findById(taskId);
        if (!task) {
            return res.status(404).send(`
                <div style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
                    <h1 style="color: #E74C3C;">Task Not Found</h1>
                    <p>We could not find the requested task in our system.</p>
                </div>
            `);
        }

        if (task.status !== 'awaiting_consent') {
            return res.status(400).send(`
                <div style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
                    <h1 style="color: #F1C40F;">Task Already Processed</h1>
                    <p>This task has already been handled. Current status is: <strong>${task.status}</strong>.</p>
                </div>
            `);
        }

        if (decision === 'approve') {
            // User approved execution
            task.status = 'autonomous_failsafe_triggered';
            task.history.push({ event: 'consent_approved', note: 'User approved task execution via email link.' });
            await task.save();

            const user = await User.findById(task.userId);
            const socketIO = require('../socket/socketHandler').getIO();
            
            const sendUpdate = (phase, content, isThought = false, extra = {}) => {
                if (socketIO) {
                    socketIO.to(task.userId.toString()).emit('orchestra_update', { phase, content, isThought, data: extra });
                }
            };

            // Trigger the mission in the background with full task description and deadline context
            let failsafePrompt = `AUTONOMOUS FAILSAFE EXECUTION: The user authorized the following task. Execute this immediately:
Task Title: ${task.title}`;
            if (task.description) {
                failsafePrompt += `\nTask Description / Instructions: ${task.description}`;
            }
            if (task.deadline) {
                failsafePrompt += `\nTarget Deadline/Scheduled Time: ${new Date(task.deadline).toLocaleString()}`;
            }
            if (task.linkedActionId) {
                failsafePrompt += `\nBYPASS DIRECTIVE: This task involves an external workflow. Bypass clarification and immediately route to the Action Agent for execution.`;
            }

            orchestratorController.runMission({
                prompt: failsafePrompt,
                history: [],
                chatId: null,
                userId: task.userId,
                sendUpdate,
                user,
                context: { isAutonomousFailsafe: true }
            }).catch(err => console.error("[Consent] Background Execution Failed:", err));

            return res.send(`
                <div style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
                    <h1 style="color: #2ECC71;">Task Approved Successfully!</h1>
                    <p>Nurotra is now executing <strong>${task.title}</strong> autonomously in the background.</p>
                    <p>You can safely close this browser window.</p>
                </div>
            `);
        } else if (decision === 'reject') {
            // User rejected execution
            task.status = 'consent_rejected';
            task.history.push({ event: 'consent_rejected', note: 'User rejected task execution via email link.' });
            await task.save();

            return res.send(`
                <div style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
                    <h1 style="color: #E74C3C;">Task Execution Cancelled</h1>
                    <p>Execution for task <strong>${task.title}</strong> has been cancelled.</p>
                    <p>You can safely close this browser window.</p>
                </div>
            `);
        } else {
            return res.status(400).send("<h1>Invalid decision parameter</h1>");
        }
    } catch (error) {
        console.error("[Consent Error]", error);
        res.status(500).send(`<h1>Internal Server Error</h1><p>${error.message}</p>`);
    }
};

/**
 * Show modification form for scheduled tasks
 * GET /api/time-agent/consent/:taskId/modify
 */
const showModifyForm = async (req, res) => {
    const { taskId } = req.params;

    try {
        const TimeTask = require('../models/TimeTask');
        const task = await TimeTask.findById(taskId);

        if (!task) {
            return res.status(404).send(`
                <div style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
                    <h1 style="color: #E74C3C;">Task Not Found</h1>
                    <p>We could not find the requested task in our system.</p>
                </div>
            `);
        }

        // Format date for <input type="datetime-local"> (YYYY-MM-DDTHH:MM)
        const tzOffset = task.deadline.getTimezoneOffset() * 60000;
        const localISODeadline = (new Date(task.deadline.getTime() - tzOffset)).toISOString().slice(0, 16);

        res.send(`
            <!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>Modify Task - Nurotra</title>
                <style>
                    body {
                        margin: 0;
                        padding: 0;
                        font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                        background: radial-gradient(circle at top right, #1e1b4b, #0f172a);
                        color: #f8fafc;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        min-height: 100vh;
                    }
                    .container {
                        background: rgba(30, 41, 59, 0.7);
                        backdrop-filter: blur(16px);
                        border: 1px solid rgba(255, 255, 255, 0.1);
                        border-radius: 16px;
                        padding: 40px;
                        width: 100%;
                        max-width: 480px;
                        box-shadow: 0 10px 30px rgba(0,0,0,0.5);
                        box-sizing: border-box;
                    }
                    h1 {
                        font-size: 24px;
                        font-weight: 700;
                        margin-bottom: 8px;
                        text-align: center;
                        color: #a5b4fc;
                    }
                    p.subtitle {
                        font-size: 14px;
                        color: #94a3b8;
                        text-align: center;
                        margin-bottom: 30px;
                    }
                    .form-group {
                        margin-bottom: 20px;
                    }
                    label {
                        display: block;
                        font-size: 13px;
                        font-weight: 600;
                        margin-bottom: 8px;
                        color: #cbd5e1;
                    }
                    input[type="text"], input[type="datetime-local"], textarea {
                        width: 100%;
                        padding: 12px;
                        background: rgba(15, 23, 42, 0.6);
                        border: 1px solid rgba(255, 255, 255, 0.15);
                        border-radius: 8px;
                        color: #f8fafc;
                        font-size: 14px;
                        box-sizing: border-box;
                        transition: border-color 0.2s, box-shadow 0.2s;
                    }
                    input:focus, textarea:focus {
                        outline: none;
                        border-color: #6366f1;
                        box-shadow: 0 0 0 2px rgba(99, 102, 241, 0.2);
                    }
                    textarea {
                        resize: vertical;
                        min-height: 100px;
                    }
                    button {
                        width: 100%;
                        padding: 14px;
                        background: linear-gradient(135deg, #6366f1, #4f46e5);
                        border: none;
                        border-radius: 8px;
                        color: #fff;
                        font-size: 15px;
                        font-weight: 600;
                        cursor: pointer;
                        transition: opacity 0.2s, transform 0.1s;
                        margin-top: 10px;
                        box-shadow: 0 4px 12px rgba(99, 102, 241, 0.3);
                    }
                    button:hover {
                        opacity: 0.95;
                    }
                    button:active {
                        transform: scale(0.98);
                    }
                </style>
            </head>
            <body>
                <div class="container">
                    <h1>Modify Task</h1>
                    <p class="subtitle">Update details and reschedule execution</p>
                    <form action="/api/time-agent/consent/${task._id}/save" method="POST">
                        <div class="form-group">
                            <label for="title">Task Title</label>
                            <input type="text" id="title" name="title" value="${task.title.replace(/"/g, '&quot;')}" required>
                        </div>
                        <div class="form-group">
                            <label for="deadline">New Deadline</label>
                            <input type="datetime-local" id="deadline" name="deadline" value="${localISODeadline}" required>
                        </div>
                        <div class="form-group">
                            <label for="description">Instructions / Details</label>
                            <textarea id="description" name="description" placeholder="Specify any additional content, context, or requirements...">${(task.description || '').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</textarea>
                        </div>
                        <button type="submit">Save & Reschedule Task</button>
                    </form>
                </div>
            </body>
            </html>
        `);
    } catch (error) {
        console.error("[Modify Form Error]", error);
        res.status(500).send(`<h1>Error</h1><p>${error.message}</p>`);
    }
};

/**
 * Save modified task and reset state to pending
 * POST /api/time-agent/consent/:taskId/save
 */
const saveModifiedTask = async (req, res) => {
    const { taskId } = req.params;
    const { title, deadline, description } = req.body;

    try {
        const TimeTask = require('../models/TimeTask');
        const task = await TimeTask.findById(taskId);

        if (!task) {
            return res.status(404).send("<h1>Task not found</h1>");
        }

        task.title = title;
        task.deadline = new Date(deadline);
        task.description = description || "";
        task.status = 'pending'; // reset status to pending for rescheduling
        task.warningIssued = false;
        task.history.push({ 
            event: 'task_modified', 
            note: `Task modified and rescheduled via email form. New deadline: ${task.deadline.toLocaleString()}` 
        });

        await task.save();

        res.send(`
            <!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>Success - Nurotra</title>
                <style>
                    body {
                        margin: 0;
                        padding: 0;
                        font-family: 'Inter', sans-serif;
                        background: radial-gradient(circle at top right, #1e1b4b, #0f172a);
                        color: #f8fafc;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        min-height: 100vh;
                        text-align: center;
                    }
                    .container {
                        background: rgba(30, 41, 59, 0.7);
                        backdrop-filter: blur(16px);
                        border: 1px solid rgba(255, 255, 255, 0.1);
                        border-radius: 16px;
                        padding: 40px;
                        width: 100%;
                        max-width: 440px;
                        box-shadow: 0 10px 30px rgba(0,0,0,0.5);
                    }
                    .icon {
                        font-size: 48px;
                        color: #2ECC71;
                        margin-bottom: 20px;
                    }
                    h1 {
                        font-size: 22px;
                        font-weight: 700;
                        margin-bottom: 12px;
                        color: #a5b4fc;
                    }
                    p {
                        color: #94a3b8;
                        font-size: 14px;
                        line-height: 1.6;
                        margin-bottom: 25px;
                    }
                    .badge {
                        background: rgba(99, 102, 241, 0.15);
                        border: 1px solid rgba(99, 102, 241, 0.3);
                        color: #a5b4fc;
                        padding: 8px 16px;
                        border-radius: 20px;
                        font-size: 12px;
                        font-weight: 600;
                        display: inline-block;
                    }
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="icon">✓</div>
                    <h1>Task Rescheduled!</h1>
                    <p>The details and deadline for task <strong>"${title}"</strong> have been successfully updated. The scheduler is now monitoring it for execution.</p>
                    <div class="badge">Status: Pending Execution</div>
                </div>
            </body>
            </html>
        `);
    } catch (error) {
        console.error("[Save Modified Error]", error);
        res.status(500).send(`<h1>Error saving task</h1><p>${error.message}</p>`);
    }
};

module.exports = { planTask, getTasks, resumeTask, handleConsent, showModifyForm, saveModifiedTask };
