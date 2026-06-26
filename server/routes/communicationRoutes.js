const express = require("express");
const router = express.Router();
const commController = require("../controllers/communicationController");
const { protect } = require("../middleware/authMiddleware");

/**
 * Communication Agent Routes
 * Base: /api/communication
 */

// Main conversational endpoint — all capabilities through chat
router.post("/chat", protect, commController.chat);

// Contacts management
router.get("/contacts", protect, commController.getContacts);

// Message history
router.get("/history", protect, commController.getHistory);

// Meetings Lifecycle
router.get("/meetings", protect, commController.getMeetings);
router.post("/meetings/sync", protect, commController.syncMeetings);

// Bulk Campaigns
router.get("/campaigns", protect, commController.getCampaigns);
router.get("/campaigns/:id", protect, commController.getCampaignDetail);

// Automation rules
router.get("/rules", protect, commController.getRules);

// Webhook endpoint for all platforms
router.post("/webhook/:platform", commController.handleWebhook);

// ─── Email Triage / Smart Inbox ──────────────────────────────────────────────
// GET  /api/communication/inbox           — list stored emails (paginated, filterable by category)
router.get("/inbox", protect, commController.getInbox);

// GET  /api/communication/inbox/digest    — list digest history (for missed digests on login)
router.get("/inbox/digest", protect, commController.getDigestHistory);

// POST /api/communication/inbox/scrape   — manually trigger a Gmail scrape (for testing)
router.post("/inbox/scrape", protect, commController.triggerManualScrape);

// POST /api/communication/inbox/digest/test — fire a test digest right now
router.post("/inbox/digest/test", protect, commController.triggerTestDigest);

// POST /api/communication/inbox/:id/read — mark email as read
router.post("/inbox/:id/read", protect, commController.markEmailRead);

// POST /api/communication/inbox/:id/archive — archive email
router.post("/inbox/:id/archive", protect, commController.archiveEmail);

// POST /api/communication/inbox/digest/:id/seen — mark digest as seen
router.post("/inbox/digest/:id/seen", protect, commController.markDigestSeen);

// POST /api/communication/inbox/:id/draft — generate draft reply
router.post("/inbox/:id/draft", protect, commController.generateDraft);

// POST /api/communication/inbox/:id/send — send approved draft reply
router.post("/inbox/:id/send", protect, commController.sendDraftReply);

module.exports = router;
