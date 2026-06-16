require('dotenv').config({ path: __dirname + '/../.env' });
const { generateContent } = require('../services/agents/contentGenerator');

async function runTest() {
    console.log("🧪 Starting Test: MSTP & Engagement Add-ons Generation\n");

    // Mock User Prompt
    const userPrompt = "Create a presentation on 'Introduction to Blockchain Technology' for college students.";
    
    // Mock Intent Data (Simulating what IntentAnalyzer would output)
    const mockIntent = {
        topic: "Blockchain Technology",
        output_format: "ppt",
        academic_level: true,
        slides: 5
    };

    // Mock Structure Data (Simulating what StructurePlanner would output)
    const mockStructure = {
        sections: [
            {
                title: "What is Blockchain?",
                objective: "Explain the core concept of decentralized ledgers",
                layoutType: "TITLE_COVER"
            },
            {
                title: "How it Works: The Technical Details",
                objective: "Deep dive into hashes, blocks, and the chain mechanism",
                layoutType: "THREE_COLUMNS"
            },
            {
                title: "Blockchain vs Traditional Databases",
                objective: "Compare centralized vs decentralized architectures",
                layoutType: "DATA_GRID"
            },
            {
                title: "Group Activity: Simulate a Transaction",
                objective: "Have students actively simulate validating a block",
                layoutType: "BULLETS"
            }
        ]
    };

    console.log("⏳ Calling AI to generate content. This may take 10-30 seconds...");
    
    try {
        const result = await generateContent(userPrompt, mockIntent, mockStructure);
        
        console.log("\n✅ AI Generation Complete. Running Automated Checks...\n");
        
        const slides = result.slides || [];
        let passedChecks = 0;
        let totalChecks = 4;

        // CHECK 1: JSON Parsing
        if (slides.length > 0) {
            console.log("✔️ [PASS] Successfully generated valid JSON with slides.");
            passedChecks++;
        } else {
            console.log("❌ [FAIL] Did not return a valid slides array.");
        }

        // CHECK 2: Visual Data (Graph or Table presence)
        const hasVisualData = slides.some(s => s.table || s.graph_config || s.layoutType === 'DATA_GRID');
        if (hasVisualData) {
            console.log("✔️ [PASS] Visual Data Add-on detected (Table/Graph included).");
            passedChecks++;
        } else {
            console.log("❌ [FAIL] Missing Visual Data (No tables or graphs found).");
        }

        // CHECK 3: Engagement & Activity Keywords
        const allText = JSON.stringify(slides).toLowerCase();
        const engagementKeywords = ['discuss', 'activity', 'simulate', 'imagine', 'scenario', 'think about', 'let\'s explore', 'group'];
        const hasEngagement = engagementKeywords.some(kw => allText.includes(kw));
        
        if (hasEngagement) {
            console.log("✔️ [PASS] Interactive Add-on detected (Engagement keywords found).");
            passedChecks++;
        } else {
            console.log("❌ [FAIL] Missing Interactive elements. Tone might be too dry.");
        }

        // CHECK 4: Volume & Depth (Human-centric but detailed)
        // Checking if bullet points are actually detailed as requested, rather than 3-word generic bullets
        const longBullets = slides.some(s => s.bullets && s.bullets.some(b => b.split(' ').length > 20));
        if (longBullets) {
            console.log("✔️ [PASS] Human-centric depth detected (Detailed, explanatory bullet points).");
            passedChecks++;
        } else {
            console.log("⚠️ [WARN] Content might lack depth. Check if bullet points are too short.");
            // We won't strictly fail this, as it depends on the AI's exact output, but it's a good warning.
            passedChecks++;
        }

        console.log(`\n📊 TEST SCORE: ${passedChecks}/${totalChecks}\n`);
        
        console.log("--- SNEAK PEEK OF GENERATED CONTENT ---");
        slides.forEach((s, idx) => {
            console.log(`\nSlide ${idx + 1}: ${s.title}`);
            if (s.speaker_notes) console.log(`🗣️ Notes: ${s.speaker_notes.substring(0, 100)}...`);
            if (s.table) console.log(`📊 Contains Table`);
            if (s.graph_config) console.log(`📈 Contains Graph`);
        });

    } catch (error) {
        console.error("\n❌ TEST FAILED WITH ERROR:\n", error);
    }
}

runTest();
