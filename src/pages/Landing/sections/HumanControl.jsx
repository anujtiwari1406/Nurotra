import React from 'react';
export default function HumanControl() {
  return (
    <section className="section-padding text-center" style={{display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
      <h2 className="heading-large editorial-font mb-4">Autonomous doesn&apos;t mean uncontrolled.</h2>
      <p style={{color: 'var(--nuro-warm-gray)', fontSize: 'clamp(1rem, 2.5vw, 1.25rem)', marginBottom: 'clamp(2rem, 5vw, 4rem)', textAlign: 'center'}}>
        Nurotra pauses and asks for your approval when making critical decisions.
      </p>
      
      <div className="nuro-card text-left" style={{maxWidth: '600px', width: '100%', margin: '0 auto', border: '2px solid var(--nuro-deep-blue)', padding: 'clamp(1.25rem, 4vw, 2rem)', boxSizing: 'border-box'}}>
         <div className="eyebrow" style={{color: 'var(--nuro-deep-blue)', marginBottom: '1.25rem'}}>ACTION REQUIRES YOUR APPROVAL</div>
         <h3 style={{fontSize: 'clamp(1.2rem, 3vw, 1.5rem)', marginBottom: '1.25rem'}}>Send approval & offer to applicant?</h3>
         <div style={{background: 'var(--nuro-cream)', padding: '1.25rem', borderRadius: '8px', marginBottom: '1.5rem', boxSizing: 'border-box'}}>
            <div style={{fontSize: '0.8125rem', color: 'var(--nuro-warm-gray)', marginBottom: '0.5rem', wordBreak: 'break-all'}}>TO: applicant@example.com</div>
            <div style={{lineHeight: 1.6, fontSize: '0.9375rem'}}>
              Congratulations! Your credentials have been verified and your application is approved. We are pleased to provide your onboarding agreement and next steps.
            </div>
         </div>
         <div style={{display: 'flex', gap: '1rem', flexWrap: 'wrap'}}>
            <button className="btn btn-secondary" style={{flex: '1 1 180px'}}>Review Draft</button>
            <button className="btn btn-primary" style={{flex: '1 1 180px', background: 'var(--nuro-deep-blue)'}}>Approve & Send</button>
         </div>
      </div>
    </section>
  );
}