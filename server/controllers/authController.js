const User = require("../models/User");
const { logEvent } = require("../utils/eventLogger");

const Brand = require("../models/Brand");
const Influencer = require("../models/Influencer");
const PendingUser = require("../models/PendingUser");
const Waitlist = require("../models/Waitlist");
const { isDomainAllowed } = require("../utils/domainFilter");
const jwt = require("jsonwebtoken");
const sendEmail = require("../utils/sendEmail");

// ─── Profession classification ────────────────────────────────────────────────
// Keywords that indicate a non-professional (student/learner) profile.
const RESTRICTED_KEYWORDS = [
    "student", "undergraduate", "undergrad", "btech", "b.tech", "bsc", "b.sc",
    "graduation", "graduate student", "grad student", "high school", "school",
    "intern", "fresher", "learner", "trainee", "college", "university student",
    "mtech", "m.tech", "msc", "m.sc", "mba student", "phd student",
    "engineering student", "medical student"
];

/**
 * Classifies a profession string.
 * Returns true if the profession is restricted (student-like).
 */
const isProfessionRestricted = (profession) => {
    if (!profession) return false;
    const lower = profession.toLowerCase().trim();
    return RESTRICTED_KEYWORDS.some(kw => lower.includes(kw));
};

// Generate JWT
const generateToken = (id) => {
    return jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: "30d" });
};

