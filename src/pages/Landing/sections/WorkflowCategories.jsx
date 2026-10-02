import React from 'react';
export default function WorkflowCategories() {
  return (
    <section className="section-padding" style={{paddingTop: '2rem', paddingBottom: '6rem', display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
      <h2 className="heading-large editorial-font mb-16 text-center">Work doesn't stop at the task.</h2>
      
      <div className="bento-grid w-full" style={{justifyContent: 'center'}}>
        {['DOCUMENTS', 'COMMUNICATION', 'SCHEDULING', 'ACTIONS'].map((cat, i) => (
          <div key={cat} className="col-span-3 flex-col gap-2 text-left">
            <div style={{fontWeight: 600, fontSize: '0.875rem', letterSpacing: '0.05em', color: 'var(--nuro-deep-blue)', marginBottom: '0.25rem', paddingLeft: '0.25rem'}}>{cat}</div>
            <div className="product-ui" style={{height: '120px', width: '100%'}}>
              <div className="product-ui-body" style={{padding: '1rem', color: 'var(--nuro-warm-gray)', display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
                {cat === 'DOCUMENTS' && 'Extracting details...'}
                {cat === 'COMMUNICATION' && 'Drafting reply...'}
                {cat === 'SCHEDULING' && 'Checking calendar...'}
                {cat === 'ACTIONS' && 'Navigating web...'}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}