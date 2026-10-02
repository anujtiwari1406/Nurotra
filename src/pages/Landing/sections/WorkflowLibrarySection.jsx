import React from 'react';
export default function WorkflowLibrarySection() {
  const workflows = ['Document Processing', 'Communication Follow-up', 'Information Collection', 'Research Workflow', 'Reporting Workflow', 'Web Execution', 'Custom Workflow'];
  return (
    <section className="landing-section max-w-6xl mx-auto text-center">
      <h2 className="landing-heading mb-12">Workflow Library</h2>
      <div className="grid-3">
        {workflows.map(wf => (
          <div key={wf} className="glass-panel text-left">
            <div className="text-white font-medium mb-6 text-xl">{wf}</div>
            <div className="font-mono text-xs flex-col gap-2 text-gray text-left">
              <div>Trigger ↓</div>
              <div>Workers ↓</div>
              <div>Actions ↓</div>
              <div>Outcome</div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}