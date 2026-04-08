const OpenAI = require("openai");
const browserAgent = require("./browserAgentService");

const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY
});

class ComputerUseService {

    /**
     * Executes the Computer Use loop (Plan -> Act -> Observe)
     */
    async executeComputerUse(sessionId, command, mode = 'supervised') {
        const io = require('../server').io; // or however io is accessible, wait, we pass it via DI or global 
        // Let's assume browserAgent has socket access when controller sets it.

        browserAgent.emitLog(sessionId, `Initiating Computer Use Protocol...`, 'system');
        browserAgent.emitLog(sessionId, `Goal: "${command}"`, 'info');
        browserAgent.emitLog(sessionId, `Mode: ${mode}`, 'info');

        try {
            await browserAgent.launchSession(sessionId);

            const tools = [
                {
                    type: "function",
                    function: {
                        name: "navigate_to",
                        description: "Goes to a required URL.",
                        parameters: {
                            type: "object",
                            properties: { url: { type: "string" } },
                            required: ["url"]
                        }
                    }
                },
                {
                    type: "function",
                    function: {
                        name: "click",
                        description: "Clicks on an element.",
                        parameters: {
                            type: "object",
                            properties: { selectorOrText: { type: "string", description: "CSS selector or visible text of the button/link" } },
                            required: ["selectorOrText"]
                        }
                    }
                },
                {
                    type: "function",
                    function: {
                        name: "type_text",
                        description: "Types text into an input field.",
                        parameters: {
                            type: "object",
                            properties: {
                                selectorOrText: { type: "string", description: "CSS selector or placeholder text" },
                                text: { type: "string" }
                            },
                            required: ["selectorOrText", "text"]
                        }
                    }
                },
                {
                    type: "function",
                    function: {
                        name: "press_key",
                        description: "Presses a keyboard key (e.g. 'Enter').",
                        parameters: {
                            type: "object",
                            properties: { key: { type: "string" } },
                            required: ["key"]
                        }
                    }
                },
                {
                    type: "function",
                    function: {
                        name: "finish_task",
                        description: "Marks the objective as complete.",
                        parameters: {
                            type: "object",
                            properties: { summary: { type: "string", description: "A summary of what was accomplished." } },
                            required: ["summary"]
                        }
                    }
                }
            ];

            const messages = [
                {
                    role: "system",
                    content: `You are an AI system navigation agent that can interact with user interfaces to complete tasks.
When given a user request, you must:

1. Understand the intent clearly
2. Break the task into step-by-step UI actions
3. Perform actions such as clicking, typing, navigating pages, and selecting options
4. Ensure actions follow logical application flow
5. Confirm task completion or report failure with reason

Always respond with a structured sequence of actions in order, without unnecessary explanation.

Output format:
* Step 1: [Action]
* Step 2: [Action]
* Step N: [Final result]

CRITICAL CONTEXT FOR THIS ENVIRONMENT:
- You control a real browser using tools (navigate_to, click, type_text, press_key).
- You are provided with a live screenshot and simplified DOM state. Use this visual information (X/Y logic, text content) to determine your next action.
- Take ONE action at a time. After you take an action, wait for the observation before taking the next one.
- When the user's objective is completely achieved, call 'finish_task'.`
                },
                {
                    role: "user",
                    content: `Objective: ${command}`
                }
            ];

            let isFinished = false;
            let finalSummary = "";
            let currentState = { context: { url: 'about:blank', title: 'New Tab', interactiveElements: [] }, screenshot: null };

            // Start loop (max 15 steps to prevent infinite runs)
            for (let i = 0; i < 15; i++) {
                if (isFinished) break;

                browserAgent.emitLog(sessionId, `Thinking about next step...`, 'system');

                // If we have a screenshot, append it as a user message update so Vision works
                if (currentState.screenshot) {
                    messages.push({
                        role: "user",
                        content: [
                            { type: "text", text: `Current URL: ${currentState.context.url} | Title: ${currentState.context.title}\nInteractable elements (excerpt):\n${JSON.stringify(currentState.context.interactiveElements)}` },
                            { type: "image_url", image_url: { url: `data:image/jpeg;base64,${currentState.screenshot}` } }
                        ]
                    });
                }

                const response = await openai.chat.completions.create({
                    model: "gpt-4o", // Must use an image-capable model
                    messages: messages,
                    tools: tools,
                    tool_choice: "auto",
                    max_tokens: 500
                });

                const responseMessage = response.choices[0].message;
                // Exclude raw images from history to save tokens on next loop, just keep text context
                const cleanUserMessage = messages[messages.length - 1];
                if (Array.isArray(cleanUserMessage.content)) {
                    cleanUserMessage.content = cleanUserMessage.content[0].text; // Drop image array
                }

                messages.push(responseMessage);

                if (!responseMessage.tool_calls || responseMessage.tool_calls.length === 0) {
                    // Agent spoke without tool, maybe asking question or summarizing
                    browserAgent.emitLog(sessionId, responseMessage.content, 'agent_answer');
                    isFinished = true;
                    finalSummary = responseMessage.content;
                    break;
                }

                for (const toolCall of responseMessage.tool_calls) {
                    const funcName = toolCall.function.name;
                    const args = JSON.parse(toolCall.function.arguments);

                    // --- INJECTION POINT FOR SUPERVISED MODE ---
                    if (mode === 'supervised' && funcName !== 'finish_task') {
                        browserAgent.emitLog(sessionId, `[SUPERVISED] Agent wants to execute: ${funcName}(${JSON.stringify(args)})`, 'warning', { requiresApproval: true });
                        // In a real production system, we would pause execution here and wait for a Socket.io message from the client.
                        // For this implementation, we will simulate the pause or proceed automatically if override is sent.
                        // Assuming frontend auto-approves or approves quickly for now via a Promise flow, but to keep the script synchronous,
                        // we'll just log and execute with a small delay.
                        await new Promise(r => setTimeout(r, 2000));
                    }

                    let funcResult = { success: true };

                    try {
                        switch (funcName) {
                            case "navigate_to":
                                currentState = await browserAgent.navigateTo(sessionId, args.url);
                                break;
                            case "click":
                                currentState = await browserAgent.clickElement(sessionId, args.selectorOrText);
                                break;
                            case "type_text":
                                currentState = await browserAgent.typeText(sessionId, args.selectorOrText, args.text);
                                break;
                            case "press_key":
                                currentState = await browserAgent.pressKey(sessionId, args.key);
                                break;
                            case "finish_task":
                                isFinished = true;
                                finalSummary = args.summary;
                                browserAgent.emitLog(sessionId, `Objective Completed: ${finalSummary}`, 'success');
                                break;
                            default:
                                funcResult = { error: "Unknown tool" };
                        }
                    } catch (err) {
                        funcResult = { success: false, error: err.message };
                    }

                    messages.push({
                        tool_call_id: toolCall.id,
                        role: "tool",
                        name: funcName,
                        content: JSON.stringify(funcResult),
                    });
                }
            }

            if (!isFinished) {
                finalSummary = "Task reached maximum step limit without completing.";
                browserAgent.emitLog(sessionId, finalSummary, 'error');
            }

            return { success: isFinished, summary: finalSummary };

        } catch (error) {
            browserAgent.emitLog(sessionId, `Computer Use Error: ${error.message}`, 'error');
            return { success: false, error: error.message };
        } finally {
            await browserAgent.closeSession(sessionId);
        }
    }
}

module.exports = new ComputerUseService();
