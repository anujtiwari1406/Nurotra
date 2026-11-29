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
 * Helper to detect if email content is time-sensitive
 */
const isPromptTimeSensitive = (text = "") => {
    if (!text || typeof text !== "string") return false;
    const timePattern = /\b(in \d+ (minutes?|mins?|hours?)|right now|starting now|happening now|today at \d{1,2}|urgent|immediate|asap|at \d{1,2}:\d{2}\s*(am|pm)?)\b/i;
    return timePattern.test(text);
};

/**
 * Handle user consent from email links
 * GET /api/time-agent/consent/:taskId
 */
const handleConsent = async (req, res) => {
    const { taskId } = req.params;
    const { decision, token } = req.query; // 'approve' or 'reject'

    try {
        const ScheduledTask = require('../models/ScheduledTask');
        const TimeTask = require('../models/TimeTask');
        const User = require('../models/User');
        const { verifyApprovalToken, generateContentHash } = require('../utils/approvalToken');

        // 1. Try finding in ScheduledTask first
        const schedTask = await ScheduledTask.findById(taskId);

        if (schedTask && schedTask.requiresApproval) {
            // Verify security token
            if (token) {
                const tokenResult = verifyApprovalToken(token);
                if (!tokenResult.valid) {
                    if (tokenResult.expired) {
                        schedTask.status = 'expired';
                        await schedTask.save();
                        return res.status(410).send(`
                            <div style="font-family: Arial, sans-serif; text-align: center; padding: 50px; background: #0f172a; color: #f8fafc; min-height: 100vh;">
                                <h1 style="color: #E74C3C;">Approval Window Expired</h1>
                                <p style="color: #94a3b8; font-size: 16px;">This approval request expired because more than 1 hour has elapsed since the scheduled time.</p>
                                <p style="color: #cbd5e1;">Nurotra marked this task as <strong>expired</strong> and this email will never be sent.</p>
                            </div>
                        `);
                    }
                    return res.status(400).send(`
                        <div style="font-family: Arial, sans-serif; text-align: center; padding: 50px; background: #0f172a; color: #f8fafc; min-height: 100vh;">
                            <h1 style="color: #E74C3C;">Invalid Approval Token</h1>
                            <p style="color: #94a3b8;">The authorization token is invalid or has been modified.</p>
                        </div>
                    `);
                }

                // Verify content integrity (sha256 hash match)
                const currentHash = generateContentHash(
                    schedTask.emailDetails?.to || "",
                    schedTask.emailDetails?.subject || "",
                    schedTask.emailDetails?.body || schedTask.rawPrompt || ""
                );

                if (tokenResult.contentHash && tokenResult.contentHash !== currentHash) {
                    return res.status(409).send(`
                        <div style="font-family: Arial, sans-serif; text-align: center; padding: 50px; background: #0f172a; color: #f8fafc; min-height: 100vh;">
                            <h1 style="color: #F1C40F;">Draft Content Modified</h1>
                            <p style="color: #94a3b8;">This email draft was modified after this approval link was generated.</p>
                            <p style="color: #cbd5e1;">Any changes to the recipient or content require reviewing the updated draft.</p>
                            <div style="margin-top: 30px;">
                                <a href="/api/time-agent/consent/${schedTask._id}/modify" style="background: #6366f1; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold;">Review Updated Draft</a>
                            </div>
                        </div>
                    `);
                }
            }

            // Check if already processed
            if (['completed', 'failed', 'cancelled', 'expired'].includes(schedTask.status)) {
                return res.status(400).send(`
                    <div style="font-family: Arial, sans-serif; text-align: center; padding: 50px; background: #0f172a; color: #f8fafc; min-height: 100vh;">
                        <h1 style="color: #F1C40F;">Task Already Processed</h1>
                        <p style="color: #94a3b8;">This scheduled email is already marked as: <strong>${schedTask.status}</strong>.</p>
                    </div>
                `);
            }

            if (decision === 'reject') {
                schedTask.status = 'cancelled';
                schedTask.approvalDecisionAt = new Date();
                await schedTask.save();

                return res.send(`
                    <div style="font-family: Arial, sans-serif; text-align: center; padding: 50px; background: #0f172a; color: #f8fafc; min-height: 100vh;">
                        <h1 style="color: #E74C3C;">Scheduled Task Cancelled</h1>
                        <p style="color: #94a3b8; font-size: 16px;">Execution for this scheduled email has been cancelled.</p>
                        <p style="color: #cbd5e1;">Nurotra will never send this email. You may safely close this browser window.</p>
                    </div>
                `);
            } else if (decision === 'approve') {
                const now = new Date();
                const scheduledTime = new Date(schedTask.scheduledTime);
                const oneHourMs = 60 * 60 * 1000;

                const currentHash = generateContentHash(
                    schedTask.emailDetails?.to || "",
                    schedTask.emailDetails?.subject || "",
                    schedTask.emailDetails?.body || schedTask.rawPrompt || ""
                );

                // Check if beyond the 1-hour grace window
                if (now.getTime() > scheduledTime.getTime() + oneHourMs) {
                    schedTask.status = 'expired';
                    schedTask.approvalDecisionAt = now;
                    await schedTask.save();

                    return res.status(410).send(`
                        <div style="font-family: Arial, sans-serif; text-align: center; padding: 50px; background: #0f172a; color: #f8fafc; min-height: 100vh;">
                            <h1 style="color: #E74C3C;">Approval Window Expired</h1>
                            <p style="color: #94a3b8;">More than 1 hour has passed since the scheduled time (${scheduledTime.toLocaleTimeString()}).</p>
                            <p style="color: #cbd5e1;">This task has been marked as <strong>expired</strong> and will not be dispatched.</p>
                        </div>
                    `);
                }

                // If approved before scheduled time: queue for scheduled time
                if (now < scheduledTime) {
                    schedTask.status = 'approved_scheduled';
                    schedTask.approvedContentHash = currentHash;
                    schedTask.approvalDecisionAt = now;
                    await schedTask.save();

                    return res.send(`
                        <div style="font-family: Arial, sans-serif; text-align: center; padding: 50px; background: #0f172a; color: #f8fafc; min-height: 100vh;">
                            <div style="font-size: 48px; color: #2ECC71; margin-bottom: 20px;">✓</div>
                            <h1 style="color: #2ECC71;">Approval Confirmed!</h1>
                            <p style="color: #94a3b8; font-size: 16px;">Nurotra will automatically dispatch this email to <strong>${schedTask.emailDetails?.to || 'the recipient'}</strong> at:</p>
                            <div style="background: rgba(30, 41, 59, 0.7); display: inline-block; padding: 12px 24px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.1); margin: 20px 0; font-size: 18px; font-weight: bold; color: #a5b4fc;">
                                📅 ${scheduledTime.toLocaleString()}
                            </div>
                            <p style="color: #cbd5e1; font-size: 14px;">The task is securely locked and verified. You may close this window.</p>
                        </div>
                    `);
                }

                // If approved within 1-hour grace window (now >= scheduledTime && now <= scheduledTime + 1 hour)
                const isTimeSensitive = isPromptTimeSensitive(schedTask.emailDetails?.body || schedTask.rawPrompt);

                if (isTimeSensitive) {
                    schedTask.status = 'needs_reschedule';
                    await schedTask.save();

                    return res.send(`
                        <div style="font-family: Arial, sans-serif; text-align: center; padding: 50px; background: #0f172a; color: #f8fafc; min-height: 100vh;">
                            <h1 style="color: #F1C40F;">⚠️ Time-Sensitive Notice</h1>
                            <p style="color: #94a3b8; font-size: 16px;">The original scheduled time (<strong>${scheduledTime.toLocaleTimeString()}</strong>) has passed, and this message appears time-sensitive.</p>
                            <p style="color: #cbd5e1; margin-bottom: 30px;">Would you like to reschedule or send it now anyway?</p>
                            <div style="display: flex; justify-content: center; gap: 15px;">
                                <a href="/api/time-agent/consent/${schedTask._id}/modify" style="background: #6366f1; color: white; padding: 12px 25px; text-decoration: none; border-radius: 6px; font-weight: bold;">✏️ Reschedule Email</a>
                                <form action="/api/time-agent/consent/${schedTask._id}/force-send" method="POST" style="margin: 0;">
                                    <input type="hidden" name="token" value="${token || ''}">
                                    <button type="submit" style="background: #2ECC71; color: white; padding: 12px 25px; border: none; border-radius: 6px; font-weight: bold; cursor: pointer; font-size: 16px;">🚀 Send Now Anyway</button>
                                </form>
                            </div>
                        </div>
                    `);
                }

                // If evergreen and within grace window: dispatch immediately
                schedTask.status = 'approved_scheduled';
                schedTask.approvedContentHash = currentHash;
                schedTask.approvalDecisionAt = now;
                await schedTask.save();

                return res.send(`
                    <div style="font-family: Arial, sans-serif; text-align: center; padding: 50px; background: #0f172a; color: #f8fafc; min-height: 100vh;">
                        <div style="font-size: 48px; color: #2ECC71; margin-bottom: 20px;">🚀</div>
                        <h1 style="color: #2ECC71;">Approval Confirmed!</h1>
                        <p style="color: #94a3b8; font-size: 16px;">The scheduled time has arrived. Nurotra is dispatching your email to <strong>${schedTask.emailDetails?.to || 'the recipient'}</strong> now.</p>
                        <p style="color: #cbd5e1; font-size: 14px;">You may safely close this browser window.</p>
                    </div>
                `);
            } else {
                return res.status(400).send("<h1>Invalid decision parameter</h1>");
            }
        }

        // 2. Legacy fallback to TimeTask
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

            const orchestratorController = require('./orchestratorController');
            let failsafePrompt = `AUTONOMOUS FAILSAFE EXECUTION: The user authorized the following task. Execute this immediately:
Task Title: ${task.title}`;
            if (task.description) {
                failsafePrompt += `\nTask Description / Instructions: ${task.description}`;
            }
            if (task.deadline) {
                failsafePrompt += `\nTarget Deadline/Scheduled Time: ${new Date(task.deadline).toLocaleString()}`;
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
 * Handle force-send when email was marked needs_reschedule
 * POST /api/time-agent/consent/:taskId/force-send
 */
const forceSendConsent = async (req, res) => {
    const { taskId } = req.params;
    try {
        const ScheduledTask = require('../models/ScheduledTask');
        const { generateContentHash } = require('../utils/approvalToken');

        const schedTask = await ScheduledTask.findById(taskId);
        if (!schedTask) {
            return res.status(404).send("<h1>Task not found</h1>");
        }

        const currentHash = generateContentHash(
            schedTask.emailDetails?.to || "",
            schedTask.emailDetails?.subject || "",
            schedTask.emailDetails?.body || schedTask.rawPrompt || ""
        );

        schedTask.status = 'approved_scheduled';
        schedTask.approvedContentHash = currentHash;
        schedTask.approvalDecisionAt = new Date();
        await schedTask.save();

        res.send(`
            <div style="font-family: Arial, sans-serif; text-align: center; padding: 50px; background: #0f172a; color: #f8fafc; min-height: 100vh;">
                <div style="font-size: 48px; color: #2ECC71; margin-bottom: 20px;">🚀</div>
                <h1 style="color: #2ECC71;">Sending Confirmed!</h1>
                <p style="color: #94a3b8; font-size: 16px;">Nurotra is dispatching your email to <strong>${schedTask.emailDetails?.to || 'the recipient'}</strong> immediately.</p>
                <p style="color: #cbd5e1; font-size: 14px;">You can safely close this browser window.</p>
            </div>
        `);
    } catch (err) {
        console.error("[ForceSend Error]", err);
        res.status(500).send(`<h1>Error</h1><p>${err.message}</p>`);
    }
};

/**
 * Show modification form for scheduled tasks
 * GET /api/time-agent/consent/:taskId/modify
 */
const showModifyForm = async (req, res) => {
    const { taskId } = req.params;
    const { token } = req.query;

    try {
        const ScheduledTask = require('../models/ScheduledTask');
        const TimeTask = require('../models/TimeTask');

        // Check ScheduledTask first
        const schedTask = await ScheduledTask.findById(taskId);
        if (schedTask && schedTask.requiresApproval) {
            const tzOffset = schedTask.scheduledTime.getTimezoneOffset() * 60000;
            const localISOTime = (new Date(schedTask.scheduledTime.getTime() - tzOffset)).toISOString().slice(0, 16);

            return res.send(`
                <!DOCTYPE html>
                <html lang="en">
                <head>
                    <meta charset="UTF-8">
                    <meta name="viewport" content="width=device-width, initial-scale=1.0">
                    <title>Modify Scheduled Email - Nurotra</title>
                    <style>
                        body {
                            margin: 0; padding: 0;
                            font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                            background: radial-gradient(circle at top right, #1e1b4b, #0f172a);
                            color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh;
                        }
                        .container {
                            background: rgba(30, 41, 59, 0.7); backdrop-filter: blur(16px);
                            border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 16px;
                            padding: 40px; width: 100%; max-width: 520px; box-shadow: 0 10px 30px rgba(0,0,0,0.5); box-sizing: border-box;
                        }
                        h1 { font-size: 24px; font-weight: 700; margin-bottom: 8px; text-align: center; color: #a5b4fc; }
                        p.subtitle { font-size: 14px; color: #94a3b8; text-align: center; margin-bottom: 25px; }
                        .form-group { margin-bottom: 18px; }
                        label { display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px; color: #cbd5e1; }
                        input[type="text"], input[type="email"], input[type="datetime-local"], textarea {
                            width: 100%; padding: 12px; background: rgba(15, 23, 42, 0.6);
                            border: 1px solid rgba(255, 255, 255, 0.15); border-radius: 8px;
                            color: #f8fafc; font-size: 14px; box-sizing: border-box;
                        }
                        input:focus, textarea:focus { outline: none; border-color: #6366f1; box-shadow: 0 0 0 2px rgba(99, 102, 241, 0.2); }
                        textarea { resize: vertical; min-height: 120px; font-family: inherit; }
                        button {
                            width: 100%; padding: 14px; background: linear-gradient(135deg, #6366f1, #4f46e5);
                            border: none; border-radius: 8px; color: #fff; font-size: 15px; font-weight: 600;
                            cursor: pointer; margin-top: 10px; box-shadow: 0 4px 12px rgba(99, 102, 241, 0.3);
                        }
                        .note { font-size: 12px; color: #94a3b8; margin-top: 15px; text-align: center; }
                    </style>
                </head>
                <body>
                    <div class="container">
                        <h1>Modify Scheduled Email</h1>
                        <p class="subtitle">Update recipient, content, or scheduled execution time</p>
                        <form action="/api/time-agent/consent/${schedTask._id}/save" method="POST">
                            <input type="hidden" name="token" value="${token || ''}">
                            <div class="form-group">
                                <label for="to">Recipient Email</label>
                                <input type="email" id="to" name="to" value="${(schedTask.emailDetails?.to || '').replace(/"/g, '&quot;')}" required>
                            </div>
                            <div class="form-group">
                                <label for="subject">Subject Line</label>
                                <input type="text" id="subject" name="subject" value="${(schedTask.emailDetails?.subject || '').replace(/"/g, '&quot;')}" required>
                            </div>
                            <div class="form-group">
                                <label for="scheduledTime">Scheduled Execution Time</label>
                                <input type="datetime-local" id="scheduledTime" name="scheduledTime" value="${localISOTime}" required>
                            </div>
                            <div class="form-group">
                                <label for="body">Email Message Body</label>
                                <textarea id="body" name="body" required>${(schedTask.emailDetails?.body || schedTask.rawPrompt || '').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</textarea>
                            </div>
                            <button type="submit">Save & Reschedule Email</button>
                            <p class="note">⚠️ Note: Modifying recipient, content, or time will require approval before sending.</p>
                        </form>
                    </div>
                </body>
                </html>
            `);
        }

        // Legacy TimeTask modify form
        const task = await TimeTask.findById(taskId);
        if (!task) {
            return res.status(404).send("<h1>Task Not Found</h1>");
        }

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
                        margin: 0; padding: 0;
                        font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                        background: radial-gradient(circle at top right, #1e1b4b, #0f172a);
                        color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh;
                    }
                    .container {
                        background: rgba(30, 41, 59, 0.7); backdrop-filter: blur(16px);
                        border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 16px;
                        padding: 40px; width: 100%; max-width: 480px; box-sizing: border-box;
                    }
                    h1 { font-size: 24px; font-weight: 700; margin-bottom: 8px; text-align: center; color: #a5b4fc; }
                    input[type="text"], input[type="datetime-local"], textarea {
                        width: 100%; padding: 12px; background: rgba(15, 23, 42, 0.6);
                        border: 1px solid rgba(255, 255, 255, 0.15); border-radius: 8px;
                        color: #f8fafc; font-size: 14px; box-sizing: border-box; margin-bottom: 15px;
                    }
                    button {
                        width: 100%; padding: 14px; background: #6366f1; border: none; border-radius: 8px; color: #fff; font-size: 15px; font-weight: 600; cursor: pointer;
                    }
                </style>
            </head>
            <body>
                <div class="container">
                    <h1>Modify Task</h1>
                    <form action="/api/time-agent/consent/${task._id}/save" method="POST">
                        <label>Task Title</label>
                        <input type="text" name="title" value="${task.title.replace(/"/g, '&quot;')}" required>
                        <label>New Deadline</label>
                        <input type="datetime-local" name="deadline" value="${localISODeadline}" required>
                        <label>Instructions</label>
                        <textarea name="description">${(task.description || '').replace(/</g, '&lt;')}</textarea>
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
 * Save modified task and reset state to pending_approval
 * POST /api/time-agent/consent/:taskId/save
 */
const saveModifiedTask = async (req, res) => {
    const { taskId } = req.params;

    try {
        const ScheduledTask = require('../models/ScheduledTask');
        const TimeTask = require('../models/TimeTask');

        // Check ScheduledTask first
        const schedTask = await ScheduledTask.findById(taskId);
        if (schedTask && schedTask.requiresApproval) {
            const { to, subject, body, scheduledTime } = req.body;

            schedTask.emailDetails = {
                to: (to || "").trim(),
                subject: (subject || "").trim(),
                body: (body || "").trim()
            };
            if (scheduledTime) {
                schedTask.scheduledTime = new Date(scheduledTime);
            }
            schedTask.rawPrompt = body || subject || schedTask.rawPrompt;

            // Invalidate prior approval because content or recipient changed
            schedTask.approvedContentHash = null;
            schedTask.status = 'pending_approval';
            schedTask.approvalEmailSentAt = null; // Worker will re-evaluate timing window
            schedTask.approvalDecisionAt = null;

            await schedTask.save();

            return res.send(`
                <!DOCTYPE html>
                <html lang="en">
                <head>
                    <meta charset="UTF-8">
                    <title>Email Rescheduled - Nurotra</title>
                    <style>
                        body {
                            margin: 0; padding: 0; font-family: 'Inter', sans-serif;
                            background: radial-gradient(circle at top right, #1e1b4b, #0f172a);
                            color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh; text-align: center;
                        }
                        .container {
                            background: rgba(30, 41, 59, 0.7); backdrop-filter: blur(16px);
                            border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 16px; padding: 40px; width: 100%; max-width: 460px;
                        }
                        .icon { font-size: 48px; color: #2ECC71; margin-bottom: 15px; }
                        h1 { font-size: 22px; color: #a5b4fc; margin-bottom: 10px; }
                        p { color: #94a3b8; font-size: 14px; line-height: 1.6; }
                    </style>
                </head>
                <body>
                    <div class="container">
                        <div class="icon">✓</div>
                        <h1>Email Rescheduled & Updated!</h1>
                        <p>The email to <strong>${schedTask.emailDetails.to}</strong> has been updated.</p>
                        <p>New Scheduled Time: <strong>${schedTask.scheduledTime.toLocaleString()}</strong></p>
                        <p style="font-size: 13px; color: #cbd5e1;">Because the content or time was modified, Nurotra will request approval again before dispatching.</p>
                    </div>
                </body>
                </html>
            `);
        }

        // Legacy TimeTask save logic
        const { title, deadline, description } = req.body;
        const task = await TimeTask.findById(taskId);
        if (!task) {
            return res.status(404).send("<h1>Task not found</h1>");
        }

        task.title = title;
        task.deadline = new Date(deadline);
        task.description = description || "";
        task.status = 'pending';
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
                <title>Success - Nurotra</title>
                <style>
                    body {
                        margin: 0; padding: 0; font-family: 'Inter', sans-serif;
                        background: radial-gradient(circle at top right, #1e1b4b, #0f172a);
                        color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh; text-align: center;
                    }
                    .container {
                        background: rgba(30, 41, 59, 0.7); backdrop-filter: blur(16px);
                        border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 16px; padding: 40px; width: 100%; max-width: 440px;
                    }
                </style>
            </head>
            <body>
                <div class="container">
                    <h1 style="color: #2ECC71;">Task Rescheduled!</h1>
                    <p style="color: #94a3b8;">Task details have been updated successfully.</p>
                </div>
            </body>
            </html>
        `);
    } catch (error) {
        console.error("[Save Modified Error]", error);
        res.status(500).send(`<h1>Error saving task</h1><p>${error.message}</p>`);
    }
};

module.exports = {
    planTask,
    getTasks,
    resumeTask,
    handleConsent,
    forceSendConsent,
    showModifyForm,
    saveModifiedTask
};
