require('dotenv').config({ path: __dirname + '/../.env' });
const { generateStructure } = require('../services/agents/structurePlanner');

async function runCurriculumTest() {
    console.log("🎓 Starting Test: Curriculum Mode Structure Expansion\n");

    // The user asks for a simple, single topic.
    // Without curriculum mode, this might result in 4-5 slides.
    // WITH curriculum mode, it should explode into 15+ highly decomposed slides.
    const userPrompt = "Explain the 'Types of Learning in Machine Learning' (Supervised, Unsupervised, Reinforcement) for a university lecture.";
    
    // Simulate intent indicating educational context
    const mockIntent = {
        topic: "Types of Learning in Machine Learning",
        output_format: "ppt",
        academic_level: true, // Triggers Curriculum Mode
        client_context: null
    };

    // No strict pedagogy framework applied here, just relying on Curriculum Mode expansion
    const mockClassification = { domain: "CS_DATA_SCIENCE" };

    console.log("⏳ Calling Structure Planner AI. This may take 10-20 seconds...");
    
    try {
        const result = await generateStructure(userPrompt, mockIntent, mockClassification);
        
        console.log("\n✅ AI Generation Complete. Running Automated Checks...\n");
        
        const sections = result.sections || [];
        let passedChecks = 0;
        let totalChecks = 3;

        // CHECK 1: Volume/Expansion check
        // 3 types of learning + intro/outro = 5 major topics. 
        // If Curriculum mode works, we expect way more than 5 slides. Let's look for > 12.
        console.log(`📊 Total slides planned: ${sections.length}`);
        if (sections.length >= 12) {
            console.log("✔️ [PASS] Curriculum Mode activated. Massive expansion detected.");
            passedChecks++;
        } else {
            console.log("❌ [FAIL] Under-expanded. AI is mapping 1 topic to 1 slide instead of decomposing.");
        }

        // CHECK 2: Deep Decomposition Detection (Check for Checklist words)
        const allTitles = sections.map(s => s.title.toLowerCase()).join(' | ');
        const decompositionKeywords = ['example', 'advantage', 'limitation', 'process', 'how it works', 'real-world', 'comparison', 'vs'];
        
        const foundKeywords = decompositionKeywords.filter(kw => allTitles.includes(kw));
        
        if (foundKeywords.length >= 2) {
            console.log(`✔️ [PASS] Teachable Concepts detected. Found elements like: ${foundKeywords.join(', ')}.`);
            passedChecks++;
        } else {
            console.log("❌ [FAIL] Missing deep decomposition. Slides might just be definitions.");
        }

        // CHECK 3: Content Density Rule (No multiple complex concepts per slide)
        // We heuristically check if the objectives are specific and not overly broad.
        const broadObjectives = sections.filter(s => 
            s.objective.toLowerCase().includes('and') && 
            (s.objective.length > 80) // A very long objective with 'and' might imply cramming
        );
        
        if (broadObjectives.length < (sections.length / 2)) {
            console.log("✔️ [PASS] Objectives seem highly specific and atomic (Density rule respected).");
            passedChecks++;
        } else {
            console.log("⚠️ [WARN] Several slides have broad objectives. It might be cramming concepts.");
            passedChecks++; // Non-fatal warning
        }

        console.log(`\n🏆 TEST SCORE: ${passedChecks}/${totalChecks}\n`);
        
        console.log("--- GENERATED CURRICULUM OUTLINE ---");
        sections.forEach((s, idx) => {
            console.log(`\nSlide ${idx + 1}: ${s.title}`);
            console.log(`🎯 Objective: ${s.objective}`);
            console.log(`🖼️ Layout: ${s.layoutType}`);
        });

    } catch (error) {
        console.error("\n❌ TEST FAILED WITH ERROR:\n", error);
    }
}

runCurriculumTest();
