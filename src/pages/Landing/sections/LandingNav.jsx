import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import nurotraLogo from '../../../assets/NurotraLogo.png';

export default function LandingNav() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  
  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <nav style={{
      position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100,
      padding: '1rem 2rem',
      background: scrolled ? 'rgba(255, 249, 240, 0.95)' : 'transparent',
      backdropFilter: scrolled ? 'blur(10px)' : 'none',
      borderBottom: scrolled ? '1px solid rgba(17,17,17,0.05)' : 'none',
      transition: 'all 0.3s ease'
    }}>
      <div style={{maxWidth: '1280px', width: '100%', margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
        {/* LOGO */}
        <div style={{fontWeight: 700, fontSize: '1.25rem', letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: '0.75rem'}}>
          <div style={{background: 'var(--nuro-black)', padding: '6px', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
            <img src={nurotraLogo} alt="Nurotra Logo" style={{height: '24px', width: 'auto', filter: 'brightness(0) invert(1)'}} />
          </div>
          <span className="hide-on-mobile">NUROTRA</span>
        </div>
        
        {/* DESKTOP LINKS */}
        <div className="hide-on-mobile" style={{display: 'flex', gap: '2rem', fontSize: '0.875rem', fontWeight: 500}}>
          <a href="#product" style={{textDecoration: 'none', color: 'var(--nuro-black)'}} onClick={(e) => { e.preventDefault(); document.getElementById('product')?.scrollIntoView({ behavior: 'smooth' }); }}>Product</a>
          <a href="#workers" style={{textDecoration: 'none', color: 'var(--nuro-black)'}} onClick={(e) => { e.preventDefault(); document.getElementById('workers')?.scrollIntoView({ behavior: 'smooth' }); }}>Workers</a>
          <a href="#security" style={{textDecoration: 'none', color: 'var(--nuro-black)'}} onClick={(e) => { e.preventDefault(); document.getElementById('security')?.scrollIntoView({ behavior: 'smooth' }); }}>Security</a>
        </div>
        
        <div className="hide-on-mobile" style={{display: 'flex', gap: '1.5rem', alignItems: 'center'}}>
          <Link to="/login" style={{textDecoration: 'none', color: 'var(--nuro-black)', fontSize: '0.875rem', fontWeight: 500}}>Sign in</Link>
          <Link to="/signup" className="btn btn-primary" style={{padding: '0.5rem 1rem', fontSize: '0.875rem'}}>Get started →</Link>
        </div>

        {/* MOBILE MENU BUTTON */}
        <button 
          className="show-on-mobile" 
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          style={{background: 'transparent', border: 'none', fontSize: '1.5rem', cursor: 'pointer', display: 'none'}}
        >
          ☰
        </button>
      </div>

      <style>{`
        @media (max-width: 768px) {
          .hide-on-mobile { display: none !important; }
          .show-on-mobile { display: block !important; }
        }
      `}</style>
    </nav>
  );
}