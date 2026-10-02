import React from 'react';
export default function UseCasesSection() {
  return (
    <section id="use-cases" className="landing-section max-w-6xl mx-auto">
      <div className="grid-3">
        <div>
          <div className="landing-eyebrow">ORGANIZATIONS</div>
          <ul className="text-gray-light flex-col gap-4 mt-8" style={{listStyle: 'none', padding: 0}}>
            <li>Document operations</li><li>Communication workflows</li><li>Information collection</li><li>Research</li><li>Recurring web work</li><li>Reporting</li>
          </ul>
        </div>
        <div>
          <div className="landing-eyebrow">UNIVERSITIES</div>
          <ul className="text-gray-light flex-col gap-4 mt-8" style={{listStyle: 'none', padding: 0}}>
            <li>Document processing</li><li>Application workflows</li><li>Communication</li><li>Coordination</li><li>Research support</li><li>Recurring administration</li>
          </ul>
        </div>
        <div>
          <div className="landing-eyebrow">PROFESSIONALS</div>
          <ul className="text-gray-light flex-col gap-4 mt-8" style={{listStyle: 'none', padding: 0}}>
            <li>Documents</li><li>Inbox workflows</li><li>Research</li><li>Scheduling</li><li>Follow-ups</li><li>Repetitive web tasks</li>
          </ul>
        </div>
      </div>
    </section>
  );
}