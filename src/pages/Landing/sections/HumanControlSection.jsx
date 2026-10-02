import React from 'react';
export default function HumanControlSection() {
  return (
    <section className="landing-section">
      <h2 className="landing-heading text-center">Autonomous doesn't mean uncontrolled.</h2>
      <div className="grid-3 max-w-5xl mx-auto mt-12">
        <div className="glass-panel">
          <div className="text-white font-mono mb-4">AUTOMATIC</div>
          <div className="text-gray-light text-sm">Routine work continues without interruptions.</div>
        </div>
        <div className="glass-panel" style={{borderColor: 'rgba(250, 204, 21, 0.3)'}}>
          <div className="text-yellow font-mono mb-4">APPROVAL</div>
          <div className="text-gray-light text-sm">Important actions wait for confirmation.</div>
        </div>
        <div className="glass-panel" style={{borderColor: 'rgba(248, 113, 113, 0.3)'}}>
          <div className="text-red font-mono mb-4">INTERVENTION</div>
          <div className="text-gray-light text-sm">Unexpected situations come back to you.</div>
        </div>
      </div>
    </section>
  );
}