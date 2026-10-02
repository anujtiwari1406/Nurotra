import React from 'react';
import WorkerCard from '../components/WorkerCard';
export default function WorkerGrid() {
  return (
    <section className="landing-section max-w-5xl mx-auto">
      <div className="grid-2">
        <WorkerCard title="Docs Worker" status="EXECUTING" description="Create, analyze, organize and manage documents and structured work products." />
        <WorkerCard title="Communication Worker" status="WAITING" description="Handle communication workflows, inbox work, drafts, follow-ups and scheduled communication." />
        <WorkerCard title="Time Worker" status="READY" description="Plan tasks, coordinate schedules and keep time-sensitive work moving." />
        <WorkerCard title="Action Worker" status="READY" description="Execute browser and web-based actions as part of a workflow." />
      </div>
    </section>
  );
}