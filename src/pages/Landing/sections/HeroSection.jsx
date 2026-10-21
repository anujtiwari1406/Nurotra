import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';

export default function HeroSection() {
  const [phase, setPhase] = useState(0);
  
  useEffect(() => {
    const interval = setInterval(() => {
      setPhase(p => (p + 1) % 4);
    }, 2500);
    return () => clearInterval(interval);
  }, []);

  const statuses = [
    { docs: 'READY', comms: 'READY', time: 'READY', action: 'READY', log: '10:42 Nurotra: Awaiting objective' },
    { docs: 'EXECUTING', comms: 'READY', time: 'READY', action: 'READY', log: '10:43 Docs Worker: Reading submitted documents...' },
    { docs: 'WAITING', comms: 'EXECUTING', time: 'READY', action: 'READY', log: '10:44 Communication Worker: Preparing follow-up...' },
    { docs: 'WAITING', comms: 'WAITING', time: 'READY', action: 'READY', log: '10:45 Nurotra: Approval required for message' }
  ];

  const current = statuses[phase];

  return (
    <section className="section-padding" style={{paddingTop: 'clamp(5.5rem, 10vw, 9rem)', minHeight: 'auto', display: 'flex', alignItems: 'center'}}>
      <div className="bento-grid w-full" style={{alignItems: 'center'}}>
        
        {/* Left Column - Copy */}
        <div className="col-span-5 flex-col gap-6">
          <div className="eyebrow">THE AI WORKFORCE PLATFORM</div>
          <h1 className="heading-huge editorial-font">Give your work a workforce.</h1>
          <p style={{fontSize: 'clamp(1rem, 2.5vw, 1.25rem)', color: 'var(--nuro-warm-gray)', lineHeight: 1.6}}>
            Nurotra gives individuals and organizations a team of specialized AI workers capable of executing, coordinating, and managing real-world workflows on their behalf.
          </p>
          <div className="hero-cta-group mt-4">
            <Link to="/signup" className="btn btn-primary">Get started</Link>
            <a href="#how-it-works" className="btn btn-secondary">See how it works →</a>
          </div>
        </div>

        {/* Right Column - LARGE Product Visualization */}
        <div className="col-span-7">
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: "easeOut" }}
            className="product-ui"
            style={{minHeight: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.1)'}}
          >
            <div className="product-ui-header">
              <span>NUROTRA WORKFORCE</span>
              <span style={{color: 'var(--nuro-deep-blue)', display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0}}>
                <span className="status-dot dot-active"></span> LIVE
              </span>
            </div>
            <div className="product-ui-body flex flex-col gap-6" style={{background: '#FAFAFA'}}>
              
              {/* Objective Block */}
              <div style={{background: 'var(--nuro-white)', padding: '1.25rem', borderRadius: '8px', border: '1px solid rgba(0,0,0,0.05)', boxSizing: 'border-box'}}>
                <div style={{color: 'var(--nuro-warm-gray)', marginBottom: '0.5rem', fontSize: '0.75rem', fontWeight: 600, letterSpacing: '0.05em'}}>OBJECTIVE</div>
                <div style={{fontSize: 'clamp(0.95rem, 2.2vw, 1.125rem)', color: 'var(--nuro-black)', lineHeight: 1.5}}>Handle incomplete applications and follow up on missing information.</div>
              </div>
              
              <div className="hero-preview-row">
                {/* Workers Block */}
                <div style={{flex: 1, background: 'var(--nuro-white)', padding: '1.25rem', borderRadius: '8px', border: '1px solid rgba(0,0,0,0.05)', boxSizing: 'border-box', minWidth: 0}}>
                  <div style={{color: 'var(--nuro-warm-gray)', marginBottom: '1.25rem', fontSize: '0.75rem', fontWeight: 600, letterSpacing: '0.05em'}}>WORKFORCE</div>
                  <div className="flex-col gap-3">
                    <div className="flex justify-between items-center" style={{paddingBottom: '0.5rem', borderBottom: '1px solid #f0f0f0', gap: '8px'}}>
                      <span style={{fontWeight: 500, fontSize: '0.875rem'}}>Docs Worker</span>
                      <span style={{fontSize: '0.75rem', fontWeight: 600, flexShrink: 0, whiteSpace: 'nowrap', color: current.docs === 'EXECUTING' ? 'var(--nuro-deep-blue)' : 'var(--nuro-warm-gray)', display: 'inline-flex', alignItems: 'center'}}>
                        <span className={`status-dot ${current.docs === 'EXECUTING' ? 'dot-active' : 'dot-ready'}`}></span>{current.docs}
                      </span>
                    </div>
                    <div className="flex justify-between items-center" style={{paddingBottom: '0.5rem', borderBottom: '1px solid #f0f0f0', gap: '8px'}}>
                      <span style={{fontWeight: 500, fontSize: '0.875rem'}}>Communication</span>
                      <span style={{fontSize: '0.75rem', fontWeight: 600, flexShrink: 0, whiteSpace: 'nowrap', color: current.comms === 'EXECUTING' ? 'var(--nuro-deep-blue)' : 'var(--nuro-warm-gray)', display: 'inline-flex', alignItems: 'center'}}>
                        <span className={`status-dot ${current.comms === 'EXECUTING' ? 'dot-active' : 'dot-ready'}`}></span>{current.comms}
                      </span>
                    </div>
                    <div className="flex justify-between items-center" style={{paddingBottom: '0.5rem', borderBottom: '1px solid #f0f0f0', gap: '8px'}}>
                      <span style={{fontWeight: 500, fontSize: '0.875rem'}}>Time Worker</span>
                      <span style={{fontSize: '0.75rem', fontWeight: 600, flexShrink: 0, whiteSpace: 'nowrap', color: 'var(--nuro-warm-gray)', display: 'inline-flex', alignItems: 'center'}}>
                        <span className="status-dot dot-ready"></span>READY
                      </span>
                    </div>
                    <div className="flex justify-between items-center" style={{gap: '8px'}}>
                      <span style={{fontWeight: 500, fontSize: '0.875rem'}}>Action Worker</span>
                      <span style={{fontSize: '0.75rem', fontWeight: 600, flexShrink: 0, whiteSpace: 'nowrap', color: 'var(--nuro-warm-gray)', display: 'inline-flex', alignItems: 'center'}}>
                        <span className="status-dot dot-ready"></span>READY
                      </span>
                    </div>
                  </div>
                </div>

                {/* Activity Block */}
                <div style={{flex: 1, background: 'var(--nuro-black)', color: 'var(--nuro-white)', padding: '1.25rem', borderRadius: '8px', boxSizing: 'border-box', minWidth: 0, minHeight: '120px', display: 'flex', flexDirection: 'column'}}>
                  <div style={{color: 'rgba(255,255,255,0.5)', marginBottom: '1.25rem', fontSize: '0.75rem', fontWeight: 600, letterSpacing: '0.05em'}}>LIVE ACTIVITY</div>
                  <div className="flex-col gap-4 font-mono text-sm" style={{flex: 1, justifyContent: 'center'}}>
                    <motion.div 
                      key={current.log}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      style={{color: 'var(--nuro-soft-blue)', wordBreak: 'break-word', lineHeight: 1.5}}
                    >
                      {current.log}
                    </motion.div>
                  </div>
                </div>
              </div>

            </div>
          </motion.div>
        </div>

      </div>
    </section>
  );
}