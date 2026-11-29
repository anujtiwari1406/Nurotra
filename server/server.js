const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

// [SECURITY] Strict Environment Variable Validation
const requiredEnvVars = [
    "MONGO_URI",
    "JWT_SECRET",
    "PORT"
];

const missingEnvVars = requiredEnvVars.filter(envVar => !process.env[envVar]);
if (missingEnvVars.length > 0) {
    console.error(`\n[CRITICAL] Application failed to start due to missing environment variables: ${missingEnvVars.join(", ")}`);
    process.exit(1);
}

// [FIX] Force default timezone to IST (Asia/Kolkata) for production servers that default to UTC.
// This ensures that LLM temporal context and JS date math aligns with the user's local time.
process.env.TZ = process.env.TZ || "Asia/Kolkata";
const express = require("express");
const cors = require("cors");
const connectDB = require("./config/db");
const mongoose = require("mongoose");
const crypto = require("crypto");

const helmet = require("helmet");
const compression = require("compression");
const rateLimit = require("express-rate-limit");

const app = express();
app.set("trust proxy", 1);

// ─── Create HTTP server + Socket.IO FIRST so io is available for req.io middleware ───
const server = require('http').createServer(app);

// Production CORS Configuration
const allowedOrigins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:5174",
    "https://nurotra.online",
    "https://www.nurotra.online",
    "https://nurotra.vercel.app"
];

if (process.env.CLIENT_URL) {
    process.env.CLIENT_URL.split(',').forEach(url => allowedOrigins.push(url.trim()));
}
if (process.env.VERCEL_URL) {
    allowedOrigins.push(process.env.VERCEL_URL);
}
if (process.env.API_URL) {
    try {
        const apiUrlObj = new URL(process.env.API_URL);
        allowedOrigins.push(apiUrlObj.origin);
    } catch (e) {
        const cleanUrl = process.env.API_URL.replace(/\/api$/, "").trim();
        allowedOrigins.push(cleanUrl);
    }
}
allowedOrigins.push("http://localhost:5000");
allowedOrigins.push("http://127.0.0.1:5000");

const finalOrigins = [...new Set(allowedOrigins.filter(Boolean))];
const allowedOriginSet = new Set(finalOrigins);

const isOriginAllowed = (origin) => {
    if (!origin || origin === 'null') return true;
    if (allowedOriginSet.has(origin)) return true;
    if (origin.startsWith('chrome-extension://')) return true;
    if (process.env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
        return true;
    }
    return false;
};

const io = require('socket.io')(server, {
    cors: {
        origin: (origin, callback) => {
            if (isOriginAllowed(origin)) {
                return callback(null, true);
            }
            callback(new Error('Not allowed by CORS for Socket.IO'));
        },
        methods: ["GET", "POST"],
        credentials: true
    },
    transports: ['polling', 'websocket'],
    pingTimeout: 60000,
    pingInterval: 25000
});

// Attach Socket Handler & expose io on app
require("./socket/socketHandler")(io);
app.set("socketio", io);

// ─── Express Middleware ───
// [SECURITY] Strict Helmet Configuration
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", "data:", "https:"],
            connectSrc: ["'self'", "https:", "wss:"],
            fontSrc: ["'self'", "https:", "data:"],
            objectSrc: ["'none'"],
            upgradeInsecureRequests: [],
        },
    },
    hsts: { maxAge: 31536000, includeSubDomains: true, preload: true }, // 1 Year
    frameguard: { action: "deny" }, // X-Frame-Options: DENY
    xContentTypeOptions: true,      // X-Content-Type-Options: nosniff
    crossOriginEmbedderPolicy: false // Set false if it blocks external assets
}));
app.use(compression());
app.use(express.json({ limit: '200mb' }));
app.use(express.urlencoded({ limit: '200mb', extended: true }));

app.use(cors({
    origin: (origin, callback) => {
        if (isOriginAllowed(origin)) {
            callback(null, true);
        } else {
            console.warn(`Blocked CORS request from: ${origin}`);
            callback(new Error('Not allowed by CORS'));
        }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'x-socket-id'],
    exposedHeaders: ['Content-Disposition']
}));

