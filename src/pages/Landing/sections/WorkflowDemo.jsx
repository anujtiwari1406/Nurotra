import React from 'react';

export default function WorkflowDemo() {
  const suggestions = [
    "Generate a report and research analysis on the Bhagavad Gita.",
    "Create a ppt on image attached lecture plan and send it to example.gmail.com",
    "Save example1.gmail.com, example2.gmail.com & example3.gmail.com as Team xyz.",
    "Create a report on sales vs marketing and their application to organisations and send it to Team xyz after 10 min."
  ];

  const pills = [
    { label: "+", active: false },
    { label: "Create", active: false },
    { label: "Manage", active: false },
    { label: "Communicate", active: false },
    { label: "Linked: nurotra435@gmail.com", active: false },
    { label: "Connect Slack", active: false }
  ];

  return (
    <section className="dark-section" style={{padding: '8rem 0'}}>
      <div className="section-padding">
        <h2 className="heading-large editorial-font mb-4">From objective to completed work.</h2>
        <p style={{color: 'var(--nuro-warm-gray)', fontSize: '1.25rem', marginBottom: '4rem'}}>Watch how Nurotra handles an entire workflow autonomously.</p>
        
        <div className="bento-grid">
           <div className="col-span-12 product-ui" style={{
             height: '700px', 
             background: '#0B0C10', 
             border: '1px solid rgba(255,255,255,0.05)',
             position: 'relative',
             overflow: 'hidden'
            }}>
              <div className="product-ui-header" style={{background: '#15161C', color: '#888', borderBottom: '1px solid rgba(255,255,255,0.05)'}}>
                 <span>WORKFLOW EXECUTION CANVAS</span>
              </div>
              
              <div style={{
                padding: '4rem 2rem', 
                height: '100%',
                display: 'flex', 
                flexDirection: 'column', 
                alignItems: 'center',
                background: 'radial-gradient(circle at center, #15161C 0%, #0B0C10 100%)'
              }}>
                {/* HERO TEXT */}
                <div style={{textAlign: 'center', marginBottom: '3rem'}}>
                  <h3 style={{fontSize: '1.75rem', fontWeight: 500, color: '#FFFFFF', marginBottom: '0.5rem', letterSpacing: '0.02em'}}>
                    Hey NUROTRA,
                  </h3>
                  <h1 style={{
                    fontSize: '4.5rem', 
                    fontWeight: 800, 
                    margin: 0,
                    letterSpacing: '-0.03em',
                    background: 'linear-gradient(90deg, #9D4EDD 0%, #4CC9F0 100%)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent'
                  }}>
                    Ready to Lock In!
                  </h1>
                </div>

                {/* SUGGESTIONS LIST */}
                <div style={{maxWidth: '800px', width: '100%', marginBottom: '4rem'}}>
                  {suggestions.map((text, idx) => (
                    <div key={idx} style={{
                      display: 'flex', 
                      alignItems: 'flex-start', 
                      gap: '1rem', 
                      marginBottom: '1.25rem',
                      color: '#A0AEC0',
                      fontSize: '1.05rem',
                      lineHeight: 1.5
                    }}>
                      <span style={{color: '#9D4EDD', marginTop: '2px'}}>→</span>
                      <span>{text}</span>
                    </div>
                  ))}
                </div>

                {/* COMMAND INPUT */}
                <div style={{
                  maxWidth: '850px', 
                  width: '100%', 
                  background: '#13141C',
                  border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: '16px',
                  padding: '1.5rem',
                  position: 'relative',
                  boxShadow: '0 20px 40px rgba(0,0,0,0.4)'
                }}>
                  {/* Subtle top border glow */}
                  <div style={{
                    position: 'absolute', top: 0, left: '20%', right: '20%', height: '1px',
                    background: 'linear-gradient(90deg, transparent, #9D4EDD, transparent)'
                  }}></div>
                  
                  <div style={{
                    color: '#6B7280', 
                    fontSize: '1.1rem', 
                    marginBottom: '1.5rem',
                    fontFamily: 'sans-serif'
                  }}>
                    What are we Executing today with Nurotra...
                  </div>

                  <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end'}}>
                    {/* Pills */}
                    <div style={{display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center'}}>
                      {pills.map((pill, idx) => (
                        <div key={idx} style={{
                          background: 'rgba(255,255,255,0.05)',
                          border: '1px solid rgba(255,255,255,0.1)',
                          padding: '6px 14px',
                          borderRadius: '20px',
                          color: '#D1D5DB',
                          fontSize: '0.8rem',
                          fontWeight: 500,
                          cursor: 'pointer'
                        }}>
                          {pill.label}
                        </div>
                      ))}
                    </div>

                    {/* Action Icons */}
                    <div style={{display: 'flex', gap: '1rem', alignItems: 'center'}}>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#A0AEC0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path>
                        <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
                        <line x1="12" y1="19" x2="12" y2="22"></line>
                      </svg>
                      <div style={{
                        width: '32px', height: '32px', 
                        background: 'rgba(255,255,255,0.1)', 
                        borderRadius: '50%', 
                        display: 'flex', alignItems: 'center', justifyContent: 'center'
                      }}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="12" y1="19" x2="12" y2="5"></line>
                          <polyline points="5 12 12 5 19 12"></polyline>
                        </svg>
                      </div>
                    </div>
                  </div>
                </div>

              </div>
           </div>
        </div>
      </div>
    </section>
  );
}