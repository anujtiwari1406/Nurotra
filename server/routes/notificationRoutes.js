const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/authMiddleware");
const PushSubscription = require("../models/PushSubscription");
const CommunicationFactory = require("../services/communication/CommunicationFactory");

// GET VAPID Public Key
router.get("/vapid-key", (req, res) => {
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    if (!publicKey) {
        return res.status(500).json({ success: false, error: "VAPID public key not configured on server" });
    }
    return res.json({ success: true, publicKey });
});

// POST Subscribe to Push Notifications
router.post("/subscribe", protect, async (req, res) => {
    try {
        const { subscription } = req.body;
        if (!subscription || !subscription.endpoint || !subscription.keys) {
            return res.status(400).json({ success: false, error: "Invalid subscription payload" });
        }

        const userAgent = req.headers["user-agent"] || "";

        // Upsert subscription
        const updatedSub = await PushSubscription.findOneAndUpdate(
            { endpoint: subscription.endpoint },
            {
                userId: req.user._id,
                endpoint: subscription.endpoint,
                keys: {
                    p256dh: subscription.keys.p256dh,
                    auth: subscription.keys.auth
                },
                userAgent
            },
            { upsert: true, new: true }
        );

        console.log(`[NotificationRoutes] Saved push subscription for user ${req.user._id}`);
        return res.json({ success: true, subscriptionId: updatedSub._id });
    } catch (err) {
        console.error("[NotificationRoutes] Subscribe error:", err);
        return res.status(500).json({ success: false, error: err.message });
    }
});

// POST Unsubscribe
router.post("/unsubscribe", protect, async (req, res) => {
    try {
        const { endpoint } = req.body;
        if (endpoint) {
            await PushSubscription.findOneAndDelete({ endpoint, userId: req.user._id });
        } else {
            await PushSubscription.deleteMany({ userId: req.user._id });
        }
        return res.json({ success: true });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message });
    }
});

// POST Send Test Push Notification
router.post("/test", protect, async (req, res) => {
    try {
        const webPushAdapter = CommunicationFactory.getService("webpush");
        const result = await webPushAdapter.sendMessage(req.user._id, {
            title: "⚡ Nurotra Test Push Notification",
            body: "Web Push Notifications are working perfectly on Nurotra!",
            url: "/dashboard"
        });
        return res.json(result);
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message });
    }
});

module.exports = router;
