import React from 'react';
export default function SecuritySection() {
  return (
    <section id="security" className="dark-section" style={{padding: '8rem 0'}}>
      <div className="section-padding bento-grid items-center">
         <div className="col-span-6 flex-col gap-6">
            <h2 className="heading-large editorial-font">Your workforce.<br/>Your permissions.<br/>Your control.</h2>
            <p style={{color: 'var(--nuro-warm-gray)', fontSize: '1.25rem'}}>You dictate exactly what each worker is allowed to do, read, and execute.</p>
         </div>
         <div className="col-span-6">
            <div className="product-ui dark-card" style={{border: '1px solid rgba(255,255,255,0.1)', background: '#111'}}>
               <div className="product-ui-header" style={{background: '#1a1a1a', borderBottom: '1px solid #333'}}>WORKFORCE ACCESS PERMISSIONS</div>
               <div className="product-ui-body flex-col gap-6">
                  <div className="flex justify-between items-center pb-4 border-b border-gray-800">
                     <span>Documents & Files</span>
                     <span style={{color: 'green'}}>● Allowed</span>
                  </div>
                  <div className="flex justify-between items-center pb-4 border-b border-gray-800">
                     <span>Email Communication</span>
                     <span style={{color: 'green'}}>● Allowed</span>
                  </div>
                  <div className="flex justify-between items-center">
                     <span>External Web Actions</span>
                     <span style={{color: 'var(--nuro-soft-blue)'}}>● Approval required</span>
                  </div>
               </div>
            </div>
         </div>
      </div>
    </section>
  );
}