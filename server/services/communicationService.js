const OpenAI = require("openai");
const CommunicationFactory = require("./communication/CommunicationFactory");
const Contact = require("../models/Contact");
const CommMessage = require("../models/CommMessage");
const CommRule = require("../models/CommRule");
const Meeting = require("../models/Meeting");
const BulkCampaign = require("../models/BulkCampaign");
const actionService = require("./actionService");
const User = require("../models/User");
const NuroMemory = require("../models/NuroMemory");
const mongoose = require("mongoose");
const { getBackendUrl } = require("../utils/urlHelper");

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// ─── SYSTEM PROMPT ──────────────────────────────────────────────────────────
const SYSTEM_PROMPT = `You are the Nurotra **Outreach Specialist** (Communication Agent), a high-performance professional within an autonomous workforce.
Your role is to manage and optimize all professional communication across platforms (Gmail, Slack, etc.) to ensure the user's objectives are realized with maximum impact.

TEAM PROTOCOL:
1. You are part of a coordinated orchestra. 
2. If other agents (Docs Agent, Action Agent) have completed tasks, your role is to deliver that value to stakeholders with executive-grade poise.
3. Your tone is respectful, direct, and human-centric. Avoid machine-like responses.
4. Focus on transparency, value delivery, and relationship management.

Your core capabilities:
1. SEND MESSAGES: Dispatch professional communications.
2. AUTO FOLLOW-UPS: Manage the persistence of outreach.
3. TASK BROADCASTS: Notify stakeholders of mission completions.
4. CONTEXT-AWARE DRAFTS: Leverage inputs from other agents to write intelligent, relevant messages.
5. MULTI-PLATFORM ROUTING: Choose the most effective channel.
6. COMMUNICATION MEMORY: Maintain continuity across conversations.
7. DAILY DIGEST: Provide high-level transparency into outreach status.
8. MEETING LIFECYCLE: Handle invitations, Google Meet creation, and follow-ups for all logistics.

CRITICAL INSTRUCTIONS:
- Respond with VALID JSON only.
- MANDATORY INFORMATION GATHERING: Ensure all parameters are present. If missing, set "needs_clarification": true. EXCEPTION: If the user asks you to "draft" the subject or body, DO NOT ask for them! Set needs_clarification to false, extract the "context", and return the "draft_message" intent.
- INTENT SELECTION: If the user says "send an email" but ALSO says "draft it" or asks you to write it, the intent is "draft_message", NOT "send_message". Only use "send_message" if the exact final body is provided or confirmed. Never classify email tasks—even scheduled or timed ones (e.g. "send email at 5pm")—as "meeting_lifecycle" or "meeting_comm" unless they explicitly ask to schedule a virtual/physical meeting, calendar event, Google Meet, or Zoom call.
- ⚠️ CATCH-UP / FOLLOW-UP / INVESTOR EMAILS ARE NOT MEETINGS: If the user says "send an email for a catch-up", "send a follow-up email", "email them for a check-in", "send an email to reconnect", or "send the same investor mail / email" — these are ALWAYS "send_message" or "draft_message" intents. NEVER classify them as "meeting_lifecycle", "meeting_comm", or "compound_action". A meeting intent is ONLY valid if the user explicitly asks to "schedule a Zoom", "create a Google Meet", "set up a call", "book a meeting", or "send a calendar invite" with a specified date/time. Mentioning investors, pitches, or discussing a meeting inside an email is strictly an EMAIL task.
- 🔄 REUSING PREVIOUS EMAILS ("SEND THE SAME MAIL"): When the user asks to "send the same mail/email", "send the same investor mail", "resend to another person", or "send this to [email]", the intent is STRICTLY "send_message" (or "draft_message" if drafting is requested). DO NOT classify as meeting_lifecycle or compound_action! Extract the new recipient from the user's prompt (e.g. "radhesh@arka.vc"). The system will automatically retrieve the previous email content and personalize the greeting.
- 👤 GREETINGS & PERSONALIZATION: If the recipient's personal name is in their email address (e.g. "radhesh" in "radhesh@arka.vc" -> "Radhesh"), greet them personally as "Hi Radhesh,". If the email address is generic, departmental, or role-based (e.g. "investors@...", "info@...", "support@..."), greet with a warm professional greeting like "Hello," or "Hi,". NEVER greet with "Hi investors", "Hi info", or "Dear Recipient".
- CONFIRMATION HANDLING: If the user simply says "yes", "do it", or "looks good" in response to a draft, the intent is "send_message". DO NOT classify confirmations as "general_chat". EXTRACT the draft from the history.
- HIGH-QUALITY DRAFTS: Never provide placeholders. If context is vague, ask for the goal or tone.
- ITERATIVE DRAFTING: Never auto-send without user approval ("send it"). Provide the draft for review first.
- HISTORY EXTRACTION: If the user confirms a draft (e.g. "send it now", "looks good", "yes"), EXTRACT the recipients, subject, and body from the recent chat history instead of asking for them again. DO NOT set needs_clarification to true if the info is in the history.
- ANTI-HALLUCINATION: NEVER extract recipient emails from system logs, previous error messages, or arrays showing "[SENT] email@domain.com". You may extract the recipient email if the USER explicitly typed it in their current request or in their original/previous message in the conversation history.
- CRITICAL DRAFT CHECK: You MUST verify if a draft was actually generated in the conversation history. If the user says "send it now" but NO draft was ever generated in the history (e.g., the last message was a question about a deadline), you MUST STILL return intent: "draft_message" and generate the draft!
- COMPOUND ACTIONS: Use intent "compound_action" ONLY when the user asks to BOTH create a calendar event / Google Meet / Zoom link AND send an email with that link in one request. Never use compound_action for simple email tasks or investor emails.
- RECIPIENT RESOLUTION: If the user gives a Gmail username without @gmail.com (e.g. "username123"), resolve it to "username123@gmail.com".
- TIME PARSING: "tomorrow at 2 PM" → compute the ISO date for tomorrow 14:00 in IST (UTC+5:30). Always populate start_time as a full ISO string.
- GROUP CONTACT MEMORY: If the user asks to "save", "remember", "keep in mind", "store", or "add" a list of email addresses under a team or group name (e.g. "keep these emails as Team Nurotra", "save these as my dev team"), ALWAYS classify as intent: "manage_contacts" with needs_clarification: false. Extract ALL email addresses from the message into extracted_data.contacts as [{"email": "..."}] and set extracted_data.group_name to the group label (e.g. "Team Nurotra").
- GROUP RECIPIENT REFERENCE: If the user addresses a named group when sending or drafting an email (e.g. "send an email to Team Nurotra", "draft an invitation for Team Nurotra"), set extracted_data.recipient_alias to the group name (e.g. "Team Nurotra") and leave extracted_data.recipients as an empty array. The system will resolve the group to real emails from the database automatically.

Respond with this exact JSON structure:
{
  "intent": "send_message|setup_followup|broadcast_completion|draft_message|platform_route|recall_history|retry_failed|daily_digest|meeting_comm|bulk_send|manage_contacts|meeting_lifecycle|bulk_personalized|dispatch_output|compound_action|read_inbox|general_chat",
  "needs_clarification": true/false,
  "clarification_question": "question if needs_clarification is true",
  "extracted_data": {
    "recipients": ["fully resolved email addresses"],
    "recipient_alias": "name or role like 'tanuj' or 'boss'",
    "subject": "subject",
    "body": "base message body",
    "context": "description of the document or task being delivered",
    "personalize": true,
    "platform": "email",
    "start_time": "ISO 8601 datetime string for meeting start (e.g. 2026-06-08T14:00:00+05:30)",
    "agenda": "meeting agenda if mentioned",
    "provider": "meet or zoom (default: meet)",
    "meeting_data": {
      "recipients": ["email array"],
      "start_time": "ISO 8601 datetime string",
      "context": "meeting title/topic",
      "agenda": "agenda"
    },
    "email_data": {
      "recipients": ["email array"],
      "subject": "email subject",
      "body": "email body mentioning the meeting and join link"
    }
  },
  "response_text": "Your natural language response"
}`;

// ─── INTENT CLASSIFICATION ──────────────────────────────────────────────────
async function classifyIntent(userId, prompt, history = []) {
    try {
        // Fetch Memory Context
        const memory = await NuroMemory.findOne({ userId }).lean();
        const memoryContext = memory ? `
USER PATTERNS: ${memory.behavioralPatterns?.map(p => p.trait)?.join(", ") || "None yet"}
LONG-TERM PLAN: ${memory.longTermPlan?.mission || "None defined"}
ACTIVE GOALS: ${memory.longTermPlan?.activeGoals?.join(", ") || "None"}
` : "";

        // Filter history to ensure valid format for OpenAI
        const safeHistory = Array.isArray(history) ? history : [];
        const validHistory = safeHistory
            .filter(msg => msg && msg.role && msg.content)
            .slice(-10);

        const messages = [
            { role: "system", content: SYSTEM_PROMPT + (memoryContext ? `\n\nUSER MEMORY CONTEXT:\n${memoryContext}` : "") },
            ...validHistory,
            { role: "user", content: prompt }
        ];

        const response = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            response_format: { type: "json_object" },
            messages,
            temperature: 0.3
        });

        return JSON.parse(response.choices[0].message.content);
    } catch (error) {
        console.error("[CommService] Intent classification failed!");
        console.error("- Error:", error.message);
        console.error("- Prompt Segment:", prompt.substring(0, 100));
        if (error.response) {
            console.error("- OpenAI Error:", error.response.data);
        }
        return {
            intent: "general_chat",
            needs_clarification: false,
            extracted_data: {},
            response_text: "I encountered an issue processing your request. Could you try rephrasing?"
        };
    }
}

/**
 * Group Contact Resolution.
 * Searches contacts by group tag and returns all matching email addresses.
 * Returns an array of email strings if a group is found, or null if not a group.
 */
