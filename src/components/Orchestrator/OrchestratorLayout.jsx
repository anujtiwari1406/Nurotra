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
  hidden: { opacity: 0 },
  visible: { opacity: 1 },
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
    const searchStr = window.location.search || (window.location.hash.includes('?') ? window.location.hash.split('?')[1] : '');
    const searchParams = new URLSearchParams(searchStr);
    const hasOAuthSuccess = searchParams.get('gmail_connected') === 'true' || searchParams.get('slack_connected') === 'true';
    if (hasOAuthSuccess && user?.token && loginWithToken) {
      loginWithToken(user.token).then(() => {
        // Clean up URL without reloading
        const cleanHash = window.location.hash ? window.location.hash.split('?')[0] : '';
        window.history.replaceState({}, document.title, window.location.pathname + (cleanHash ? cleanHash : ''));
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

  // Theme aligned with landing page cream & deep blue palette
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'landing');
    localStorage.setItem('theme', 'landing');
  }, []);

  return (
    <div className="orchestrator-shell">
      {/* Sidebar */}
      <div className={`orchestrator-sidebar ${isSidebarOpen ? 'open' : 'closed'}`}>
        <button className="new-chat-btn" onClick={handleNewChat} title="Start a new chat">
          <Plus size={18} className="new-chat-icon" />
          <span>New chat</span>
        </button>
        
        <div className="history-section-header">
          <span>Recent chats</span>
        </div>

        <div className="history-list">
          {chats.length === 0 ? (
            <div className="history-empty">No previous chats</div>
          ) : (
            chats.map(chat => (
              <div 
                key={chat._id} 
                className={`history-item ${activeChatId === chat._id ? 'active' : ''}`}
                onClick={() => handleSelectChat(chat._id)}
                title={chat.chatName || "New Orchestration"}
              >
                <MessageSquare size={16} className="history-item-icon" /> 
                <span className="history-item-title">{chat.chatName || "New Orchestration"}</span>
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
            <div
               className="logo-container"
               onClick={() => navigate('/')}
               title="Go to Home"
               style={{
                 fontSize: '1.25rem',
                 fontWeight: 700,
                 letterSpacing: '-0.02em',
                 color: 'var(--nuro-black)',
                 display: 'flex',
                 alignItems: 'center',
                 gap: '0.75rem',
                 cursor: 'pointer',
                 fontFamily: 'var(--nuro-font-primary)'
               }}
            >
               <div style={{ background: 'var(--nuro-black)', padding: '6px', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                 <img src={NurotraLogo} alt="Nurotra Logo" style={{ height: '24px', width: 'auto', filter: 'brightness(0) invert(1)' }} />
               </div>
               <span className="hide-on-mobile" style={{ fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--nuro-black)' }}>NUROTRA</span>
            </div>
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
                  ? 'var(--nuro-pale-blue)'
                  : pushError === 'stale'
                  ? 'rgba(234, 179, 8, 0.12)'
                  : 'var(--nuro-white)',
                borderColor: isSubscribed
                  ? 'var(--nuro-soft-blue)'
                  : pushError === 'stale'
                  ? 'rgba(234, 179, 8, 0.35)'
                  : 'rgba(17, 17, 17, 0.12)',
                color: isSubscribed
                  ? 'var(--nuro-deep-blue)'
                  : pushError === 'stale'
                  ? '#b45309'
                  : 'var(--nuro-black)'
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
                borderColor: 'rgba(180, 83, 9, 0.3)',
                color: '#b45309',
                background: 'rgba(180, 83, 9, 0.08)',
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
              background: 'var(--nuro-deep-blue)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '0.85rem',
              fontWeight: '700',
              color: 'var(--nuro-white)',
              boxShadow: '0 2px 8px rgba(24, 72, 122, 0.25)',
              border: '1px solid rgba(24, 72, 122, 0.2)'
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

