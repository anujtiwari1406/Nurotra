import React, { useState } from 'react';
import { authService } from '../services/apiService';
import { useAuth } from '../context/AuthContext';

export default function OnboardingModal({ onSuccess }) {
  const [formData, setFormData] = useState({
    fullName: '',
    age: '',
    nationality: '',
    profession: ''
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { updateUser } = useAuth();

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const isFormValid = () => {
    return formData.fullName.trim() !== '' &&
           formData.age !== '' &&
           Number(formData.age) >= 13 &&
           Number(formData.age) <= 120 &&
           formData.nationality !== '' &&
           formData.profession.trim() !== '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isFormValid()) return;
    
    setLoading(true);
    setError('');

    try {
      const updatedUser = await authService.submitOnboarding({
        ...formData,
        age: Number(formData.age)
      });
      updateUser(updatedUser);
      if (onSuccess) onSuccess();
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'An error occurred during onboarding');
      setLoading(false);
    }
  };

  const countries = [
    "United States", "United Kingdom", "Canada", "Australia", "India", "Germany", "France", "Japan", "Brazil", "Other"
  ];

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
      backgroundColor: 'rgba(0, 0, 0, 0.85)', zIndex: 99999,
      display: 'flex', justifyContent: 'center', alignItems: 'center',
      backdropFilter: 'blur(10px)'
    }}>
      <div style={{
        backgroundColor: 'var(--bg-card, #1e1e2d)', padding: '40px', borderRadius: '12px',
        width: '100%', maxWidth: '450px', boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
        color: 'var(--text-main, #ffffff)'
      }}>
        <h2 style={{ marginBottom: '10px', textAlign: 'center', color: 'var(--accent-primary, #6366f1)' }}>Welcome to Nurotra!</h2>
        <p style={{ marginBottom: '25px', textAlign: 'center', color: 'var(--text-secondary, #a0aec0)', fontSize: '0.95rem' }}>
          Please complete your profile to continue. This information is required.
        </p>

        {error && <div style={{ color: '#ff4d4d', backgroundColor: 'rgba(255, 77, 77, 0.1)', padding: '10px', borderRadius: '6px', marginBottom: '20px', fontSize: '0.9rem', textAlign: 'center' }}>{error}</div>}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div>
            <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.9rem', fontWeight: 'bold' }}>Full Name *</label>
            <input 
              type="text" 
              name="fullName"
              value={formData.fullName} 
              onChange={handleChange} 
              placeholder="e.g. Jane Doe"
              required 
              style={{ width: '100%', padding: '12px', borderRadius: '6px', border: '1px solid var(--border-color, #3a3b50)', backgroundColor: 'var(--bg-input, #2a2b3d)', color: '#fff', fontSize: '1rem', boxSizing: 'border-box' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.9rem', fontWeight: 'bold' }}>Age *</label>
            <input 
              type="number" 
              name="age"
              value={formData.age} 
              onChange={handleChange} 
              min="13" max="120"
              placeholder="18"
              required 
              style={{ width: '100%', padding: '12px', borderRadius: '6px', border: formData.age && (formData.age < 13 || formData.age > 120) ? '1px solid #ff4d4d' : '1px solid var(--border-color, #3a3b50)', backgroundColor: 'var(--bg-input, #2a2b3d)', color: '#fff', fontSize: '1rem', boxSizing: 'border-box' }}
            />
            {formData.age !== '' && (formData.age < 13 || formData.age > 120) && (
              <span style={{ color: '#ff4d4d', fontSize: '0.8rem', marginTop: '5px', display: 'block' }}>Age must be between 13 and 120.</span>
            )}
          </div>

          <div>
            <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.9rem', fontWeight: 'bold' }}>Nationality *</label>
            <select 
              name="nationality" 
              value={formData.nationality} 
              onChange={handleChange} 
              required
              style={{ width: '100%', padding: '12px', borderRadius: '6px', border: '1px solid var(--border-color, #3a3b50)', backgroundColor: 'var(--bg-input, #2a2b3d)', color: '#fff', fontSize: '1rem', boxSizing: 'border-box' }}
            >
              <option value="" disabled>Select your country</option>
              {countries.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.9rem', fontWeight: 'bold' }}>Profession *</label>
            <input 
              type="text" 
              name="profession"
              value={formData.profession} 
              onChange={handleChange} 
              placeholder="e.g. Software Engineer"
              required 
              style={{ width: '100%', padding: '12px', borderRadius: '6px', border: '1px solid var(--border-color, #3a3b50)', backgroundColor: 'var(--bg-input, #2a2b3d)', color: '#fff', fontSize: '1rem', boxSizing: 'border-box' }}
            />
          </div>

          <button 
            type="submit" 
            disabled={!isFormValid() || loading}
            style={{ 
              marginTop: '10px', padding: '14px', borderRadius: '8px', 
              backgroundColor: isFormValid() && !loading ? 'var(--accent-primary, #6366f1)' : '#4a4b6a', 
              color: '#fff', fontWeight: 'bold', fontSize: '1rem', border: 'none', 
              cursor: isFormValid() && !loading ? 'pointer' : 'not-allowed',
              transition: 'background-color 0.2s',
              width: '100%', boxSizing: 'border-box'
            }}
          >
            {loading ? 'Saving...' : 'Complete Setup'}
          </button>
        </form>
      </div>
    </div>
  );
}
