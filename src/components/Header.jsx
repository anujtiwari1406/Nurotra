import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import CurrencySelector from "./CurrencySelector";
import logo from "../assets/NurotraLogo.png";
import { useNavigate, useLocation } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import "../styles/header.css";

export default function Header() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const [theme, setTheme] = useState(
    localStorage.getItem("theme") || "light"
  );

  // Apply saved theme immediately
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  // Scroll: add/remove glass effect
  useEffect(() => {
    const header = document.querySelector("header");

    const onScroll = () => {
      if (window.scrollY > 20) header.classList.add("scrolled");
      else header.classList.remove("scrolled");
    };

    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Toggle theme
  const toggleTheme = () => {
    const newTheme = theme === "dark" ? "light" : "dark";
    setTheme(newTheme);
    localStorage.setItem("theme", newTheme);
  };

  const isDarkMode = theme === "dark";

  return (
    <header>
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginLeft: '1rem' }}>
        {location.pathname !== '/' && (
          <button 
            onClick={() => navigate('/')}
            className="header-back-btn"
            title="Return to Master Orchestrator"
          >
            <ArrowLeft size={18} />
          </button>
        )}

        {/* LOGO AREA */}
        <div 
          className="logo-wrap" 
          onClick={() => navigate('/')}
          style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.75rem' }}
          title="Nurotra Home"
        >
          <div style={{ background: 'var(--nuro-black)', padding: '5px 6px', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <img src={logo} alt="Nurotra Logo" style={{ height: '22px', width: 'auto', filter: 'brightness(0) invert(1)' }} />
          </div>
          <span style={{ fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--nuro-black)', fontSize: '1.25rem', fontFamily: 'var(--nuro-font-primary)' }}>NUROTRA</span>
        </div>
      </div>

      {/* NAV LINKS */}
      <nav>
        <div className="nav-actions">
          <CurrencySelector />
          <button
            className="theme-toggle"
            onClick={toggleTheme}
            aria-label="Toggle Theme"
          >
            {isDarkMode ? "☀️" : "🌙"}
          </button>
        </div>

        {user ? (
          <div className="header-user-section">
            {user.role === 'admin' && (
              <button
                className="btn-outline header-admin-btn"
                onClick={() => navigate("/admin/dashboard")}
              >
                Admin Dashboard
              </button>
            )}
            <span className="welcome-text header-welcome-text">Hi, {user.name}</span>

            <div
              onClick={() => navigate("/profile")}
              className="header-profile-icon"
              title="View Profile"
            >
              👤
            </div>
          </div>
        ) : (
          <>
            <a onClick={() => navigate("/login")}>Login</a>
            <button
              className="btn-primary"
              onClick={() => navigate("/signup")}
            >
              Sign Up
            </button>
          </>
        )}
      </nav>
    </header>
  );
}
