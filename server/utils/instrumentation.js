const fs = require('fs');
const path = require('path');

const LOG_FILE = path.join(__dirname, 'pipeline_debug.log');

const log = (message, data = null) => {
    const timestamp = new Date().toISOString();
    const logMessage = `[${timestamp}] ${message} ${data ? JSON.stringify(data, null, 2) : ''}\n---\n`;
    try {
        fs.appendFileSync(LOG_FILE, logMessage);
    } catch {
        // Never allow non-critical file logging (e.g., OneDrive file locks) to crash the pipeline
    }
    console.log(`[PIPELINE_LOG] ${message}`);
};

module.exports = { log };
