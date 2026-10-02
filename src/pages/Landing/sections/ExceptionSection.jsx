import React from 'react';
export default function ExceptionSection() {
  return (
    <section className="landing-section text-center">
      <h2 className="landing-heading">Real work gets messy.</h2>
      <div className="max-w-md mx-auto mt-12 font-mono text-sm glass-panel gap-2 flex-col items-center text-gray-light">
        <div>WORKER EXECUTING</div>
        <div className="my-2">↓</div>
        <div className="text-yellow">UNEXPECTED SITUATION</div>
        <div className="my-2">↓</div>
        <div>Can continue safely?</div>
        <div className="grid-2 w-full mt-6 text-center">
          <div className="opacity-60">YES → Continue</div>
          <div className="flex-col items-center text-red gap-2">
            NO → PAUSE
            <div className="text-white">↓</div>
            <div className="text-white border-white-20 px-4 py-2 rounded">HUMAN INPUT</div>
            <div className="text-white">↓</div>
            <div className="text-green">RESUME</div>
          </div>
        </div>
      </div>
    </section>
  );
}