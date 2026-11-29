const express = require('express');
const router = express.Router();
const timeAgentController = require('../controllers/timeAgentController');
const { protect } = require('../middleware/authMiddleware');

/**
 * Time Agent Planning
 * Route: POST /api/time-agent/plan
 */
router.post('/plan', protect, timeAgentController.planTask);

/**
 * Time Agent Tasks
 * Route: GET /api/time-agent/tasks
 */
router.get('/tasks', protect, timeAgentController.getTasks);

/**
 * Time Agent Resume Task
 * Route: POST /api/time-agent/resume
 */
router.post('/resume', protect, timeAgentController.resumeTask);

/**
 * Time Agent Consent Endpoint (Public)
 * Route: GET /api/time-agent/consent/:taskId
 */
router.get('/consent/:taskId', timeAgentController.handleConsent);
router.get('/consent/:taskId/modify', timeAgentController.showModifyForm);
router.post('/consent/:taskId/save', timeAgentController.saveModifiedTask);
router.post('/consent/:taskId/force-send', timeAgentController.forceSendConsent);

module.exports = router;
