const { Worker, Queue } = require('bullmq');
const OrchestraSchedule = require('../models/OrchestraSchedule');
const TimeTask = require('../models/TimeTask');
const User = require('../models/User');
const orchestratorController = require('../controllers/orchestratorController');
const { getBackendUrl, getClientUrl } = require("../utils/urlHelper");

const connection = {
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: process.env.REDIS_PORT || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
    enableOfflineQueue: false,
    maxRetriesPerRequest: null,
    tls: process.env.REDIS_HOST && process.env.REDIS_HOST.includes('upstash.io') ? {} : undefined
};

/**
 * Temporal Worker Service (Powered by BullMQ)
 * Listens to Redis Queue and triggers due tasks.
 */
class TemporalWorkerService {
    constructor() {
        this.worker = null;
        this.queue = new Queue('temporal-tasks', { connection });
        this.redisWarningPrinted = false;
        
        this.queue.on('error', (err) => {
            if (!this.redisWarningPrinted) {
                console.warn('⚠️ [TemporalWorker] Redis not running. Falling back to MongoDB polling for Time Agent.');
                this.redisWarningPrinted = true;
            }
        });
    }

    start() {
        console.log('🕒 Temporal Worker Service started.');
        
        this.worker = new Worker('temporal-tasks', async (job) => {
            await this.processJob(job.data.taskId);
        }, { connection, concurrency: 5 });

        this.worker.on('error', (err) => {
            // Silence connection errors on the worker
        });

        this.worker.on('failed', (job, err) => {
            console.error(`[TemporalWorker] Job failed:`, err);
        });
        
        this.worker.on('completed', (job) => {
            console.log(`[TemporalWorker] Job ${job.id} completed.`);
        });

        // Start MongoDB polling fallback (runs every 10 seconds)
        this.pollingInterval = setInterval(() => {
            this.processDueTasks();
        }, 10000);

        // Run once immediately on startup
        this.processDueTasks();
    }

    async scheduleTask(taskId, delay = 0) {
        await this.queue.add('execute-orchestrator-task', { taskId }, { delay });
        console.log(`[TemporalWorker] Enqueued task ${taskId} in BullMQ`);
    }


    async processJob(taskId) {
        const task = await OrchestraSchedule.findById(taskId);
        if (!task || task.status !== 'scheduled') {
            console.warn(`[TemporalWorker] Task ${taskId} not valid for execution.`);
            return;
        }

        await this.executeTask(task);
    }

