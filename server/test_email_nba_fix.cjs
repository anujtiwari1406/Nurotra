const assert = require('assert');
const nbaService = require('./services/nbaService');

async function runTests() {
    console.log('Testing Email NBA and Drafting Fixes...\n');

    // Test 1: NBA suggestions for academic lecture prep when NO draft has occurred
    const recsInitial = await nbaService.generateNBA(null, 'academic_lecture_prep', {
        topic: 'Microservices Architecture',
        missionPrompt: 'Create a presentation on Microservices Architecture'
    });
    console.log('Test 1 (Initial NBA recommendations):', recsInitial.map(r => r.label));
    assert(recsInitial.length >= 2, 'Should provide at least 2 recommendations');
    const hasEmailOption = recsInitial.some(r => r.action === 'draft_student_email');
    assert(hasEmailOption, 'Should offer Draft Student Announcement Email after lecture presentation');
    console.log('✓ Test 1 passed: NBA provides Draft Student Announcement Email after presentation creation');

    // Test 2: NBA suggestions AFTER user clicked Draft Student Announcement Email
    const recsAfterEmailDraft = await nbaService.generateNBA(null, 'academic_lecture_prep', {
        topic: 'Microservices Architecture',
        missionPrompt: 'Draft an email announcement to students outlining the key takeaways and homework from this Microservices Architecture lecture.',
        hasDraft: true
    });
    console.log('Test 2 (Post-Draft NBA recommendations):', recsAfterEmailDraft.map(r => r.label));
    const repeatsEmailDraft = recsAfterEmailDraft.some(r => r.action === 'draft_student_email' || r.label.includes('Draft Student Announcement Email'));
    assert(!repeatsEmailDraft, 'Should NOT repeat Draft Student Announcement Email after drafting');
    assert(recsAfterEmailDraft.some(r => r.action === 'generate_quiz' || r.action === 'schedule_review_session'), 'Should offer Quiz or Q&A Session');
    console.log('✓ Test 2 passed: NBA does NOT duplicate email draft suggestion after email mission');

    // Test 3: NBA suggestions for stakeholder communication
    const recsStakeholder = await nbaService.generateNBA(null, 'stakeholder_communication', {
        topic: 'Q4 Engineering Milestone',
        missionPrompt: 'Draft an executive summary email of this weekly report to be dispatched to leadership.',
        hasDraft: true
    });
    console.log('Test 3 (Stakeholder Communication NBA):', recsStakeholder.map(r => r.label));
    assert(recsStakeholder.length >= 1, 'Should provide relevant follow-up actions');
    assert(recsStakeholder[0].promptSuggestion.includes('Q4 Engineering Milestone'), 'Should interpolate real topic');
    console.log('✓ Test 3 passed: Stakeholder communication NBA interpolates topic and does not hallucinate');

    console.log('\nAll 3 targeted NBA tests passed successfully!');
}

runTests().catch(err => {
    console.error('Test failed:', err);
    process.exit(1);
});
