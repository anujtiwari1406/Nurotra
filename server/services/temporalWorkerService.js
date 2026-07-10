const { Worker, Queue } = require('bullmq');
const OrchestraSchedule = require('../models/OrchestraSchedule');
const TimeTask = require('../models/TimeTask');
const User = require('../models/User');
const orchestratorController = require('../controllers/orchestratorController');

const connection = {
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: process.env.REDIS_PORT || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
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
    }

    start() {
        console.log('🕒 Temporal Worker Service started (BullMQ).');
        
        this.worker = new Worker('temporal-tasks', async (job) => {
            await this.processJob(job.data.taskId);
        }, { connection, concurrency: 5 });

        this.worker.on('failed', (job, err) => {
            console.error(`[TemporalWorker] Job failed:`, err);
        });
        
        this.worker.on('completed', (job) => {
            console.log(`[TemporalWorker] Job ${job.id} completed.`);
        });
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

        } catch (error) {
            console.error('[TemporalWorker] Error processing tasks:', error);
        } finally {
            this.isProcessing = false;
        }
    }

    async triggerWarning(timeTask) {
        console.log(`[TemporalWorker] Proactive Warning Triggered for TimeTask: ${timeTask.title}`);
        try {
            timeTask.warningIssued = true;
            timeTask.history.push({ event: 'warning_issued', note: 'Deadline is under 60 minutes away.' });
            await timeTask.save();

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
        console.log(`[TemporalWorker] Executing task: ${task.title} for user: ${task.userId}`);
        
        try {
            task.status = 'executing';
            await task.save();

            // Bridge updates to the user via Socket.io
            const sendUpdate = (phase, content, isThought = false, extra = {}) => {
                const socketIO = require('../socket/socketHandler').getIO(); 
                if (socketIO) {
                    const roomId = task.chatId.toString();
                    socketIO.to(roomId).emit('orchestra_update', { phase, content, isThought, data: extra });
                    console.log(`[TemporalWorker] Emitted update [${phase}] to room [${roomId}]`);
                } else {
                    console.warn('[TemporalWorker] Cannot send update: socketIO is null');
                }
            };

            await orchestratorController.runMission({
                prompt: task.missionPayload.prompt,
                history: task.missionPayload.history,
                chatId: task.chatId,
                userId: task.userId,
                sendUpdate,
                user: { _id: task.userId }, // Mock user object
                context: { ...task.missionPayload.context, isResumed: true } // Pass stored context + resumed flag
            });
            
            task.status = 'completed';
            await task.save();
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
            timeTask.status = 'autonomous_failsafe_triggered';
            timeTask.history.push({ event: 'failsafe_triggered', note: '15-minute deadline threshold reached.' });
            await timeTask.save();

            const socketIO = require('../socket/socketHandler').getIO();
            
            if (timeTask.isDelegatable) {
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
                const user = await User.findById(timeTask.userId);
                
                const sendUpdate = (phase, content, isThought = false, extra = {}) => {
                    if (socketIO) {
                        socketIO.to(timeTask.userId.toString()).emit('orchestra_update', { phase, content, isThought, data: extra });
                    }
                };

                let failsafePrompt = `AUTONOMOUS FAILSAFE EXECUTION: The user missed the deadline for the following task. You must execute this immediately on their behalf: ${timeTask.title}.`;
                if (timeTask.linkedActionId) {
                    failsafePrompt += `\nBYPASS DIRECTIVE: This task involves an external workflow. Bypass clarification and immediately route to the Action Agent for execution.`;
                }

                await orchestratorController.runMission({
                    prompt: failsafePrompt,
                    history: [],
                    chatId: null, // Orchestrator will create a new chat for this execution
                    userId: timeTask.userId,
                    sendUpdate,
                    user,
                    context: { isAutonomousFailsafe: true }
                });

            } else {
                // PHYSICAL: Aggressive reminder only
                console.log(`[TemporalWorker] Task is Non-Delegatable. Pushing aggressive alert.`);
                if (socketIO) {
                    socketIO.to(timeTask.userId.toString()).emit('orchestra_update', { 
                        phase: 'chatter', 
                        content: `**🚨 CRITICAL TIME ALERT!**\n\n**${timeTask.title}** is due in less than 15 minutes! This is a physical task that I cannot do for you. \n\nDrop everything and execute!`, 
                        isThought: false, 
                        data: { agent: 'time_agent', role: 'assistant' } 
                    });
                }
            }

        } catch (error) {
            console.error(`[TemporalWorker] Failsafe execution failed for TimeTask ${timeTask._id}:`, error);
        }
    }

    stop() {
        if (this.worker) {
            this.worker.close();
        }
    }
}

module.exports = new TemporalWorkerService();
