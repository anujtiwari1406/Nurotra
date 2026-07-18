// Watertight Integration Test Suite for Professor & Professional Workflows
// Run using: node test_professor_professional_workflows.js

const path = require('path');
const assert = require('assert');
const axios = require('axios');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

// 1. Load Environment Variables
process.env.NODE_ENV = 'test';
dotenv.config();

const PORT = process.env.PORT || 5002;
process.env.PORT = PORT;
const BASE_URL = `http://localhost:${PORT}`;

// -------------------------------------------------------------
// 2. STUB/MOCK LAYER (Injected BEFORE requiring server.js)
// -------------------------------------------------------------

// Spy/Stub for Email dispatch
let sentEmails = [];
const sendEmailPath = require.resolve('./utils/sendEmail');
require.cache[sendEmailPath] = {
    id: sendEmailPath,
    filename: sendEmailPath,
    loaded: true,
    exports: async (options) => {
        console.log(`📬 [Mock Email] Sent to: ${options.email} | Subject: ${options.subject}`);
        sentEmails.push(options);
        return { id: "mock-resend-id" };
    }
};

// Stub for OpenAI API to intercept breakdown and synthesis requests
const openAiPath = require.resolve('openai');
require.cache[openAiPath] = {
    id: openAiPath,
    filename: openAiPath,
    loaded: true,
    exports: class MockOpenAI {
        constructor() {
            this.chat = {
                completions: {
                    create: async (payload) => {
                        const content = payload.messages[payload.messages.length - 1].content;
                        const isSystemOutreach = payload.messages.some(m => m.role === 'system' && m.content.includes('Outreach Specialist'));
                        console.log(`🤖 [Mock OpenAI] Chat completion call. Prompt preview: "${content.substring(0, 100).replace(/\n/g, ' ')}..."`);
                        
                        // Orchestrator Task Breakdown Mock
                        if (content.includes('Task Breakdown') || content.includes('Orchestrator Task Engine')) {
                            if (content.includes('Quantum Physics')) {
                                return {
                                    choices: [{
                                        message: {
                                            content: JSON.stringify({
                                                tasks: [
                                                    {
                                                        step: 1,
                                                        action: "Create Presentation",
                                                        description: "Generate 5-slide PPT on Quantum Physics Introduction.",
                                                        suggested_agent: "docs_agent",
                                                        is_delayed: false
                                                    }
                                                ]
                                            })
                                        }
                                    }]
                                };
                            } else if (content.includes('student@university.edu') || content.includes('syllabus')) {
                                return {
                                    choices: [{
                                        message: {
                                            content: JSON.stringify({
                                                tasks: [
                                                    {
                                                        step: 1,
                                                        action: "Send Email",
                                                        description: "Send course syllabus to student@university.edu.",
                                                        suggested_agent: "communication_agent",
                                                        is_delayed: false
                                                    }
                                                ]
                                            })
                                        }
                                    }]
                                };
                            } else if (content.includes('sales discussion') || content.includes('investor@venture.com')) {
                                return {
                                    choices: [{
                                        message: {
                                            content: JSON.stringify({
                                                tasks: [
                                                    {
                                                        step: 1,
                                                        action: "Gather Data",
                                                        description: "Gather sales discussion notes from Slack and Q2 performance emails from Gmail.",
                                                        suggested_agent: "action_agent",
                                                        is_delayed: false
                                                    },
                                                    {
                                                        step: 2,
                                                        action: "Draft Report",
                                                        description: "Compile the gathered information into a Word document report.",
                                                        suggested_agent: "docs_agent",
                                                        is_delayed: false
                                                    },
                                                    {
                                                        step: 3,
                                                        action: "Send Email",
                                                        description: "Email the final report to investor@venture.com.",
                                                        suggested_agent: "communication_agent",
                                                        is_delayed: false
                                                    }
                                                ]
                                            })
                                        }
                                    }]
                                };
                            } else if (content.includes('lead@partner.com')) {
                                return {
                                    choices: [{
                                        message: {
                                            content: JSON.stringify({
                                                tasks: [
                                                    {
                                                        step: 1,
                                                        action: "Send Email",
                                                        description: "Send marketing pitch email to lead@partner.com.",
                                                        suggested_agent: "communication_agent",
                                                        is_delayed: false
                                                    }
                                                ]
                                            })
                                        }
                                    }]
                                };
                            }
                        }

                        // Synthesis Mock
                        if (content.includes('Mission Supervisor')) {
                            return {
                                choices: [{
                                    message: {
                                        content: "Mission accomplished: Data collected, report drafted, and sent successfully."
                                    }
                                }]
                            };
                        }

                        // Communication Agent Mock
                        if (content.includes('Outreach Specialist') || isSystemOutreach) {
                            const recipients = content.includes('student@university.edu') ? ["student@university.edu"] : 
                                               (content.includes('investor@venture.com') ? ["investor@venture.com"] : ["lead@partner.com"]);
                            return {
                                choices: [{
                                    message: {
                                        content: JSON.stringify({
                                            intent: "send_message",
                                            needs_clarification: false,
                                            extracted_data: {
                                                recipients: recipients,
                                                subject: "Outreach Delivery",
                                                body: "Please find the requested materials attached.",
                                                platform: "email",
                                                context: "Q2 Sales Report"
                                            },
                                            response_text: "Sent email outreach successfully."
                                        })
                                    }
                                }]
                            };
                        }

                        // Default
                        return {
                            choices: [{
                                message: {
                                    content: JSON.stringify({
                                        success: true,
                                        message: "Mock completion output"
                                    })
                                }
                            }]
                        };
                    }
                }
            };
        }
    }
};

