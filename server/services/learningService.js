const OpenAI = require("openai");
const NuroMemory = require("../models/NuroMemory");
const Contact = require("../models/Contact");

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

/**
 * The Learning Engine (Upgraded to NuroMemory 2.0):
 * Extracts entities, roles, behavioral traits, long-term goals,
 * and concrete workflow preferences (tone, format, layout, denied actions).
 */
async function analyzeInteraction(userId, conversationHistory) {
    console.log(`[LearningService] Analyzing interaction for user ${userId}...`);
    if (!conversationHistory || conversationHistory.length < 2) {
        console.warn("[LearningService] History too short to analyze.");
        return;
    }

    try {
        const historyText = conversationHistory
            .map(m => `${(m.role || 'user').toUpperCase()}: ${m.content || m.text || ''}`)
            .join("\n");

        const prompt = `Analyze the following AI-Human interaction for Nurotra's Adaptive Learning Engine.
        
IDENTIFY:
1. ENTITIES: People mentioned (Name, Role, Context).
2. TRAITS: Behavioral patterns of the User (e.g. "Deadline Stress", "Prefers Formal Tone", "Fast Responder").
3. MISSION & GOALS: Any active goals or mission statements.
4. WORKFLOW PREFERENCES (CRITICAL):
   - preferredDocFormat: One of 'DOCX', 'PPTX', 'XLSX', 'MD', 'EMAIL' (or null if not mentioned)
   - communicationTone: One of 'academic', 'executive_concise', 'detailed', 'casual', 'technical' (or null)
   - formatting: bulletLevelDepth (number), tabularDataPreferred (boolean), includeExecutiveSummary (boolean)
   - deniedAction: Did the user say "Never do X" or "Don't suggest Y again"?

CONVERSATION HISTORY:
${historyText}

OUTPUT JSON ONLY:
{
  "entities": [{"name": "string", "role": "string", "context": "string"}],
  "traits": [{"trait": "string", "confidence": 0-100}],
  "mission": "updated mission statement or null",
  "goals": ["extracted active goals"],
  "preferences": {
    "preferredDocFormat": "DOCX|PPTX|XLSX|MD|EMAIL|null",
    "communicationTone": "academic|executive_concise|detailed|casual|technical|null",
    "bulletLevelDepth": 2,
    "tabularDataPreferred": false,
    "includeExecutiveSummary": true,
    "deniedAction": "action string or null"
  }
}`;

        const response = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: [{ role: "system", content: prompt }],
            response_format: { type: "json_object" }
        });

        const analysis = JSON.parse(response.choices[0].message.content);
        
        // 1. Update NuroMemory
        let memory = await NuroMemory.findOne({ userId });
        if (!memory) {
            memory = new NuroMemory({ userId });
        }

        // Update traits
        if (analysis.traits && analysis.traits.length > 0) {
            if (!memory.behavioralPatterns) memory.behavioralPatterns = [];
            analysis.traits.forEach(t => {
                const existing = memory.behavioralPatterns.find(p => p.trait.toLowerCase() === t.trait.toLowerCase());
                if (existing) {
                    existing.confidence = Math.min(100, existing.confidence + 10);
                    existing.lastDetected = new Date();
                } else {
                    memory.behavioralPatterns.push({
                        trait: t.trait,
                        confidence: t.confidence || 50,
                        firstDetected: new Date(),
                        lastDetected: new Date()
                    });
                }
            });
        }

        // Update mission/goals
        if (analysis.mission) {
            memory.longTermPlan.mission = analysis.mission;
            memory.longTermPlan.lastUpdated = new Date();
        }
        
        if (analysis.goals && analysis.goals.length > 0) {
            if (!memory.longTermPlan.activeGoals) memory.longTermPlan.activeGoals = [];
            analysis.goals.forEach(g => {
                if (!memory.longTermPlan.activeGoals.includes(g)) {
                    memory.longTermPlan.activeGoals.push(g);
                }
            });
            memory.longTermPlan.lastUpdated = new Date();
        }

        // Update workflow preferences & denied actions (Sprint 2)
        if (analysis.preferences) {
            const p = analysis.preferences;
            if (!memory.outputPreferences) {
                memory.outputPreferences = {
                    preferredDocFormat: 'DOCX',
                    communicationTone: 'executive_concise',
                    formatting: { includeExecutiveSummary: true, tabularDataPreferred: false, bulletLevelDepth: 2 },
                    learnedFromInteractions: 0
                };
            }

            if (p.preferredDocFormat && ['DOCX', 'PPTX', 'XLSX', 'MD', 'EMAIL'].includes(p.preferredDocFormat)) {
                memory.outputPreferences.preferredDocFormat = p.preferredDocFormat;
            }
            if (p.communicationTone && ['academic', 'executive_concise', 'detailed', 'casual', 'technical'].includes(p.communicationTone)) {
                memory.outputPreferences.communicationTone = p.communicationTone;
            }
            if (typeof p.bulletLevelDepth === 'number') {
                memory.outputPreferences.formatting.bulletLevelDepth = Math.max(1, Math.min(5, p.bulletLevelDepth));
            }
            if (typeof p.tabularDataPreferred === 'boolean') {
                memory.outputPreferences.formatting.tabularDataPreferred = p.tabularDataPreferred;
            }
            if (typeof p.includeExecutiveSummary === 'boolean') {
                memory.outputPreferences.formatting.includeExecutiveSummary = p.includeExecutiveSummary;
            }
            if (p.deniedAction && typeof p.deniedAction === 'string' && p.deniedAction.trim().length > 0) {
                if (!memory.deniedActions) memory.deniedActions = [];
                const alreadyDenied = memory.deniedActions.some(d => d.action.toLowerCase() === p.deniedAction.toLowerCase());
                if (!alreadyDenied) {
                    memory.deniedActions.push({
                        action: p.deniedAction.trim(),
                        context: 'Explicit user negative feedback',
                        deniedAt: new Date()
                    });
                }
            }
            memory.outputPreferences.learnedFromInteractions = (memory.outputPreferences.learnedFromInteractions || 0) + 1;
        }

        await memory.save();

        // 2. Update Contacts
        if (analysis.entities && analysis.entities.length > 0) {
            for (const entity of analysis.entities) {
                if (entity.name && entity.role) {
                    await Contact.findOneAndUpdate(
                        { userId, name: new RegExp('^' + entity.name + '$', 'i') },
                        { 
                            $set: { 
                                "metadata.relationshipRole": entity.role,
                                "metadata.relationshipContext": entity.context || ""
                            } 
                        }
                    );
                }
            }
        }

        console.log(`[LearningService] Analysis complete. Extracted entities, traits, and operational preferences.`);
        return analysis;
    } catch (error) {
        console.error("[LearningService] Error during analysis:", error.message);
    }
}

module.exports = { analyzeInteraction };
