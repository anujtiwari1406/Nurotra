import React from 'react';
import { Link } from 'react-router-dom';
import nurotraLogo from '../../../assets/NurotraLogo.png';

export default function LandingFooter() {
  const scrollTo = (id) => (e) => {
    e.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <footer
      style={{
        borderTop: '1px solid rgba(17, 17, 17, 0.08)',
        background: 'var(--nuro-warm-cream)',
        padding: '5rem 2rem 2.5rem',
        color: 'var(--nuro-warm-gray)',
        fontFamily: '"Inter", sans-serif',
      }}
    >
      <div style={{ maxWidth: '1280px', margin: '0 auto' }}>
        {/* Centered Brand Section */}
        <div
          style={{
            maxWidth: '540px',
            margin: '0 auto 3.5rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
          }}
        >
          {/* Centered Logo & Brand Name */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.75rem',
              marginBottom: '1.25rem',
            }}
          >
            <div
              style={{
                background: 'var(--nuro-black)',
                padding: '6px',
                borderRadius: '6px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <img
                src={nurotraLogo}
                alt="Nurotra"
                style={{ height: '22px', width: 'auto', filter: 'brightness(0) invert(1)' }}
              />
            </div>
            <span
              style={{
                fontWeight: 700,
                fontSize: '1.25rem',
                letterSpacing: '-0.02em',
                color: 'var(--nuro-black)',
              }}
            >
              NUROTRA
            </span>
          </div>

          {/* Centered Description */}
          <p
            style={{
              fontSize: '0.9375rem',
              lineHeight: 1.6,
              color: 'var(--nuro-warm-gray)',
              margin: '0 0 1.25rem 0',
              textAlign: 'center',
            }}
          >
            The autonomous workforce orchestration platform. Empowering teams to manage outcomes, not manual steps.
          </p>

          {/* Centered Status Badge */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontSize: '0.75rem',
              color: 'var(--nuro-black)',
              background: 'rgba(24, 72, 122, 0.06)',
              border: '1px solid rgba(24, 72, 122, 0.12)',
              padding: '0.35rem 0.85rem',
              borderRadius: '20px',
              fontFamily: 'ui-monospace, SFMono-Regular, monospace',
            }}
          >
            <span
              style={{
                width: '6px',
                height: '6px',
                borderRadius: '50%',
                background: '#10B981',
                boxShadow: '0 0 0 2px rgba(16, 185, 129, 0.2)',
                display: 'inline-block',
              }}
            />
            All systems operational
          </div>
        </div>

        {/* Navigation Columns (Centered) */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            gap: '5rem',
            flexWrap: 'wrap',
            paddingBottom: '3.5rem',
            textAlign: 'center',
          }}
        >
          {/* Column 1: Product */}
          <div style={{ minWidth: '150px' }}>
            <div
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: 'var(--nuro-black)',
                marginBottom: '1rem',
                fontFamily: 'ui-monospace, SFMono-Regular, monospace',
              }}
            >
              Product
            </div>
            <ul
              style={{
                listStyle: 'none',
                padding: 0,
                margin: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
                fontSize: '0.875rem',
              }}
            >
              <li>
                <a href="#product" onClick={scrollTo('product')} className="footer-link">
                  Orchestration
                </a>
              </li>
              <li>
                <a href="#workers" onClick={scrollTo('workers')} className="footer-link">
                  Autonomous Workers
                </a>
              </li>
              <li>
                <a href="#security" onClick={scrollTo('security')} className="footer-link">
                  Enterprise Security
                </a>
              </li>
            </ul>
          </div>

          {/* Column 2: Platform */}
          <div style={{ minWidth: '150px' }}>
            <div
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: 'var(--nuro-black)',
                marginBottom: '1rem',
                fontFamily: 'ui-monospace, SFMono-Regular, monospace',
              }}
            >
              Platform
            </div>
            <ul
              style={{
                listStyle: 'none',
                padding: 0,
                margin: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
                fontSize: '0.875rem',
              }}
            >
              <li>
                <Link to="/login" className="footer-link">
                  Sign In
                </Link>
              </li>
              <li>
                <Link to="/signup" className="footer-link">
                  Create Account
                </Link>
              </li>
              <li>
                <a href="#product" onClick={scrollTo('product')} className="footer-link">
                  Documentation
                </a>
              </li>
            </ul>
          </div>

          {/* Column 3: Trust */}
          <div style={{ minWidth: '150px' }}>
            <div
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: 'var(--nuro-black)',
                marginBottom: '1rem',
                fontFamily: 'ui-monospace, SFMono-Regular, monospace',
              }}
            >
              Trust
            </div>
            <ul
              style={{
                listStyle: 'none',
                padding: 0,
                margin: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
                fontSize: '0.875rem',
              }}
            >
              <li>
                <span className="footer-link" style={{ cursor: 'default' }}>
                  SOC 2 Type II
                </span>
              </li>
              <li>
                <span className="footer-link" style={{ cursor: 'default' }}>
                  Human in the Loop
                </span>
              </li>
              <li>
                <span className="footer-link" style={{ cursor: 'default' }}>
                  Data Privacy
                </span>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar: Copyright & Fine Print */}
        <div
          style={{
            borderTop: '1px solid rgba(17, 17, 17, 0.06)',
            paddingTop: '2rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
            fontSize: '0.8125rem',
            color: 'var(--nuro-warm-gray)',
          }}
        >
          <div>
            &copy; {new Date().getFullYear()} Nurotra, Inc. All rights reserved.
          </div>
          <div style={{ display: 'flex', gap: '1.25rem', alignItems: 'center' }}>
            <span style={{ cursor: 'pointer' }} className="footer-link">
              Privacy Policy
            </span>
            <span>&bull;</span>
            <span style={{ cursor: 'pointer' }} className="footer-link">
              Terms of Service
            </span>
            <span>&bull;</span>
            <span style={{ cursor: 'pointer' }} className="footer-link">
              Security
            </span>
          </div>
        </div>
      </div>

      <style>{`
        .footer-link {
          color: var(--nuro-warm-gray);
          text-decoration: none;
          transition: color 0.15s ease;
        }
        .footer-link:hover {
          color: var(--nuro-black);
        }
      `}</style>
    </footer>
  );
}