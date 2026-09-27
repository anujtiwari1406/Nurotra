import React, { useState } from 'react';
import logo from '../assets/NurotraLogo.png';
import '../styles/auth.css';

const COOLDOWN_KEY = 'nurotra_role_gate_blocked_until';
const COOLDOWN_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours

/**
 * ProfessionGate
 *
 * This is the FIRST screen unauthenticated users see — before login/signup.
 * It collects Full Name, Age, Nationality, and Profession.
 *
 * - If profession is professional → proceed to auth (onAllowed())
 * - If profession is student/non-professional → show "Response Submitted" screen
 *   and record a 24hr cooldown in localStorage so they can't re-attempt immediately.
 */
export default function ProfessionGate({ onAllowed }) {
  const [formData, setFormData] = useState({
    fullName: '',
    age: '',
    nationality: '',
    profession: '',
  });
  const [step, setStep] = useState('form'); // 'form' | 'restricted' | 'loading'
  const [error, setError] = useState('');

  const countries = [
    "Afghanistan", "Albania", "Algeria", "Argentina", "Armenia", "Australia",
    "Austria", "Azerbaijan", "Bangladesh", "Belgium", "Bolivia", "Brazil",
    "Bulgaria", "Cambodia", "Canada", "Chile", "China", "Colombia", "Croatia",
    "Czech Republic", "Denmark", "Ecuador", "Egypt", "Ethiopia", "Finland",
    "France", "Georgia", "Germany", "Ghana", "Greece", "Hungary", "India",
    "Indonesia", "Iran", "Iraq", "Ireland", "Israel", "Italy", "Japan",
    "Jordan", "Kazakhstan", "Kenya", "South Korea", "Kuwait", "Lebanon",
    "Libya", "Malaysia", "Mexico", "Morocco", "Nepal", "Netherlands",
    "New Zealand", "Nigeria", "Norway", "Pakistan", "Peru", "Philippines",
    "Poland", "Portugal", "Romania", "Russia", "Saudi Arabia", "Senegal",
    "Serbia", "Singapore", "South Africa", "Spain", "Sri Lanka", "Sweden",
    "Switzerland", "Syria", "Taiwan", "Tanzania", "Thailand", "Tunisia",
    "Turkey", "Uganda", "Ukraine", "United Arab Emirates", "United Kingdom",
    "United States", "Uzbekistan", "Venezuela", "Vietnam", "Yemen", "Zimbabwe",
    "Other"
  ];

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const isFormValid = () =>
    formData.fullName.trim() !== '' &&
    formData.age !== '' &&
    Number(formData.age) >= 13 &&
    Number(formData.age) <= 120 &&
    formData.nationality !== '' &&
    formData.profession.trim() !== '';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isFormValid()) return;
    setError('');
    setStep('loading');

    try {
      const { API_BASE_URL } = await import('../config');
      const res = await fetch(`${API_BASE_URL}/api/auth/preflight`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formData.fullName,
          profession: formData.profession,
        }),
      });
      const data = await res.json();

      if (!data.allowed) {
        // Set 24hr cooldown in localStorage
        const blockedUntil = Date.now() + COOLDOWN_DURATION_MS;
        localStorage.setItem(COOLDOWN_KEY, String(blockedUntil));
        setStep('restricted');
      } else {
        // Store profile data for the post-login onboarding endpoint
        localStorage.setItem('nurotra_preflight_profile', JSON.stringify({
          fullName: formData.fullName,
          age: Number(formData.age),
          nationality: formData.nationality,
          profession: formData.profession,
        }));
        onAllowed();
      }
    } catch (err) {
      console.error('Preflight error:', err);
      setError('Connection error. Please try again.');
      setStep('form');
    }
  };

  // ── Restricted state ────────────────────────────────────────────────────────
  if (step === 'restricted') {
    return (
      <div style={overlayStyle}>
        <div style={cardStyle}>
          <div style={{ textAlign: 'center', padding: '10px 5px' }}>
            {/* Subtle icon */}
            <div style={{ marginBottom: '20px' }}>
              <svg width="52" height="52" viewBox="0 0 52 52" fill="none" style={{ opacity: 0.7 }}>
                <circle cx="26" cy="26" r="24" stroke="#6366f1" strokeWidth="2" fill="rgba(99,102,241,0.08)" />
                <path d="M26 16v12M26 33v2" stroke="#6366f1" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
            </div>

            <h3 style={{
              fontSize: '22px', fontWeight: '700', marginBottom: '16px',
              color: 'var(--text-main, #fff)', letterSpacing: '-0.3px'
            }}>
              Response Submitted
            </h3>

            <p style={{ fontSize: '14px', lineHeight: '1.7', marginBottom: '12px', color: 'var(--text-secondary, #a0aec0)', maxWidth: '300px', margin: '0 auto 12px' }}>
              Thank you for your interest in Nurotra. We deeply appreciate your enthusiasm.
            </p>
            <p style={{ fontSize: '14px', lineHeight: '1.7', marginBottom: '28px', color: 'var(--text-secondary, #a0aec0)', maxWidth: '320px', margin: '0 auto 28px' }}>
              Nurotra is currently in an exclusive beta phase designed specifically for
              professionals, researchers, and academics actively working in their fields.
              You will be among the first to know as soon as access expands to your domain.
            </p>

            <div style={{
              fontSize: '12px', color: 'var(--text-secondary, #a0aec0)', opacity: 0.6,
              borderTop: '1px solid rgba(255,255,255,0.07)', paddingTop: '16px', marginTop: '8px'
            }}>
              You may try again after 24 hours.
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Loading state ────────────────────────────────────────────────────────────
  if (step === 'loading') {
    return (
      <div style={overlayStyle}>
        <div style={{ ...cardStyle, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '14px', minHeight: '120px' }}>
          <div style={spinnerStyle} />
          <span style={{ color: 'var(--text-secondary, #a0aec0)', fontSize: '0.95rem' }}>Verifying access…</span>
        </div>
      </div>
    );
  }

  // ── Form state ───────────────────────────────────────────────────────────────
  return (
    <div style={overlayStyle}>
      <div style={cardStyle}>
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: '28px' }}>
          <img src={logo} alt="Nurotra" style={{ width: '42px', marginBottom: '14px', opacity: 0.9 }} />
          <h2 style={{
            fontSize: '22px', fontWeight: '700', margin: '0 0 8px',
            background: 'linear-gradient(135deg, #00e5b0 0%, #6366f1 100%)',
            WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent'
          }}>
            Welcome to Nurotra!
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary, #a0aec0)', margin: 0, lineHeight: 1.5 }}>
            Please complete your profile to continue.
          </p>
        </div>

        {error && (
          <div style={{ background: 'rgba(255,77,77,0.1)', color: '#ff6b6b', padding: '10px 14px', borderRadius: '8px', fontSize: '13px', marginBottom: '18px', textAlign: 'center' }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Full Name */}
          <div>
            <label style={labelStyle}>Full Name <span style={{ color: '#6366f1' }}>*</span></label>
            <input
              type="text"
              name="fullName"
              value={formData.fullName}
              onChange={handleChange}
              placeholder="e.g. Dr. Jane Doe"
              required
              style={inputStyle}
            />
          </div>

          {/* Age */}
          <div>
            <label style={labelStyle}>Age <span style={{ color: '#6366f1' }}>*</span></label>
            <input
              type="number"
              name="age"
              value={formData.age}
              onChange={handleChange}
              min="13" max="120"
              placeholder="30"
              required
              style={{
                ...inputStyle,
                borderColor: formData.age && (Number(formData.age) < 13 || Number(formData.age) > 120)
                  ? '#ff6b6b' : 'var(--border-color, #3a3b50)'
              }}
            />
            {formData.age !== '' && (Number(formData.age) < 13 || Number(formData.age) > 120) && (
              <span style={{ color: '#ff6b6b', fontSize: '11px', marginTop: '4px', display: 'block' }}>Age must be between 13 and 120.</span>
            )}
          </div>

          {/* Nationality */}
          <div>
            <label style={labelStyle}>Nationality <span style={{ color: '#6366f1' }}>*</span></label>
            <select
              name="nationality"
              value={formData.nationality}
              onChange={handleChange}
              required
              style={{ ...inputStyle, cursor: 'pointer' }}
            >
              <option value="" disabled>Select your country</option>
              {countries.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          {/* Profession */}
          <div>
            <label style={labelStyle}>Profession <span style={{ color: '#6366f1' }}>*</span></label>
            <input
              type="text"
              name="profession"
              value={formData.profession}
              onChange={handleChange}
              placeholder="e.g. Professor, Research Scientist, Investment Banker"
              required
              style={inputStyle}
            />
          </div>

          <button
            type="submit"
            disabled={!isFormValid()}
            style={{
              marginTop: '6px',
              padding: '14px',
              borderRadius: '10px',
              background: isFormValid()
                ? 'linear-gradient(135deg, #00e5b0 0%, #6366f1 100%)'
                : 'rgba(255,255,255,0.08)',
              color: isFormValid() ? '#fff' : 'rgba(255,255,255,0.3)',
              fontWeight: '700',
              fontSize: '15px',
              border: 'none',
              cursor: isFormValid() ? 'pointer' : 'not-allowed',
              transition: 'all 0.2s ease',
              letterSpacing: '0.3px',
              boxShadow: isFormValid() ? '0 4px 20px rgba(99,102,241,0.35)' : 'none',
            }}
          >
            Complete Setup
          </button>
        </form>
      </div>
    </div>
  );
}

// ── Helpers ──────────────────────────────────────────────────────────────────

export const COOLDOWN_KEY_EXPORT = COOLDOWN_KEY;

export function isProfessionGateBlocked() {
  const blockedUntil = localStorage.getItem(COOLDOWN_KEY);
  if (!blockedUntil) return false;
  return Date.now() < Number(blockedUntil);
}

// ── Shared styles ─────────────────────────────────────────────────────────────

const overlayStyle = {
  position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
  backgroundColor: 'rgba(0,0,0,0.88)', zIndex: 99999,
  display: 'flex', justifyContent: 'center', alignItems: 'center',
  backdropFilter: 'blur(14px)',
  padding: '20px',
  boxSizing: 'border-box',
};

const cardStyle = {
  backgroundColor: 'var(--bg-card, #1a1b2e)',
  padding: '40px 36px',
  borderRadius: '16px',
  width: '100%',
  maxWidth: '440px',
  boxShadow: '0 20px 60px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.06)',
  color: 'var(--text-main, #fff)',
  maxHeight: '92vh',
  overflowY: 'auto',
};

const labelStyle = {
  display: 'block',
  marginBottom: '7px',
  fontSize: '13px',
  fontWeight: '600',
  color: 'var(--text-secondary, #c0c4d0)',
  letterSpacing: '0.2px',
};

const inputStyle = {
  width: '100%',
  padding: '12px 14px',
  borderRadius: '8px',
  border: '1px solid var(--border-color, #3a3b50)',
  backgroundColor: 'rgba(255,255,255,0.04)',
  color: '#fff',
  fontSize: '14px',
  boxSizing: 'border-box',
  outline: 'none',
  transition: 'border-color 0.2s',
};

const spinnerStyle = {
  width: '22px', height: '22px',
  border: '2.5px solid rgba(255,255,255,0.15)',
  borderTop: '2.5px solid #6366f1',
  borderRadius: '50%',
  animation: 'spin 0.8s linear infinite',
};
