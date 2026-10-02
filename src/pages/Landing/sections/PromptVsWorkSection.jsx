import React from 'react';
export default function PromptVsWorkSection() {
  return (
    <section className="landing-section text-center">
      <h2 className="landing-heading">You shouldn't have to prompt every step.</h2>
      <div className="grid-2 max-w-4xl mx-auto mt-12 font-mono text-sm">
        <div className="glass-panel opacity-60">
          <div className="text-white mb-8 uppercase tracking-wider">PROMPT-DRIVEN WORK</div>
          <div className="flex-col gap-4 text-gray text-center">
            <div>You</div><div>↓</div><div>Prompt</div><div>↓</div><div>AI response</div><div>↓</div><div>You act</div><div>↓</div><div>Prompt again</div><div>↓</div><div>AI response</div>
          </div>
        </div>
        <div className="glass-panel border-white-20">
          <div className="text-white mb-8 uppercase tracking-wider">NUROTRA</div>
          <div className="flex-col gap-4 text-gray-light text-center">
            <div>Objective</div><div>↓</div><div>Understand</div><div>↓</div><div>Plan</div><div>↓</div><div>Delegate</div><div>↓</div><div className="text-blue">Execute</div><div>↓</div><div>Coordinate</div><div>↓</div><div>Monitor</div><div>↓</div><div>Complete</div>
          </div>
        </div>
      </div>
    </section>
  );
}