// [SECURITY] Global API Rate Limiter (protects against abuse while allowing normal app & webhook traffic)
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.path.startsWith('/health') || req.path.startsWith('/external'),
    message: { message: "Too many requests from this IP, please try again later." }
});
app.use("/api", apiLimiter);

// REQUEST MONITOR — dev only. In production this creates excessive noise.
if (process.env.NODE_ENV !== 'production') {
    app.use((req, res, next) => {
        console.log(`[Request] ${new Date().toISOString().split('T')[1].split('.')[0]} | ${req.method} ${req.url} | From: ${req.headers.origin || 'Unknown'}`);
        next();
    });
}

const passport = require("./config/passport");
app.use(passport.initialize());

// GLOBAL CRASH PREVENTION
process.on('uncaughtException', (err) => {
    console.error(`\n[CRITICAL] Uncaught Exception: ${err.message}`);
    console.error(err.stack);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error(`\n[CRITICAL] Unhandled Rejection at: ${promise}, reason: ${reason}`);
});

// ─── INJECT SOCKET.IO INTO EVERY REQUEST (must be before routes) ───
app.use((req, res, next) => {
    req.io = io;
    next();
});

// ─── Routes ───
app.use("/api/auth", require("./routes/authRoutes"));
app.use("/api/brand", require("./routes/brandRoutes"));
app.use("/api/influencer", require("./routes/influencerRoutes"));
app.use("/api/match", require("./routes/matchRoutes"));
app.use("/api/chat", require("./routes/chatRoutes"));
// VAPID keys initialization for Web Push Notifications
const webpush = require("web-push");
if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
    const vapidKeys = webpush.generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = vapidKeys.publicKey;
    process.env.VAPID_PRIVATE_KEY = vapidKeys.privateKey;
    if (process.env.NODE_ENV === 'production') {
        console.warn("⚠️ [WebPush] VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY not set in production — generated ephemeral keys (subscriptions will reset on restart).");
    } else {
        console.log("🔑 [WebPush] Auto-generated VAPID keys for Web Push Notifications.");
    }
}

app.use("/api/message", require("./routes/messageRoutes"));
app.use("/api/upload", require("./routes/uploadRoutes"));
app.use("/api/nuro", require("./routes/nuroRoutes"));
app.use("/api/docs-agent", require("./routes/docsAgentRoutes"));
app.use("/api/workspace", require("./routes/workspaceRoutes"));
app.use("/api/deliverables", require("./routes/deliverableRoutes"));
app.use("/api/health", require("./routes/healthRoutes"));
app.use("/api/admin", require("./routes/adminRoutes"));
app.use("/api/analytics", require("./routes/analyticsRoutes"));
app.use("/api/time-agent", require("./routes/timeAgentRoutes"));
app.use("/api/orchestrator", require("./routes/orchestratorRoutes"));
app.use("/api/execution", require("./routes/executionRoutes"));
app.use("/api/communication", require("./routes/communicationRoutes"));
app.use("/api/notifications", require("./routes/notificationRoutes"));
app.use("/api/integrations", require("./routes/integrationRoutes"));
app.use("/api/resources", require("./routes/resourceRoutes"));
app.use("/api/action-agent", require("./routes/actionAgentRoutes"));
app.use("/api/actions", require("./routes/actionRoutes"));
app.use("/api/external", require("./routes/communicationWebhookRoutes"));

// Return JSON 404 for unknown API routes before SPA fallback
app.use("/api", (req, res) => {
    res.status(404).json({ message: "API endpoint not found." });
});

if (process.env.NODE_ENV === "production") {
    app.use(express.static(path.join(__dirname, "../dist")));
    app.get(/.*/, (req, res) => {
        res.sendFile(path.resolve(__dirname, "../", "dist", "index.html"));
    });
}

// [SECURITY] Global Error Handler with Correlation IDs (must be last)
app.use((err, req, res, next) => {
    const correlationId = `req-${crypto.randomUUID()}`;
    
    // Log the detailed error with the correlation ID server-side
    console.error(`[ERROR] Correlation ID: ${correlationId} | Route: ${req.method} ${req.url}`);
    console.error(err.stack);

    // Send generic error response to client to prevent leaking stack traces or internal paths
    res.status(err.status || 500).json({
        message: "An internal server error occurred.",
        correlationId: correlationId
    });
});