// @desc    Register new user & Send OTP
// @route   POST /api/auth/register
// @access  Public
const registerUser = async (req, res) => {
    const { name, email, password, role } = req.body;

    try {
        if (role === "admin") {
            return res.status(403).json({ message: "Admin registration is restricted." });
        }

        // 1. Check if user is already in the main collection (Verified)
        const userExists = await User.findOne({ email });
        if (userExists && userExists.isVerified) {
            return res.status(400).json({ message: "User already exists" });
        }

        // 2. Clean up "ghost" users from previous system (Unverified records in main User collection)
        if (userExists && !userExists.isVerified) {
            // This cleans up the mess from the previous implementation
            await User.deleteOne({ _id: userExists._id });
            await Brand.deleteOne({ userId: userExists._id });
            await Influencer.deleteOne({ userId: userExists._id });
        }

        // Individual ban check (replaces old domain filter)
        if (!isDomainAllowed(email)) {
            return res.status(403).json({ message: "Access denied for this account." });
        }

        // 3. Generate OTP
        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        const otpExpires = Date.now() + 10 * 60 * 1000; // 10 Minutes

        // 4. Save to PendingUser collection (Temporary)
        // Upsert so if they try again, we just restart the timer and update the info
        const uniqueId = Date.now().toString();
        const pendingUser = await PendingUser.findOneAndUpdate(
            { email },
            { name, email, password, role, uniqueId, otp, otpExpires, createdAt: Date.now() },
            { upsert: true, new: true }
        );

        if (pendingUser) {
            // 5. Send OTP Email
            const message = `
                <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
                    <h2 style="color: #6366f1;">Verify Your Email</h2>
                    <p>Hi ${pendingUser.name},</p>
                    <p>Thank you for signing up for Nurotra. Please use the code below to verify your email address:</p>
                    <h1 style="font-size: 32px; letter-spacing: 5px; color: #333;">${otp}</h1>
                    <p>This code expires in 10 minutes.</p>
                </div>
            `;

            try {
                await sendEmail({
                    email: pendingUser.email,
                    subject: "Nurotra - Your Verification Code",
                    message,
                });

                res.status(201).json({
                    message: "OTP sent to your email. Please verify to complete registration.",
                    email: pendingUser.email
                });
            } catch (emailError) {
                console.error("Email send failed:", emailError);
                res.status(201).json({
                    message: "Registration recorded, but email failed to send. Please try resending OTP.",
                    email: pendingUser.email
                });
            }
        } else {
            res.status(400).json({ message: "Invalid user data" });
        }
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Verify OTP & Commit User
// @route   POST /api/auth/verify-otp
// @access  Public
const verifyOtp = async (req, res) => {
    const { email, otp } = req.body;

    try {
        // 1. Check main User collection (in case already verified)
        const existingUser = await User.findOne({ email });
        if (existingUser && existingUser.isVerified) {
            return res.status(200).json({ message: "User already verified", token: generateToken(existingUser._id), user: existingUser });
        }

        // 2. Check PendingUser collection
        const pendingUser = await PendingUser.findOne({ email });

        if (!pendingUser) {
            return res.status(404).json({ message: "No pending registration found for this email. Please sign up again." });
        }

        if (pendingUser.otp === otp && pendingUser.otpExpires > Date.now()) {
            // 3. Move data to main collections (Real Registration)
            const newUser = await User.create({
                name: pendingUser.name,
                email: pendingUser.email,
                password: pendingUser.password, // This will be RE-HASHED by User model's pre-save hook?
                // Wait, if password was already hashed in PendingUser (if we used a hook there), 
                // we should be careful. But User.js has a pre-save hook.
                role: pendingUser.role,
                uniqueId: pendingUser.uniqueId,
                isVerified: true
            });

            if (newUser) {
                // Create profiles
                if (newUser.role === 'brand') {
                    await Brand.create({
                        userId: newUser._id,
                        nuroId: newUser.uniqueId,
                        website: "https://pending",
                        contact: newUser.email
                    });
                } else if (newUser.role === 'influencer') {
                    await Influencer.create({
                        userId: newUser._id,
                        nuroId: newUser.uniqueId,
                        email: newUser.email,
                        primaryPlatform: "Other",
                        platformUrl: "https://pending",
                        followers: "Pending"
                    });
                }

                // 4. Delete pending record
                await PendingUser.deleteOne({ _id: pendingUser._id });

                // Log discovery/activation
                await logEvent(newUser._id, "apk_installed", { role: newUser.role });

                res.status(200).json({
                    _id: newUser._id,
                    name: newUser.name,
                    email: newUser.email,
                    role: newUser.role,
                    uniqueId: newUser.uniqueId,
                    profileImg: newUser.profileImg,
                    totalCollabs: 0,
                    successfulCollabs: 0,
                    onboarding_completed: newUser.onboarding_completed,
                    token: generateToken(newUser._id),
                });
            }
        } else {
            res.status(400).json({ message: "Invalid or expired OTP" });
        }
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Resend OTP
// @route   POST /api/auth/resend-otp
// @access  Public
const resendOtp = async (req, res) => {
    const { email } = req.body;
    try {
        // Only resend if they are in Pending collection
        const pendingUser = await PendingUser.findOne({ email });

        if (!pendingUser) {
            const user = await User.findOne({ email });
            if (user && user.isVerified) {
                return res.status(400).json({ message: "Account already verified. Please login." });
            }
            return res.status(404).json({ message: "No pending registration found. Please sign up again." });
        }

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        pendingUser.otp = otp;
        pendingUser.otpExpires = Date.now() + 10 * 60 * 1000;
        pendingUser.createdAt = Date.now(); // Reset TTL
        await pendingUser.save();

        const message = `
            <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
                <h2 style="color: #6366f1;">New Verification Code</h2>
                <p>Here is your new verification code:</p>
                <h1 style="font-size: 32px; letter-spacing: 5px; color: #333;">${otp}</h1>
            </div>
        `;

        await sendEmail({
            email: pendingUser.email,
            subject: "Nurotra - Resend Verification Code",
            message,
        });

        res.status(200).json({ message: "OTP resent successfully" });
    } catch (error) {
        console.error("Resend OTP Error:", error);
        res.status(500).json({ message: error.message });
    }
};

// @desc    Authenticate a user
// @route   POST /api/auth/login
// @access  Public
const loginUser = async (req, res) => {
    const { email, password } = req.body;

    try {
        const user = await User.findOne({ email });

        if (user && (await user.matchPassword(password))) {
            // With the new system, only verified users exist in the User collection
            // but we keep the check for backward compatibility/safety
            if (user.isVerified === false) {
                return res.status(403).json({ message: "Email not verified. Please verify your email.", isVerified: false });
            }

            const isSlackConnected = !!(user.slackBotAccessToken || user.slackUserId);
            res.json({
                _id: user._id,
                name: user.name,
                email: user.email,
                role: user.role,
                uniqueId: user.uniqueId,
                profileImg: user.profileImg,
                totalCollabs: user.totalCollabs || 0,
                successfulCollabs: user.successfulCollabs || 0,
                gmailEmail: user.gmailEmail,
                onboarding_completed: user.onboarding_completed,
                isSlackConnected,
                slackConnected: isSlackConnected,
                slackUserId: user.slackUserId || null,
                slackIntegration: user.slackBotAccessToken ? { connected: true, accessToken: user.slackBotAccessToken } : null,
                token: generateToken(user._id),
            });

            // Log login
            await logEvent(user._id, "login");
        } else {
            res.status(401).json({ message: "Invalid email or password" });
        }
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get current user data
// @route   GET /api/auth/me
// @access  Private
const getMe = async (req, res) => {
    try {
        const user = await User.findById(req.user._id);
        const isSlackConnected = !!(user.slackBotAccessToken || user.slackUserId);
        res.status(200).json({
            _id: user._id,
            name: user.name,
            email: user.email,
            role: user.role,
            uniqueId: user.uniqueId,
            profileImg: user.profileImg,
            totalCollabs: user.totalCollabs || 0,
            successfulCollabs: user.successfulCollabs || 0,
            gmailEmail: user.gmailEmail,
            onboarding_completed: user.onboarding_completed,
            isSlackConnected,
            slackConnected: isSlackConnected,
            slackUserId: user.slackUserId || null,
            slackIntegration: user.slackBotAccessToken ? { connected: true, accessToken: user.slackBotAccessToken } : null,
            token: req.headers.authorization.split(" ")[1] // Echo back token or just rely on client having it
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
}


// @desc    Submit onboarding profile data
// @route   POST /api/auth/onboarding
// @access  Private
const submitOnboarding = async (req, res) => {
    try {
        const { fullName, age, nationality, profession } = req.body;
        
        if (!fullName || !age || !nationality || !profession) {
            return res.status(400).json({ message: "All fields are required" });
        }

        if (age < 13 || age > 120) {
            return res.status(400).json({ message: "Age must be between 13 and 120" });
        }

        const user = await User.findById(req.user._id);
        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }

        if (user.onboarding_completed) {
            return res.status(400).json({ message: "Onboarding already completed" });
        }

        user.fullName = fullName;
        user.age = age;
        user.nationality = nationality;
        user.profession = profession;
        user.onboarding_completed = true;

        await user.save();

        res.status(200).json({
            _id: user._id,
            name: user.name,
            email: user.email,
            role: user.role,
            uniqueId: user.uniqueId,
            profileImg: user.profileImg,
            totalCollabs: user.totalCollabs || 0,
            successfulCollabs: user.successfulCollabs || 0,
            gmailEmail: user.gmailEmail,
            onboarding_completed: user.onboarding_completed,
            token: req.headers.authorization ? req.headers.authorization.split(" ")[1] : ""
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Pre-flight profession check (runs BEFORE account creation)
// @route   POST /api/auth/preflight
// @access  Public
const preflightCheck = async (req, res) => {
    try {
        const { name, profession } = req.body;

        if (!name || !profession) {
            return res.status(400).json({ message: "Name and profession are required." });
        }

        const restricted = isProfessionRestricted(profession);

        if (restricted) {
            // Record the submission to Waitlist for analytics + 24hr cooldown
            await Waitlist.create({
                name: name.trim(),
                email: `preflight_${Date.now()}@nurotra.internal`, // placeholder — no email yet
                authType: "preflight",
                gateType: "role",
                profession: profession.trim(),
                status: "pending",
                submittedAt: new Date()
            });

            return res.status(200).json({
                allowed: false,
                reason: "role_restricted",
                message: "Thank you for your interest. We will notify you as soon as Nurotra's access expands to your domain."
            });
        }

        return res.status(200).json({ allowed: true });
    } catch (error) {
        console.error("Preflight check error:", error);
        res.status(500).json({ message: error.message });
    }
};

// @desc    Delete current user and all associated data
// @route   DELETE /api/auth/me
// @access  Private
const deleteMe = async (req, res) => {
    try {
        const userId = req.user._id;
        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }

        const Chat = require("../models/Chat");
        const Message = require("../models/Message");
        const Deliverable = require("../models/Deliverable");
        const NuroMemory = require("../models/NuroMemory");

        // Delete all associated data
        await Promise.all([
            User.deleteOne({ _id: userId }),
            Brand.deleteMany({ userId: userId }),
            Influencer.deleteMany({ userId: userId }),
            Deliverable.deleteMany({ userId: userId }),
            NuroMemory.deleteMany({ userId: userId }),
            Message.deleteMany({ sender: userId }),
            Chat.deleteMany({ users: userId }),
            PendingUser.deleteOne({ email: user.email })
        ]);

        res.status(200).json({ message: "Account and all associated data successfully deleted" });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = { registerUser, loginUser, getMe, verifyOtp, resendOtp, submitOnboarding, preflightCheck, deleteMe };
