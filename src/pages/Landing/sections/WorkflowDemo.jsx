import React from 'react';
import orchestrationPreview from '../../../assets/orchestration-chat-preview.png';

export default function WorkflowDemo() {
  return (
    <section className="dark-section" style={{padding: '8rem 0'}}>
      <div className="section-padding">
        <h2 className="heading-large editorial-font mb-4">From objective to completed work.</h2>
        <p style={{color: 'var(--nuro-warm-gray)', fontSize: '1.25rem', marginBottom: '4rem'}}>Watch how Nurotra handles an entire workflow autonomously.</p>
        
        <div className="bento-grid">
           <div className="col-span-12 product-ui" style={{
             background: 'var(--nuro-warm-cream, #FFF9F0)', 
             border: '1px solid rgba(255,255,255,0.12)',
             borderRadius: '20px',
             position: 'relative',
             overflow: 'hidden',
             boxShadow: '0 25px 60px rgba(0,0,0,0.5)',
             padding: 0
            }}>
              <div className="product-ui-header" style={{
                background: '#1D1F24', 
                color: '#A0AEC0', 
                borderBottom: '1px solid rgba(255,255,255,0.08)',
                padding: '12px 20px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: '0.8rem',
                fontWeight: 600,
                letterSpacing: '0.06em'
              }}>
                 <div style={{display: 'flex', alignItems: 'center', gap: '8px'}}>
                   <div style={{width: '10px', height: '10px', borderRadius: '50%', background: '#EF4444'}}></div>
                   <div style={{width: '10px', height: '10px', borderRadius: '50%', background: '#F59E0B'}}></div>
                   <div style={{width: '10px', height: '10px', borderRadius: '50%', background: '#10B981'}}></div>
                   <span style={{marginLeft: '12px', color: '#9CA3AF'}}>WORKFLOW EXECUTION CANVAS — NUROTRA ORCHESTRATOR</span>
                 </div>
                 <span style={{color: 'var(--nuro-soft-blue, #9EBDDC)', fontSize: '0.75rem', fontWeight: 500}}>LIVE PREVIEW</span>
              </div>
              
              <div style={{
                width: '100%',
                background: '#FFF9F0',
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center'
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