const PORT = process.env.PORT || 5000;
server.timeout = 900000;
server.headersTimeout = 910000;
server.keepAliveTimeout = 90000;

let crossUserInsightTimeout = null;
let crossUserInsightInterval = null;

// Listen immediately on PORT so HTTP server starts instantly without waiting for DB delay
server.listen(PORT, "0.0.0.0", () => {
    console.log(`\n================================================`);
    console.log(` NUROTRA BACKEND ACTIVE ON PORT ${PORT}`);
    console.log(` System Time: ${new Date().toISOString()}`);
    console.log(` OpenAI: ${process.env.OPENAI_API_KEY ? 'CONFIGURED' : 'MISSING'}`);
    console.log(`================================================\n`);

    // Connect Database asynchronously
    connectDB().then(() => {
        const ActionWorkflow = require("./models/ActionWorkflow");
        ActionWorkflow.updateMany(
            { status: { $in: ["running", "waiting", "intervention", "delayed", "retrying"] } },
            { $set: { status: "failed", activeMicroLog: "System restarted. Task terminated for stability." } }
        ).then(res => {
            if (res.modifiedCount > 0) {
                console.log(`\n[RECOVERY] Reset ${res.modifiedCount} stuck Action Agent tasks on startup.`);
            }
        }).catch(err => console.error("[RECOVERY] Failed to reset tasks:", err.message));

        // MissionExecution recovery for stale leases
        const executionStateService = require("./services/executionStateService");
        executionStateService.recoverStaleExecutions().catch(err => 
            console.error("[RECOVERY] Failed to recover stale executions:", err.message)
        );
    });

    // Start Background Workers only if not in testing mode
    if (process.env.NODE_ENV !== 'test') {
        // Start Temporal Worker (scheduled orchestrator missions)
        const temporalWorker = require("./services/temporalWorkerService");
        temporalWorker.start();

        // Start Email Digest Worker (background Gmail scraping + 3x daily digests)
        const emailDigestWorker = require("./services/emailDigestWorkerService");
        emailDigestWorker.start();

        // Start Follow-Up Worker (Phase 2 Follow-Up Tracker)
        const followUpWorker = require("./services/followUpWorkerService");
        followUpWorker.start();

        // Start Proactive Agency background listener
        require("./services/orchestratorService").startProactiveAgency();

        // Start Scheduled Task Worker (All-Day Multi-Task Orchestration)
        require("./services/timeAgentService").startScheduledTaskWorker();

        // Start Keep-Alive Trigger to prevent cold starts
        require("./services/keepAliveService").start();

        // Start Cross-User Workflow Pattern Aggregation (ALE Phase 3)
        const crossUserInsightService = require("./services/crossUserInsightService");
        crossUserInsightTimeout = setTimeout(() => {
            crossUserInsightService.aggregateWorkflowPatterns().catch(err =>
                console.warn("[CrossUserInsight] Initial aggregation skipped:", err.message)
            );
        }, 30000);
        crossUserInsightInterval = setInterval(() => {
            crossUserInsightService.aggregateWorkflowPatterns().catch(err =>
                console.warn("[CrossUserInsight] Scheduled aggregation error:", err.message)
            );
        }, 6 * 60 * 60 * 1000);
    }
});

// ─── Graceful Shutdown ───
let isShuttingDown = false;
const gracefulShutdown = (signal) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(`\n[SHUTDOWN] Received ${signal}. Closing server gracefully...`);

    if (crossUserInsightTimeout) clearTimeout(crossUserInsightTimeout);
    if (crossUserInsightInterval) clearInterval(crossUserInsightInterval);

    const forceExitTimer = setTimeout(() => {
        console.error("[SHUTDOWN] Forced exit after timeout.");
        process.exit(1);
    }, 10000);
    forceExitTimer.unref();

    server.close(async () => {
        try {
            await mongoose.connection.close(false);
            console.log("[SHUTDOWN] MongoDB connection closed. Exiting cleanly.");
            clearTimeout(forceExitTimer);
            process.exit(0);
        } catch (err) {
            console.error("[SHUTDOWN] Error closing MongoDB:", err.message);
            process.exit(1);
        }
    });
};

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

module.exports = app;
