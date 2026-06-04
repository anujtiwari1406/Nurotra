const { Worker, Queue } = require('bullmq');
const OrchestraSchedule = require('../models/OrchestraSchedule');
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

    stop() {
        if (this.worker) {
            this.worker.close();
        }
    }
}

module.exports = new TemporalWorkerService();
