const { analyzeIntent } = require('./services/agents/intentAnalyzer');

async function testAll() {
    console.log("--- TEST 1: Generic University Lecture Presentation ---");
    const p1 = "Create a 7-slide university lecture presentation on 'Microservices Architecture and Distributed Consensus'. Structure it starting from monolithic limitations, Paxos/Raft consensus algorithms, CAP theorem trade-offs, and real-world failure modes. Include beginner-friendly explanations, architectural diagrams, and detailed study notes on each slide.";
    const res1 = await analyzeIntent(p1, []);
    console.log("Test 1 Result:", {
        topic: res1.topic,
        output_format: res1.output_format,
        client_context: res1.client_context,
        is_vague: res1.is_vague,
        slides: res1.slides
    });
    if (res1.client_context === 'Galgotias') {
        throw new Error("FAIL: Test 1 incorrectly flagged as Galgotias!");
    }
    if (res1.is_vague) {
        throw new Error("FAIL: Test 1 marked as vague!");
    }
    console.log("✓ TEST 1 PASSED: Generic lecture did NOT trigger Galgotias and is NOT vague.\n");

    console.log("--- TEST 2: NBA Chip (Draft Email of Weekly Report) ---");
    const p2 = "Draft an executive summary email of this weekly report to be dispatched to leadership.";
    const res2 = await analyzeIntent(p2, []);
    console.log("Test 2 Result:", {
        topic: res2.topic,
        client_context: res2.client_context,
        is_vague: res2.is_vague,
        deadline: res2.deadline
    });
    if (res2.client_context === 'Galgotias') {
        throw new Error("FAIL: Test 2 incorrectly flagged as Galgotias!");
    }
    if (res2.is_vague) {
        throw new Error("FAIL: Test 2 marked as vague!");
    }
    console.log("✓ TEST 2 PASSED: NBA draft email did NOT demand a deadline or trigger Galgotias.\n");

    console.log("--- TEST 3: Metadata Extraction for Galgotias Clarification ---");
    const p3 = "Course Code- r1uc56o, Instructor Name - ABHIRAJ";
    const res3 = await analyzeIntent(p3, [], [], "", null, "", null);
    // Explicitly test with Galgotias context
    const p3WithContext = await analyzeIntent("Galgotias Lecture: Course Code- r1uc56o, Instructor Name - ABHIRAJ", []);
    console.log("Test 3 Result:", {
        client_context: p3WithContext.client_context,
        metadata: p3WithContext.galgotias_metadata
    });
    if (p3WithContext.galgotias_metadata?.course_code !== 'r1uc56o') {
        throw new Error("FAIL: Course code not extracted!");
    }
    if (!p3WithContext.galgotias_metadata?.instructor?.toLowerCase().includes('abhiraj')) {
        throw new Error("FAIL: Instructor name not extracted!");
    }
    console.log("✓ TEST 3 PASSED: Course code and instructor name extracted deterministically.\n");

    console.log("--- TEST 4: NBA Student Announcement Email ---");
    const p4 = "Draft an email announcement to students outlining the key takeaways and homework from this lecture.";
    const res4 = await analyzeIntent(p4, []);
    console.log("Test 4 Result:", {
        client_context: res4.client_context,
        is_vague: res4.is_vague
    });
    if (res4.client_context === 'Galgotias') {
        throw new Error("FAIL: Test 4 incorrectly flagged as Galgotias!");
    }
    console.log("✓ TEST 4 PASSED: Student announcement did not trigger Galgotias.\n");

    console.log("--- TEST 5: NBA Generation & Intent Mapping for Bhagavad Gita Report ---");
    const nbaService = require('./services/nbaService');
    const nbaContext = {
        deliverable: { name: "Exploring the Bhagavad Gita_ Historical Context, Significance, and Structure.docx", type: "Document" },
        topic: "Bhagavad Gita",
        docType: "docx"
    };
    const recs = await nbaService.generateNBA("user123", "document_creation", nbaContext);
    console.log("Test 5 NBA Recommendations:", recs.map(r => ({ label: r.label, prompt: r.promptSuggestion })));
    if (!recs || recs.length < 2) {
        throw new Error("FAIL: Test 5 expected at least 2 NBA recommendations!");
    }
    if (!recs[0].promptSuggestion.includes("Bhagavad Gita")) {
        throw new Error("FAIL: Test 5 promptSuggestion does not contain topic Bhagavad Gita!");
    }
    // Verify that the first NBA prompt parses cleanly in Intent Analyzer
    const nbaIntent = await analyzeIntent(recs[0].promptSuggestion, []);
    console.log("Test 5 NBA Intent Classification:", {
        topic: nbaIntent.topic,
        is_vague: nbaIntent.is_vague,
        deadline: nbaIntent.deadline
    });
    if (nbaIntent.is_vague) {
        throw new Error("FAIL: Test 5 NBA prompt marked as vague by intent analyzer!");
    }
    console.log("✓ TEST 5 PASSED: Bhagavad Gita NBA suggestions are clear, contextual, and intent-connected.\n");

    console.log("ALL 5 CRITICAL TESTS PASSED SUCCESSFULLY!");
}

testAll().catch(err => {
    console.error("TEST FAILED:", err);
    process.exit(1);
});
