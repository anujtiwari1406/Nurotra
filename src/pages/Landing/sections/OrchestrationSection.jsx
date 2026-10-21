import React from 'react';

export default function OrchestrationSection() {
  const workers = [
    { label: 'DOCS', role: 'Documents & Files' },
    { label: 'COMMUNICATION', role: 'Messages & Follow-ups' },
    { label: 'TIME', role: 'Schedules & Deadlines' },
    { label: 'ACTION', role: 'Browser & Web Actions' }
  ];

  return (
    <section className="section-padding text-center">
      <h2 className="heading-large editorial-font mb-4">The workers don't work alone.</h2>
      <p style={{color: 'var(--nuro-warm-gray)', fontSize: 'clamp(1rem, 2.5vw, 1.25rem)', marginBottom: 'clamp(2rem, 5vw, 4rem)'}}>
        The value isn't one worker. It's the workforce orchestration.
      </p>
      
      <div 
        className="nuro-card" 
        style={{
          maxWidth: '960px', 
          margin: '0 auto', 
          background: 'var(--nuro-warm-cream)', 
          padding: 'clamp(2rem, 5vw, 4rem) clamp(1rem, 4vw, 2.5rem)',
          boxSizing: 'border-box'
        }}
      >
        <div className="font-mono text-sm flex-col items-center" style={{width: '100%'}}>
          {/* OBJECTIVE NODE */}
          <div
            style={{
              fontWeight: 600,
              background: 'var(--nuro-white)',
              padding: '0.875rem 2rem',
              borderRadius: '30px',
              boxShadow: 'var(--shadow-subtle)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              letterSpacing: '0.04em',
              fontSize: '0.875rem'
            }}
          >
            OBJECTIVE
          </div>
          
          {/* Vertical line: OBJECTIVE -> NUROTRA ORCHESTRATOR */}
          <div style={{color: 'var(--nuro-deep-blue)', height: '36px', width: '2px', background: 'var(--nuro-deep-blue)'}}></div>
          
          {/* NUROTRA ORCHESTRATOR */}
          <div
            style={{
              background: 'var(--nuro-black)',
              color: 'var(--nuro-white)',
              padding: 'clamp(1rem, 3vw, 1.5rem) clamp(1.25rem, 4vw, 3rem)',
              borderRadius: '12px',
              fontSize: 'clamp(0.875rem, 2.2vw, 1rem)',
              fontWeight: 600,
              border: '1px solid var(--nuro-deep-blue)',
              boxShadow: 'var(--shadow-hover)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              letterSpacing: '0.04em',
              maxWidth: '100%',
              boxSizing: 'border-box'
            }}
          >
            NUROTRA ORCHESTRATOR
          </div>

          {/* Vertical connecting line from NUROTRA ORCHESTRATOR down to the agents tree */}
          <div style={{color: 'var(--nuro-deep-blue)', height: '36px', width: '2px', background: 'var(--nuro-deep-blue)'}}></div>
          
          {/* DESKTOP / TABLET BRANCHING TREE (Screens >= 641px) */}
          <div className="orchestration-desktop-tree" style={{maxWidth: '860px', width: '100%', margin: '0 auto'}}>
            <div style={{position: 'relative', height: '46px', width: '100%'}}>
              {/* Horizontal crossbar connecting centers of all 4 cards (from 12.5% to 87.5%) */}
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  left: '12.5%',
                  right: '12.5%',
                  height: '2px',
                  background: 'var(--nuro-deep-blue)'
                }}
              />
              {/* Drop line 1 to DOCS (12.5%) */}
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  left: '12.5%',
                  transform: 'translateX(-50%)',
                  width: '2px',
                  height: '100%',
                  background: 'var(--nuro-deep-blue)'
                }}
              />
              {/* Drop line 2 to COMMUNICATION (37.5%) */}
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  left: '37.5%',
                  transform: 'translateX(-50%)',
                  width: '2px',
                  height: '100%',
                  background: 'var(--nuro-deep-blue)'
                }}
              />
              {/* Drop line 3 to TIME (62.5%) */}
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  left: '62.5%',
                  transform: 'translateX(-50%)',
                  width: '2px',
                  height: '100%',
                  background: 'var(--nuro-deep-blue)'
                }}
              />
              {/* Drop line 4 to ACTION (87.5%) */}
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  left: '87.5%',
                  transform: 'translateX(-50%)',
                  width: '2px',
                  height: '100%',
                  background: 'var(--nuro-deep-blue)'
                }}
              />
            </div>
            
            <div className="flex w-full" style={{marginTop: '0'}}>
              {workers.map((worker) => (
                <div key={worker.label} style={{flex: 1, padding: '0 8px', display: 'flex', minWidth: 0}}>
                  <div
                    style={{
                      background: 'var(--nuro-white)',
                      padding: '1.25rem 0.5rem',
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
                      fontSize: 'clamp(0.72rem, 1.4vw, 0.85rem)',
                      color: 'var(--nuro-black)',
                      boxSizing: 'border-box',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {worker.label}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* MOBILE BRANCHING TREE (Screens <= 640px) */}
          <div className="orchestration-mobile-tree" style={{maxWidth: '340px', width: '100%', margin: '0 auto'}}>
            {/* Guide line linking center vertical line to left spine */}
            <div style={{position: 'relative', height: '22px', width: '100%'}}>
              {/* Center vertical connector */}
              <div style={{position: 'absolute', top: 0, left: '50%', transform: 'translateX(-50%)', width: '2px', height: '12px', background: 'var(--nuro-deep-blue)'}}></div>
              {/* Horizontal branch bar to left spine */}
              <div style={{position: 'absolute', top: '12px', left: '20px', right: '50%', height: '2px', background: 'var(--nuro-deep-blue)'}}></div>
              {/* Left drop line starting the spine */}
              <div style={{position: 'absolute', top: '12px', left: '20px', width: '2px', height: '10px', background: 'var(--nuro-deep-blue)'}}></div>
            </div>
            
            <div style={{display: 'flex', flexDirection: 'column', gap: '12px', width: '100%', position: 'relative'}}>
              {/* Left spine guide line connecting all four branches */}
              <div style={{
                position: 'absolute',
                left: '20px',
                top: 0,
                bottom: '24px',
                width: '2px',
                background: 'var(--nuro-deep-blue)'
              }}></div>

              {workers.map((worker) => (
                <div key={worker.label} style={{display: 'flex', alignItems: 'center', width: '100%', position: 'relative', zIndex: 1}}>
                  {/* Branch connector */}
                  <div style={{
                    width: '20px',
                    height: '2px',
                    background: 'var(--nuro-deep-blue)',
                    flexShrink: 0
                  }}></div>
                  
                  <div
                    style={{
                      flex: 1,
                      background: 'var(--nuro-white)',
                      padding: '0.875rem 1rem',
                      borderRadius: '8px',
                      borderBottom: '3px solid var(--nuro-deep-blue)',
                      borderLeft: '1px solid rgba(0,0,0,0.06)',
                      borderRight: '1px solid rgba(0,0,0,0.06)',
                      borderTop: '1px solid rgba(0,0,0,0.06)',
                      boxShadow: '0 4px 14px rgba(0, 0, 0, 0.04)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontWeight: 600,
                      letterSpacing: '0.04em',
                      fontSize: '0.8125rem',
                      color: 'var(--nuro-black)',
                      boxSizing: 'border-box'
                    }}
                  >
                    <span style={{display: 'flex', alignItems: 'center', gap: '8px'}}>
                      <span className="status-dot dot-ready" style={{margin: 0}}></span>
                      {worker.label}
                    </span>
                    <span style={{fontSize: '0.7rem', color: 'var(--nuro-deep-blue)', fontWeight: 600, letterSpacing: '0.05em'}}>
                      READY
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
          
        </div>
      </div>
    </section>
  );
}