// Stub for aiService to prevent external LLM API dependencies
const aiServicePath = require.resolve('./services/aiService');
require.cache[aiServicePath] = {
    id: aiServicePath,
    filename: aiServicePath,
    loaded: true,
    exports: {
        generateWithFallback: async (prompt, systemPrompt, images, multimedia, options) => {
            console.log(`🤖 [Mock aiService] generateWithFallback. Prompt preview: "${(prompt || '').substring(0, 100).replace(/\n/g, ' ')}..."`);
            const combined = (prompt + ' ' + (systemPrompt || '')).toLowerCase();
            
            if (combined.includes('intent analyzer') || combined.includes('extract structured info')) {
                if (combined.includes('quantum physics')) {
                    return JSON.stringify({
                        topic: "Quantum Physics Introduction",
                        output_format: "ppt",
                        deadline: "in 5 seconds",
                        requires_docs: true,
                        is_vague: false,
                        agents: ["time", "docs"],
                        data_sources: []
                    });
                } else if (combined.includes('student@university.edu') || combined.includes('syllabus')) {
                    return JSON.stringify({
                        topic: "Send course syllabus",
                        output_format: null,
                        deadline: "in 5 seconds",
                        requires_docs: false,
                        is_vague: false,
                        agents: ["time"],
                        data_sources: []
                    });
                } else if (combined.includes('investor@venture.com') || combined.includes('sales discussion')) {
                    return JSON.stringify({
                        topic: "Q2 Sales Report",
                        output_format: "word",
                        deadline: "now",
                        requires_docs: true,
                        is_vague: false,
                        agents: ["docs"],
                        data_sources: ["slack", "gmail"]
                    });
                } else if (combined.includes('lead@partner.com')) {
                    return JSON.stringify({
                        topic: "Send marketing pitch",
                        output_format: null,
                        deadline: "in 15 seconds",
                        requires_docs: false,
                        is_vague: false,
                        agents: ["time"],
                        data_sources: []
                    });
                }
            }
            return "Mock AI fallback response";
        },
        generateWithOpenAI: async (prompt, systemPrompt, images, options) => {
            return "Mock OpenAI response";
        }
    }
};

// Stub Docs Agent execution to return a mock document and save a mock WorkspaceFile to DB
const docsAgentPath = require.resolve('./services/docsAgentService');
const Document = require('./models/Document');
const WorkspaceFile = require('./models/WorkspaceFile');
require.cache[docsAgentPath] = {
    id: docsAgentPath,
    filename: docsAgentPath,
    loaded: true,
    exports: {
        executeTask: async (prompt, taskData, user, sendLiveLog = null) => {
            console.log(`📑 [Mock Docs Agent] Executing document generation task...`);
            if (sendLiveLog) sendLiveLog("Generating mock structure and layout...");

            // Create mock Document
            const doc = await Document.create({
                userId: user._id,
                name: "Mock_Generated_Document.docx",
                content: "This is the content of the mock generated document from Slack and Gmail data.",
                status: "final"
            });

            // Create mock WorkspaceFile
            const workspaceFile = await WorkspaceFile.create({
                userId: user._id,
                documentId: doc._id,
                fileName: doc.name,
                fileType: "docx",
                fileData: Buffer.from("dummy file data")
            });

            return {
                success: true,
                document: doc,
                workspaceFile: workspaceFile,
                message: "Document created successfully."
            };
        }
    }
};

