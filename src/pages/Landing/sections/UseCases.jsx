import React from 'react';
export default function UseCases() {
  return (
    <section className="section-padding">
      <h2 className="heading-large editorial-font mb-16 text-center">Built around the work that keeps repeating.</h2>
      <div className="bento-grid">
         <div className="col-span-4 nuro-card">
            <h3 style={{fontSize: '1.25rem', fontWeight: 600, marginBottom: '1rem'}}>Document-heavy workflows</h3>
            <p style={{color: 'var(--nuro-warm-gray)'}}>Extracting, validating, and comparing information across hundreds of PDFs and forms.</p>
         </div>
         <div className="col-span-4 nuro-card">
            <h3 style={{fontSize: '1.25rem', fontWeight: 600, marginBottom: '1rem'}}>Recurring communication</h3>
            <p style={{color: 'var(--nuro-warm-gray)'}}>Following up on missing information, coordinating schedules, and managing shared inboxes.</p>
         </div>
         <div className="col-span-4 nuro-card">
            <h3 style={{fontSize: '1.25rem', fontWeight: 600, marginBottom: '1rem'}}>Browser-based actions</h3>
            <p style={{color: 'var(--nuro-warm-gray)'}}>Navigating internal portals, updating CRM statuses, and filing records across web apps.</p>
         </div>
      </div>
    </section>
  );
}