import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import Login from "../pages/auth/login";
import Signup from "../pages/auth/signUp";
import OtpVerify from "../pages/auth/OtpVerify";
import OnboardingModal from "./OnboardingModal";
import ProfessionGate, { isProfessionGateBlocked, COOLDOWN_KEY_EXPORT } from "./ProfessionGate";

// localStorage key that tracks whether the visitor has passed the profession gate
const GATE_PASSED_KEY = "nurotra_gate_passed";

export default function GlobalAuthGuard({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  // Has the visitor already passed the profession gate in this browser session?
  const [gatePassed, setGatePassed] = useState(() => {
    return localStorage.getItem(GATE_PASSED_KEY) === "true";
  });

  // If the visitor is currently blocked (24hr cooldown), show restricted view
  const [isBlocked] = useState(() => isProfessionGateBlocked());

  // ✨ Allow public landing pages to render completely unmodified and instantly
  const publicRoutes = ["/", "/agents", "/collab"];
  if (publicRoutes.includes(location.pathname)) {
    return children;
  }

  // ── Loading splash ─────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100vh", background: "var(--bg-main)" }}>
        <div style={{ color: "var(--text-main)", fontSize: "1.2rem" }}>Loading Nurotra...</div>
      </div>
    );
  }

  // ── Authenticated user needs onboarding ────────────────────────────────────
  if (user && user.onboarding_completed === false) {
    return (
      <div style={{ position: "relative", minHeight: "100vh", width: "100%", overflow: "hidden" }}>
        <div style={{ filter: "blur(12px)", pointerEvents: "none", userSelect: "none", minHeight: "100vh", opacity: 0.8 }}>
          {children}
        </div>
        <div style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", zIndex: 9999, overflowY: "auto" }}>
          <OnboardingModal onSuccess={() => {
            // After onboarding is done, clear the gate pass so it won't re-trigger
          }} />
        </div>
      </div>
    );
  }

  // ── Authenticated & onboarded — show the app ───────────────────────────────
  if (user) {
    return children;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // UNAUTHENTICATED FLOW
  // Step 1: Profession Gate (must pass before seeing login/signup)
  // Step 2: Auth (Login / Signup / OTP)
  // ─────────────────────────────────────────────────────────────────────────

  // Determine which auth step to show (after gate is passed)
  
  let AuthComponent = <Login />;
  if (location.pathname === "/signup") {
    AuthComponent = <Signup />;
  } else if (location.pathname === "/verify-otp") {
    AuthComponent = <OtpVerify />;
  }

  // If gate is NOT yet passed (and visitor is not blocked), show ProfessionGate first
  // EXCEPTION: If the user is explicitly trying to sign in (/login), we skip the gate
  // because they already have an account.
  if (!gatePassed && !isBlocked && location.pathname !== '/login') {
    return (
      <div style={{ position: "relative", minHeight: "100vh", width: "100%", overflow: "hidden" }}>
        {/* Blurred background preview */}
        <div style={{ filter: "blur(12px)", pointerEvents: "none", userSelect: "none", minHeight: "100vh", opacity: 0.8 }}>
          {children}
        </div>
        {/* ProfessionGate overlay */}
        <ProfessionGate
          onAllowed={() => {
            localStorage.setItem(GATE_PASSED_KEY, "true");
            setGatePassed(true);
          }}
        />
      </div>
    );
  }

  // If visitor is blocked (24hr cooldown), show the blocked state from ProfessionGate directly
  if (isBlocked) {
    return (
      <div style={{ position: "relative", minHeight: "100vh", width: "100%", overflow: "hidden" }}>
        <div style={{ filter: "blur(12px)", pointerEvents: "none", userSelect: "none", minHeight: "100vh", opacity: 0.8 }}>
          {children}
        </div>
        {/* Render ProfessionGate in restricted mode via a forced-restricted wrapper */}
        <ProfessionGateBlocked />
      </div>
    );
  }

  // Gate is passed → show the auth form
  return (
    <div style={{ position: "relative", minHeight: "100vh", width: "100%", overflow: "hidden" }}>
      {/* Blurred background preview */}
      <div style={{ filter: "blur(12px)", pointerEvents: "none", userSelect: "none", minHeight: "100vh", opacity: 0.8 }}>
        {children}
      </div>
      {/* Auth overlay */}
      <div style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", zIndex: 9999, overflowY: "auto", background: "rgba(0,0,0,0.4)" }}>
        {AuthComponent}
      </div>
    </div>
  );
}

// ── ProfessionGateBlocked ─────────────────────────────────────────────────────
// Shows "Response Submitted" screen for users still within their 24hr cooldown.
function ProfessionGateBlocked() {
  const blockedUntil = localStorage.getItem(COOLDOWN_KEY_EXPORT);
  const hoursLeft = blockedUntil
    ? Math.max(0, Math.ceil((Number(blockedUntil) - Date.now()) / (1000 * 60 * 60)))
    : 24;

  return (
    <div style={{
      position: "fixed", top: 0, left: 0, width: "100vw", height: "100vh",
      backgroundColor: "rgba(0,0,0,0.88)", zIndex: 99999,
      display: "flex", justifyContent: "center", alignItems: "center",
      backdropFilter: "blur(14px)", padding: "20px", boxSizing: "border-box",
    }}>
      <div style={{
        backgroundColor: "var(--bg-card, #1a1b2e)", padding: "42px 36px",
        borderRadius: "16px", width: "100%", maxWidth: "420px",
        boxShadow: "0 20px 60px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.06)",
        color: "var(--text-main, #fff)", textAlign: "center",
      }}>
        <div style={{ marginBottom: "20px" }}>
          <svg width="52" height="52" viewBox="0 0 52 52" fill="none" style={{ opacity: 0.7 }}>
            <circle cx="26" cy="26" r="24" stroke="#6366f1" strokeWidth="2" fill="rgba(99,102,241,0.08)" />
            <path d="M26 16v12M26 33v2" stroke="#6366f1" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
        </div>
        <h3 style={{ fontSize: "22px", fontWeight: "700", marginBottom: "16px", color: "var(--text-main, #fff)", letterSpacing: "-0.3px" }}>
          Response Submitted
        </h3>
        <p style={{ fontSize: "14px", lineHeight: "1.7", color: "var(--text-secondary, #a0aec0)", maxWidth: "320px", margin: "0 auto 12px" }}>
          Thank you for your interest in Nurotra. We deeply appreciate your enthusiasm.
        </p>
        <p style={{ fontSize: "14px", lineHeight: "1.7", color: "var(--text-secondary, #a0aec0)", maxWidth: "320px", margin: "0 auto 28px" }}>
          Nurotra is currently in an exclusive beta phase designed specifically for
          professionals, researchers, and academics actively working in their fields.
          You will be among the first to know as soon as access expands to your domain.
        </p>
        <div style={{ fontSize: "12px", color: "var(--text-secondary, #a0aec0)", opacity: 0.6, borderTop: "1px solid rgba(255,255,255,0.07)", paddingTop: "16px" }}>
          You may try again in approximately {hoursLeft} hour{hoursLeft !== 1 ? "s" : ""}.
        </div>
      </div>
    </div>
  );
}
