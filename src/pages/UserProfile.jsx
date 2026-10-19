import React, { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useNavigate } from "react-router-dom";
import "../styles/userProfile.css";
import BackgroundEffects from "../components/BackgroundEffects";
import CurrencySelector from "../components/CurrencySelector";
import api from "../services/apiService";
import { Camera, ArrowLeft, LogOut, Check, Copy } from "lucide-react";

export default function UserProfile() {
    const { user, logout, updateUser } = useAuth();
    const navigate = useNavigate();

    // Theme Toggle Logic
    const [theme, setTheme] = React.useState(localStorage.getItem("theme") || "landing");
    const [copied, setCopied] = useState(false);
    const [uploading, setUploading] = useState(false);

    const toggleTheme = () => {
        const next = theme === "dark" ? "landing" : "dark";
        setTheme(next);
        document.documentElement.setAttribute("data-theme", next);
        localStorage.setItem("theme", next);
    };

    if (!user) {
        return (
            <div className="profile-container profile-login-warning">
                <div className="profile-card-wrapper" style={{ padding: '3rem 2rem' }}>
                    <h2 style={{ marginBottom: '1.5rem', color: 'var(--nuro-black)' }}>Please log in to view your profile.</h2>
                    <button className="btn-secondary" onClick={() => navigate("/login")}>Login</button>
                </div>
            </div>
        );
    }

    const nuroId = user.uniqueId || user._id?.substring(0, 14) || "N/A";

    const handleCopyId = () => {
        if (nuroId && nuroId !== "N/A") {
            navigator.clipboard.writeText(nuroId);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        }
    };

    const handleImageUpload = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        try {
            setUploading(true);
            const formData = new FormData();
            formData.append("file", file);

            const uploadRes = await api.post("/upload", formData);

            if (uploadRes.data && uploadRes.data.url) {
                const newUrl = uploadRes.data.url;

                if (user.role === 'influencer') {
                    await api.post("/influencer", { profileImg: newUrl });
                } else if (user.role === 'brand') {
                    await api.post("/brand", { profileImg: newUrl });
                }

                updateUser({ profileImg: newUrl });
            }
        } catch (err) {
            console.error("Failed to upload profile photo", err);
            alert("Failed to upload photo. Please try again.");
        } finally {
            setUploading(false);
        }
    };

    const handleLogout = () => {
        logout();
        navigate("/");
    };

    const userInitials = user.name
        ? user.name.split(' ').map(n => n[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()
        : 'U';

    return (
        <div className="profile-container">
            <BackgroundEffects />

            {/* Top Right Controls */}
            <div className="profile-theme-toggle-wrapper">
                <CurrencySelector />
                <button
                    className="icon-btn-floating"
                    onClick={toggleTheme}
                    title="Toggle Theme"
                >
                    {theme === "dark" ? "☀️" : "🌙"}
                </button>
            </div>

            <div className="profile-card-wrapper">
                <div className="profile-header">
                    <div className={`profile-avatar-large ${uploading ? "uploading" : ""}`}>
                        {user.profileImg ? (
                            <img src={user.profileImg} alt={user.name} />
                        ) : (
                            <div className="avatar-initials">{userInitials}</div>
                        )}

                        {/* Hidden File Input */}
                        <input
                            type="file"
                            id="avatar-upload"
                            accept="image/*"
                            onChange={handleImageUpload}
                            style={{ display: 'none' }}
                            disabled={uploading}
                        />

                        {/* Overlay Trigger */}
                        <label htmlFor="avatar-upload" className="profile-photo-edit-overlay" title="Update photo">
                            <Camera size={14} />
                        </label>
                    </div>

                    <h1 className="profile-user-name">{user.name}</h1>
                    {user.role && (
                        <div className="profile-role-badge">
                            {user.role}
                        </div>
                    )}
                </div>

                <div className="profile-details">
                    <div className="detail-item">
                        <label>NURO ID</label>
                        <div className="id-container">
                            <span className="unique-id-value">{nuroId}</span>
                            <button className="copy-id-btn" onClick={handleCopyId} title="Copy ID">
                                {copied ? <Check size={13} color="#15803d" /> : <Copy size={13} />}
                            </button>
                        </div>
                    </div>

                    <div className="detail-item">
                        <label>EMAIL</label>
                        <span className="detail-value email-value">{user.email}</span>
                    </div>

                    <div className="detail-item">
                        <label>STATUS</label>
                        <span className="detail-value status-active">
                            <span className="status-dot"></span>
                            Active
                        </span>
                    </div>

                    <div className="detail-item">
                        <label>JOINED</label>
                        <span className="detail-value">
                            {new Date(user.createdAt || Date.now()).toLocaleDateString('en-GB')}
                        </span>
                    </div>
                </div>

                <div className="profile-actions-footer">
                    <button className="btn-secondary profile-btn" onClick={() => navigate(-1)}>
                        <ArrowLeft size={16} />
                        <span>Back</span>
                    </button>
                    <button className="btn-danger profile-btn" onClick={handleLogout}>
                        <LogOut size={16} />
                        <span>Sign Out</span>
                    </button>
                </div>
            </div>
        </div>
    );
}
