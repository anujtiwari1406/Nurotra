const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/authMiddleware");
const { logEvent } = require("../utils/eventLogger");

/**
 * @desc    Log a frontend telemetry/activity event
 * @route   POST /api/analytics/log
 * @access  Private
 */
router.post("/log", protect, async (req, res) => {
    try {
        const { eventType, metadata } = req.body;
        
        if (!eventType) {
            return res.status(400).json({ success: false, error: "eventType is required" });
        }

        const finalMetadata = metadata || {};
        if (finalMetadata.feature && !finalMetadata.featureName) {
            finalMetadata.featureName = finalMetadata.feature;
        }

        // Call the central event logger
        await logEvent(req.user._id, eventType, finalMetadata);

        res.status(200).json({ success: true });
    } catch (error) {
        console.error("Error in /api/analytics/log:", error);
        res.status(500).json({ success: false, error: "Server Error" });
    }
});

module.exports = router;