    async processDueTasks() {
        if (this.isProcessing) return;
        this.isProcessing = true;

        try {
            const now = new Date();
            
            // ---------------------------------------------------------
            // 1. Process Legacy Scheduled Missions
            // ---------------------------------------------------------
            const dueTasks = await OrchestraSchedule.find({
                status: 'scheduled',
                scheduledAt: { $lte: now }
            });

            if (dueTasks.length > 0) {
                console.log(`[TemporalWorker] Found ${dueTasks.length} scheduled missions.`);
            }
            for (const task of dueTasks) {
                await this.executeTask(task);
            }

            // ---------------------------------------------------------
            // 2. The "Time is Going" Engine & Autonomous Failsafe
            // ---------------------------------------------------------
            // Look for pending/in-progress tasks where deadline is within 15 minutes
            const failsafeThreshold = new Date(now.getTime() + 15 * 60000); // Now + 15 mins

            const urgentTimeTasks = await TimeTask.find({
                status: { $in: ['pending', 'in-progress'] },
                deadline: { $lte: failsafeThreshold } // Deadline is <= 15 mins from now
            });

            for (const timeTask of urgentTimeTasks) {
                // If it is a short-deadline task (created or updated within 15 minutes of the deadline),
                // only trigger failsafe if the deadline is actually in the past (now >= deadline).
                const creationWindow = timeTask.deadline.getTime() - timeTask.createdAt.getTime();
                const updateWindow = timeTask.deadline.getTime() - timeTask.updatedAt.getTime();
                const isShortDeadline = creationWindow <= 15 * 60000 || updateWindow <= 15 * 60000;

                if (isShortDeadline && now < timeTask.deadline) {
                    // Skip failsafe trigger for now, wait until the actual deadline has passed
                    continue;
                }

                await this.triggerFailsafe(timeTask);
            }

            // ---------------------------------------------------------
            // 2.5 The "Time is Going" Proactive Alerts
            // ---------------------------------------------------------
            // Trigger warning if deadline is between 15 mins and 60 mins away
            const warningThreshold = new Date(now.getTime() + 60 * 60000); // Now + 60 mins

            const warningTasks = await TimeTask.find({
                status: { $in: ['pending', 'in-progress'] },
                deadline: { $lte: warningThreshold, $gt: failsafeThreshold },
                warningIssued: false
            });

            for (const timeTask of warningTasks) {
                await this.triggerWarning(timeTask);
            }
            // ---------------------------------------------------------
            // 3. The Autonomous Crash Recovery Engine (MissionExecution)
            // ---------------------------------------------------------
            const MissionExecution = require('../models/MissionExecution');
            const crashedExecutions = await MissionExecution.find({
                status: 'FAILED',
                isResumable: true
            });

            for (const exec of crashedExecutions) {
                console.log(`[TemporalWorker] Found crashed execution ${exec._id}. Initiating auto-recovery.`);
                
                // Atomic transition to prevent multiple workers from recovering the same execution
                const claimed = await MissionExecution.findOneAndUpdate(
                    { _id: exec._id, status: 'FAILED', isResumable: true },
                    { $set: { status: 'RETRYING', isResumable: false } },
                    { new: true }
                );

                if (!claimed) {
                    console.warn(`[TemporalWorker] Execution ${exec._id} already claimed for recovery.`);
                    continue;
                }

                try {
                    const User = require('../models/User');
                    const user = await User.findById(exec.userId);
                    if (user) {
                        const socketIO = require('../socket/socketHandler').getIO();
                        const sendUpdate = (phase, content, isThought = false, extra = {}) => {
                            if (socketIO && exec.chatId) {
                                socketIO.to(exec.chatId.toString()).emit('orchestra_update', { phase, content, isThought, data: extra });
                            }
                        };

                        if (socketIO && exec.chatId) {
                            sendUpdate('narrative', `Resuming execution from a previous failure...`, true);
                        }
                        
                        // Run in background without awaiting, so it doesn't block the polling loop
                        orchestratorController.runMission({
                            prompt: exec.originalPrompt,
                            history: [],
                            chatId: exec.chatId,
                            userId: exec.userId,
                            sendUpdate,
                            user: user,
                            context: { isResumed: true } 
                        }).catch(err => console.error(`[TemporalWorker] Recovery runMission failed for ${exec._id}:`, err));
                    }
                } catch (e) {
                    console.error(`[TemporalWorker] Error initiating recovery for ${exec._id}:`, e);
                }
            }

        } catch (error) {
            console.error('[TemporalWorker] Error processing tasks:', error);
        } finally {
            this.isProcessing = false;
        }
    }

    async triggerWarning(timeTask) {
        console.log(`[TemporalWorker] Proactive Warning Triggered for TimeTask: ${timeTask.title}`);
        try {
            // ATOMIC CLAIM: ensure only ONE worker triggers the warning side-effects
            const claimedTask = await TimeTask.findOneAndUpdate(
                { _id: timeTask._id, warningIssued: false },
                {
                    $set: { warningIssued: true },
                    $push: { history: { event: 'warning_issued', note: 'Deadline is under 60 minutes away.' } }
                },
                { new: true }
            );

            if (!claimedTask) {
                console.warn(`[TemporalWorker] TimeTask ${timeTask._id} warning already issued by another worker.`);
                return;
            }

            // Swap to use the freshly claimed task for subsequent reads
            timeTask = claimedTask;

            const socketIO = require('../socket/socketHandler').getIO();
            if (socketIO) {
                // Send the ticking timer snapshot
                socketIO.to(timeTask.userId.toString()).emit('orchestra_update', { 
                    phase: 'calendar_snapshot', 
                    content: 'Calendar Updated', 
                    isThought: false, 
                    data: { 
                        scheduledAt: timeTask.deadline,
                        taskTitle: timeTask.title,
                        taskId: timeTask._id,
                        isWarning: true
                    } 
                });
                
                // Send chat message
                socketIO.to(timeTask.userId.toString()).emit('orchestra_update', { 
                    phase: 'chatter', 
                    content: `**⚠️ TIME IS GOING!**\n\nThe deadline for **${timeTask.title}** is approaching fast. Lock in and complete it before the failsafe triggers!`, 
                    isThought: false, 
                    data: { agent: 'time_agent', role: 'assistant' } 
                });
            }
        } catch (error) {
            console.error(`[TemporalWorker] Warning execution failed for TimeTask ${timeTask._id}:`, error);
        }
    }

