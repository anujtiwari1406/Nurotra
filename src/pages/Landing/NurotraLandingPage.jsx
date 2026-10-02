import React from 'react';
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
        <div id="product"><PromptVsWorkforce /></div>
        <div id="workers"><WorkerBento /></div>
        <OrchestrationSection />
        <WorkflowDemo />
        <HowItWorks />
        <HumanControl />
        <UseCases />
        <div id="security"><SecuritySection /></div>
        <FinalCTASection />
      </main>
      <LandingFooter />
    </div>
  );
}
