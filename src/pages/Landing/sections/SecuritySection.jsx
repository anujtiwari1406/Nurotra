import React from 'react';
export default function SecuritySection() {
  return (
    <section id="security" className="dark-section" style={{padding: 'clamp(4rem, 8vw, 8rem) 0'}}>
      <div className="section-padding bento-grid items-center">
         <div className="col-span-6 flex-col gap-6">
            <h2 className="heading-large editorial-font">Your workforce.<br/>Your permissions.<br/>Your control.</h2>
            <p style={{color: 'var(--nuro-warm-gray)', fontSize: 'clamp(1rem, 2.5vw, 1.25rem)', lineHeight: 1.5}}>You dictate exactly what each worker is allowed to do, read, and execute.</p>
         </div>
         <div className="col-span-6">
            <div className="product-ui dark-card" style={{border: '1px solid rgba(255,255,255,0.1)', background: '#111', boxSizing: 'border-box'}}>
               <div className="product-ui-header" style={{background: '#1a1a1a', borderBottom: '1px solid #333'}}>WORKFORCE ACCESS PERMISSIONS</div>
               <div className="product-ui-body flex-col gap-6">
                  <div className="flex justify-between items-center pb-4 border-b border-gray-800" style={{gap: '8px'}}>
                     <span style={{fontSize: '0.875rem'}}>Documents & Files</span>
                     <span style={{color: 'green', fontSize: '0.8125rem', flexShrink: 0, whiteSpace: 'nowrap'}}>● Allowed</span>
                  </div>
                  <div className="flex justify-between items-center pb-4 border-b border-gray-800" style={{gap: '8px'}}>
                     <span style={{fontSize: '0.875rem'}}>Email Communication</span>
                     <span style={{color: 'green', fontSize: '0.8125rem', flexShrink: 0, whiteSpace: 'nowrap'}}>● Allowed</span>
                  </div>
                  <div className="flex justify-between items-center" style={{gap: '8px'}}>
                     <span style={{fontSize: '0.875rem'}}>External Web Actions</span>
                     <span style={{color: 'var(--nuro-soft-blue)', fontSize: '0.8125rem', flexShrink: 0, whiteSpace: 'nowrap'}}>● Approval required</span>
                  </div>
               </div>
            </div>
         </div>
      </div>
    </section>
  );
}