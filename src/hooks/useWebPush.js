import { useEffect, useState, useCallback, useRef } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../config';

function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding)
        .replace(/-/g, '+')
        .replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
        outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
}

function getAuthToken(userToken) {
    if (userToken) return userToken;
    try {
        const stored = localStorage.getItem('nurotra_user');
        if (stored) return JSON.parse(stored)?.token;
    } catch (_) {}
    return null;
}

export function useWebPush(userToken) {
    const [isSupported, setIsSupported] = useState(false);
    const [isSubscribed, setIsSubscribed] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    // Refs to avoid stale closures in callbacks
    const isSubscribedRef = useRef(false);
    const loadingRef = useRef(false);

    const setSubscribed = (val) => {
        isSubscribedRef.current = val;
        setIsSubscribed(val);
    };
    const setLoadingState = (val) => {
        loadingRef.current = val;
        setLoading(val);
    };

    // Check browser support once on mount
    useEffect(() => {
        if (
            typeof window !== 'undefined' &&
            'serviceWorker' in navigator &&
            'PushManager' in window
        ) {
            setIsSupported(true);
        }
    }, []);

    // On mount / user change: read actual browser subscription state
    useEffect(() => {
        if (!isSupported || !userToken) return;
        navigator.serviceWorker
            .register('/sw.js')
            .then((reg) => reg.pushManager.getSubscription())
            .then((sub) => setSubscribed(!!sub))
            .catch(() => setSubscribed(false));
    }, [isSupported, userToken]);

    const toggleSubscription = useCallback(async () => {
        const authToken = getAuthToken(userToken);
        if (!isSupported || !authToken || loadingRef.current) return;

        setLoadingState(true);
        setError(null);

        try {
            if (isSubscribedRef.current) {
                // ─── UNSUBSCRIBE ───
                const reg = await navigator.serviceWorker.register('/sw.js');
                const sub = await reg.pushManager.getSubscription();
                if (sub) {
                    await sub.unsubscribe();
                    try {
                        await axios.post(
                            `${API_BASE_URL}/api/notifications/unsubscribe`,
                            { endpoint: sub.endpoint },
                            { headers: { Authorization: `Bearer ${authToken}` } }
                        );
                    } catch (_) {}
                }
                setSubscribed(false);
                console.log('🔕 [WebPush] Unsubscribed.');
            } else {
                // ─── SUBSCRIBE ───
                const perm = await Notification.requestPermission();
                if (perm !== 'granted') {
                    console.warn('[WebPush] Permission denied.');
                    setLoadingState(false);
                    return;
                }

                // Get VAPID key
                const res = await axios.get(`${API_BASE_URL}/api/notifications/vapid-key`);
                if (!res.data.success || !res.data.publicKey) {
                    throw new Error('VAPID key unavailable from server');
                }
                const convertedKey = urlBase64ToUint8Array(res.data.publicKey);

                // Register SW (idempotent)
                const registration = await navigator.serviceWorker.register('/sw.js');
                await navigator.serviceWorker.ready;

                // Reuse existing subscription if valid, else create one
                let subscription = await registration.pushManager.getSubscription();

                if (!subscription) {
                    subscription = await registration.pushManager.subscribe({
                        userVisibleOnly: true,
                        applicationServerKey: convertedKey,
                    });
                }

                // Save to backend
                await axios.post(
                    `${API_BASE_URL}/api/notifications/subscribe`,
                    { subscription: subscription.toJSON() },
                    { headers: { Authorization: `Bearer ${authToken}` } }
                );

                setSubscribed(true);
                console.log('🔔 [WebPush] Subscribed!');
            }
        } catch (err) {
            console.error('[WebPush] Toggle error:', err.message);

            // If FCM push service error — old sub is stale. Clear and prompt user.
            if (err.message && err.message.toLowerCase().includes('push service error')) {
                setError('stale');
                // Force clear stale subscription silently so next click works
                try {
                    const regs = await navigator.serviceWorker.getRegistrations();
                    for (const r of regs) {
                        const s = await r.pushManager.getSubscription();
                        if (s) await s.unsubscribe();
                        await r.unregister();
                    }
                } catch (_) {}
                setSubscribed(false);
            } else {
                setError(err.message);
            }
        } finally {
            setLoadingState(false);
        }
    }, [isSupported, userToken]);

    return {
        isSupported,
        isSubscribed,
        loading,
        error,
        toggleSubscription,
        // backward compat
        subscribeUser: toggleSubscription,
        permission:
            typeof window !== 'undefined' && 'Notification' in window
                ? Notification.permission
                : 'default',
    };
}
