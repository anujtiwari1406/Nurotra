import axios from "axios";
import { API_BASE_URL } from "../config";

const BASE_URL = API_BASE_URL;

// Create a dedicated lightweight axios instance for analytics
// to avoid circular dependencies with apiService and prevent auth loop interference.
const analyticsApi = axios.create({
    baseURL: `${BASE_URL}/api`,
    timeout: 10000,
});

// Add token to headers if it exists
analyticsApi.interceptors.request.use((config) => {
    try {
        const userStr = localStorage.getItem("nurotra_user");
        if (userStr) {
            const user = JSON.parse(userStr);
            if (user?.token) {
                config.headers.Authorization = `Bearer ${user.token}`;
            }
        }
    } catch (e) {
        console.error("AnalyticsClient: Error parsing user", e);
    }
    return config;
});

const isDev = import.meta.env.DEV;

/**
 * Log a feature-level event to the backend (used for Feature Funnel and Engagement analytics).
 * @param {string} feature - The canonical feature name (must match Feedback.js FEATURE_NAMES enum)
 * @param {string} eventType - e.g., "feature_viewed", "feature_started"
 * @param {object} metadata - Optional additional data
 */
export const logFeatureEvent = async (feature, eventType, metadata = {}) => {
    try {
        if (!feature || !eventType) {
            if (isDev) console.warn("[AnalyticsClient] Missing feature or eventType", { feature, eventType });
            return;
        }

        // Fire and forget — never blocks UI thread
        analyticsApi.post('/analytics/log', {
            eventType,
            metadata: { ...metadata, feature }
        }).catch(err => {
            if (isDev) console.warn(`[AnalyticsClient] Failed to log ${eventType} for ${feature}`, err.message);
        });
    } catch (e) {
        if (isDev) console.warn(`[AnalyticsClient] Exception for ${feature}`, e.message);
    }
};
