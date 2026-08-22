const express = require("express");
const router = express.Router();
const adminController = require("../controllers/adminController");
const { protect, admin } = require("../middleware/authMiddleware");

router.use(protect);
router.use(admin);

// ── SECTION A: Legacy Handlers (preserved) ──
router.get("/stats", adminController.getDashboardStats);
router.get("/users", adminController.getAdminUsers);
router.patch("/users/:userId", adminController.updateUser);
router.get("/users/:userId/timeline", adminController.getUserTimeline);
router.post("/users/:userId/notes", adminController.addAdminNote);
router.post("/bulk-action", adminController.triggerBulkAction);

// ── SECTION B: New Analytics & Monitoring Handlers ──

// Evidence / Snapshot
router.get("/analytics/evidence", adminController.getEvidenceSnapshot);

// Users & Activation
router.get("/analytics/users", adminController.getNurotraUsers);
router.get("/analytics/users/:userId", adminController.getUserDetail);
router.get("/analytics/funnel", adminController.getLifecycleFunnel);
router.get("/analytics/retention", adminController.getRetentionMatrix);
router.get("/analytics/cohorts", adminController.getCohorts);
router.get("/analytics/dau", adminController.getDauSeries);
router.get("/analytics/active-users", adminController.getActiveUsers);
router.get("/analytics/engagement", adminController.getEngagement);
router.get("/analytics/user-types", adminController.getUserTypes);

// Organizations
router.get("/analytics/organizations", adminController.getOrganizations);

// Outcomes
router.get("/analytics/outcomes", adminController.getOutcomes);

// Phase 3: Multi-Agent & Features
router.get("/analytics/multi-agent", adminController.getMultiAgentCoordination);
router.get("/analytics/features", adminController.getFeatureStats);

// Sessions
router.get("/analytics/sessions", adminController.getSessions);
router.get("/analytics/sessions/stats", adminController.getSessionStats);
router.get("/analytics/sessions/:sessionId", adminController.getSessionDetail);

// Commands
router.get("/analytics/commands", adminController.getCommands);
router.get("/analytics/commands/stats", adminController.getCommandStats);
router.get("/analytics/commands/:commandId", adminController.getCommandDetail);

// Workflows / Execution
router.get("/analytics/workflows", adminController.getWorkflows);
router.get("/analytics/workflows/stats", adminController.getWorkflowStats);

// Agents & Features
router.get("/analytics/agents/stats", adminController.getAgentStats);

// Time Saved
router.get("/analytics/time-saved", adminController.getTimeSavedRollup);

// Feedback & Errors
router.get("/analytics/feedback", adminController.getFeedbackList);
router.get("/analytics/feedback/stats", adminController.getFeedbackStats);
router.get("/analytics/errors/stats", adminController.getErrorStats);

// Per-User Extended Timeline
router.get("/analytics/users/:userId/timeline", adminController.getUserActivityTimeline);

module.exports = router;