    async executeTask(task) {
        console.log(`[TemporalWorker] Attempting execution of task: ${task.title} for user: ${task.userId}`);
        
        try {
            // Atomic state transition to prevent duplicate execution
            const claimedTask = await OrchestraSchedule.findOneAndUpdate(
                { _id: task._id, status: 'scheduled' },
                { $set: { status: 'executing' } },
                { new: true }
            );
            
            if (!claimedTask) {
                console.warn(`[TemporalWorker] Task ${task._id} already claimed by another worker or not in scheduled state.`);
                return;
            }
            
            task = claimedTask; // Use the claimed document

            // Bridge updates to the user via Socket.io (emit to a single room to avoid duplicate UI events)
            const sendUpdate = (phase, content, isThought = false, extra = {}) => {
                const socketIO = require('../socket/socketHandler').getIO(); 
                if (socketIO) {
                    const targetRoom = task.chatId ? task.chatId.toString() : task.userId?.toString();
                    if (targetRoom) {
                        socketIO.to(targetRoom).emit('orchestra_update', { phase, content, isThought, data: extra });
                    }
                } else {
                    console.warn('[TemporalWorker] Cannot send update: socketIO is null');
                }
            };

            const userDoc = await User.findById(task.userId);
            await orchestratorController.runMission({
                prompt: task.missionPayload.prompt,
                history: task.missionPayload.history,
                chatId: task.chatId,
                userId: task.userId,
                sendUpdate,
                user: userDoc || { _id: task.userId },
                context: { ...task.missionPayload.context, isResumed: true } // Pass stored context + resumed flag
            });
            
            await OrchestraSchedule.updateOne(
                { _id: task._id },
                { $set: { status: 'completed', executedAt: new Date() } }
            );
            console.log(`[TemporalWorker] Task ${task._id} completed successfully.`);

        } catch (error) {
            console.error(`[TemporalWorker] Task ${task._id} failed:`, error);
            task.status = 'failed';
            task.metadata = { error: error.message };
            await task.save();
            throw error; // Rethrow to trigger BullMQ retry logic
        }
    }

