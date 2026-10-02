import React from 'react';
export default function WorkerBento() {
  return (
    <section id="workers" className="section-padding">
      <div className="mb-16">
        <h2 className="heading-large editorial-font mb-4">Meet your workforce.</h2>
        <p style={{color: 'var(--nuro-warm-gray)', fontSize: '1.25rem', maxWidth: '600px'}}>Specialized workers designed to handle different parts of real-world workflows.</p>
      </div>

      <div className="bento-grid">
        {/* Docs Worker - Large */}
        <div className="col-span-7 nuro-card flex-col gap-6" style={{background: 'var(--nuro-warm-cream)'}}>
          <div className="product-ui" style={{height: '250px'}}>
             <div className="product-ui-header">DOCUMENT WORKER</div>
             <div className="product-ui-body">
               <div style={{fontWeight: 600, fontSize: '1rem', marginBottom: '1rem'}}>Application_Form.pdf</div>
               <div className="flex-col gap-3" style={{color: 'var(--nuro-black)'}}>
                 <div className="flex items-center gap-2">
                   <span style={{color: 'green'}}>✓</span> Name & Address extracted
                 </div>
                 <div className="flex items-center gap-2" style={{color: 'var(--nuro-deep-blue)'}}>
                   <span>⚠</span> Missing Income Statement
                 </div>
                 <div className="flex items-center gap-2" style={{color: 'var(--nuro-warm-gray)'}}>
                   <span className="status-dot dot-active"></span> Analyzing requirements...
                 </div>
               </div>
             </div>
          </div>
          <div>
            <h3 className="editorial-font" style={{fontSize: '2rem', marginBottom: '0.5rem'}}>Docs Worker</h3>
            <p style={{color: 'var(--nuro-warm-gray)'}}>Understand, extract, and manage document-heavy work.</p>
          </div>
        </div>

        {/* Communication Worker - Medium */}
        <div className="col-span-5 nuro-card flex-col gap-6">
          <div className="product-ui" style={{height: '250px'}}>
             <div className="product-ui-header">COMMUNICATION</div>
             <div className="product-ui-body">
               <div style={{fontSize: '0.75rem', color: 'var(--nuro-warm-gray)', marginBottom: '0.5rem'}}>DRAFT PREPARED</div>
               <div style={{marginBottom: '1rem', lineHeight: 1.5}}>Hi there,<br/>We received your application, but we are missing your income statement. Please upload it so we can proceed.</div>
               <div className="flex gap-2 mt-auto">
                 <span className="btn btn-primary" style={{padding: '0.25rem 0.75rem', fontSize: '0.75rem'}}>Send Message</span>
               </div>
             </div>
          </div>
          <div>
            <h3 className="editorial-font" style={{fontSize: '2rem', marginBottom: '0.5rem'}}>Communication</h3>
            <p style={{color: 'var(--nuro-warm-gray)'}}>Handles inbox workflows, drafts, and follow-ups.</p>
          </div>
        </div>

        {/* Time Worker - Medium */}
        <div className="col-span-6 nuro-card flex-col gap-6">
          <div className="product-ui" style={{height: '200px'}}>
            <div className="product-ui-header">TIME WORKER</div>
            <div className="product-ui-body flex items-center justify-center text-center">
              <div>
                <div style={{fontSize: '2.5rem', fontWeight: 300, marginBottom: '0.5rem'}}>Thu, 10:30 AM</div>
                <div style={{color: 'var(--nuro-deep-blue)', fontWeight: 500}}>Follow-up reminder set</div>
              </div>
            </div>
          </div>
          <div>
            <h3 className="editorial-font" style={{fontSize: '2rem', marginBottom: '0.5rem'}}>Time Worker</h3>
            <p style={{color: 'var(--nuro-warm-gray)'}}>Coordinates tasks, deadlines and schedules around ongoing work.</p>
          </div>
        </div>

        {/* Action Worker - Medium */}
        <div className="col-span-6 nuro-card flex-col gap-6" style={{background: 'var(--nuro-pale-blue)'}}>
          <div className="product-ui" style={{height: '200px'}}>
            <div className="product-ui-header">ACTION WORKER (BROWSER)</div>
            <div className="product-ui-body">
              <div className="flex-col gap-2 font-mono text-sm">
                <div>&gt; Navigating to internal portal...</div>
                <div>&gt; Locating applicant record...</div>
                <div style={{color: 'var(--nuro-deep-blue)'}}>&gt; Updating status to "Pending Info" █</div>
              </div>
            </div>
          </div>
          <div>
            <h3 className="editorial-font" style={{fontSize: '2rem', marginBottom: '0.5rem'}}>Action Worker</h3>
            <p style={{color: 'var(--nuro-warm-gray)'}}>Executes browser and web-based actions as part of a workflow.</p>
          </div>
        </div>
      </div>
    </section>
  );
}