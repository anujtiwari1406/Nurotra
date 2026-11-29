const intentAnalyzer = require('./agents/intentAnalyzer');
const temporalPlanner = require('./agents/temporalPlanner');
const { getTemporalContext } = require('../utils/timeHelper');
const docsAgentService = require('./docsAgentService');
const NuroMemory = require('../models/NuroMemory');
const Contact = require('../models/Contact');
const OrchestraSchedule = require('../models/OrchestraSchedule');
const { parseRelativeTime } = require('../utils/timeHelper');
const TimeTask = require('../models/TimeTask');
const ScheduledTask = require('../models/ScheduledTask');
const { getBackendUrl, getClientUrl } = require("../utils/urlHelper");
const OpenAI = require("openai");

let _openai = null;
const getOpenAI = () => {
    if (!_openai) {
        _openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    }
    return _openai;
};
/**
 * Time Agent Service
 * Pure service layer — no req/res coupling.
 * Can be called from the orchestrator or any other service.
 *
 * @param {string} prompt - The user's natural language task prompt
 * @param {Object} user   - The authenticated user object (must have ._id)
 * @param {Array}  history - Conversation history (optional)
 * @returns {Object} - { success, intent, planning, document, message, coordination }
 */
const planTask = async (prompt, user, history = []) => {
    if (!prompt) {
        return {
            success: false,
            message: 'Task prompt is required for the Time Agent.'
        };
    }

    try {
        // 1. Get current ground truth time
        const temporalContext = getTemporalContext();

        // 1.5 Hardcoded Vagueness Check (Pre-Agent)
        const lowerPrompt = prompt.toLowerCase().trim();
        const words = lowerPrompt.split(/\s+/);
        const isVaguePattern =
            ['report', 'ppt', 'presentation', 'doc', 'document'].some(p => lowerPrompt.includes(p)) &&
            words.length <= 2;

        if (history.length <= 1 && (isVaguePattern || words.length < 2)) {
            const type =
                lowerPrompt.includes('ppt') || lowerPrompt.includes('presentation')
                    ? 'presentation'
                    : 'report';
            return {
                success: true,
                intent: { is_vague: true, clarification_prompt: `What should the ${type} be about?` },
                planning: null,
                message: `What should the ${type} be about? I need a topic to get started.`
            };
        }

        // 2. Fetch Memory Context
        const memory = await NuroMemory.findOne({ userId: user._id }).lean();

        // 3. Relationship context heuristic
        const wordsForPerson = prompt.split(/\s+/);
        let relationshipContext = '';
        for (const word of wordsForPerson) {
            const cleanWord = word.replace(/[^\w]/g, '');
            if (cleanWord.length > 2) {
                const contact = await Contact.findOne({
                    userId: user._id,
                    name: new RegExp('^' + cleanWord + '$', 'i')
                }).lean();
                if (contact && contact.metadata?.relationshipRole) {
                    relationshipContext += `\nHigh-stakes role detected: ${contact.name} is the user's ${contact.metadata.relationshipRole}. `;
                    if (['boss', 'professor', 'teacher', 'client'].includes(
                        contact.metadata.relationshipRole.toLowerCase()
                    )) {
                        relationshipContext += `ENFORCE MAXIMUM PROFESSIONALISM AND BUFFER TIME.`;
                    }
                }
            }
        }

        // 4. Extract Intent
        const intent = await intentAnalyzer.analyzeIntent(
            prompt, history, [], temporalContext, memory, relationshipContext
        );
        console.log(`[TimeAgentService] Deadline: ${intent.deadline} | Docs Req: ${intent.requires_docs}`);

        // 5. Vague / no deadline — ask for clarification
        if (intent.is_vague || !intent.deadline) {
            return {
                success: true,
                intent,
                planning: null,
                document: null,
                message:
                    intent.clarification_prompt ||
                    "I need a specific deadline (e.g., 'by 5pm') to generate a detailed schedule. When do you need this completed?",
                coordination: {
                    agents: intent.agents || ['time'],
                    status: 'waiting_for_input'
                }
            };
        }

        // 6. Optional Docs coordination
        let docResult = null;
        if (intent.requires_docs || (intent.agents && intent.agents.includes('docs'))) {
            console.log(`[TimeAgentService] Coordination Triggered: Starting Docs Agent for topic: ${intent.topic}`);
            try {
                const synthesizedPrompt = intent.topic
                    ? `Create a ${intent.output_format || 'presentation'} about ${intent.topic}. User's latest instruction: ${prompt}`
                    : prompt;

                docResult = await docsAgentService.generateFullDocument(user, {
                    prompt: synthesizedPrompt,
                    history
                });
            } catch (docErr) {
                console.warn('[TimeAgentService] Docs coordination failed:', docErr.message);
            }
        }

        // 7. Fast Track: deadline < 2 minutes
        const deadlineStr = String(intent.deadline || '').toLowerCase();
        const isShortLiteral =
            /\b(10|20|30|40|50|60)\s*(sec|s)\b/.test(deadlineStr) ||
            /\b(1|2)\s*(min|m)\b/.test(deadlineStr);

        let isFastTrack = false;
        if (intent.deadline) {
            const dateVal = new Date(intent.deadline);
            const timeDiff = dateVal.getTime() - Date.now();
            if ((!isNaN(timeDiff) && timeDiff <= 120000) || isShortLiteral) {
                isFastTrack = true;
            }
        }

        if (isFastTrack) {
            console.log('[TimeAgentService] FAST TRACK: Skipping temporal planning for instant execution.');
            return {
                success: true,
                intent,
                planning: {
                    intensity: 'critical',
                    totalPhases: 1,
                    schedule: [{
                        timeLabel: 'Now',
                        title: 'Instant Generation',
                        description: 'System has prioritized your request for immediate delivery.',
                        status: 'completed',
                        targetDay: new Date().getDate()
                    }]
                },
                document: docResult
                    ? { id: docResult.document._id, name: docResult.document.name, type: docResult.type, status: 'ready' }
                    : null,
                message: docResult
                    ? `Priority hand-off complete. Your ${docResult.type} is ready for download.`
                    : 'I have prioritized your request for instant execution.',
                coordination: {
                    agents: intent.agents || ['time'],
                    status: docResult ? 'Document ready, priority delivered' : 'Instant task marked complete'
                }
            };
        }

        // 8. Full Temporal Schedule
        const planning = await temporalPlanner.generateTimeline(
            prompt, intent, temporalContext, memory, relationshipContext
        );
        console.log(`[TimeAgentService] Schedule Generated: ${planning.totalPhases} phases.`);

        return {
            success: true,
            intent,
            planning,
            document: null,
            scheduledDocument: docResult
                ? { id: docResult.document._id, name: docResult.document.name, type: docResult.type, deliverAt: intent.deadline }
                : null,
            coordination: {
                agents: intent.agents || ['time'],
                status: docResult ? 'Document ready, waiting for temporal deadline' : 'Standalone temporal plan'
            },
            message: docResult
                ? `Time Agent has planned your strategy. Your ${docResult.type} will be delivered at the deadline.`
                : `Time Agent has planned your execution strategy based on the ${intent.deadline || 'requested'} deadline.`,
            userTodos: planning.user_todos || []
        };

    } catch (error) {
        console.error('[TimeAgentService] Planning failed:', error);
        return {
            success: false,
            message: 'Time Agent planning failed: ' + error.message
        };
    }
};

