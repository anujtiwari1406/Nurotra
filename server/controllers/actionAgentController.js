const actionAgentService = require("../services/actionAgentService");

/**
 * POST /api/agent/action
 * Executes the Action Agent on a specified workspace file.
 */
exports.runActionAgent = async (req, res) => {
    try {
        const userId = req.user._id;
        const { workspaceFileId, instructions } = req.body;

        if (!workspaceFileId) {
            return res.status(400).json({ success: false, message: "workspaceFileId is required." });
        }

        console.log(`[ActionAgentController] Running for user ${userId} on file ${workspaceFileId}`);

        const result = await actionAgentService.executeActionAgent(userId, workspaceFileId, instructions);

        res.json(result);
    } catch (error) {
        console.error("[ActionAgentController] Error executing agent:", error);
        res.status(500).json({ 
            success: false, 
            message: "Failed to execute Action Agent", 
            error: error.message 
        });
    }
};
