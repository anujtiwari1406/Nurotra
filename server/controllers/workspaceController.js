const WorkspaceFile = require('../models/WorkspaceFile');
const cloudExportService = require('../services/cloudExportService');

/**
 * Save (or update) a generated file to the cloud workspace in MongoDB.
 * Called internally by docsAgentController — not a direct route.
 */
const saveToCloud = async (docData, userId, documentId, projectId, formatOverride) => {
    try {
        const { buffer, ext, mimeType, fileName } = await cloudExportService.generateBuffer(docData, formatOverride);
        const fileType = ext.replace('.', ''); // 'docx', 'xlsx', 'pptx'

        // Only update WorkspaceFile if not a specialized conversion (like PDF) 
        // OR if it's the native format for this document type.
        // This prevents 'exports' from overwriting the primary editable document in the workspace.
        const nativeFormat = docData.type === 'excel' ? 'xlsx' : docData.type === 'ppt' ? 'pptx' : 'docx';

        if (!formatOverride || formatOverride === nativeFormat) {
            await WorkspaceFile.findOneAndUpdate(
                { userId, documentId },
                {
                    userId,
                    documentId,
                    projectId: projectId || null,
                    fileName,
                    fileType,
                    fileData: buffer,
                    size: buffer.length
                },
                { upsert: true, new: true }
            );
        }

        return { success: true, fileName };
    } catch (err) {
        console.error('[WorkspaceController] saveToCloud error:', err);
        throw err;
    }
};

/**
 * Stream a file to the browser as a download.
 * Route: GET /api/workspace/download/:docId
 * :docId = the Document _id (not WorkspaceFile _id)
 * If no WorkspaceFile exists yet (pre-migration docs), generates on-the-fly.
 */
