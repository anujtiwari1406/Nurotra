import React from 'react';
export default function WorkflowDemoSection() {
  return (
    <section id="workflow" className="landing-section text-center">
      <div className="landing-eyebrow">REAL WORKFLOW</div>
      <h2 className="landing-heading">Handle incomplete applications</h2>
      <div className="mt-12 max-w-2xl mx-auto font-mono text-sm glass-panel flex-col items-center gap-4">
        <div>New application</div>
        <div>↓</div>
        <div className="text-white px-4 py-2 border-white-20 rounded">Docs Worker</div>
        <div>↓</div>
        <div>Check documents</div>
        <div>↓</div>
        <div className="w-full border-white-20 rounded p-6 mt-4">
          <div className="text-yellow mb-6">Missing information?</div>
          <div className="grid-2 text-center">
            <div className="flex-col items-center gap-2">
              <div className="mb-2">YES</div>
              <div>↓</div>
              <div className="text-white px-4 py-2 border-white-20 rounded">Communication Worker</div>
              <div>↓</div>
              <div>Request information</div>
              <div>↓</div>
              <div>Response received</div>
              <div>↓</div>
              <div className="text-white px-4 py-2 border-white-20 rounded">Docs Worker</div>
              <div>↓</div>
              <div>Re-check</div>
            </div>
            <div className="flex-col items-center gap-2 opacity-60">
              <div className="mb-2">NO</div>
              <div>↓</div>
              <div>Continue</div>
            </div>
          </div>
        </div>
        <div className="mt-4">↓</div>
        <div className="text-green mt-2">Complete</div>
      </div>
    </section>
  );
}