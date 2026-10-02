import React from 'react';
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
}