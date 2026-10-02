import React from 'react';
export default function EditorialSection() {
  return (
    <section className="section-padding flex-col items-center text-center" style={{paddingTop: '4rem', paddingBottom: '8rem'}}>
      <h2 className="heading-large editorial-font mb-8">Work doesn't stop at the task.</h2>
      <div className="flex gap-8 flex-wrap justify-center" style={{color: 'var(--nuro-warm-gray)', fontSize: '1.25rem'}}>
        <span>Documents.</span>
        <span>Communication.</span>
        <span>Follow-ups.</span>
        <span>Scheduling.</span>
        <span>Actions.</span>
        <span style={{color: 'var(--nuro-deep-blue)'}}>Approvals.</span>
      </div>
    </section>
  );
}