/**
 * Schedule a mission for future execution
 */
const scheduleMission = async (user, payload, scheduledAt, title, idempotencyKey = null) => {
    try {
        const OrchestraSchedule = require('../models/OrchestraSchedule');
        const crypto = require('crypto');
        if (idempotencyKey) {
            const existing = await OrchestraSchedule.findOne({ idempotencyKey });
            if (existing) {
                return { success: true, schedule: existing };
            }
        }
        const effectiveKey = idempotencyKey || crypto.randomUUID();
        let schedule;
        try {
            schedule = await OrchestraSchedule.create({
                userId: user._id,
                chatId: payload.chatId,
                title: title || payload.prompt.substring(0, 50),
                scheduledAt: new Date(scheduledAt),
                missionPayload: {
                    prompt: payload.prompt,
                    history: payload.history,
                    context: payload.context,
                    nextAgent: payload.nextAgent
                },
                status: 'scheduled',
                idempotencyKey: effectiveKey
            });
        } catch (saveErr) {
            if (saveErr.code === 11000 && idempotencyKey) {
                schedule = await OrchestraSchedule.findOne({ idempotencyKey });
                if (!schedule) throw saveErr;
            } else {
                throw saveErr;
            }
        }
        return { success: true, schedule };
    } catch (error) {
        console.error('[TimeAgentService] Scheduling failed:', error);
        return { success: false, message: error.message };
    }
};

