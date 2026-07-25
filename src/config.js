// Centralized configuration for the application

// API Base URL
// In production (Vercel/Render), VITE_API_URL should be set in environment variables
// If not set, it dynamically falls back to the current window location origin in production,
// and http://localhost:5000 in local development mode.
const getApiUrl = () => {
  if (import.meta.env.VITE_API_URL) {
    return import.meta.env.VITE_API_URL;
  }
  return import.meta.env.DEV ? "http://localhost:5000" : window.location.origin;
};

export const API_BASE_URL = getApiUrl();

export const GOOGLE_AUTH_URL = `${API_BASE_URL}/api/auth/google`;
