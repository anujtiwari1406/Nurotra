import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import nurotraLogo from '../../../assets/NurotraLogo.png';

export default function LandingNav() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  
  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
      if (window.scrollY > 20 && mobileMenuOpen) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, [mobileMenuOpen]);

  const handleNavClick = (id) => (e) => {
    e.preventDefault();
    setMobileMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <nav style={{
      position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100,
      padding: scrolled || mobileMenuOpen ? '0.875rem 1.25rem' : '1.25rem 1.5rem',
      background: scrolled || mobileMenuOpen ? 'rgba(255, 249, 240, 0.96)' : 'transparent',
      backdropFilter: scrolled || mobileMenuOpen ? 'blur(12px)' : 'none',
      borderBottom: scrolled || mobileMenuOpen ? '1px solid rgba(17,17,17,0.06)' : 'none',
      boxShadow: scrolled || mobileMenuOpen ? '0 4px 20px rgba(0,0,0,0.04)' : 'none',
      transition: 'all 0.25s ease'
    }}>
      <div style={{maxWidth: '1280px', width: '100%', margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
        {/* LOGO */}
        <Link to="/" style={{textDecoration: 'none', color: 'inherit'}}>
          <div style={{fontWeight: 700, fontSize: '1.25rem', letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: '0.75rem'}}>
            <div style={{background: 'var(--nuro-black)', padding: '6px', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
              <img src={nurotraLogo} alt="Nurotra Logo" style={{height: '24px', width: 'auto', filter: 'brightness(0) invert(1)'}} />
            </div>
            <span style={{color: 'var(--nuro-black)', fontWeight: 700}}>NUROTRA</span>
          </div>
        </Link>
        
        {/* DESKTOP LINKS */}
        <div className="hide-on-mobile" style={{display: 'flex', gap: '2rem', fontSize: '0.875rem', fontWeight: 500}}>
          <a href="#product" style={{textDecoration: 'none', color: 'var(--nuro-black)'}} onClick={handleNavClick('product')}>Product</a>
          <a href="#workers" style={{textDecoration: 'none', color: 'var(--nuro-black)'}} onClick={handleNavClick('workers')}>Workers</a>
          <a href="#security" style={{textDecoration: 'none', color: 'var(--nuro-black)'}} onClick={handleNavClick('security')}>Security</a>
        </div>
        
        <div className="hide-on-mobile" style={{display: 'flex', gap: '1.5rem', alignItems: 'center'}}>
          <Link to="/login" style={{textDecoration: 'none', color: 'var(--nuro-black)', fontSize: '0.875rem', fontWeight: 500}}>Sign in</Link>
          <Link to="/signup" className="btn btn-primary" style={{padding: '0.5rem 1.125rem', fontSize: '0.875rem'}}>Get started →</Link>
        </div>

        {/* MOBILE MENU TOGGLE BUTTON */}
        <button 
          className="show-on-mobile" 
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          aria-label="Toggle navigation menu"
          style={{
            background: 'none', 
            border: 'none', 
            fontSize: '1.5rem', 
            lineHeight: 1,
            cursor: 'pointer', 
            color: 'var(--nuro-black)',
            padding: '4px',
            display: 'none'
          }}
        >
          {mobileMenuOpen ? '✕' : '☰'}
        </button>
      </div>

      {/* MOBILE DROPDOWN MENU */}
      {mobileMenuOpen && (
        <div 
          className="show-on-mobile"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
            padding: '1.25rem 0.5rem 0.75rem',
            borderTop: '1px solid rgba(17,17,17,0.06)',
            marginTop: '0.75rem',
            fontSize: '1rem',
            fontWeight: 500
          }}
        >
          <a 
            href="#product" 
            onClick={handleNavClick('product')}
            style={{textDecoration: 'none', color: 'var(--nuro-black)', padding: '0.5rem 0.75rem', borderRadius: '6px'}}
          >
            Product
          </a>
          <a 
            href="#workers" 
            onClick={handleNavClick('workers')}
            style={{textDecoration: 'none', color: 'var(--nuro-black)', padding: '0.5rem 0.75rem', borderRadius: '6px'}}
          >
            Workers
          </a>
          <a 
            href="#security" 
            onClick={handleNavClick('security')}
            style={{textDecoration: 'none', color: 'var(--nuro-black)', padding: '0.5rem 0.75rem', borderRadius: '6px'}}
          >
            Security
          </a>
          
          <div style={{height: '1px', background: 'rgba(17,17,17,0.08)', margin: '0.25rem 0'}} />
          
          <div style={{display: 'flex', flexDirection: 'column', gap: '0.75rem', paddingTop: '0.25rem'}}>
            <Link 
              to="/login" 
              onClick={() => setMobileMenuOpen(false)}
              style={{textDecoration: 'none', color: 'var(--nuro-black)', padding: '0.5rem 0.75rem', textAlign: 'center'}}
            >
              Sign in
            </Link>
            <Link 
              to="/signup" 
              onClick={() => setMobileMenuOpen(false)}
              className="btn btn-primary" 
              style={{width: '100%', textAlign: 'center', padding: '0.75rem'}}
            >
              Get started →
            </Link>
          </div>
        </div>
      )}

      <style>{`
        @media (max-width: 768px) {
          .hide-on-mobile { display: none !important; }
          .show-on-mobile { display: flex !important; }
          button.show-on-mobile { display: block !important; }
        }
      `}</style>
    </nav>
  );
}