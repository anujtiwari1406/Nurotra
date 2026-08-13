const CommunicationAdapter = require("../CommunicationAdapter");
const webpush = require("web-push");
const PushSubscription = require("../../../models/PushSubscription");

class WebPushAdapter extends CommunicationAdapter {
    constructor() {
        super();
        this._initVapid();
    }

    _initVapid() {
        if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
            webpush.setVapidDetails(
                process.env.VAPID_SUBJECT || 'mailto:support@nurotra.com',
                process.env.VAPID_PUBLIC_KEY,
                process.env.VAPID_PRIVATE_KEY
            );
        }
    }

    /**
     * Send a Web Push Notification to all active subscriptions of a user.
     * @param {string} userId - User ID
     * @param {Object} data - Notification payload: { title, body, icon, url, type, taskId, chatId }
     */
    async sendMessage(userId, data) {
        this._initVapid();

        if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
            console.warn("[WebPushAdapter] VAPID keys missing in environment. Cannot send Web Push.");
            return { success: false, error: "VAPID keys not configured" };
        }

        const subscriptions = await PushSubscription.find({ userId });
        if (!subscriptions || subscriptions.length === 0) {
            console.log(`[WebPushAdapter] No active push subscriptions found for user ${userId}`);
            return { success: true, deliveredCount: 0 };
        }

        const payload = JSON.stringify({
            title: data.title || data.subject || "Nurotra Alert",
            body: data.body || "You have a new update from Nurotra.",
            icon: data.icon || "/nurotra-icon.png",
            badge: data.badge || "/nurotra-badge.png",
            data: {
                url: data.url || data.actionUrl || "/",
                type: data.type || "notification",
                taskId: data.taskId || null,
                chatId: data.chatId || null,
                timestamp: Date.now()
            }
        });

        let deliveredCount = 0;
        const sendPromises = subscriptions.map(async (sub) => {
            const pushSubscription = {
                endpoint: sub.endpoint,
                keys: {
                    p256dh: sub.keys.p256dh,
                    auth: sub.keys.auth
                }
            };

            try {
                await webpush.sendNotification(pushSubscription, payload);
                deliveredCount++;
            } catch (err) {
                console.error(`[WebPushAdapter] Failed to send push to endpoint ${sub.endpoint.slice(0, 30)}...: ${err.message}`);
                // If subscription expired or revoked (404 / 410), delete it
                if (err.statusCode === 404 || err.statusCode === 410) {
                    console.log(`[WebPushAdapter] Deleting expired subscription ${sub._id}`);
                    await PushSubscription.findByIdAndDelete(sub._id);
                }
            }
        });

        await Promise.all(sendPromises);

        console.log(`[WebPushAdapter] Successfully delivered ${deliveredCount}/${subscriptions.length} push notifications for user ${userId}`);
        return {
            success: true,
            deliveredCount,
            totalCount: subscriptions.length
        };
    }
}

module.exports = WebPushAdapter;
