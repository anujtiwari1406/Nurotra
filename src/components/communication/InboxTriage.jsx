import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config';

const CATEGORY_TABS = [
    { key: 'all',           label: 'All',           emoji: '📬' },
    { key: 'real',          label: 'Important',     emoji: '🔴' },
    { key: 'newsletter',    label: 'Newsletters',   emoji: '📰' },
    { key: 'notification',  label: 'Notifications', emoji: '🔔' },
    { key: 'promotional',   label: 'Promos',        emoji: '🏷️' },
];

const URGENCY_COLORS = {
    high:   { bg: 'rgba(239,68,68,0.15)',   border: 'rgba(239,68,68,0.4)',   text: '#ef4444',  label: '🔴 HIGH' },
    medium: { bg: 'rgba(245,158,11,0.12)',  border: 'rgba(245,158,11,0.35)', text: '#f59e0b',  label: '🟡 MED'  },
    low:    { bg: 'rgba(16,227,178,0.08)',  border: 'rgba(16,227,178,0.25)', text: '#10e3b2',  label: '🟢 LOW'  },
    none:   { bg: 'rgba(255,255,255,0.03)', border: 'rgba(255,255,255,0.08)', text: '#6b7280', label: '—'        },
};

const ACTION_CHIP = {
    reply:   { color: '#a78bfa', bg: 'rgba(167,139,250,0.12)', label: 'Reply' },
    review:  { color: '#60a5fa', bg: 'rgba(96,165,250,0.12)',  label: 'Review' },
    archive: { color: '#6b7280', bg: 'rgba(107,114,128,0.12)', label: 'Archive' },
    none:    { color: '#4b5563', bg: 'rgba(75,85,99,0.1)',     label: 'No action' },
};

// Avatar initials component
const Avatar = ({ name }) => {
    const initials = (name || '?').split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
    const hue = [...(name || 'X')].reduce((acc, c) => acc + c.charCodeAt(0), 0) % 360;
    return (
        <div style={{
            width: '40px', height: '40px', borderRadius: '50%', flexShrink: 0,
            background: `hsl(${hue}, 60%, 35%)`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '0.75rem', fontWeight: '800', color: '#fff', letterSpacing: '0.5px'
        }}>
            {initials}
        </div>
    );
};