    async triggerFailsafe(timeTask) {
        console.log(`[TemporalWorker] Failsafe Triggered for TimeTask: ${timeTask.title}`);
        
        try {
            // Determine final state based on task properties
            const finalStatus = timeTask.isDelegatable ? 'autonomous_failsafe_triggered' : 'awaiting_consent';
            const eventName = timeTask.isDelegatable ? 'failsafe_triggered' : 'awaiting_consent';
            const noteText = timeTask.isDelegatable ? '15-minute deadline threshold reached.' : 'Deadline reached. Paused for user consent via email.';

            // ATOMIC CLAIM: ensure only ONE worker triggers the failsafe side-effects
            const claimedTask = await TimeTask.findOneAndUpdate(
                { _id: timeTask._id, status: { $in: ['pending', 'in-progress'] } },
                {
                    $set: { status: finalStatus },
                    $push: { history: { event: eventName, note: noteText } }
                },
                { new: true }
            );

            if (!claimedTask) {
                console.warn(`[TemporalWorker] TimeTask ${timeTask._id} failsafe already triggered by another worker.`);
                return;
            }

            // Swap to use the freshly claimed task for subsequent reads
            timeTask = claimedTask;

            const socketIO = require('../socket/socketHandler').getIO();
            const user = await User.findById(timeTask.userId);
            if (!user) {
                console.warn(`[TemporalWorker] User not found for TimeTask: ${timeTask._id}`);
                return;
            }

            const sendEmail = require('../utils/sendEmail');
            const clientURL = getClientUrl();
            const apiURL = getBackendUrl();

            if (timeTask.isDelegatable) {
                // Guard against dual-scheduler duplicate execution: if OrchestraSchedule already owns/ran this task, skip
                const existingSchedule = await OrchestraSchedule.findOne({
                    userId: timeTask.userId,
                    status: { $in: ['scheduled', 'executing', 'completed'] },
                    createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
                    'missionPayload.prompt': timeTask.description || timeTask.title
                }).lean();
                if (existingSchedule) {
                    console.log(`[TemporalWorker] Skipping TimeTask failsafe ${timeTask._id}: already handled by OrchestraSchedule ${existingSchedule._id} (${existingSchedule.status}).`);
                    await TimeTask.updateOne({ _id: timeTask._id }, { $set: { status: 'completed' } }).catch(() => {});
                    return;
                }

                // DIGITAL: Nurotra autonomously executes it!
                console.log(`[TemporalWorker] Task is Delegatable. Launching Autonomous Execution!`);

                // Broadcast alert to the user globally
                if (socketIO) {
                    socketIO.to(timeTask.userId.toString()).emit('orchestra_update', { 
                        phase: 'chatter', 
                        content: `**⚠️ AUTONOMOUS FAILSAFE TRIGGERED!**\n\nThe deadline for **${timeTask.title}** is in 15 minutes. You missed the execution window. \n\nI am taking control and executing this task autonomously right now.`, 
                        isThought: false, 
                        data: { agent: 'time_agent', role: 'assistant' } 
                    });
                }

                // Launch an autonomous mission
                const sendUpdate = (phase, content, isThought = false, extra = {}) => {
                    if (socketIO) {
                        socketIO.to(timeTask.userId.toString()).emit('orchestra_update', { phase, content, isThought, data: extra });
                    }
                };

                let failsafePrompt = `AUTONOMOUS FAILSAFE EXECUTION: The user missed the deadline for the following task. You must execute this immediately on their behalf:
Task Title: ${timeTask.title}`;
                if (timeTask.description) {
                    failsafePrompt += `\nTask Description / Instructions: ${timeTask.description}`;
                }
                if (timeTask.deadline) {
                    failsafePrompt += `\nTarget Deadline/Scheduled Time: ${new Date(timeTask.deadline).toLocaleString()}`;
                }
                if (timeTask.linkedActionId) {
                    failsafePrompt += `\nBYPASS DIRECTIVE: This task involves an external workflow. Bypass clarification and immediately route to the Action Agent for execution.`;
                }

                orchestratorController.runMission({
                    prompt: failsafePrompt,
                    history: [],
                    chatId: null, // Orchestrator will create a new chat for this execution
                    userId: timeTask.userId,
                    sendUpdate,
                    user,
                    context: { isAutonomousFailsafe: true }
                }).catch(err => console.error(`[TemporalWorker] Failsafe mission failed:`, err));

                // Send completion email & Web Push
                await sendEmail({
                    email: user.email,
                    subject: `[Nurotra] Autocomplete: Task "${timeTask.title}" Completed`,
                    message: `
                        <div style="font-family: Arial, sans-serif; padding: 20px; color: #333; max-width: 600px; border: 1px solid #eee; border-radius: 8px;">
                            <h2 style="color: #6366f1;">Task Completed Autonomously</h2>
                            <p>Hi ${user.name || 'User'},</p>
                            <p>The deadline for your task <strong>"${timeTask.title}"</strong> has arrived.</p>
                            <p>Since this task is delegatable, I have successfully executed it autonomously in the background.</p>
                            <p>Any generated documents or workflows are now finalized and available in your workspace.</p>
                            <div style="margin: 25px 0;">
                                <a href="${clientURL}" style="background-color: #6366f1; color: white; padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold; display: inline-block;">Go to Workspace</a>
                            </div>
                            <p style="font-size: 12px; color: #777;">This is an automated email from Nurotra Intelligence Suite.</p>
                        </div>
                    `
                }).catch(err => console.error("[TemporalWorker] Completed email failed:", err));

                try {
                    const CommunicationFactory = require('./communication/CommunicationFactory');
                    const webPushAdapter = CommunicationFactory.getService("webpush");
                    await webPushAdapter.sendMessage(timeTask.userId, {
                        title: `⚡ Task Completed: "${timeTask.title}"`,
                        body: `Nurotra successfully executed your task autonomously. Click to view results.`,
                        url: `/dashboard`,
                        type: 'task_completion',
                        taskId: timeTask._id
                    });
                } catch (pushErr) {
                    console.error("[TemporalWorker] Push notification failed:", pushErr.message);
                }

            } else {
                // PHYSICAL / CRITICAL: Awaiting user consent
                console.log(`[TemporalWorker] Task is Non-Delegatable (Critical). Pausing for user consent.`);

                const approveLink = `${apiURL}/api/time-agent/consent/${timeTask._id}?decision=approve`;
                const modifyLink = `${apiURL}/api/time-agent/consent/${timeTask._id}/modify`;
                const rejectLink = `${apiURL}/api/time-agent/consent/${timeTask._id}?decision=reject`;

                if (socketIO) {
                    socketIO.to(timeTask.userId.toString()).emit('orchestra_update', { 
                        phase: 'chatter', 
                        content: `**🚨 CRITICAL TIME ALERT!**\n\n**${timeTask.title}** has reached its deadline. Since this task is critical, I have paused execution and sent an authorization request to **${user.email}**. \n\nPlease check your inbox to approve, modify, or reject this task.`, 
                        isThought: false, 
                        data: { agent: 'time_agent', role: 'assistant' } 
                    });
                }

                // Send consent email & Web Push
                await sendEmail({
                    email: user.email,
                    subject: `[Nurotra] Action Required: Execute Task "${timeTask.title}"?`,
                    message: `
                        <div style="font-family: Arial, sans-serif; padding: 20px; color: #333; max-width: 600px; border: 1px solid #eee; border-radius: 8px;">
                            <h2 style="color: #6366f1; border-bottom: 2px solid #6366f1; padding-bottom: 10px;">Authorization Request</h2>
                            <p>Hi ${user.name || 'User'},</p>
                            <p>Your task <strong>"${timeTask.title}"</strong> has reached its deadline. Since this is a critical task, I have paused execution pending your explicit approval.</p>
                            <p>Please authorize how Nurotra should handle this task:</p>
                            <div style="margin: 30px 0; text-align: center;">
                                <a href="${approveLink}" style="background-color: #2ECC71; color: white; padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold; display: inline-block; margin-right: 10px;">Approve & Execute</a>
                                <a href="${modifyLink}" style="background-color: #F1C40F; color: white; padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold; display: inline-block; margin-right: 10px;">Modify & Reschedule</a>
                                <a href="${rejectLink}" style="background-color: #E74C3C; color: white; padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold; display: inline-block;">Cancel Task</a>
                            </div>
                            <p style="font-size: 12px; color: #777; margin-top: 30px;">If you take no action, this task will remain paused in the system.</p>
                        </div>
                    `
                }).catch(err => console.error("[TemporalWorker] Consent email failed:", err));

                try {
                    const CommunicationFactory = require('./communication/CommunicationFactory');
                    const webPushAdapter = CommunicationFactory.getService("webpush");
                    await webPushAdapter.sendMessage(timeTask.userId, {
                        title: `🚨 Authorization Required: "${timeTask.title}"`,
                        body: `Task deadline reached. Please authorize execution, reschedule, or cancel.`,
                        url: `/dashboard`,
                        type: 'task_approval',
                        taskId: timeTask._id
                    });
                } catch (pushErr) {
                    console.error("[TemporalWorker] Push notification failed:", pushErr.message);
                }
            }

        } catch (error) {
            console.error(`[TemporalWorker] Failsafe execution failed for TimeTask ${timeTask._id}:`, error);
        }
    }

    stop() {
        if (this.worker) {
            this.worker.close().catch(() => {});
        }
        if (this.pollingInterval) {
            clearInterval(this.pollingInterval);
        }
    }
}

module.exports = new TemporalWorkerService();