const downloadFile = async (req, res) => {
    try {
        const { docId } = req.params;
        let { format } = req.query;

        // Sanitize format - handle cases where it might be "undefined" or "null" as strings
        if (format === 'undefined' || format === 'null') format = null;
        if (format) {
            format = format.toLowerCase().replace('.', '').trim();
            if (['doc', 'word', 'docs', 'report'].includes(format)) format = 'docx';
            if (['ppt', 'presentation', 'slides'].includes(format)) format = 'pptx';
            if (['xls', 'excel', 'sheet'].includes(format)) format = 'xlsx';
        }

        console.log(`[Download] Request for docId: ${docId}, format param: ${format}`);

        const mimeMap = {
            'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            'pdf': 'application/pdf'
        };

        // Try to find existing cloud file
        let wsFile = await WorkspaceFile.findOne({ documentId: docId, userId: req.user._id });
        console.log(`[Download] Found wsFile: ${!!wsFile}, type: ${wsFile?.fileType}`);

        // If a specific format is requested, we might need to regenerate even if wsFile exists
        // OR if wsFile exists but is the wrong format, we regenerate.
        const Document = require('../models/Document');
        const doc = await Document.findOne({ _id: docId, userId: req.user._id });

        if (!doc) {
            return res.status(404).json({ message: 'Document not found.' });
        }

        // VALIDATION: Prevent incompatible exports
        // Supported: 
        // - word -> docx, pdf
        // - excel -> xlsx, pdf
        // - ppt -> pptx, pdf
        // - generic -> docx, pdf
        if (format && format !== 'pdf') {
            const isExcel = doc.type === 'excel' || doc.type === 'xlsx';
            const isPPT = doc.type === 'ppt' || doc.type === 'pptx';
            const isWord = doc.type === 'word' || doc.type === 'docx' || doc.type === 'doc' || doc.type === 'generic' || !doc.type;

            if ((isExcel && format !== 'xlsx') ||
                (isPPT && format !== 'pptx') ||
                (isWord && format !== 'docx' && format !== 'pbi')) {
                return res.status(400).json({
                    message: "File Export not supported in this format, select the correct file type for smooth export."
                });
            }
        }

        let finalBuffer, finalFileName, finalMimeType;

        if (wsFile && wsFile.s3Key && (!format || wsFile.fileType === format)) {
            // S3/R2 Route: Return a presigned URL or redirect to public URL
            try {
                if (process.env.R2_ENDPOINT && wsFile.s3Url && wsFile.s3Url.includes('pub-')) {
                    // If they are using a public R2 domain, fetch and stream it
                    const axios = require('axios');
                    const response = await axios.get(wsFile.s3Url, { responseType: 'stream' });
                    res.setHeader('Content-Type', response.headers['content-type'] || 'application/octet-stream');
                    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(wsFile.fileName)}"`);
                    return response.data.pipe(res);
                } else {
                    // Generate a temporary signed download URL
                    const signedUrl = await cloudExportService.generateSignedUrl(wsFile.s3Key);
                    if (signedUrl) {
                    const axios = require('axios');
                    const response = await axios.get(signedUrl, { responseType: 'stream' });
                    res.setHeader('Content-Type', response.headers['content-type'] || 'application/octet-stream');
                    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(wsFile.fileName)}"`);
                    return response.data.pipe(res);
                    }
                }
            } catch (err) {
                console.error("[Download] Failed to generate signed URL or fetch stream, falling back", err);
            }
        }

        if (wsFile && wsFile.fileData && wsFile.fileData.length > 0 && (!format || wsFile.fileType === format)) {
            console.log(`[Download] Serving stored fileData for ${wsFile.fileName} (${wsFile.fileData.length} bytes)`);
            res.setHeader('Content-Type', mimeMap[wsFile.fileType] || 'application/octet-stream');
            const encName = encodeURIComponent(wsFile.fileName);
            res.setHeader('Content-Disposition', `attachment; filename="${encName}"; filename*=UTF-8''${encName}`);
            return res.send(wsFile.fileData);
        }

        // Generate on-the-fly (Fallback / Format conversion)
        // Map PBI to xlsx so cloudExportService generates proper Excel for Power BI
        const formatToUse = format === 'pbi' ? 'xlsx' : (format || (doc.type === 'excel' ? 'xlsx' : doc.type === 'ppt' ? 'pptx' : 'docx'));

        const { buffer, ext, mimeType, fileName } = await cloudExportService.generateBuffer(
            { name: doc.name, type: doc.type, content: doc.content, rawStructure: doc.rawStructure },
            formatToUse
        );

        finalBuffer = buffer;
        finalFileName = fileName;
        finalMimeType = mimeType;

        // Upload new generated file to S3 in the background to avoid blocking the download
        if (!format || format === (doc.type === 'excel' ? 'xlsx' : doc.type === 'ppt' ? 'pptx' : 'docx')) {
            cloudExportService.exportAndUpload(doc.name, ext.replace('.', ''), doc.rawStructure, finalBuffer)
                .then(async (s3Key) => {
                    if (s3Key) {
                        const s3Url = process.env.R2_ENDPOINT ? `${process.env.R2_ENDPOINT}/${process.env.R2_BUCKET_NAME || 'nurotra-workspace'}/${s3Key}` : '';
                        await WorkspaceFile.findOneAndUpdate(
                            { userId: req.user._id, documentId: docId },
                            {
                                userId: req.user._id,
                                documentId: docId,
                                projectId: doc.projectId || null,
                                fileName: finalFileName,
                                fileType: ext.replace('.', ''),
                                s3Key: s3Key,
                                s3Url: s3Url,
                                size: finalBuffer.length
                            },
                            { upsert: true }
                        );
                    }
                })
                .catch(err => console.error("[Download] Background S3 upload failed", err));
        }

        console.log(`[Download] Sending file: ${finalFileName} (${finalMimeType})`);
        const encodedFileName = encodeURIComponent(finalFileName);
        res.setHeader('Content-Disposition', `attachment; filename="${encodedFileName}"; filename*=UTF-8''${encodedFileName}`);
        res.setHeader('Content-Type', finalMimeType);
        res.setHeader('Content-Length', finalBuffer.length);
        res.send(finalBuffer);

        // ── ADAPTIVE LEARNING: Passive Reaction Sensor (Phase 2) ──
        // Deliverable downloaded within 5 minutes indicates high satisfaction (Score 95)
        if (req.user?._id) {
            try {
                const outcomeTrackerService = require('../services/outcomeTrackerService');
                outcomeTrackerService.recordDownloadOutcome(req.user._id, docId).catch(() => {});
            } catch (trackErr) {}
        }
    } catch (err) {
        console.error('[WorkspaceController] downloadFile error:', err);
        res.status(500).json({ message: 'Failed to download file', error: err.message });
    }
};


/**
 * List all workspace files for the current user.
 * Route: GET /api/workspace/list
 */
const listWorkspace = async (req, res) => {
    try {
        const files = await WorkspaceFile.find({ userId: req.user._id })
            .select('-fileData') // Don't send binary data in the listing
            .sort({ updatedAt: -1 });

        res.json(files.map(f => ({
            id: f._id,
            documentId: f.documentId,
            projectId: f.projectId,
            fileName: f.fileName,
            fileType: f.fileType,
            size: f.size,
            updatedAt: f.updatedAt
        })));
    } catch (err) {
        console.error('[WorkspaceController] listWorkspace error:', err);
        res.status(500).json({ message: 'Failed to list workspace files' });
    }
};

/**
 * Delete a workspace file.
 * Route: DELETE /api/workspace/:docId
 */
const deleteFile = async (req, res) => {
    try {
        const { docId } = req.params;
        await WorkspaceFile.findOneAndDelete({ documentId: docId, userId: req.user._id });
        res.json({ message: 'File removed from cloud workspace' });
    } catch (err) {
        console.error('[WorkspaceController] deleteFile error:', err);
        res.status(500).json({ message: 'Failed to delete workspace file' });
    }
};

module.exports = { saveToCloud, downloadFile, listWorkspace, deleteFile };
