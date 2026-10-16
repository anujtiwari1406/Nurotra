import React from 'react';
export default function HumanControl() {
  return (
    <section className="section-padding text-center" style={{display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
      <h2 className="heading-large editorial-font mb-4">Autonomous doesn&apos;t mean uncontrolled.</h2>
      <p style={{color: 'var(--nuro-warm-gray)', fontSize: '1.25rem', marginBottom: '4rem', textAlign: 'center'}}>Nurotra pauses and asks for your approval when making critical decisions.</p>
      
      <div className="nuro-card text-left" style={{maxWidth: '600px', width: '100%', margin: '0 auto', border: '2px solid var(--nuro-deep-blue)'}}>
         <div className="eyebrow" style={{color: 'var(--nuro-deep-blue)', marginBottom: '1.5rem'}}>ACTION REQUIRES YOUR APPROVAL</div>
         <h3 style={{fontSize: '1.5rem', marginBottom: '1.5rem'}}>Send approval & offer to applicant?</h3>
         <div style={{background: 'var(--nuro-cream)', padding: '1.5rem', borderRadius: '8px', marginBottom: '2rem'}}>
            <div style={{fontSize: '0.875rem', color: 'var(--nuro-warm-gray)', marginBottom: '0.5rem'}}>TO: applicant@example.com</div>
            <div style={{lineHeight: 1.6}}>
              Congratulations! Your credentials have been verified and your application is approved. We are pleased to provide your onboarding agreement and next steps.
            </div>
         </div>
         <div className="flex gap-4">
            <button className="btn btn-secondary" style={{flex: 1}}>Review Draft</button>
            <button className="btn btn-primary" style={{flex: 1, background: 'var(--nuro-deep-blue)'}}>Approve & Send</button>
         </div>
      </div>
    </section>
  );
}