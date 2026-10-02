import React from 'react';
export default function PromptVsWorkforce() {
  return (
    <section className="dark-section" style={{padding: '8rem 0'}}>
      <div className="section-padding flex-col items-center">
        <h2 className="heading-large editorial-font mb-16 text-center">AI can answer.<br/>A workforce can act.</h2>
        
        <div className="bento-grid w-full">
          {/* Traditional AI */}
          <div className="col-span-5 nuro-card dark-card opacity-60 flex flex-col items-center">
            <div className="eyebrow" style={{color: 'var(--nuro-warm-gray)'}}>TRADITIONAL AI</div>
            <div className="story-line mt-8 flex flex-col gap-6 text-sm" style={{borderColor: 'rgba(255,255,255,0.1)'}}>
              <div className="story-node" style={{background: 'rgba(255,255,255,0.2)', borderColor: 'transparent'}}></div>
              <div>You prompt</div>
              <div>Response</div>
              <div>You act</div>
              <div>Prompt again</div>
            </div>
          </div>

          {/* Nurotra */}
          <div className="col-span-7 nuro-card dark-card" style={{border: '1px solid var(--nuro-deep-blue)', display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
            <div className="eyebrow">NUROTRA</div>
            <div className="story-line mt-8 flex flex-col gap-6 text-sm w-full" style={{maxWidth: '300px'}}>
              <div className="story-node"></div>
              <div>Objective</div>
              <div>Understand & Plan</div>
              <div>
                <span style={{color: 'var(--nuro-deep-blue)'}}>Delegate to workers</span>
                <div className="flex gap-2 mt-2">
                  <span style={{background: 'rgba(255,255,255,0.05)', padding: '4px 8px', borderRadius: '4px'}}>Docs</span>
                  <span style={{background: 'rgba(255,255,255,0.05)', padding: '4px 8px', borderRadius: '4px'}}>Comms</span>
                  <span style={{background: 'rgba(255,255,255,0.05)', padding: '4px 8px', borderRadius: '4px'}}>Time</span>
                </div>
              </div>
              <div>Coordinate & Execute</div>
              <div>Complete</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}