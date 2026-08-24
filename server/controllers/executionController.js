const MissionExecution = require('../models/MissionExecution');
const orchestratorController = require('./orchestratorController');
const executionStateService = require('../services/executionStateService');

exports.getExecutionStatus = async (req, res) => {
    try {
        const { chatId } = req.params;
        const execution = await MissionExecution.findOne({ chatId, userId: req.user._id }).sort({ createdAt: -1 });
        if (!execution) return res.status(404).json({ error: "No execution found" });
        res.json({ execution });
    } catch (error) {
        console.error("Error fetching execution status:", error);
        res.status(500).json({ error: "Internal server error" });
    }
};

exports.resumeExecution = async (req, res) => {
    try {
        const { chatId } = req.params;
        const execution = await MissionExecution.findOne({ chatId, userId: req.user._id }).sort({ createdAt: -1 });
        
        if (!execution) return res.status(404).json({ error: "No execution found" });
        if (!execution.isResumable) return res.status(400).json({ error: "Execution is not resumable." });

        // Acquire lease
        const claimed = await executionStateService.claimExecution(execution.chatId, execution.userId, execution.originalPrompt, execution.tasks);
        if (!claimed) {
            return res.status(409).json({ error: "Execution is already running or claimed by another worker." });
        }

        // Initialize SSE Stream
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');

        const sendUpdate = (phase, content, isThought = false, extra = {}) => {
            res.write(`data: ${JSON.stringify({ phase, content, isThought, data: extra })}\n\n`);
        };

        // Reconstruct State from Checkpoints
        const reconstructedOutputs = {};
        for (const step of execution.steps) {
            if (step.status === 'COMPLETED' && step.outputResult) {
                reconstructedOutputs[`step_${step.stepIndex}`] = step.outputResult;
            }
        }

        sendUpdate('narrative', 'Resuming mission from last stable checkpoint...', true);

        // Run the mission with reconstructed context
        await orchestratorController.runMission({
            prompt: execution.originalPrompt,
            history: [], // We could pass history if needed, but tasks are already fixed
            chatId: execution.chatId,
            userId: execution.userId,
            sendUpdate,
            user: req.user,
            skipSaveUserMessage: true, // Don't save original prompt again
            context: {
                outputs: reconstructedOutputs,
                userId: execution.userId,
                workflowId: execution.chatId,
                tasks: execution.tasks,
                isResumed: true,
                originalPrompt: execution.originalPrompt,
                resumedExecutionAttemptId: claimed.attemptId // Pass attemptId for heartbeat and updates
            }
        });
        
        res.end();
    } catch (error) {
        console.error("Resume error:", error);
        res.status(500).json({ error: "Resume failed" });
    }
};
