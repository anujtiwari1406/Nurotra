const https = require('https');
const http = require('http');

class KeepAliveService {
    start() {
        console.log('🔥 Keep-Alive Service started (Pinging every 10 mins to prevent cold starts).');
        // Ping every 10 minutes (600,000 ms)
        this.interval = setInterval(() => this.ping(), 10 * 60 * 1000);
    }

    ping() {
        // Use external API URL if available to hit the load balancer, otherwise fallback to local
        const baseUrl = process.env.API_URL || `http://localhost:${process.env.PORT || 5000}`;
        const endpoint = baseUrl.endsWith('/api/health') ? baseUrl : `${baseUrl.replace(/\/api$/, '').replace(/\/$/, '')}/api/health`;

        console.log(`[KeepAlive] Pinging ${endpoint} to keep platform warm...`);
        
        const client = endpoint.startsWith('https') ? https : http;
        
        client.get(endpoint, (res) => {
            if (res.statusCode === 200) {
                console.log(`[KeepAlive] Ping successful (200 OK).`);
            } else {
                console.log(`[KeepAlive] Ping received status ${res.statusCode}`);
            }
        }).on('error', (err) => {
            console.error(`[KeepAlive] Ping failed:`, err.message);
        });
    }

    stop() {
        if (this.interval) clearInterval(this.interval);
    }
}

module.exports = new KeepAliveService();