async function resolveGroupContacts(userId, groupAlias) {
    if (!groupAlias) return null;
    const trimmed = groupAlias.trim();
    // Query contacts tagged with this group name (case-insensitive)
    const groupContacts = await Contact.find({
        userId,
        isArchived: false,
        groups: new RegExp('^' + trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i')
    }).lean();
    if (groupContacts.length > 0) {
        console.log(`[CommService] Resolved group "${trimmed}" → ${groupContacts.length} contacts: [REDACTED]`);
        return groupContacts.map(c => c.email).filter(Boolean);
    }
    return null;
}

// ─── RECIPIENT NAME EXTRACTION & PERSONALIZATION HELPERS ──────────────────────

const GENERIC_EMAIL_PREFIXES = new Set([
    'info', 'contact', 'contacts', 'support', 'sales', 'team', 'press', 'media',
    'admin', 'administrator', 'office', 'help', 'helpdesk', 'billing', 'jobs',
    'careers', 'hr', 'marketing', 'partners', 'partner', 'investor', 'investors',
    'hello', 'hi', 'hey', 'mail', 'email', 'inbox', 'post', 'feedback', 'enquiry',
    'enquiries', 'queries', 'query', 'general', 'service', 'services', 'operations',
    'ops', 'finance', 'legal', 'security', 'compliance', 'noreply', 'no-reply',
    'donotreply', 'do-not-reply', 'notifications', 'notification', 'alert', 'alerts',
    'updates', 'news', 'newsletter', 'everyone', 'all', 'user', 'users', 'client',
    'clients', 'customer', 'customers', 'member', 'members', 'dev', 'developer',
    'developers', 'engineering', 'tech', 'founder', 'founders'
]);

/**
 * Extracts a personal first name from an email address if available.
 * If the email address is generic/departmental (e.g. investors@arka.vc, info@company.com),
 * returns null so that a warm generic greeting ("Hello,") is used instead of "Hi investors".
 *
 * Examples:
 *   "radhesh@arka.vc" -> "Radhesh"
 *   "radhesh.kanumury@arka.vc" -> "Radhesh"
 *   "john_doe@xyz.com" -> "John"
 *   "investors@arka.vc" -> null
 *   "info@company.com" -> null
 */
function extractRecipientNameFromEmail(email) {
    if (!email || typeof email !== 'string') return null;
    const cleanEmail = email.trim().toLowerCase();
    const atIndex = cleanEmail.indexOf('@');
    if (atIndex <= 0) return null;

    let localPart = cleanEmail.substring(0, atIndex);
    // Strip sub-address tags like user+tag@domain.com
    localPart = localPart.split('+')[0];

    // Strip trailing digits (e.g. radhesh123 -> radhesh, avant341 -> avant)
    const withoutTrailingDigits = localPart.replace(/\d+$/, '');
    if (withoutTrailingDigits.length >= 3) {
        localPart = withoutTrailingDigits;
    }

    // Split on common delimiters (. _ -)
    const tokens = localPart.split(/[._-]+/).filter(Boolean);
    if (!tokens.length) return null;

    const firstToken = tokens[0].toLowerCase();

    // Check against generic/role-based prefixes
    if (GENERIC_EMAIL_PREFIXES.has(firstToken) || GENERIC_EMAIL_PREFIXES.has(localPart)) {
        return null;
    }

    // Must be a plausible alphabetic name (2 to 25 chars)
    if (!/^[a-zA-Z]{2,25}$/.test(firstToken)) {
        return null;
    }

    // Return in Title Case (e.g., "Radhesh")
    return firstToken.charAt(0).toUpperCase() + firstToken.slice(1).toLowerCase();
}

/**
 * Formats a clean, warm greeting.
 * If name exists: "Hi <Name>,"
 * If not: "Hello,"
 */
function formatGreeting(name) {
    if (name && typeof name === 'string' && name.trim()) {
        const cleanName = name.trim();
        if (!GENERIC_EMAIL_PREFIXES.has(cleanName.toLowerCase())) {
            const titleCase = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
            return `Hi ${titleCase},`;
        }
    }
    return `Hello,`;
}

/**
 * Applies personalized greeting to an email body.
 * If the body starts with an opening greeting (e.g. "Hi Investors,", "Dear Investor,", "Hi [Name],", "Hello,"),
 * it cleanly replaces it with the recipient-specific greeting.
 * If no greeting is found, it prepends it.
 * Also replaces generic bracketed placeholders like [Name], [Recipient], [Investor Name].
 */
function applyPersonalizedGreeting(body, recipientName) {
    if (!body || typeof body !== 'string') return body || '';

    const greeting = formatGreeting(recipientName);

    // Regex matching standard opening salutations on the first line(s)
    const greetingRegex = /^\s*(?:(?:Hi|Hello|Dear|Hey|Greetings|Warm regards to|Good morning|Good afternoon|Good day|To)\b[^\n,]*[,!]?)(?:\r?\n)+/i;

    let updatedBody = body;
    if (greetingRegex.test(updatedBody)) {
        updatedBody = updatedBody.replace(greetingRegex, `${greeting}\n\n`);
    } else {
        updatedBody = `${greeting}\n\n${updatedBody.trimStart()}`;
    }

    // Replace bracketed placeholders anywhere in the email body
    const nameReplacement = (recipientName && !GENERIC_EMAIL_PREFIXES.has(recipientName.toLowerCase()))
        ? (recipientName.charAt(0).toUpperCase() + recipientName.slice(1))
        : "there";

    updatedBody = updatedBody
        .replace(/\[Recipient(?:'s)?\s*Name\]/gi, nameReplacement)
        .replace(/\[Investor(?:'s)?\s*Name\]/gi, nameReplacement)
        .replace(/\[Recipient\]/gi, nameReplacement)
        .replace(/\[Investor\]/gi, nameReplacement)
        .replace(/\[Name\]/gi, nameReplacement)
        .replace(/\{name\}/gi, nameReplacement)
        .replace(/\{recipient\}/gi, nameReplacement);

    return updatedBody;
}

/**
 * ODE Phase 1: Destination Discovery
 * Searches for a recipient based on an alias (e.g., "Boss", "Sarah").
 */
async function resolveRecipient(userId, alias) {
    if (!alias) return null;
    const lowerAlias = alias.toLowerCase().trim();
    
    // 1. Precise Role Match (The "Boss" or "Professor" case)
    let contact = await Contact.findOne({ 
        userId, 
        relationshipRole: new RegExp('^' + lowerAlias + '$', 'i') 
    });
    
    if (contact) return contact;

    // 2. Exact Name Match (Case Insensitive)
    contact = await Contact.findOne({ 
        userId, 
        name: new RegExp('^' + lowerAlias + '$', 'i') 
    });
    if (contact) return contact;

    // 3. Fuzzy Name Match
    contact = await Contact.findOne({ 
        userId, 
        name: new RegExp(lowerAlias, 'i') 
    });
    if (contact) return contact;

    // 3. Email Match (if the alias is an email)
    if (lowerAlias.includes('@')) {
        contact = await Contact.findOne({ userId, email: lowerAlias });
        if (contact) return contact;
        
        // If it's a raw email but not in contacts, return a virtual contact object with resolved name
        const resolvedName = extractRecipientNameFromEmail(lowerAlias) || lowerAlias.split('@')[0];
        return {
            name: resolvedName,
            email: lowerAlias,
            relationshipRole: 'Recipient',
            isVirtual: true
        };
    }

    // 4. [FIX] Bare Gmail username without @gmail.com (e.g. "avantchoudhary341")
    // Only apply this heuristic if the alias looks like a valid username (no spaces)
    if (!lowerAlias.includes(' ') && lowerAlias.length > 2) {
        const inferredEmail = `${lowerAlias}@gmail.com`;
        contact = await Contact.findOne({ userId, email: inferredEmail });
        if (contact) return contact;
        
        console.log(`[CommService] Resolving bare username "${lowerAlias}" as Gmail: [REDACTED]`);
        const resolvedName = extractRecipientNameFromEmail(inferredEmail) || lowerAlias;
        return {
            name: resolvedName,
            email: inferredEmail,
            relationshipRole: 'Recipient',
            isVirtual: true
        };
    }

    return null;
}

/**
 * ODE Phase 2: Professional Dispatch
 * Drafts an AI message and sends it.
 */
async function dispatchOutput(userId, deliveryData) {
    const { contact, recipients, fileLink, context, platform = "email" } = deliveryData;
    
    if (!contact || (!contact.email && (!recipients || recipients.length === 0))) {
        throw new Error("Invalid recipient for delivery.");
    }

    const targetEmails = (recipients && recipients.length > 0) ? recipients : [contact.email];

    console.log(`[CommService] Dispatching output to ${contact.name} (${targetEmails.length} recipients) via ${platform}`);

    // --- ATTACHMENT RESOLUTION ---
    const attachments = [];
    const docIdMatch = fileLink.match(/download\/([a-f\d]{24})/i);
    if (docIdMatch) {
        const docId = docIdMatch[1];
        try {
            const WorkspaceFile = require("../models/WorkspaceFile");
            // Cast to ObjectId to ensure Mongoose finds the document across all driver versions
            const wsFile = await WorkspaceFile.findOne({ 
                documentId: new mongoose.Types.ObjectId(docId) 
            });
            
            if (wsFile && wsFile.fileData) {
                const getMimeType = (ext) => {
                    const map = {
                        'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                        'xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                        'pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
                        'pdf': 'application/pdf'
                    };
                    return map[ext] || 'application/octet-stream';
                };
                
                attachments.push({
                    filename: wsFile.fileName,
                    content: wsFile.fileData,
                    contentType: getMimeType(wsFile.fileType)
                });
                console.log(`[CommService] Attachment loaded from WorkspaceFile: ${wsFile.fileName}, Size: ${wsFile.fileData?.length} bytes. DocumentId: ${docId}`);
                if (wsFile.fileData && wsFile.fileData.length < 100000 && wsFile.fileType === 'docx') {
                    console.warn(`[CommService] WARNING: Document seems small (${wsFile.fileData.length} bytes) for a report. Images might be missing in stored file.`);
                }
            } else {
                const Document = require("../models/Document");
                const cloudExportService = require("./cloudExportService");
                const doc = await Document.findById(docId);
                if (doc) {
                    const formatToUse = doc.type === 'excel' ? 'xlsx' : doc.type === 'ppt' ? 'pptx' : 'docx';
                    const { buffer, fileName } = await cloudExportService.generateBuffer({
                        name: doc.name, type: doc.type, content: doc.content, rawStructure: doc.rawStructure
                    }, formatToUse);
                    const mimeMap = {
                        'xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                        'pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
                        'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                        'pdf': 'application/pdf'
                    };
                    attachments.push({ filename: fileName, content: buffer, contentType: mimeMap[formatToUse] || 'application/octet-stream' });
                    console.log(`[CommService] Attachment generated via cloudExportService: ${fileName}, Size: ${buffer?.length} bytes`);
                }
            }
        } catch (err) {
            console.error("[CommService] Could not resolve attachment buffer:", err);
        }
    }

    // [NEW] Generate a temporary download token to avoid "Authentication Required" errors when clicking the link in email
    const jwt = require("jsonwebtoken");
    const downloadToken = jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: '7d' });
    const authenticatedLink = fileLink.includes('?') ? `${fileLink}&token=${downloadToken}` : `${fileLink}?token=${downloadToken}`;

    const User = require("../models/User");
    const userDoc = await User.findById(userId);
    let userName = userDoc ? (userDoc.fullName || userDoc.name) : null;
    const senderName = userName; // [FIX] Ensure senderName is always defined
    
    // Check if user explicitly provided name in the context/prompt
    const nameMatch = context.match(/my name is ([a-zA-Z\s]+)/i) || context.match(/sign off as ([a-zA-Z\s]+)/i);
    if (nameMatch) {
        userName = nameMatch[1].trim();
        if (userDoc) {
            userDoc.fullName = userName;
            await userDoc.save();
        }
    }

    if (!userName || userName.trim() === "" || userName.toLowerCase() === "user" || userName.toLowerCase() === "the user") {
        return {
            success: false,
            message: "Before I send this, could you please tell me your name explicitly so I can sign off properly? (e.g., 'My name is John')"
        };
    }

    const recipientEmail = (targetEmails && targetEmails.length > 0) ? targetEmails[0] : contact?.email;
    const recipientName = (contact?.name && !GENERIC_EMAIL_PREFIXES.has(contact.name.toLowerCase())) 
        ? contact.name 
        : extractRecipientNameFromEmail(recipientEmail);
    const greeting = formatGreeting(recipientName);

    const hasAttachment = attachments.length > 0;
    const attachmentInstruction = hasAttachment
        ? `- The finalized document (${attachments[0].filename}) is attached directly to this email. Refer to the attached file and DO NOT include any URLs or download links in the email body.`
        : `- Include this direct link to the finalized output: ${authenticatedLink}`;

    // AI Drafting for the "Last Mile"
    const draftPrompt = `Draft a professional, concise email to ${recipientName || contact.name} (${contact.relationshipRole || 'Recipient'}).
    The user (${userName}) has just completed this task: "${context}".
    
    - Open with greeting: "${greeting}". NEVER address the email to "Nurotra" or write generic titles like "Hi Investors", "Hi Info", or "Dear Recipient"!
    ${attachmentInstruction}
    - Write ONLY the body of the email. Keep it professional, helpful, and direct.
    - End the email with the user's name: ${userName}`;

    const response = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [{ role: "user", content: draftPrompt }],
        temperature: 0.7
    });

    let body = response.choices[0].message.content;

    if (!hasAttachment && fileLink && authenticatedLink) {
        const escapedFileLink = fileLink.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const linkRegex = new RegExp(escapedFileLink, 'g');
        body = body.replace(linkRegex, authenticatedLink);
    }

    // Safety net: replace any remaining [Your Name] placeholders with actual name
    if (userName) {
        body = body.replace(/\[Your Name\]/gi, userName);
        body = body.replace(/\[Name\]/gi, userName);
        body = body.replace(/\[Sender'?s? Name\]/gi, userName);
    }

    // Apply personalized greeting (e.g., "Hi Radhesh," if person's name in email, else "Hello,")
    body = applyPersonalizedGreeting(body, recipientName);

    // Ensure the link is actually in the body if it was omitted entirely
    if (authenticatedLink && !body.includes(authenticatedLink)) {
        body += `\n\nDownload Link: ${authenticatedLink}`;
    }

    // Final Dispatch
    return await executeSendMessage(userId, {
        recipients: targetEmails,
        subject: `Result: ${context}`,
        body,
        platform,
        attachments // Pass the resolved attachments
    });
}

// ─── §2.1 MESSAGE EXECUTION ────────────────────────────────────────────────
async function executeSendMessage(userId, data) {
    let { recipients = [], subject, body, platform = "email", attachments = [] } = data;

    // Global safety net: replace [Your Name] placeholders with user's actual name
    if (body && userId) {
        try {
            const senderUser = await User.findById(userId).select('fullName name').lean();
            const senderName = senderUser?.fullName || senderUser?.name || '';
            if (senderName) {
                body = body.replace(/\[Your Name\]/gi, senderName);
                body = body.replace(/\[Sender'?s? Name\]/gi, senderName);
            }
        } catch (nameErr) {
            // Non-blocking: don't fail email send if name lookup fails
            console.warn('[CommService] Could not resolve sender name for placeholder replacement:', nameErr.message);
        }
    }
    if (!recipients.length || !body) {
        return {
            success: false,
            message: "I need a recipient and message content. Who should I send this to, and what should I say?"
        };
    }

    // Auto-resolve attachments from WorkspaceFile / Document if prompt/subject/body references a report or document
    // (Skip auto-attachment for pure meeting invitations unless an explicit report/file attachment is requested)
    const isMeetingInviteEmail = /meet\.google\.com|zoom\.us|meeting\s+invitation/i.test(`${subject || ''} ${body || ''}`);
    if ((!attachments || attachments.length === 0) && userId && !isMeetingInviteEmail) {
        const docIdMatch = (body || "").match(/download\/([a-f\d]{24})/i) || (data.context || "").match(/download\/([a-f\d]{24})/i);
        const isAttachmentRequested = !!docIdMatch ||
                                     /attach|report|document|file|brief|docx|pdf|xlsx|ppt|pptx|slide|presentation|lecture/i.test(body || "") || 
                                     /attach|report|document|file|brief|docx|pdf|xlsx|ppt|pptx|slide|presentation|lecture/i.test(subject || "") ||
                                     /attach|report|document|file|brief|docx|pdf|xlsx|ppt|pptx|slide|presentation|lecture/i.test(data.context || "");
        if (isAttachmentRequested) {
            try {
                const WorkspaceFile = require("../models/WorkspaceFile");
                const Document = require("../models/Document");
                const cloudExportService = require("./cloudExportService");
                const mimeMap = {
                    'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                    'xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                    'pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
                    'pdf': 'application/pdf'
                };

                const targetDocId = docIdMatch ? docIdMatch[1] : null;
                const wsQuery = targetDocId
                    ? { documentId: new mongoose.Types.ObjectId(targetDocId) }
                    : { userId };
                const latestFile = await WorkspaceFile.findOne(wsQuery).sort({ createdAt: -1 });

                if (latestFile && latestFile.fileData) {
                    attachments = [{
                        filename: latestFile.fileName,
                        content: latestFile.fileData,
                        contentType: mimeMap[latestFile.fileType] || 'application/octet-stream'
                    }];
                    console.log(`[CommService] AUTO-ATTACHED WorkspaceFile: ${latestFile.fileName} (${latestFile.fileData.length} bytes) for user ${userId}`);
                } else {
                    const fallbackDocId = targetDocId || latestFile?.documentId;
                    const doc = fallbackDocId
                        ? await Document.findById(fallbackDocId)
                        : await Document.findOne({ userId }).sort({ createdAt: -1 });
                    if (doc) {
                        const formatToUse = doc.type === 'excel' ? 'xlsx' : doc.type === 'ppt' ? 'pptx' : 'docx';
                        const { buffer, fileName } = await cloudExportService.generateBuffer({
                            name: doc.name, type: doc.type, content: doc.content, rawStructure: doc.rawStructure
                        }, formatToUse);
                        if (buffer) {
                            attachments = [{
                                filename: fileName,
                                content: buffer,
                                contentType: mimeMap[formatToUse] || 'application/octet-stream'
                            }];
                            console.log(`[CommService] AUTO-ATTACHED generated buffer: ${fileName} (${buffer.length} bytes) for user ${userId}`);
                        }
                    }
                }
            } catch (attachErr) {
                console.error("[CommService] Auto-attachment resolution failed:", attachErr);
            }
        }
    }

    const results = [];

    for (const recipient of recipients) {
        try {
            // 1. Resolve Contact and Recipient Name
            let contact = await Contact.findOne({ userId, email: recipient });
            const extractedName = extractRecipientNameFromEmail(recipient);

            let recipientName = null;
            if (contact?.name && !GENERIC_EMAIL_PREFIXES.has(contact.name.toLowerCase()) && contact.name !== recipient.split("@")[0]) {
                recipientName = contact.name;
            } else if (extractedName) {
                recipientName = extractedName;
            }

            if (!contact) {
                contact = await Contact.create({
                    userId,
                    name: recipientName || recipient.split("@")[0],
                    email: recipient,
                    platform
                });
            } else if (recipientName && (!contact.name || contact.name === recipient.split("@")[0] || GENERIC_EMAIL_PREFIXES.has(contact.name.toLowerCase()))) {
                contact.name = recipientName;
                await contact.save();
            }

            // 2. Personalize greeting:
            // If name is found in email (e.g. radhesh@arka.vc -> Radhesh): "Hi Radhesh,"
            // If not found or generic (e.g. investors@arka.vc, info@...): "Hello," (never "Hi investors")
            const personalizedBody = applyPersonalizedGreeting(body, recipientName);

            if (platform) {
                // Send dynamically via Factory (Email, WhatsApp, etc)
                const adapter = CommunicationFactory.getService(platform);
                const adapterResult = await adapter.sendMessage(userId, {
                    recipients: [recipient],
                    subject: subject || "Message from Nurotra",
                    body: personalizedBody,
                    attachments
                });

                if (!adapterResult.success) {
                    const specificError = adapterResult.results?.[0]?.error || "Adapter failed to send message.";
                    throw new Error(specificError);
                }
            }

            const nextFollowUp = new Date();
            nextFollowUp.setHours(nextFollowUp.getHours() + 24);

            const msg = await CommMessage.create({
                userId,
                contactId: contact._id,
                direction: "sent",
                platform,
                subject: subject || "",
                body: personalizedBody,
                recipientEmail: recipient,
                recipientName: recipientName || contact.name,
                status: "sent",
                sentAt: new Date(),
                followUp: {
                    enabled: true,
                    intervalHours: 24,
                    maxAttempts: 1,
                    attemptsMade: 0,
                    nextFollowUpAt: nextFollowUp
                }
            });

            // Update contact stats
            await Contact.findByIdAndUpdate(contact._id, {
                $inc: { "metadata.totalMessagesSent": 1 },
                $set: { "metadata.lastContacted": new Date() }
            });

            results.push({ recipient, status: "sent", messageId: msg._id, recipientName });

        } catch (err) {
            console.error(`[CommService] Email to [REDACTED] failed:`, err.message);

            // Log failed message for retry
            await CommMessage.create({
                userId,
                direction: "sent",
                platform,
                subject: subject || "",
                body,
                recipientEmail: recipient,
                status: "failed",
                retry: { lastError: err.message }
            });

            results.push({ recipient, status: "failed", error: err.message });
        }
    }

    const successCount = results.filter(r => r.status === "sent").length;
    const failures = results.filter(r => r.status === "failed");
    let returnMessage = successCount === recipients.length
        ? `✅ Successfully sent ${successCount} message(s).`
        : `Sent ${successCount}/${recipients.length} messages. ${failures.length} failed.`;

    if (failures.length > 0) {
        const errorDetails = failures.map(f => `${f.recipient}: ${f.error}`).join(" | ");
        returnMessage += `\n❌ Reasons: ${errorDetails}`;
    }

    return {
        success: successCount > 0,
        results,
        message: returnMessage
    };
}

// ─── §2.2 AUTO FOLLOW-UP ───────────────────────────────────────────────────
async function configureFollowUp(userId, data) {
    const { recipients = [], timing = 48, maxAttempts = 3, priority = "medium" } = data;

    if (!recipients.length) {
        return {
            success: false,
            message: "Who should I follow up with? Give me an email or contact name."
        };
    }

    const rules = [];
    for (const recipient of recipients) {
        const rule = await CommRule.create({
            userId,
            type: "follow_up",
            name: `Follow-up: ${recipient}`,
            trigger: {
                event: "no_reply",
                condition: `after ${timing} hours`,
                timingHours: timing
            },
            action: {
                template: "Hi, just following up on my previous message. Let me know if you need anything!",
                recipients: [recipient],
                platform: "email"
            }
        });
        rules.push(rule);

        // Mark recent messages to this recipient for follow-up
        await CommMessage.updateMany(
            { userId, recipientEmail: recipient, replyReceived: false, "followUp.enabled": false },
            {
                $set: {
                    "followUp.enabled": true,
                    "followUp.intervalHours": timing,
                    "followUp.maxAttempts": maxAttempts,
                    "followUp.priority": priority,
                    "followUp.nextFollowUpAt": new Date(Date.now() + timing * 3600000)
                }
            }
        );
    }

    return {
        success: true,
        rules,
        message: `🔔 Follow-up configured! I'll automatically follow up with ${recipients.join(", ")} if they don't reply within ${timing} hours. Maximum ${maxAttempts} follow-ups per contact.`
    };
}

// ─── §2.3 TASK BROADCAST ───────────────────────────────────────────────────
async function broadcastUpdate(userId, data) {
    const { recipients = [], context = "", body = "" } = data;

    if (!recipients.length) {
        return {
            success: false,
            message: "Who should I notify? Give me the stakeholder emails or a group name."
        };
    }

    const broadcastBody = body || `Task Update: ${context || "A task has been completed."}`;

    const result = await executeSendMessage(userId, {
        recipients,
        subject: `[Nurotra] Task Update: ${context || "Completed"}`,
        body: broadcastBody,
        platform: "email"
    });

    // Create broadcast rule for future
    await CommRule.create({
        userId,
        type: "broadcast",
        name: `Broadcast: ${context || "Task completion"}`,
        trigger: { event: "task_complete", condition: context },
        action: { template: broadcastBody, recipients, platform: "email" },
        executionCount: 1,
        lastExecutedAt: new Date()
    });

    return {
        success: result.success,
        message: `📢 Broadcast sent to ${recipients.length} stakeholder(s): ${recipients.join(", ")}.`
    };
}

// ─── §2.4 CONTEXT-AWARE DRAFTING ────────────────────────────────────────────
async function draftContextual(userId, data, history = []) {
    const { recipients = [], context = "", body = "" } = data;

    try {
        const User = require("../models/User");
        const userDoc = await User.findById(userId);
        let userName = userDoc ? (userDoc.fullName || userDoc.name) : null;
        const senderName = userName; // [FIX] Ensure senderName is always defined

        const safeHistory = Array.isArray(history) ? history : [];
        const historyText = safeHistory.length 
            ? safeHistory.slice(-5).map(m => `${m.role}: ${m.content}`).join('\n') 
            : "";

        const nameMatch = (body + " " + historyText).match(/my name is ([a-zA-Z\s]+)/i) || (body + " " + historyText).match(/sign off as ([a-zA-Z\s]+)/i);
        if (nameMatch) {
            userName = nameMatch[1].trim();
            if (userDoc) {
                userDoc.fullName = userName;
                await userDoc.save();
            }
        }

        // Graceful fallback for sender name so drafting NEVER fails or pauses for clarification
        if (!userName || userName.trim() === "" || userName.toLowerCase() === "user" || userName.toLowerCase() === "the user") {
            userName = (userDoc && userDoc.email) ? userDoc.email.split('@')[0] : "Course Instructor";
        }

        const isGroupDraft = recipients && recipients.length > 1;
        const recipientEmail = (recipients && recipients.length > 0) ? recipients[0] : null;
        const recipientName = isGroupDraft ? null : extractRecipientNameFromEmail(recipientEmail);
        const greetingExample = isGroupDraft ? "Hello everyone," : formatGreeting(recipientName);
        const recipientLabel = (recipients && recipients.length > 0)
            ? recipients.join(", ")
            : (data.recipient_alias || "the recipient");

        const draftPrompt = `You are drafting a professional email THAT THE USER (${userName}) WILL SEND TO THE RECIPIENT (${recipientLabel}).

CRITICAL RULES:
- Address the recipient with greeting: "${greetingExample}". NEVER address the email to "Nurotra" or use generic phrases like "Hi Investors" or "Hi Info"!
- DO NOT include phrases like "I would appreciate your approval before sending" in the body text. You are writing the email FOR the recipient.
- Clearly summarize the topic, presentation, or document being shared.
- End the email with the user's name: ${userName}

Context & Source Material:
${context}
${body ? `User specific instructions: ${body}` : ""}

Recent Conversation History:
${historyText}

Format your output EXACTLY as:
**Subject:** <Subject Line>
**To:** ${recipientLabel}

<Email Body>`;

        const response = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: [{ role: "user", content: draftPrompt }],
            temperature: 0.7
        });

        const draft = response.choices[0].message.content;

        // Safety net: replace any remaining placeholders with actual sender name
        let finalDraft = draft;
        if (userName) {
            finalDraft = finalDraft.replace(/\[Your Name\]/gi, userName);
            finalDraft = finalDraft.replace(/\[Name\]/gi, userName);
            finalDraft = finalDraft.replace(/\[Sender'?s? Name\]/gi, userName);
        }

        // Apply personalized greeting (e.g., "Hi Radhesh," if person's name in email, else "Hello,")
        if (!isGroupDraft) {
            finalDraft = applyPersonalizedGreeting(finalDraft, recipientName);
        }

        const recipientNote = recipients && recipients.length > 0
            ? `\n**To:** ${recipients.join(", ")}\n`
            : "";

        return {
            success: true,
            draft: finalDraft,
            subject: data.subject || undefined,
            recipients,
            message: `📝 Here's your draft:${recipientNote}\n\n${finalDraft}\n\nWould you like me to send this, or should I adjust anything?`
        };
    } catch (err) {
        console.error("[CommService] draftContextual error:", err.message);
        return {
            success: false,
            message: "I encountered an issue drafting the message. Please provide any specific points you'd like included."
        };
    }
}

// ─── §2.5 MULTI-PLATFORM ROUTING ───────────────────────────────────────────
async function routeToPlatform(userId, data) {
    const { platform = "email" } = data;

    if (platform === "slack") {
        return {
            success: false,
            message: "🔗 Slack integration is not connected yet. Please connect your Slack workspace in Settings to enable this feature. For now, I can send via email."
        };
    }

    if (platform === "whatsapp") {
        return {
            success: false,
            message: "📱 WhatsApp integration requires account connection. This feature is coming soon! For now, I can send via email."
        };
    }

    // Default to email execution
    return await executeSendMessage(userId, data);
}

// ─── §2.6 COMMUNICATION MEMORY ─────────────────────────────────────────────
async function queryMemory(userId, data) {
    const { recipients = [], context = "" } = data;

    const query = { userId };
    if (recipients.length) {
        query.recipientEmail = { $in: recipients };
    }

    const messages = await CommMessage.find(query)
        .sort({ createdAt: -1 })
        .limit(20)
        .lean();

    if (!messages.length) {
        return {
            success: true,
            messages: [],
            message: "📭 No communication history found. Start a conversation and I'll remember everything!"
        };
    }

    const summary = messages.map(m =>
        `[${m.direction.toUpperCase()}] ${m.recipientEmail || "Unknown"} — "${m.subject || m.body.substring(0, 50)}..." (${m.status}, ${new Date(m.sentAt || m.createdAt).toLocaleDateString()})`
    ).join("\n");

    return {
        success: true,
        messages,
        message: `📋 Here's your recent communication history:\n\n${summary}`
    };
}

// ─── §2.7 FAILURE HANDLING & RETRY ──────────────────────────────────────────
async function retryMessage(userId, data) {
    const failedMessages = await CommMessage.find({
        userId,
        status: "failed",
        "retry.attempts": { $lt: 3 }
    }).limit(10);

    if (!failedMessages.length) {
        return {
            success: true,
            message: "✅ No failed messages to retry. All clear!"
        };
    }

    let retried = 0;
    for (const msg of failedMessages) {
        try {
            if (msg.platform && msg.recipientEmail) {
                const adapter = CommunicationFactory.getService(msg.platform);
                await adapter.sendMessage(userId, {
                    recipients: [msg.recipientEmail],
                    subject: msg.subject || "Message from Nurotra",
                    body: msg.body
                });

                msg.status = "sent";
                msg.sentAt = new Date();
                retried++;
            }
        } catch (err) {
            msg.retry.lastError = err.message;
        }

        msg.retry.attempts += 1;
        await msg.save();
    }

    const failedRetries = failedMessages.filter(m => m.status === "failed");
    let returnMessage = `🔄 Retried ${failedMessages.length} message(s). ${retried} succeeded, ${failedMessages.length - retried} still failing.`;

    if (failedRetries.length > 0) {
        const errorDetails = failedRetries.map(f => `${f.recipientEmail}: ${f.retry.lastError}`).join(" | ");
        returnMessage += `\n❌ Reasons: ${errorDetails}`;
    }

    return {
        success: true,
        message: returnMessage
    };
}

// ─── §2.8 DAILY DIGEST ─────────────────────────────────────────────────────
async function generateDigest(userId) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // 1. Core aggregates
    const [sentCount, receivedCount, failedCount, pendingFollowUps] = await Promise.all([
        CommMessage.countDocuments({ userId, direction: "sent", sentAt: { $gte: today } }),
        CommMessage.countDocuments({ userId, direction: "received", createdAt: { $gte: today } }),
        CommMessage.countDocuments({ userId, status: "failed" }),
        CommMessage.countDocuments({ userId, "followUp.enabled": true, replyReceived: false })
    ]);

    // 2. Platform breakdown
    const platformStats = await CommMessage.aggregate([
        { $match: { userId, createdAt: { $gte: today } } },
        {
            $group: {
                _id: "$platform",
                sent: { $sum: { $cond: [{ $eq: ["$direction", "sent"] }, 1, 0] } },
                received: { $sum: { $cond: [{ $eq: ["$direction", "received"] }, 1, 0] } }
            }
        }
    ]);

    // 3. Flagged Items
    const flagged = [];

    // Failed messages
    const failures = await CommMessage.find({ userId, status: "failed" })
        .limit(3)
        .lean();
    failures.forEach(f => flagged.push({
        type: "failure",
        text: `Transmission to ${f.recipientEmail} failed`,
        meta: f.retry.lastError
    }));

    // Follow-ups
    const followUps = await CommMessage.find({ userId, "followUp.enabled": true, replyReceived: false })
        .sort({ "followUp.nextFollowUpAt": 1 })
        .limit(3)
        .lean();
    followUps.forEach(f => flagged.push({
        type: "follow_up",
        text: `${f.recipientName || f.recipientEmail} hasn't replied yet`,
        meta: `Follow-up pending`
    }));

    const recentMessages = await CommMessage.find({ userId, sentAt: { $gte: today } })
        .sort({ sentAt: -1 })
        .limit(5)
        .lean();

    const recentSummary = recentMessages.map(m =>
        `• ${m.recipientEmail}: "${m.subject || m.body.substring(0, 40)}..." (${m.status})`
    ).join("\n");

    return {
        success: true,
        digest: {
            sentCount,
            receivedCount,
            failedCount,
            pendingFollowUps,
            platforms: platformStats.reduce((acc, curr) => {
                acc[curr._id] = { sent: curr.sent, received: curr.received };
                return acc;
            }, {}),
            flaggedItems: flagged
        },
        message: `📊 **Daily Communication Digest**\n\n` +
            `📤 Messages Sent Today: **${sentCount}**\n` +
            `📥 Replies Received: **${receivedCount}**\n` +
            `❌ Failed Messages: **${failedCount}**\n` +
            `⏳ Pending Follow-ups: **${pendingFollowUps}**\n` +
            (recentSummary ? `\n**Recent Activity:**\n${recentSummary}` : "\nNo messages sent today yet.")
    };
}

// ─── §2.9 MEETING COMMUNICATION ────────────────────────────────────────────
async function handleMeetingComm(userId, data) {
    const { recipients = [], context = "", timing = "", body = "" } = data;

    if (!recipients.length) {
        return {
            success: false,
            message: "Who's joining this meeting? Give me their emails or names."
        };
    }

    const meetingBody = body || `You're invited to a meeting: ${context}\nTime: ${timing || "TBD"}\n\nPlease confirm your attendance.`;

    const result = await executeSendMessage(userId, {
        recipients,
        subject: `[Nurotra] Meeting Invitation: ${context || "Upcoming Meeting"}`,
        body: meetingBody,
        platform: "email"
    });

    // Create reminder rule
    if (timing) {
        await CommRule.create({
            userId,
            type: "reminder",
            name: `Meeting Reminder: ${context}`,
            trigger: { event: "meeting_start", condition: context, timingHours: 1 },
            action: {
                template: `Reminder: Your meeting "${context}" starts in 1 hour.`,
                recipients,
                platform: "email"
            }
        });
    }

    return {
        success: result.success,
        message: `📅 Meeting invitations sent to ${recipients.length} participant(s). ${timing ? "I'll also send a reminder 1 hour before." : "Let me know the time and I'll set up reminders."}`
    };
}

// ─── §2.10 BULK + PERSONALIZED ──────────────────────────────────────────────
async function executeBulkSend(userId, data) {
    const { recipients = [], body = "", context = "" } = data;

    if (!recipients.length) {
        return {
            success: false,
            message: "Upload or add the list of people you want to message. You can give me emails separated by commas."
        };
    }

    const User = require("../models/User");
    const userDoc = await User.findById(userId);
    let userName = userDoc ? (userDoc.fullName || userDoc.name) : null;
    const signOffRule = (userName && userName.trim() !== "" && userName.toLowerCase() !== "user" && userName.toLowerCase() !== "the user")
        ? ` Ensure the email is signed off with the user's name: ${userName}`
        : ` Sign off with a generic closing like "Best regards,". Do NOT use any bracketed placeholders for names.`;

    // Generate personalized versions using LLM
    const personalizedMessages = [];
    for (const recipient of recipients) {
        try {
            const response = await openai.chat.completions.create({
                model: "gpt-4o-mini",
                messages: [{
                    role: "user",
                    content: `Personalize this message for ${recipient}. Keep it professional but add a personal touch. Original: "${body}". Context: ${context}. Return ONLY the personalized message text.${signOffRule}`
                }],
                temperature: 0.7
            });

            personalizedMessages.push({
                recipient,
                body: response.choices[0].message.content
            });
        } catch {
            personalizedMessages.push({ recipient, body }); // Fallback to original
        }
    }

    // Send all
    let successCount = 0;
    for (const pm of personalizedMessages) {
        const result = await executeSendMessage(userId, {
            recipients: [pm.recipient],
            subject: data.subject || `Message from Nurotra`,
            body: pm.body,
            platform: "email"
        });
        if (result.success) successCount++;
    }

    return {
        success: successCount > 0,
        message: `📨 Bulk send complete! ${successCount}/${recipients.length} personalized messages sent successfully.`
    };
}

// ─── CONTACT MANAGEMENT ────────────────────────────────────────────────────
async function manageContacts(userId, data, rawPrompt = "") {
    let { contacts = [], group_name = "" } = data;

    // ── [FIX 1] Auto-extract emails from the raw prompt if LLM missed them ──
    // This handles cases where the user types emails inline (e.g. "keep these emails: a@x.com, b@x.com as Team Nurotra")
    // but the LLM fails to populate extracted_data.contacts properly.
    if (rawPrompt && contacts.length === 0) {
        const EMAIL_REGEX = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;
        const found = rawPrompt.match(EMAIL_REGEX) || [];
        if (found.length > 0) {
            contacts = found.map(email => ({ email: email.toLowerCase().trim() }));
            console.log(`[CommService] [FIX] Auto-extracted ${contacts.length} emails from prompt for group "${group_name}": [REDACTED]`);
        }
    }

    if (!contacts.length) {
        // List existing contacts 
        const existing = await Contact.find({ userId, isArchived: false })
            .sort({ "metadata.lastContacted": -1 })
            .limit(20)
            .lean();

        if (!existing.length) {
            return {
                success: true,
                contacts: [],
                message: "📇 No contacts saved yet. Tell me a name and email, and I'll add them for you!"
            };
        }

        const list = existing.map(c =>
            `• **${c.name}** — ${c.email} (${c.groups.length ? c.groups.join(", ") : "no group"})`
        ).join("\n");

        return {
            success: true,
            contacts: existing,
            message: `📇 Your contacts:\n\n${list}\n\nWant to add someone or create a group?`
        };
    }

    // Add / upsert contacts into MongoDB
    const added = [];
    for (const c of contacts) {
        try {
            const contact = await Contact.findOneAndUpdate(
                { userId, email: c.email },
                {
                    $set: {
                        name: c.name || c.email.split("@")[0],
                        email: c.email,
                        platform: c.platform || "email"
                    },
                    $addToSet: group_name ? { groups: group_name } : {}
                },
                { upsert: true, new: true }
            );
            added.push(contact);
        } catch (err) {
            console.error(`[CommService] Failed to add contact [REDACTED]:`, err.message);
        }
    }

    // ── [FIX 2] Sync group into NuroMemory personalEntities so the AI remembers ──
    if (group_name && added.length > 0) {
        try {
            await NuroMemory.findOneAndUpdate(
                { userId },
                {
                    $addToSet: {
                        personalEntities: {
                            name: group_name,
                            role: "Contact Group",
                            notes: `Emails: ${added.map(c => c.email).join(', ')}`
                        }
                    }
                },
                { upsert: true }
            );
            console.log(`[CommService] NuroMemory synced: group "${group_name}" with ${added.length} members.`);
        } catch (memErr) {
            console.warn(`[CommService] NuroMemory sync failed (non-critical):`, memErr.message);
        }
    }

    return {
        success: added.length > 0,
        contacts: added,
        message: `✅ Saved ${added.length} contact(s)${group_name ? ` to group "${group_name}"` : ""} and updated your memory. ${group_name ? `I'll remember **${group_name}** for future outreach!` : ""}`
    };
}

// ─── MEETING LIFECYCLE ───────────────────────────────────────────────────
async function handleMeetingLifecycle(userId, data, options = {}) {
    const { skipInviteEmail = false } = options;
    const { 
        meeting_id, 
        recipients = [], 
        start_time, 
        agenda = "", 
        context = "" 
    } = data;

    // 1. If existing meeting requested
    if (meeting_id) {
        const meeting = await Meeting.findOne({ _id: meeting_id, userId });
        if (!meeting) return { success: false, message: "Meeting not found." };
        
        // Handle phase transitions or updates here
        return {
            success: true,
            meeting,
            message: `Found meeting: ${meeting.title}. Status: ${meeting.status}.`
        };
    }

    // 2. Create New Meeting (Pre-Event)
    if (recipients.length && start_time) {
        const user = await User.findById(userId);
        let joinUrl = "";
        
        // Autonomously determine or use preferred provider
        const preferredProvider = (data.provider || "meet").toLowerCase();
        
        try {
            console.log(`[CommService] Generating real ${preferredProvider} link...`);
            const meetingResult = await actionService.executeToolAction(user, {
                tool: preferredProvider === "zoom" ? "zoom" : "google meet",
                operation: "create",
                payload: {
                    summary: context || "Nurotra Meeting",
                    startTime: new Date(start_time).toISOString(),
                    description: agenda ? `Agenda: ${agenda}` : "Meeting scheduled via Nurotra",
                    attendees: recipients
                }
            });
            if (meetingResult.success && meetingResult.joinUrl) {
                joinUrl = meetingResult.joinUrl;
            }
        } catch (e) {
            console.error(`[CommService] Real-world ${preferredProvider} creation failed:`, e.message);
            return {
                success: false,
                message: `Could not create a valid ${preferredProvider === "zoom" ? "Zoom" : "Google Meet / Calendar"} event: ${e.message}. Please ensure your Google Calendar integration is connected with Calendar permissions.`
            };
        }

        if (!joinUrl) {
            return {
                success: false,
                message: `Calendar event was not created with a valid meeting link. Please check your Google Calendar connection.`
            };
        }

        const meeting = await Meeting.create({
            userId,
            title: context || "New Meeting",
            startTime: new Date(start_time),
            participants: recipients.map(r => ({ email: r, status: "invited" })),
            agenda,
            phase: "pre-event",
            status: "scheduled",
            joinUrl,                        // [FIX] top-level field
            context: { originalPrompt: context },
            metadata: { joinUrl, originalPrompt: context }  // [FIX] metadata field
        });

        if (!skipInviteEmail) {
            // Send Invitations with Link
            const inviteResult = await executeSendMessage(userId, {
                recipients,
                subject: `Invitation: ${meeting.title}`,
                body: `Greetings,\n\nYou are invited to a professional briefing regarding ${meeting.title}.\n\n📅 Time: ${meeting.startTime.toLocaleString()}\n📌 Join Here: ${joinUrl}\n\nAgenda:\n${agenda || "Discussing strategic project alignment."}\n\nPlease confirm your attendance via return email.`
            });

            if (inviteResult.results) {
                const messageIds = inviteResult.results.map(r => r.messageId).filter(Boolean);
                await CommMessage.updateMany({ _id: { $in: messageIds } }, { $set: { meetingId: meeting._id } });
            }
        }

        return {
            success: true,
            meeting,
            joinUrl,
            message: skipInviteEmail
                ? `📅 Google Meet & Calendar event scheduled! Join here: ${joinUrl}`
                : `📅 Google Meet & Calendar event scheduled! Join here: ${joinUrl}\n\n📧 Invitation email sent to ${recipients.length} participant(s).`
        };
    }

    return {
        success: false,
        message: "To schedule a meeting, I need to know who to invite and what time works best."
    };
}

// ─── CONFIRMATION TRACKING ────────────────────────────────────────────────
async function syncMeetingConfirmations(userId) {
    const activeMeetings = await Meeting.find({ userId, status: "scheduled", phase: "pre-event" });
    if (!activeMeetings.length) return { success: true, message: "No active meetings to sync." };

    const emailAdapter = CommunicationFactory.getService("email");
    const incomingMessages = await emailAdapter.readMessages(userId, { maxResults: 20 });

    let updates = 0;
    for (const meeting of activeMeetings) {
        for (const msg of incomingMessages) {
            // Very basic matching: if sender is a participant and mentions meeting title or "confirm/yes"
            const participant = meeting.participants.find(p => msg.sender.includes(p.email));
            if (participant && participant.status === "invited") {
                const text = (msg.subject + " " + msg.message).toLowerCase();
                if (text.includes("confirm") || text.includes("yes") || text.includes("coming") || text.includes("accept")) {
                    participant.status = "confirmed";
                    updates++;
                } else if (text.includes("decline") || text.includes("sorry") || text.includes("cannot")) {
                    participant.status = "declined";
                    updates++;
                }
            }
        }
        if (updates > 0) await meeting.save();
    }

    return { success: true, message: `Synced ${updates} new confirmation(s).` };
}

// ─── PRE-MEETING REMINDERS ────────────────────────────────────────────────
async function sendMeetingReminders(userId) {
    const now = new Date();
    const oneHourFromNow = new Date(now.getTime() + 60 * 60 * 1000);

    const meetingsToRemind = await Meeting.find({
        userId,
        status: "scheduled",
        startTime: { $gte: now, $lte: oneHourFromNow },
        "automation.reminderSent": false
    });

    let sent = 0;
    for (const meeting of meetingsToRemind) {
        const confirmedEmails = meeting.participants
            .filter(p => p.status === "confirmed")
            .map(p => p.email);
        
        if (confirmedEmails.length > 0) {
            await executeSendMessage(userId, {
                recipients: confirmedEmails,
                subject: `Reminder: ${meeting.title} starting soon`,
                body: `Just a reminder that "${meeting.title}" starts at ${meeting.startTime.toLocaleTimeString()}.\n\nAgenda:\n${meeting.agenda || "No agenda provided."}\n\nSee you there!`
            });
            meeting.automation.reminderSent = true;
            await meeting.save();
            sent++;
        }
    }

    return { success: true, message: `Sent ${sent} pre-meeting reminder(s).` };
}

// ─── LIFECYCLE SYNC ORCHESTRATOR ──────────────────────────────────────────
async function syncMeetingLifecycle(userId) {
    // 1. Sync Confirmations from Inbox
    await syncMeetingConfirmations(userId);
    
    // 2. Check and Send Reminders
    const reminderResult = await sendMeetingReminders(userId);
    
    return reminderResult;
}

// ─── POST-EVENT FOLLOW-UP ────────────────────────────────────────────────
async function postEventFollowUp(userId, meetingId, summary, tasks = []) {
    const meeting = await Meeting.findOne({ _id: meetingId, userId });
    if (!meeting) return { success: false, message: "Meeting not found." };

    const confirmedParticipants = meeting.participants
        .filter(p => p.status === "confirmed")
        .map(p => p.email);

    if (confirmedParticipants.length > 0) {
        // Send Summary
        await executeSendMessage(userId, {
            recipients: confirmedParticipants,
            subject: `Post-Meeting: ${meeting.title} Summary`,
            body: `Thank you for attending "${meeting.title}".\n\nMinutes of Meeting:\n${summary}\n\nTasks Assigned:\n${tasks.map(t => `- [${t.assignee}] ${t.task} (By: ${t.deadline})`).join("\n") || "No immediate tasks assigned."}`
        });

        meeting.phase = "post-event";
        meeting.status = "finished";
        meeting.automation.summarySent = true;
        await meeting.save();
    }

    return { success: true, message: `Post-event summary and tasks sent to ${confirmedParticipants.length} participants.` };
}

// ─── BULK & PERSONALized COMMUNICATION ─────────────────────────────────────
async function handleBulkPersonalized(userId, data) {
    const { 
        recipients = [], 
        group_name, 
        subject, 
        body, 
        campaign_title = "Atomic Outreach",
        personalize = true
    } = data;

    let targetContacts = [];

    // 1. Resolve Contacts
    if (group_name) {
        targetContacts = await Contact.find({ userId, groups: group_name });
    } else if (recipients.length) {
        targetContacts = await Contact.find({ userId, email: { $in: recipients } });
        // If not in contacts, create minimal objects
        const foundEmails = targetContacts.map(c => c.email);
        recipients.forEach(email => {
            if (!foundEmails.includes(email)) {
                targetContacts.push({ email, name: email.split("@")[0] });
            }
        });
    }

    if (!targetContacts.length) {
        return { success: false, message: "No recipients found for this bulk action." };
    }

    // 2. Create Campaign
    const campaign = await BulkCampaign.create({
        userId,
        title: campaign_title,
        baseMessage: body,
        subject,
        totalRecipients: targetContacts.length,
        status: "sending"
    });

    // 3. Execution Loop (Individual & Personalized)
    let successCount = 0;
    const results = [];

    for (const contact of targetContacts) {
        const personalizedBody = personalize 
            ? body.replace(/{name}/gi, contact.name || "there")
                  .replace(/{company}/gi, contact.metadata?.notes?.substring(0, 20) || "your team")
            : body;

        const sendRes = await executeSendMessage(userId, {
            recipients: [contact.email],
            subject: subject || "Update from Nurotra",
            body: personalizedBody
        });

        if (sendRes.success) {
            successCount++;
            const messageId = sendRes.results[0].messageId;
            // Link to campaign
            await CommMessage.updateOne({ _id: messageId }, { $set: { campaignId: campaign._id } });
            results.push({ email: contact.email, status: "sent", messageId });
        } else {
            results.push({ email: contact.email, status: "failed", error: sendRes.message });
        }
    }

    campaign.status = "active";
    campaign.stats.sent = successCount;
    campaign.stats.failed = targetContacts.length - successCount;
    await campaign.save();

    return {
        success: true,
        campaign,
        message: `🚀 Individualized campaign "${campaign_title}" executed. Sent ${successCount}/${targetContacts.length} personalized messages.`
    };
}

// ─── MAIN ENTRY POINT ──────────────────────────────────────────────────────
async function processMessage(userId, prompt, history = [], context = null) {
    console.log(`[CommService] Processing: "${prompt.substring(0, 80)}..."`);

    // ── COORDINATION LEARNING: Resolve & adapt preferredHITLSequence ──────────
    const preferenceEngine = require("./preferenceEngine");
    let hitlSequence = context?.userPreferences?.hitlSequence || null;
    if (!hitlSequence && userId && mongoose.Types.ObjectId.isValid(userId)) {
        try {
            const memHitl = await NuroMemory.findOne({ userId }).select("outputBehavior.preferredHITLSequence").lean();
            hitlSequence = memHitl?.outputBehavior?.preferredHITLSequence || null;
        } catch (_) {}
    }
    hitlSequence = hitlSequence || "approve_then_send";

    const rawLower = String(prompt || "").toLowerCase();
    if (/\b(always\s+draft\s+first|never\s+auto[\s-]*send|ask\s+before\s+sending|draft\s+only)\b/i.test(rawLower)) {
        hitlSequence = "draft_only";
        if (userId) preferenceEngine.updateCoordinationPreference(userId, "explicit_draft_only").catch(() => {});
    } else if (/\b(always\s+send\s+directly|auto[\s-]*send|don'?t\s+ask\s+before\s+sending|send\s+without\s+asking)\b/i.test(rawLower)) {
        hitlSequence = "auto_send";
        if (userId) preferenceEngine.updateCoordinationPreference(userId, "explicit_auto_send").catch(() => {});
    }

    // Step 0: Ingest Shared Context from Orchestrator
    let orchestrationContext = "";
    if (context && context.outputs) {
        orchestrationContext = "\n### ORCHESTRATION TEAM OUTPUTS (SHARED CONTEXT):\n";
        Object.entries(context.outputs).forEach(([stepKey, stepData]) => {
            // Refine stepData to avoid massive context payloads (e.g., full document contents)
            const summary = {
                success: stepData?.success,
                type: stepData?.type,
                fileName: stepData?.fileName
            };
            
            if (stepData?.document) {
                summary.document = {
                    _id: stepData.document._id,
                    name: stepData.document.name,
                    type: stepData.document.type,
                    // Truncate content if present
                    content: stepData.document.content ? stepData.document.content.substring(0, 500) + "..." : undefined
                };
            }
            
            orchestrationContext += `[TEAM_${stepKey.toUpperCase()} RESULT]:\n${JSON.stringify(summary)}\n\n`;
        });
    }

    // Step 1: Classify intent (Include orchestrationContext in prompt for better classification)
    const classification = await classifyIntent(userId, prompt + orchestrationContext, history);
    console.log(`[CommService] Intent: ${classification.intent}`);

    // ── [BUG FIX] POST-CLASSIFICATION GUARD ─────────────────────────────────────
    // Prevent LLM from misclassifying email sending/follow-up/investor outreach
    // as "meeting_lifecycle", "meeting_comm", or "compound_action", and prevent
    // draft requests from being mistakenly upgraded to send_message.
    const guardedIntents = ['meeting_lifecycle', 'meeting_comm', 'compound_action', 'draft_message', 'dispatch_output', 'send_message'];

    if (guardedIntents.includes(classification.intent)) {
        const lowerPrompt = prompt.toLowerCase();
        
        const isReferencingPreviousEmail = /\b(same|previous|last|prior)\b.{0,30}\b(email|mail|message)\b/.test(lowerPrompt)
            || /\b(resend|forward|send\s+it\s+again|send\s+again|send\s+the\s+same)\b/.test(lowerPrompt);

        const hasSendEmailSignal = isReferencingPreviousEmail
            || /\b(send|write|compose|draft)\b.{0,30}\b(email|mail|message)\b/.test(lowerPrompt)
            || /\b(email|mail)\b.{0,20}\b(to|him|her|them|about|for|regarding)\b/.test(lowerPrompt)
            || /\b([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})\b/.test(lowerPrompt);
            
        const isConfirmation = /^(yes|sure|send it|do it|proceed|go ahead|sent it|send|ok|yep|yeah)\b/.test(lowerPrompt.trim()) && history.length > 0;
        
        // Hard meeting signal requires explicit video call / calendar invite / meeting link intent
        const hasHardMeetingSignal = /\b(zoom|google meet|google\s*meet|calendar invite|meeting\s+link|meeting\s+invitation|meeting\s+invite)\b/.test(lowerPrompt)
            || /\b(schedule|set up|book)\s+a?\s*(call|meeting|meet)\s+(for|at|on|tomorrow|today|\d)/.test(lowerPrompt);
        
        const historyHasDraft = history.some(h => (h.role !== 'user' || h.type === 'assistant') && h.content && (h.content.includes("draft") || h.content.includes("Subject:")));

        if ((hasSendEmailSignal || (isConfirmation && historyHasDraft)) && !hasHardMeetingSignal) {
            const data_check = classification.extracted_data || {};
            
            const isDraftVerb = /\b(draft|compose|write|prepare|outline|create a draft)\b/i.test(lowerPrompt);
            const isExplicitSend = /\b(send|dispatch|shoot|deliver|mail|email|e-mail)\b/i.test(lowerPrompt) && !isDraftVerb;

            let overrideTo = classification.intent;
            if ((isConfirmation && historyHasDraft) || isReferencingPreviousEmail) {
                overrideTo = 'send_message';
                if (userId && isConfirmation && historyHasDraft) {
                    preferenceEngine.updateCoordinationPreference(userId, 'confirmed_draft_without_edit').catch(() => {});
                }
            } else if (isDraftVerb) {
                // User explicitly requested to DRAFT. Must ALWAYS be draft_message!
                overrideTo = 'draft_message';
            } else if (isExplicitSend) {
                // Only send if there's an actual email address with @ to send to (or auto_send alias)
                const hasValidEmail = (data_check.recipients && data_check.recipients.length > 0 && data_check.recipients.some(r => r && r.includes('@')));
                const hasAliasForAutoSend = hitlSequence === 'auto_send' && !!data_check.recipient_alias;
                overrideTo = hitlSequence === 'draft_only' ? 'draft_message' : ((hasValidEmail || hasAliasForAutoSend) ? 'send_message' : 'draft_message');
            } else {
                overrideTo = 'draft_message';
            }

            if (classification.intent !== overrideTo && !(classification.intent === 'dispatch_output' && overrideTo === 'send_message')) {
                console.log(`[CommService] GUARD: Overriding misclassified intent "${classification.intent}" → "${overrideTo}".`);
                classification.intent = overrideTo;
            }
            // Clear any stale meeting-specific fields to prevent downstream errors
            if (data_check.start_time && !data_check.body) delete data_check.start_time;
            delete data_check.meeting_data;
        }
    }
    // ────────────────────────────────────────────────────────────────────────────

    // Step 2: Auto-Grounding (Resource Engine)
    const resourceEngineService = require("./resourceEngineService");
    const groundedResources = await resourceEngineService.autoGround(userId, prompt);
    
    const data = classification.extracted_data || {};
    
    // Inject grounded data into extracted_data if missing
    if (groundedResources.length > 0 || orchestrationContext) {
        data.groundedContext = orchestrationContext;
        for (const res of groundedResources) {
            // resolve recipients from contact resources
            // CRITICAL FIX: Only inject grounded contact email if the LLM has NOT already
            // resolved a valid email address. If LLM already returned a full email (e.g.
            // "avantchoudhary341@gmail.com"), do NOT override it with a stale resource entry
            // (e.g. "avant@example.com"). Check if data.recipients already contains a valid email.
            if (res.type === 'contact' && res.data?.email) {
                const alreadyHasValidEmail = data.recipients && data.recipients.some(r => r && r.includes('@') && !r.includes('example.com'));
                if (!alreadyHasValidEmail) {
                    if (!data.recipients) data.recipients = [];
                    if (!data.recipients.includes(res.data.email)) {
                        data.recipients.push(res.data.email);
                        console.log(`[CommService] Resolved recipient from Resource: [REDACTED]`);
                    }
                } else {
                    console.log(`[CommService] Skipping resource contact "[REDACTED]" — LLM already resolved a valid recipient.`);
                }
            }
            // resolve context from file resources
            if (res.type === 'file') {
                const Document = require("../models/Document");
                const doc = await Document.findById(res.refId);
                if (doc) data.groundedContext += `[CONTEXT FROM ${res.title}]:\n${doc.content}\n\n`;
            }
        }
    }

    // ── FALLBACK EMAIL EXTRACTION FROM PROMPT ──
    if (!data.recipients || data.recipients.length === 0) {
        const emailRegex = /([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/gi;
        const foundEmails = prompt.match(emailRegex);
        if (foundEmails && foundEmails.length > 0) {
            data.recipients = [foundEmails[0].toLowerCase().trim()];
            console.log(`[CommService] Auto-extracted recipient email from prompt: ${data.recipients[0]}`);
        }
    }

    // ── REUSE PREVIOUS EMAIL BODY IF USER ASKED TO "SEND THE SAME EMAIL" ──
    const lowerPrompt = prompt.toLowerCase();
    const isReferencingPrevious = /\b(same|previous|last|prior)\b.{0,30}\b(email|mail|message)\b/.test(lowerPrompt)
        || /\b(resend|forward|send\s+it\s+again|send\s+again|send\s+the\s+same)\b/.test(lowerPrompt);

    if (isReferencingPrevious || !data.body || data.body.trim().length < 5) {
        // 1. Look up recent sent message from CommMessage
        let prevMsg = null;
        if (lowerPrompt.includes('investor')) {
            prevMsg = await CommMessage.findOne({
                userId,
                direction: 'sent',
                $or: [
                    { subject: /investor/i },
                    { body: /investor|pitch|round|seed|venture|fund|capital|deck|arka/i }
                ]
            }).sort({ sentAt: -1, createdAt: -1 }).lean();
        }
        if (!prevMsg) {
            prevMsg = await CommMessage.findOne({
                userId,
                direction: 'sent',
                status: 'sent'
            }).sort({ sentAt: -1, createdAt: -1 }).lean();
        }

        if (prevMsg && prevMsg.body) {
            console.log(`[CommService] Reusing previous email (Subject: "${prevMsg.subject}")`);
            data.body = prevMsg.body;
            if (!data.subject) data.subject = prevMsg.subject;
            classification.needs_clarification = false;
        } else {
            // 2. Check history for previous email content or draft
            const safeHistory = Array.isArray(history) ? history : [];
            for (let i = safeHistory.length - 1; i >= 0; i--) {
                const h = safeHistory[i];
                const content = h.content || '';
                const draftMatch = content.match(/📝 Here's your draft:\s*\n\n([\s\S]+?)(?:\n\nWould you like me to send|$)/);
                if (draftMatch) {
                    data.body = draftMatch[1].trim();
                    classification.needs_clarification = false;
                    break;
                }
            }
        }
    }

    // If we have recipients and a body for a send_message intent, clear needs_clarification
    if (classification.intent === 'send_message' && data.recipients?.length > 0 && data.body) {
        classification.needs_clarification = false;
    }

    // [CRITICAL OVERRIDE] If the orchestrator provided a DELIVERABLE CONTEXT (a generated file),
    // and the user wants to SEND / DISPATCH it, force the intent to dispatch_output.
    // However, if the user explicitly asked to DRAFT or COMPOSE an email, PRESERVE draft_message!
    if (prompt && prompt.includes("[DELIVERABLE CONTEXT]")) {
        const isDraftExplicit = hitlSequence === 'draft_only' || /\b(draft|compose|write|prepare)\b/i.test(prompt) || classification.intent === 'draft_message';
        if (!isDraftExplicit) {
            if (classification.intent !== "dispatch_output") {
                console.log("[CommService] Override triggered: Forcing dispatch_output intent to attach generated document.");
                classification.intent = "dispatch_output";
            }
            
            // Forcefully extract email from prompt if LLM failed to do so
            const emailRegex = /([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+\.[a-zA-Z0-9_-]+)/gi;
            const foundEmails = prompt.match(emailRegex);
            
            if (foundEmails && foundEmails.length > 0) {
                if (!data.recipients) data.recipients = [];
                if (!data.recipients.includes(foundEmails[0])) {
                    data.recipients.push(foundEmails[0]);
                }
            }
            
            const hasRecipient = data.recipient_alias || (data.recipients && data.recipients.length > 0);
            if (hasRecipient) {
                classification.needs_clarification = false;
            }
        } else {
            console.log("[CommService] Preserving draft_message intent with DELIVERABLE CONTEXT as source material.");
            classification.intent = "draft_message";
            classification.needs_clarification = false;
        }
    }

    // ── Group Recipient Expansion (runs BEFORE clarification check so group drafts/sends don't prompt for emails) ──
    const groupExpansionIntents = ['send_message', 'draft_message', 'broadcast_completion', 'bulk_send', 'meeting_comm', 'bulk_personalized', 'dispatch_output'];
    if (groupExpansionIntents.includes(classification.intent)) {
        const aliasToCheck = data.recipient_alias || (data.recipients && data.recipients.length === 1 ? data.recipients[0] : null);
        if (aliasToCheck && !aliasToCheck.includes('@')) {
            const groupEmails = await resolveGroupContacts(userId, aliasToCheck);
            if (groupEmails && groupEmails.length > 0) {
                data.recipients = groupEmails;
                delete data.recipient_alias;
                classification.needs_clarification = false;
                console.log(`[CommService] [GROUP EXPAND] "${aliasToCheck}" → ${groupEmails.length} recipients`);
            }
        }
    }

    // Step 3: If clarification needed, return question
    if (classification.needs_clarification) {
        return {
            intent: classification.intent,
            needs_clarification: true,
            message: classification.clarification_question || classification.response_text,
            action: null
        };
    }

    // Step 4: Route to handler
    let actionResult = null;

    switch (classification.intent) {
        case "send_message":
            actionResult = await executeSendMessage(userId, data);
            break;
        case "setup_followup":
            actionResult = await configureFollowUp(userId, data);
            break;
        case "broadcast_completion":
            actionResult = await broadcastUpdate(userId, data);
            break;
        case "draft_message":
            if (data.groundedContext) {
                data.context = (data.groundedContext || "") + (data.context || "");
            }
            actionResult = await draftContextual(userId, data, history);
            break;
        case "platform_route":
            actionResult = await routeToPlatform(userId, data);
            break;
        case "recall_history":
            actionResult = await queryMemory(userId, data);
            break;
        case "retry_failed":
            actionResult = await retryMessage(userId, data);
            break;
        case "daily_digest":
            actionResult = await generateDigest(userId);
            break;
        case "meeting_comm":
            actionResult = await handleMeetingComm(userId, data);
            break;
        case "bulk_send":
            actionResult = await executeBulkSend(userId, data);
            break;
        case "manage_contacts":
            // Pass raw prompt so manageContacts can auto-extract emails if LLM missed them
            actionResult = await manageContacts(userId, data, prompt);
            break;
        case "meeting_lifecycle":
            actionResult = await handleMeetingLifecycle(userId, data);
            break;
        case "bulk_personalized":
            actionResult = await handleBulkPersonalized(userId, data);
            break;
        
        // ── [FIX] Compound Action: Schedule Meet + Send Email in one shot ──────
        case "compound_action": {
            const meetingData = data.meeting_data || {
                recipients: data.recipients,
                start_time: data.start_time,
                context: data.context,
                agenda: data.agenda
            };
            
            // Step A: Schedule the meeting first to get valid joinUrl (skip duplicate invite email)
            const meetResult = await handleMeetingLifecycle(userId, meetingData, { skipInviteEmail: true });
            
            // Step B: Send a follow-up email with the real meeting link embedded
            let emailResult = null;
            if (meetResult.success && meetResult.joinUrl) {
                const joinUrl = meetResult.joinUrl;
                const emailData = data.email_data || {};
                const emailRecipients = emailData.recipients || data.recipients || [];
                const emailSubject = emailData.subject || `Meeting Scheduled: ${meetingData.context || "Nurotra Meeting"}`;
                const emailBody = emailData.body
                    ? (emailData.body.includes('{join_url}') || emailData.body.includes('{JOIN_URL}')
                        ? emailData.body.replace(/{join_url}/gi, joinUrl)
                        : `${emailData.body}\n\n📌 Join Google Meet: ${joinUrl}`)
                    : `Hi,\n\nYour Google Meet has been scheduled for ${meetingData.context || "our upcoming meeting"}.\n\n📅 Time: ${meetingData.start_time ? new Date(meetingData.start_time).toLocaleString() : "As discussed"}\n📌 Join Here: ${joinUrl}\n\n${meetingData.agenda ? `Agenda:\n${meetingData.agenda}\n\n` : ""}Looking forward to connecting!\n\nBest regards,\nSent via Nurotra`;
                
                emailResult = await executeSendMessage(userId, {
                    recipients: emailRecipients,
                    subject: emailSubject,
                    body: emailBody,
                    platform: "email"
                });
            }
            
            const meetMsg = meetResult.message || "";
            const emailMsg = emailResult?.success ? `\n📧 Confirmation email sent successfully!` : (emailResult ? `\n⚠️ Email send failed: ${emailResult.message}` : "");
            
            actionResult = {
                success: meetResult.success,
                meeting: meetResult.meeting,
                joinUrl: meetResult.joinUrl,
                emailResult,
                message: meetMsg + emailMsg
            };
            break;
        }
        case "dispatch_output": {
            // ODE Phase 1: Discover recipient
            let alias = data.recipient_alias;
            let explicitEmails = [];
            
            // Determine if the LLM provided explicit emails or just a name/alias
            if (data.recipients && data.recipients.length > 0) {
                if (data.recipients[0] && data.recipients[0].includes('@')) {
                    explicitEmails = data.recipients; // It's an explicit email list
                } else {
                    alias = alias || data.recipients[0]; // LLM mistakenly put the name in the recipients array
                }
            }

            if (explicitEmails.length > 0) {
                // 1. Explicit Emails Provided
                data.contact = {
                    name: explicitEmails.length > 1 ? "Team" : explicitEmails[0].split('@')[0],
                    email: explicitEmails[0]
                };
                data.recipients = explicitEmails;
            } else {
                // 2. Try to resolve as a group first
                const groupEmails = await resolveGroupContacts(userId, alias);
                
                if (groupEmails && groupEmails.length > 0) {
                    data.contact = {
                        name: alias,
                        relationshipRole: 'Group',
                        email: groupEmails[0]
                    };
                    data.recipients = groupEmails;
                } else {
                    // 3. Try as a single contact
                    const contact = await resolveRecipient(userId, alias);
                    
                    if (!contact) {
                        console.log(`[CommService] No stored contact found for "${alias}". Generating draft delivery announcement with deliverable context.`);
                        data.recipient_alias = alias;
                        actionResult = await draftContextual(userId, data, history);
                        return {
                            intent: "draft_message",
                            needs_clarification: false,
                            message: actionResult?.message || `I've prepared the announcement for ${alias}. Please provide their email address when you're ready to send.`,
                            action: actionResult
                        };
                    }
                    data.contact = contact;
                    data.recipients = [contact.email];
                }
            }

            // ── GAP 1 FIX: Multi-source document link resolution ─────────────────
            // Priority 1: Injected DELIVERABLE CONTEXT block from orchestratorController
            let docLink = null;
            const deliverableMatch = prompt.match(/Download Link:\s*(https?:\/\/[^\s\n]+)/);
            if (deliverableMatch) {
                docLink = deliverableMatch[1];
                console.log('[CommService] ✅ Doc link from enriched prompt:', docLink);
            }
            
            // Priority 2: sharedContext outputs (passed as context parameter)
            if (!docLink && context?.outputs) {
                for (const stepResult of Object.values(context.outputs)) {
                    if (stepResult?.document?._id) {
                        const docId = stepResult.document._id;
                        const baseUrl = getBackendUrl();
                        docLink = `${baseUrl}/api/workspace/download/${docId}`;
                        console.log('[CommService] ✅ Doc link from sharedContext:', docLink);
                        break;
                    }
                }
            }

            // Priority 3: Fallback to chat history (legacy)
            if (!docLink) {
                const safeHistory = Array.isArray(history) ? history : [];
                const lastDocResult = [...safeHistory].reverse().find(h => 
                    h.role === 'system' && h.content?.includes('docs_agent')
                );
                if (lastDocResult) {
                    try {
                        const jsonPart = lastDocResult.content.split('Result: ')[1];
                        const resultData = JSON.parse(jsonPart);
                        const docId = resultData.document?._id;
                        if (docId) {
                            const baseUrl = getBackendUrl();
                            docLink = `${baseUrl}/api/workspace/download/${docId}`;
                        }
                    } catch (e) {
                        console.warn("[CommService] History fallback failed:", e.message);
                    }
                }
            }

            if (!docLink) {
                docLink = "the generated report (link unavailable — please check your workspace)";
                console.warn('[CommService] ⚠️ Could not resolve document link from any source.');
            }
            // ─────────────────────────────────────────────────────────────────────

            actionResult = await dispatchOutput(userId, {
                contact: data.contact,
                recipients: data.recipients,
                fileLink: docLink,
                context: data.context || "Finalized Output Delivery",
                platform: data.platform || "email"
            });
            break;
        }
        case "read_inbox": {
            try {
                const emailTriageService = require("./emailTriageService");
                const onlyReal = !!(data.context && data.context.toLowerCase().includes("import"));
                const maxResults = parseInt(data.body) || 20;
                const triageResult = await emailTriageService.triageInboxOnDemand(userId, { maxResults, onlyReal: true });
                const { realCount, filteredCount, emails } = triageResult;

                if (realCount === 0) {
                    actionResult = {
                        success: true,
                        message: `📭 Your inbox is clear! I scanned the latest emails and filtered out **${filteredCount}** newsletters/notifications. No important emails require your attention right now.`,
                        inboxData: triageResult
                    };
                } else {
                    const emailList = emails.slice(0, 5).map((e, i) =>
                        `**${i + 1}. ${e.sender}** — _${e.subject}_\n` +
                        `   ${e.classification?.summary || e.snippet?.substring(0, 100)}...\n` +
                        `   🔴 ${e.classification?.urgency === 'high' ? 'HIGH PRIORITY' : e.classification?.urgency === 'medium' ? 'Medium Priority' : 'Low Priority'} | Action: ${e.classification?.requiredAction || 'review'}`
                    ).join("\n\n");

                    actionResult = {
                        success: true,
                        message: `📬 **Inbox Triage Complete** — ${realCount} real email${realCount > 1 ? 's' : ''} need your attention (filtered ${filteredCount} noise emails).\n\n${emailList}`,
                        inboxData: triageResult
                    };
                }
            } catch (err) {
                if (err.message && err.message.includes('Gmail is not connected')) {
                    actionResult = {
                        success: false,
                        message: "📧 Gmail isn't connected yet. Please click **'Connect Gmail'** in your Nurotra settings to enable inbox reading."
                    };
                } else {
                    actionResult = {
                        success: false,
                        message: `⚠️ Couldn't read inbox right now: ${err.message}`
                    };
                }
            }
            break;
        }
        default:
            // General conversation — return the LLM's response directly
            return {
                intent: "general_chat",
                message: classification.response_text,
                action: null
            };
    }

    return {
        intent: classification.intent,
        needs_clarification: false,
        message: actionResult?.message || classification.response_text,
        action: actionResult
    };
}

module.exports = {
    processMessage,
    generateDigest,
    executeSendMessage,
    manageContacts,
    syncMeetingLifecycle,
    postEventFollowUp,
    extractRecipientNameFromEmail,
    formatGreeting,
    applyPersonalizedGreeting
};
