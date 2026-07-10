require('dotenv').config();
const imageService = require('./services/imageService');

const runTests = async () => {
    console.log("==========================================");
    console.log("🚀 STARTING IMAGE SERVICE TESTS");
    console.log("==========================================\n");

    const testQueries = [
        {
            name: "Academic Diagram Test",
            query: "Binary Search Tree algorithm diagram",
            expectedType: "diagram (Google/Wikimedia)"
        },
        {
            name: "Realistic Photo Test",
            query: "Modern computer science student studying",
            expectedType: "photo (Unsplash)"
        },
        {
            name: "Software Architecture Test",
            query: "Microservices architecture cloud",
            expectedType: "diagram (Google/Wikimedia)"
        }
    ];

    for (const test of testQueries) {
        console.log(`\n🧪 Testing: ${test.name}`);
        console.log(`🔍 Query: "${test.query}"`);
        console.log(`⏳ Expected behavior: Should prioritize ${test.expectedType}`);
        
        try {
            console.time("⏱️  Fetch time");
            const result = await imageService.getIntelligentImage(test.query);
            console.timeEnd("⏱️  Fetch time");

            if (result) {
                console.log(`✅ SUCCESS! Found an image.`);
                console.log(`   📌 Provider:    ${result.provider}`);
                console.log(`   🔗 Image URL:   ${result.url}`);
                console.log(`   📜 Source Page: ${result.sourcePage}`);
                console.log(`   ⚖️  License:     ${result.license}`);
            } else {
                console.log(`❌ FAILED! No image found from any provider.`);
            }
        } catch (error) {
            console.error(`❌ ERROR during fetch:`, error.message);
        }
        console.log("------------------------------------------");
    }

    console.log("\n🏁 TESTS COMPLETED!");
};

runTests();
