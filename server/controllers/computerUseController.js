const computerUseService = require("../services/computerUseService");

/**
 * POST /api/agent/computer-use
 */
exports.runComputerUse = async (req, res) => {
    try {
        const { command, sessionId, mode } = req.body;

        if (!command || !sessionId) {
            return res.status(400).json({ success: false, message: "command and sessionId are required." });
        }

        // We run it asynchronously so we can return success immediately 
        // to the HTTP request and rely on Socket.io for the rest.
        // Or we wait. Waiting is fine since timeout is high, but streaming is better.
        
        // We'll return an initial okay, then execute in background.
        res.json({ success: true, message: "Computer use session initiated.", sessionId });

        // Background execution
        computerUseService.executeComputerUse(sessionId, command, mode || 'supervised').catch(err => {
            console.error(`[ComputerUse] Unhandled background error:`, err);
        });

    } catch (error) {
        console.error("[ComputerUseController] Error:", error);
        res.status(500).json({ 
            success: false, 
            message: "Failed to start Computer Use", 
            error: error.message 
        });
    }
};