const EmailCard = ({ email, onReply, onArchive, onRead }) => {
    const [isExpanded, setIsExpanded] = useState(false);
    const urgency = URGENCY_COLORS[email.classification?.urgency] || URGENCY_COLORS.none;
    const action = ACTION_CHIP[email.classification?.requiredAction] || ACTION_CHIP.none;
    const isReal = email.classification?.category === 'real';

    const handleClick = () => {
        setIsExpanded(!isExpanded);
        if (!email.isReadByUser) onRead(email._id);
    };

    return (
        <motion.div
            layout
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            style={{
                background: isReal
                    ? 'linear-gradient(135deg, rgba(255,255,255,0.04) 0%, rgba(167,139,250,0.03) 100%)'
                    : 'rgba(255,255,255,0.02)',
                border: isReal ? '1px solid rgba(167,139,250,0.15)' : '1px solid rgba(255,255,255,0.05)',
                borderRadius: '12px',
                padding: '14px 16px',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                opacity: email.isReadByUser ? 0.7 : 1
            }}
            whileHover={{ scale: 1.005, borderColor: 'rgba(167,139,250,0.3)' }}
            onClick={handleClick}
        >
            {/* Email header row */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <Avatar name={email.sender} />

                <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                        <span style={{
                            fontSize: '0.88rem', fontWeight: email.isReadByUser ? '500' : '700',
                            color: '#f3f4f6', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'
                        }}>
                            {email.sender || email.senderEmail}
                        </span>
                        <span style={{ fontSize: '0.7rem', color: '#6b7280', flexShrink: 0 }}>
                            {new Date(email.receivedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                    </div>
                    <div style={{
                        fontSize: '0.82rem', color: '#9ca3af',
                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: '2px'
                    }}>
                        {email.subject}
                    </div>
                </div>
            </div>

            {/* Badges row */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '10px', flexWrap: 'wrap' }}>
                {isReal && (
                    <span style={{
                        fontSize: '0.65rem', fontWeight: '800', padding: '2px 8px',
                        borderRadius: '20px', background: urgency.bg, color: urgency.text,
                        border: `1px solid ${urgency.border}`, letterSpacing: '0.04em'
                    }}>
                        {urgency.label}
                    </span>
                )}
                <span style={{
                    fontSize: '0.65rem', fontWeight: '600', padding: '2px 8px',
                    borderRadius: '20px', background: action.bg, color: action.color,
                    border: `1px solid ${action.color}33`
                }}>
                    {action.label}
                </span>
                {email.classification?.priority > 0 && (
                    <span style={{ fontSize: '0.62rem', color: '#6b7280' }}>
                        Priority: {email.classification.priority}/100
                    </span>
                )}
            </div>

            {/* AI Summary (always visible if real) */}
            {isReal && email.classification?.summary && (
                <p style={{
                    margin: '8px 0 0', fontSize: '0.78rem', color: '#94a3b8',
                    lineHeight: 1.5, fontStyle: 'italic'
                }}>
                    {email.classification.summary}
                </p>
            )}

            {/* Expanded snippet */}
            <AnimatePresence>
                {isExpanded && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        style={{ overflow: 'hidden' }}
                    >
                        <p style={{
                            margin: '10px 0 0', fontSize: '0.78rem', color: '#6b7280',
                            lineHeight: 1.6, borderTop: '1px solid rgba(255,255,255,0.05)',
                            paddingTop: '10px'
                        }}>
                            {email.snippet || 'No preview available.'}
                        </p>

                        {/* Action buttons */}
                        <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
                            {isReal && (
                                <button
                                    onClick={(e) => { e.stopPropagation(); onReply(email); }}
                                    style={{
                                        background: 'rgba(167,139,250,0.15)', border: '1px solid rgba(167,139,250,0.3)',
                                        color: '#a78bfa', borderRadius: '8px', padding: '5px 14px',
                                        fontSize: '0.75rem', fontWeight: '700', cursor: 'pointer'
                                    }}
                                >
                                    ↩ Reply
                                </button>
                            )}
                            <button
                                onClick={(e) => { e.stopPropagation(); onArchive(email._id); }}
                                style={{
                                    background: 'rgba(107,114,128,0.1)', border: '1px solid rgba(107,114,128,0.2)',
                                    color: '#9ca3af', borderRadius: '8px', padding: '5px 14px',
                                    fontSize: '0.75rem', fontWeight: '600', cursor: 'pointer'
                                }}
                            >
                                📁 Archive
                            </button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.div>
    );
};

const InboxTriage = ({ onReplyEmail }) => {
    const { user } = useAuth();
    const [emails, setEmails] = useState([]);
    const [activeTab, setActiveTab] = useState('real');
    const [isLoading, setIsLoading] = useState(false);
    const [isScraping, setIsScraping] = useState(false);
    const [stats, setStats] = useState({ total: 0, realCount: 0 });
    const [lastRefreshed, setLastRefreshed] = useState(null);
    const [error, setError] = useState(null);

    const headers = { Authorization: `Bearer ${user?.token}` };

    const fetchInbox = useCallback(async (category = activeTab) => {
        if (!user?.token) return;
        setIsLoading(true);
        setError(null);
        try {
            const res = await axios.get(`${API_BASE_URL}/api/communication/inbox`, {
                params: { category: category === 'all' ? undefined : category, limit: 40 },
                headers
            });
            setEmails(res.data.emails || []);
            setStats({ total: res.data.total || 0, realCount: res.data.realCount || 0 });
            setLastRefreshed(new Date());
        } catch (err) {
            setError(err.response?.data?.message || "Failed to load inbox");
        } finally {
            setIsLoading(false);
        }
    }, [user?.token, activeTab]);

    useEffect(() => { fetchInbox(activeTab); }, [activeTab]);

    const handleScrape = async () => {
        setIsScraping(true);
        try {
            await axios.post(`${API_BASE_URL}/api/communication/inbox/scrape`, {}, { headers });
            await fetchInbox(activeTab);
        } catch (err) {
            setError(err.response?.data?.message || "Scrape failed");
        } finally {
            setIsScraping(false);
        }
    };

    const handleArchive = async (emailId) => {
        try {
            await axios.post(`${API_BASE_URL}/api/communication/inbox/${emailId}/archive`, {}, { headers });
            setEmails(prev => prev.filter(e => e._id !== emailId));
        } catch (err) { console.error("Archive failed", err); }
    };

    const handleRead = async (emailId) => {
        try {
            await axios.post(`${API_BASE_URL}/api/communication/inbox/${emailId}/read`, {}, { headers });
            setEmails(prev => prev.map(e => e._id === emailId ? { ...e, isReadByUser: true } : e));
        } catch (err) { /* non-fatal */ }
    };

    const handleReply = (email) => {
        if (onReplyEmail) onReplyEmail(email);
    };

    const noiseCount = stats.total - stats.realCount;

    return (
        <div style={{
            display: 'flex', flexDirection: 'column', height: '100%',
            background: 'rgba(10,10,15,0.95)', borderRadius: '16px',
            border: '1px solid rgba(255,255,255,0.07)', overflow: 'hidden'
        }}>
            {/* Header */}
            <div style={{
                padding: '18px 20px 14px', borderBottom: '1px solid rgba(255,255,255,0.06)',
                background: 'rgba(255,255,255,0.02)'
            }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div style={{
                            width: '36px', height: '36px', borderRadius: '10px',
                            background: 'linear-gradient(135deg, #a78bfa, #6366f1)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: '1.1rem', boxShadow: '0 4px 12px rgba(167,139,250,0.3)'
                        }}>📬</div>
                        <div>
                            <div style={{ fontWeight: '800', fontSize: '0.95rem', color: '#f3f4f6' }}>
                                Smart Inbox
                            </div>
                            <div style={{ fontSize: '0.68rem', color: '#6b7280' }}>
                                {lastRefreshed
                                    ? `Last checked: ${lastRefreshed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                                    : 'Loading...'}
                            </div>
                        </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {/* Real count badge */}
                        {stats.realCount > 0 && (
                            <div style={{
                                background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)',
                                color: '#ef4444', borderRadius: '20px', padding: '4px 12px',
                                fontSize: '0.72rem', fontWeight: '800'
                            }}>
                                {stats.realCount} important
                            </div>
                        )}
                        {/* Scrape button */}
                        <button
                            onClick={handleScrape}
                            disabled={isScraping}
                            style={{
                                background: isScraping ? 'rgba(99,102,241,0.08)' : 'rgba(99,102,241,0.15)',
                                border: '1px solid rgba(99,102,241,0.3)', color: isScraping ? '#6b7280' : '#a5b4fc',
                                borderRadius: '8px', padding: '6px 14px', fontSize: '0.72rem',
                                fontWeight: '700', cursor: isScraping ? 'not-allowed' : 'pointer',
                                transition: 'all 0.2s'
                            }}
                        >
                            {isScraping ? '⟳ Scanning...' : '↻ Refresh'}
                        </button>
                    </div>
                </div>

                {/* Noise summary bar */}
                {noiseCount > 0 && (
                    <div style={{
                        marginTop: '10px', padding: '6px 12px', borderRadius: '8px',
                        background: 'rgba(107,114,128,0.08)', border: '1px solid rgba(107,114,128,0.15)',
                        fontSize: '0.72rem', color: '#6b7280', display: 'flex', alignItems: 'center', gap: '6px'
                    }}>
                        <span>🧹</span>
                        <span><strong style={{ color: '#9ca3af' }}>{noiseCount}</strong> newsletters, notifications & promos filtered out</span>
                    </div>
                )}
            </div>

            {/* Tab bar */}
            <div style={{
                display: 'flex', padding: '10px 16px', gap: '6px',
                borderBottom: '1px solid rgba(255,255,255,0.05)', overflowX: 'auto'
            }}>
                {CATEGORY_TABS.map(tab => (
                    <button
                        key={tab.key}
                        onClick={() => setActiveTab(tab.key)}
                        style={{
                            background: activeTab === tab.key ? 'rgba(167,139,250,0.18)' : 'transparent',
                            border: activeTab === tab.key ? '1px solid rgba(167,139,250,0.35)' : '1px solid transparent',
                            color: activeTab === tab.key ? '#c4b5fd' : '#6b7280',
                            borderRadius: '8px', padding: '5px 12px', fontSize: '0.72rem',
                            fontWeight: activeTab === tab.key ? '700' : '500',
                            cursor: 'pointer', whiteSpace: 'nowrap', transition: 'all 0.2s'
                        }}
                    >
                        {tab.emoji} {tab.label}
                    </button>
                ))}
            </div>

            {/* Email list */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {error && (
                    <div style={{
                        padding: '12px 16px', borderRadius: '10px',
                        background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)',
                        color: '#ef4444', fontSize: '0.82rem'
                    }}>
                        ⚠️ {error}
                    </div>
                )}

                {isLoading ? (
                    Array.from({ length: 4 }).map((_, i) => (
                        <div key={i} style={{
                            height: '80px', borderRadius: '12px',
                            background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)',
                            animation: 'pulse 1.5s ease-in-out infinite'
                        }} />
                    ))
                ) : emails.length === 0 ? (
                    <div style={{
                        textAlign: 'center', padding: '40px 20px', color: '#4b5563'
                    }}>
                        <div style={{ fontSize: '2.5rem', marginBottom: '12px' }}>
                            {activeTab === 'real' ? '✨' : '📭'}
                        </div>
                        <div style={{ fontWeight: '600', fontSize: '0.9rem', color: '#6b7280' }}>
                            {activeTab === 'real' ? 'Inbox zero! No important emails right now.' : 'No emails in this category.'}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: '#4b5563', marginTop: '6px' }}>
                            Hit Refresh to check for new arrivals.
                        </div>
                    </div>
                ) : (
                    <AnimatePresence>
                        {emails.map(email => (
                            <EmailCard
                                key={email._id}
                                email={email}
                                onReply={handleReply}
                                onArchive={handleArchive}
                                onRead={handleRead}
                            />
                        ))}
                    </AnimatePresence>
                )}
            </div>
        </div>
    );
};

export default InboxTriage;
