const mongoose = require("mongoose");

const MessageSchema = new mongoose.Schema(
    {
        sender: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        content: { type: String, trim: true },
        chat: { type: mongoose.Schema.Types.ObjectId, ref: "Chat" },
        readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
        attachments: [{ type: String }], // Array of URLs
        type: { type: String, default: "text" }, // text, image, file, system
        metadata: { type: Object }, // Store taskId, snapshot data, etc.
        partial_intent: { type: mongoose.Schema.Types.Mixed, default: null }, // Stores pending intent state (e.g., Galgotias metadata awaiting user input)
        attached_filenames: [{ type: String }], // Original filenames of uploaded assets in this turn
    },
    { timestamps: true }
);

module.exports = mongoose.model("Message", MessageSchema);
