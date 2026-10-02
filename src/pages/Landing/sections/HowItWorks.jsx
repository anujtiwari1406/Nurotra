import React from 'react';
export default function HowItWorks() {
  return (
    <section id="how-it-works" className="section-padding">
      <div className="bento-grid">
         <div className="col-span-5">
            <h2 className="heading-large editorial-font mb-8">How Nurotra works</h2>
            <div className="flex-col gap-8">
               <div className="opacity-50">
                 <h4 style={{fontSize: '1.25rem', fontWeight: 600, marginBottom: '0.5rem'}}>01 Understand & Plan</h4>
                 <p>Nurotra analyzes the objective and creates a step-by-step execution plan.</p>
               </div>
               <div>
                 <h4 style={{fontSize: '1.25rem', fontWeight: 600, marginBottom: '0.5rem', color: 'var(--nuro-deep-blue)'}}>02 Delegate & Execute</h4>
                 <p>The orchestrator assigns tasks to the specialized workforce and begins execution.</p>
               </div>
               <div className="opacity-50">
                 <h4 style={{fontSize: '1.25rem', fontWeight: 600, marginBottom: '0.5rem'}}>03 Coordinate & Complete</h4>
                 <p>Workers communicate with each other until the workflow is fully resolved.</p>
               </div>
            </div>
         </div>
         <div className="col-span-7">
            <div className="product-ui" style={{height: '100%', minHeight: '400px'}}>
               <div className="product-ui-header">EXECUTION PLAN</div>
               <div className="product-ui-body font-mono text-sm">
                  <div style={{marginBottom: '1rem', color: 'var(--nuro-warm-gray)'}}>✓ Plan generated</div>
                  <div style={{marginBottom: '1rem', color: 'var(--nuro-deep-blue)'}}>→ Delegating document extraction to Docs Worker</div>
                  <div style={{marginBottom: '1rem', color: 'var(--nuro-warm-gray)'}}>○ Awaiting result to trigger Communication Worker</div>
               </div>
            </div>
         </div>
      </div>
    </section>
  );
}