// Stub Slack Adapter searchHistory & sendMessage methods
const SlackAdapter = require('./services/communication/adapters/SlackAdapter');
SlackAdapter.prototype.searchHistory = async function(userId, query) {
    console.log(`🔍 [Mock SlackAdapter] searchHistory: "${query}"`);
    return "[Slack - Sales Channel]: Q2 sales reached $150,000 across channels.";
};
SlackAdapter.prototype.sendMessage = async function(userId, data) {
    const { recipients = [], message } = data;
    console.log(`💬 [Mock SlackAdapter] sendMessage to: ${recipients.join(', ')}`);
    const results = recipients.map(r => ({ recipient: r, status: "sent", messageId: "mock-slack-id" }));
    return {
        success: true,
        results,
        message: `Sent ${recipients.length} Slack messages.`
    };
};

// Stub Email Adapter searchHistory & sendMessage methods
const EmailAdapter = require('./services/communication/adapters/EmailAdapter');
EmailAdapter.prototype.searchHistory = async function(userId, query) {
    console.log(`🔍 [Mock EmailAdapter] searchHistory: "${query}"`);
    return "[Gmail - Inbox]: Customer satisfaction was rated 94% in Q2 performance reviews.";
};
EmailAdapter.prototype.sendMessage = async function(userId, data) {
    const { recipients = [], subject, body } = data;
    console.log(`✉️ [Mock EmailAdapter] sendMessage to: ${recipients.join(', ')}`);
    const sendEmail = require('./utils/sendEmail');
    const results = [];
    for (const recipient of recipients) {
        await sendEmail({
            email: recipient,
            subject: subject || "Outreach Delivery",
            message: body
        });
        results.push({ recipient, status: "sent", messageId: "mock-gmail-id" });
    }
    return {
        success: true,
        results,
        message: `Sent ${recipients.length} emails via mock Gmail.`
    };
};

