import React from 'react';
import { Link } from 'react-router-dom';
export default function FinalCTASection() {
  return (
    <section className="section-padding text-center" style={{paddingTop: 'clamp(4rem, 8vw, 8rem)', paddingBottom: 'clamp(5rem, 10vw, 10rem)', display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
      <h2 className="heading-huge editorial-font mb-2">Stop managing every step.</h2>
      <h2 className="heading-huge editorial-font mb-8" style={{color: 'var(--nuro-warm-gray)'}}>Start managing the work.</h2>
      <div style={{display: 'flex', justifyContent: 'center', marginTop: '1.5rem', width: '100%', maxWidth: '320px'}}>
        <Link to="/signup" className="btn btn-primary" style={{fontSize: 'clamp(0.95rem, 2.2vw, 1.125rem)', padding: '0.875rem clamp(1.5rem, 5vw, 3rem)', width: 'auto'}}>Get started &rarr;</Link>
      </div>
    </section>
  );
}