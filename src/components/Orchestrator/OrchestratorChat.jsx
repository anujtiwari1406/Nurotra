import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Plus, Mic, ArrowUp, ArrowRight, Loader2, Bot, User, CheckCircle2, ChevronDown, ChevronUp, Sparkles, FileText, Globe, Clock, Send, MessageSquare } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { API_BASE_URL } from '../../config';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { workspaceService } from '../../services/apiService';
import LoginModal from '../LoginModal';
import '../../styles/orchestra_v2.css';
import TimeIsGoingTimer from './TimeIsGoingTimer';
// --- Typewriter Component ---
const TypewriterText = ({ text, speed = 2, onComplete, className }) => {
  const [displayedText, setDisplayedText] = useState("");
  const [isTyping, setIsTyping] = useState(true);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => { onCompleteRef.current = onComplete; }, [onComplete]);

  useEffect(() => {
    if (!text) return;
    let i = 0;
    setDisplayedText("");
    setIsTyping(true);

    const timer = setInterval(() => {
      if (i < text.length - 1) {
        // Boost for long text
        const increment = text.length > 500 ? 5 : 1;
        i = Math.min(i + increment, text.length - 1);
        setDisplayedText(text.substring(0, i + 1));
      } else {
        setDisplayedText(text);
        clearInterval(timer);
        setIsTyping(false);
        if (onCompleteRef.current) onCompleteRef.current();
      }
    }, speed);

    return () => clearInterval(timer);
  }, [text, speed]);

  return (
    <span className={className}>
      {displayedText}
      {isTyping && <span className="typing-cursor">▋</span>}
    </span>
  );
};

