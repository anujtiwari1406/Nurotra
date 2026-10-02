import React from 'react';
export default function PositioningSection() {
  return (
    <section className="landing-section">
      <div className="grid-3 max-w-5xl mx-auto font-mono text-sm text-center">
        <div className="glass-panel opacity-60">
          <div className="text-white mb-6 uppercase tracking-wider">PROMPT-DRIVEN AI</div>
          <div className="text-gray flex-col gap-4"><div>Question ↓</div><div>Response ↓</div><div>Human action</div></div>
        </div>
        <div className="glass-panel opacity-60">
          <div className="text-white mb-6 uppercase tracking-wider">RULE AUTOMATION</div>
          <div className="text-gray flex-col gap-4"><div>Trigger ↓</div><div>Predefined rule ↓</div><div>Action</div></div>
        </div>
        <div className="glass-panel border-white-20">
          <div className="text-white mb-6 uppercase tracking-wider">NUROTRA</div>
          <div className="text-gray-light flex-col gap-4"><div>Objective ↓</div><div>Understand ↓</div><div>Workers ↓</div><div>Coordinate ↓</div><div>Human control ↓</div><div>Outcome</div></div>
        </div>
      </div>
    </section>
  );
}