/**
 * 1. Omnipresent Task Capture & 2. Instant Orientation
 */
const processUserPrompt = async (userId, prompt, history = [], idempotencyKey = null) => {
    const openai = getOpenAI();
    const temporalContext = getTemporalContext();

    // Format history for context to allow contextual task/deadline resolution
    const historyString = Array.isArray(history) && history.length > 0
        ? history.map(m => {
              const role = m.role === 'user' ? 'User' : 'Assistant';
              const content = m.content || m.text || '';
              return `${role}: ${content}`;
          }).join("\n")
        : "No previous history.";

    const analysisPrompt = `
You are the Nurotra Time Agent.
Analyze the following user message to determine if they are stating a task or project they need to do.
Current Time Context: ${temporalContext}

[CONVERSATION HISTORY]:
${historyString}

Output MUST be a valid JSON object with the following fields:
1. isTask (boolean): true if a task is detected in the current message OR if a task was established in the [CONVERSATION HISTORY], false otherwise.
2. taskTitle (string): A short, descriptive title of the task. If not specified in the current prompt, inherit it from the [CONVERSATION HISTORY].
3. hasDeadline (boolean): true if the user explicitly provided a deadline or timeframe in the current message OR if a deadline was already provided/agreed upon in the [CONVERSATION HISTORY].
4. deadlineParsed (string): The ISO timestamp of the deadline, or a relative string like "tomorrow at 5 PM", if provided.
5. isDelegatable (boolean): true if Nurotra can execute this (e.g. sending an email, creating a document, filing a form). false if it's a physical meeting, talking to people, etc.
6. estimatedDurationMinutes (number): Your best guess of how many minutes this task will take to execute. Default 30.

User Message: "${prompt}"
    `;

    let data;
    try {
        const response = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: [{ role: "system", content: "You are a precise JSON outputter." }, { role: "user", content: analysisPrompt }],
            response_format: { type: "json_object" }
        });
        data = JSON.parse(response.choices[0].message.content);
    } catch (error) {
        console.error("[TimeAgentService] Error calling OpenAI:", error);
        return { action: "continue" };
    }

    if (!data.isTask) {
        return { action: "continue" };
    }

    // ── Vagueness Check (Topic First) ──────────────────────────────────────
    // If the user typed a one-word vague doc-type keyword with no clear topic,
    // ask for the TOPIC before asking for a deadline.
    // Correct order: Topic → Deadline → Execution
    const lowerPromptCheck = prompt.toLowerCase().trim();
    const vagueDocKeywords = ['ppt', 'presentation', 'report', 'doc', 'document', 'slide', 'slides'];
    const isVagueOneWord = vagueDocKeywords.some(k => lowerPromptCheck === k || lowerPromptCheck === `make a ${k}` || lowerPromptCheck === `create a ${k}`);
    const wordCount = prompt.trim().split(/\s+/).length;

    if (isVagueOneWord || (wordCount <= 2 && vagueDocKeywords.some(k => lowerPromptCheck.includes(k)))) {
        const docType = (lowerPromptCheck.includes('ppt') || lowerPromptCheck.includes('presentation') || lowerPromptCheck.includes('slide'))
            ? 'presentation'
            : 'document';
        return {
            action: "demand_topic",
            message: `Got it! I'll create a **${docType}** for you. 📋\n\n**What should it be about?** Give me a topic and I'll get started.`
        };
    }
    // ───────────────────────────────────────────────────────────────────────

    if (!data.hasDeadline) {
        // [FIX]: If it's a communication task, quick edit, search/fetch, OR document/spreadsheet/presentation creation request, don't demand a deadline. Assume "now".
        if (/\b(send|email|mail|message|notify|invite|schedule|meet|replace|update|change|add|draft|create|generate|make|build|excel|xlsx|word|docx|ppt|pptx|spreadsheet|presentation|report|dashboard|website|html|search|find|fetch|lookup|look\s*up|check|query|slack|drive|prepare|share|export|summarize|synthesize|brief|outline|review|quiz|deck|convert)\b/i.test(prompt)) {
            return { action: "continue" };
        }
        return { 
            action: "demand_deadline", 
            message: `Task captured: **${data.taskTitle}**. \n\n**Set a deadline.** When exactly must this be finished?` 
        };
    }

    let finalDeadline = new Date();
    try {
        if (isNaN(Date.parse(data.deadlineParsed))) {
            finalDeadline = parseRelativeTime(data.deadlineParsed);
        } else {
            finalDeadline = new Date(data.deadlineParsed);
        }
        if (isNaN(finalDeadline.getTime())) finalDeadline = parseRelativeTime("tomorrow");
    } catch (e) {
        finalDeadline = parseRelativeTime("tomorrow");
    }

    let timeTask;
    if (idempotencyKey) {
        const existing = await TimeTask.findOne({ idempotencyKey });
        if (existing) {
            timeTask = existing;
        }
    }

    if (!timeTask) {
        const crypto = require('crypto');
        const effectiveTaskKey = idempotencyKey || crypto.randomUUID();
        try {
            timeTask = await TimeTask.create({
                userId,
                title: data.taskTitle,
                description: prompt,
                deadline: finalDeadline,
                estimatedDurationMinutes: data.estimatedDurationMinutes || 30,
                isDelegatable: data.isDelegatable,
                status: 'pending',
                history: [{ event: "created", note: "Task captured via Orchestrator Chat" }],
                idempotencyKey: effectiveTaskKey
            });
        } catch (createErr) {
            if (createErr.code === 11000 && idempotencyKey) {
                // Concurrent insert race: another worker created it first
                timeTask = await TimeTask.findOne({ idempotencyKey });
                if (!timeTask) throw createErr;
            } else {
                throw createErr;
            }
        }
    }

    const activeTasks = await TimeTask.find({ 
        userId, 
        status: { $in: ['pending', 'in-progress', 'shifted'] } 
    }).sort({ deadline: 1 }).limit(4);

    const trackingList = activeTasks.map(t => `- ${t.title} (Due: ${t.deadline.toLocaleString()})`).join("\n");

    return {
        action: "instant_orientation",
        timeTask,
        message: `**Time Agent Status:** Pending Execution\n**Required Time:** ~${data.estimatedDurationMinutes} Minutes\n**Failsafe Status:** ${data.isDelegatable ? "✅ Delegatable" : "❌ Non-Delegatable"}\n\n**Active Tracking List:**\n${trackingList}`
    };
};

