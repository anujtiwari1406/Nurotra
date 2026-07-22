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
const scheduleMission = async (user, payload, scheduledAt, title) => {
    try {
        const schedule = await OrchestraSchedule.create({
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
            status: 'scheduled'
        });
        return { success: true, schedule };
    } catch (error) {
        console.error('[TimeAgentService] Scheduling failed:', error);
        return { success: false, message: error.message };
    }
};

/**
 * 1. Omnipresent Task Capture & 2. Instant Orientation
 */
const processUserPrompt = async (userId, prompt, history = []) => {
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
        // [FIX]: If it's a pure communication task or quick edit, don't demand a deadline. Assume "now".
        if (/\b(send|email|mail|message|notify|invite|schedule|meet|replace|update|change|add|draft)\b/i.test(prompt)) {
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

    const timeTask = await TimeTask.create({
        userId,
        title: data.taskTitle,
        description: prompt,
        deadline: finalDeadline,
        estimatedDurationMinutes: data.estimatedDurationMinutes || 30,
        isDelegatable: data.isDelegatable,
        status: 'pending',
        history: [{ event: "created", note: "Task captured via Orchestrator Chat" }]
    });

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
const startScheduledTaskWorker = () => {
    console.log('⏱️ Scheduled Task Worker started. Monitoring queue for all-day commands.');
    
    // Poll every minute
    setInterval(async () => {
        try {
            const now = new Date();
            const pendingTasks = await ScheduledTask.find({
                status: 'pending',
                scheduledTime: { $lte: now }
            });

            if (pendingTasks.length > 0) {
                console.log(`[TimeAgent] Found ${pendingTasks.length} pending tasks to execute now.`);
                const { runMission } = require('../controllers/orchestratorController');

                for (const task of pendingTasks) {
                    try {
                        task.status = 'running';
                        await task.save();

                        // Fire off the actual mission autonomously
                        console.log(`[TimeAgent] Executing Autonomous Task: ${task.rawPrompt}`);
                        // Fake a request object to reuse runMission
                        await runMission({
                            prompt: task.rawPrompt,
                            userId: task.userId,
                            history: [],
                            sendUpdate: () => {}, // Silent execution or push notification service
                            skipSaveUserMessage: true,
                            isAutonomousFailsafe: true
                        });

                        task.status = 'completed';
                        task.executedAt = new Date();
                        await task.save();
                    } catch (err) {
                        console.error(`[TimeAgent] Autonomous Execution failed for task ${task._id}:`, err);
                        task.status = 'failed';
                        await task.save();
                    }
                }
            }
        } catch (error) {
            console.error('[TimeAgent] Queue Worker error:', error);
        }
    }, 60 * 1000);
};

module.exports = { planTask, scheduleMission, processUserPrompt, startScheduledTaskWorker };
