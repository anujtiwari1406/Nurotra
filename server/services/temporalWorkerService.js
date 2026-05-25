const OrchestraSchedule = require('../models/OrchestraSchedule');
const orchestratorController = require('../controllers/orchestratorController');

/**
 * Temporal Worker Service
 * Polls the OrchestraSchedule collection and triggers due tasks.
 */
class TemporalWorkerService {
    constructor() {
        this.interval = null;
        this.isProcessing = false;
    }

    start() {
        console.log('🕒 Temporal Worker Service started.');
        // Poll every 10 seconds for due tasks
        this.interval = setInterval(() => this.processDueTasks(), 10000);
    }

    async processDueTasks() {
        if (this.isProcessing) return;
        this.isProcessing = true;

        try {
            const now = new Date();
            // Find all tasks that are scheduled for now or earlier and are still 'scheduled'
            const dueTasks = await OrchestraSchedule.find({
                status: 'scheduled',
                scheduledAt: { $lte: now }
            });

            if (dueTasks.length > 0) {
                console.log(`[TemporalWorker] Found ${dueTasks.length} due tasks.`);
            }

            for (const task of dueTasks) {
                await this.executeTask(task);
            }
        } catch (error) {
            console.error('[TemporalWorker] Error processing tasks:', error);
        } finally {
            this.isProcessing = false;
        }
    }

    async executeTask(task) {
        console.log(`[TemporalWorker] Executing task: ${task.title} for user: ${task.userId}`);
        
        try {
            task.status = 'executing';
            await task.save();

            // Bridge updates to the user via Socket.io
            const io = require('../server').io; // Assuming io is exported or accessible
            // Alternatively, use a helper to get io
            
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
        }
    }

    stop() {
        if (this.interval) {
            clearInterval(this.interval);
        }
    }
}

module.exports = new TemporalWorkerService();
