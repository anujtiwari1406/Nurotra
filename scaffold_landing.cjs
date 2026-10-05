const fs = require('fs');
const path = require('path');

const LANDING_DIR = path.join(__dirname, 'src', 'pages', 'Landing');
const SECTIONS_DIR = path.join(LANDING_DIR, 'sections');
const COMPONENTS_DIR = path.join(LANDING_DIR, 'components');

const files = {
  // Main Entry
  'NurotraLandingPage.jsx': `import React from 'react';
import LandingNav from './sections/LandingNav';
import HeroSection from './sections/HeroSection';
import ProblemSection from './sections/ProblemSection';
import PromptVsWorkSection from './sections/PromptVsWorkSection';
import WorkerIntroSection from './sections/WorkerIntroSection';
import WorkerGrid from './sections/WorkerGrid';
import WorkforceSection from './sections/WorkforceSection';
import HowItWorksSection from './sections/HowItWorksSection';
import WorkflowDemoSection from './sections/WorkflowDemoSection';
import ExceptionSection from './sections/ExceptionSection';
import HumanControlSection from './sections/HumanControlSection';
import CommandCenterSection from './sections/CommandCenterSection';
import WorkflowLibrarySection from './sections/WorkflowLibrarySection';
import IntegrationsSection from './sections/IntegrationsSection';
import UseCasesSection from './sections/UseCasesSection';
import PositioningSection from './sections/PositioningSection';
import SecuritySection from './sections/SecuritySection';
import FAQSection from './sections/FAQSection';
import FinalCTASection from './sections/FinalCTASection';
import LandingFooter from './sections/LandingFooter';
import './Landing.css';

export default function NurotraLandingPage() {
  return (
    <div className="nurotra-landing">
      <LandingNav />
      <main>
        <HeroSection />
        <ProblemSection />
        <PromptVsWorkSection />
        <WorkerIntroSection />
        <WorkerGrid />
        <WorkforceSection />
        <HowItWorksSection />
        <WorkflowDemoSection />
        <ExceptionSection />
        <HumanControlSection />
        <CommandCenterSection />
        <WorkflowLibrarySection />
        <IntegrationsSection />
        <UseCasesSection />
        <PositioningSection />
        <SecuritySection />
        <FAQSection />
        <FinalCTASection />
      </main>
      <LandingFooter />
    </div>
  );
}
`,

  'Landing.css': `
/* Landing Page Specific Styles - Vanilla CSS */
.nurotra-landing {
  background-color: #050505;
  color: #ededed;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  overflow-x: hidden;
  min-height: 100vh;
}

.nurotra-landing ::selection {
  background: rgba(255,255,255,0.2);
}

.landing-section {
  padding: 8rem 2rem;
  max-width: 80rem;
  margin-left: auto;
  margin-right: auto;
  border-bottom: 1px solid rgba(255,255,255,0.05);
}

.landing-section.no-border {
  border-bottom: none;
}

.landing-heading {
  font-size: 3rem;
  font-weight: 500;
  letter-spacing: -0.02em;
  margin-bottom: 1.5rem;
}

.landing-eyebrow {
  font-size: 0.875rem;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: #888;
  margin-bottom: 1rem;
}

.glass-panel {
  background: rgba(255,255,255,0.02);
  border: 1px solid rgba(255,255,255,0.05);
  border-radius: 12px;
  padding: 2rem;
}

/* Layout Utilities */
.flex-row { display: flex; flex-direction: row; }
.flex-col { display: flex; flex-direction: column; }
.items-center { align-items: center; }
.items-start { align-items: flex-start; }
.justify-center { justify-content: center; }
.justify-between { justify-content: space-between; }
.text-center { text-align: center; }
.text-left { text-align: left; }
.mx-auto { margin-left: auto; margin-right: auto; }
.w-full { width: 100%; }

/* Grid Utilities */
.grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 2rem; }
.grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2rem; }
@media (max-width: 768px) {
  .grid-2, .grid-3 { grid-template-columns: 1fr; }
  .landing-heading { font-size: 2rem; }
  .hero-title { font-size: 3rem !important; }
}

/* Typography & Colors */
.font-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
.text-gray-dim { color: #555; }
.text-gray { color: #888; }
.text-gray-light { color: #bbb; }
.text-white { color: #fff; }
.text-sm { font-size: 0.875rem; }
.text-xs { font-size: 0.75rem; }
.text-xl { font-size: 1.25rem; }
.text-3xl { font-size: 2rem; }
.text-4xl { font-size: 2.5rem; }
.text-blue { color: #60a5fa; }
.text-yellow { color: #facc15; }
.text-green { color: #4ade80; }
.text-red { color: #f87171; }

.mt-2 { margin-top: 0.5rem; }
.mt-4 { margin-top: 1rem; }
.mt-8 { margin-top: 2rem; }
.mt-12 { margin-top: 3rem; }
.mb-2 { margin-bottom: 0.5rem; }
.mb-4 { margin-bottom: 1rem; }
.mb-8 { margin-bottom: 2rem; }
.gap-2 { gap: 0.5rem; }
.gap-4 { gap: 1rem; }
.gap-6 { gap: 1.5rem; }
.gap-8 { gap: 2rem; }
.p-2 { padding: 0.5rem; }
.p-4 { padding: 1rem; }
.p-8 { padding: 2rem; }

/* Buttons & Elements */
.btn {
  display: inline-block;
  padding: 0.75rem 1.5rem;
  border-radius: 6px;
  font-weight: 500;
  text-decoration: none;
  transition: all 0.2s ease;
  cursor: pointer;
}
.btn-primary { background: #fff; color: #000; }
.btn-primary:hover { background: #eee; }
.btn-outline { background: transparent; color: #fff; border: 1px solid rgba(255,255,255,0.2); }
.btn-outline:hover { background: rgba(255,255,255,0.05); }

/* specific components */
.landing-nav {
  position: fixed;
  top: 0; left: 0; right: 0;
  background: rgba(5,5,5,0.8);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid rgba(255,255,255,0.05);
  display: flex; justify-content: space-between; align-items: center;
  padding: 1rem 2rem;
  z-index: 100;
}
.landing-nav a { text-decoration: none; color: #bbb; }
.landing-nav a:hover { color: #fff; }
.nav-links { display: flex; gap: 1.5rem; }
.nav-brand { font-weight: bold; font-size: 1.25rem; color: #fff; }

.hero-title { font-size: 4.5rem; font-weight: 500; letter-spacing: -0.03em; margin-bottom: 1.5rem; }
.max-w-md { max-width: 28rem; }
.max-w-xl { max-width: 36rem; }
.max-w-2xl { max-width: 42rem; }
.max-w-3xl { max-width: 48rem; }
.max-w-4xl { max-width: 56rem; }
.max-w-5xl { max-width: 64rem; }
.max-w-6xl { max-width: 72rem; }
.opacity-60 { opacity: 0.6; }
.rounded { border-radius: 6px; }
.rounded-full { border-radius: 9999px; }
.border-white-10 { border: 1px solid rgba(255,255,255,0.1); }
.border-white-20 { border: 1px solid rgba(255,255,255,0.2); }
.border-b { border-bottom: 1px solid rgba(255,255,255,0.1); }
.border-r { border-right: 1px solid rgba(255,255,255,0.1); }
.border-t { border-top: 1px solid rgba(255,255,255,0.1); }
.pb-2 { padding-bottom: 0.5rem; }
.pt-8 { padding-top: 2rem; }
.py-2 { padding-top: 0.5rem; padding-bottom: 0.5rem; }
.px-4 { padding-left: 1rem; padding-right: 1rem; }
.px-6 { padding-left: 1.5rem; padding-right: 1.5rem; }
.flex-1 { flex: 1; }
.w-64 { width: 16rem; }
.uppercase { text-transform: uppercase; }
.tracking-wider { letter-spacing: 0.05em; }

/* status badges */
.status-badge {
  font-size: 0.75rem;
  padding: 0.25rem 0.5rem;
  border-radius: 4px;
  background: rgba(255,255,255,0.1);
  color: rgba(255,255,255,0.7);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
`,

  // Shared Components
  'components/WorkerCard.jsx': `import React from 'react';
export default function WorkerCard({ title, description, status }) {
  return (
    <div className="glass-panel flex-col gap-4">
      <div className="flex-row justify-between items-start mb-4">
        <h3 className="text-xl">{title}</h3>
        <span className="status-badge">{status}</span>
      </div>
      <p className="text-gray-light text-sm">{description}</p>
    </div>
  );
}`,
  
  // Sections
  'sections/LandingNav.jsx': `import React from 'react';
import { Link } from 'react-router-dom';
export default function LandingNav() {
  return (
    <nav className="landing-nav">
      <div className="nav-brand">Nurotra</div>
      <div className="nav-links font-mono text-sm">
        <a href="#how-it-works">How it works</a>
        <a href="#workers">Workers</a>
        <a href="#use-cases">Use cases</a>
        <a href="#security">Security</a>
      </div>
      <div className="flex-row gap-4 items-center">
        <Link to="/login" className="text-sm text-gray-light" style={{textDecoration: 'none'}}>Sign in</Link>
        <Link to="/app" className="btn btn-primary text-sm">Get started</Link>
      </div>
    </nav>
  );
}`,

  'sections/HeroSection.jsx': `import React from 'react';
import { Link } from 'react-router-dom';
export default function HeroSection() {
  return (
    <section className="landing-section flex-col items-center text-center" style={{paddingTop: '12rem'}}>
      <div className="max-w-4xl mx-auto flex-col items-center">
        <div className="landing-eyebrow">THE AI WORKFORCE PLATFORM</div>
        <h1 className="hero-title">Give your work a workforce.</h1>
        <p className="text-xl text-gray-light mb-4 max-w-2xl mx-auto">
          Nurotra gives individuals and organizations specialized AI workers that can execute, coordinate, and manage real-world workflows on their behalf.
        </p>
        <p className="text-xl text-gray mb-8">Command once. Nurotra runs the work.</p>
        <div className="flex-row justify-center gap-4">
          <Link to="/app" className="btn btn-primary">Get started</Link>
          <a href="#workflow" className="btn btn-outline">See how it works</a>
        </div>
      </div>
      
      <div className="mt-12 w-full max-w-3xl text-left glass-panel font-mono text-sm mx-auto">
        <div className="text-gray border-b pb-2 mb-4">NUROTRA WORKFORCE</div>
        <div className="mb-8">
          <div className="text-white mb-2">Objective:</div>
          <div className="text-gray-light">Review the pending applications and follow up with anyone whose documents are incomplete.</div>
        </div>
        <div className="grid-2">
          <div>
            <div className="text-white mb-4">WORKFLOW</div>
            <div className="text-gray-light flex-col gap-2">
              <div className="text-white">✓ Identify pending applications</div>
              <div className="text-white">✓ Check submitted documents</div>
              <div className="text-blue">● Find missing information</div>
              <div>○ Contact applicants</div>
              <div>○ Track responses</div>
            </div>
          </div>
          <div>
            <div className="text-white mb-4">WORKERS</div>
            <div className="flex-col gap-4">
              <div className="flex-row justify-between"><span className="text-gray-light">Docs Worker</span><span className="text-blue">EXECUTING</span></div>
              <div className="flex-row justify-between"><span className="text-gray-light">Communication Worker</span><span className="text-yellow">WAITING</span></div>
              <div className="flex-row justify-between"><span className="text-gray-light">Time Worker</span><span className="text-green">READY</span></div>
              <div className="flex-row justify-between"><span className="text-gray-light">Action Worker</span><span className="text-green">READY</span></div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}`,

  'sections/ProblemSection.jsx': `import React from 'react';
export default function ProblemSection() {
  return (
    <section className="landing-section">
      <h2 className="landing-heading text-center">Work doesn't stop at the task.</h2>
      <div className="max-w-3xl mx-auto mt-12 flex-row justify-between items-center text-gray text-sm md:text-base font-mono glass-panel" style={{flexWrap: 'wrap', gap: '1rem', justifyContent: 'center'}}>
        <span>Information</span><span>→</span>
        <span className="text-white">Understand</span><span>→</span>
        <span>Decide</span><span>→</span>
        <span>Act</span><span>→</span>
        <span>Follow up</span><span>→</span>
        <span>Complete</span>
      </div>
    </section>
  );
}`,

  'sections/PromptVsWorkSection.jsx': `import React from 'react';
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
}`,

  'sections/WorkerIntroSection.jsx': `import React from 'react';
export default function WorkerIntroSection() {
  return (
    <section id="workers" className="landing-section text-center no-border">
      <div className="max-w-2xl mx-auto text-xl text-gray">
        An AI worker is a specialized AI agent designed around a particular type of work.
      </div>
    </section>
  );
}`,

  'sections/WorkerGrid.jsx': `import React from 'react';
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
}`,

  'sections/WorkforceSection.jsx': `import React from 'react';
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
}`,

  'sections/HowItWorksSection.jsx': `import React from 'react';
export default function HowItWorksSection() {
  const steps = ['COMMAND', 'UNDERSTAND', 'PLAN', 'DELEGATE', 'EXECUTE', 'COORDINATE', 'COMPLETE'];
  return (
    <section id="how-it-works" className="landing-section">
      <div className="max-w-xl mx-auto flex-col gap-4 font-mono">
        {steps.map((step, i) => (
          <div key={step} className="flex-row gap-6 items-center p-4 glass-panel" style={{padding: '1rem'}}>
            <span className="text-gray-dim">0{i+1}</span>
            <span className="text-gray-light">{step}</span>
          </div>
        ))}
      </div>
    </section>
  );
}`,

  'sections/WorkflowDemoSection.jsx': `import React from 'react';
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
}`,

  'sections/ExceptionSection.jsx': `import React from 'react';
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
}`,

  'sections/HumanControlSection.jsx': `import React from 'react';
export default function HumanControlSection() {
  return (
    <section className="landing-section">
      <h2 className="landing-heading text-center">Autonomous doesn't mean uncontrolled.</h2>
      <div className="grid-3 max-w-5xl mx-auto mt-12">
        <div className="glass-panel">
          <div className="text-white font-mono mb-4">AUTOMATIC</div>
          <div className="text-gray-light text-sm">Routine work continues without interruptions.</div>
        </div>
        <div className="glass-panel" style={{borderColor: 'rgba(250, 204, 21, 0.3)'}}>
          <div className="text-yellow font-mono mb-4">APPROVAL</div>
          <div className="text-gray-light text-sm">Important actions wait for confirmation.</div>
        </div>
        <div className="glass-panel" style={{borderColor: 'rgba(248, 113, 113, 0.3)'}}>
          <div className="text-red font-mono mb-4">INTERVENTION</div>
          <div className="text-gray-light text-sm">Unexpected situations come back to you.</div>
        </div>
      </div>
    </section>
  );
}`,

  'sections/CommandCenterSection.jsx': `import React from 'react';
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
}`,

  'sections/WorkflowLibrarySection.jsx': `import React from 'react';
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
}`,

  'sections/IntegrationsSection.jsx': `import React from 'react';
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
}`,

  'sections/UseCasesSection.jsx': `import React from 'react';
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
}`,

  'sections/PositioningSection.jsx': `import React from 'react';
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
}`,

  'sections/SecuritySection.jsx': `import React from 'react';
export default function SecuritySection() {
  return (
    <section id="security" className="landing-section text-center">
      <h2 className="landing-heading">Autonomy with boundaries.</h2>
      <div className="max-w-xl mx-auto mt-12 font-mono text-sm glass-panel flex-col gap-4 text-gray-light">
        <div>Identity</div><div>↓</div><div>Permissions</div><div>↓</div><div>Worker access</div><div>↓</div><div>Allowed actions</div><div>↓</div><div>Approval rules</div><div>↓</div><div>Execution</div><div>↓</div><div className="text-white">Activity history</div>
      </div>
    </section>
  );
}`,

  'sections/FAQSection.jsx': `import React from 'react';
export default function FAQSection() {
  const faqs = [
    "What is Nurotra?", "What is an AI worker?", "How is Nurotra different from ChatGPT?",
    "Does Nurotra need a prompt for every step?", "Can multiple workers work together?",
    "What happens when a worker gets stuck?", "Can I approve actions?",
    "Does Nurotra replace employees?", "Is everything autonomous?", "Can I create custom workflows?"
  ];
  return (
    <section className="landing-section max-w-3xl mx-auto">
      <h2 className="landing-heading text-center mb-12">FAQ</h2>
      <div className="flex-col gap-4">
        {faqs.map(q => (
          <div key={q} className="glass-panel flex-row justify-between items-center" style={{padding: '1.5rem', cursor: 'pointer'}}>
            <span className="text-gray-light">{q}</span>
            <span className="text-gray">+</span>
          </div>
        ))}
      </div>
    </section>
  );
}`,

  'sections/FinalCTASection.jsx': `import React from 'react';
import { Link } from 'react-router-dom';
export default function FinalCTASection() {
  return (
    <section className="landing-section text-center no-border" style={{paddingTop: '8rem', paddingBottom: '8rem'}}>
      <h2 className="hero-title mb-2">Stop managing every step.</h2>
      <h2 className="hero-title text-gray mb-8">Start managing the work.</h2>
      <p className="max-w-2xl mx-auto text-xl text-gray-light mb-12">
        Give Nurotra an objective. Let your AI workforce handle the workflow while you stay in control of what matters.
      </p>
      <div className="flex-row justify-center gap-4">
        <Link to="/app" className="btn btn-primary">Get started →</Link>
        <Link to="/agents" className="btn btn-outline">Explore the workers</Link>
      </div>
    </section>
  );
}`,

  'sections/LandingFooter.jsx': `import React from 'react';
export default function LandingFooter() {
  return (
    <footer className="border-t py-8 px-8 text-sm text-gray font-mono">
      <div className="max-w-7xl mx-auto flex-row justify-between items-center">
        <div>© 2026 Nurotra. All rights reserved.</div>
        <div className="flex-row gap-6">
          <a href="#" style={{color: 'inherit', textDecoration: 'none'}}>Privacy</a>
          <a href="#" style={{color: 'inherit', textDecoration: 'none'}}>Terms</a>
          <a href="#" style={{color: 'inherit', textDecoration: 'none'}}>Security</a>
        </div>
      </div>
    </footer>
  );
}`
};

Object.entries(files).forEach(([filepath, content]) => {
  const fullPath = path.join(LANDING_DIR, filepath);
  fs.writeFileSync(fullPath, content);
  console.log('Created:', fullPath);
});
