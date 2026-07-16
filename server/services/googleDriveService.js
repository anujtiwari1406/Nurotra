const { google } = require('googleapis');
const stream = require('stream');

/**
 * Google Drive Service
 * Handles autonomous file operations: Upload, Permissions, and Sharing.
 */
class GoogleDriveService {
    
    /**
     * Get authenticated Drive client for a user
     */
    getDriveClient(user) {
        const backendUrl = process.env.BACKEND_URL || process.env.API_URL?.split(',')[0].trim().replace(/\/api$/, "") || (process.env.NODE_ENV === "production" ? "https://nurotra.online" : "http://localhost:5000");
        const oauth2Client = new google.auth.OAuth2(
            process.env.GOOGLE_CLIENT_ID,
            process.env.GOOGLE_CLIENT_SECRET,
            `${backendUrl}/api/integrations/google/callback`
        );

        oauth2Client.setCredentials({
            access_token: user.googleAccessToken,
            refresh_token: user.googleRefreshToken
        });

        return google.drive({ version: 'v3', auth: oauth2Client });
    }

    /**
     * Upload a buffer to Google Drive
     * @returns {Promise<{fileId: string, webViewLink: string}>}
     */
    async uploadFile(user, fileBuffer, fileName, mimeType) {
        try {
            console.log(`[DriveService] Starting upload for: ${fileName}`);
            const drive = this.getDriveClient(user);

            // Convert buffer to stream for multipart upload
            const bufferStream = new stream.PassThrough();
            bufferStream.end(fileBuffer);

            const fileMetadata = {
                name: fileName,
                // Optional: We could create/find a "Nurotra Exports" folder here in the future
            };

            const media = {
                mimeType: mimeType,
                body: bufferStream,
            };

            const response = await drive.files.create({
                resource: fileMetadata,
                media: media,
                fields: 'id, webViewLink, name',
            });

            const fileId = response.data.id;
            console.log(`[DriveService] Uploaded successfully. File ID: ${fileId}`);

            // Automatically make it public as per USER_REQUEST
            await this.makePublic(user, fileId);

            // Refresh metadata to get the latest link
            const finalFile = await drive.files.get({
                fileId: fileId,
                fields: 'webViewLink',
            });

            return {
                fileId,
                webViewLink: finalFile.data.webViewLink,
                fileName: response.data.name
            };
        } catch (error) {
            console.error(`[DriveService] Upload failed:`, error.message);
            throw error;
        }
    }

    /**
     * Update permissions to "Public Read" (Anyone with link)
     */
    async makePublic(user, fileId) {
        try {
            const drive = this.getDriveClient(user);
            console.log(`[DriveService] Updating permissions for ${fileId} to Public...`);

            await drive.permissions.create({
                fileId: fileId,
                resource: {
                    role: 'reader',
                    type: 'anyone',
                },
            });

            return true;
        } catch (error) {
            console.error(`[DriveService] Failed to set public permissions:`, error.message);
            // Non-fatal, return false but don't crash
            return false;
        }
    }

    /**
     * Search Google Drive based on a query and extract text from matching docs
     */
    async searchDrive(user, query) {
        try {
            const drive = this.getDriveClient(user);
            console.log(`[DriveService] Searching drive for query: "${query}"`);

            // Escape single quotes for the query to avoid API errors
            const safeQuery = query.replace(/'/g, "\\'");
            
            // Search for files containing the query (exclude folders)
            const listRes = await drive.files.list({
                q: `fullText contains '${safeQuery}' and mimeType != 'application/vnd.google-apps.folder'`,
                fields: 'files(id, name, mimeType, webViewLink)',
                pageSize: 3, // Only pull top 3 to avoid massive LLM context overload
                orderBy: 'relevance' // Sort by Google's relevance engine
            });

            const files = listRes.data.files || [];
            if (files.length === 0) {
                return `[Google Drive Data] No relevant files found in Drive for query: "${query}".`;
            }

            let compiledContext = `### [GOOGLE DRIVE CONTEXT FOR: "${query}"] ###\\n\\n`;

            for (const file of files) {
                compiledContext += `--- Document: ${file.name} ---\\n`;
                compiledContext += `Link: ${file.webViewLink}\\n`;
                
                try {
                    let textContent = "";
                    
                    // Google Workspace Documents require "export"
                    if (file.mimeType.includes('google-apps.document')) {
                        const exportRes = await drive.files.export({
                            fileId: file.id,
                            mimeType: 'text/plain'
                        });
                        textContent = exportRes.data;
                    } 
                    // Spreadsheets
                    else if (file.mimeType.includes('google-apps.spreadsheet')) {
                        const exportRes = await drive.files.export({
                            fileId: file.id,
                            mimeType: 'text/csv'
                        });
                        textContent = exportRes.data;
                    }
                    // Presentations
                    else if (file.mimeType.includes('google-apps.presentation')) {
                        const exportRes = await drive.files.export({
                            fileId: file.id,
                            mimeType: 'text/plain'
                        });
                        textContent = exportRes.data;
                    }
                    // Plain text files
                    else if (file.mimeType.includes('text/plain') || file.mimeType.includes('application/json')) {
                        const getRes = await drive.files.get({
                            fileId: file.id,
                            alt: 'media'
                        }, { responseType: 'text' });
                        textContent = getRes.data;
                    } else {
                        textContent = `[Binary or Unsupported format: ${file.mimeType}. Cannot extract text automatically.]`;
                    }

                    // Trim to avoid massive context blowouts
                    const maxChars = 2000;
                    if (textContent && textContent.length > maxChars) {
                        textContent = textContent.substring(0, maxChars) + `... [TRUNCATED for context size]`;
                    }
                    
                    compiledContext += `Extracted Content:\\n${textContent || "Empty document"}\\n\\n`;
                } catch (e) {
                    console.warn(`[DriveService] Failed to extract text for ${file.name}:`, e.message);
                    compiledContext += `Extracted Content: [Failed to extract: ${e.message}]\\n\\n`;
                }
            }

            return compiledContext;
        } catch (error) {
            console.error("[DriveService] Failed to search Drive:", error.message);
            return `[Google Drive Error] Could not retrieve Drive context: ${error.message}`;
        }
    }
}

module.exports = new GoogleDriveService();
