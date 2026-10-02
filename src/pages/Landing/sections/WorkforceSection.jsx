import React from 'react';
export default function WorkforceSection() {
  return (
    <section className="landing-section text-center">
      <h2 className="landing-heading mb-2">One worker can do a job.</h2>
      <h2 className="landing-heading text-gray">A workforce can run the workflow.</h2>
      <div className="mt-12 max-w-3xl mx-auto glass-panel font-mono text-sm flex-col items-center gap-4">
        <div className="text-white">OBJECTIVE</div>
        <div>↓</div>
        <div className="border-white-10 rounded px-6 py-2">ORCHESTRATOR</div>
        <div>↓</div>
        <div className="w-full border-t pt-8 grid-3 text-gray-light mt-4">
          <div className="border-white-10 rounded p-4 text-center">Docs Worker</div>
          <div className="flex-col gap-4 text-center">
            <div className="border-white-10 rounded p-4">Communication Worker</div>
            <div>↓</div>
            <div className="border-white-10 rounded p-4">Time Worker</div>
          </div>
          <div className="border-white-10 rounded p-4 text-center">Action Worker</div>
        </div>
        <div className="mt-4">↓</div>
        <div className="text-white">RESULT</div>
      </div>
    </section>
  );
}