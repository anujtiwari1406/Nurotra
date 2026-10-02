import React from 'react';
export default function HowItWorksSection() {
  const steps = ['COMMAND', 'UNDERSTAND', 'PLAN', 'DELEGATE', 'EXECUTE', 'COORDINATE', 'COMPLETE'];
  return (
    <section id="how-it-works" className="landing-section">
      <div className="max-w-xl mx-auto flex-col gap-4 font-mono">
        {steps.map((step, i) => (
          <div key={step} className="flex-row gap-6 items-center p-4 glass-panel" style={{padding: '1rem'}}>
            <span className="text-gray-dim">0{i+1}</span>
            <span className="text-gray-light">{step}</span>
          </div>
        ))}
      </div>
    </section>
  );
}