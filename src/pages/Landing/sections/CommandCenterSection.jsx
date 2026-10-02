import React from 'react';
export default function CommandCenterSection() {
  return (
    <section className="landing-section">
      <div className="glass-panel max-w-6xl mx-auto flex-row" style={{padding: 0, overflow: 'hidden', minHeight: '500px'}}>
        <div className="w-64 border-r p-8 font-mono text-sm flex-col gap-6 text-gray text-left">
          <div className="text-white mb-2">WORKFORCE</div>
          <div>Workers</div>
          <div className="text-white">Workflows</div>
          <div>Activity</div>
          <div>Approvals</div>
          <div className="mt-8">Settings</div>
        </div>
        <div className="flex-1 p-8 grid-2 font-mono text-sm text-left">
          <div>
            <div className="text-gray border-b pb-2 mb-6">ACTIVE WORKFLOWS</div>
            <div className="flex-row justify-between text-gray-light mb-4"><span>Application Review</span><span className="text-white">72%</span></div>
            <div className="flex-row justify-between text-gray-light mb-4"><span>Communication Follow-up</span><span className="text-white">43%</span></div>
            <div className="flex-row justify-between text-gray-light mb-4"><span>Research Workflow</span><span className="text-white">88%</span></div>
          </div>
          <div>
            <div className="text-gray border-b pb-2 mb-6">WORKER STATE</div>
            <div className="flex-row justify-between text-gray-light mb-4"><span>Docs Worker</span><span className="text-blue">EXECUTING</span></div>
            <div className="flex-row justify-between text-gray-light mb-4"><span>Communication Worker</span><span className="text-yellow">WAITING</span></div>
            <div className="flex-row justify-between text-gray-light mb-4"><span>Time Worker</span><span className="text-green">READY</span></div>
            <div className="flex-row justify-between text-gray-light mb-4"><span>Action Worker</span><span className="text-green">READY</span></div>
          </div>
          <div style={{gridColumn: '1 / -1'}} className="mt-8">
            <div className="text-gray border-b pb-2 mb-6">ACTIVITY LOG</div>
            <div className="text-gray-light flex-col gap-4">
              <div><span className="text-gray-dim mr-4">14:32</span> Docs Worker started</div>
              <div><span className="text-gray-dim mr-4">14:33</span> Documents analyzed</div>
              <div><span className="text-gray-dim mr-4">14:34</span> Missing information detected</div>
              <div><span className="text-gray-dim mr-4">14:34</span> Communication Worker notified</div>
              <div className="text-white"><span className="text-gray-dim mr-4">14:35</span> Waiting for response...</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}