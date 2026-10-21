import React from 'react';
export default function HowItWorks() {
  return (
    <section id="how-it-works" className="section-padding">
      <div className="bento-grid">
         <div className="col-span-5 flex flex-col gap-6">
            <h2 className="heading-large editorial-font mb-4">How Nurotra works</h2>
            <div className="flex-col gap-6">
               <div className="opacity-60">
                 <h4 style={{fontSize: '1.125rem', fontWeight: 600, marginBottom: '0.25rem'}}>01 Understand & Plan</h4>
                 <p style={{color: 'var(--nuro-warm-gray)', lineHeight: 1.5}}>Nurotra analyzes the objective and creates a step-by-step execution plan.</p>
               </div>
               <div>
                 <h4 style={{fontSize: '1.125rem', fontWeight: 600, marginBottom: '0.25rem', color: 'var(--nuro-deep-blue)'}}>02 Delegate & Execute</h4>
                 <p style={{color: 'var(--nuro-warm-gray)', lineHeight: 1.5}}>The orchestrator assigns tasks to the specialized workforce and begins execution.</p>
               </div>
               <div className="opacity-60">
                 <h4 style={{fontSize: '1.125rem', fontWeight: 600, marginBottom: '0.25rem'}}>03 Coordinate & Complete</h4>
                 <p style={{color: 'var(--nuro-warm-gray)', lineHeight: 1.5}}>Workers communicate with each other until the workflow is fully resolved.</p>
               </div>
            </div>
         </div>
         <div className="col-span-7">
            <div className="product-ui" style={{height: '100%', minHeight: '260px', boxSizing: 'border-box'}}>
               <div className="product-ui-header">EXECUTION PLAN</div>
               <div className="product-ui-body text-sm" style={{display: 'flex', flexDirection: 'column', gap: '0.75rem'}}>
                  <div style={{color: 'var(--nuro-warm-gray)'}}>✓ Plan generated</div>
                  <div style={{color: 'var(--nuro-deep-blue)', fontWeight: 500}}>→ Delegating document extraction to Docs Worker</div>
                  <div style={{color: 'var(--nuro-warm-gray)'}}>○ Awaiting result to trigger Communication Worker</div>
               </div>
            </div>
         </div>
      </div>
    </section>
  );
}