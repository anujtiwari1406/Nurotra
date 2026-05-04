const fs = require('fs');
const path = require('path');

const LOG_FILE = path.join(__dirname, 'pipeline_debug.log');

const log = (message, data = null) => {
    const timestamp = new Date().toISOString();
    const logMessage = `[${timestamp}] ${message} ${data ? JSON.stringify(data, null, 2) : ''}\n---\n`;
    fs.appendFileSync(LOG_FILE, logMessage);
    console.log(`[PIPELINE_LOG] ${message}`);
};

module.exports = { log };
