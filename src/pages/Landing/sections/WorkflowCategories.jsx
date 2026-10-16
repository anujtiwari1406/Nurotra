import React from 'react';

const CATEGORIES = [
  {
    key: 'DOCUMENTS',
    label: 'DOCUMENTS',
    status: 'Extracting details...',
    dotClass: 'dot-active'
  },
  {
    key: 'COMMUNICATION',
    label: 'COMMUNICATION',
    status: 'Drafting reply...',
    dotClass: 'dot-active'
  },
  {
    key: 'SCHEDULING',
    label: 'SCHEDULING',
    status: 'Checking calendar...',
    dotClass: 'dot-ready'
  },
  {
    key: 'ACTIONS',
    label: 'ACTIONS',
    status: 'Navigating web...',
    dotClass: 'dot-active'
  }
];

export default function WorkflowCategories() {
  return (
    <section 
      className="section-padding" 
      style={{
        paddingTop: '4.5rem',
        paddingBottom: '6.5rem',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        width: '100%'
      }}
    >
      <h2 
        className="heading-large editorial-font text-center"
        style={{
          marginBottom: '3.5rem',
          maxWidth: '850px',
          letterSpacing: '-0.02em',
          lineHeight: 1.15
        }}
      >
        Work doesn't stop at the task.
      </h2>
      
      <div 
        className="bento-grid w-full" 
        style={{
          maxWidth: '1160px',
          justifyContent: 'center',
          gap: '1.5rem'
        }}
      >
        {CATEGORIES.map((item) => (
          <div key={item.key} className="col-span-3 flex flex-col text-left">
            <div 
              style={{
                fontWeight: 600,
                fontSize: '0.8125rem',
                letterSpacing: '0.08em',
                color: 'var(--nuro-deep-blue)',
                marginBottom: '0.875rem',
                paddingLeft: '0.25rem',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              {item.label}
            </div>
            
            <div 
              className="product-ui" 
              style={{
                height: '130px',
                width: '100%',
                borderRadius: '16px',
                boxShadow: '0 4px 20px rgba(0, 0, 0, 0.03)',
                border: '1px solid rgba(17, 17, 17, 0.06)',
                background: 'var(--nuro-white)',
                cursor: 'default'
              }}
            >
              <div 
                className="product-ui-body" 
                style={{
                  padding: '1.25rem 1.5rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  height: '100%',
                  fontFamily: 'ui-monospace, SFMono-Regular, "Roboto Mono", Menlo, monospace',
                  fontSize: '0.875rem'
                }}
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <span className={`status-dot ${item.dotClass}`} style={{ margin: 0 }}></span>
                  <span style={{ color: 'var(--nuro-black)', fontWeight: 400 }}>{item.status}</span>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}