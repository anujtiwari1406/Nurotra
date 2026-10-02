import React from 'react';
export default function ProblemSection() {
  return (
    <section className="landing-section">
      <h2 className="landing-heading text-center">Work doesn't stop at the task.</h2>
      <div className="max-w-3xl mx-auto mt-12 flex-row justify-between items-center text-gray text-sm md:text-base font-mono glass-panel" style={{flexWrap: 'wrap', gap: '1rem', justifyContent: 'center'}}>
        <span>Information</span><span>→</span>
        <span className="text-white">Understand</span><span>→</span>
        <span>Decide</span><span>→</span>
        <span>Act</span><span>→</span>
        <span>Follow up</span><span>→</span>
        <span>Complete</span>
      </div>
    </section>
  );
}