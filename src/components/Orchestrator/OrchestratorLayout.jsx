import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, MessageSquare, Menu, Bell, BellRing } from 'lucide-react';
import { motion } from 'framer-motion';
import OrchestratorChat from './OrchestratorChat';
import SmartInboxWidget from './SmartInboxWidget';
import { useAuth } from '../../context/AuthContext';
import { useWebPush } from '../../hooks/useWebPush';
import { API_BASE_URL } from '../../config';
import NurotraLogo from '../../assets/NurotraLogo.png';
import '../../styles/orchestrator.css'; 
import '../../styles/header.css';

const typeWriterVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      delay: 1.6, // Start after chat animations
      staggerChildren: 0.1,
    },
  },
};

const charVariants = {
  hidden: { opacity: 0, textShadow: '0 0 0px transparent' },
  visible: { opacity: 1, textShadow: '0 0 12px #a855f7, 0 0 24px #3b82f6' },
};

const OrchestratorLayout = () => {
  const navigate = useNavigate();
  const { user, loginWithToken } = useAuth();
  const { isSupported, isSubscribed, toggleSubscription, loading: pushLoading, error: pushError } = useWebPush(user?.token);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(() => {
    return sessionStorage.getItem('nurotra_active_chat_id') || null;
  });

  const fetchHistory = async () => {
    if (!user || !user.token) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/orchestrator/history`, {
        headers: { 'Authorization': `Bearer ${user.token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setChats(data);
      }
    } catch (err) {
      console.error('Failed to fetch history:', err);
    }
  };

  useEffect(() => {
    fetchHistory();
    
    // Check if returning from Google or Slack OAuth to refresh user context
    const searchParams = new URLSearchParams(window.location.search);
    const hasOAuthSuccess = searchParams.get('gmail_connected') === 'true' || searchParams.get('slack_connected') === 'true';
    if (hasOAuthSuccess && user?.token && loginWithToken) {
      loginWithToken(user.token).then(() => {
        // Clean up URL without reloading
        window.history.replaceState({}, document.title, window.location.pathname);
      }).catch(console.error);
    }
  }, [user]);

  const toggleSidebar = () => setIsSidebarOpen(!isSidebarOpen);
  const closeSidebar = () => setIsSidebarOpen(false);

  const handleNewChat = () => {
    sessionStorage.removeItem('nurotra_active_chat_id');
    setActiveChatId(null);
    closeSidebar();
  };

  const handleSelectChat = (chatId) => {
    if (chatId) {
      sessionStorage.setItem('nurotra_active_chat_id', chatId);
    } else {
      sessionStorage.removeItem('nurotra_active_chat_id');
    }
    setActiveChatId(chatId);
    closeSidebar();
  };

  // Sync theme: Orchestrator is always dark, so set data-theme to dark
  // This ensures login/profile pages opened from here also render in dark mode
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'dark');
    localStorage.setItem('theme', 'dark');
  }, []);

  return (
    <div className="orchestrator-shell">
      {/* Sidebar */}
      <div className={`orchestrator-sidebar ${isSidebarOpen ? 'open' : 'closed'}`}>
        <button className="new-chat-btn" onClick={handleNewChat}>
          <Plus size={18} />
          <span>New chat</span>
        </button>
        
        <div className="history-list">
          {chats.length === 0 ? (
            <div className="history-empty">No previous chats</div>
          ) : (
            chats.map(chat => (
              <div 
                key={chat._id} 
                className={`history-item ${activeChatId === chat._id ? 'active' : ''}`}
                onClick={() => handleSelectChat(chat._id)}
              >
                <MessageSquare size={14} style={{ display: 'inline', marginRight: '8px', opacity: 0.6 }} /> 
                {chat.chatName || "New Orchestration"}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Mobile Sidebar Overlay */}
      {isSidebarOpen && (
        <div 
          className="sidebar-mobile-overlay" 
          onClick={closeSidebar}
        ></div>
      )}

      {/* Main Container */}
      <div className="orchestrator-main">
        {/* Thin Header */}
        <div className="orchestrator-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '15px', marginRight: 'auto' }}>
            <button className="hamburger-btn" onClick={toggleSidebar} title="Open Menu" style={{ marginRight: 0 }}>
              <Menu size={24} />
            </button>
            <motion.div
               className="logo-container"
               variants={typeWriterVariants}
               initial="hidden"
               animate="visible"
               style={{
                 fontSize: '1.25rem',
                 fontWeight: '900',
                 letterSpacing: '2px',
                 color: '#fff',
                 display: 'flex',
                 alignItems: 'center'
               }}
            >
               <motion.img src={NurotraLogo} alt="Nurotra Logo" variants={charVariants} style={{ height: '32px', marginRight: '8px' }} />
               {"NUROTRA".split('').map((char, index) => (
                 <motion.span key={index} variants={charVariants}>{char}</motion.span>
               ))}
            </motion.div>
          </div>

          {isSupported && (
            <button
              className="operate-agents-btn"
              onClick={toggleSubscription}
              disabled={pushLoading}
              title={isSubscribed ? 'Click to disable push alerts' : pushError === 'stale' ? 'Old subscription cleared — click to activate' : 'Enable Web Push Alerts'}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                background: isSubscribed
                  ? 'rgba(34, 197, 94, 0.15)'
                  : pushError === 'stale'
                  ? 'rgba(234, 179, 8, 0.15)'
                  : 'rgba(168, 85, 247, 0.15)',
                borderColor: isSubscribed
                  ? 'rgba(34, 197, 94, 0.4)'
                  : pushError === 'stale'
                  ? 'rgba(234, 179, 8, 0.4)'
                  : 'rgba(168, 85, 247, 0.4)',
                color: isSubscribed
                  ? '#4ade80'
                  : pushError === 'stale'
                  ? '#fbbf24'
                  : '#c084fc'
              }}
            >
              {isSubscribed ? <BellRing size={16} /> : <Bell size={16} />}
              <span className="hide-on-mobile">
              {pushLoading
                ? 'Connecting...'
                : isSubscribed
                ? 'Push Alerts Active'
                : pushError === 'stale'
                ? '⚠ Click Again to Activate'
                : 'Enable Push Alerts'}
              </span>
            </button>
          )}

          {user?.role === 'admin' && (
            <button 
              className="operate-agents-btn"
              onClick={() => navigate('/admin/overview')}
              style={{
                borderColor: 'rgba(234, 179, 8, 0.4)',
                color: '#fbbf24',
                background: 'rgba(234, 179, 8, 0.15)',
                fontWeight: '600'
              }}
            >
              🛡️ <span className="hide-on-mobile">Admin Control Room</span>
            </button>
          )}

          <button 
            className="operate-agents-btn"
            onClick={() => navigate('/agents')}
          >
            <span className="hide-on-mobile">Operate agents separately</span>
            <span className="show-on-mobile" style={{ display: 'none' }}>Agents</span>
          </button>
          
          <div
            className="header-profile-icon"
            title={user ? `Signed in as ${user.name}` : 'Click to Log In'}
            onClick={() => navigate(user ? '/profile' : '/login')}
            style={{ 
              cursor: 'pointer',
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #a855f7, #3b82f6)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '0.85rem',
              fontWeight: '700',
              color: 'white',
              boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
              border: '2px solid rgba(255,255,255,0.1)'
            }}
          >
            {user?.name ? user.name.split(' ').map(n => n[0]).join('').toUpperCase() : 'AC'}
          </div>
        </div>

        <SmartInboxWidget />

        {/* Chat Interface */}
        <OrchestratorChat 
          activeChatId={activeChatId} 
          setActiveChatId={setActiveChatId}
          onChatCreated={fetchHistory}
        />

      </div>
    </div>
  );
};

export default OrchestratorLayout;

