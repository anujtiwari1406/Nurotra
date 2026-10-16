import React from 'react';
export default function OrchestrationSection() {
  return (
    <section className="section-padding text-center">
      <h2 className="heading-large editorial-font mb-4">The workers don't work alone.</h2>
      <p style={{color: 'var(--nuro-warm-gray)', fontSize: '1.25rem', marginBottom: '4rem'}}>The value isn't one worker. It's the workforce orchestration.</p>
      
      <div className="nuro-card" style={{maxWidth: '900px', margin: '0 auto', background: 'var(--nuro-warm-cream)', padding: '4rem 2rem'}}>
        <div className="font-mono text-sm flex-col items-center gap-6">
          <div
            style={{
              fontWeight: 600,
              background: 'var(--nuro-white)',
              padding: '1rem 2.25rem',
              borderRadius: '30px',
              boxShadow: 'var(--shadow-subtle)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              letterSpacing: '0.04em'
            }}
          >
            OBJECTIVE
          </div>
          
          <div style={{color: 'var(--nuro-deep-blue)', height: '40px', width: '2px', background: 'var(--nuro-deep-blue)'}}></div>
          
          <div
            style={{
              background: 'var(--nuro-black)',
              color: 'var(--nuro-white)',
              padding: '1.5rem 3rem',
              borderRadius: '12px',
              fontSize: '1rem',
              fontWeight: 600,
              border: '1px solid var(--nuro-deep-blue)',
              boxShadow: 'var(--shadow-hover)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              letterSpacing: '0.04em'
            }}
          >
            NUROTRA ORCHESTRATOR
          </div>
          
          {/* Branching tree connector & cards container sharing identical width & geometry */}
          <div style={{width: '100%', maxWidth: '780px', margin: '0 auto'}}>
            <div style={{position: 'relative', height: '54px', width: '100%'}}>
              {/* Horizontal crossbar connecting centers of left and right cards */}
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  left: '16.667%',
                  right: '16.667%',
                  height: '2px',
                  background: 'var(--nuro-deep-blue)'
                }}
              />
              {/* Left drop line to DOCS */}
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  left: '16.667%',
                  transform: 'translateX(-50%)',
                  width: '2px',
                  height: '100%',
                  background: 'var(--nuro-deep-blue)'
                }}
              />
              {/* Center drop line to COMMUNICATION */}
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  left: '50%',
                  transform: 'translateX(-50%)',
                  width: '2px',
                  height: '100%',
                  background: 'var(--nuro-deep-blue)'
                }}
              />
              {/* Right drop line to TIME */}
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  left: '83.333%',
                  transform: 'translateX(-50%)',
                  width: '2px',
                  height: '100%',
                  background: 'var(--nuro-deep-blue)'
                }}
              />
            </div>
            
            <div className="flex w-full" style={{marginTop: '0'}}>
              <div style={{flex: 1, padding: '0 10px', display: 'flex'}}>
                <div
                  style={{
                    background: 'var(--nuro-white)',
                    padding: '1.25rem 1rem',
                    borderRadius: '8px',
                    width: '100%',
                    borderBottom: '3px solid var(--nuro-deep-blue)',
                    boxShadow: '0 4px 14px rgba(0, 0, 0, 0.04)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    fontWeight: 600,
                    letterSpacing: '0.04em',
                    fontSize: 'clamp(0.75rem, 1.8vw, 0.875rem)',
                    color: 'var(--nuro-black)',
                    boxSizing: 'border-box'
                  }}
                >
                  DOCS
                </div>
              </div>
              
              <div style={{flex: 1, padding: '0 10px', display: 'flex'}}>
                <div
                  style={{
                    background: 'var(--nuro-white)',
                    padding: '1.25rem 1rem',
                    borderRadius: '8px',
                    width: '100%',
                    borderBottom: '3px solid var(--nuro-deep-blue)',
                    boxShadow: '0 4px 14px rgba(0, 0, 0, 0.04)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    fontWeight: 600,
                    letterSpacing: '0.04em',
                    fontSize: 'clamp(0.75rem, 1.8vw, 0.875rem)',
                    color: 'var(--nuro-black)',
                    boxSizing: 'border-box'
                  }}
                >
                  COMMUNICATION
                </div>
              </div>
              
              <div style={{flex: 1, padding: '0 10px', display: 'flex'}}>
                <div
                  style={{
                    background: 'var(--nuro-white)',
                    padding: '1.25rem 1rem',
                    borderRadius: '8px',
                    width: '100%',
                    borderBottom: '3px solid var(--nuro-deep-blue)',
                    boxShadow: '0 4px 14px rgba(0, 0, 0, 0.04)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    fontWeight: 600,
                    letterSpacing: '0.04em',
                    fontSize: 'clamp(0.75rem, 1.8vw, 0.875rem)',
                    color: 'var(--nuro-black)',
                    boxSizing: 'border-box'
                  }}
                >
                  TIME
                </div>
              </div>
            </div>
          </div>
          
        </div>
      </div>
    </section>
  );
}