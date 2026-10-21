import React from 'react';

export default function PromptVsWorkforce() {
  return (
    <section className="dark-section" style={{ padding: 'clamp(4rem, 8vw, 8rem) 0' }}>
      <div className="section-padding flex-col items-center">
        <h2 className="heading-large editorial-font mb-16 text-center">
          AI can answer.<br />A workforce can act.
        </h2>

        <div className="bento-grid w-full" style={{ alignItems: 'stretch' }}>
          {/* Traditional AI */}
          <div
            className="col-span-5 nuro-card dark-card opacity-60 flex flex-col items-center justify-start text-center"
            style={{ padding: 'clamp(2rem, 5vw, 3.5rem) clamp(1.25rem, 4vw, 2.5rem)', boxSizing: 'border-box' }}
          >
            <div
              className="eyebrow"
              style={{
                color: 'var(--nuro-warm-gray)',
                letterSpacing: '0.12em',
                marginBottom: '2.5rem'
              }}
            >
              TRADITIONAL AI
            </div>

            <div
              className="story-line flex flex-col gap-6 text-sm text-left"
              style={{
                borderColor: 'rgba(255,255,255,0.15)',
                margin: '0 auto'
              }}
            >
              <div
                className="story-node"
                style={{
                  background: 'rgba(255,255,255,0.3)',
                  borderColor: 'var(--nuro-dark-section)'
                }}
              ></div>
              <div style={{ color: 'var(--nuro-warm-gray)', fontSize: '0.9375rem' }}>You prompt</div>
              <div style={{ color: 'var(--nuro-warm-gray)', fontSize: '0.9375rem' }}>Response</div>
              <div style={{ color: 'var(--nuro-warm-gray)', fontSize: '0.9375rem' }}>You act</div>
              <div style={{ color: 'var(--nuro-warm-gray)', fontSize: '0.9375rem' }}>Prompt again</div>
            </div>
          </div>

          {/* Nurotra */}
          <div
            className="col-span-7 nuro-card dark-card flex flex-col items-center justify-start text-center"
            style={{
              border: '1px solid rgba(158, 189, 220, 0.35)',
              boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)',
              padding: 'clamp(2rem, 5vw, 3.5rem) clamp(1.25rem, 4vw, 2.5rem)',
              boxSizing: 'border-box'
            }}
          >
            <div
              className="eyebrow"
              style={{
                color: 'var(--nuro-soft-blue)',
                letterSpacing: '0.12em',
                marginBottom: '2.5rem'
              }}
            >
              NUROTRA
            </div>

            <div
              className="story-line flex flex-col gap-6 text-sm text-left"
              style={{
                borderColor: 'rgba(158, 189, 220, 0.45)',
                margin: '0 auto'
              }}
            >
              <div
                className="story-node"
                style={{
                  background: 'var(--nuro-soft-blue)',
                  borderColor: 'var(--nuro-dark-section)',
                  boxShadow: '0 0 10px rgba(158, 189, 220, 0.5)'
                }}
              ></div>
              <div style={{ color: 'var(--nuro-cream)', fontWeight: 500, fontSize: '0.9375rem' }}>
                Objective
              </div>
              <div style={{ color: 'rgba(247, 243, 234, 0.85)', fontSize: '0.9375rem' }}>
                Understand & Plan
              </div>
              <div>
                <span style={{ color: 'var(--nuro-soft-blue)', fontWeight: 500, fontSize: '0.9375rem' }}>
                  Delegate to workers
                </span>
                <div className="flex gap-2 mt-2 flex-wrap">
                  <span style={{
                    background: 'rgba(158, 189, 220, 0.12)',
                    color: 'var(--nuro-pale-blue)',
                    border: '1px solid rgba(158, 189, 220, 0.25)',
                    padding: '3px 10px',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    fontWeight: 500
                  }}>
                    Docs
                  </span>
                  <span style={{
                    background: 'rgba(158, 189, 220, 0.12)',
                    color: 'var(--nuro-pale-blue)',
                    border: '1px solid rgba(158, 189, 220, 0.25)',
                    padding: '3px 10px',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    fontWeight: 500
                  }}>
                    Comms
                  </span>
                  <span style={{
                    background: 'rgba(158, 189, 220, 0.12)',
                    color: 'var(--nuro-pale-blue)',
                    border: '1px solid rgba(158, 189, 220, 0.25)',
                    padding: '3px 10px',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    fontWeight: 500
                  }}>
                    Time
                  </span>
                  <span style={{
                    background: 'rgba(158, 189, 220, 0.12)',
                    color: 'var(--nuro-pale-blue)',
                    border: '1px solid rgba(158, 189, 220, 0.25)',
                    padding: '3px 10px',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    fontWeight: 500
                  }}>
                    Action
                  </span>
                </div>
              </div>
              <div style={{ color: 'rgba(247, 243, 234, 0.85)', fontSize: '0.9375rem' }}>
                Coordinate & Execute
              </div>
              <div style={{ color: 'var(--nuro-cream)', fontWeight: 500, fontSize: '0.9375rem' }}>
                Complete
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}