/**
 * 3. Worker to poll and execute Scheduled Tasks (All-Day Orchestration)
 * Should be called once on server startup.
 */
const crypto = require('crypto');

/**
 * Dispatch an Approval Request Email to the user
 */
const dispatchApprovalRequestEmail = async (task) => {
    try {
        const User = require('../models/User');
        const sendEmail = require('../utils/sendEmail');
        const { getBackendUrl } = require('../utils/urlHelper');
        const { generateApprovalToken, generateContentHash } = require('../utils/approvalToken');

        const user = await User.findById(task.userId);
        if (!user || !user.email) {
            console.warn(`[ScheduledTaskWorker] Cannot send approval email — user ${task.userId} has no email.`);
            return;
        }

        const to = task.emailDetails?.to || "(Recipient not specified)";
        const subject = task.emailDetails?.subject || `Scheduled Task: ${task.rawPrompt.substring(0, 40)}`;
        const body = task.emailDetails?.body || task.rawPrompt;

        const contentHash = generateContentHash(to, subject, body);
        const expiresAt = new Date(task.scheduledTime.getTime() + 60 * 60 * 1000); // 1 hour after scheduledTime

        const approveToken = generateApprovalToken({ taskId: task._id, action: 'approve', contentHash, expiresAt });
        const modifyToken = generateApprovalToken({ taskId: task._id, action: 'modify', contentHash, expiresAt });
        const rejectToken = generateApprovalToken({ taskId: task._id, action: 'reject', contentHash, expiresAt });

        const apiURL = getBackendUrl();
        const approveLink = `${apiURL}/api/time-agent/consent/${task._id}?decision=approve&token=${approveToken}`;
        const modifyLink = `${apiURL}/api/time-agent/consent/${task._id}/modify?token=${modifyToken}`;
        const rejectLink = `${apiURL}/api/time-agent/consent/${task._id}?decision=reject&token=${rejectToken}`;

        const htmlMessage = `
            <div style="font-family: Arial, -apple-system, BlinkMacSystemFont, sans-serif; padding: 24px; color: #1e293b; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
                <div style="margin-bottom: 20px;">
                    <span style="background: #e0e7ff; color: #4338ca; font-size: 12px; font-weight: 700; padding: 4px 10px; border-radius: 12px; text-transform: uppercase; letter-spacing: 0.05em;">Action Required</span>
                </div>
                <h2 style="color: #0f172a; margin: 0 0 10px 0; font-size: 20px;">Scheduled Email Approval Request</h2>
                <p style="color: #64748b; font-size: 14px; margin: 0 0 20px 0;">Hi ${user.name || 'User'}, Nurotra is scheduled to send the following email on your behalf. Please review and authorize execution:</p>
                
                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin-bottom: 24px;">
                    <div style="font-size: 13px; color: #64748b; margin-bottom: 6px;"><strong>Scheduled Send Time:</strong> ${task.scheduledTime.toLocaleString()}</div>
                    <div style="font-size: 13px; color: #64748b; margin-bottom: 6px;"><strong>Recipient (To):</strong> ${to}</div>
                    <div style="font-size: 13px; color: #64748b; margin-bottom: 12px;"><strong>Subject:</strong> ${subject}</div>
                    <div style="font-size: 13px; color: #334155; border-top: 1px dashed #cbd5e1; padding-top: 10px; white-space: pre-wrap; font-family: inherit;">${body}</div>
                </div>

                <div style="margin: 30px 0; text-align: center;">
                    <a href="${approveLink}" style="background-color: #10b981; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 14px; display: inline-block; margin-right: 10px;">✅ Approve & Schedule</a>
                    <a href="${modifyLink}" style="background-color: #6366f1; color: white; padding: 12px 20px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 14px; display: inline-block; margin-right: 10px;">✏️ Modify / Edit</a>
                    <a href="${rejectLink}" style="background-color: #ef4444; color: white; padding: 12px 20px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 14px; display: inline-block;">❌ Cancel Task</a>
                </div>

                <div style="border-top: 1px solid #f1f5f9; padding-top: 16px; margin-top: 24px; font-size: 12px; color: #94a3b8; line-height: 1.5;">
                    <p style="margin: 0 0 6px 0;"><strong>Safety Policy:</strong> The email will only be sent if approved. If approved early, it will wait and dispatch exactly at the scheduled time.</p>
                    <p style="margin: 0;"><strong>Auto-Expiration:</strong> If no approval is received within 1 hour after the scheduled time, this task will automatically expire and will never be sent.</p>
                </div>
            </div>
        `;

        await sendEmail({
            email: user.email,
            subject: `[Nurotra Approval] Scheduled Email: "${subject.substring(0, 45)}"`,
            message: htmlMessage
        });

        console.log(`[ScheduledTaskWorker] Approval request email sent to ${user.email} for task ${task._id}`);
    } catch (err) {
        console.error(`[ScheduledTaskWorker] Failed to dispatch approval request for task ${task._id}:`, err);
    }
};

