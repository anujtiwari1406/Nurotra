const fs = require('fs');
const path = require('path');

const LANDING_DIR = path.join(__dirname, 'src', 'pages', 'Landing');
const SECTIONS_DIR = path.join(LANDING_DIR, 'sections');

const files = {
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
  overflow: hidden;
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
  border: 1px solid rgba(0,0,0,0.08);
  overflow: hidden;
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 0.875rem;
  display: flex;
  flex-direction: column;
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
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.product-ui-body {
  padding: 1.5rem;
  flex: 1;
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
.col-span-7 { grid-column: span 7; }
.col-span-6 { grid-column: span 6; }
.col-span-5 { grid-column: span 5; }
.col-span-4 { grid-column: span 4; }

@media (max-width: 1024px) {
  .col-span-8, .col-span-7, .col-span-6, .col-span-5, .col-span-4 { grid-column: span 12; }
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
.w-full { width: 100%; }

.status-dot {
  width: 8px; height: 8px; border-radius: 50%; display: inline-block; margin-right: 8px;
}
.dot-active { background: var(--nuro-deep-orange); }
.dot-ready { background: var(--nuro-light-orange); }
.dot-waiting { background: var(--nuro-warm-gray); }

.story-line {
  border-left: 2px solid var(--nuro-deep-orange);
  padding-left: 1.5rem;
  margin-left: 0.5rem;
  position: relative;
}
.story-node {
  position: absolute;
  left: -7px;
  top: 0;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--nuro-deep-orange);
  border: 2px solid var(--nuro-cream);
}
  `,

  'NurotraLandingPage.jsx': `import React from 'react';
import LandingNav from './sections/LandingNav';
import HeroSection from './sections/HeroSection';
import WorkflowCategories from './sections/WorkflowCategories';
import PromptVsWorkforce from './sections/PromptVsWorkforce';
import WorkerBento from './sections/WorkerBento';
import OrchestrationSection from './sections/OrchestrationSection';
import WorkflowDemo from './sections/WorkflowDemo';
import HowItWorks from './sections/HowItWorks';
import HumanControl from './sections/HumanControl';
import UseCases from './sections/UseCases';
import SecuritySection from './sections/SecuritySection';
import FinalCTASection from './sections/FinalCTASection';
import LandingFooter from './sections/LandingFooter';
import './Landing.css';

export default function NurotraLandingPage() {
  return (
    <div className="nurotra-v3">
      <LandingNav />
      <main>
        <HeroSection />
        <WorkflowCategories />
        <PromptVsWorkforce />
        <WorkerBento />
        <OrchestrationSection />
        <WorkflowDemo />
        <HowItWorks />
        <HumanControl />
        <UseCases />
        <SecuritySection />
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  
  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <nav style={{
      position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100,
      padding: '1.25rem 2rem',
      background: scrolled ? 'rgba(255, 249, 240, 0.9)' : 'transparent',
      backdropFilter: scrolled ? 'blur(10px)' : 'none',
      borderBottom: scrolled ? '1px solid rgba(17,17,17,0.05)' : 'none',
      transition: 'all 0.3s ease'
    }}>
      <div style={{maxWidth: '1280px', margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
        {/* LOGO */}
        <div style={{fontWeight: 700, fontSize: '1.25rem', letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: '0.5rem'}}>
          <div style={{width: '24px', height: '24px', background: 'var(--nuro-deep-orange)', borderRadius: '4px'}}></div>
          <span className="hide-on-mobile">NUROTRA</span>
        </div>
        
        {/* DESKTOP LINKS */}
        <div className="flex gap-8 hide-on-mobile" style={{fontSize: '0.875rem', fontWeight: 500}}>
          <a href="#product" style={{textDecoration: 'none', color: 'var(--nuro-warm-gray)'}}>Product</a>
          <a href="#workers" style={{textDecoration: 'none', color: 'var(--nuro-warm-gray)'}}>Workers</a>
          <a href="#security" style={{textDecoration: 'none', color: 'var(--nuro-warm-gray)'}}>Security</a>
        </div>
        
        <div className="flex gap-4 items-center hide-on-mobile">
          <Link to="/login" style={{textDecoration: 'none', color: 'var(--nuro-black)', fontSize: '0.875rem', fontWeight: 500}}>Sign in</Link>
          <Link to="/app" className="btn btn-primary" style={{padding: '0.5rem 1rem', fontSize: '0.875rem'}}>Get started →</Link>
        </div>

        {/* MOBILE MENU BUTTON */}
        <button 
          className="show-on-mobile" 
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          style={{background: 'transparent', border: 'none', fontSize: '1.5rem', cursor: 'pointer', display: 'none'}}
        >
          ☰
        </button>
      </div>

      <style>{\`
        @media (max-width: 768px) {
          .hide-on-mobile { display: none !important; }
          .show-on-mobile { display: block !important; }
        }
      \`}</style>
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
    { docs: 'READY', comms: 'READY', time: 'READY', action: 'READY', log: '10:42 Nurotra: Awaiting objective' },
    { docs: 'EXECUTING', comms: 'READY', time: 'READY', action: 'READY', log: '10:43 Docs Worker: Reading submitted documents...' },
    { docs: 'WAITING', comms: 'EXECUTING', time: 'READY', action: 'READY', log: '10:44 Communication Worker: Preparing follow-up...' },
    { docs: 'WAITING', comms: 'WAITING', time: 'READY', action: 'READY', log: '10:45 Nurotra: Approval required for message' }
  ];

  const current = statuses[phase];

  return (
    <section className="section-padding" style={{paddingTop: '10rem', minHeight: '90vh', display: 'flex', alignItems: 'center'}}>
      <div className="bento-grid w-full" style={{alignItems: 'center'}}>
        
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

        {/* Right Column - LARGE Product Visualization */}
        <div className="col-span-7">
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: "easeOut" }}
            className="product-ui"
            style={{minHeight: '500px', boxShadow: '0 20px 60px rgba(0,0,0,0.1)'}}
          >
            <div className="product-ui-header">
              <span>NUROTRA WORKFORCE</span>
              <span style={{color: 'var(--nuro-deep-orange)', display: 'flex', alignItems: 'center', gap: '8px'}}>
                <span className="status-dot dot-active"></span> LIVE
              </span>
            </div>
            <div className="product-ui-body flex flex-col gap-6" style={{background: '#FAFAFA'}}>
              
              {/* Objective Block */}
              <div style={{background: 'var(--nuro-white)', padding: '1.5rem', borderRadius: '8px', border: '1px solid rgba(0,0,0,0.05)'}}>
                <div style={{color: 'var(--nuro-warm-gray)', marginBottom: '0.5rem', fontSize: '0.75rem', fontWeight: 600, letterSpacing: '0.05em'}}>OBJECTIVE</div>
                <div style={{fontSize: '1.125rem', color: 'var(--nuro-black)'}}>Handle incomplete applications and follow up on missing information.</div>
              </div>
              
              <div className="flex gap-6">
                {/* Workers Block */}
                <div style={{flex: 1, background: 'var(--nuro-white)', padding: '1.5rem', borderRadius: '8px', border: '1px solid rgba(0,0,0,0.05)'}}>
                  <div style={{color: 'var(--nuro-warm-gray)', marginBottom: '1.5rem', fontSize: '0.75rem', fontWeight: 600, letterSpacing: '0.05em'}}>WORKFORCE</div>
                  <div className="flex-col gap-4">
                    <div className="flex justify-between items-center" style={{paddingBottom: '0.5rem', borderBottom: '1px solid #f0f0f0'}}>
                      <span style={{fontWeight: 500}}>Docs Worker</span>
                      <span style={{fontSize: '0.75rem', fontWeight: 600, color: current.docs === 'EXECUTING' ? 'var(--nuro-deep-orange)' : 'var(--nuro-warm-gray)'}}>
                        <span className={\`status-dot \${current.docs === 'EXECUTING' ? 'dot-active' : 'dot-ready'}\`}></span>{current.docs}
                      </span>
                    </div>
                    <div className="flex justify-between items-center" style={{paddingBottom: '0.5rem', borderBottom: '1px solid #f0f0f0'}}>
                      <span style={{fontWeight: 500}}>Communication</span>
                      <span style={{fontSize: '0.75rem', fontWeight: 600, color: current.comms === 'EXECUTING' ? 'var(--nuro-deep-orange)' : 'var(--nuro-warm-gray)'}}>
                        <span className={\`status-dot \${current.comms === 'EXECUTING' ? 'dot-active' : 'dot-ready'}\`}></span>{current.comms}
                      </span>
                    </div>
                    <div className="flex justify-between items-center" style={{paddingBottom: '0.5rem', borderBottom: '1px solid #f0f0f0'}}>
                      <span style={{fontWeight: 500}}>Time Worker</span>
                      <span style={{fontSize: '0.75rem', fontWeight: 600, color: 'var(--nuro-warm-gray)'}}>
                        <span className="status-dot dot-ready"></span>READY
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span style={{fontWeight: 500}}>Action Worker</span>
                      <span style={{fontSize: '0.75rem', fontWeight: 600, color: 'var(--nuro-warm-gray)'}}>
                        <span className="status-dot dot-ready"></span>READY
                      </span>
                    </div>
                  </div>
                </div>

                {/* Activity Block */}
                <div style={{flex: 1, background: 'var(--nuro-black)', color: 'var(--nuro-white)', padding: '1.5rem', borderRadius: '8px'}}>
                  <div style={{color: 'rgba(255,255,255,0.5)', marginBottom: '1.5rem', fontSize: '0.75rem', fontWeight: 600, letterSpacing: '0.05em'}}>LIVE ACTIVITY</div>
                  <div className="flex-col gap-4 font-mono text-sm">
                    <motion.div 
                      key={current.log}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      style={{color: 'var(--nuro-light-orange)'}}
                    >
                      {current.log}
                    </motion.div>
                  </div>
                </div>
              </div>

            </div>
          </motion.div>
        </div>

      </div>
    </section>
  );
}`,

  'sections/WorkflowCategories.jsx': `import React from 'react';
export default function WorkflowCategories() {
  return (
    <section className="section-padding flex-col items-center" style={{paddingTop: '2rem', paddingBottom: '6rem'}}>
      <h2 className="heading-large editorial-font mb-16 text-center">Work doesn't stop at the task.</h2>
      
      <div className="bento-grid w-full">
        {['DOCUMENTS', 'COMMUNICATION', 'SCHEDULING', 'ACTIONS'].map((cat, i) => (
          <div key={cat} className="col-span-3 flex-col gap-4">
            <div style={{fontWeight: 600, fontSize: '0.875rem', letterSpacing: '0.05em', color: 'var(--nuro-deep-orange)'}}>{cat}</div>
            <div className="product-ui" style={{height: '120px'}}>
              <div className="product-ui-body" style={{padding: '1rem', color: 'var(--nuro-warm-gray)'}}>
                {cat === 'DOCUMENTS' && 'Extracting details...'}
                {cat === 'COMMUNICATION' && 'Drafting reply...'}
                {cat === 'SCHEDULING' && 'Checking calendar...'}
                {cat === 'ACTIONS' && 'Navigating web...'}
              </div>
            </div>
          </div>
        ))}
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
          <div className="col-span-5 nuro-card dark-card opacity-60 flex flex-col items-center">
            <div className="eyebrow" style={{color: 'var(--nuro-warm-gray)'}}>TRADITIONAL AI</div>
            <div className="story-line mt-8 flex flex-col gap-6 text-sm" style={{borderColor: 'rgba(255,255,255,0.1)'}}>
              <div className="story-node" style={{background: 'rgba(255,255,255,0.2)', borderColor: 'transparent'}}></div>
              <div>You prompt</div>
              <div>Response</div>
              <div>You act</div>
              <div>Prompt again</div>
            </div>
          </div>

          {/* Nurotra */}
          <div className="col-span-7 nuro-card dark-card" style={{border: '1px solid var(--nuro-deep-orange)', display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
            <div className="eyebrow">NUROTRA</div>
            <div className="story-line mt-8 flex flex-col gap-6 text-sm w-full" style={{maxWidth: '300px'}}>
              <div className="story-node"></div>
              <div>Objective</div>
              <div>Understand & Plan</div>
              <div>
                <span style={{color: 'var(--nuro-deep-orange)'}}>Delegate to workers</span>
                <div className="flex gap-2 mt-2">
                  <span style={{background: 'rgba(255,255,255,0.05)', padding: '4px 8px', borderRadius: '4px'}}>Docs</span>
                  <span style={{background: 'rgba(255,255,255,0.05)', padding: '4px 8px', borderRadius: '4px'}}>Comms</span>
                  <span style={{background: 'rgba(255,255,255,0.05)', padding: '4px 8px', borderRadius: '4px'}}>Time</span>
                </div>
              </div>
              <div>Coordinate & Execute</div>
              <div>Complete</div>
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
      <div className="mb-16">
        <h2 className="heading-large editorial-font mb-4">Meet your workforce.</h2>
        <p style={{color: 'var(--nuro-warm-gray)', fontSize: '1.25rem', maxWidth: '600px'}}>Specialized workers designed to handle different parts of real-world workflows.</p>
      </div>

      <div className="bento-grid">
        {/* Docs Worker - Large */}
        <div className="col-span-7 nuro-card flex-col gap-6" style={{background: 'var(--nuro-warm-cream)'}}>
          <div className="product-ui" style={{height: '250px'}}>
             <div className="product-ui-header">DOCUMENT WORKER</div>
             <div className="product-ui-body">
               <div style={{fontWeight: 600, fontSize: '1rem', marginBottom: '1rem'}}>Application_Form.pdf</div>
               <div className="flex-col gap-3" style={{color: 'var(--nuro-black)'}}>
                 <div className="flex items-center gap-2">
                   <span style={{color: 'green'}}>✓</span> Name & Address extracted
                 </div>
                 <div className="flex items-center gap-2" style={{color: 'var(--nuro-deep-orange)'}}>
                   <span>⚠</span> Missing Income Statement
                 </div>
                 <div className="flex items-center gap-2" style={{color: 'var(--nuro-warm-gray)'}}>
                   <span className="status-dot dot-active"></span> Analyzing requirements...
                 </div>
               </div>
             </div>
          </div>
          <div>
            <h3 className="editorial-font" style={{fontSize: '2rem', marginBottom: '0.5rem'}}>Docs Worker</h3>
            <p style={{color: 'var(--nuro-warm-gray)'}}>Understand, extract, and manage document-heavy work.</p>
          </div>
        </div>

        {/* Communication Worker - Medium */}
        <div className="col-span-5 nuro-card flex-col gap-6">
          <div className="product-ui" style={{height: '250px'}}>
             <div className="product-ui-header">COMMUNICATION</div>
             <div className="product-ui-body">
               <div style={{fontSize: '0.75rem', color: 'var(--nuro-warm-gray)', marginBottom: '0.5rem'}}>DRAFT PREPARED</div>
               <div style={{marginBottom: '1rem', lineHeight: 1.5}}>Hi there,<br/>We received your application, but we are missing your income statement. Please upload it so we can proceed.</div>
               <div className="flex gap-2 mt-auto">
                 <span className="btn btn-primary" style={{padding: '0.25rem 0.75rem', fontSize: '0.75rem'}}>Send Message</span>
               </div>
             </div>
          </div>
          <div>
            <h3 className="editorial-font" style={{fontSize: '2rem', marginBottom: '0.5rem'}}>Communication</h3>
            <p style={{color: 'var(--nuro-warm-gray)'}}>Handles inbox workflows, drafts, and follow-ups.</p>
          </div>
        </div>

        {/* Time Worker - Medium */}
        <div className="col-span-6 nuro-card flex-col gap-6">
          <div className="product-ui" style={{height: '200px'}}>
            <div className="product-ui-header">TIME WORKER</div>
            <div className="product-ui-body flex items-center justify-center text-center">
              <div>
                <div style={{fontSize: '2.5rem', fontWeight: 300, marginBottom: '0.5rem'}}>Thu, 10:30 AM</div>
                <div style={{color: 'var(--nuro-deep-orange)', fontWeight: 500}}>Follow-up reminder set</div>
              </div>
            </div>
          </div>
          <div>
            <h3 className="editorial-font" style={{fontSize: '2rem', marginBottom: '0.5rem'}}>Time Worker</h3>
            <p style={{color: 'var(--nuro-warm-gray)'}}>Coordinates tasks, deadlines and schedules around ongoing work.</p>
          </div>
        </div>

        {/* Action Worker - Medium */}
        <div className="col-span-6 nuro-card flex-col gap-6" style={{background: 'var(--nuro-soft-peach)'}}>
          <div className="product-ui" style={{height: '200px'}}>
            <div className="product-ui-header">ACTION WORKER (BROWSER)</div>
            <div className="product-ui-body">
              <div className="flex-col gap-2 font-mono text-sm">
                <div>&gt; Navigating to internal portal...</div>
                <div>&gt; Locating applicant record...</div>
                <div style={{color: 'var(--nuro-deep-orange)'}}>&gt; Updating status to "Pending Info" █</div>
              </div>
            </div>
          </div>
          <div>
            <h3 className="editorial-font" style={{fontSize: '2rem', marginBottom: '0.5rem'}}>Action Worker</h3>
            <p style={{color: 'var(--nuro-warm-gray)'}}>Executes browser and web-based actions as part of a workflow.</p>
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
      
      <div className="nuro-card" style={{maxWidth: '900px', margin: '0 auto', background: 'var(--nuro-warm-cream)', padding: '4rem 2rem'}}>
        <div className="font-mono text-sm flex-col items-center gap-6">
          <div style={{fontWeight: 600, background: 'var(--nuro-white)', padding: '1rem 2rem', borderRadius: '30px', boxShadow: 'var(--shadow-subtle)'}}>OBJECTIVE</div>
          
          <div style={{color: 'var(--nuro-deep-orange)', height: '40px', width: '2px', background: 'var(--nuro-deep-orange)'}}></div>
          
          <div style={{background: 'var(--nuro-black)', color: 'var(--nuro-white)', padding: '1.5rem 3rem', borderRadius: '12px', fontSize: '1rem', fontWeight: 600, border: '1px solid var(--nuro-deep-orange)', boxShadow: 'var(--shadow-hover)'}}>
            NUROTRA ORCHESTRATOR
          </div>
          
          <div className="flex justify-center w-full" style={{position: 'relative', height: '60px'}}>
             <div style={{position: 'absolute', top: 0, left: '20%', right: '20%', height: '2px', background: 'var(--nuro-deep-orange)'}}></div>
             <div style={{position: 'absolute', top: 0, left: '20%', width: '2px', height: '100%', background: 'var(--nuro-deep-orange)'}}></div>
             <div style={{position: 'absolute', top: 0, left: '50%', width: '2px', height: '100%', background: 'var(--nuro-deep-orange)'}}></div>
             <div style={{position: 'absolute', top: 0, right: '20%', width: '2px', height: '100%', background: 'var(--nuro-deep-orange)'}}></div>
          </div>
          
          <div className="flex justify-between w-full" style={{maxWidth: '80%', margin: '0 auto'}}>
             <div style={{background: 'var(--nuro-white)', padding: '1rem', borderRadius: '8px', flex: 1, margin: '0 10px', borderBottom: '3px solid var(--nuro-deep-orange)'}}>DOCS</div>
             <div style={{background: 'var(--nuro-white)', padding: '1rem', borderRadius: '8px', flex: 1, margin: '0 10px', borderBottom: '3px solid var(--nuro-deep-orange)'}}>COMMUNICATION</div>
             <div style={{background: 'var(--nuro-white)', padding: '1rem', borderRadius: '8px', flex: 1, margin: '0 10px', borderBottom: '3px solid var(--nuro-deep-orange)'}}>TIME</div>
          </div>
          
        </div>
      </div>
    </section>
  );
}`,

  'sections/WorkflowDemo.jsx': `import React from 'react';
export default function WorkflowDemo() {
  return (
    <section className="dark-section" style={{padding: '8rem 0'}}>
      <div className="section-padding">
        <h2 className="heading-large editorial-font mb-4">From objective to completed work.</h2>
        <p style={{color: 'var(--nuro-warm-gray)', fontSize: '1.25rem', marginBottom: '4rem'}}>Watch how Nurotra handles an entire workflow autonomously.</p>
        
        <div className="bento-grid">
           <div className="col-span-12 product-ui" style={{height: '600px', background: 'var(--nuro-black)'}}>
              <div className="product-ui-header" style={{background: '#222', color: '#888', borderBottom: '1px solid #333'}}>
                 <span>WORKFLOW EXECUTION CANVAS</span>
              </div>
              <div className="product-ui-body flex items-center justify-center">
                 <div style={{color: 'var(--nuro-warm-gray)'}}>[ Interactive Workflow Execution Animation would play here ]</div>
              </div>
           </div>
        </div>
      </div>
    </section>
  );
}`,

  'sections/HowItWorks.jsx': `import React from 'react';
export default function HowItWorks() {
  return (
    <section id="how-it-works" className="section-padding">
      <div className="bento-grid">
         <div className="col-span-5">
            <h2 className="heading-large editorial-font mb-8">How Nurotra works</h2>
            <div className="flex-col gap-8">
               <div className="opacity-50">
                 <h4 style={{fontSize: '1.25rem', fontWeight: 600, marginBottom: '0.5rem'}}>01 Understand & Plan</h4>
                 <p>Nurotra analyzes the objective and creates a step-by-step execution plan.</p>
               </div>
               <div>
                 <h4 style={{fontSize: '1.25rem', fontWeight: 600, marginBottom: '0.5rem', color: 'var(--nuro-deep-orange)'}}>02 Delegate & Execute</h4>
                 <p>The orchestrator assigns tasks to the specialized workforce and begins execution.</p>
               </div>
               <div className="opacity-50">
                 <h4 style={{fontSize: '1.25rem', fontWeight: 600, marginBottom: '0.5rem'}}>03 Coordinate & Complete</h4>
                 <p>Workers communicate with each other until the workflow is fully resolved.</p>
               </div>
            </div>
         </div>
         <div className="col-span-7">
            <div className="product-ui" style={{height: '100%', minHeight: '400px'}}>
               <div className="product-ui-header">EXECUTION PLAN</div>
               <div className="product-ui-body font-mono text-sm">
                  <div style={{marginBottom: '1rem', color: 'var(--nuro-warm-gray)'}}>✓ Plan generated</div>
                  <div style={{marginBottom: '1rem', color: 'var(--nuro-deep-orange)'}}>→ Delegating document extraction to Docs Worker</div>
                  <div style={{marginBottom: '1rem', color: 'var(--nuro-warm-gray)'}}>○ Awaiting result to trigger Communication Worker</div>
               </div>
            </div>
         </div>
      </div>
    </section>
  );
}`,

  'sections/HumanControl.jsx': `import React from 'react';
export default function HumanControl() {
  return (
    <section className="section-padding text-center">
      <h2 className="heading-large editorial-font mb-4">Autonomous doesn't mean uncontrolled.</h2>
      <p style={{color: 'var(--nuro-warm-gray)', fontSize: '1.25rem', marginBottom: '4rem'}}>Nurotra pauses and asks for your approval when making critical decisions.</p>
      
      <div className="nuro-card text-left mx-auto" style={{maxWidth: '600px', border: '2px solid var(--nuro-deep-orange)'}}>
         <div className="eyebrow" style={{color: 'var(--nuro-deep-orange)', marginBottom: '1.5rem'}}>ACTION REQUIRES YOUR APPROVAL</div>
         <h3 style={{fontSize: '1.5rem', marginBottom: '1.5rem'}}>Send follow-up to applicant?</h3>
         <div style={{background: 'var(--nuro-cream)', padding: '1.5rem', borderRadius: '8px', marginBottom: '2rem'}}>
            <div style={{fontSize: '0.875rem', color: 'var(--nuro-warm-gray)', marginBottom: '0.5rem'}}>TO: applicant@example.com</div>
            <div style={{lineHeight: 1.6}}>We received your application, but we are missing your income document. Please provide it.</div>
         </div>
         <div className="flex gap-4">
            <button className="btn btn-secondary" style={{flex: 1}}>Review Draft</button>
            <button className="btn btn-primary" style={{flex: 1, background: 'var(--nuro-deep-orange)'}}>Approve & Send</button>
         </div>
      </div>
    </section>
  );
}`,

  'sections/UseCases.jsx': `import React from 'react';
export default function UseCases() {
  return (
    <section className="section-padding">
      <h2 className="heading-large editorial-font mb-16 text-center">Built around the work that keeps repeating.</h2>
      <div className="bento-grid">
         <div className="col-span-4 nuro-card">
            <h3 style={{fontSize: '1.25rem', fontWeight: 600, marginBottom: '1rem'}}>Document-heavy workflows</h3>
            <p style={{color: 'var(--nuro-warm-gray)'}}>Extracting, validating, and comparing information across hundreds of PDFs and forms.</p>
         </div>
         <div className="col-span-4 nuro-card">
            <h3 style={{fontSize: '1.25rem', fontWeight: 600, marginBottom: '1rem'}}>Recurring communication</h3>
            <p style={{color: 'var(--nuro-warm-gray)'}}>Following up on missing information, coordinating schedules, and managing shared inboxes.</p>
         </div>
         <div className="col-span-4 nuro-card">
            <h3 style={{fontSize: '1.25rem', fontWeight: 600, marginBottom: '1rem'}}>Browser-based actions</h3>
            <p style={{color: 'var(--nuro-warm-gray)'}}>Navigating internal portals, updating CRM statuses, and filing records across web apps.</p>
         </div>
      </div>
    </section>
  );
}`,

  'sections/SecuritySection.jsx': `import React from 'react';
export default function SecuritySection() {
  return (
    <section id="security" className="dark-section" style={{padding: '8rem 0'}}>
      <div className="section-padding bento-grid items-center">
         <div className="col-span-6 flex-col gap-6">
            <h2 className="heading-large editorial-font">Your workforce.<br/>Your permissions.<br/>Your control.</h2>
            <p style={{color: 'var(--nuro-warm-gray)', fontSize: '1.25rem'}}>You dictate exactly what each worker is allowed to do, read, and execute.</p>
         </div>
         <div className="col-span-6">
            <div className="product-ui dark-card" style={{border: '1px solid rgba(255,255,255,0.1)', background: '#111'}}>
               <div className="product-ui-header" style={{background: '#1a1a1a', borderBottom: '1px solid #333'}}>WORKFORCE ACCESS PERMISSIONS</div>
               <div className="product-ui-body flex-col gap-6">
                  <div className="flex justify-between items-center pb-4 border-b border-gray-800">
                     <span>Documents & Files</span>
                     <span style={{color: 'green'}}>● Allowed</span>
                  </div>
                  <div className="flex justify-between items-center pb-4 border-b border-gray-800">
                     <span>Email Communication</span>
                     <span style={{color: 'green'}}>● Allowed</span>
                  </div>
                  <div className="flex justify-between items-center">
                     <span>External Web Actions</span>
                     <span style={{color: 'var(--nuro-light-orange)'}}>● Approval required</span>
                  </div>
               </div>
            </div>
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
      <div className="flex justify-center gap-4 mt-8">
        <Link to="/app" className="btn btn-primary" style={{fontSize: '1.125rem', padding: '1rem 3rem'}}>Get started →</Link>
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
          <a href="#" style={{color: 'inherit', textDecoration: 'none'}}>Product</a>
          <a href="#" style={{color: 'inherit', textDecoration: 'none'}}>Security</a>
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
  console.log('Created V4:', fullPath);
});
