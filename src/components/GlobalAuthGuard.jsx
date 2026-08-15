import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import Login from "../pages/auth/login";
import Signup from "../pages/auth/signUp";
import OtpVerify from "../pages/auth/OtpVerify";
import OnboardingModal from "./OnboardingModal";

export default function GlobalAuthGuard({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', background: 'var(--bg-main)' }}>
        <div style={{ color: 'var(--text-main)', fontSize: '1.2rem' }}>Loading Nurotra...</div>
      </div>
    );
  }

  if (!user) {
    // Determine which auth component to show
    let AuthComponent = <Login />;
    if (location.pathname === "/signup") {
      AuthComponent = <Signup />;
    } else if (location.pathname === "/verify-otp") {
      AuthComponent = <OtpVerify />;
    }

    return (
      <div style={{ position: "relative", minHeight: "100vh", width: "100%", overflow: "hidden" }}>
        {/* Background Blurred Content */}
        <div style={{ filter: "blur(12px)", pointerEvents: "none", userSelect: "none", minHeight: "100vh", opacity: 0.8 }}>
          {children}
        </div>
        
        {/* Foreground Auth Overlay */}
        <div style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", zIndex: 9999, overflowY: "auto", background: "rgba(0,0,0,0.4)" }}>
          {AuthComponent}
        </div>
      </div>
    );
  }

  if (user && user.onboarding_completed === false) {
    return (
      <div style={{ position: "relative", minHeight: "100vh", width: "100%", overflow: "hidden" }}>
        {/* Background Blurred Content */}
        <div style={{ filter: "blur(12px)", pointerEvents: "none", userSelect: "none", minHeight: "100vh", opacity: 0.8 }}>
          {children}
        </div>
        
        {/* Foreground Auth Overlay */}
        <div style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", zIndex: 9999, overflowY: "auto" }}>
          <OnboardingModal />
        </div>
      </div>
    );
  }

  return children;
}
