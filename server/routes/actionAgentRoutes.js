const express = require("express");
const router = express.Router();
const actionAgentController = require("../controllers/actionAgentController");
const computerUseController = require("../controllers/computerUseController");
const { protect } = require("../middleware/authMiddleware");

// /api/agent/action
router.post("/action", protect, actionAgentController.runActionAgent);

// /api/agent/computer-use
router.post("/computer-use", protect, computerUseController.runComputerUse);

module.exports = router;
