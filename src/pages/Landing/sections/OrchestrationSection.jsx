import React from 'react';
export default function OrchestrationSection() {
  return (
    <section className="section-padding text-center">
      <h2 className="heading-large editorial-font mb-4">The workers don't work alone.</h2>
      <p style={{color: 'var(--nuro-warm-gray)', fontSize: '1.25rem', marginBottom: '4rem'}}>The value isn't one worker. It's the workforce orchestration.</p>
      
      <div className="nuro-card" style={{maxWidth: '900px', margin: '0 auto', background: 'var(--nuro-warm-cream)', padding: '4rem 2rem'}}>
        <div className="font-mono text-sm flex-col items-center gap-6">
          <div style={{fontWeight: 600, background: 'var(--nuro-white)', padding: '1rem 2rem', borderRadius: '30px', boxShadow: 'var(--shadow-subtle)'}}>OBJECTIVE</div>
          
          <div style={{color: 'var(--nuro-deep-blue)', height: '40px', width: '2px', background: 'var(--nuro-deep-blue)'}}></div>
          
          <div style={{background: 'var(--nuro-black)', color: 'var(--nuro-white)', padding: '1.5rem 3rem', borderRadius: '12px', fontSize: '1rem', fontWeight: 600, border: '1px solid var(--nuro-deep-blue)', boxShadow: 'var(--shadow-hover)'}}>
            NUROTRA ORCHESTRATOR
          </div>
          
          <div className="flex justify-center w-full" style={{position: 'relative', height: '60px'}}>
             <div style={{position: 'absolute', top: 0, left: '20%', right: '20%', height: '2px', background: 'var(--nuro-deep-blue)'}}></div>
             <div style={{position: 'absolute', top: 0, left: '20%', width: '2px', height: '100%', background: 'var(--nuro-deep-blue)'}}></div>
             <div style={{position: 'absolute', top: 0, left: '50%', width: '2px', height: '100%', background: 'var(--nuro-deep-blue)'}}></div>
             <div style={{position: 'absolute', top: 0, right: '20%', width: '2px', height: '100%', background: 'var(--nuro-deep-blue)'}}></div>
          </div>
          
          <div className="flex justify-between w-full" style={{maxWidth: '80%', margin: '0 auto'}}>
             <div style={{background: 'var(--nuro-white)', padding: '1rem', borderRadius: '8px', flex: 1, margin: '0 10px', borderBottom: '3px solid var(--nuro-deep-blue)'}}>DOCS</div>
             <div style={{background: 'var(--nuro-white)', padding: '1rem', borderRadius: '8px', flex: 1, margin: '0 10px', borderBottom: '3px solid var(--nuro-deep-blue)'}}>COMMUNICATION</div>
             <div style={{background: 'var(--nuro-white)', padding: '1rem', borderRadius: '8px', flex: 1, margin: '0 10px', borderBottom: '3px solid var(--nuro-deep-blue)'}}>TIME</div>
          </div>
          
        </div>
      </div>
    </section>
  );
}