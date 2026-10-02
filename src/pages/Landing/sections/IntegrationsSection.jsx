import React from 'react';
export default function IntegrationsSection() {
  return (
    <section className="landing-section text-center">
      <h2 className="landing-heading">Nurotra works where your work happens.</h2>
      <div className="mt-12 text-gray font-mono text-sm max-w-3xl mx-auto flex-row justify-center gap-4" style={{flexWrap: 'wrap'}}>
        <div className="px-6 py-3 border-white-10 rounded-full">Email Protocol</div>
        <div className="px-6 py-3 border-white-10 rounded-full">Calendar API</div>
        <div className="px-6 py-3 border-white-10 rounded-full">Document Formats</div>
        <div className="px-6 py-3 border-white-10 rounded-full">Web DOM Interaction</div>
      </div>
    </section>
  );
}