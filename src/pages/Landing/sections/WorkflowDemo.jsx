import React from 'react';
import orchestrationPreview from '../../../assets/orchestration-chat-preview.png';

export default function WorkflowDemo() {
  return (
    <section className="dark-section" style={{padding: 'clamp(4rem, 8vw, 8rem) 0'}}>
      <div className="section-padding">
        <h2 className="heading-large editorial-font mb-4">From objective to completed work.</h2>
        <p style={{color: 'var(--nuro-warm-gray)', fontSize: 'clamp(1rem, 2.5vw, 1.25rem)', marginBottom: 'clamp(2rem, 5vw, 4rem)'}}>
          Watch how Nurotra handles an entire workflow autonomously.
        </p>
        
        <div className="bento-grid">
           <div className="col-span-12 product-ui" style={{
             background: 'var(--nuro-warm-cream, #FFF9F0)', 
             border: '1px solid rgba(255,255,255,0.12)',
             borderRadius: '20px',
             position: 'relative',
             overflow: 'hidden',
             boxShadow: '0 25px 60px rgba(0,0,0,0.5)',
             padding: 0,
             boxSizing: 'border-box'
            }}>
              <div className="product-ui-header" style={{
                background: '#1D1F24', 
                color: '#A0AEC0', 
                borderBottom: '1px solid rgba(255,255,255,0.08)',
                padding: '12px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: '0.8rem',
                fontWeight: 600,
                letterSpacing: '0.06em',
                boxSizing: 'border-box'
              }}>
                 <div style={{display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, overflow: 'hidden'}}>
                   <div style={{width: '10px', height: '10px', borderRadius: '50%', background: '#EF4444', flexShrink: 0}}></div>
                   <div style={{width: '10px', height: '10px', borderRadius: '50%', background: '#F59E0B', flexShrink: 0}}></div>
                   <div style={{width: '10px', height: '10px', borderRadius: '50%', background: '#10B981', flexShrink: 0}}></div>
                   <span style={{marginLeft: '12px', color: '#9CA3AF', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 'clamp(0.68rem, 1.8vw, 0.8rem)'}}>
                     WORKFLOW EXECUTION CANVAS — NUROTRA ORCHESTRATOR
                   </span>
                 </div>
                 <span style={{color: 'var(--nuro-soft-blue, #9EBDDC)', fontSize: '0.75rem', fontWeight: 500, flexShrink: 0, marginLeft: '8px'}}>LIVE PREVIEW</span>
              </div>
              
              <div style={{
                width: '100%',
                background: '#FFF9F0',
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                overflow: 'hidden'
              }}>
                <img 
                  src={orchestrationPreview} 
                  alt="Nurotra Autonomous Orchestration Chat" 
                  style={{
                    width: '100%',
                    height: 'auto',
                    display: 'block',
                    objectFit: 'cover'
                  }} 
                />
              </div>
           </div>
        </div>
      </div>
    </section>
  );
}