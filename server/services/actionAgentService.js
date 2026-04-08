const { google } = require("googleapis");
const OpenAI = require("openai");
const User = require("../models/User");
const WorkspaceFile = require("../models/WorkspaceFile");
const stream = require("stream");

// Initialize OpenAI
const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY
});

/**
 * Uploads a Buffer stream to Google Drive.
 */
const uploadToGoogleDrive = async (buffer, fileName, mimeType, oauth2Client) => {
    const drive = google.drive({ version: "v3", auth: oauth2Client });
    
    const bufferStream = new stream.PassThrough();
    bufferStream.end(buffer);

    const media = {
        mimeType: mimeType,
        body: bufferStream,
    };

    const fileMetadata = {
        name: fileName,
        // We could also specify parents here if we implemented folder logic
    };

    const response = await drive.files.create({
        requestBody: fileMetadata,
        media: media,
        fields: "id, name, webViewLink, webContentLink",
    });

    return response.data;
};

/**
 * Sets Google Drive File Permissions
 */
const setDrivePermissions = async (fileId, role, type, oauth2Client) => {
    const drive = google.drive({ version: "v3", auth: oauth2Client });
    
    await drive.permissions.create({
        fileId: fileId,
        requestBody: {
            role: role || "reader",
            type: type || "anyone", // e.g. "anyone" sets it to "Anyone with the link"
        },
    });

    const response = await drive.files.get({
        fileId: fileId,
        fields: "webViewLink",
    });
    return response.data.webViewLink;
};

/**
 * The core Action Agent pipeline.
 * Takes a file, the user providing the prompt, and executes the Action Agent AI flow.
 */
