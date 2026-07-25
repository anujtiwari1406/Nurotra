/**
 * Centralized URL Helper for Nurotra
 * Resolves API and client URLs dynamically based on environment configuration.
 */

const getBackendUrl = (req) => {
    if (process.env.BACKEND_URL) return process.env.BACKEND_URL;
    
    // Support API_URL from orchestrator or other tools
    if (process.env.API_URL) {
        try {
            return process.env.API_URL.split(',')[0].trim().replace(/\/api$/, "");
        } catch (e) {
            console.error("Error parsing API_URL:", e);
        }
    }

    if (req) {
        // Trust x-forwarded-proto if behind a proxy (like Render/Heroku)
        const protocol = req.headers['x-forwarded-proto'] || req.protocol;
        return `${protocol}://${req.get('host')}`;
    }
    
    return process.env.NODE_ENV === "production" ? "https://nurotra.online" : "http://localhost:5000";
};

const getClientUrl = () => {
    if (process.env.CLIENT_URL) {
        return process.env.CLIENT_URL.split(',')[0].trim();
    }
    return process.env.NODE_ENV === "production" ? "https://nurotra.online" : "http://localhost:5173";
};

module.exports = {
    getBackendUrl,
    getClientUrl
};
