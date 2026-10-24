import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Inbox } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { API_BASE_URL } from '../../config';
import '../../styles/digest_notification.css';

const SLOT_META = {
    1: { emoji: '☀️', label: 'Morning Digest',   gradient: 'linear-gradient(135deg, #f59e0b, #d97706)' },
    2: { emoji: '⛅', label: 'Afternoon Digest', gradient: 'linear-gradient(135deg, #6366f1, #8b5cf6)' },
    3: { emoji: '🌙', label: 'Evening Digest',   gradient: 'linear-gradient(135deg, #1e40af, #6366f1)' },
};

// Public routes where digest notifications must never pop up
const PUBLIC_ROUTES = ['/', '/agents', '/collab', '/login', '/signup', '/verify-otp'];

const DigestToast = ({ digest, onDismiss, onViewAll }) => {
    const meta = SLOT_META[digest.slot] || SLOT_META[2];
    const [isExpanded, setIsExpanded] = useState(false);

    return (
        <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            className="digest-toast-card"
        >
            {/* Gradient header bar */}
            <div style={{
                height: '3px',
                background: meta.gradient
            }} />

            <div className="digest-toast-content">
                {/* Header */}
                <div className="digest-toast-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '1.2rem', lineHeight: 1 }}>{meta.emoji}</span>
                        <div>
                            <div style={{ fontWeight: '800', fontSize: '0.85rem', color: '#f3f4f6', letterSpacing: '0.02em' }}>
                                {meta.label}
                            </div>
                            <div style={{ fontSize: '0.65rem', color: '#9ca3af', marginTop: '1px' }}>
                                Nurotra · {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </div>
                        </div>
                    </div>
                    <button
                        onClick={onDismiss}
                        className="digest-toast-close-btn"
                        aria-label="Dismiss digest"
                        title="Dismiss"
                    >×</button>
                </div>

                {/* Stats row */}
                <div className="digest-stats-row">
                    {[
                        { val: digest.realCount || 0, label: 'Important', color: '#ef4444' },
                        { val: digest.filteredCount || 0, label: 'Filtered', color: '#9ca3af' },
                        { val: (digest.realCount || 0) + (digest.filteredCount || 0), label: 'Total', color: '#60a5fa' },
                    ].map(({ val, label, color }) => (
                        <div key={label} className="digest-stat-box">
                            <div style={{ fontSize: '1.05rem', fontWeight: '800', color }}>{val}</div>
                            <div style={{ fontSize: '0.6rem', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{label}</div>
                        </div>
                    ))}
                </div>

                {/* AI Summary */}
                {digest.summaryText && (
                    <p style={{
                        margin: '0 0 12px', fontSize: '0.78rem', color: '#94a3b8',
                        lineHeight: 1.55, fontStyle: 'italic', wordBreak: 'break-word'
                    }}>
                        {digest.summaryText}
                    </p>
                )}

                {/* Top emails (expandable) */}
                {digest.topEmails && digest.topEmails.length > 0 && (
                    <div>
                        <button
                            onClick={() => setIsExpanded(!isExpanded)}
                            style={{
                                background: 'none', border: 'none', color: '#a78bfa',
                                fontSize: '0.72rem', fontWeight: '700', cursor: 'pointer',
                                padding: '4px 0', display: 'flex', alignItems: 'center', gap: '4px'
                            }}
                        >
                            {isExpanded ? '▲' : '▼'} {isExpanded ? 'Hide' : 'Show'} key emails ({digest.topEmails.length})
                        </button>

                        <AnimatePresence>
                            {isExpanded && (
                                <motion.div
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    style={{ overflow: 'hidden' }}
                                >
                                    <div className="digest-emails-scroll">
                                        {digest.topEmails.map((e, i) => (
                                            <div key={i} style={{
                                                padding: '8px 10px', marginBottom: '6px',
                                                borderRadius: '8px', background: 'rgba(255,255,255,0.03)',
                                                border: '1px solid rgba(255,255,255,0.06)'
                                            }}>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                                                    <span style={{ fontSize: '0.75rem', fontWeight: '700', color: '#e5e7eb', wordBreak: 'break-word' }}>{e.sender}</span>
                                                    {e.urgency === 'high' && (
                                                        <span style={{
                                                            fontSize: '0.58rem', fontWeight: '800', color: '#ef4444',
                                                            background: 'rgba(239,68,68,0.12)', padding: '1px 6px',
                                                            borderRadius: '20px', border: '1px solid rgba(239,68,68,0.3)',
                                                            flexShrink: 0
                                                        }}>HIGH</span>
                                                    )}
                                                </div>
                                                <div style={{ fontSize: '0.72rem', color: '#9ca3af', marginTop: '2px', wordBreak: 'break-word' }}>{e.subject}</div>
                                                {e.summary && (
                                                    <div style={{ fontSize: '0.68rem', color: '#6b7280', marginTop: '3px', fontStyle: 'italic', wordBreak: 'break-word' }}>
                                                        {e.summary}
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                )}

                {/* Action buttons */}
                <div className="digest-actions-row">
                    <button
                        onClick={onViewAll}
                        className="digest-primary-btn"
                    >
                        <Inbox size={14} /> Open Smart Inbox
                    </button>
                    <button
                        onClick={onDismiss}
                        className="digest-dismiss-btn"
                    >
                        Dismiss
                    </button>
                </div>
            </div>
        </motion.div>
    );
};

// --- FollowUpToast Component ---
const FollowUpToast = ({ alert, onDismiss, onReview }) => {
    return (
        <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            className="digest-toast-card followup-toast-card"
        >
            <div style={{ height: '3px', background: 'linear-gradient(135deg, #f59e0b, #d97706)' }} />
            <div className="digest-toast-content">
                <div className="digest-toast-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '1.2rem', lineHeight: 1 }}>⏰</span>
                        <div>
                            <div style={{ fontWeight: '800', fontSize: '0.85rem', color: '#f59e0b', letterSpacing: '0.02em' }}>
                                Follow-Up Alert
                            </div>
                            <div style={{ fontSize: '0.65rem', color: '#9ca3af', marginTop: '1px' }}>
                                Waiting on {alert.recipient}
                            </div>
                        </div>
                    </div>
                    <button
                        onClick={onDismiss}
                        className="digest-toast-close-btn"
                        aria-label="Dismiss alert"
                        title="Dismiss"
                    >×</button>
                </div>

                <div style={{ fontSize: '0.8rem', color: '#e5e7eb', marginBottom: '8px', lineHeight: 1.5, wordBreak: 'break-word' }}>
                    It's been 24 hours without a reply regarding:
                    <div style={{ color: '#9ca3af', fontStyle: 'italic', marginTop: '4px', wordBreak: 'break-word' }}>"{alert.subject}"</div>
                </div>

                <div style={{ fontSize: '0.75rem', color: '#60a5fa', marginBottom: '14px' }}>
                    I've drafted a follow-up for you in the chat!
                </div>

                <div className="digest-actions-row">
                    <button
                        onClick={onReview || onDismiss}
                        className="digest-primary-btn"
                        style={{
                            background: 'linear-gradient(135deg, rgba(245,158,11,0.25), rgba(217,119,6,0.25))',
                            borderColor: 'rgba(245,158,11,0.4)',
                            color: '#fcd34d'
                        }}
                    >
                        Review Draft in Chat
                    </button>
                    <button
                        onClick={onDismiss}
                        className="digest-dismiss-btn"
                    >
                        Dismiss
                    </button>
                </div>
            </div>
        </motion.div>
    );
};

/**
 * DigestNotification — Global notification manager.
 * Listens for socket 'email_digest' events and loads missed digests from the API.
 * Suppresses itself on public/marketing landing pages (e.g. /).
 * Responsively formats for phone and desktop screens.
 */
const DigestNotification = ({ onOpenInbox }) => {
    const { user } = useAuth();
    const { socket } = useSocket();
    const location = useLocation();
    const navigate = useNavigate();
    const [queue, setQueue] = useState([]); // Array of digest payloads to show

    // Do NOT display on the main landing page or public routes
    const isPublicPage = PUBLIC_ROUTES.includes(location.pathname);

    const handleOpenInbox = useCallback(() => {
        if (onOpenInbox) {
            onOpenInbox();
        } else {
            navigate('/app?openInbox=true');
            window.dispatchEvent(new CustomEvent('open_smart_inbox'));
        }
    }, [onOpenInbox, navigate]);

    const dismissDigest = useCallback((id) => {
        setQueue(prev => prev.filter(d => (d.digestId || d.draftId || d._id) !== id));

        // Mark as seen in DB (non-blocking) for digests (drafts don't use this route)
        if (user?.token && id && !id.toString().includes('draft')) {
            axios.post(`${API_BASE_URL}/api/communication/inbox/digest/${id}/seen`, {}, {
                headers: { Authorization: `Bearer ${user.token}` }
            }).catch(() => {});
        }
    }, [user?.token]);

    // Listen for live socket digests
    useEffect(() => {
        if (!socket) return;

        const handleDigest = (data) => {
            console.log('[DigestNotification] Received live digest:', data.slotLabel);
            setQueue(prev => {
                if (prev.find(d => d.digestId === data.digestId)) return prev;
                return [...prev, { ...data, type: 'digest' }];
            });
        };

        const handleFollowUp = (data) => {
            console.log('[DigestNotification] Received follow-up alert:', data.recipient);
            setQueue(prev => {
                if (prev.find(d => d.draftId === data.draftId)) return prev;
                return [...prev, { ...data, type: 'followup' }];
            });
        };

        socket.on('email_digest', handleDigest);
        socket.on('followup_alert', handleFollowUp);
        return () => {
            socket.off('email_digest', handleDigest);
            socket.off('followup_alert', handleFollowUp);
        };
    }, [socket]);

    // On login: load missed digests from API only when user is inside the app
    useEffect(() => {
        if (!user?.token || isPublicPage) return;

        const loadMissedDigests = async () => {
            try {
                const res = await axios.get(`${API_BASE_URL}/api/communication/inbox/digest`, {
                    params: { limit: 5 },
                    headers: { Authorization: `Bearer ${user.token}` }
                });

                const missed = (res.data.digests || [])
                    .filter(d => !d.isSeenByUser && d.realEmailCount > 0)
                    .slice(0, 2); // Max 2 missed digests to avoid flooding

                if (missed.length > 0) {
                    setQueue(missed.map(d => ({
                        type: 'digest',
                        digestId: d._id,
                        slot: d.digestSlot,
                        slotLabel: ['', 'Morning', 'Afternoon', 'Evening'][d.digestSlot] || 'Digest',
                        realCount: d.realEmailCount,
                        filteredCount: d.filteredCount,
                        summaryText: d.summaryText,
                        topEmails: d.topEmails || []
                    })));
                }
            } catch (err) {
                // Non-fatal
            }
        };

        // Delay by 2.5s after entering the app so UI settles first
        const timer = setTimeout(loadMissedDigests, 2500);
        return () => clearTimeout(timer);
    }, [user?.token, isPublicPage]);

    // Never render on public landing pages or if no items are in queue
    if (isPublicPage || queue.length === 0) return null;

    return (
        <div className="digest-notifications-host">
            <AnimatePresence>
                {queue.map((item) => {
                    if (item.type === 'followup') {
                        return (
                            <FollowUpToast
                                key={item.draftId}
                                alert={item}
                                onDismiss={() => dismissDigest(item.draftId)}
                                onReview={() => {
                                    dismissDigest(item.draftId);
                                    handleOpenInbox();
                                }}
                            />
                        );
                    }
                    return (
                        <DigestToast
                            key={item.digestId || item._id}
                            digest={item}
                            onDismiss={() => dismissDigest(item.digestId || item._id)}
                            onViewAll={() => {
                                dismissDigest(item.digestId || item._id);
                                handleOpenInbox();
                            }}
                        />
                    );
                })}
            </AnimatePresence>
        </div>
    );
};

export default DigestNotification;