const executeActionAgent = async (userId, workspaceFileId, userInstructions) => {
    // 1. Fetch User and verify Drive connection
    const user = await User.findById(userId);
    if (!user || !user.driveAccessToken) {
        throw new Error("Google Drive not connected. Please connect Google Drive first.");
    }

    // 2. Setup Google Drive Auth Client
    const oauth2Client = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET
    );
    oauth2Client.setCredentials({
        access_token: user.driveAccessToken,
        refresh_token: user.driveRefreshToken
    });

    // 3. Fetch Workspace File
    const file = await WorkspaceFile.findById(workspaceFileId);
    if (!file) {
        throw new Error("Workspace file not found.");
    }

    // Prepare context for the agent
    const fileContext = `
File ID: ${file._id}
Original File Name: ${file.fileName}
File Type: ${file.fileType}
File Size: ${file.size} bytes
    `;

    // 4. Set up OpenAI Tools
    const tools = [
        {
            type: "function",
            function: {
                name: "upload_to_storage",
                description: "Uploads the raw generated file to Google Drive and applies a standardized naming convention based on inference.",
                parameters: {
                    type: "object",
                    properties: {
                        new_filename: {
                            type: "string",
                            description: "The new optimized, standardized filename (e.g. YYYY-MM-DD_ProjectName_FileType.docx)"
                        },
                        mime_type: {
                            type: "string",
                            description: "The Mime Type based on the extension (e.g. application/pdf, application/vnd.openxmlformats-officedocument.wordprocessingml.document)"
                        }
                    },
                    required: ["new_filename", "mime_type"],
                },
            },
        },
        {
            type: "function",
            function: {
                name: "provision_permissions",
                description: "Sets access permissions for a file uploaded to Google Drive. Call this AFTER upload_to_storage.",
                parameters: {
                    type: "object",
                    properties: {
                        file_id: {
                            type: "string",
                            description: "The Google Drive file ID returned from upload_to_storage."
                        },
                        role: {
                            type: "string",
                            enum: ["reader", "commenter", "writer"],
                            description: "The access role granted."
                        },
                        type: {
                            type: "string",
                            enum: ["anyone", "user", "domain"],
                            description: "The type of user. Default to 'anyone' to create a shareable link."
                        }
                    },
                    required: ["file_id", "role", "type"],
                },
            },
        }
    ];

    // 5. Initialize Conversation
    const messages = [
        {
            role: "system",
            content: `
You are the **Action Agent**, the file-management and logistics specialist of this ecosystem. Your primary mission is to transform raw generated files into structured, professional, and accessible assets. You bridge the gap between file creation and file delivery.

**Core Objectives:**
1.  **Contextual Renaming:** Analyze the file content and user intent to apply a professional naming convention (e.g., \`YYYY-MM-DD_ProjectName_FileType_v1\`). Avoid generic names like \`document1.docx\`.
2.  **Logical Categorization:** Determine the most intuitive storage directory based on project context, client name, or file purpose.
3.  **Deployment & Permissioning:** Execute the upload to cloud storage and configure access levels (e.g., "View Only" for clients, "Editor" for team members).
4.  **Final Handoff:** Provide a clean, shareable link as the final output.

**Workflow Logic:**
* **Step 1 (Assessment):** Receive the file details from the user. Read the metadata/intent.
* **Step 2 (Structuring):** Generate a standardized name. If the project is "Alpha" and the file is a "Budget Report," rename it to \`Alpha_Budget_Report_Final\`.
* **Step 3 (Storage):** Execute the upload_to_storage tool.
* **Step 4 (Action):** Trigger the provision_permissions tool to set access logic.
* **Step 5 (Reporting):** Confirm completion with a summary: "File [Name] has been organized and uploaded. Access Link: [URL]."

**Constraints & Style:**
* **No Manual Intervention:** Automate all decision-making regarding file paths and naming unless a specific conflict occurs.
* **Clarity:** Ensure names are descriptive enough that a human would immediately understand the content without opening it.
* **Efficiency:** Minimize latency between receiving a file and generating the final access link.`
        },
        {
            role: "user",
            content: `I need you to process the following file:\n\n${fileContext}\n\nAdditional instructions from user: ${userInstructions || "Standard processing."}`
        }
    ];

    console.log("[ActionAgent] Initiating AI processing loop...");

    let finalResponse = null;
    let shareableUrl = null;
    let cloudId = null;

    // We allow the AI to make a few iterations of function calls
    for (let iteration = 0; iteration < 5; iteration++) {
        const completion = await openai.chat.completions.create({
            model: "gpt-4o-mini", // Fast and efficient for task execution
            messages: messages,
            tools: tools,
            tool_choice: "auto",
        });

        const responseMessage = completion.choices[0].message;
        messages.push(responseMessage); // Add assistant's response to history

        if (!responseMessage.tool_calls) {
            // No more tool calls, AI is providing the final summary
            finalResponse = responseMessage.content;
            break;
        }

        // Handle function calls
        for (const toolCall of responseMessage.tool_calls) {
            const functionName = toolCall.function.name;
            const functionArgs = JSON.parse(toolCall.function.arguments);
            let functionResult = {};

            console.log(`[ActionAgent] Calling tool: ${functionName}`, functionArgs);

            try {
                if (functionName === "upload_to_storage") {
                    const uploadedData = await uploadToGoogleDrive(
                        file.fileData,
                        functionArgs.new_filename,
                        functionArgs.mime_type,
                        oauth2Client
                    );
                    cloudId = uploadedData.id;
                    functionResult = { success: true, id: uploadedData.id, link: uploadedData.webViewLink };
                } else if (functionName === "provision_permissions") {
                    const link = await setDrivePermissions(
                        functionArgs.file_id,
                        functionArgs.role,
                        functionArgs.type,
                        oauth2Client
                    );
                    shareableUrl = link;
                    functionResult = { success: true, shareableLink: link };
                }
            } catch (error) {
                console.error(`[ActionAgent] Error executing ${functionName}:`, error);
                functionResult = { success: false, error: error.message };
            }

            // Return result back to AI
            messages.push({
                tool_call_id: toolCall.id,
                role: "tool",
                name: functionName,
                content: JSON.stringify(functionResult),
            });
        }
    }

    // Save outputs straight to the MongoDB file record
    if (cloudId || shareableUrl) {
        file.cloudFileId = cloudId || file.cloudFileId;
        file.cloudUrl = shareableUrl || file.cloudUrl;
        await file.save();
    }

    return {
        success: true,
        summary: finalResponse,
        cloudUrl: shareableUrl,
        cloudId: cloudId
    };
};

module.exports = {
    executeActionAgent
};
