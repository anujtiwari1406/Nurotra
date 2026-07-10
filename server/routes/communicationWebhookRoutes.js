const express = require('express');
const router = express.Router();
const ActionWorkflow = require('../models/ActionWorkflow');
const User = require('../models/User');
const { Queue } = require('bullmq');

// Webhook for receiving asynchronous interventions from Slack or Twilio
router.post('/webhook/:channel', async (req, res) => {
    try {
        const { channel } = req.params;
        const payload = req.body;

        let messageText = '';
        let senderId = '';

        if (channel === 'twilio') {
            messageText = payload.Body;
            senderId = payload.From; // e.g., 'whatsapp:+123456789'
        } else if (channel === 'slack') {
            console.log('[Webhook] Slack Payload:', payload);
            // Handle Slack event subscription challenge
            if (payload.type === 'url_verification') {
                return res.status(200).send(payload.challenge);
            }
            if (payload.event && payload.event.type === 'message' && !payload.event.bot_id) {
                messageText = payload.event.text;
                senderId = payload.event.user; // This is the Slack member ID e.g. U12345
            }
        }

        if (!messageText) return res.status(200).send('OK');

        // --- MULTI-TENANT: Find the Nurotra user who has this Slack ID connected ---
        let targetUserId = null;

        if (channel === 'slack' && senderId) {
            const matchedUser = await User.findOne({ slackUserId: senderId }).select('_id');
            if (matchedUser) {
                targetUserId = matchedUser._id;
                console.log(`[Webhook] Matched Slack user ${senderId} to Nurotra user ${targetUserId}`);
            } else {
                console.log(`[Webhook] No Nurotra user found with slackUserId: ${senderId}. Ignoring message.`);
                return res.status(200).send('OK');
            }
        }

        // Find the intervention workflow belonging specifically to this user
        const wfQuery = { status: 'intervention' };
        if (targetUserId) wfQuery.userId = targetUserId;

        const wf = await ActionWorkflow.findOne(wfQuery).sort({ startTime: -1 });

        if (!wf) {
            console.log(`[Webhook] No active intervention workflow found for user ${targetUserId}.`);
            return res.status(200).send('OK');
        }

        console.log(`[Webhook] Received user intervention reply via ${channel}: ${messageText}`);

        // Update the active step with the user's inferred value
        const activeStep = wf.steps.find(s => s.status === 'intervention' || s.status === 'running');
        if (activeStep) {
            if (!activeStep.resultData) activeStep.resultData = {};
            activeStep.resultData.interventionResponse = messageText;
            
            // Push structured resolution
            activeStep.missingData.push({
                field: 'RemoteUserResponse',
                criticality: 'critical',
                inferredValue: messageText
            });
            activeStep.status = 'running';
        }

        wf.status = 'running';
        wf.activeMicroLog = `Remote intervention received via ${channel}. Resuming...`;
        await wf.save();

        // Dispatch back to BullMQ to resume the browser loop
        const connection = { host: process.env.REDIS_HOST || '127.0.0.1', port: process.env.REDIS_PORT || 6379, password: process.env.REDIS_PASSWORD || undefined, tls: process.env.REDIS_HOST && process.env.REDIS_HOST.includes('upstash.io') ? {} : undefined };
        const actionQueue = new Queue('action-workflow-queue', { connection });
        
        await actionQueue.add('execute-workflow', {
            workflowId: wf._id,
            userId: wf.userId,
            context: { isResumed: true },
            workflowData: {
                title: wf.title,
                actions: wf.steps
            }
        });

        res.status(200).send('OK');
    } catch (error) {
        console.error('[Webhook] Error handling incoming webhook:', error);
        res.status(500).send('Internal Server Error');
    }
});

module.exports = router;
