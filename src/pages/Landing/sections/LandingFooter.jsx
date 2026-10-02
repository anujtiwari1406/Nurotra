import React from 'react';
export default function LandingFooter() {
  return (
    <footer style={{padding: '4rem 2rem', borderTop: '1px solid rgba(17,17,17,0.05)', color: 'var(--nuro-warm-gray)'}}>
      <div style={{maxWidth: '1280px', margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
        <div style={{fontWeight: 600, color: 'var(--nuro-black)'}}>NUROTRA</div>
        <div className="flex gap-6 text-sm">
          <a href="#" style={{color: 'inherit', textDecoration: 'none'}}>Product</a>
          <a href="#" style={{color: 'inherit', textDecoration: 'none'}}>Security</a>
          <a href="#" style={{color: 'inherit', textDecoration: 'none'}}>Terms</a>
        </div>
      </div>
    </footer>
  );
}