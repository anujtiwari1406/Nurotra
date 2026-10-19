import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config';
import { X, Inbox, Clock, CheckCircle2, ChevronRight, CornerDownRight, Send } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const SmartInboxWidget = () => {
    const { user } = useAuth();
    const [isOpen, setIsOpen] = useState(false);
    const [emails, setEmails] = useState([]);
    const [loading, setLoading] = useState(false);
    
    // Draft flow state
    const [selectedEmail, setSelectedEmail] = useState(null);
    const [draftText, setDraftText] = useState('');
    const [draftLoading, setDraftLoading] = useState(false);

    useEffect(() => {
        if (isOpen && user?.token) {
            fetchInbox();
        }
    }, [isOpen, user]);

    const fetchInbox = async () => {
        setLoading(true);
        try {
            const res = await axios.get(`${API_BASE_URL}/api/communication/inbox?category=real&limit=5`, {
                headers: { Authorization: `Bearer ${user.token}` }
            });
            if (res.data.success) {
                setEmails(res.data.emails);
            }
        } catch (err) {
            console.error('Failed to fetch smart inbox:', err);
        } finally {
            setLoading(false);
        }
    };

    const generateDraft = async (email) => {
        setSelectedEmail(email);
        setDraftLoading(true);
        setDraftText('');
        try {
            const res = await axios.post(`${API_BASE_URL}/api/communication/inbox/${email._id}/draft`, {}, {
                headers: { Authorization: `Bearer ${user.token}` }
            });
            if (res.data.success) {
                setDraftText(res.data.draft);
            }
        } catch (err) {
            console.error('Failed to generate draft:', err);
            setDraftText('Error generating draft. Please try again.');
        } finally {
            setDraftLoading(false);
        }
    };

    const sendReply = async () => {
        if (!selectedEmail || !draftText) return;
        setDraftLoading(true);
        try {
            const res = await axios.post(`${API_BASE_URL}/api/communication/inbox/${selectedEmail._id}/send`, { text: draftText }, {
                headers: { Authorization: `Bearer ${user.token}` }
            });
            if (res.data.success) {
                // Remove from list
                setEmails(prev => prev.filter(e => e._id !== selectedEmail._id));
                setSelectedEmail(null);
                setDraftText('');
            }
        } catch (err) {
            console.error('Failed to send reply:', err);
        } finally {
            setDraftLoading(false);
        }
    };

    return (
        <div className="smart-inbox-wrapper" style={{ position: 'absolute', top: '60px', right: '20px', zIndex: 1000, display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
            {/* Toggle Button */}
            <button 
                className="smart-inbox-toggle"
                onClick={() => setIsOpen(!isOpen)}
                style={{
                    background: 'var(--nuro-white, #FFFFFF)', backdropFilter: 'blur(10px)',
                    border: '1px solid rgba(17, 17, 17, 0.1)', color: 'var(--nuro-black, #111111)',
                    padding: '8px 16px', borderRadius: '20px', display: 'flex', alignItems: 'center', gap: '8px',
                    cursor: 'pointer', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', transition: 'all 0.2s',
                    fontWeight: 600, fontSize: '0.9rem'
                }}
            >
                <Inbox size={16} color="var(--nuro-deep-blue, #18487A)" />
                Smart Inbox {emails.length > 0 && <span style={{ background: 'var(--nuro-deep-blue, #18487A)', color: 'white', padding: '2px 8px', borderRadius: '10px', fontSize: '0.75rem' }}>{emails.length}</span>}
            </button>

            {/* Widget Panel */}
            <AnimatePresence>
                {isOpen && (
                    <motion.div
                        className="smart-inbox-panel"
                        initial={{ opacity: 0, y: -10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -10, scale: 0.95 }}
                        transition={{ duration: 0.2 }}
                        style={{
                            marginTop: '12px', width: '380px', maxHeight: '500px',
                            background: 'var(--nuro-white, #FFFFFF)',
                            border: '1px solid rgba(17, 17, 17, 0.1)', borderRadius: '16px',
                            boxShadow: '0 12px 36px rgba(0,0,0,0.08)', overflow: 'hidden',
                            display: 'flex', flexDirection: 'column'
                        }}
                    >
                        <div style={{ padding: '16px', borderBottom: '1px solid rgba(17, 17, 17, 0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div style={{ fontWeight: 600, color: 'var(--nuro-black, #111111)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <Inbox size={16} color="var(--nuro-deep-blue, #18487A)" /> Pending Actions
                            </div>
                            <button onClick={() => setIsOpen(false)} style={{ background: 'none', border: 'none', color: 'var(--nuro-warm-gray, #6B665F)', cursor: 'pointer' }}><X size={16} /></button>
                        </div>

                        <div style={{ flex: 1, overflowY: 'auto', padding: '12px' }}>
                            {loading ? (
                                <div style={{ color: 'var(--nuro-warm-gray, #6B665F)', textAlign: 'center', padding: '20px', fontSize: '0.85rem' }}>Loading inbox...</div>
                            ) : emails.length === 0 ? (
                                <div style={{ color: 'var(--nuro-warm-gray, #6B665F)', textAlign: 'center', padding: '40px 20px', fontSize: '0.85rem' }}>
                                    <CheckCircle2 size={32} style={{ margin: '0 auto 10px', opacity: 0.5 }} color="var(--nuro-deep-blue, #18487A)" />
                                    Inbox Zero. You're all caught up!
                                </div>
                            ) : (
                                emails.map(email => (
                                    <div key={email._id} style={{
                                        background: 'var(--nuro-warm-cream, #FFF9F0)', border: '1px solid rgba(17, 17, 17, 0.06)',
                                        borderRadius: '10px', padding: '12px', marginBottom: '8px'
                                    }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                            <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--nuro-black, #111111)' }}>{email.sender}</div>
                                            <div style={{ display: 'flex', gap: '4px' }}>
                                                {email.classification.urgency === 'high' && (
                                                    <span style={{ fontSize: '0.65rem', background: 'rgba(239,68,68,0.1)', color: '#ef4444', padding: '2px 6px', borderRadius: '4px', fontWeight: 700 }}>URGENT</span>
                                                )}
                                                {email.autoHoldSent && (
                                                    <span style={{ fontSize: '0.65rem', background: 'var(--nuro-pale-blue, #E2ECF6)', color: 'var(--nuro-deep-blue, #18487A)', padding: '2px 6px', borderRadius: '4px', fontWeight: 700 }}>HOLD SENT</span>
                                                )}
                                            </div>
                                        </div>
                                        <div style={{ fontSize: '0.8rem', color: 'var(--nuro-warm-gray, #6B665F)', marginTop: '2px', fontWeight: 500 }}>{email.subject}</div>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--nuro-warm-gray, #6B665F)', marginTop: '6px', fontStyle: 'italic' }}>{email.classification.summary}</div>
                                        
                                        {/* Draft Area */}
                                        {selectedEmail?._id === email._id ? (
                                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px solid rgba(17, 17, 17, 0.06)' }}>
                                                <div style={{ fontSize: '0.7rem', color: 'var(--nuro-deep-blue, #18487A)', fontWeight: 600, marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                                    <CornerDownRight size={12} /> AI Draft Reply
                                                </div>
                                                <textarea 
                                                    value={draftText}
                                                    onChange={e => setDraftText(e.target.value)}
                                                    disabled={draftLoading}
                                                    style={{
                                                        width: '100%', height: '80px', background: 'var(--nuro-white, #FFFFFF)', border: '1px solid rgba(17, 17, 17, 0.1)',
                                                        borderRadius: '6px', padding: '8px', color: 'var(--nuro-black, #111111)', fontSize: '0.8rem', resize: 'none',
                                                        fontFamily: 'inherit'
                                                    }}
                                                    placeholder={draftLoading ? "Generating draft..." : ""}
                                                />
                                                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                                                    <button onClick={() => setSelectedEmail(null)} style={{ background: 'transparent', border: 'none', color: 'var(--nuro-warm-gray, #6B665F)', fontSize: '0.75rem', cursor: 'pointer' }}>Cancel</button>
                                                    <button onClick={sendReply} disabled={draftLoading || !draftText} style={{ 
                                                        background: 'var(--nuro-black, #111111)', border: 'none', color: '#fff', fontSize: '0.75rem', padding: '4px 12px', borderRadius: '4px', cursor: draftLoading ? 'wait' : 'pointer',
                                                        display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600
                                                    }}>
                                                        {draftLoading ? 'Sending...' : <><Send size={12} /> Send</>}
                                                    </button>
                                                </div>
                                            </motion.div>
                                        ) : (
                                            <button onClick={() => generateDraft(email)} style={{
                                                background: 'var(--nuro-white, #FFFFFF)', border: '1px solid rgba(17, 17, 17, 0.1)', color: 'var(--nuro-black, #111111)',
                                                fontSize: '0.75rem', padding: '4px 10px', borderRadius: '4px', marginTop: '10px', cursor: 'pointer',
                                                display: 'flex', alignItems: 'center', gap: '4px', transition: 'all 0.2s'
                                            }}>
                                                Draft Reply <ChevronRight size={12} />
                                            </button>
                                        )}
                                    </div>
                                ))
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default SmartInboxWidget;
