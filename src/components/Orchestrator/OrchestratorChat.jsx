import React, { useState, useRef, useEffect, useCallback, useLayoutEffect } from 'react';
import { Plus, Mic, MicOff, ArrowUp, ArrowRight, Loader2, Bot, User, CheckCircle2, ChevronDown, ChevronUp, Sparkles, FileText, Download, Globe, Clock, Send, MessageSquare, X } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import useSpeechRecognition from '../../hooks/useSpeechRecognition';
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
import NurotraLogo from '../../assets/NurotraLogo.png';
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

// --- Typewriter Markdown Component for Final Verdict ---
const TypewriterMarkdown = ({ text, speed = 14 }) => {
  const [displayedText, setDisplayedText] = useState("");
  const [isTyping, setIsTyping] = useState(true);

  useEffect(() => {
    if (!text) {
      setDisplayedText("");
      setIsTyping(false);
      return;
    }
    const tokens = text.split(/(\s+)/);
    let idx = 0;
    setDisplayedText("");
    setIsTyping(true);

    const timer = setInterval(() => {
      if (idx < tokens.length) {
        const step = tokens.length > 180 ? 3 : 1;
        idx = Math.min(idx + step, tokens.length);
        setDisplayedText(tokens.slice(0, idx).join(""));
      } else {
        setDisplayedText(text);
        clearInterval(timer);
        setIsTyping(false);
      }
    }, speed);

    return () => clearInterval(timer);
  }, [text, speed]);

  return (
    <div className="final-verdict-typewriter" style={{ textAlign: 'left', fontSize: '0.95rem', lineHeight: '1.68', color: 'var(--nuro-black)' }}>
      <ReactMarkdown>{displayedText}</ReactMarkdown>
      {isTyping && <span className="typing-cursor" style={{ color: 'var(--nuro-deep-blue)' }}>▋</span>}
    </div>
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
      default: return (
        <img 
          src={NurotraLogo} 
          alt="Nurotra" 
          style={{ 
            width: '18px', 
            height: '18px', 
            objectFit: 'contain', 
            filter: 'invert(24%) sepia(35%) saturate(1637%) hue-rotate(178deg) brightness(92%) contrast(93%)' 
          }} 
        />
      );
    }
  };

  return (
    <motion.div
      className="execution-block"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      style={{ padding: '14px 0', borderBottom: '1px solid rgba(17, 17, 17, 0.08)' }}
    >
      <div className="block-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }} onClick={() => setIsExpanded(!isExpanded)}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ color: 'var(--accent-primary)', opacity: 0.9 }}>{getAgentIcon(agent)}</div>
          <div style={{ fontWeight: '700', fontSize: '0.9rem', color: 'var(--text-main)', letterSpacing: '0.04em' }}>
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
          {isComplete ? <CheckCircle2 size={16} color="var(--accent-primary)" /> : <Loader2 size={16} className="animate-spin" color="var(--accent-primary)" />}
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
              background: 'var(--nuro-dark-section, #171614)',
              borderRadius: '10px',
              border: '1px solid rgba(0, 0, 0, 0.1)',
              padding: '14px',
              fontFamily: 'ui-monospace, SFMono-Regular, monospace',
              fontSize: '0.8rem',
              color: 'var(--nuro-cream, #F7F3EA)'
            }}>
              {liveLogs.length > 0 ? (
                liveLogs.map((log, i) => (
                  <div key={i} style={{ color: log.type === 'error' ? '#ef4444' : 'rgba(247, 243, 234, 0.85)', marginBottom: '4px' }}>
                    <span style={{ opacity: 0.4, color: 'var(--nuro-soft-blue, #9EBDDC)' }}>&gt;</span>
                    <span style={{ marginLeft: '8px' }}>{log.message}</span>
                  </div>
                ))
              ) : (
                <div style={{ opacity: 0.5, color: 'var(--nuro-cream, #F7F3EA)' }}>Establishing workspace uplink...</div>
              )}
            </div>

            <div style={{ marginTop: '12px' }}>
              {subSteps.map((step, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '4px 0', fontSize: '0.8rem', color: 'var(--nuro-warm-gray, #6B665F)' }}>
                  <div style={{ width: '5px', height: '5px', borderRadius: '50%', background: 'var(--accent-primary)' }} />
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
      <div style={{ padding: '6px 14px', background: 'var(--nuro-pale-blue, #E2ECF6)', border: '1px solid var(--nuro-soft-blue, #9EBDDC)', borderRadius: '10px', fontFamily: 'monospace', fontSize: '1.2rem', fontWeight: '800', color: 'var(--nuro-deep-blue, #18487A)', letterSpacing: '2px' }}>
        {timeLeft}
      </div>
      <span style={{ fontSize: '0.72rem', color: 'var(--nuro-warm-gray, #6B665F)', textTransform: 'uppercase', letterSpacing: '1px', fontWeight: '600' }}>Time Left to Execution</span>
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
        window.location.href = `/?chatId=${res.chatId}`;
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
          border: isSelected ? '1px solid var(--nuro-deep-blue)' : (isTarget ? '1px solid var(--nuro-deep-blue)' : '1px solid rgba(17,17,17,0.08)'),
          borderRadius: '10px',
          background: isSelected ? 'var(--nuro-pale-blue)' : (isTarget ? 'var(--nuro-deep-blue)' : 'var(--nuro-warm-cream)'),
          height: '100%', minHeight: '40px',
          cursor: 'pointer',
          transition: 'all 0.2s ease'
        }}>
        <span className="ta-day__num" style={{ fontSize: '0.85rem', color: isSelected ? 'var(--nuro-deep-blue)' : (isTarget ? 'var(--nuro-white)' : 'var(--nuro-warm-gray)'), fontWeight: (isTarget || isSelected) ? '700' : '500' }}>{String(i).padStart(2, '0')}</span>
        {isTarget && (
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} style={{ position: 'absolute', bottom: '6px', width: '4px', height: '4px', borderRadius: '50%', background: 'var(--nuro-white)' }} />
        )}
      </div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="ta-snapshot" style={{ margin: '15px 0 15px 47px', padding: '18px', background: 'var(--nuro-white)', border: '1px solid rgba(17,17,17,0.08)', borderRadius: '16px', boxShadow: '0 4px 16px rgba(0,0,0,0.03)' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <Clock size={16} color="var(--nuro-deep-blue)" />
            <span style={{ fontSize: '0.82rem', fontWeight: '700', color: 'var(--nuro-deep-blue)', textTransform: 'uppercase', letterSpacing: '1px' }}>Time Agent Scheduled</span>
          </div>
          <div style={{ fontSize: '1.05rem', fontWeight: '600', color: 'var(--nuro-black)' }}>{taskTitle || 'Mission Task'}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--nuro-warm-gray)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '2px' }}>Execution Date</div>
          <div style={{ fontSize: '0.95rem', fontWeight: '700', color: 'var(--nuro-deep-blue)' }}>{targetDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</div>
          <div style={{ fontSize: '0.82rem', color: 'var(--nuro-warm-gray)' }}>{targetDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</div>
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
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '16px', padding: '10px 14px', background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.25)', borderRadius: '8px' }}>
          <div style={{ color: '#ef4444' }}>⚠️</div>
          <div style={{ fontSize: '0.8rem', color: '#b91c1c' }}>This task failed to execute because it requires missing context.</div>
        </div>
      )}

      {/* Resume Button logic (for manually triggered restarts on old tasks) */}
      {(isHistory && taskId) && (
        <button onClick={handleResume} disabled={isResuming} style={{ marginTop: '16px', width: '100%', padding: '10px', background: 'var(--nuro-black)', border: 'none', borderRadius: '8px', color: 'var(--nuro-white)', fontSize: '0.85rem', fontWeight: '600', cursor: isResuming ? 'wait' : 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px', transition: 'all 0.2s' }}>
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
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="ta-snapshot" style={{ margin: '15px 0 15px 47px', padding: '18px', background: 'var(--nuro-white)', border: '1px solid rgba(17,17,17,0.08)', borderRadius: '16px', boxShadow: '0 4px 16px rgba(0,0,0,0.03)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
        <Clock size={18} color="var(--nuro-deep-blue)" />
        <span style={{ fontSize: '0.95rem', fontWeight: '700', color: 'var(--nuro-deep-blue)', textTransform: 'uppercase', letterSpacing: '1px' }}>Daily Schedule Generated</span>
      </div>

      {requiresInput && (
        <div style={{ padding: '10px 14px', background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.25)', borderRadius: '8px', marginBottom: '16px', fontSize: '0.85rem', color: '#b91c1c' }}>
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
              padding: '12px', background: 'var(--nuro-warm-cream)',
              border: isVague ? '1px solid rgba(239,68,68,0.3)' : '1px solid rgba(17,17,17,0.06)',
              borderRadius: '8px'
            }}>
              <div style={{
                minWidth: '60px', textAlign: 'center',
                padding: '6px 8px', background: 'var(--nuro-white)', borderRadius: '6px',
                border: '1px solid rgba(17,17,17,0.06)'
              }}>
                <div style={{ fontSize: '0.7rem', color: 'var(--nuro-warm-gray)', textTransform: 'uppercase', marginBottom: '2px' }}>Time</div>
                <div style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--nuro-black)' }}>
                  {tDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>

              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '0.72rem', color: isVague ? '#ef4444' : 'var(--nuro-deep-blue)', fontWeight: '800', letterSpacing: '0.5px', marginBottom: '2px' }}>
                  {agentLabel}
                </div>
                <div style={{ fontSize: '0.88rem', color: 'var(--nuro-black)', lineHeight: 1.45 }}>
                  {task.rawPrompt}
                </div>
                {isVague && (
                  <div style={{ marginTop: '8px', fontSize: '0.75rem', color: '#b91c1c', fontStyle: 'italic' }}>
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
      background: 'var(--nuro-white)',
      borderRadius: '16px',
      padding: '18px',
      border: '1px solid rgba(17, 17, 17, 0.08)',
      boxShadow: '0 4px 16px rgba(0, 0, 0, 0.03)',
      marginTop: '12px'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
        <div style={{
          background: 'var(--nuro-deep-blue)',
          width: '46px',
          height: '46px',
          borderRadius: '12px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--nuro-white)',
          boxShadow: '0 4px 12px rgba(24, 72, 122, 0.25)'
        }}>
          <span style={{ fontSize: '0.65rem', fontWeight: '800', textTransform: 'uppercase', opacity: 0.85 }}>{date.toLocaleString([], { month: 'short' })}</span>
          <span style={{ fontSize: '1.1rem', fontWeight: '900', lineHeight: 1 }}>{date.getDate()}</span>
        </div>
        <div>
          <div style={{ color: 'var(--nuro-black)', fontWeight: '700', fontSize: '0.95rem' }}>{day}</div>
          <div style={{ color: 'var(--nuro-warm-gray)', fontSize: '0.75rem' }}>Nurotra Orchestration Pipeline</div>
        </div>
      </div>

      <div style={{ borderLeft: '2px dashed rgba(24, 72, 122, 0.2)', marginLeft: '22px', paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ position: 'relative' }}>
          <div style={{ position: 'absolute', left: '-27px', top: '0', width: '12px', height: '12px', borderRadius: '50%', background: 'var(--nuro-deep-blue)', border: '2px solid var(--nuro-cream)' }}></div>
          <div style={{ color: 'var(--nuro-deep-blue)', fontSize: '0.72rem', fontWeight: '800', textTransform: 'uppercase', marginBottom: '4px' }}>Now: Intent Mapping</div>
          <div style={{ color: 'var(--nuro-warm-gray)', fontSize: '0.8rem' }}>Phase 1 complete. Intent resolved.</div>
        </div>

        <div style={{ position: 'relative' }}>
          <div style={{ position: 'absolute', left: '-27px', top: '0', width: '12px', height: '12px', borderRadius: '50%', background: 'var(--nuro-soft-blue)', border: '2px solid var(--nuro-cream)' }}></div>
          <div style={{ color: 'var(--nuro-deep-blue)', fontSize: '0.72rem', fontWeight: '800', textTransform: 'uppercase', marginBottom: '4px' }}>Today {time}: Deployment</div>
          <div style={{ background: 'var(--nuro-warm-cream)', border: '1px solid rgba(17, 17, 17, 0.06)', borderRadius: '8px', padding: '10px' }}>
            {tasks && tasks.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {tasks.map((t, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.75rem', color: 'var(--nuro-black)' }}>
                    <span style={{ opacity: 0.5, color: 'var(--nuro-deep-blue)' }}>•</span> {t.action}
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ color: 'var(--nuro-black)', fontSize: '0.75rem' }}>Autonomous Workforce Execution</div>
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
  docs_agent: { label: 'Docs Agent', color: 'var(--nuro-deep-blue, #18487A)', emoji: '📄' },
  action_agent: { label: 'Action Agent', color: '#0284c7', emoji: '⚡' },
  time_agent: { label: 'Time Agent', color: 'var(--nuro-deep-blue, #18487A)', emoji: '🕐' },
  communication_agent: { label: 'Communication Agent', color: '#b45309', emoji: '💬' },
};

const cardBase = {
  padding: '20px',
  borderRadius: '14px',
  display: 'flex',
  flexDirection: 'column',
  gap: '12px',
  background: 'var(--nuro-white, #FFFFFF)',
  border: '1px solid rgba(17, 17, 17, 0.08)',
  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.03)',
};

const AgentResultCard = ({ entry }) => {
  const { agent, task, result } = entry;
  const { user } = useAuth(); // Needed to send token in download request
  const [draftOpen, setDraftOpen] = React.useState(true);
  const meta = AGENT_META[agent] || { label: agent, color: 'var(--nuro-warm-gray, #6B665F)', emoji: '🤖' };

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

  const handleDownload = async (docId, docName, format) => {
    try {
      await workspaceService.downloadFile(docId, docName, format);
    } catch (error) {
      console.error("Download Error:", error);
      alert("Failed to download document. Please ensure you are authenticated.");
    }
  };

  // ── Clarification state (any agent) ──────────────────────────────────────
  if (result?.needs_clarification || result?.intent === 'CLARIFICATION') {
    const question = result.message || result.question || 'Please clarify your request.';
    return (
      <motion.div style={{ ...cardBase, border: '1px solid rgba(217, 119, 6, 0.3)' }}
        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <div style={{ ...headerStyle, color: '#b45309' }}>
          {meta.emoji} {meta.label} — Clarification Needed
        </div>
        <p style={{ color: 'var(--nuro-black)', margin: 0, whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>{question}</p>
      </motion.div>
    );
  }

  // ── Docs Agent ────────────────────────────────────────────────────────────
  if (agent === 'docs_agent') {
    const doc = result?.document;
    const docId = doc?._id || result?.id;
    const docName = doc?.name || result?.fileName || 'Untitled Document';
    const docType = String(doc?.type || result?.type || '').toLowerCase();
    const isPPT = docType.includes('ppt') || docType.includes('presentation') || /\.(pptx?)$/i.test(docName);
    const isExcel = docType.includes('excel') || docType.includes('xlsx') || /\.(xlsx?)$/i.test(docName);

    return (
      <motion.div style={cardBase} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <div style={headerStyle}>{meta.emoji} {meta.label} — {isPPT ? 'Presentation' : isExcel ? 'Spreadsheet' : 'Report'} Generated</div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', background: 'var(--nuro-warm-cream)', border: '1px solid rgba(24, 72, 122, 0.12)', padding: '12px 16px', borderRadius: '12px' }}>
          <span style={{ color: 'var(--nuro-black)', fontSize: '0.92rem', fontWeight: '600' }}>{docName}</span>
          {docId && (
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              {isPPT ? (
                <>
                  <button
                    onClick={() => handleDownload(docId, docName, 'pptx')}
                    style={{ background: 'var(--nuro-black)', color: '#ffffff', padding: '7px 14px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: '600', border: 'none', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', alignItems: 'center', gap: '6px' }}
                    title="Download PowerPoint Presentation"
                  >
                    <FileText size={14} /> PPT
                  </button>
                  <button
                    onClick={() => handleDownload(docId, docName, 'pdf')}
                    style={{ background: 'var(--nuro-pale-blue, #E8F0F8)', color: 'var(--nuro-deep-blue, #18487A)', border: '1px solid rgba(24, 72, 122, 0.25)', padding: '7px 14px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: '600', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', alignItems: 'center', gap: '6px' }}
                    title="Download as PDF"
                  >
                    <Download size={14} /> PDF
                  </button>
                </>
              ) : isExcel ? (
                <>
                  <button
                    onClick={() => handleDownload(docId, docName, 'xlsx')}
                    style={{ background: 'var(--nuro-black)', color: '#ffffff', padding: '7px 14px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: '600', border: 'none', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', alignItems: 'center', gap: '6px' }}
                    title="Download Excel Spreadsheet"
                  >
                    <FileText size={14} /> Excel
                  </button>
                  <button
                    onClick={() => handleDownload(docId, docName, 'pdf')}
                    style={{ background: 'var(--nuro-pale-blue, #E8F0F8)', color: 'var(--nuro-deep-blue, #18487A)', border: '1px solid rgba(24, 72, 122, 0.25)', padding: '7px 14px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: '600', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', alignItems: 'center', gap: '6px' }}
                    title="Download as PDF"
                  >
                    <Download size={14} /> PDF
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={() => handleDownload(docId, docName, 'docx')}
                    style={{ background: 'var(--nuro-black)', color: '#ffffff', padding: '7px 14px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: '600', border: 'none', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', alignItems: 'center', gap: '6px' }}
                    title="Download Word Document"
                  >
                    <FileText size={14} /> Docs
                  </button>
                  <button
                    onClick={() => handleDownload(docId, docName, 'pdf')}
                    style={{ background: 'var(--nuro-pale-blue, #E8F0F8)', color: 'var(--nuro-deep-blue, #18487A)', border: '1px solid rgba(24, 72, 122, 0.25)', padding: '7px 14px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: '600', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', alignItems: 'center', gap: '6px' }}
                    title="Download as PDF"
                  >
                    <Download size={14} /> PDF
                  </button>
                </>
              )}
            </div>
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
      <motion.div style={{ ...cardBase, border: '1px solid rgba(24, 72, 122, 0.16)' }}
        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <div style={headerStyle}>{meta.emoji} {meta.label} — {workflow?.title || intent}</div>
        {actions.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {actions.map((action, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '10px', background: 'var(--nuro-warm-cream)', border: '1px solid rgba(24, 72, 122, 0.08)', padding: '8px 12px', borderRadius: '8px' }}>
                <span style={{ width: '22px', height: '22px', borderRadius: '50%', background: 'var(--nuro-pale-blue)', color: 'var(--nuro-deep-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem', fontWeight: '700', flexShrink: 0 }}>
                  {i + 1}
                </span>
                <span style={{ color: 'var(--nuro-black)', fontSize: '0.88rem' }}>{action.label}</span>
              </div>
            ))}
          </div>
        )}
        {result?.message && (
          <p style={{ color: 'var(--nuro-warm-gray)', margin: 0, fontSize: '0.85rem', whiteSpace: 'pre-wrap', marginTop: '6px' }}>{result.message}</p>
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
      <motion.div style={{ ...cardBase, border: '1px solid rgba(24, 72, 122, 0.18)' }}
        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={headerStyle}>{meta.emoji} {meta.label} — {isScheduled ? 'Mission Scheduled' : 'Schedule Generated'}</div>
          {isScheduled && (
            <div style={{ background: 'var(--nuro-pale-blue)', color: 'var(--nuro-deep-blue)', padding: '4px 12px', borderRadius: '20px', fontSize: '0.72rem', fontWeight: '700', border: '1px solid rgba(24, 72, 122, 0.2)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--nuro-deep-blue)' }}></span>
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
          <p style={{ color: 'var(--nuro-black)', margin: 0, lineHeight: 1.6, fontSize: '0.9rem', marginTop: '12px' }}>{result.message}</p>
        )}

        {isScheduled && (
          <div style={{ fontSize: '0.75rem', color: 'var(--nuro-warm-gray)', fontStyle: 'italic', marginTop: '12px', borderTop: '1px solid rgba(24, 72, 122, 0.1)', paddingTop: '12px' }}>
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
    const status = commData.status || (intent === 'draft_message' ? 'drafted' : 'sent');
    const platform = commData.platform || 'email';
    const recipients = commData.recipients || [];
    const draft = commData.draft || (intent === 'draft_message' ? result?.message : null);
    const meetingUrl = commData.meetingUrl;
    const campaignStats = commData.campaignStats;
    const statusMsg = commData.message || result?.message || '';
    const isDraft = status === 'drafted' || intent === 'draft_message' || !!commData.isDraft;
    const isSent = status === 'sent';

    const PLATFORM_META = {
      email: { label: 'Gmail', color: '#ea4335', bg: 'rgba(234,67,53,0.08)', icon: '✉️' },
      whatsapp: { label: 'WhatsApp', color: '#15803d', bg: 'rgba(21,128,61,0.08)', icon: '💬' },
      sms: { label: 'SMS', color: 'var(--nuro-deep-blue)', bg: 'var(--nuro-pale-blue)', icon: '📱' },
      teams: { label: 'Teams', color: '#4f46e5', bg: 'rgba(79,70,229,0.08)', icon: '🟦' },
    };
    const pm = PLATFORM_META[platform] || PLATFORM_META.email;

    return (
      <motion.div style={{ ...cardBase, border: `1px solid rgba(24, 72, 122, 0.16)` }}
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
        <div style={{ 
          display: 'flex', 
          alignItems: 'center', 
          gap: '10px', 
          padding: '10px 14px', 
          borderRadius: '8px', 
          background: isDraft ? 'rgba(24, 72, 122, 0.08)' : (isSent ? 'var(--nuro-pale-blue)' : 'rgba(220,38,38,0.06)'), 
          border: `1px solid ${isDraft ? 'rgba(24, 72, 122, 0.25)' : (isSent ? 'rgba(24,72,122,0.18)' : 'rgba(220,38,38,0.2)')}` 
        }}>
          <span style={{ fontSize: '1.1rem' }}>{isDraft ? '📝' : (isSent ? '✅' : '❌')}</span>
          <span style={{ color: isDraft ? 'var(--nuro-deep-blue)' : (isSent ? 'var(--nuro-deep-blue)' : '#dc2626'), fontWeight: '700', fontSize: '0.85rem' }}>
            {isDraft ? 'Draft Prepared (Ready for Review)' : (isSent ? 'Delivered Successfully' : 'Delivery Failed')}
          </span>
          {statusMsg && !isDraft && <span style={{ color: 'var(--nuro-warm-gray)', fontSize: '0.78rem', marginLeft: 'auto' }}>{statusMsg}</span>}
        </div>

        {/* Recipients */}
        {recipients.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ color: 'var(--nuro-warm-gray)', fontSize: '0.78rem', fontWeight: '600' }}>TO:</span>
            {recipients.map((r, i) => (
              <span key={i} style={{ fontSize: '0.78rem', background: 'var(--nuro-warm-cream)', color: 'var(--nuro-deep-blue)', padding: '3px 10px', borderRadius: '20px', border: '1px solid rgba(24,72,122,0.15)', fontWeight: '600' }}>
                {r}
              </span>
            ))}
          </div>
        )}

        {/* Meeting Link */}
        {meetingUrl && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', borderRadius: '8px', background: 'var(--nuro-warm-cream)', border: '1px solid rgba(24,72,122,0.12)' }}>
            <span>📅</span>
            <span style={{ color: 'var(--nuro-deep-blue)', fontSize: '0.85rem', fontWeight: '600' }}>Meeting Link:</span>
            <a href={meetingUrl} target="_blank" rel="noreferrer"
              style={{ color: 'var(--nuro-deep-blue)', fontSize: '0.82rem', textDecoration: 'underline', wordBreak: 'break-all', fontWeight: '600' }}>
              {meetingUrl}
            </a>
          </div>
        )}

        {/* Campaign Stats */}
        {campaignStats && (
          <div style={{ display: 'flex', gap: '12px' }}>
            {[['Sent', campaignStats.sent, 'var(--nuro-deep-blue)'], ['Failed', campaignStats.failed, '#dc2626'], ['Opens', campaignStats.opens || 0, '#b45309']].map(([label, val, color]) => (
              <div key={label} style={{ flex: 1, textAlign: 'center', padding: '8px', borderRadius: '8px', background: 'var(--nuro-warm-cream)', border: '1px solid rgba(24,72,122,0.1)' }}>
                <div style={{ fontSize: '1.1rem', fontWeight: '800', color }}>{val ?? 0}</div>
                <div style={{ fontSize: '0.68rem', color: 'var(--nuro-warm-gray)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div>
              </div>
            ))}
          </div>
        )}

        {/* Draft Preview (collapsible) */}
        {draft && (
          <div>
            <button
              onClick={() => setDraftOpen(o => !o)}
              style={{ background: 'none', border: 'none', color: 'var(--nuro-deep-blue)', fontSize: '0.78rem', cursor: 'pointer', padding: '4px 0', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: '600' }}
            >
              {draftOpen ? '▲' : '▼'} {draftOpen ? 'Hide Draft' : 'View Draft'}
            </button>
            {draftOpen && (
              <div style={{ position: 'relative', background: 'var(--nuro-warm-cream)', border: '1px solid rgba(24,72,122,0.12)', borderRadius: '8px', padding: '12px', marginTop: '6px' }}>
                <p style={{ color: 'var(--nuro-black)', margin: 0, whiteSpace: 'pre-wrap', lineHeight: 1.7, fontSize: '0.85rem' }}>{draft}</p>
                <button onClick={() => navigator.clipboard.writeText(draft)}
                  style={{ position: 'absolute', top: '8px', right: '8px', color: 'var(--nuro-deep-blue)', fontSize: '0.7rem', background: 'var(--nuro-pale-blue)', border: '1px solid rgba(24,72,122,0.2)', padding: '3px 8px', borderRadius: '4px', cursor: 'pointer', fontWeight: '600' }}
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
  const [verifiedTemplates, setVerifiedTemplates] = useState([]);
  const [cadenceRoutines, setCadenceRoutines] = useState([]);

  useEffect(() => {
    let cancelled = false;
    const loadAdaptiveInsights = async () => {
      try {
        const tplRes = await fetch(`${API_BASE_URL}/api/orchestrator/templates`);
        if (tplRes.ok && !cancelled) {
          const tplData = await tplRes.json();
          if (Array.isArray(tplData.templates)) setVerifiedTemplates(tplData.templates);
        }
      } catch (_) {}

      if (user?.token) {
        try {
          const cadRes = await fetch(`${API_BASE_URL}/api/orchestrator/cadence`, {
            headers: { Authorization: `Bearer ${user.token}` }
          });
          if (cadRes.ok && !cancelled) {
            const cadData = await cadRes.json();
            if (Array.isArray(cadData.routines)) setCadenceRoutines(cadData.routines);
          }
        } catch (_) {}
      } else {
        setCadenceRoutines([]);
      }
    };
    loadAdaptiveInsights();
    return () => { cancelled = true; };
  }, [user?.token, activeChatId]);

  const handleDismissSuggestion = async (action, contextLabel = 'nba_chip', streamIndex = null) => {
    if (streamIndex !== null) {
      setStream(prev => prev.map((it, idx) =>
        idx === streamIndex && Array.isArray(it.nextBestActions)
          ? { ...it, nextBestActions: it.nextBestActions.filter(n => n.action !== action) }
          : it
      ));
    } else {
      setCadenceRoutines(prev => prev.filter(r => r.workflowSignature !== action && `cadence_${r.workflowSignature}` !== action));
    }

    if (user?.token && action) {
      try {
        await fetch(`${API_BASE_URL}/api/orchestrator/nba/deny`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${user.token}`
          },
          body: JSON.stringify({
            action,
            context: contextLabel,
            reason: 'User dismissed suggestion from UI'
          })
        });
      } catch (err) {
        console.warn('[AdaptiveLearning] Failed to persist dismissal:', err.message);
      }
    }
  };
  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);
  const isNewlyCreatedChat = useRef(false);

  // Auto-resize textarea to expand with multi-line prompts up to 220px limit
  const adjustTextareaHeight = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const minHeight = 56;
    const maxHeight = 220;
    const scrollHeight = el.scrollHeight;
    if (scrollHeight > maxHeight) {
      el.style.height = `${maxHeight}px`;
      el.style.overflowY = 'auto';
    } else {
      el.style.height = `${Math.max(minHeight, scrollHeight)}px`;
      el.style.overflowY = 'hidden';
    }
  }, []);

  useLayoutEffect(() => {
    adjustTextareaHeight();
  }, [prompt, adjustTextareaHeight]);

  const incomingBuffer = useRef([]);
  const [isProcessingBuffer, setIsProcessingBuffer] = useState(false);
  const abortControllerRef = useRef(null);
  const intentAbortControllerRef = useRef(null);
  const userStoppedRef = useRef(false);

  useEffect(() => {
    return () => {
      if (intentAbortControllerRef.current) {
        intentAbortControllerRef.current.abort('Component unmounted');
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort('Component unmounted');
      }
    };
  }, []);

  const promptPrefixRef = useRef('');
  const [speechWarning, setSpeechWarning] = useState('');

  const {
    isListening,
    isTranscribing,
    isSupported: isSpeechSupported,
    toggleListening,
    stopListening
  } = useSpeechRecognition({
    continuous: true,
    interimResults: true,
    silenceTimeout: 6000,
    onResult: ({ transcript: recognizedText }) => {
      const prefix = promptPrefixRef.current;
      if (prefix) {
        setPrompt(`${prefix} ${recognizedText}`);
      } else {
        setPrompt(recognizedText);
      }
    },
    onError: ({ message }) => {
      setSpeechWarning(message);
      setTimeout(() => setSpeechWarning(''), 6000);
    }
  });

  const handleVoiceToggle = () => {
    if (isLoading || isExecuting) return;
    if (!isListening) {
      promptPrefixRef.current = prompt.trim();
      setSpeechWarning('');
    }
    toggleListening();
  };

  const [isSlackConnected, setIsSlackConnected] = useState(() => {
    return !!(
      user?.isSlackConnected ||
      user?.slackConnected ||
      user?.slackBotAccessToken ||
      user?.slackUserId ||
      user?.slackIntegration?.connected ||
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
      user?.slackIntegration?.connected ||
      user?.slackIntegration?.accessToken
    ) {
      setIsSlackConnected(true);
      localStorage.setItem('nurotra_slack_linked', 'true');
    }
  }, [user]);

  useEffect(() => {
    const searchStr = window.location.search || (window.location.hash.includes('?') ? window.location.hash.split('?')[1] : '');
    const searchParams = new URLSearchParams(searchStr);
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
          nextBestActions: data.data?.nextBestActions || [],
          workflowSignature: data.data?.workflowSignature || null,
          result: { message: data.content }
        }];
      });
    }
    else if (data.phase === 'error') {
      setIsExecuting(false);
      setIsProcessingBuffer(false);
      setStream(prev => {
        const updated = prev.map(item =>
          item.type === 'execution_card' && !item.isComplete
            ? { ...item, isComplete: true, status: 'Failed' }
            : item
        );
        return [...updated, {
          type: 'orchestrator',
          content: data.content || 'An error occurred during mission execution.',
          isError: true,
          data: data.data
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
      const recentSocketEvents = new Map();
      const handleSocketUpdate = (data) => {
        const sig = `${data.phase}|${data.content || ''}|${data.data?.agent || ''}|${data.data?.status || ''}|${data.data?.message || ''}`;
        const now = Date.now();
        const lastSeen = recentSocketEvents.get(sig);
        if (lastSeen && now - lastSeen < 2500) {
          return; // Deduplicate identical socket events emitted across rooms
        }
        recentSocketEvents.set(sig, now);
        if (recentSocketEvents.size > 100) {
          for (const [k, ts] of recentSocketEvents.entries()) {
            if (now - ts > 5000) recentSocketEvents.delete(k);
          }
        }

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
    userStoppedRef.current = false;
    setIsLoading(true);

    // ─────────────────────────────────────────────────────────────────────
    // STAGE 1: GUARD LAYER — Context-aware intent classification.
    // This determines WHETHER the prompt is a task or just conversation.
    // ─────────────────────────────────────────────────────────────────────
    let guardDecision = null;
    let currentChatId = activeChatId;

    try {
      const intentController = new AbortController();
      intentAbortControllerRef.current = intentController;
      const intentTimeoutId = setTimeout(() => intentController.abort(), 12000);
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
        }),
        signal: intentController.signal
      });
      clearTimeout(intentTimeoutId);
      if (intentAbortControllerRef.current === intentController) {
        intentAbortControllerRef.current = null;
      }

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
      if (intentAbortControllerRef.current) {
        intentAbortControllerRef.current = null;
      }
      if (userStoppedRef.current || intentErr.name === 'AbortError') {
        if (userStoppedRef.current) {
          setIsLoading(false);
          return;
        }
      }
      // Guard Layer failed — fall through to NOO execution gracefully
      console.warn('[Guard] Intent classification failed, routing directly to NOO:', intentErr.message);
      guardDecision = null;
    }

    if (userStoppedRef.current) {
      setIsLoading(false);
      return;
    }

    // ─────────────────────────────────────────────────────────────────────
    // STAGE 2A: DIRECT RESPONSE — Small talk, basic Q&A, or out-of-scope.
    // Short-circuit here. Do NOT start the execution pipeline.
    // ─────────────────────────────────────────────────────────────────────
    // Safety defense: Never allow clear task actions or clarification answers to be silenced by guard false-positives
    const isTaskAction = /^\s*["']?\s*(draft|send|create|make|build|generate|write|email|summarize|prepare|schedule|outline|dispatch|find|search|course|instructor|code\s*[-:]|name\s*[-:])\b/i.test(payloadPrompt);
    if (guardDecision && guardDecision.response_strategy !== 'ROUTE_TO_SYSTEM' && !isTaskAction) {
      const reply = guardDecision.response || "I'm not sure how to help with that. Try asking me to create a document, manage a workflow, or send a communication.";
      setStream(prev => [...prev, { type: 'orchestrator', content: reply }]);
      setIsLoading(false);
      return; // STOP — no NOO execution, no SSE stream
    }

    // ─────────────────────────────────────────────────────────────────────
    // STAGE 2B: ROUTE_TO_SYSTEM — This is an actual task. Start NOO.
    // ─────────────────────────────────────────────────────────────────────
    // Abort any prior in-flight request to prevent race conditions & duplicate tasks
    if (abortControllerRef.current) {
      abortControllerRef.current.abort('New mission initiated by user');
    }
    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    setIsExecuting(true);
    setIsProcessingBuffer(true);
    incomingBuffer.current = [];

    // Safety timeout: force-reset stuck state after 15 minutes AND actively abort backend task
    const safetyTimer = setTimeout(() => {
      if (abortControllerRef.current === abortController) {
        abortController.abort('Execution timed out after 15 minutes.');
      }
      setIsExecuting(false);
      setIsProcessingBuffer(false);
      setStream(prev => [
        ...prev,
        { type: 'orchestrator', content: "Request timed out after 15 minutes. The backend execution was safely cancelled. Please try again.", isError: true }
      ]);
    }, 900000);

    let reader = null;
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
        body: formData,
        signal: abortController.signal
      });

      if (!response.ok) {
        throw new Error(`Server error: ${response.status}`);
      }

      reader = response.body.getReader();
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
      clearTimeout(safetyTimer);
      if (e.name === 'AbortError' || abortController.signal.aborted) {
        console.log('[Orchestrator] Execution aborted by client or timeout.');
      } else {
        console.error('[Orchestrator] Fetch error:', e);
        setStream(prev => [...prev, { type: 'orchestrator', content: `Error: ${e.message || 'Unable to connect to server.'}`, isError: true }]);
      }
      setIsExecuting(false);
      setIsProcessingBuffer(false);
    } finally {
      if (reader) {
        try {
          await reader.cancel();
        } catch (_) {}
      }
      if (abortControllerRef.current === abortController) {
        abortControllerRef.current = null;
      }
      setIsLoading(false);
    }
  };


  const handleStopExecution = () => {
    userStoppedRef.current = true;

    if (intentAbortControllerRef.current) {
      intentAbortControllerRef.current.abort('Stopped by user');
      intentAbortControllerRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort('Stopped by user');
      abortControllerRef.current = null;
    }

    incomingBuffer.current = [];
    setIsLoading(false);
    setIsExecuting(false);
    setIsProcessingBuffer(false);

    setStream(prev => {
      const updated = prev.map(item =>
        item.type === 'execution_card' && !item.isComplete
          ? { ...item, isComplete: true, status: 'Stopped' }
          : item
      );
      return [...updated, { type: 'orchestrator', content: 'Execution stopped by user.' }];
    });
  };

  const handleSend = () => {
    if (isLoading || isExecuting) {
      handleStopExecution();
      return;
    }
    if (isListening) stopListening();
    const p = prompt.trim();
    // Allow sending with just attachments (no text required)
    if (!p && attachments.length < 1) return;
    executePrompt(p || '[Attached files]');
  };

  // const handleSendWithPrompt = (p) => {
  //   if (isListening) stopListening();
  //   if (!p.trim() || isLoading || isExecuting) return;
  //   executePrompt(p);
  // };

  return (
    <div className="orchestrator-chat-area interacted" style={{ display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--orchestra-bg)', color: 'var(--nuro-black)' }}>

      {/* Unified Stream Area */}
      <div className="chat-history-scroll-area unified-orchestra-stream" ref={scrollRef} style={{ flexGrow: 1, overflowY: 'auto' }}>

        {stream.length === 0 && !isLoading && (
          <div className="orchestrator-empty-state" style={{ margin: 'auto', textAlign: 'left', maxWidth: '840px', width: '100%', padding: '40px 20px' }}>
            <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.6 }}>
              <h1 className="hero-greeting" style={{ fontSize: 'var(--nuro-text-section, 2rem)', fontWeight: 'var(--nuro-weight-medium, 500)', marginBottom: '8px', color: 'var(--nuro-black)', textAlign: 'center' }}>
                Hey {user?.name ? user.name.split(' ')[0] : 'there'},
              </h1>
              <h2 className="hero-sub" style={{ fontSize: 'var(--nuro-text-hero, clamp(2.25rem, 5vw, 3.25rem))', fontWeight: 'var(--nuro-weight-bold, 700)', marginBottom: '40px', letterSpacing: '-0.025em', color: 'var(--nuro-deep-blue)', textAlign: 'center' }}>
                Ready to Lock In!
              </h2>

              {/* ── ADAPTIVE LEARNING: Proactive Cadence Routine Banner ── */}
              {cadenceRoutines.length > 0 && (
                <div style={{
                  marginBottom: '22px',
                  padding: '14px 18px',
                  borderRadius: '14px',
                  background: 'rgba(24, 72, 122, 0.05)',
                  border: '1px solid rgba(24, 72, 122, 0.18)'
                }}>
                  <div style={{ fontSize: '0.76rem', fontWeight: '700', color: 'var(--nuro-deep-blue)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Clock size={14} /> Proactive Routine Suggestion
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {cadenceRoutines.map((routine, rIdx) => (
                      <div key={rIdx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', background: 'var(--nuro-white)', padding: '10px 14px', borderRadius: '10px', border: '1px solid rgba(24, 72, 122, 0.12)' }}>
                        <button
                          type="button"
                          onClick={() => !isExecuting && !isLoading && executePrompt(routine.proactivePrompt)}
                          style={{ background: 'none', border: 'none', textAlign: 'left', color: 'var(--nuro-black)', fontSize: '0.9rem', fontWeight: '500', cursor: 'pointer', flex: 1, padding: 0 }}
                        >
                          {routine.proactivePrompt} <span style={{ fontSize: '0.75rem', color: 'var(--nuro-deep-blue)', fontWeight: '700', marginLeft: '6px' }}>({routine.confidence}% match)</span>
                        </button>
                        <button
                          type="button"
                          title="Dismiss routine suggestion"
                          onClick={() => handleDismissSuggestion(`cadence_${routine.workflowSignature}`, 'cadence_routine')}
                          style={{ background: 'none', border: 'none', color: 'var(--nuro-warm-gray)', cursor: 'pointer', padding: '4px', display: 'flex', alignItems: 'center' }}
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ── ADAPTIVE LEARNING: Verified 1-Click Templates (Cross-User Collective Intelligence) ── */}
              {verifiedTemplates.length > 0 && (
                <div style={{ marginBottom: '26px' }}>
                  <div style={{ fontSize: '0.76rem', fontWeight: '700', color: 'var(--nuro-deep-blue)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Sparkles size={14} /> Verified 1-Click Workflow Templates
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '10px' }}>
                    {verifiedTemplates.slice(0, 4).map((tpl, tIdx) => (
                      <button
                        key={tpl.signature || tIdx}
                        type="button"
                        onClick={() => !isExecuting && !isLoading && executePrompt(tpl.starterPrompt)}
                        style={{
                          textAlign: 'left',
                          background: 'var(--nuro-white)',
                          border: '1px solid rgba(24, 72, 122, 0.14)',
                          borderRadius: '12px',
                          padding: '12px 14px',
                          cursor: 'pointer',
                          transition: 'all 0.2s ease',
                          boxShadow: '0 2px 10px rgba(17, 17, 17, 0.03)'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                          <span style={{ fontSize: '0.88rem', fontWeight: '600', color: 'var(--nuro-black)' }}>{tpl.title}</span>
                          <span style={{ fontSize: '0.68rem', fontWeight: '700', padding: '2px 7px', borderRadius: '8px', background: 'var(--nuro-pale-blue)', color: 'var(--nuro-deep-blue)' }}>
                            {tpl.recommendedFormat || 'DOCX'}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--nuro-warm-gray)', textTransform: 'capitalize' }}>
                          {tpl.profession || 'general'} {tpl.uniqueUserCount > 0 ? `• Verified by ${tpl.uniqueUserCount} users` : '• 1-Click Launch'}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <ul className="feature-roadmap" style={{ listStyle: 'none', padding: 0, display: 'flex', flexDirection: 'column', gap: '14px' }}>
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
                    transition={{ delay: 0.4 + i * 0.1, duration: 0.4 }}
                    whileHover={{ y: -2, boxShadow: '0 8px 24px rgba(24, 72, 122, 0.08)', borderColor: 'rgba(24, 72, 122, 0.3)' }}
                    onClick={() => {
                      setPrompt(feature.prompt);
                      textareaRef.current?.focus();
                    }}
                    style={{ display: 'flex', alignItems: 'center', gap: '14px', background: 'var(--nuro-white)', border: '1px solid rgba(24, 72, 122, 0.12)', borderRadius: '14px', padding: '16px 20px', color: 'var(--nuro-black)', fontSize: '0.96rem', cursor: 'pointer', transition: 'all 0.2s ease', boxShadow: '0 4px 16px rgba(17, 17, 17, 0.03)' }}
                    className="feature-item-link"
                  >
                    <span style={{ color: 'var(--nuro-deep-blue)', fontWeight: 'bold', fontSize: '1.1rem' }}>→</span>
                    <span>{feature.label}</span>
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
                      <img key={aIdx} src={att.url} alt={att.name} style={{ maxWidth: '120px', maxHeight: '120px', borderRadius: '8px', objectFit: 'cover', border: '1px solid rgba(255,255,255,0.2)' }} />
                    ) : (
                      <div key={aIdx} style={{ padding: '6px 12px', background: 'rgba(255,255,255,0.15)', borderRadius: '8px', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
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
            <div key={index} className={`stream-msg orchestrator ${item.isError ? 'error-msg' : ''}`} style={{ display: 'flex', gap: '15px' }}>
              <div className="msg-icon" style={{ minWidth: '32px', height: '32px', borderRadius: '50%', background: item.isError ? '#fee2e2' : 'var(--nuro-pale-blue)', border: item.isError ? '1px solid rgba(220, 38, 38, 0.3)' : '1px solid rgba(24, 72, 122, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                <img 
                  src={NurotraLogo} 
                  alt="Nurotra" 
                  style={{ 
                    width: '18px', 
                    height: '18px', 
                    objectFit: 'contain', 
                    display: 'block',
                    filter: item.isError ? 'invert(22%) sepia(90%) saturate(4895%) hue-rotate(352deg) brightness(90%) contrast(95%)' : 'invert(24%) sepia(35%) saturate(1637%) hue-rotate(178deg) brightness(92%) contrast(93%)'
                  }} 
                />
              </div>
              <div className="msg-text" style={{ paddingTop: '5px', color: item.isError ? '#dc2626' : 'var(--nuro-black)' }}>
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
                background: 'var(--nuro-white)',
                border: '1px solid rgba(24, 72, 122, 0.16)',
                borderRadius: '16px', padding: '18px 20px', margin: '16px 0', marginLeft: '47px',
                boxShadow: '0 6px 20px rgba(17, 17, 17, 0.04)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                <Clock size={16} color="var(--nuro-deep-blue)" />
                <span style={{ fontSize: '0.85rem', color: 'var(--nuro-deep-blue)', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '1px' }}>Time Agent Debrief</span>
              </div>
              <div style={{ fontSize: '0.9rem', color: 'var(--nuro-black)', marginBottom: '12px' }}>
                Session complete. Here is the status of your active workflows:
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {item.data?.tasks?.map((t, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: 'var(--nuro-warm-cream)', borderRadius: '8px', border: '1px solid rgba(24, 72, 122, 0.08)' }}>
                    <span style={{ color: 'var(--nuro-black)', fontSize: '0.85rem', fontWeight: '500' }}>{t.title}</span>
                    <span style={{ color: t.status === 'in-progress' ? 'var(--nuro-deep-blue)' : 'var(--nuro-warm-gray)', fontSize: '0.75rem', fontWeight: '700', textTransform: 'uppercase' }}>{t.status}</span>
                  </div>
                ))}
                {(!item.data?.tasks || item.data?.tasks.length === 0) && (
                  <span style={{ color: 'var(--nuro-warm-gray)', fontSize: '0.85rem', fontStyle: 'italic' }}>No active workflows. All clear.</span>
                )}
              </div>
            </motion.div>
          );

          if (item.type === 'chatter') {
            const isOrchestrator = !item.agent || item.agent === 'orchestrator';
            const AgentIcon = {
              docs_agent: FileText,
              action_agent: Globe,
              time_agent: Clock,
              communication_agent: MessageSquare,
            }[item.agent];

            const agentColor = item.agent === 'docs_agent' ? 'var(--nuro-deep-blue)' : (item.agent === 'action_agent' ? '#047857' : (item.agent === 'time_agent' ? '#b45309' : '#0284c7'));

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
                  {isOrchestrator || !AgentIcon ? (
                    <img 
                      src={NurotraLogo} 
                      alt="Nurotra" 
                      style={{ 
                        width: '14px', 
                        height: '14px', 
                        objectFit: 'contain', 
                        filter: 'invert(24%) sepia(35%) saturate(1637%) hue-rotate(178deg) brightness(92%) contrast(93%)' 
                      }} 
                    />
                  ) : (
                    <AgentIcon size={14} style={{ color: agentColor }} />
                  )}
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
                  background: 'var(--nuro-white)',
                  padding: '5px 14px',
                  borderRadius: '12px',
                  fontSize: '0.85rem',
                  color: 'var(--nuro-black)',
                  border: '1px solid rgba(24, 72, 122, 0.1)',
                  boxShadow: '0 2px 8px rgba(17, 17, 17, 0.03)'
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
            <motion.div key={index} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} style={{ marginLeft: '47px', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--nuro-deep-blue)', fontSize: '0.85rem', fontWeight: '600', background: 'var(--nuro-pale-blue)', border: '1px solid rgba(24, 72, 122, 0.2)', borderRadius: '10px', padding: '8px 14px', width: 'fit-content' }}>
              <span>{item.content || 'Step completed'}</span>
            </motion.div>
          );

          if (item.type === 'completion') {
            const isClarification = item.summary?.includes('Awaiting clarification');

            return (
              <motion.div key={index} className="completion-verdict" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} style={{ textAlign: 'left', marginLeft: '47px', marginBottom: '24px' }}>
                {(isClarification || item.isScheduled) && (
                  <div style={{ fontSize: '0.82rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '1px', color: isClarification ? '#b45309' : 'var(--nuro-deep-blue)', marginBottom: '10px' }}>
                    {isClarification ? 'Clarification Needed' : 'Mission Scheduled'}
                  </div>
                )}

                {item.result?.message && (
                  <div style={{ marginBottom: '18px' }}>
                    <TypewriterMarkdown text={item.result.message} />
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
                          whileHover={{ y: -4, boxShadow: '0 16px 32px rgba(24, 72, 122, 0.1)' }}
                          style={{
                            background: 'var(--nuro-white)',
                            border: '1px solid rgba(24, 72, 122, 0.14)',
                            borderRadius: '20px',
                            padding: '20px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '16px',
                            boxShadow: '0 4px 16px rgba(17, 17, 17, 0.04)',
                            position: 'relative'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                            <div style={{
                              padding: '12px',
                              background: 'var(--nuro-pale-blue)',
                              borderRadius: '14px',
                              color: 'var(--nuro-deep-blue)',
                              border: '1px solid rgba(24, 72, 122, 0.15)'
                            }}>
                              <FileText size={26} />
                            </div>
                            <div style={{ overflow: 'hidden' }}>
                              <div style={{ color: 'var(--nuro-black)', fontWeight: '700', fontSize: '1rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{doc.name}</div>
                              <div style={{ color: 'var(--nuro-warm-gray)', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '1px', marginTop: '4px' }}>{doc.type || 'Document'} • Finalized</div>
                            </div>
                          </div>

                          {(() => {
                            const dId = doc.id || doc._id;
                            const dName = doc.name || 'Document';
                            const dType = String(doc.type || '').toLowerCase();
                            const isPPT = dType.includes('ppt') || dType.includes('presentation') || /\.(pptx?)$/i.test(dName);
                            const isExcel = dType.includes('excel') || dType.includes('xlsx') || /\.(xlsx?)$/i.test(dName);

                            return (
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '6px' }}>
                                {isPPT ? (
                                  <>
                                    <button
                                      onClick={() => workspaceService.downloadFile(dId, dName, 'pptx')}
                                      style={{
                                        padding: '11px',
                                        borderRadius: '12px',
                                        background: 'var(--nuro-black)',
                                        color: '#ffffff',
                                        border: 'none',
                                        fontSize: '0.85rem',
                                        fontWeight: '600',
                                        cursor: 'pointer',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: '6px',
                                        transition: 'all 0.2s ease'
                                      }}
                                      onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--nuro-deep-blue)'; }}
                                      onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--nuro-black)'; }}
                                      title="Download PowerPoint Presentation"
                                    >
                                      <FileText size={15} />
                                      PPT
                                    </button>
                                    <button
                                      onClick={() => workspaceService.downloadFile(dId, dName, 'pdf')}
                                      style={{
                                        padding: '11px',
                                        borderRadius: '12px',
                                        background: 'var(--nuro-pale-blue, #E8F0F8)',
                                        color: 'var(--nuro-deep-blue, #18487A)',
                                        border: '1px solid rgba(24, 72, 122, 0.25)',
                                        fontSize: '0.85rem',
                                        fontWeight: '600',
                                        cursor: 'pointer',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: '6px',
                                        transition: 'all 0.2s ease'
                                      }}
                                      onMouseEnter={(e) => { e.currentTarget.style.background = '#d9e7f5'; }}
                                      onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--nuro-pale-blue, #E8F0F8)'; }}
                                      title="Download as PDF"
                                    >
                                      <Download size={15} />
                                      PDF
                                    </button>
                                  </>
                                ) : isExcel ? (
                                  <>
                                    <button
                                      onClick={() => workspaceService.downloadFile(dId, dName, 'xlsx')}
                                      style={{
                                        padding: '11px',
                                        borderRadius: '12px',
                                        background: 'var(--nuro-black)',
                                        color: '#ffffff',
                                        border: 'none',
                                        fontSize: '0.85rem',
                                        fontWeight: '600',
                                        cursor: 'pointer',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: '6px',
                                        transition: 'all 0.2s ease'
                                      }}
                                      onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--nuro-deep-blue)'; }}
                                      onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--nuro-black)'; }}
                                      title="Download Excel Spreadsheet"
                                    >
                                      <FileText size={15} />
                                      Excel
                                    </button>
                                    <button
                                      onClick={() => workspaceService.downloadFile(dId, dName, 'pdf')}
                                      style={{
                                        padding: '11px',
                                        borderRadius: '12px',
                                        background: 'var(--nuro-pale-blue, #E8F0F8)',
                                        color: 'var(--nuro-deep-blue, #18487A)',
                                        border: '1px solid rgba(24, 72, 122, 0.25)',
                                        fontSize: '0.85rem',
                                        fontWeight: '600',
                                        cursor: 'pointer',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: '6px',
                                        transition: 'all 0.2s ease'
                                      }}
                                      onMouseEnter={(e) => { e.currentTarget.style.background = '#d9e7f5'; }}
                                      onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--nuro-pale-blue, #E8F0F8)'; }}
                                      title="Download as PDF"
                                    >
                                      <Download size={15} />
                                      PDF
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      onClick={() => workspaceService.downloadFile(dId, dName, 'docx')}
                                      style={{
                                        padding: '11px',
                                        borderRadius: '12px',
                                        background: 'var(--nuro-black)',
                                        color: '#ffffff',
                                        border: 'none',
                                        fontSize: '0.85rem',
                                        fontWeight: '600',
                                        cursor: 'pointer',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: '6px',
                                        transition: 'all 0.2s ease'
                                      }}
                                      onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--nuro-deep-blue)'; }}
                                      onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--nuro-black)'; }}
                                      title="Download Word Document"
                                    >
                                      <FileText size={15} />
                                      Docs
                                    </button>
                                    <button
                                      onClick={() => workspaceService.downloadFile(dId, dName, 'pdf')}
                                      style={{
                                        padding: '11px',
                                        borderRadius: '12px',
                                        background: 'var(--nuro-pale-blue, #E8F0F8)',
                                        color: 'var(--nuro-deep-blue, #18487A)',
                                        border: '1px solid rgba(24, 72, 122, 0.25)',
                                        fontSize: '0.85rem',
                                        fontWeight: '600',
                                        cursor: 'pointer',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: '6px',
                                        transition: 'all 0.2s ease'
                                      }}
                                      onMouseEnter={(e) => { e.currentTarget.style.background = '#d9e7f5'; }}
                                      onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--nuro-pale-blue, #E8F0F8)'; }}
                                      title="Download as PDF"
                                    >
                                      <Download size={15} />
                                      PDF
                                    </button>
                                  </>
                                )}
                              </div>
                            );
                          })()}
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

                {/* ── ADAPTIVE LEARNING: Next-Best-Action (NBA) Suggestion Chips (Phase 5) ── */}
                {item.nextBestActions && item.nextBestActions.length > 0 && (
                  <div style={{
                    marginTop: '24px',
                    padding: '16px 20px',
                    borderRadius: '16px',
                    background: 'linear-gradient(135deg, rgba(24, 72, 122, 0.04) 0%, rgba(24, 72, 122, 0.08) 100%)',
                    border: '1px solid rgba(24, 72, 122, 0.15)'
                  }}>
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: '0.82rem',
                      fontWeight: '700',
                      color: 'var(--nuro-deep-blue, #18487A)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em',
                      marginBottom: '12px'
                    }}>
                      <span style={{ fontSize: '1rem' }}>⚡</span> Recommended Next Actions (1-Click)
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                      {item.nextBestActions.map((nba, nIdx) => (
                        <div key={nIdx} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <button
                          key={nIdx}
                          type="button"
                          onClick={() => {
                            if (!isExecuting && !isLoading) {
                              executePrompt(nba.promptSuggestion || nba.label);
                            }
                          }}
                          disabled={isExecuting || isLoading}
                          style={{
                            padding: '9px 16px',
                            borderRadius: '20px',
                            background: '#ffffff',
                            color: 'var(--nuro-deep-blue, #18487A)',
                            border: '1px solid rgba(24, 72, 122, 0.25)',
                            fontSize: '0.86rem',
                            fontWeight: '600',
                            cursor: (isExecuting || isLoading) ? 'not-allowed' : 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            boxShadow: '0 2px 8px rgba(24, 72, 122, 0.06)',
                            transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                            opacity: (isExecuting || isLoading) ? 0.6 : 1
                          }}
                          onMouseEnter={(e) => {
                            if (!isExecuting && !isLoading) {
                              e.currentTarget.style.background = 'var(--nuro-deep-blue, #18487A)';
                              e.currentTarget.style.color = '#ffffff';
                              e.currentTarget.style.transform = 'translateY(-1px)';
                              e.currentTarget.style.boxShadow = '0 4px 12px rgba(24, 72, 122, 0.2)';
                            }
                          }}
                          onMouseLeave={(e) => {
                            if (!isExecuting && !isLoading) {
                              e.currentTarget.style.background = '#ffffff';
                              e.currentTarget.style.color = 'var(--nuro-deep-blue, #18487A)';
                              e.currentTarget.style.transform = 'translateY(0)';
                              e.currentTarget.style.boxShadow = '0 2px 8px rgba(24, 72, 122, 0.06)';
                            }
                          }}
                        >
                          <span>{nba.label}</span>
                          <span style={{
                            fontSize: '0.72rem',
                            padding: '2px 6px',
                            borderRadius: '10px',
                            background: 'rgba(24, 72, 122, 0.08)',
                            color: 'inherit'
                          }}>
                            {nba.confidence}% match
                          </span>
                        </button>
                          <button
                            type="button"
                            title="Dismiss & never suggest again"
                            onClick={(e) => { e.stopPropagation(); handleDismissSuggestion(nba.action, item.workflowSignature || 'nba_chip', index); }}
                            disabled={isExecuting || isLoading}
                            style={{ background: 'rgba(24, 72, 122, 0.08)', border: '1px solid rgba(24, 72, 122, 0.18)', borderRadius: '50%', width: '26px', height: '26px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--nuro-warm-gray)', cursor: 'pointer' }}
                          >
                            <X size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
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
        <div className="master-input-container" style={{ background: 'var(--nuro-white)', border: '1px solid rgba(24, 72, 122, 0.18)', borderRadius: '24px', boxShadow: '0 16px 40px rgba(17, 17, 17, 0.08)' }}>
          <div className="master-input-inner" style={{ padding: '12px 20px' }}>
            {attachments.length > 0 && (
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', paddingBottom: '10px', marginBottom: '10px', borderBottom: '1px solid rgba(24, 72, 122, 0.1)' }}>
                {attachments.map((file, i) => (
                  <div key={i} style={{ position: 'relative', background: 'var(--nuro-warm-cream)', padding: '6px 12px', borderRadius: '12px', display: 'flex', alignItems: 'center', gap: '8px', border: '1px solid rgba(24, 72, 122, 0.15)' }}>
                    {file.type.startsWith('image/') ? (
                      <img src={URL.createObjectURL(file)} alt="preview" style={{ width: '24px', height: '24px', objectFit: 'cover', borderRadius: '4px' }} />
                    ) : (
                      <FileText size={16} color="var(--nuro-deep-blue)" />
                    )}
                    <span style={{ fontSize: '0.8rem', color: 'var(--nuro-black)', maxWidth: '100px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{file.name}</span>
                    <button
                      onClick={() => setAttachments(prev => prev.filter((_, idx) => idx !== i))}
                      style={{ background: 'transparent', border: 'none', color: '#dc2626', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '2px' }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}

            {speechWarning && (
              <div style={{
                fontSize: '0.8rem',
                color: '#dc2626',
                background: 'rgba(220, 38, 38, 0.08)',
                border: '1px solid rgba(220, 38, 38, 0.25)',
                borderRadius: '8px',
                padding: '6px 12px',
                marginBottom: '10px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}>
                <span>{speechWarning}</span>
                <button
                  type="button"
                  onClick={() => setSpeechWarning('')}
                  style={{ background: 'transparent', border: 'none', color: '#dc2626', cursor: 'pointer', fontSize: '1rem', marginLeft: '10px' }}
                >
                  ×
                </button>
              </div>
            )}

            <textarea
              ref={textareaRef}
              className="master-textarea"
              placeholder={isTranscribing ? "Transcribing your voice..." : (isListening ? "Listening... Speak now (click mic again to stop)" : "What are we Executing today with Nurotra...")}
              value={prompt}
              onChange={(e) => {
                setPrompt(e.target.value);
                adjustTextareaHeight();
              }}
              disabled={isLoading || isExecuting || isTranscribing}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--nuro-black)',
                width: '100%',
                resize: 'none',
                minHeight: '56px',
                maxHeight: '220px',
                outline: 'none',
                fontSize: '1.05rem',
                fontFamily: 'inherit'
              }}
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
                <button type="button" className="icon-btn" title="Attach Resources" disabled={isLoading || isExecuting} onClick={() => fileInputRef.current?.click()} style={{ background: 'var(--nuro-warm-cream)', border: '1px solid rgba(24, 72, 122, 0.14)', color: 'var(--nuro-deep-blue)', borderRadius: '10px', width: '34px', height: '34px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                  <Plus size={18} />
                </button>
                <button type="button" className="intent-btn" onClick={() => handleIntentClick('Create')} disabled={isLoading || isExecuting}>Create</button>
                <button type="button" className="intent-btn" onClick={() => handleIntentClick('Manage')} disabled={isLoading || isExecuting}>Manage</button>
                <button type="button" className="intent-btn" onClick={() => handleIntentClick('Communicate')} disabled={isLoading || isExecuting}>Communicate</button>
                {user?.gmailEmail ? (
                  <button className="intent-btn" onClick={handleConnectGmail} title="Click to connect a different Gmail account" style={{ background: 'var(--nuro-pale-blue)', color: 'var(--nuro-deep-blue)', border: '1px solid rgba(24, 72, 122, 0.25)', cursor: 'pointer', fontWeight: '600' }}>
                    Linked: {user.gmailEmail}
                  </button>
                ) : (
                  <button className="intent-btn" onClick={handleConnectGmail} style={{ background: 'var(--nuro-warm-cream)', color: 'var(--nuro-deep-blue)', border: '1px solid rgba(24, 72, 122, 0.2)' }} disabled={isLoading || isExecuting}>
                    Connect Gmail
                  </button>
                )}
                {(isSlackConnected || user?.slackIntegration?.connected || user?.slackIntegration?.accessToken || user?.isSlackConnected || user?.slackConnected || user?.slackBotAccessToken || user?.slackUserId) ? (
                  <button
                    className="intent-btn"
                    onClick={handleSlackClick}
                    title="Slack connected to workspace. Click to reconnect or switch workspace"
                    style={{ background: 'var(--nuro-pale-blue)', color: 'var(--nuro-deep-blue)', border: '1px solid rgba(24, 72, 122, 0.25)', cursor: 'pointer', fontWeight: '600' }}
                  >
                    Linked: Slack
                  </button>
                ) : (
                  <button className="intent-btn" onClick={handleConnectSlack} style={{ background: 'var(--nuro-warm-cream)', color: 'var(--nuro-deep-blue)', border: '1px solid rgba(24, 72, 122, 0.2)', cursor: 'pointer' }} disabled={isLoading || isExecuting}>
                    Connect Slack
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                <button
                  type="button"
                  className={`icon-btn mic-btn ${isListening ? 'listening' : ''} ${isTranscribing ? 'transcribing' : ''}`}
                  onClick={handleVoiceToggle}
                  disabled={isLoading || isExecuting || isTranscribing}
                  title={
                    isTranscribing
                      ? "Transcribing your voice..."
                      : !isSpeechSupported
                        ? "Speech recognition is not supported in this browser"
                        : isListening
                          ? "Listening... Click to stop"
                          : "Voice input (Speech-to-text)"
                  }
                  style={{
                    background: isTranscribing ? 'var(--nuro-pale-blue)' : (isListening ? 'rgba(220, 38, 38, 0.12)' : 'var(--nuro-warm-cream)'),
                    border: isTranscribing ? '1px solid rgba(24, 72, 122, 0.4)' : (isListening ? '1px solid rgba(220, 38, 38, 0.5)' : '1px solid rgba(24, 72, 122, 0.12)'),
                    color: isTranscribing ? 'var(--nuro-deep-blue)' : (isListening ? '#dc2626' : 'var(--nuro-warm-gray)'),
                    cursor: (isLoading || isExecuting || isTranscribing) ? 'not-allowed' : 'pointer',
                    width: '38px',
                    height: '38px',
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'all 0.25s ease',
                    boxShadow: isTranscribing ? '0 0 12px rgba(24, 72, 122, 0.25)' : (isListening ? '0 0 12px rgba(220, 38, 38, 0.25)' : 'none')
                  }}
                >
                  {isTranscribing ? (
                    <Loader2 size={18} className="animate-spin" color="var(--nuro-deep-blue)" />
                  ) : isListening ? (
                    <motion.div
                      animate={{ scale: [1, 1.2, 1] }}
                      transition={{ repeat: Infinity, duration: 1.2, ease: "easeInOut" }}
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <MicOff size={18} color="#dc2626" />
                    </motion.div>
                  ) : (
                    <Mic size={18} />
                  )}
                </button>
                {(() => {
                  const isBusy = isLoading || isExecuting;
                  const canSend = (prompt.trim().length > 0 || attachments.length > 0) && !isBusy;
                  return (
                    <button
                      type="button"
                      className="send-btn"
                      onClick={isBusy ? handleStopExecution : handleSend}
                      disabled={!isBusy && !canSend}
                      title={isBusy ? 'Stop execution' : 'Send message'}
                      aria-label={isBusy ? 'Stop execution' : 'Send message'}
                      style={{
                        background: isBusy
                          ? 'rgba(220, 38, 38, 0.1)'
                          : (canSend ? 'var(--nuro-black)' : 'rgba(24, 72, 122, 0.08)'),
                        color: isBusy
                          ? '#dc2626'
                          : (canSend ? '#ffffff' : 'var(--nuro-warm-gray)'),
                        border: isBusy ? '1.5px solid rgba(220, 38, 38, 0.35)' : 'none',
                        width: '38px',
                        height: '38px',
                        borderRadius: '50%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'all 0.25s ease',
                        cursor: (isBusy || canSend) ? 'pointer' : 'not-allowed',
                        boxShadow: isBusy
                          ? '0 2px 10px rgba(220, 38, 38, 0.16)'
                          : (canSend ? '0 4px 14px rgba(17, 17, 17, 0.2)' : 'none')
                      }}
                      onMouseEnter={(e) => {
                        if (isBusy) {
                          e.currentTarget.style.background = 'rgba(220, 38, 38, 0.18)';
                        } else if (canSend) {
                          e.currentTarget.style.background = 'var(--nuro-deep-blue)';
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (isBusy) {
                          e.currentTarget.style.background = 'rgba(220, 38, 38, 0.1)';
                        } else if (canSend) {
                          e.currentTarget.style.background = 'var(--nuro-black)';
                        }
                      }}
                    >
                      {isBusy ? (
                        <span
                          style={{
                            width: '13px',
                            height: '13px',
                            borderRadius: '3px',
                            backgroundColor: '#dc2626',
                            display: 'block'
                          }}
                        />
                      ) : (
                        <ArrowUp size={18} />
                      )}
                    </button>
                  );
                })()}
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
