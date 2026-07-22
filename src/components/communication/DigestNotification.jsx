import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { API_BASE_URL } from '../../config';

const SLOT_META = {
    1: { emoji: '☀️', label: 'Morning Digest',   gradient: 'linear-gradient(135deg, #f59e0b, #d97706)' },
    2: { emoji: '⛅', label: 'Afternoon Digest', gradient: 'linear-gradient(135deg, #6366f1, #8b5cf6)' },
    3: { emoji: '🌙', label: 'Evening Digest',   gradient: 'linear-gradient(135deg, #1e40af, #6366f1)' },
};

const DigestToast = ({ digest, onDismiss, onViewAll }) => {
    const meta = SLOT_META[digest.slot] || SLOT_META[2];
    const [isExpanded, setIsExpanded] = useState(false);

    return (
        <motion.div
            initial={{ opacity: 0, x: 60, scale: 0.95 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 60, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            style={{
                width: '360px',
                background: 'rgba(12,12,20,0.97)',
                backdropFilter: 'blur(20px)',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: '16px',
                overflow: 'hidden',
                boxShadow: '0 20px 60px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.05)',
                pointerEvents: 'all'
            }}
        >
            {/* Gradient header bar */}
            <div style={{
                height: '3px',
                background: meta.gradient
            }} />

            <div style={{ padding: '16px 18px' }}>
                {/* Header */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '1.2rem' }}>{meta.emoji}</span>
                        <div>
                            <div style={{ fontWeight: '800', fontSize: '0.85rem', color: '#f3f4f6', letterSpacing: '0.02em' }}>
                                {meta.label}
                            </div>
                            <div style={{ fontSize: '0.65rem', color: '#6b7280', marginTop: '1px' }}>
                                Nurotra · {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </div>
                        </div>
                    </div>
                    <button
                        onClick={onDismiss}
                        style={{
                            background: 'none', border: 'none', color: '#4b5563',
                            fontSize: '1.1rem', cursor: 'pointer', padding: '2px 6px',
                            lineHeight: 1, borderRadius: '4px'
                        }}
                    >×</button>
                </div>

                {/* Stats row */}
                <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                    {[
                        { val: digest.realCount || 0,    label: 'Important', color: '#ef4444' },
                        { val: digest.filteredCount || 0, label: 'Filtered',  color: '#6b7280' },
                        { val: (digest.realCount || 0) + (digest.filteredCount || 0), label: 'Total', color: '#60a5fa' },
                    ].map(({ val, label, color }) => (
                        <div key={label} style={{
                            flex: 1, textAlign: 'center', padding: '8px 4px',
                            background: 'rgba(255,255,255,0.03)', borderRadius: '8px',
                            border: '1px solid rgba(255,255,255,0.06)'
                        }}>
                            <div style={{ fontSize: '1.1rem', fontWeight: '800', color }}>{val}</div>
                            <div style={{ fontSize: '0.6rem', color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{label}</div>
                        </div>
                    ))}
                </div>

                {/* AI Summary */}
                {digest.summaryText && (
                    <p style={{
                        margin: '0 0 12px', fontSize: '0.78rem', color: '#94a3b8',
                        lineHeight: 1.6, fontStyle: 'italic'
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
                                padding: '0', display: 'flex', alignItems: 'center', gap: '4px'
                            }}
                        >
                            {isExpanded ? '▲' : '▼'} {isExpanded ? 'Hide' : 'Show'} key emails
                        </button>

                        <AnimatePresence>
                            {isExpanded && (
                                <motion.div
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    style={{ overflow: 'hidden', marginTop: '8px' }}
                                >
                                    {digest.topEmails.map((e, i) => (
                                        <div key={i} style={{
                                            padding: '8px 10px', marginBottom: '4px',
                                            borderRadius: '8px', background: 'rgba(255,255,255,0.03)',
                                            border: '1px solid rgba(255,255,255,0.06)'
                                        }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                <span style={{ fontSize: '0.78rem', fontWeight: '700', color: '#e5e7eb' }}>{e.sender}</span>
                                                {e.urgency === 'high' && (
                                                    <span style={{
                                                        fontSize: '0.6rem', fontWeight: '800', color: '#ef4444',
                                                        background: 'rgba(239,68,68,0.12)', padding: '1px 6px',
                                                        borderRadius: '20px', border: '1px solid rgba(239,68,68,0.3)'
                                                    }}>HIGH</span>
                                                )}
                                            </div>
                                            <div style={{ fontSize: '0.72rem', color: '#6b7280', marginTop: '2px' }}>{e.subject}</div>
                                            {e.summary && (
                                                <div style={{ fontSize: '0.68rem', color: '#4b5563', marginTop: '3px', fontStyle: 'italic' }}>
                                                    {e.summary}
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                )}

                {/* Action buttons */}
                <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
                    <button
                        onClick={onViewAll}
                        style={{
                            flex: 1, padding: '8px 0', borderRadius: '8px',
                            background: 'linear-gradient(135deg, rgba(167,139,250,0.2), rgba(99,102,241,0.2))',
                            border: '1px solid rgba(167,139,250,0.3)', color: '#c4b5fd',
                            fontSize: '0.75rem', fontWeight: '700', cursor: 'pointer'
                        }}
                    >
                        Open Smart Inbox
                    </button>
                    <button
                        onClick={onDismiss}
                        style={{
                            padding: '8px 16px', borderRadius: '8px',
                            background: 'transparent', border: '1px solid rgba(255,255,255,0.08)',
                            color: '#6b7280', fontSize: '0.75rem', fontWeight: '600', cursor: 'pointer'
                        }}
                    >
                        Dismiss
                    </button>
                </div>
            </div>
        </motion.div>
    );
};

// --- FollowUpToast Component ---
const FollowUpToast = ({ alert, onDismiss }) => {
    return (
        <motion.div
            initial={{ opacity: 0, x: 60, scale: 0.95 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 60, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            style={{
                width: '360px',
                background: 'rgba(12,12,20,0.97)',
                backdropFilter: 'blur(20px)',
                border: '1px solid rgba(245,158,11,0.3)',
                borderRadius: '16px',
                overflow: 'hidden',
                boxShadow: '0 20px 60px rgba(0,0,0,0.5), 0 0 0 1px rgba(245,158,11,0.1)',
                pointerEvents: 'all'
            }}
        >
            <div style={{ height: '3px', background: 'linear-gradient(135deg, #f59e0b, #d97706)' }} />
            <div style={{ padding: '16px 18px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '1.2rem' }}>⏰</span>
                        <div>
                            <div style={{ fontWeight: '800', fontSize: '0.85rem', color: '#f59e0b', letterSpacing: '0.02em' }}>
                                Follow-Up Alert
                            </div>
                            <div style={{ fontSize: '0.65rem', color: '#6b7280', marginTop: '1px' }}>
                                Waiting on {alert.recipient}
                            </div>
                        </div>
                    </div>
                    <button
                        onClick={onDismiss}
                        style={{
                            background: 'none', border: 'none', color: '#4b5563',
                            fontSize: '1.1rem', cursor: 'pointer', padding: '2px 6px',
                            lineHeight: 1, borderRadius: '4px'
                        }}
                    >×</button>
                </div>

                <div style={{ fontSize: '0.8rem', color: '#e5e7eb', marginBottom: '8px', lineHeight: 1.5 }}>
                    It's been 24 hours without a reply regarding:
                    <div style={{ color: '#9ca3af', fontStyle: 'italic', marginTop: '4px' }}>"{alert.subject}"</div>
                </div>

                <div style={{ fontSize: '0.75rem', color: '#60a5fa', marginBottom: '14px' }}>
                    I've drafted a follow-up for you in the chat!
                </div>

                <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                        onClick={onDismiss} // For now, just dismiss. Orchestrator chat has the real draft
                        style={{
                            flex: 1, padding: '8px 0', borderRadius: '8px',
                            background: 'linear-gradient(135deg, rgba(245,158,11,0.2), rgba(217,119,6,0.2))',
                            border: '1px solid rgba(245,158,11,0.3)', color: '#fcd34d',
                            fontSize: '0.75rem', fontWeight: '700', cursor: 'pointer'
                        }}
                    >
                        Review Draft in Chat
                    </button>
                </div>
            </div>
        </motion.div>
    );
};

/**
 * DigestNotification — Global notification manager.
 * Mount once in App.jsx. Listens for socket 'email_digest' events.
 * Also loads missed digests from the API on mount.
 */
const DigestNotification = ({ onOpenInbox }) => {
    const { user } = useAuth();
    const { socket } = useSocket();
    const [queue, setQueue] = useState([]); // Array of digest payloads to show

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
                // Avoid duplicates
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

    // On login: load missed digests from API
    useEffect(() => {
        if (!user?.token) return;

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

        // Delay by 3s after login so app settles first
        const timer = setTimeout(loadMissedDigests, 3000);
        return () => clearTimeout(timer);
    }, [user?.token]);

    if (queue.length === 0) return null;

    return (
        <div style={{
            position: 'fixed', bottom: '24px', right: '24px',
            zIndex: 99999, display: 'flex', flexDirection: 'column-reverse', gap: '12px',
            pointerEvents: 'none', maxHeight: '100vh', overflowY: 'auto', padding: '10px'
        }}>
            <AnimatePresence>
                {queue.map((item) => {
                    if (item.type === 'followup') {
                        return (
                            <FollowUpToast
                                key={item.draftId}
                                alert={item}
                                onDismiss={() => dismissDigest(item.draftId)}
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
                                if (onOpenInbox) onOpenInbox();
                            }}
                        />
                    );
                })}
            </AnimatePresence>
        </div>
    );
};

export default DigestNotification;
