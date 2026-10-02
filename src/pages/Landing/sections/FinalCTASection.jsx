import React from 'react';
import { Link } from 'react-router-dom';
export default function FinalCTASection() {
  return (
    <section className="section-padding text-center" style={{paddingTop: '8rem', paddingBottom: '12rem', display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
      <h2 className="heading-huge editorial-font mb-2">Stop managing every step.</h2>
      <h2 className="heading-huge editorial-font mb-8" style={{color: 'var(--nuro-warm-gray)'}}>Start managing the work.</h2>
      <div style={{display: 'flex', justifyContent: 'center', marginTop: '2rem'}}>
        <Link to="/signup" className="btn btn-primary" style={{fontSize: '1.125rem', padding: '1rem 3rem'}}>Get started &rarr;</Link>
      </div>
    </section>
  );
}