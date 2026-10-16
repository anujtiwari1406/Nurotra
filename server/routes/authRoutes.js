const express = require("express");
const router = express.Router();
const { registerUser, loginUser, getMe, verifyOtp, resendOtp, submitOnboarding, preflightCheck, deleteMe } = require("../controllers/authController");
const rateLimit = require("express-rate-limit");

// [SECURITY] Rate Limiting for Authentication Endpoints
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 20, // Limit each IP to 20 auth requests per `window`
    message: "Too many authentication attempts from this IP, please try again after 15 minutes",
    standardHeaders: true,
    legacyHeaders: false,
});

router.post("/preflight", preflightCheck); // Public role-gate check (runs before auth)

router.post("/register", authLimiter, registerUser);
router.post("/login", authLimiter, loginUser);
router.post("/verify-otp", authLimiter, verifyOtp);
router.post("/resend-otp", authLimiter, resendOtp);
// Google Auth
const passport = require("passport");
const jwt = require("jsonwebtoken");

// 1. Redirect to Google
router.get(
    "/google",
    passport.authenticate("google", { 
        scope: ["profile", "email"],
        accessType: "offline",
        prompt: "consent"
    })
);

// 2. Callback from Google
router.get(
    "/google/callback",
    (req, res, next) => {
        passport.authenticate("google", { session: false }, (err, user, info) => {
            // Support comma-separated list, take the first one or default to localhost
            const rawURL = process.env.CLIENT_URL || "http://localhost:5173";
            const clientURL = rawURL.split(',')[0].trim();

            // Handle Errors (including our custom EmailExists)
            if (err) {
                console.error("Google Auth Error:", err);
                const safeMsg = encodeURIComponent(err.message || 'Server Error');
                return res.redirect(`${clientURL}/#/login?error=ServerErr&details=${safeMsg}`);
            }

            // Handle "false" user (rejected login)
            if (!user) {
                // If we passed a message in passport.js, use it
                const errorType = info && info.message ? info.message : 'AuthFailed';
                return res.redirect(`${clientURL}/#/login?error=${encodeURIComponent(errorType)}`);
            }

            // Success
            try {
                const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
                    expiresIn: "30d",
                });
                res.redirect(`${clientURL}/#/login?token=${token}`);
            } catch (error) {
                console.error("Token Gen Error:", error);
                res.redirect(`${clientURL}/#/login?error=TokenError`);
            }
        })(req, res, next);
    }
);



// Get current user
const { protect } = require("../middleware/authMiddleware");
// const { registerUser, loginUser, getMe } = require("../controllers/authController"); // Already imported
router.get("/me", protect, getMe);
router.delete("/me", protect, deleteMe);
router.post("/onboarding", protect, submitOnboarding);

module.exports = router;
