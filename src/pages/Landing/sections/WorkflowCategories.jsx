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
        paddingTop: 'clamp(2.5rem, 6vw, 4.5rem)',
        paddingBottom: 'clamp(3rem, 7vw, 6.5rem)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        width: '100%',
        boxSizing: 'border-box'
      }}
    >
      <h2 
        className="heading-large editorial-font text-center"
        style={{
          marginBottom: 'clamp(2rem, 4vw, 3.5rem)',
          maxWidth: '850px',
          letterSpacing: '-0.02em',
          lineHeight: 1.15
        }}
      >
        Work doesn't stop at the task.
      </h2>
      
      <div 
        className="w-full" 
        style={{
          maxWidth: '1160px',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
          gap: '1.25rem',
          width: '100%',
          boxSizing: 'border-box'
        }}
      >
        {CATEGORIES.map((item) => (
          <div key={item.key} className="flex flex-col text-left" style={{minWidth: 0, width: '100%'}}>
            <div 
              style={{
                fontWeight: 600,
                fontSize: '0.8125rem',
                letterSpacing: '0.08em',
                color: 'var(--nuro-deep-blue)',
                marginBottom: '0.75rem',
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
                minHeight: '110px',
                height: 'auto',
                width: '100%',
                borderRadius: '16px',
                boxShadow: '0 4px 20px rgba(0, 0, 0, 0.03)',
                border: '1px solid rgba(17, 17, 17, 0.06)',
                background: 'var(--nuro-white)',
                cursor: 'default',
                boxSizing: 'border-box'
              }}
            >
              <div 
                className="product-ui-body" 
                style={{
                  padding: '1.25rem 1.25rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  height: '100%',
                  fontSize: '0.875rem'
                }}
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', textAlign: 'center' }}>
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