import React, { useState, useEffect } from 'react';
import { authService } from '../services/apiService';
import { useAuth } from '../context/AuthContext';

const PREFLIGHT_PROFILE_KEY = 'nurotra_preflight_profile';

/**
 * OnboardingModal
 *
 * Shown to authenticated users who haven't completed onboarding yet.
 * Since the ProfessionGate already collected Full Name, Age, Nationality, Profession
 * BEFORE login, we attempt to auto-submit using that saved data.
 * If no preflight data exists (e.g. Google OAuth users), we show the full form.
 */
export default function OnboardingModal({ onSuccess }) {
  const { updateUser } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [autoSubmitting, setAutoSubmitting] = useState(false);

  // Pre-fill from the preflight profile saved before login
  const savedProfile = (() => {
    try {
      const raw = localStorage.getItem(PREFLIGHT_PROFILE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  })();

  const [formData, setFormData] = useState({
    fullName:    savedProfile?.fullName    || '',
    age:         savedProfile?.age         || '',
    nationality: savedProfile?.nationality || '',
    profession:  savedProfile?.profession  || '',
  });

  // If we have complete preflight data, auto-submit silently
  useEffect(() => {
    if (
      savedProfile?.fullName &&
      savedProfile?.age &&
      savedProfile?.nationality &&
      savedProfile?.profession
    ) {
      setAutoSubmitting(true);
      authService.submitOnboarding({
        ...savedProfile,
        age: Number(savedProfile.age),
      }).then((updatedUser) => {
        localStorage.removeItem(PREFLIGHT_PROFILE_KEY);
        localStorage.removeItem('nurotra_gate_passed'); // Reset gate for next session
        updateUser(updatedUser);
        if (onSuccess) onSuccess();
      }).catch((err) => {
        // Auto-submit failed — fall back to manual form
        console.error('Auto-onboarding failed:', err);
        setAutoSubmitting(false);
        setError('We could not complete your profile automatically. Please confirm below.');
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    setLoading(true);
    setError('');
    try {
      const updatedUser = await authService.submitOnboarding({
        ...formData,
        age: Number(formData.age),
      });
      localStorage.removeItem(PREFLIGHT_PROFILE_KEY);
      localStorage.removeItem('nurotra_gate_passed');
      updateUser(updatedUser);
      if (onSuccess) onSuccess();
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'An error occurred during onboarding');
      setLoading(false);
    }
  };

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

  // Auto-submitting spinner
  if (autoSubmitting) {
    return (
      <div style={overlayStyle}>
        <div style={{ ...cardStyle, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '14px', minHeight: '120px' }}>
          <div style={spinnerStyle} />
          <span style={{ color: 'var(--text-secondary, #a0aec0)', fontSize: '0.95rem' }}>Setting up your workspace…</span>
        </div>
      </div>
    );
  }

  return (
    <div style={overlayStyle}>
      <div style={cardStyle}>
        <h2 style={{ marginBottom: '10px', textAlign: 'center', color: 'var(--accent-primary, #6366f1)' }}>Welcome to Nurotra!</h2>
        <p style={{ marginBottom: '25px', textAlign: 'center', color: 'var(--text-secondary, #a0aec0)', fontSize: '0.95rem' }}>
          Please confirm your profile to continue.
        </p>

        {error && (
          <div style={{ color: '#ff4d4d', backgroundColor: 'rgba(255, 77, 77, 0.1)', padding: '10px', borderRadius: '6px', marginBottom: '20px', fontSize: '0.9rem', textAlign: 'center' }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div>
            <label style={labelStyle}>Full Name *</label>
            <input type="text" name="fullName" value={formData.fullName} onChange={handleChange}
              placeholder="e.g. Jane Doe" required style={inputStyle} />
          </div>

          <div>
            <label style={labelStyle}>Age *</label>
            <input type="number" name="age" value={formData.age} onChange={handleChange}
              min="13" max="120" placeholder="18" required
              style={{ ...inputStyle, borderColor: formData.age && (Number(formData.age) < 13 || Number(formData.age) > 120) ? '#ff4d4d' : 'var(--border-color, #3a3b50)' }} />
            {formData.age !== '' && (Number(formData.age) < 13 || Number(formData.age) > 120) && (
              <span style={{ color: '#ff4d4d', fontSize: '0.8rem', marginTop: '5px', display: 'block' }}>Age must be between 13 and 120.</span>
            )}
          </div>

          <div>
            <label style={labelStyle}>Nationality *</label>
            <select name="nationality" value={formData.nationality} onChange={handleChange} required style={{ ...inputStyle, cursor: 'pointer' }}>
              <option value="" disabled>Select your country</option>
              {countries.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          <div>
            <label style={labelStyle}>Profession *</label>
            <input type="text" name="profession" value={formData.profession} onChange={handleChange}
              placeholder="e.g. Software Engineer" required style={inputStyle} />
          </div>

          <button type="submit" disabled={!isFormValid() || loading}
            style={{
              marginTop: '10px', padding: '14px', borderRadius: '8px',
              backgroundColor: isFormValid() && !loading ? 'var(--accent-primary, #6366f1)' : '#4a4b6a',
              color: '#fff', fontWeight: 'bold', fontSize: '1rem', border: 'none',
              cursor: isFormValid() && !loading ? 'pointer' : 'not-allowed',
              transition: 'background-color 0.2s', width: '100%', boxSizing: 'border-box'
            }}>
            {loading ? 'Saving...' : 'Complete Setup'}
          </button>
        </form>
      </div>
    </div>
  );
}

const overlayStyle = {
  position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
  backgroundColor: 'rgba(0, 0, 0, 0.85)', zIndex: 99999,
  display: 'flex', justifyContent: 'center', alignItems: 'center',
  backdropFilter: 'blur(10px)', padding: '20px', boxSizing: 'border-box',
};

const cardStyle = {
  backgroundColor: 'var(--bg-card, #1e1e2d)', padding: '40px', borderRadius: '12px',
  width: '100%', maxWidth: '450px', boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
  color: 'var(--text-main, #ffffff)', maxHeight: '92vh', overflowY: 'auto',
};

const labelStyle = {
  display: 'block', marginBottom: '8px', fontSize: '0.9rem', fontWeight: 'bold',
};

const inputStyle = {
  width: '100%', padding: '12px', borderRadius: '6px',
  border: '1px solid var(--border-color, #3a3b50)',
  backgroundColor: 'var(--bg-input, #2a2b3d)', color: '#fff',
  fontSize: '1rem', boxSizing: 'border-box',
};

const spinnerStyle = {
  width: '22px', height: '22px',
  border: '2.5px solid rgba(255,255,255,0.15)',
  borderTop: '2.5px solid #6366f1',
  borderRadius: '50%',
  animation: 'spin 0.8s linear infinite',
};