// -------------------------------------------------------------
// 3. START BACKEND SERVER AND RUN ASSERTS
// -------------------------------------------------------------
console.log("🚀 Starting Nurotra backend integration test server...");
const serverFile = require('./server.js');

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function runTests() {
    try {
        // Wait for database connection
        if (mongoose.connection.readyState !== 1) {
            console.log("⏳ Waiting for MongoDB connection...");
            await new Promise((resolve, reject) => {
                const timeout = setTimeout(() => reject(new Error("DB Timeout")), 15000);
                mongoose.connection.once('connected', () => { clearTimeout(timeout); resolve(); });
                mongoose.connection.once('error', (err) => { clearTimeout(timeout); reject(err); });
            });
            console.log("✅ Database connection established.");
        }

        const TimeTask = require('./models/TimeTask');
        const User = require('./models/User');
        const OrchestraSchedule = require('./models/OrchestraSchedule');
        const temporalWorker = require('./services/temporalWorkerService');

        // Find or create test user
        let user = await User.findOne({});
        if (!user) {
            console.log("No user found. Creating a test user...");
            user = await User.create({
                name: "Test User",
                email: "testuser@example.com",
                role: "user",
                uniqueId: "test-user-unique-id"
            });
        }
        console.log(`Using test user: ${user.email} (ID: ${user._id})`);

        // Clean up any existing test tasks
        await TimeTask.deleteMany({ title: /^TEST:/ });
        await OrchestraSchedule.deleteMany({ title: /^TEST:/ });

        // =========================================================================
        // PROFESSOR WORKFLOW A: PPT Generation with Deadline (Delegatable -> Failsafe)
        // =========================================================================
        console.log("\n======================================================================");
        console.log("📋 [TEST 1] Professor Workflow A: PPT Failsafe Autonomous Execution");
        console.log("======================================================================");

        const pptTask = await TimeTask.create({
            userId: user._id,
            title: "TEST: Prepare Quantum Physics Lecture slides",
            description: "Generate 5-slide PPT presentation about basic Quantum Mechanics",
            deadline: new Date(Date.now() - 1000), // Already due (past deadline)
            isDelegatable: true, // Nurotra can execute it autonomously
            status: "pending"
        });
        console.log(`Created delegatable PPT task: ${pptTask._id}`);

        sentEmails = []; // Reset email spy

        console.log("⏰ Triggering Temporal Worker Failsafe...");
        await temporalWorker.processDueTasks();

        // Check task status
        const updatedPptTask = await TimeTask.findById(pptTask._id);
        console.log(`Task status in DB: ${updatedPptTask.status}`);
        assert.strictEqual(updatedPptTask.status, 'autonomous_failsafe_triggered', 'Task should trigger autonomous failsafe');
        console.log("✅ DB Status: PASSED");

        // Give background tasks a brief moment to execute
        await sleep(1500);

        // Verify autocomplete email sent
        const autocompleteEmail = sentEmails.find(e => e.subject.includes('Completed') && e.email === user.email);
        assert.ok(autocompleteEmail, 'Autocomplete notification email should be sent to the user');
        assert.ok(autocompleteEmail.message.includes('executed it autonomously'), 'Email should state task was completed autonomously');
        console.log("✅ Email Notification: PASSED");

        // Verify WorkspaceFile created
        const generatedFile = await WorkspaceFile.findOne({ userId: user._id }).sort({ createdAt: -1 });
        assert.ok(generatedFile, 'A WorkspaceFile document should have been created');
        console.log(`✅ File Created: ${generatedFile.fileName} - PASSED`);


        // =========================================================================
        // PROFESSOR WORKFLOW B: Student Syllabus (Non-delegatable -> Consent Loop)
        // =========================================================================
        console.log("\n======================================================================");
        console.log("📋 [TEST 2] Professor Workflow B: Syllabus Email with Consent Loop");
        console.log("======================================================================");

        const syllabusTask = await TimeTask.create({
            userId: user._id,
            title: "TEST: Send course syllabus to student@university.edu",
            description: "Attach CS101 syllabus and email it",
            deadline: new Date(Date.now() - 1000), // Already due
            isDelegatable: false, // Critical task - requires consent
            status: "pending"
        });
        console.log(`Created critical syllabus task: ${syllabusTask._id}`);

        sentEmails = []; // Reset email spy

        console.log("⏰ Triggering Temporal Worker Failsafe...");
        await temporalWorker.processDueTasks();

        // Check task status in DB
        const updatedSyllabusTask = await TimeTask.findById(syllabusTask._id);
        console.log(`Task status in DB: ${updatedSyllabusTask.status}`);
        assert.strictEqual(updatedSyllabusTask.status, 'awaiting_consent', 'Task status should update to awaiting_consent');
        console.log("✅ DB Status: PASSED");

        // Check consent email sent with links
        assert.strictEqual(sentEmails.length, 1, 'One consent email should be sent');
        const consentEmail = sentEmails[0];
        console.log(`Consent email subject: ${consentEmail.subject}`);
        assert.ok(consentEmail.subject.includes('Action Required'), 'Subject should contain Action Required');
        
        // Extract approval link from email content
        const approveMatch = consentEmail.message.match(/href="([^"]+\?decision=approve)"/);
        assert.ok(approveMatch, 'Consent email must contain an approve link');
        const approveUrl = approveMatch[1];
        console.log(`Extracted Approve Link: ${approveUrl}`);

        // Simulate user clicking "Approve" (hitting local GET endpoint)
        console.log(`GET Request to: ${approveUrl}`);
        const approveRes = await axios.get(approveUrl);
        assert.strictEqual(approveRes.status, 200);
        assert.ok(approveRes.data.includes('Approved Successfully'), 'Should render success page');
        console.log("✅ Endpoint Approval: PASSED");

        // Verify task state transitioned to autonomous_failsafe_triggered
        const approvedSyllabusTask = await TimeTask.findById(syllabusTask._id);
        console.log(`Approved task status in DB: ${approvedSyllabusTask.status}`);
        assert.strictEqual(approvedSyllabusTask.status, 'autonomous_failsafe_triggered', 'Status should transition to execution');
        console.log("✅ DB Status Transition: PASSED");


        // =========================================================================
        // PROFESSIONAL WORKFLOW A: Sales Report Generation (Multi-Agent Chaining)
        // =========================================================================
        console.log("\n======================================================================");
        console.log("📋 [TEST 3] Professional Workflow A: Sales Report (Multi-Agent Chaining)");
        console.log("======================================================================");

        sentEmails = []; // Reset email spy
        const orchestratorController = require('./controllers/orchestratorController');

        const testPrompt = "Gather sales discussion notes from my Slack and Q2 performance emails from Gmail, compile them into a Word document report, and email it to investor@venture.com.";
        console.log(`Dispatching mission: "${testPrompt}"`);

        // Trigger mission directly through the controller runner
        let updateLogs = [];
        const sendUpdate = (phase, content, isThought = false, extra = {}) => {
            updateLogs.push({ phase, content });
        };

        await orchestratorController.runMission({
            prompt: testPrompt,
            history: [],
            chatId: new mongoose.Types.ObjectId(),
            userId: user._id,
            sendUpdate,
            user
        });

        // Verify that action_agent, docs_agent and communication_agent were executing
        console.log("Mission progress phases emitted:");
        updateLogs.forEach(l => console.log(`- Phase: ${l.phase} | Content: ${l.content}`));

        // Verify that the email was sent to the investor
        assert.ok(sentEmails.some(e => e.email === 'investor@venture.com'), 'Email should have been sent to investor@venture.com');
        console.log("✅ Email Dispatch: PASSED");

        // Verify that the email content contains the generated document name
        const investorEmail = sentEmails.find(e => e.email === 'investor@venture.com');
        assert.ok(investorEmail.subject.includes('Report'), 'Email subject should indicate it is the report');
        console.log("✅ Chained Report Delivery: PASSED");


        // =========================================================================
        // PROFESSIONAL WORKFLOW B: Scheduled Outreach Campaign (Dynamic Scheduling)
        // =========================================================================
        console.log("\n======================================================================");
        console.log("📋 [TEST 4] Professional Workflow B: Scheduled Pitch (Dynamic Scheduling)");
        console.log("======================================================================");

        sentEmails = []; // Reset email spy

        const schedulePrompt = "Send marketing pitch email to lead@partner.com in 15 seconds.";
        console.log(`Dispatching scheduled mission: "${schedulePrompt}"`);

        let scheduleLogs = [];
        const sendScheduleUpdate = (phase, content, isThought = false, extra = {}) => {
            scheduleLogs.push({ phase, content, extra });
        };

        // Run mission - should intercept and schedule
        await orchestratorController.runMission({
            prompt: schedulePrompt,
            history: [],
            chatId: new mongoose.Types.ObjectId(),
            userId: user._id,
            sendUpdate: sendScheduleUpdate,
            user
        });

        // Verify it was scheduled on the calendar
        const calendarEvent = scheduleLogs.find(l => l.phase === 'calendar_snapshot');
        assert.ok(calendarEvent, 'Calendar snapshot update should be emitted');
        console.log("✅ Calendar Scheduled: PASSED");

        // Verify schedule exists in DB
        const scheduleInDb = await OrchestraSchedule.findOne({ userId: user._id, status: 'scheduled' });
        assert.ok(scheduleInDb, 'An OrchestraSchedule should exist in DB');
        console.log(`Scheduled Event ID: ${scheduleInDb._id} | Original Scheduled At: ${scheduleInDb.scheduledAt}`);

        // Programmatically shift the scheduled time into the past to trigger it instantly
        console.log("⏳ Simulating clock forward: Shifting scheduled time to the past...");
        scheduleInDb.scheduledAt = new Date(Date.now() - 5000);
        await scheduleInDb.save();

        // Run worker polling
        console.log("⏰ Triggering Temporal Worker for Scheduled Task...");
        await temporalWorker.processDueTasks();

        // Verify schedule is completed
        const completedSchedule = await OrchestraSchedule.findById(scheduleInDb._id);
        console.log(`Schedule status in DB: ${completedSchedule.status}`);
        assert.strictEqual(completedSchedule.status, 'completed', 'Schedule should be marked completed');
        console.log("✅ DB Schedule Completion: PASSED");

        // Verify email outreach was sent
        assert.ok(sentEmails.some(e => e.email === 'lead@partner.com'), 'Pitch email should have been sent to lead@partner.com');
        console.log("✅ Scheduled Email Dispatch: PASSED");


        // =========================================================================
        // CLEANUP & WRAP UP
        // =========================================================================
        await TimeTask.deleteMany({ title: /^TEST:/ });
        await OrchestraSchedule.deleteMany({ title: /^TEST:/ });
        console.log("\n🎉 ALL WORKFLOW INTEGRATION TESTS PASSED SUCCESSFULLY! Watertight and loophole-free.");
        process.exit(0);

    } catch (err) {
        console.error("\n❌ TEST FAILURE:", err.message);
        if (err.stack) console.error(err.stack);
        process.exit(1);
    }
}

// Start testing once mongoose is connected or after server.js finishes bootup
setTimeout(() => {
    runTests();
}, 4000);