// --- Agent Execution Card Component ---
const AgentExecutionBlock = ({ agent, action, status, subSteps = [], isComplete, result, liveLogs = [] }) => {
  const [isExpanded, setIsExpanded] = useState(!isComplete);
  
  useEffect(() => {
    if (!isComplete) setIsExpanded(true);
  }, [isComplete]);

  const getAgentIcon = (name) => {
    switch (name) {
      case 'docs_agent': return <FileText size={18} />;
      case 'action_agent': return <Globe size={18} />;
      case 'time_agent': return <Clock size={18} />;
      case 'communication_agent': return <Send size={18} />;
      default: return <Bot size={18} />;
    }
  };

  return (
    <motion.div 
      className="execution-block"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      style={{ padding: '15px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}
    >
      <div className="block-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }} onClick={() => setIsExpanded(!isExpanded)}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ color: 'var(--accent-primary)', opacity: 0.8 }}>{getAgentIcon(agent)}</div>
          <div style={{ fontWeight: '700', fontSize: '0.9rem', color: 'white', letterSpacing: '0.5px' }}>
            {(agent || 'orchestrator').toUpperCase().replace('_', ' ')}
          </div>
          <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>— {action || 'Executing Task'}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {!isComplete && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.65rem', fontWeight: '900', color: '#ef4444', letterSpacing: '1px' }}>
              <div className="pulse-dot" style={{ width: '5px', height: '5px', borderRadius: '50%', background: '#ef4444' }} />
              LIVE
            </div>
          )}
          {isComplete ? <CheckCircle2 size={16} color="var(--accent-primary)" /> : <Loader2 size={16} className="animate-spin text-blue-500" />}
        </div>
      </div>

      <AnimatePresence>
        {isExpanded && (
          <motion.div 
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            style={{ overflow: 'hidden', paddingLeft: '30px', marginTop: '10px' }}
          >
            {/* INTEGRATED LIVE ENVIRONMENT */}
            <div className="agent-terminal" style={{ 
              marginTop: '10px', 
              background: 'rgba(255,255,255,0.02)', 
              borderRadius: '8px', 
              border: '1px solid rgba(255,255,255,0.03)',
              padding: '12px',
              fontFamily: 'monospace',
              fontSize: '0.8rem'
            }}>
              {liveLogs.length > 0 ? (
                liveLogs.map((log, i) => (
                  <div key={i} style={{ color: log.type === 'error' ? '#ef4444' : 'rgba(255,255,255,0.5)', marginBottom: '3px' }}>
                    <span style={{ opacity: 0.3 }}>&gt;</span>
                    <span style={{ marginLeft: '8px' }}>{log.message}</span>
                  </div>
                ))
              ) : (
                <div style={{ opacity: 0.3 }}>Establishing workspace uplink...</div>
              )}
            </div>

            <div style={{ marginTop: '12px' }}>
              {subSteps.map((step, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '3px 0', fontSize: '0.8rem', opacity: 0.6 }}>
                  <div style={{ width: '4px', height: '4px', borderRadius: '50%', background: 'var(--accent-primary)' }} />
                  <span>{step}</span>
                </div>
              ))}
            </div>
            
            {/* Mission Result Preview removed to avoid redundancy with final summary */}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

// --- Team Lineup Component ---
const TeamLineup = ({ agents }) => {
  if (!agents || agents.length === 0) return null;
  
  return (
    <motion.div 
      className="team-lineup-container"
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.5 }}
    >
      <div className="lineup-label">Mission Workforce</div>
      <div className="agent-chips">
        {agents.map((a, i) => (
          <div key={i} className={`agent-chip ${a.status}`}>
            <span className="chip-dot"></span>
            <span className="chip-name">{(a.agent || 'Unknown Agent').replace('_', ' ')}</span>
            <span className="chip-status">{a.status}</span>
          </div>
        ))}
      </div>
    </motion.div>
  );
};

// ─── Countdown Timer Component ───────────────────────────────────────────
const CountdownTimer = ({ targetDate }) => {
  const [timeLeft, setTimeLeft] = useState("");
  
  useEffect(() => {
    const updateTimer = () => {
      const now = new Date();
      const target = new Date(targetDate);
      const diff = target - now;
      
      if (diff <= 0) {
        setTimeLeft("Executing Now...");
        return;
      }
      
      const hours = Math.floor(diff / (1000 * 60 * 60));
      const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const secs = Math.floor((diff % (1000 * 60)) / 1000);
      
      setTimeLeft(`${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`);
    };
    
    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [targetDate]);

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      <div style={{ padding: '6px 12px', background: 'rgba(168, 85, 247, 0.1)', border: '1px solid rgba(168, 85, 247, 0.3)', borderRadius: '8px', fontFamily: 'monospace', fontSize: '1.2rem', fontWeight: '800', color: '#a855f7', letterSpacing: '2px' }}>
        {timeLeft}
      </div>
      <span style={{ fontSize: '0.7rem', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '1px' }}>Time Left to Execution</span>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// NurotraCalendarSnapshot — Visual "Screenshot" of the Time Agent Grid
// ─────────────────────────────────────────────────────────────────────────────
const NurotraCalendarSnapshot = ({ scheduledAt, taskTitle, taskId, isHistory, isWarning }) => {
  const navigate = useNavigate();
  const targetDate = scheduledAt ? new Date(scheduledAt) : new Date();
  const targetDay = targetDate.getDate();
  const [selectedDay, setSelectedDay] = useState(null);
  const [isResuming, setIsResuming] = useState(false);

  const handleResume = async () => {
    if (!taskId) return;
    setIsResuming(true);
    try {
      const { timeAgentService } = await import('../../services/apiService');
      const res = await timeAgentService.resumeTask(taskId);
      if (res.success && res.chatId) {
        // We will just force a reload so the orchestrator jumps to the new chat
        window.location.href = `/?chatId=${res.chatId}`; // A simple reload to reset state
      }
    } catch (e) {
      console.error('Resume failed:', e);
      setIsResuming(false);
    }
  };

  // Generate 31 day grid (realistic month)
  const days = [];
  for (let i = 1; i <= 31; i++) {
    const isTarget = i === targetDay;
    const isSelected = i === selectedDay;
    days.push(
      <div key={i} 
        onClick={() => setSelectedDay(isSelected ? null : i)}
        className={`ta-day ${isTarget ? 'ta-day--selected' : ''}`} style={{ 
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', position: 'relative', 
        border: isSelected ? '1px solid #a855f7' : (isTarget ? '1px solid #10e3b2' : '1px solid rgba(255,255,255,0.05)'), 
        borderRadius: '12px', 
        background: isSelected ? 'rgba(168, 85, 247, 0.1)' : (isTarget ? 'rgba(16, 227, 178, 0.05)' : 'rgba(0,0,0,0.2)'), 
        height: '100%', minHeight: '40px',
        cursor: 'pointer',
        transition: 'all 0.2s ease'
      }}>
        <span className="ta-day__num" style={{ fontSize: '0.85rem', color: isSelected ? '#a855f7' : (isTarget ? '#10e3b2' : '#64748b'), fontWeight: (isTarget || isSelected) ? '700' : '500' }}>{String(i).padStart(2, '0')}</span>
        {isTarget && (
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} style={{ position: 'absolute', bottom: '6px', width: '4px', height: '4px', borderRadius: '50%', background: '#10e3b2' }} />
        )}
      </div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="ta-snapshot" style={{ margin: '15px 0 15px 47px', padding: '16px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '12px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <Clock size={16} color="#a855f7" />
            <span style={{ fontSize: '0.85rem', fontWeight: '700', color: '#a855f7', textTransform: 'uppercase', letterSpacing: '1px' }}>Time Agent Scheduled</span>
          </div>
          <div style={{ fontSize: '1.05rem', fontWeight: '600', color: 'white' }}>{taskTitle || 'Mission Task'}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '2px' }}>Execution Date</div>
          <div style={{ fontSize: '0.95rem', fontWeight: '700', color: '#10e3b2' }}>{targetDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</div>
          <div style={{ fontSize: '0.85rem', color: '#cbd5e1' }}>{targetDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</div>
        </div>
      </div>
      
      {!isHistory && (
        <div style={{ marginBottom: '16px' }}>
          <CountdownTimer targetDate={targetDate} />
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px' }}>
        {days}
      </div>

      {(isHistory && isWarning) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '16px', padding: '10px 14px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: '8px' }}>
          <div style={{ color: '#ef4444' }}>⚠️</div>
          <div style={{ fontSize: '0.8rem', color: '#fca5a5' }}>This task failed to execute because it requires missing context.</div>
        </div>
      )}
      
      {/* Resume Button logic (for manually triggered restarts on old tasks) */}
      {(isHistory && taskId) && (
        <button onClick={handleResume} disabled={isResuming} style={{ marginTop: '16px', width: '100%', padding: '10px', background: 'rgba(168, 85, 247, 0.15)', border: '1px solid rgba(168, 85, 247, 0.3)', borderRadius: '8px', color: '#d8b4fe', fontSize: '0.85rem', fontWeight: '600', cursor: isResuming ? 'wait' : 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px', transition: 'all 0.2s' }}>
          {isResuming ? <Loader2 size={16} className="animate-spin" /> : <Clock size={16} />}
          {isResuming ? 'Waking Agent...' : 'Force Manual Execution'}
        </button>
      )}
    </motion.div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// NurotraTimelineSnapshot — Visual Grid for Multi-Task All-Day Orchestration
// ─────────────────────────────────────────────────────────────────────────────
const NurotraTimelineSnapshot = ({ tasks, requiresInput }) => {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="ta-snapshot" style={{ margin: '15px 0 15px 47px', padding: '16px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '12px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
        <Clock size={18} color="#3b82f6" />
        <span style={{ fontSize: '0.95rem', fontWeight: '700', color: '#60a5fa', textTransform: 'uppercase', letterSpacing: '1px' }}>Daily Schedule Generated</span>
      </div>
      
      {requiresInput && (
        <div style={{ padding: '10px 14px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: '8px', marginBottom: '16px', fontSize: '0.85rem', color: '#fca5a5' }}>
          ⚠️ One or more tasks require your clarification before execution.
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {tasks.map((task, idx) => {
          const tDate = new Date(task.scheduledTime);
          const isVague = task.status === 'requires_input';
          const agentLabel = (task.targetAgent || 'orchestrator').toUpperCase().replace('_', ' ');

          return (
            <div key={idx} style={{ 
              display: 'flex', alignItems: 'flex-start', gap: '12px', 
              padding: '12px', background: 'rgba(0,0,0,0.2)', 
              border: isVague ? '1px solid rgba(239,68,68,0.3)' : '1px solid rgba(255,255,255,0.05)', 
              borderRadius: '8px' 
            }}>
              <div style={{ 
                minWidth: '60px', textAlign: 'center', 
                padding: '6px 8px', background: 'rgba(255,255,255,0.05)', borderRadius: '6px' 
              }}>
                <div style={{ fontSize: '0.7rem', color: '#94a3b8', textTransform: 'uppercase', marginBottom: '2px' }}>Time</div>
                <div style={{ fontSize: '0.85rem', fontWeight: '700', color: 'white' }}>
                  {tDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
              
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '0.7rem', color: isVague ? '#ef4444' : '#10e3b2', fontWeight: '800', letterSpacing: '0.5px', marginBottom: '2px' }}>
                  {agentLabel}
                </div>
                <div style={{ fontSize: '0.85rem', color: '#e2e8f0', lineHeight: 1.4 }}>
                  {task.rawPrompt}
                </div>
                {isVague && (
                  <div style={{ marginTop: '8px', fontSize: '0.75rem', color: '#fca5a5', fontStyle: 'italic' }}>
                    Missing Info: {task.clarificationPrompt}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </motion.div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// NurotraCalendar — Premium Projection for Scheduled Missions
// ─────────────────────────────────────────────────────────────────────────────
const NurotraCalendar = ({ scheduledAt, tasks }) => {
  const date = new Date(scheduledAt);
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const day = date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });

  return (
    <div style={{
      background: 'rgba(255, 255, 255, 0.03)',
      borderRadius: '16px',
      padding: '16px',
      border: '1px solid rgba(255, 255, 255, 0.08)',
      marginTop: '12px'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
        <div style={{
          background: 'linear-gradient(135deg, #6366f1 0%, #a855f7 100%)',
          width: '45px',
          height: '45px',
          borderRadius: '12px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#fff',
          boxShadow: '0 4px 12px rgba(168, 85, 247, 0.3)'
        }}>
          <span style={{ fontSize: '0.65rem', fontWeight: '800', textTransform: 'uppercase', opacity: 0.8 }}>{date.toLocaleString([], { month: 'short' })}</span>
          <span style={{ fontSize: '1.1rem', fontWeight: '900', lineHeight: 1 }}>{date.getDate()}</span>
        </div>
        <div>
          <div style={{ color: '#fff', fontWeight: '700', fontSize: '0.95rem' }}>{day}</div>
          <div style={{ color: '#94a3b8', fontSize: '0.75rem' }}>Nurotra Orchestration Pipeline</div>
        </div>
      </div>

      <div style={{ borderLeft: '2px dashed rgba(255,255,255,0.1)', marginLeft: '22px', paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ position: 'relative' }}>
          <div style={{ position: 'absolute', left: '-27px', top: '0', width: '12px', height: '12px', borderRadius: '50%', background: '#10e3b2', border: '3px solid #1a1a1a' }}></div>
          <div style={{ color: '#10e3b2', fontSize: '0.7rem', fontWeight: '800', textTransform: 'uppercase', marginBottom: '4px' }}>Now: Intent Mapping</div>
          <div style={{ color: '#94a3b8', fontSize: '0.8rem' }}>Phase 1 complete. Intent resolved.</div>
        </div>

        <div style={{ position: 'relative' }}>
          <div style={{ position: 'absolute', left: '-27px', top: '0', width: '12px', height: '12px', borderRadius: '50%', background: '#6366f1', border: '3px solid #1a1a1a' }}></div>
          <div style={{ color: '#6366f1', fontSize: '0.7rem', fontWeight: '800', textTransform: 'uppercase', marginBottom: '4px' }}>Today {time}: Deployment</div>
          <div style={{ background: 'rgba(99, 102, 241, 0.08)', border: '1px solid rgba(99, 102, 241, 0.2)', borderRadius: '8px', padding: '10px' }}>
             {tasks && tasks.length > 0 ? (
               <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                 {tasks.map((t, i) => (
                   <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.75rem', color: '#cbd5e1' }}>
                     <span style={{ opacity: 0.5 }}>•</span> {t.action}
                   </div>
                 ))}
               </div>
             ) : (
               <div style={{ color: '#cbd5e1', fontSize: '0.75rem' }}>Autonomous Workforce Execution</div>
             )}
          </div>
        </div>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// AgentResultCard — renders the correct deliverable card per agent type
// ─────────────────────────────────────────────────────────────────────────────
const AGENT_META = {
  docs_agent:          { label: 'Docs Agent',          color: '#10e3b2', emoji: '📄' },
  action_agent:        { label: 'Action Agent',         color: '#a78bfa', emoji: '⚡' },
  time_agent:          { label: 'Time Agent',           color: '#60a5fa', emoji: '🕐' },
  communication_agent: { label: 'Communication Agent',  color: '#f59e0b', emoji: '💬' },
};

const cardBase = {
  padding: '20px',
  borderRadius: '12px',
  display: 'flex',
  flexDirection: 'column',
  gap: '12px',
  background: 'rgba(255,255,255,0.03)',
  border: '1px solid rgba(255,255,255,0.08)',
};

const AgentResultCard = ({ entry }) => {
  const { agent, task, result } = entry;
  const { user } = useAuth(); // Needed to send token in download request
  const meta = AGENT_META[agent] || { label: agent, color: '#9ca3af', emoji: '🤖' };

  const headerStyle = {
    fontSize: '0.82rem',
    fontWeight: '700',
    color: meta.color,
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  };

  const handleDownload = async (docId, docName) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/workspace/download/${docId}`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${user.token}`
        }
      });
      if (!response.ok) throw new Error('Download failed');
      
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = docName || 'document';
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      a.remove();
    } catch (error) {
      console.error("Download Error:", error);
      alert("Failed to download document. Please ensure you are authenticated.");
    }
  };

  // ── Clarification state (any agent) ──────────────────────────────────────
  if (result?.needs_clarification || result?.intent === 'CLARIFICATION') {
    const question = result.message || result.question || 'Please clarify your request.';
    return (
      <motion.div style={{ ...cardBase, border: '1px solid rgba(250,204,21,0.3)' }}
        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <div style={{ ...headerStyle, color: '#facc15' }}>
          {meta.emoji} {meta.label} — Clarification Needed
        </div>
        <p style={{ color: '#f3f4f6', margin: 0, whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>{question}</p>
      </motion.div>
    );
  }

  // ── Docs Agent ────────────────────────────────────────────────────────────
  if (agent === 'docs_agent') {
    const doc = result?.document;
    const docId = doc?._id || result?.id;
    const docName = doc?.name || result?.fileName || 'Untitled Document';
    return (
      <motion.div style={cardBase} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <div style={headerStyle}>{meta.emoji} {meta.label} — Document Generated</div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(255,255,255,0.05)', padding: '10px 14px', borderRadius: '8px' }}>
          <span style={{ color: '#f3f4f6', fontSize: '0.9rem' }}>{docName}</span>
          {docId && (
            <button
              onClick={() => handleDownload(docId, docName)}
              style={{ background: '#10e3b2', color: '#000', padding: '6px 18px', borderRadius: '6px', fontSize: '0.82rem', fontWeight: '700', border: 'none', cursor: 'pointer' }}
            >
              Download
            </button>
          )}
        </div>
      </motion.div>
    );
  }

  // ── Action Agent ──────────────────────────────────────────────────────────
  if (agent === 'action_agent') {
    const workflow = result?.workflow;
    const actions = workflow?.actions || [];
    const intent = result?.intent || 'WORKFLOW_EXECUTION';
    return (
      <motion.div style={{ ...cardBase, border: '1px solid rgba(167,139,250,0.25)' }}
        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <div style={headerStyle}>{meta.emoji} {meta.label} — {workflow?.title || intent}</div>
        {actions.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {actions.map((action, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '10px', background: 'rgba(167,139,250,0.06)', padding: '8px 12px', borderRadius: '8px' }}>
                <span style={{ width: '22px', height: '22px', borderRadius: '50%', background: 'rgba(167,139,250,0.2)', color: '#a78bfa', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem', fontWeight: '700', flexShrink: 0 }}>
                  {i + 1}
                </span>
                <span style={{ color: '#e5e7eb', fontSize: '0.88rem' }}>{action.label}</span>
              </div>
            ))}
          </div>
        )}
        {result?.message && (
          <p style={{ color: '#9ca3af', margin: 0, fontSize: '0.82rem', whiteSpace: 'pre-wrap' }}>{result.message}</p>
        )}
      </motion.div>
    );
  }

  // ── Time Agent ────────────────────────────────────────────────────────────
  if (agent === 'time_agent') {
    const schedule = result?.planning?.schedule || [];
    const timeData = result?.timeData || {};
    const isScheduled = !!timeData.scheduledAt;

    return (
      <motion.div style={{ ...cardBase, border: isScheduled ? '1px solid rgba(168, 85, 247, 0.3)' : '1px solid rgba(96,165,250,0.25)' }}
        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={headerStyle}>{meta.emoji} {meta.label} — {isScheduled ? 'Mission Scheduled' : 'Schedule Generated'}</div>
          {isScheduled && (
            <div style={{ background: 'rgba(16, 227, 178, 0.1)', color: '#10e3b2', padding: '4px 12px', borderRadius: '20px', fontSize: '0.7rem', fontWeight: '800', border: '1px solid rgba(16, 227, 178, 0.3)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#10e3b2' }}></span>
              NUROTRA CALENDAR SYNCED
            </div>
          )}
        </div>

        {isScheduled && (
          <div style={{ marginTop: '10px', marginBottom: '10px' }}>
             <CountdownTimer targetDate={timeData.scheduledAt} />
             <NurotraCalendar scheduledAt={timeData.scheduledAt} tasks={timeData.tasks} />
          </div>
        )}

        {result?.message && (
          <p style={{ color: '#f3f4f6', margin: 0, lineHeight: 1.6, fontSize: '0.9rem', marginTop: '12px' }}>{result.message}</p>
        )}
        
        {isScheduled && (
          <div style={{ fontSize: '0.75rem', color: '#94a3b8', fontStyle: 'italic', marginTop: '12px', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '12px' }}>
            Mission parked in Temporal Vault. Execution triggers automatically at {new Date(timeData.scheduledAt).toLocaleTimeString()} to ensure delivery by deadline.
          </div>
        )}
      </motion.div>
    );
  }

  // ── Communication Agent — Rich Result Card ───────────────────────────────
  if (agent === 'communication_agent') {
    const commData = result?.commData || {};
    const intent = commData.intent || result?.intent || 'send_message';
    const status = commData.status || 'sent';
    const platform = commData.platform || 'email';
    const recipients = commData.recipients || [];
    const draft = commData.draft;
    const meetingUrl = commData.meetingUrl;
    const campaignStats = commData.campaignStats;
    const statusMsg = commData.message || result?.message || '';
    const isSent = status === 'sent';
    const [draftOpen, setDraftOpen] = React.useState(false);

    const PLATFORM_META = {
      email:    { label: 'Gmail',     color: '#ea4335', bg: 'rgba(234,67,53,0.12)',   icon: '✉️' },
      whatsapp: { label: 'WhatsApp',  color: '#25d366', bg: 'rgba(37,211,102,0.12)',  icon: '💬' },
      sms:      { label: 'SMS',       color: '#a78bfa', bg: 'rgba(167,139,250,0.12)', icon: '📱' },
      teams:    { label: 'Teams',     color: '#6264a7', bg: 'rgba(98,100,167,0.12)',  icon: '🟦' },
    };
    const pm = PLATFORM_META[platform] || PLATFORM_META.email;

    return (
      <motion.div style={{ ...cardBase, border: `1px solid rgba(245,158,11,0.25)` }}
        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={headerStyle}>{meta.emoji} {meta.label}</div>
          {/* Platform Badge */}
          <span style={{ fontSize: '0.72rem', fontWeight: '700', background: pm.bg, color: pm.color, padding: '3px 10px', borderRadius: '20px', border: `1px solid ${pm.color}44`, letterSpacing: '0.04em' }}>
            {pm.icon} {pm.label}
          </span>
        </div>

        {/* Status Row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', borderRadius: '8px', background: isSent ? 'rgba(16,227,178,0.06)' : 'rgba(239,68,68,0.06)', border: `1px solid ${isSent ? 'rgba(16,227,178,0.2)' : 'rgba(239,68,68,0.2)'}` }}>
          <span style={{ fontSize: '1.1rem' }}>{isSent ? '✅' : '❌'}</span>
          <span style={{ color: isSent ? '#10e3b2' : '#ef4444', fontWeight: '700', fontSize: '0.85rem' }}>
            {isSent ? 'Delivered Successfully' : 'Delivery Failed'}
          </span>
          {statusMsg && <span style={{ color: '#9ca3af', fontSize: '0.78rem', marginLeft: 'auto' }}>{statusMsg}</span>}
        </div>

        {/* Recipients */}
        {recipients.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ color: '#6b7280', fontSize: '0.78rem', fontWeight: '600' }}>TO:</span>
            {recipients.map((r, i) => (
              <span key={i} style={{ fontSize: '0.78rem', background: 'rgba(245,158,11,0.1)', color: '#f59e0b', padding: '3px 10px', borderRadius: '20px', border: '1px solid rgba(245,158,11,0.2)' }}>
                {r}
              </span>
            ))}
          </div>
        )}

        {/* Meeting Link */}
        {meetingUrl && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', borderRadius: '8px', background: 'rgba(96,165,250,0.06)', border: '1px solid rgba(96,165,250,0.2)' }}>
            <span>📅</span>
            <span style={{ color: '#93c5fd', fontSize: '0.85rem', fontWeight: '600' }}>Meeting Link:</span>
            <a href={meetingUrl} target="_blank" rel="noreferrer"
               style={{ color: '#60a5fa', fontSize: '0.82rem', textDecoration: 'underline', wordBreak: 'break-all' }}>
              {meetingUrl}
            </a>
          </div>
        )}

        {/* Campaign Stats */}
        {campaignStats && (
          <div style={{ display: 'flex', gap: '12px' }}>
            {[['Sent', campaignStats.sent, '#10e3b2'], ['Failed', campaignStats.failed, '#ef4444'], ['Opens', campaignStats.opens || 0, '#f59e0b']].map(([label, val, color]) => (
              <div key={label} style={{ flex: 1, textAlign: 'center', padding: '8px', borderRadius: '8px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                <div style={{ fontSize: '1.1rem', fontWeight: '800', color }}>{val ?? 0}</div>
                <div style={{ fontSize: '0.68rem', color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div>
              </div>
            ))}
          </div>
        )}

        {/* Draft Preview (collapsible) */}
        {draft && (
          <div>
            <button
              onClick={() => setDraftOpen(o => !o)}
              style={{ background: 'none', border: 'none', color: '#f59e0b', fontSize: '0.78rem', cursor: 'pointer', padding: '4px 0', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: '600' }}
            >
              {draftOpen ? '▲' : '▼'} {draftOpen ? 'Hide Draft' : 'View Draft'}
            </button>
            {draftOpen && (
              <div style={{ position: 'relative', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '8px', padding: '12px', marginTop: '6px' }}>
                <p style={{ color: '#d1d5db', margin: 0, whiteSpace: 'pre-wrap', lineHeight: 1.7, fontSize: '0.85rem' }}>{draft}</p>
                <button onClick={() => navigator.clipboard.writeText(draft)}
                  style={{ position: 'absolute', top: '8px', right: '8px', color: '#f59e0b', fontSize: '0.7rem', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)', padding: '3px 8px', borderRadius: '4px', cursor: 'pointer' }}
                >Copy</button>
              </div>
            )}
          </div>
        )}

        {/* Plain message fallback when no structured data */}
        {!draft && !meetingUrl && !campaignStats && statusMsg && (
          <p style={{ color: '#9ca3af', margin: 0, fontSize: '0.85rem', lineHeight: 1.6 }}>{statusMsg}</p>
        )}
      </motion.div>
    );
  }

  // ── Fallback ──────────────────────────────────────────────────────────────
  return (
    <motion.div style={cardBase} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <div style={headerStyle}>{meta.emoji} {meta.label}</div>
      <p style={{ color: '#9ca3af', margin: 0, fontSize: '0.85rem' }}>
        {result?.message || 'Task completed.'}
      </p>
    </motion.div>
  );
};

const OrchestratorChat = ({ activeChatId, setActiveChatId, onChatCreated }) => {
  const { user } = useAuth();
  const { socket } = useSocket();
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [stream, setStream] = useState([]); // Unified Stream: { type, content, data }
  const [lineup, setLineup] = useState([]); // [{ agent, status }]
  const [isLoading, setIsLoading] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);
  const isNewlyCreatedChat = useRef(false);
  
  const incomingBuffer = useRef([]);
  const [isProcessingBuffer, setIsProcessingBuffer] = useState(false);

  const [isSlackConnected, setIsSlackConnected] = useState(() => {
    return !!(
      user?.isSlackConnected ||
      user?.slackConnected ||
      user?.slackBotAccessToken ||
      user?.slackUserId ||
      user?.slackIntegration?.accessToken ||
      localStorage.getItem('nurotra_slack_linked') === 'true'
    );
  });

  useEffect(() => {
    if (
      user?.isSlackConnected ||
      user?.slackConnected ||
      user?.slackBotAccessToken ||
      user?.slackUserId ||
      user?.slackIntegration?.accessToken
    ) {
      setIsSlackConnected(true);
      localStorage.setItem('nurotra_slack_linked', 'true');
    }
  }, [user]);

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    if (searchParams.get('slack_connected') === 'true') {
      setIsSlackConnected(true);
      localStorage.setItem('nurotra_slack_linked', 'true');
    }

    const checkSlackStatus = async () => {
      try {
        let token = user?.token;
        if (!token) {
          const userDataStr = localStorage.getItem('nurotra_user');
          if (userDataStr) token = JSON.parse(userDataStr)?.token;
        }
        if (!token) return;
        const res = await axios.get(`${API_BASE_URL}/api/integrations/slack/status`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.data?.connected) {
          setIsSlackConnected(true);
          localStorage.setItem('nurotra_slack_linked', 'true');
        }
      } catch (err) {
        // Silently catch
      }
    };

    checkSlackStatus();
  }, [user?.token]);

  const processDataChunk = (data) => {
    if (data.phase === 'mapping' && data.data) {
      // data.data can be an array of tasks OR an object keyed by agent name
      let agentList = [];
      if (Array.isArray(data.data)) {
        agentList = data.data.filter(t => t.suggested_agent).map(t => t.suggested_agent);
      } else if (typeof data.data === 'object') {
        agentList = Object.keys(data.data);
      }
      const uniqueAgents = [...new Set(agentList)];
      const initialLineup = uniqueAgents.map(agent => ({ agent, status: 'pending' }));
      setLineup(initialLineup);
      setStream(prev => [...prev, { type: 'lineup', agents: initialLineup }]);
    }
    else if (data.phase === 'thought') {
      setStream(prev => [...prev, { type: 'thought', content: data.content, agent: data.data?.agent }]);
    } 
    else if (data.phase === 'narrative') {
      setStream(prev => [...prev, { type: 'narrative', content: data.content, agent: data.data?.agent }]);
    }
    else if (data.phase === 'execution') {
      if (!data.complete) {
        const cardId = `card_${data.data?.step}`;
        setLineup(prev => prev.map(a => 
          a.agent === data.data?.agent ? { ...a, status: 'executing' } : a
        ));

        setStream(prev => {
          if (prev.find(i => i.id === cardId)) return prev;
          return [...prev, {
            id: cardId,
            type: 'execution_card',
            agent: data.data?.agent || 'orchestrator',
            action: (data.content || 'Agent:Executing').split(':')[0],
            status: (data.content || 'Agent:Executing').split(':')[1] || 'Executing...',
            subSteps: [],
            isComplete: false
          }];
        });
      } else {
        setLineup(prev => prev.map(a => 
          a.agent === data.data?.agent ? { ...a, status: 'done' } : a
        ));
        setStream(prev => prev.map(item => 
          item.id === `card_${data.data?.step}` 
            ? { ...item, isComplete: true, status: 'Finalized', result: data.data?.result } 
            : item
        ));
      }
    }
    else if (data.phase === 'agent_live_update') {
      const cardId = `card_${data.data?.step}`;
      setStream(prev => prev.map(item => 
        item.id === cardId 
          ? { ...item, liveLogs: [...(item.liveLogs || []), { message: data.content, type: data.data?.type || 'info' }] } 
          : item
      ));
    }
    else if (data.phase === 'sub_step') {
      setStream(prev => {
        const lastExecIdx = [...prev].reverse().findIndex(i => i.type === 'execution_card');
        if (lastExecIdx === -1) return prev;
        const actualIdx = prev.length - 1 - lastExecIdx;
        const newStream = [...prev];
        newStream[actualIdx] = { 
          ...newStream[actualIdx], 
          subSteps: [...(newStream[actualIdx].subSteps || []), data.content] 
        };
        return newStream;
      });
    }
    else if (data.phase === 'chatter') {
      setStream(prev => [...prev, { 
        type: 'chatter', 
        content: data.content, 
        agent: data.data?.agent, 
        role: data.data?.role 
      }]);
    }
    else if (data.phase === 'calendar_snapshot') {
      setStream(prev => [...prev, {
        type: 'calendar_snapshot',
        scheduledAt: data.data?.scheduledAt,
        taskTitle: data.data?.taskTitle
      }]);
    }
    else if (data.phase === 'timeline_snapshot') {
      setStream(prev => [...prev, {
        type: 'timeline_snapshot',
        tasks: data.data?.tasks || [],
        requiresInput: data.data?.requires_input
      }]);
    }
    else if (data.phase === 'time_scheduled') {
      setLineup(prev => prev.map(a =>
        a.agent === 'time_agent' ? { ...a, status: 'done' } : a
      ));
      setStream(prev => [...prev, {
        type: 'agent_result',
        agent: 'time_agent',
        task: 'schedule_mission',
        result: {
          message: data.content,
          timeData: {
            scheduledAt: data.data?.scheduledAt,
            title: data.data?.title,
            countdown: data.data?.countdown,
            tasks: data.data?.tasks
          }
        }
      }]);
    }
    else if (data.phase === 'comm_result') {
      // Rich structured result from the Communication Agent
      // Stored on the stream as an agent_result entry so AgentResultCard can render it
      setLineup(prev => prev.map(a =>
        a.agent === 'communication_agent' ? { ...a, status: 'done' } : a
      ));
      setStream(prev => [...prev, {
        type: 'agent_result',
        agent: 'communication_agent',
        task: data.data?.intent || 'send_message',
        result: {
          message: data.content,
          commData: {
            intent: data.data?.intent,
            platform: data.data?.platform,
            recipients: data.data?.recipients || [],
            status: data.data?.status,
            draft: data.data?.draft,
            meetingUrl: data.data?.meetingUrl,
            campaignStats: data.data?.campaignStats,
            message: data.content
          }
        }
      }]);
    }
    else if (data.phase === 'subtask_complete') {
      setStream(prev => {
        const updated = prev.map(item => 
          item.type === 'execution_card' && !item.isComplete
            ? { ...item, isComplete: true, status: 'Finalized' }
            : item
        );
        return [...updated, {
          type: 'subtask_complete',
          content: data.content
        }];
      });
    }
    else if (data.phase === 'complete') {
      setIsExecuting(false);
      setStream(prev => {
        const updated = prev.map(item => 
          item.type === 'execution_card' && !item.isComplete
            ? { ...item, isComplete: true, status: 'Finalized' }
            : item
        );
        if (data.data?.isChat) {
          return [...updated, { type: 'orchestrator', content: data.content }];
        }
        return [...updated, { 
          type: 'completion', 
          content: 'Mission Successful', 
          summary: data.content,
          isScheduled: data.data?.isScheduled,
          deliverables: data.data?.deliverables || [],
          result: { message: data.content }
        }];
      });
    }
  };
  // Multi-agent results array — each entry: { agent, task, result }
  const [agentResults, setAgentResults] = useState([]);
  // Legacy single-result kept for backward compat
  const [executionResult, setExecutionResult] = useState(null);

  useEffect(() => {
    let interval;
    if (isProcessingBuffer) {
      interval = setInterval(() => {
        if (incomingBuffer.current.length > 0) {
          const next = incomingBuffer.current.shift();
          processDataChunk(next);
        } else if (!isExecuting) {
          // Buffer empty and execution complete — stop processing
          setIsProcessingBuffer(false);
        }
        // If buffer empty but still executing — keep waiting for more SSE data (do nothing)
      }, 600);
    }
    return () => clearInterval(interval);
  }, [isProcessingBuffer, isExecuting]);
  
  const scrollRef = useRef(null);

  const scrollToBottom = () => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  };

  useEffect(() => { scrollToBottom(); }, [stream]);

  // Load history into stream
  useEffect(() => {
    if (socket && activeChatId) {
      // Join the chat room to receive autonomous background updates
      socket.emit('join-room', activeChatId);
      console.log(`[Socket] Subscribed to chat updates for: ${activeChatId}`);

      const onConnect = () => {
        console.log(`[Socket] Re-joining room: ${activeChatId}`);
        socket.emit('join-room', activeChatId);
      };

      socket.on('connect', onConnect);
      return () => socket.off('connect', onConnect);
    }
  }, [socket, activeChatId]);

  // Always listen for orchestra_update so background worker events (like FollowUpWorker)
  // appear in the stream even if the user is in the empty state.
  useEffect(() => {
    if (socket) {
      const handleSocketUpdate = (data) => {
        console.log("[Socket] Received Autonomous Update:", data.phase);
        processDataChunk(data);
        
        if (data.phase === 'complete' || data.phase === 'error') {
            setIsExecuting(false);
            setIsProcessingBuffer(false);
        }
      };

      socket.on('orchestra_update', handleSocketUpdate);
      return () => socket.off('orchestra_update', handleSocketUpdate);
    }
  }, [socket]);

  useEffect(() => {
    if (activeChatId && user?.token) {
      if (isNewlyCreatedChat.current) {
        isNewlyCreatedChat.current = false;
        return; // Skip fetching history for newly created chat to preserve live agent cards
      }
      setStream([]);
      setIsLoading(true);
      const fetchMessages = async () => {
        try {
          const res = await fetch(`${API_BASE_URL}/api/orchestrator/chat/${activeChatId}`, {
            headers: { 'Authorization': `Bearer ${user.token}` }
          });
          if (res.ok) {
            const data = await res.json();
            const mapped = [];
            data.forEach(m => {
              if (m.type === "calendar_snapshot") {
                // Render the calendar snapshot block
                mapped.push({
                  type: "calendar_snapshot",
                  scheduledAt: m.metadata?.scheduledAt,
                  taskTitle: m.metadata?.taskTitle,
                  taskId: m.metadata?.taskId,
                  isHistory: true
                });
                // Also push the text content so they see what the agent said
                mapped.push({
                  type: 'orchestrator',
                  content: m.content
                });
              } else if (m.type === "timeline_snapshot") {
                mapped.push({
                  type: "timeline_snapshot",
                  tasks: m.metadata?.tasks || [],
                  requiresInput: m.metadata?.requiresInput
                });
                mapped.push({
                  type: 'orchestrator',
                  content: m.content
                });
              } else {
                mapped.push({
                  type: m.sender ? 'user' : 'orchestrator',
                  content: m.content
                });
              }
            });
            setStream(mapped);
          }
        } catch (err) { console.error(err); }
        finally { setIsLoading(false); }
      };
      fetchMessages();
    } else {
      setStream([]);
    }
  }, [activeChatId, user?.token]);


  const handleIntentClick = (intentType) => {
    if (!user) {
      setShowLoginModal(true);
      return;
    }
    setPrompt(`${intentType}: `);
  };

  const handleConnectGmail = async () => {
    if (!user) {
      setShowLoginModal(true);
      return;
    }
    try {
      let token = null;
      try {
        const userDataStr = localStorage.getItem('nurotra_user');
        if (userDataStr) {
          const userData = JSON.parse(userDataStr);
          token = userData.token;
        }
      } catch (e) {
        console.error("Gmail Auth: LocalStorage parse failed", e);
      }
      const config = token ? { headers: { Authorization: `Bearer ${token}` } } : {};
      const res = await axios.get(`${API_BASE_URL}/api/integrations/google/auth`, config);
      if (res.data.url) {
        window.location.href = res.data.url;
      }
    } catch (e) {
      console.error("Gmail Auth Error", e);
      alert("Failed to start Gmail connection. Make sure backend is running.");
    }
  };

  const handleSlackClick = () => {
    if (isSlackConnected) {
      const shouldReconnect = window.confirm(
        "✅ Slack is already connected and active!\n\nClick OK if you want to reconnect or link a different Slack workspace."
      );
      if (!shouldReconnect) return;
    }
    handleConnectSlack();
  };

  const handleConnectSlack = async () => {
    if (!user) {
      setShowLoginModal(true);
      return;
    }
    try {
      let token = null;
      try {
        const userDataStr = localStorage.getItem('nurotra_user');
        if (userDataStr) {
          const userData = JSON.parse(userDataStr);
          token = userData.token;
        }
      } catch (e) {
        console.error("Slack Auth: LocalStorage parse failed", e);
      }
      const config = token ? { headers: { Authorization: `Bearer ${token}` } } : {};
      const res = await axios.get(`${API_BASE_URL}/api/integrations/slack/auth`, config);
      if (res.data.url) {
        window.location.href = res.data.url;
      }
    } catch (e) {
      console.error("Slack Auth Error", e);
      alert("Failed to start Slack connection. Make sure backend is running.");
    }
  };

  const executePrompt = async (payloadPrompt) => {
    if (!payloadPrompt.trim() || isLoading || isExecuting) return;
    if (!user) {
      setShowLoginModal(true);
      return;
    }

    const token = user?.token;
    if (!token) {
      setStream(prev => [...prev, { type: 'orchestrator', content: 'Authentication error. Please log in again.', isError: true }]);
      return;
    }

    setPrompt("");
    // Immediately show the user's message in the stream (with attachment previews)
    const attachmentPreviews = attachments.map(f => ({
      name: f.name,
      type: f.type,
      url: f.type.startsWith('image/') ? URL.createObjectURL(f) : null
    }));
    setStream(prev => [...prev, { type: 'user', content: payloadPrompt, attachments: attachmentPreviews }]);
    setIsLoading(true);

    // ─────────────────────────────────────────────────────────────────────
    // STAGE 1: GUARD LAYER — Context-aware intent classification.
    // This determines WHETHER the prompt is a task or just conversation.
    // ─────────────────────────────────────────────────────────────────────
    let guardDecision = null;
    let currentChatId = activeChatId;

    try {
      const intentRes = await fetch(`${API_BASE_URL}/api/orchestrator/intent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          prompt: payloadPrompt,
          history: stream.slice(-10),
          chatId: currentChatId,
          hasAttachments: attachments.length > 0,
          attachmentTypes: attachments.map(f => f.type)
        })
      });

      if (intentRes.ok) {
        guardDecision = await intentRes.json();

        // Sync the chat ID that the Guard Layer created/resolved
        if (guardDecision.chatId) {
          currentChatId = guardDecision.chatId;
          if (!activeChatId) {
            isNewlyCreatedChat.current = true;
            setActiveChatId(guardDecision.chatId);
            if (onChatCreated) onChatCreated();
          }
        }
      }
    } catch (intentErr) {
      // Guard Layer failed — fall through to NOO execution gracefully
      console.warn('[Guard] Intent classification failed, routing directly to NOO:', intentErr.message);
      guardDecision = null;
    }

    // ─────────────────────────────────────────────────────────────────────
    // STAGE 2A: DIRECT RESPONSE — Small talk, basic Q&A, or out-of-scope.
    // Short-circuit here. Do NOT start the execution pipeline.
    // ─────────────────────────────────────────────────────────────────────
    if (guardDecision && guardDecision.response_strategy !== 'ROUTE_TO_SYSTEM') {
      const reply = guardDecision.response || "I'm not sure how to help with that. Try asking me to create a document, manage a workflow, or send a communication.";
      setStream(prev => [...prev, { type: 'orchestrator', content: reply }]);
      setIsLoading(false);
      return; // STOP — no NOO execution, no SSE stream
    }

    // ─────────────────────────────────────────────────────────────────────
    // STAGE 2B: ROUTE_TO_SYSTEM — This is an actual task. Start NOO.
    // ─────────────────────────────────────────────────────────────────────
    setIsExecuting(true);
    setIsProcessingBuffer(true);
    incomingBuffer.current = [];

    // Safety timeout: force-reset stuck state after 15 minutes
    const safetyTimer = setTimeout(() => {
      setIsExecuting(false);
      setIsProcessingBuffer(false);
      setStream(prev => [
        ...prev,
        { type: 'orchestrator', content: "Request timed out. Please try again.", isError: true }
      ]);
    }, 900000);

    try {
      const formData = new FormData();
      formData.append('prompt', payloadPrompt);
      formData.append('history', JSON.stringify(stream.slice(-10)));
      if (currentChatId) formData.append('chatId', currentChatId);
      if (guardDecision) formData.append('guardDecision', JSON.stringify(guardDecision));
      
      attachments.forEach(file => {
        formData.append('files', file);
      });

      // Clear attachments immediately after preparing request
      setAttachments([]);

      const response = await fetch(`${API_BASE_URL}/api/orchestrator/execute`, {
        method: 'POST',
        headers: { 
          'Authorization': `Bearer ${token}`
        },
        body: formData
      });

      if (!response.ok) {
        throw new Error(`Server error: ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      setIsLoading(false);

      let sseBuffer = '';
      let streamDone = false;
      while (!streamDone) {
        const { done, value } = await reader.read();
        if (done) {
          streamDone = true;
          break;
        }

        sseBuffer += decoder.decode(value, { stream: true });
        const parts = sseBuffer.split('\n\n');
        // Keep the last incomplete fragment in sseBuffer
        sseBuffer = parts.pop() || '';

        for (const part of parts) {
          const lines = part.split('\n');
          for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed.startsWith('data: ')) {
              try {
                const data = JSON.parse(trimmed.substring(6));
                incomingBuffer.current.push(data);

                if (data.phase === 'complete' || data.phase === 'error') {
                  streamDone = true;
                  if (data.phase === 'complete' && data.data?.chatId && !activeChatId) {
                    isNewlyCreatedChat.current = true;
                    setActiveChatId(data.data.chatId);
                    if (onChatCreated) onChatCreated();
                  }
                }
              } catch (e) {
                console.warn('[SSE] Chunk parse error (skipping malformed segment):', e.message);
              }
            }
          }
        }
      }

      // Wait for buffer to finish processing then clean up
      const waitForBuffer = () => {
        if (incomingBuffer.current.length === 0) {
          clearTimeout(safetyTimer);
          setIsExecuting(false);
        } else {
          setTimeout(waitForBuffer, 300);
        }
      };
      setTimeout(waitForBuffer, 300);

    } catch (e) {
      console.error('[Orchestrator] Fetch error:', e);
      clearTimeout(safetyTimer);
      setStream(prev => [...prev, { type: 'orchestrator', content: `Error: ${e.message || 'Unable to connect to server.'}`, isError: true }]);
      setIsExecuting(false);
      setIsProcessingBuffer(false);
    } finally {
      setIsLoading(false);
    }
  };


  const handleSend = () => {
    const p = prompt.trim();
    // Allow sending with just attachments (no text required)
    if ((!p && attachments.length < 1) || isLoading || isExecuting) return;
    executePrompt(p || '[Attached files]');
  };

  const handleSendWithPrompt = (p) => {
    if (!p.trim() || isLoading || isExecuting) return;
    executePrompt(p);
  };

  return (
    <div className="orchestrator-chat-area interacted" style={{ display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--orchestra-bg)', color: 'white' }}>
      
      {/* Unified Stream Area */}
      <div className="chat-history-scroll-area unified-orchestra-stream" ref={scrollRef} style={{ flexGrow: 1, overflowY: 'auto' }}>
        
        {stream.length === 0 && !isLoading && (
           <div className="orchestrator-empty-state" style={{ margin: 'auto', textAlign: 'left', maxWidth: '1000px', width: '100%', padding: '40px 0' }}>
              <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.6 }}>
                <h1 className="hero-greeting" style={{ fontSize: '2.5rem', fontWeight: '400', marginBottom: '10px', color: 'white', textAlign: 'center' }}>
                  Hey {user?.name ? user.name.split(' ')[0] : 'there'},
                </h1>
                <h2 className="hero-sub" style={{ fontSize: '3.5rem', fontWeight: '800', marginBottom: '80px', letterSpacing: '-1.5px', background: 'linear-gradient(to right, #a855f7, #3b82f6)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', textAlign: 'center' }}>
                  Ready to Lock In!
                </h2>
                
                <ul className="feature-roadmap" style={{ listStyle: 'none', padding: 0, display: 'flex', flexDirection: 'column', gap: '20px' }}>
                  {[
                    { label: "Generate a report and research analysis on the Bhagavad Gita.", prompt: "Generate a report and research analysis on the Bhagavad Gita." },
                    { label: "Create a ppt on image attached lecture plan and send it to example.gmail.com", prompt: "Create a ppt on image attached lecture plan and send it to example.gmail.com" },
                    { label: "Save example1.gmail.com, example2.gmail.com & example3.gmail.com as Team xyz.", prompt: "Save example1.gmail.com, example2.gmail.com & example3.gmail.com as Team xyz." },
                    { label: "Create a report on sales vs marketing and their application to organisations and send it to Team xyz after 10 min.", prompt: "Create a report on sales vs marketing and their application to organisations and send it to Team xyz after 10 min." }
                  ].map((feature, i) => (
                    <motion.li 
                      key={i} 
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.6 + i * 0.15, duration: 0.4 }}
                      whileHover={{ scale: 1.03, x: 10, color: '#fff', textShadow: '0 0 10px rgba(255,255,255,0.5)' }}
                      onClick={() => {
                        setPrompt(feature.prompt);
                        textareaRef.current?.focus();
                      }}
                      style={{ display: 'flex', alignItems: 'center', gap: '15px', color: 'rgba(255,255,255,0.7)', fontSize: '1.1rem', cursor: 'pointer', transition: 'all 0.2s ease' }}
                      className="feature-item-link"
                    >
                      <span style={{ color: '#a855f7', fontWeight: 'bold' }}>→</span>
                      {feature.label}
                    </motion.li>
                  ))}
                </ul>
              </motion.div>
           </div>
        )}

        {stream.map((item, index) => {
          if (item.type === 'user') return (
            <div key={index} className="stream-msg user" style={{ marginBottom: '10px' }}>
              {/* Render attached images as thumbnails in the user bubble */}
              {item.attachments && item.attachments.length > 0 && (
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: item.content ? '8px' : '0' }}>
                  {item.attachments.map((att, aIdx) => (
                    att.url ? (
                      <img key={aIdx} src={att.url} alt={att.name} style={{ maxWidth: '120px', maxHeight: '120px', borderRadius: '8px', objectFit: 'cover', border: '1px solid rgba(255,255,255,0.1)' }} />
                    ) : (
                      <div key={aIdx} style={{ padding: '6px 12px', background: 'rgba(255,255,255,0.08)', borderRadius: '8px', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <FileText size={14} /> {att.name}
                      </div>
                    )
                  ))}
                </div>
              )}
              {item.content && item.content !== '[Attached files]' && item.content}
            </div>
          );
          
          if (item.type === 'orchestrator') return (
            <div key={index} className="stream-msg orchestrator" style={{ display: 'flex', gap: '15px' }}>
              <div className="msg-icon" style={{ minWidth: '32px', height: '32px', borderRadius: '50%', background: 'rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Bot size={18} color="var(--accent-primary)" />
              </div>
              <div className="msg-text" style={{ paddingTop: '5px' }}>
                <ReactMarkdown>{item.content}</ReactMarkdown>
              </div>
            </div>
          );
          
          if (item.type === 'lineup') return <TeamLineup key={index} agents={lineup} />;
          
          if (item.type === 'thought') return (
            <motion.div key={index} className="agent-thought" style={{ marginLeft: '47px' }}>
              <Sparkles size={14} color="var(--thought-text)" />
              <span>{item.content}</span>
            </motion.div>
          );
          
          if (item.type === 'calendar_snapshot') return (
             <NurotraCalendarSnapshot key={index} scheduledAt={item.scheduledAt} taskTitle={item.taskTitle} taskId={item.taskId} isHistory={item.isHistory} />
          );

          if (item.type === 'timeline_snapshot') return (
             <NurotraTimelineSnapshot key={index} tasks={item.tasks} requiresInput={item.requiresInput} />
          );

          if (item.type === 'time_scheduled') return (
             <div key={index} className="noo-message-block">
               <NurotraCalendar scheduledAt={item.timeData?.scheduledAt} tasks={item.timeData?.tasks} />
             </div>
          );

          if (item.type === 'debrief_snapshot') return (
             <motion.div 
               key={index} 
               initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} 
               style={{ 
                 background: 'rgba(16, 227, 178, 0.05)', 
                 border: '1px solid rgba(16, 227, 178, 0.3)', 
                 borderRadius: '12px', padding: '16px', margin: '16px 0', marginLeft: '47px' 
               }}
             >
               <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                 <Clock size={16} color="#10e3b2" />
                 <span style={{ fontSize: '0.85rem', color: '#10e3b2', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '1px' }}>Time Agent Debrief</span>
               </div>
               <div style={{ fontSize: '0.9rem', color: '#f3f4f6', marginBottom: '12px' }}>
                 Session complete. Here is the status of your active workflows:
               </div>
               <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                 {item.data?.tasks?.map((t, i) => (
                   <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px', background: 'rgba(255,255,255,0.03)', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
                     <span style={{ color: '#e2e8f0', fontSize: '0.85rem', fontWeight: '500' }}>{t.title}</span>
                     <span style={{ color: t.status === 'in-progress' ? '#a855f7' : '#94a3b8', fontSize: '0.75rem', fontWeight: '700', textTransform: 'uppercase' }}>{t.status}</span>
                   </div>
                 ))}
                 {(!item.data?.tasks || item.data?.tasks.length === 0) && (
                    <span style={{ color: '#94a3b8', fontSize: '0.85rem', fontStyle: 'italic' }}>No active workflows. All clear.</span>
                 )}
               </div>
             </motion.div>
          );
          
          if (item.type === 'chatter') {
            const AgentIcon = {
              docs_agent: FileText,
              action_agent: Globe,
              time_agent: Clock,
              communication_agent: MessageSquare,
              orchestrator: Bot
            }[item.agent] || Bot;

            const agentColor = item.agent === 'docs_agent' ? '#3b82f6' : (item.agent === 'action_agent' ? '#10e3b2' : (item.agent === 'time_agent' ? '#a855f7' : '#ec4899'));

            return (
              <motion.div 
                key={index} 
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                style={{ 
                  marginLeft: '47px', 
                  marginBottom: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <AgentIcon size={14} style={{ color: agentColor }} />
                  <div style={{ 
                    fontSize: '0.7rem', 
                    fontWeight: '900', 
                    color: agentColor,
                    textTransform: 'uppercase',
                    letterSpacing: '1px'
                  }}>
                    {item.agent?.replace('_', ' ')}
                  </div>
                </div>
                <div style={{ 
                  background: 'rgba(255,255,255,0.03)', 
                  padding: '4px 12px', 
                  borderRadius: '12px', 
                  fontSize: '0.85rem', 
                  color: 'rgba(255,255,255,0.8)',
                  border: '1px solid rgba(255,255,255,0.05)'
                }}>
                  {item.content}
                </div>
              </motion.div>
            );
          }

          if (item.type === 'narrative') {
            // Find if this is the absolute latest narrative in the stream
            const narrativeIndices = stream.map((it, idx) => it.type === 'narrative' ? idx : -1).filter(idx => idx !== -1);
            const isLatest = index === narrativeIndices[narrativeIndices.length - 1];
            const isActive = isLatest && isExecuting;
            const cleanContent = (item.content || '').replace(/\.\.\.$/, '');

            return (
              <motion.div 
                key={index} 
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                className="narrative-note" 
                style={{ marginLeft: '47px' }}
              >
                {isActive ? (
                  <Loader2 size={14} className="animate-spin" style={{ color: 'inherit' }} />
                ) : (
                  <CheckCircle2 size={14} style={{ color: 'var(--accent-primary)' }} />
                )}
                <TypewriterText 
                  text={cleanContent} 
                  className={isActive ? "pulsing-dots" : ""} 
                  speed={10}
                />
              </motion.div>
            );
          }
          
          if (item.type === 'execution_card') return (
            <div key={item.id} style={{ marginLeft: '47px' }}>
              <AgentExecutionBlock {...item} />
            </div>
          );

          if (item.type === 'agent_result') return (
            <div key={index} style={{ marginLeft: '47px', marginBottom: '20px' }}>
              <AgentResultCard entry={item} />
            </div>
          );
          
          if (item.type === 'subtask_complete') return (
            <motion.div key={index} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} style={{ marginLeft: '47px', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px', color: '#10b981', fontSize: '0.85rem', fontWeight: '600', background: 'rgba(16, 185, 129, 0.06)', border: '1px solid rgba(16, 185, 129, 0.2)', borderRadius: '10px', padding: '8px 14px', width: 'fit-content' }}>
              <span>{item.content || 'Step completed'}</span>
            </motion.div>
          );

          if (item.type === 'completion') {
            const isClarification = item.summary?.includes('Awaiting clarification');
            const blockColor = isClarification ? '#f59e0b' : '#10b981';
            const blockTitle = isClarification ? 'Clarification Needed' : (item.isScheduled ? 'Mission Scheduled' : 'Mission Accomplished');
            const blockDesc = isClarification ? 'Mission parameters are underspecified. Awaiting your input to proceed.' : 'The requested task workflow has been finalized and verified by the Nurotra Workforce.';
            
            return (
            <motion.div key={index} className="completion-block" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} style={{ textAlign: 'left', background: 'rgba(15, 23, 42, 0.7)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '20px', padding: '28px 32px', marginBottom: '24px', backdropFilter: 'blur(12px)' }}>
              <div className="completion-title" style={{ textAlign: 'left', margin: 0, fontSize: '1.35rem', fontWeight: '800', color: blockColor, letterSpacing: '-0.5px' }}>
                {blockTitle}
              </div>
              <p style={{ textAlign: 'left', color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: '6px', marginBottom: '20px' }}>{blockDesc}</p>
              
              {item.result?.message && (
                <div style={{ 
                  textAlign: 'left',
                  background: 'rgba(255, 255, 255, 0.02)', 
                  border: '1px solid rgba(255, 255, 255, 0.06)', 
                  borderRadius: '16px', 
                  padding: '24px',
                  marginBottom: '24px',
                  fontSize: '0.95rem',
                  lineHeight: '1.65',
                  color: 'rgba(255, 255, 255, 0.95)'
                }}>
                  <div style={{ textAlign: 'left', fontSize: '0.75rem', fontWeight: '800', color: 'var(--accent-primary)', marginBottom: '14px', textTransform: 'uppercase', letterSpacing: '1.5px' }}>Final Mission Summary</div>
                  <div style={{ textAlign: 'left' }}>
                    <ReactMarkdown>{item.result.message}</ReactMarkdown>
                  </div>
                </div>
              )}

              {item.deliverables && item.deliverables.length > 0 && (
                <>
                  <style>{`
                    .export-dropdown-container:hover .export-menu {
                      display: block !important;
                      animation: slideUp 0.2s ease-out;
                    }
                    @keyframes slideUp {
                      from { opacity: 0; transform: translateY(10px); }
                      to { opacity: 1; transform: translateY(0); }
                    }
                  `}</style>
                  <div className="deliverables-grid" style={{ 
                    display: 'grid', 
                    gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', 
                    gap: '20px', 
                    marginTop: '24px' 
                  }}>
                    {item.deliverables.map((doc, dIdx) => (
                      <motion.div 
                        key={dIdx}
                        className="deliverable-card"
                        whileHover={{ y: -5, boxShadow: '0 20px 40px rgba(0,0,0,0.4)' }}
                        style={{ 
                          background: 'rgba(255, 255, 255, 0.03)', 
                          border: '1px solid rgba(255, 255, 255, 0.08)', 
                          borderRadius: '24px', 
                          padding: '24px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '16px',
                          backdropFilter: 'blur(10px)',
                          position: 'relative'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                          <div style={{ 
                            padding: '12px', 
                            background: 'rgba(59, 130, 246, 0.1)', 
                            borderRadius: '16px', 
                            color: '#3b82f6',
                            boxShadow: '0 8px 16px rgba(59, 130, 246, 0.1)'
                          }}>
                            <FileText size={28} />
                          </div>
                          <div style={{ overflow: 'hidden' }}>
                            <div style={{ color: 'white', fontWeight: '700', fontSize: '1.05rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{doc.name}</div>
                            <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '1px', marginTop: '4px' }}>{doc.type || 'Document'} • Finalized</div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', marginTop: '8px' }}>
                          <button 
                            onClick={() => workspaceService.downloadFile(doc.id, doc.name)}
                            style={{
                              flex: 1,
                              padding: '14px',
                              borderRadius: '16px',
                              background: 'var(--accent-primary)',
                              color: '#000',
                              border: 'none',
                              fontSize: '0.9rem',
                              fontWeight: '800',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '10px',
                              transition: 'all 0.2s'
                            }}
                            onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.02)'}
                            onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
                          >
                            <ArrowUp size={18} style={{ transform: 'rotate(180deg)' }} />
                            Download Report
                          </button>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                </>
              )}

              {/* ── Multi-Agent Result Cards ── */}
              {agentResults.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '24px' }}>
                  {agentResults.map((entry, idx) => (
                    <AgentResultCard key={idx} entry={entry} />
                  ))}
                </div>
              )}
            </motion.div>
            );
          }
          return null;
        })}

        {isLoading && (
          <div style={{ alignSelf: 'flex-start', padding: '20px 44px' }}>
            <Loader2 size={28} className="animate-spin text-gray-600" />
          </div>
        )}
      </div>

      {/* Floating Input Area */}
      <div className="master-input-wrapper" style={{ padding: '20px', background: 'transparent' }}>
        <div className="master-input-container" style={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '24px', boxShadow: '0 20px 50px rgba(0,0,0,0.5)', backdropFilter: 'blur(20px)' }}>
          <div className="master-input-inner" style={{ padding: '12px 20px' }}>
            {attachments.length > 0 && (
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', paddingBottom: '10px', marginBottom: '10px', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                {attachments.map((file, i) => (
                  <div key={i} style={{ position: 'relative', background: 'rgba(255,255,255,0.05)', padding: '6px 12px', borderRadius: '12px', display: 'flex', alignItems: 'center', gap: '8px', border: '1px solid rgba(255,255,255,0.1)' }}>
                    {file.type.startsWith('image/') ? (
                      <img src={URL.createObjectURL(file)} alt="preview" style={{ width: '24px', height: '24px', objectFit: 'cover', borderRadius: '4px' }} />
                    ) : (
                      <FileText size={16} color="#a855f7" />
                    )}
                    <span style={{ fontSize: '0.8rem', color: '#e5e7eb', maxWidth: '100px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{file.name}</span>
                    <button 
                      onClick={() => setAttachments(prev => prev.filter((_, idx) => idx !== i))}
                      style={{ background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '2px' }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}

            <textarea
              ref={textareaRef}
              className="master-textarea"
              placeholder="What are we Executing today with Nurotra..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              disabled={isLoading || isExecuting}
              style={{ background: 'transparent', border: 'none', color: 'white', width: '100%', resize: 'none', minHeight: '60px', outline: 'none', fontSize: '1.1rem', fontFamily: 'inherit' }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
            />

            <div className="master-input-actions">
              <div className="action-row-left">
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  style={{ display: 'none' }} 
                  multiple 
                  accept="image/*,.pdf,.docx,.xlsx" 
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      const selectedFiles = Array.from(e.target.files);
                      setAttachments(prev => [...prev, ...selectedFiles]);
                      
                      // Clear the input value asynchronously so the same file can be selected again
                      // without corrupting the current File references in Chrome/Edge
                      setTimeout(() => { e.target.value = null; }, 0);
                    }
                  }} 
                />
                <button type="button" className="icon-btn" title="Attach Resources" disabled={isLoading || isExecuting} onClick={() => fileInputRef.current?.click()}>
                  <Plus size={20} />
                </button>
                <button type="button" className="intent-btn" onClick={() => handleIntentClick('Create')} disabled={isLoading || isExecuting}>Create</button>
                <button type="button" className="intent-btn" onClick={() => handleIntentClick('Manage')} disabled={isLoading || isExecuting}>Manage</button>
                <button type="button" className="intent-btn" onClick={() => handleIntentClick('Communicate')} disabled={isLoading || isExecuting}>Communicate</button>
                {user?.gmailEmail ? (
                  <button className="intent-btn" onClick={handleConnectGmail} title="Click to connect a different Gmail account" style={{ background: 'rgba(16, 227, 178, 0.1)', color: '#10e3b2', border: '1px solid rgba(16, 227, 178, 0.3)', cursor: 'pointer' }}>
                    Linked: {user.gmailEmail}
                  </button>
                ) : (
                  <button className="intent-btn" onClick={handleConnectGmail} style={{ background: 'rgba(16, 227, 178, 0.1)', color: '#10e3b2', border: '1px solid currentColor' }} disabled={isLoading || isExecuting}>
                    Connect Gmail
                  </button>
                )}
                {(isSlackConnected || user?.slackIntegration?.accessToken || user?.isSlackConnected || user?.slackConnected || user?.slackBotAccessToken || user?.slackUserId) ? (
                  <button 
                    className="intent-btn" 
                    onClick={handleSlackClick}
                    title="Slack connected to workspace. Click to reconnect or switch workspace"
                    style={{ background: 'rgba(56, 189, 248, 0.1)', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.3)', cursor: 'pointer' }}
                  >
                    Linked: Slack
                  </button>
                ) : (
                  <button className="intent-btn" onClick={handleConnectSlack} style={{ background: 'rgba(56, 189, 248, 0.1)', color: '#38bdf8', border: '1px solid currentColor', cursor: 'pointer' }} disabled={isLoading || isExecuting}>
                    Connect Slack
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', gap: '15px', alignItems: 'center' }}>
                <Mic size={20} style={{ color: 'var(--text-muted)', cursor: 'pointer' }} />
                <button 
                  className="send-btn" 
                  onClick={handleSend}
                  disabled={(!prompt.trim() && attachments.length < 1) || isLoading || isExecuting}
                  style={{ 
                    background: ((prompt.trim() || attachments.length > 0) && !isLoading && !isExecuting) ? '#a855f7' : 'rgba(255,255,255,0.1)', 
                    color: '#fff', border: 'none', width: '40px', height: '40px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.3s ease', cursor: 'pointer', boxShadow: (prompt.trim() && !isLoading && !isExecuting) ? '0 0 15px rgba(168, 85, 247, 0.4)' : 'none' 
                  }}
                >
                  {isLoading || isExecuting ? <Loader2 size={20} className="animate-spin" /> : <ArrowUp size={20} />}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <LoginModal isOpen={showLoginModal} onClose={() => setShowLoginModal(false)} />
    </div>
  );
};

export default OrchestratorChat;
