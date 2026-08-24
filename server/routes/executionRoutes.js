const express = require('express');
const router = express.Router();
const executionController = require('../controllers/executionController');
const { protect } = require('../middleware/authMiddleware');

router.get('/status/:chatId', protect, executionController.getExecutionStatus);
router.post('/resume/:chatId', protect, executionController.resumeExecution);

module.exports = router;
