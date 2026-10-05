const fs = require('fs');
const path = require('path');

const LANDING_DIR = path.join(__dirname, 'src', 'pages', 'Landing');
const SECTIONS_DIR = path.join(LANDING_DIR, 'sections');
const COMPONENTS_DIR = path.join(LANDING_DIR, 'components');
const STYLES_DIR = path.join(LANDING_DIR, 'styles');

[LANDING_DIR, SECTIONS_DIR, COMPONENTS_DIR, STYLES_DIR].forEach(dir => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

const files = {
  'styles/tokens.css': `
:root {
  --nuro-cream: #F7F3EA;
  --nuro-warm-cream: #FFF9F0;
  --nuro-light-orange: #F6B77B;
  --nuro-soft-peach: #FAD8B8;
  --nuro-deep-orange: #E98B45;
  --nuro-black: #111111;
  --nuro-warm-gray: #6B665F;
  --nuro-white: #FFFFFF;
  --nuro-dark-section: #171614;
}
  `,

  'Landing.css': `
@import './styles/tokens.css';

.nurotra-v3 {
  background-color: var(--nuro-cream);
  color: var(--nuro-black);
  font-family: "Inter", "Geist", sans-serif;
  min-height: 100vh;
  overflow-x: hidden;
}

.editorial-font {
  font-family: "Instrument Serif", "DM Serif Display", Georgia, serif;
}

.section-padding {
  padding: 8rem 2rem;
  max-width: 1280px;
  margin: 0 auto;
}

.dark-section {
  background-color: var(--nuro-dark-section);
  color: var(--nuro-cream);
}

.eyebrow {
  font-size: 0.875rem;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: var(--nuro-deep-orange);
  margin-bottom: 1rem;
  font-weight: 600;
}

.heading-huge {
  font-size: clamp(3rem, 8vw, 5.5rem);
  line-height: 1.1;
  font-weight: 500;
  letter-spacing: -0.03em;
  color: var(--nuro-black);
}
.dark-section .heading-huge { color: var(--nuro-cream); }

.heading-large {
  font-size: clamp(2.5rem, 5vw, 4rem);
  line-height: 1.1;
  font-weight: 500;
  letter-spacing: -0.02em;
}

/* UI Cards */
.nuro-card {
  background: var(--nuro-white);
  border-radius: 16px;
  box-shadow: 0 4px 20px rgba(0,0,0,0.03);
  border: 1px solid rgba(17,17,17,0.04);
  padding: 2rem;
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}

.nuro-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 10px 40px rgba(0,0,0,0.06);
}

.dark-card {
  background: rgba(255,255,255,0.03);
  border: 1px solid rgba(255,255,255,0.08);
  color: var(--nuro-white);
}

/* Product UI Mockup Base */
.product-ui {
  background: var(--nuro-white);
  border-radius: 12px;
  box-shadow: 0 10px 30px rgba(0,0,0,0.05);
  border: 1px solid rgba(0,0,0,0.05);
  overflow: hidden;
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 0.875rem;
}
.product-ui-header {
  background: var(--nuro-warm-cream);
  padding: 1rem 1.5rem;
  border-bottom: 1px solid rgba(0,0,0,0.05);
  font-weight: 600;
  color: var(--nuro-warm-gray);
  font-family: "Inter", sans-serif;
  font-size: 0.75rem;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}
.product-ui-body {
  padding: 1.5rem;
}

/* Buttons */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.875rem 1.75rem;
  border-radius: 8px;
  font-weight: 500;
  text-decoration: none;
  transition: all 0.2s ease;
  cursor: pointer;
  border: none;
}
.btn-primary {
  background: var(--nuro-black);
  color: var(--nuro-white);
}
.btn-primary:hover {
  background: #333;
}
.btn-secondary {
  background: transparent;
  color: var(--nuro-black);
  border: 1px solid rgba(17,17,17,0.1);
}
.btn-secondary:hover {
  background: rgba(17,17,17,0.03);
}

/* Grids */
.bento-grid {
  display: grid;
  grid-template-columns: repeat(12, 1fr);
  gap: 1.5rem;
}
.col-span-12 { grid-column: span 12; }
.col-span-8 { grid-column: span 8; }
.col-span-6 { grid-column: span 6; }
.col-span-4 { grid-column: span 4; }

@media (max-width: 1024px) {
  .col-span-8, .col-span-6, .col-span-4 { grid-column: span 12; }
}

.flex { display: flex; }
.flex-col { flex-direction: column; }
.items-center { align-items: center; }
.justify-between { justify-content: space-between; }
.justify-center { justify-content: center; }
.gap-2 { gap: 0.5rem; }
.gap-4 { gap: 1rem; }
.gap-6 { gap: 1.5rem; }
.gap-8 { gap: 2rem; }
.mt-4 { margin-top: 1rem; }
.mt-8 { margin-top: 2rem; }
.mt-16 { margin-top: 4rem; }
.mb-2 { margin-bottom: 0.5rem; }
.mb-4 { margin-bottom: 1rem; }
.mb-8 { margin-bottom: 2rem; }

.status-dot {
  width: 8px; height: 8px; border-radius: 50%; display: inline-block; margin-right: 8px;
}
.dot-active { background: var(--nuro-deep-orange); }
.dot-ready { background: var(--nuro-light-orange); }
.dot-waiting { background: var(--nuro-warm-gray); }
  `,

  'NurotraLandingPage.jsx': `import React from 'react';
import LandingNav from './sections/LandingNav';
import HeroSection from './sections/HeroSection';
import EditorialSection from './sections/EditorialSection';
import PromptVsWorkforce from './sections/PromptVsWorkforce';
import WorkerBento from './sections/WorkerBento';
import OrchestrationSection from './sections/OrchestrationSection';
import FinalCTASection from './sections/FinalCTASection';
import LandingFooter from './sections/LandingFooter';
import './Landing.css';

export default function NurotraLandingPage() {
  return (
    <div className="nurotra-v3">
      <LandingNav />
      <main>
        <HeroSection />
        <EditorialSection />
        <PromptVsWorkforce />
        <WorkerBento />
        <OrchestrationSection />
        <FinalCTASection />
      </main>
      <LandingFooter />
    </div>
  );
}
`,

  'sections/LandingNav.jsx': `import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';

export default function LandingNav() {
  const [scrolled, setScrolled] = useState(false);
  
  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <nav style={{
      position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100,
      padding: '1.25rem 2rem',
      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
      background: scrolled ? 'rgba(255, 249, 240, 0.9)' : 'transparent',
      backdropFilter: scrolled ? 'blur(10px)' : 'none',
      borderBottom: scrolled ? '1px solid rgba(17,17,17,0.05)' : 'none',
      transition: 'all 0.3s ease'
    }}>
      <div style={{fontWeight: 700, fontSize: '1.25rem', letterSpacing: '-0.02em'}}>NUROTRA</div>
      <div className="flex gap-8" style={{fontSize: '0.875rem', fontWeight: 500}}>
        <a href="#product" style={{textDecoration: 'none', color: 'var(--nuro-warm-gray)'}}>Product</a>
        <a href="#workers" style={{textDecoration: 'none', color: 'var(--nuro-warm-gray)'}}>Workers</a>
        <a href="#security" style={{textDecoration: 'none', color: 'var(--nuro-warm-gray)'}}>Security</a>
      </div>
      <div className="flex gap-4 items-center">
        <Link to="/login" style={{textDecoration: 'none', color: 'var(--nuro-black)', fontSize: '0.875rem', fontWeight: 500}}>Sign in</Link>
        <Link to="/app" className="btn btn-primary" style={{padding: '0.5rem 1rem', fontSize: '0.875rem'}}>Get started →</Link>
      </div>
    </nav>
  );
}`,

  'sections/HeroSection.jsx': `import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';

export default function HeroSection() {
  const [phase, setPhase] = useState(0);
  
  useEffect(() => {
    const interval = setInterval(() => {
      setPhase(p => (p + 1) % 4);
    }, 2500);
    return () => clearInterval(interval);
  }, []);

  const statuses = [
    { docs: 'READY', comms: 'READY', time: 'READY', action: 'READY', log: 'Awaiting objective...' },
    { docs: 'PLANNING', comms: 'READY', time: 'READY', action: 'READY', log: 'Analyzing objective...' },
    { docs: 'EXECUTING', comms: 'READY', time: 'READY', action: 'READY', log: 'Reading submitted documents...' },
    { docs: 'WAITING', comms: 'EXECUTING', time: 'READY', action: 'READY', log: 'Missing info. Preparing follow-up...' }
  ];

  const current = statuses[phase];

  return (
    <section className="section-padding" style={{paddingTop: '12rem', minHeight: '90vh', display: 'flex', alignItems: 'center'}}>
      <div className="bento-grid" style={{alignItems: 'center'}}>
        
        {/* Left Column - Copy */}
        <div className="col-span-5 flex-col gap-6">
          <div className="eyebrow">THE AI WORKFORCE PLATFORM</div>
          <h1 className="heading-huge editorial-font">Give your work a workforce.</h1>
          <p style={{fontSize: '1.25rem', color: 'var(--nuro-warm-gray)', lineHeight: 1.6}}>
            Nurotra gives individuals and organizations a team of specialized AI workers capable of executing, coordinating, and managing real-world workflows on their behalf.
          </p>
          <div className="flex gap-4 mt-4">
            <Link to="/app" className="btn btn-primary">Get started</Link>
            <a href="#how-it-works" className="btn btn-secondary">See how it works →</a>
          </div>
        </div>

        {/* Right Column - Product Visualization */}
        <div className="col-span-7" style={{paddingLeft: '2rem'}}>
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: "easeOut" }}
            className="product-ui"
          >
            <div className="product-ui-header flex justify-between">
              <span>NUROTRA WORKFORCE</span>
              <span style={{color: 'var(--nuro-deep-orange)'}}>LIVE</span>
            </div>
            <div className="product-ui-body">
              <div className="mb-6">
                <div style={{color: 'var(--nuro-warm-gray)', marginBottom: '0.5rem', fontSize: '0.75rem'}}>OBJECTIVE</div>
                <div style={{fontSize: '1rem'}}>Handle incomplete applications</div>
              </div>
              
              <div className="flex gap-8 mb-6">
                <div style={{flex: 1}}>
                  <div style={{color: 'var(--nuro-warm-gray)', marginBottom: '1rem', fontSize: '0.75rem'}}>WORKERS</div>
                  <div className="flex-col gap-4">
                    <div className="flex justify-between items-center">
                      <span>Docs</span>
                      <span style={{fontSize: '0.75rem', color: current.docs === 'EXECUTING' ? 'var(--nuro-deep-orange)' : 'var(--nuro-warm-gray)'}}>
                        <span className={\`status-dot \${current.docs === 'EXECUTING' ? 'dot-active' : 'dot-ready'}\`}></span>{current.docs}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span>Communication</span>
                      <span style={{fontSize: '0.75rem', color: current.comms === 'EXECUTING' ? 'var(--nuro-deep-orange)' : 'var(--nuro-warm-gray)'}}>
                        <span className={\`status-dot \${current.comms === 'EXECUTING' ? 'dot-active' : 'dot-ready'}\`}></span>{current.comms}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span>Time</span>
                      <span style={{fontSize: '0.75rem', color: 'var(--nuro-warm-gray)'}}>
                        <span className="status-dot dot-ready"></span>READY
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span>Action</span>
                      <span style={{fontSize: '0.75rem', color: 'var(--nuro-warm-gray)'}}>
                        <span className="status-dot dot-ready"></span>READY
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div style={{background: 'var(--nuro-warm-cream)', padding: '1rem', borderRadius: '8px'}}>
                <div style={{color: 'var(--nuro-warm-gray)', marginBottom: '0.5rem', fontSize: '0.75rem'}}>ACTIVITY</div>
                <motion.div 
                  key={current.log}
                  initial={{ opacity: 0, x: -5 }}
                  animate={{ opacity: 1, x: 0 }}
                  style={{color: 'var(--nuro-black)'}}
                >
                  {current.log}
                </motion.div>
              </div>
            </div>
          </motion.div>
        </div>

      </div>
    </section>
  );
}`,

  'sections/EditorialSection.jsx': `import React from 'react';
export default function EditorialSection() {
  return (
    <section className="section-padding flex-col items-center text-center" style={{paddingTop: '4rem', paddingBottom: '8rem'}}>
      <h2 className="heading-large editorial-font mb-8">Work doesn't stop at the task.</h2>
      <div className="flex gap-8 flex-wrap justify-center" style={{color: 'var(--nuro-warm-gray)', fontSize: '1.25rem'}}>
        <span>Documents.</span>
        <span>Communication.</span>
        <span>Follow-ups.</span>
        <span>Scheduling.</span>
        <span>Actions.</span>
        <span style={{color: 'var(--nuro-deep-orange)'}}>Approvals.</span>
      </div>
    </section>
  );
}`,

  'sections/PromptVsWorkforce.jsx': `import React from 'react';
export default function PromptVsWorkforce() {
  return (
    <section className="dark-section" style={{padding: '8rem 0'}}>
      <div className="section-padding flex-col items-center">
        <h2 className="heading-large editorial-font mb-16 text-center">AI can answer.<br/>A workforce can act.</h2>
        
        <div className="bento-grid w-full">
          {/* Traditional AI */}
          <div className="col-span-5 nuro-card dark-card text-center opacity-60">
            <div className="eyebrow" style={{color: 'var(--nuro-warm-gray)'}}>TRADITIONAL AI</div>
            <div className="flex-col gap-6 mt-8 font-mono text-sm">
              <div>YOU</div>
              <div style={{color: 'var(--nuro-warm-gray)'}}>↓</div>
              <div>PROMPT</div>
              <div style={{color: 'var(--nuro-warm-gray)'}}>↓</div>
              <div>RESPONSE</div>
              <div style={{color: 'var(--nuro-warm-gray)'}}>↓</div>
              <div>YOU ACT</div>
              <div style={{color: 'var(--nuro-warm-gray)'}}>↓</div>
              <div>PROMPT AGAIN</div>
            </div>
          </div>

          {/* Nurotra */}
          <div className="col-span-7 nuro-card dark-card text-center" style={{border: '1px solid var(--nuro-deep-orange)'}}>
            <div className="eyebrow">NUROTRA</div>
            <div className="flex-col gap-6 mt-8 font-mono text-sm">
              <div>OBJECTIVE</div>
              <div style={{color: 'var(--nuro-deep-orange)'}}>↓</div>
              <div>UNDERSTAND</div>
              <div style={{color: 'var(--nuro-deep-orange)'}}>↓</div>
              <div>PLAN</div>
              <div style={{color: 'var(--nuro-deep-orange)'}}>↓</div>
              <div style={{color: 'var(--nuro-deep-orange)'}}>DELEGATE</div>
              <div style={{color: 'var(--nuro-deep-orange)'}}>↓</div>
              <div className="flex justify-center gap-4">
                <span style={{border: '1px solid rgba(255,255,255,0.1)', padding: '4px 8px', borderRadius: '4px'}}>DOCS</span>
                <span style={{border: '1px solid rgba(255,255,255,0.1)', padding: '4px 8px', borderRadius: '4px'}}>COMMUNICATION</span>
                <span style={{border: '1px solid rgba(255,255,255,0.1)', padding: '4px 8px', borderRadius: '4px'}}>TIME</span>
                <span style={{border: '1px solid rgba(255,255,255,0.1)', padding: '4px 8px', borderRadius: '4px'}}>ACTION</span>
              </div>
              <div style={{color: 'var(--nuro-deep-orange)'}}>↓</div>
              <div>COORDINATE</div>
              <div style={{color: 'var(--nuro-deep-orange)'}}>↓</div>
              <div>COMPLETE</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}`,

  'sections/WorkerBento.jsx': `import React from 'react';
export default function WorkerBento() {
  return (
    <section id="workers" className="section-padding">
      <div className="text-center mb-16">
        <h2 className="heading-large editorial-font mb-4">Meet your workforce.</h2>
        <p style={{color: 'var(--nuro-warm-gray)', fontSize: '1.25rem'}}>Specialized workers designed to handle different parts of real-world workflows.</p>
      </div>

      <div className="bento-grid">
        {/* Docs Worker - Large */}
        <div className="col-span-8 nuro-card flex-col justify-between" style={{background: 'var(--nuro-warm-cream)', minHeight: '400px'}}>
          <div className="product-ui mb-8">
             <div className="product-ui-header">DOCUMENT WORKER</div>
             <div className="product-ui-body">
               <div style={{fontWeight: 600, fontSize: '1rem', marginBottom: '1rem'}}>Application Form</div>
               <div className="flex-col gap-2" style={{color: 'var(--nuro-warm-gray)'}}>
                 <div>✓ Identity details extracted</div>
                 <div>✓ Address verified</div>
                 <div style={{color: 'var(--nuro-deep-orange)'}}>⚠ Income document missing</div>
               </div>
             </div>
          </div>
          <div>
            <h3 className="editorial-font" style={{fontSize: '2rem', marginBottom: '0.5rem'}}>Docs Worker</h3>
            <p style={{color: 'var(--nuro-warm-gray)'}}>Understand, create and manage document work and extraction.</p>
          </div>
        </div>

        {/* Communication Worker - Medium */}
        <div className="col-span-4 nuro-card flex-col justify-between" style={{minHeight: '400px'}}>
          <div className="product-ui mb-8">
             <div className="product-ui-header">COMMUNICATION</div>
             <div className="product-ui-body">
               <div style={{fontSize: '0.75rem', color: 'var(--nuro-warm-gray)', marginBottom: '0.5rem'}}>To: applicant@example.com</div>
               <div style={{marginBottom: '1rem'}}>Missing document detected. Please provide your income statement.</div>
               <div className="flex gap-2">
                 <span style={{background: 'var(--nuro-black)', color: 'var(--nuro-white)', padding: '4px 8px', borderRadius: '4px', fontSize: '0.75rem'}}>Approve</span>
               </div>
             </div>
          </div>
          <div>
            <h3 className="editorial-font" style={{fontSize: '2rem', marginBottom: '0.5rem'}}>Communication</h3>
            <p style={{color: 'var(--nuro-warm-gray)'}}>Handles inbox workflows, drafts, and follow-ups.</p>
          </div>
        </div>

        {/* Time Worker - Medium */}
        <div className="col-span-6 nuro-card flex flex-row items-center gap-8">
          <div style={{flex: 1}}>
            <h3 className="editorial-font" style={{fontSize: '2rem', marginBottom: '0.5rem'}}>Time Worker</h3>
            <p style={{color: 'var(--nuro-warm-gray)'}}>Coordinates tasks, deadlines and schedules around ongoing work.</p>
          </div>
          <div className="product-ui" style={{flex: 1}}>
            <div className="product-ui-body text-center">
              <div style={{fontSize: '2rem', fontWeight: 300, marginBottom: '0.5rem'}}>10:30</div>
              <div style={{color: 'var(--nuro-deep-orange)'}}>Follow-up Scheduled</div>
            </div>
          </div>
        </div>

        {/* Action Worker - Medium */}
        <div className="col-span-6 nuro-card flex flex-row items-center gap-8" style={{background: 'var(--nuro-soft-peach)'}}>
          <div style={{flex: 1}}>
            <h3 className="editorial-font" style={{fontSize: '2rem', marginBottom: '0.5rem'}}>Action Worker</h3>
            <p style={{color: 'var(--nuro-warm-gray)'}}>Executes browser and web-based actions as part of a workflow.</p>
          </div>
          <div className="product-ui" style={{flex: 1}}>
            <div className="product-ui-header">BROWSER</div>
            <div className="product-ui-body">
              <div style={{color: 'var(--nuro-deep-orange)'}}>→ Navigating...</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}`,

  'sections/OrchestrationSection.jsx': `import React from 'react';
export default function OrchestrationSection() {
  return (
    <section className="section-padding text-center">
      <h2 className="heading-large editorial-font mb-4">The workers don't work alone.</h2>
      <p style={{color: 'var(--nuro-warm-gray)', fontSize: '1.25rem', marginBottom: '4rem'}}>The value isn't one worker. It's the workforce orchestration.</p>
      
      <div className="nuro-card" style={{maxWidth: '800px', margin: '0 auto', background: 'var(--nuro-warm-cream)'}}>
        <div className="font-mono text-sm flex-col items-center gap-8">
          <div style={{fontWeight: 600}}>OBJECTIVE</div>
          <div style={{color: 'var(--nuro-deep-orange)'}}>↓</div>
          <div style={{background: 'var(--nuro-white)', padding: '1rem 2rem', borderRadius: '8px', border: '1px solid var(--nuro-deep-orange)'}}>ORCHESTRATOR</div>
          <div className="flex gap-8 w-full justify-center">
             <div style={{borderTop: '2px solid var(--nuro-deep-orange)', width: '40px', marginTop: '10px', transform: 'rotate(45deg)'}}></div>
             <div style={{borderTop: '2px solid var(--nuro-deep-orange)', width: '20px', marginTop: '20px', transform: 'rotate(90deg)'}}></div>
             <div style={{borderTop: '2px solid var(--nuro-deep-orange)', width: '40px', marginTop: '10px', transform: 'rotate(-45deg)'}}></div>
          </div>
          <div className="grid-2 w-full" style={{gap: '2rem', marginTop: '-1rem'}}>
             <div style={{background: 'var(--nuro-white)', padding: '1rem', borderRadius: '8px'}}>DOCS WORKER</div>
             <div style={{background: 'var(--nuro-white)', padding: '1rem', borderRadius: '8px'}}>COMMUNICATION WORKER</div>
          </div>
          <div style={{color: 'var(--nuro-deep-orange)'}}>↓</div>
          <div style={{fontWeight: 600}}>COMPLETED WORKFLOW</div>
        </div>
      </div>
    </section>
  );
}`,

  'sections/FinalCTASection.jsx': `import React from 'react';
import { Link } from 'react-router-dom';
export default function FinalCTASection() {
  return (
    <section className="section-padding text-center" style={{paddingTop: '8rem', paddingBottom: '12rem'}}>
      <h2 className="heading-huge editorial-font mb-2">Stop managing every step.</h2>
      <h2 className="heading-huge editorial-font mb-8" style={{color: 'var(--nuro-warm-gray)'}}>Start managing the work.</h2>
      <p style={{maxWidth: '600px', margin: '0 auto', fontSize: '1.25rem', color: 'var(--nuro-warm-gray)', marginBottom: '3rem'}}>
        Give Nurotra an objective. Let your AI workforce handle the workflow while you stay in control of what matters.
      </p>
      <div className="flex justify-center gap-4">
        <Link to="/app" className="btn btn-primary" style={{fontSize: '1.125rem'}}>Get started →</Link>
      </div>
    </section>
  );
}`,

  'sections/LandingFooter.jsx': `import React from 'react';
export default function LandingFooter() {
  return (
    <footer style={{padding: '4rem 2rem', borderTop: '1px solid rgba(17,17,17,0.05)', color: 'var(--nuro-warm-gray)'}}>
      <div style={{maxWidth: '1280px', margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
        <div style={{fontWeight: 600, color: 'var(--nuro-black)'}}>NUROTRA</div>
        <div className="flex gap-6 text-sm">
          <a href="#" style={{color: 'inherit', textDecoration: 'none'}}>Privacy</a>
          <a href="#" style={{color: 'inherit', textDecoration: 'none'}}>Terms</a>
        </div>
      </div>
    </footer>
  );
}`
};

Object.entries(files).forEach(([filepath, content]) => {
  const fullPath = path.join(LANDING_DIR, filepath);
  fs.writeFileSync(fullPath, content);
  console.log('Created V3:', fullPath);
});