const startScheduledTaskWorker = () => {
    console.log('⏱️ Scheduled Task Worker started. Monitoring queue for all-day commands.');
    
    // Poll every 10 seconds for responsive scheduled execution
    setInterval(async () => {
        try {
            const now = new Date();
            const oneHourMs = 60 * 60 * 1000;
            const leaseExpiry = new Date(now.getTime() - 15 * 60 * 1000);

            // =========================================================
            // PHASE 1: Pre-flight Approval Email Dispatch
            // =========================================================
            // Rules:
            // - If scheduledTime - createdAt < 1 hr -> send immediately
            // - If scheduledTime - createdAt >= 1 hr -> send at scheduledTime - 1 hr
            const pendingApprovalTasks = await ScheduledTask.find({
                requiresApproval: true,
                status: 'pending_approval',
                approvalEmailSentAt: null
            });

            for (const task of pendingApprovalTasks) {
                const totalWindowMs = task.scheduledTime.getTime() - task.createdAt.getTime();
                const isShortWindow = totalWindowMs < oneHourMs;
                const isWithinOneHour = (task.scheduledTime.getTime() - now.getTime()) <= oneHourMs;

                if (isShortWindow || isWithinOneHour) {
                    const claimed = await ScheduledTask.findOneAndUpdate(
                        { _id: task._id, status: 'pending_approval', approvalEmailSentAt: null },
                        { $set: { status: 'awaiting_approval', approvalEmailSentAt: now } },
                        { new: true }
                    );

                    if (claimed) {
                        await dispatchApprovalRequestEmail(claimed);
                    }
                }
            }

            // =========================================================
            // PHASE 2: Auto-Expiration of Overdue Unapproved Tasks
            // =========================================================
            // Rule: If 1 hour passes after scheduledTime without approval, mark expired
            const expiredThreshold = new Date(now.getTime() - oneHourMs);
            await ScheduledTask.updateMany(
                {
                    requiresApproval: true,
                    status: 'awaiting_approval',
                    scheduledTime: { $lt: expiredThreshold }
                },
                { $set: { status: 'expired' } }
            );

            // =========================================================
            // PHASE 3: Execution of Due Approved or Non-Approval Tasks
            // =========================================================
            while (true) {
                const myToken = crypto.randomUUID();

                // Atomic claim:
                // 1. Non-approval task whose scheduledTime has arrived
                // 2. Approved scheduled task whose scheduledTime has arrived
                // 3. Stale running task whose lease expired
                const task = await ScheduledTask.findOneAndUpdate(
                    {
                        $or: [
                            { requiresApproval: { $ne: true }, status: 'pending', scheduledTime: { $lte: now } },
                            { requiresApproval: true, status: 'approved_scheduled', scheduledTime: { $lte: now } },
                            { status: 'running', lockedAt: { $lt: leaseExpiry } }
                        ]
                    },
                    {
                        $set: {
                            status: 'running',
                            lockedAt: now,
                            lockToken: myToken
                        }
                    },
                    { new: true, sort: { scheduledTime: 1 } }
                );

                if (!task) {
                    break; // No more tasks to execute right now
                }

                console.log(`[TimeAgent] Atomically claimed task ${task._id} for execution (Token: ${myToken})`);

                // Content Hash Integrity Check for approved tasks
                if (task.requiresApproval && task.approvedContentHash) {
                    const { generateContentHash } = require('../utils/approvalToken');
                    const to = task.emailDetails?.to || "";
                    const subject = task.emailDetails?.subject || "";
                    const body = task.emailDetails?.body || task.rawPrompt;
                    const currentHash = generateContentHash(to, subject, body);

                    if (currentHash !== task.approvedContentHash) {
                        console.warn(`[TimeAgent] Content hash mismatch for approved task ${task._id}. Halting execution.`);
                        await ScheduledTask.updateOne(
                            { _id: task._id, lockToken: myToken },
                            { $set: { status: 'awaiting_approval', lockedAt: null, lockToken: null, approvedContentHash: null } }
                        );
                        continue;
                    }
                }

                const { runMission } = require('../controllers/orchestratorController');
                const Chat = require('../models/Chat');
                const Message = require('../models/Message');

                let heartbeatInterval;
                try {
                    heartbeatInterval = setInterval(async () => {
                        try {
                            const hbResult = await ScheduledTask.updateOne(
                                { _id: task._id, status: 'running', lockToken: myToken },
                                { $set: { lockedAt: new Date() } }
                            );
                            if (hbResult.matchedCount === 0) {
                                console.warn(`[TimeAgent] Heartbeat lost ownership of task ${task._id}`);
                                clearInterval(heartbeatInterval);
                            }
                        } catch (hbErr) {
                            console.error(`[TimeAgent] Heartbeat error:`, hbErr.message);
                        }
                    }, 60 * 1000);

                    // Fetch chat context
                    const latestChat = await Chat.findOne({ users: task.userId }).sort({ updatedAt: -1 });
                    const activeChatId = latestChat ? latestChat._id : null;
                    let safeHistory = [];
                    if (activeChatId) {
                        const dbMsgs = await Message.find({ chat: activeChatId }).sort({ createdAt: 1 }).lean();
                        safeHistory = dbMsgs.map(m => ({
                            role: m.sender ? 'user' : 'assistant',
                            content: m.content
                        }));
                    }

                    // 2. Setup Real-Time Socket Broadcast
                    const User = require('../models/User');
                    const userDoc = await User.findById(task.userId);
                    const { getIO } = require('../socket/socketHandler');
                    const sendUpdate = (phase, content, isThought = false, extra = {}) => {
                        try {
                            const io = getIO();
                            if (io) {
                                if (task.userId) {
                                    io.to(task.userId.toString()).emit('orchestra_update', {
                                        phase, content, isThought, data: extra
                                    });
                                }
                                if (activeChatId && activeChatId.toString() !== task.userId?.toString()) {
                                    io.to(activeChatId.toString()).emit('orchestra_update', {
                                        phase, content, isThought, data: extra
                                    });
                                }
                            }
                        } catch (e) {
                            console.error('[TimeAgent] Socket emission failed:', e);
                        }
                    };

                    console.log(`[TimeAgent] Executing Task: ${task.rawPrompt}`);
                    await runMission({
                        prompt: task.rawPrompt,
                        userId: task.userId,
                        user: userDoc || { _id: task.userId },
                        chatId: activeChatId,
                        history: safeHistory,
                        sendUpdate,
                        skipSaveUserMessage: true,
                        isAutonomousFailsafe: true
                    });

                    sendUpdate('debrief_snapshot', `Scheduled Task Executed: ${task.rawPrompt}`, false, {
                        taskTitle: task.rawPrompt,
                        agent: task.targetAgent
                    });

                    clearInterval(heartbeatInterval);

                    // Final atomic success update
                    await ScheduledTask.findOneAndUpdate(
                        { _id: task._id, status: 'running', lockToken: myToken },
                        { $set: { status: 'completed', executedAt: new Date(), lockedAt: null, lockToken: null } }
                    );
                    console.log(`[TimeAgent] Task ${task._id} completed successfully.`);
                } catch (err) {
                    clearInterval(heartbeatInterval);
                    console.error(`[TimeAgent] Execution failed for task ${task._id}:`, err);

                    await ScheduledTask.findOneAndUpdate(
                        { _id: task._id, status: 'running', lockToken: myToken },
                        { $set: { status: 'failed', lockedAt: null, lockToken: null } }
                    );
                }
            }
        } catch (error) {
            console.error('[TimeAgent] Queue Worker error:', error);
        }
    }, 15 * 1000);
};

module.exports = { planTask, scheduleMission, processUserPrompt, startScheduledTaskWorker };
