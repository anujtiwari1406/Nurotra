# Nurotra AI Labs - Production Deployment Guide

> **⚠️ SECURITY WARNING: Git History Retention**
> If any API keys, passwords, or secrets were ever hardcoded in the codebase, removing them from the current files is not enough! The original secrets still exist in your Git commit history and can be discovered. **You must immediately rotate and revoke any previously exposed keys or passwords in your provider dashboards.**

This guide outlines the steps required to deploy Nurotra to a production environment. With the recent updates, the codebase dynamically resolves hostnames and configuration endpoints, making it fully ready for custom domains, reverse proxies, and separate frontend/backend hosting.

---

## 1. Environment Variables Configuration

To run Nurotra in production, you must set the following environment variables in your server's host provider (e.g., Render, Vercel, Railway, Heroku, AWS, VPS):

### Frontend Configuration (`.env` or Build Settings)
Vite requires client-side environment variables to be prefixed with `VITE_`.
* **`VITE_API_URL`**: The public URL of your Express backend API (e.g., `https://api.nurotra.com`). If frontend and backend are hosted on the same origin (e.g. Express serving the static `dist/` bundle), this can be left blank, and it will dynamically default to `window.location.origin`.

### Backend Configuration (`server/.env` or Service Settings)
* **`NODE_ENV`**: Set to `production`.
* **`PORT`**: The port where Express will listen (defaults to `5000` if not set).
* **`BACKEND_URL`**: The canonical public URL of your backend API (e.g., `https://api.nurotra.com`). This is required for background workers and callback redirects.
* **`CLIENT_URL`**: The canonical public URL of your React frontend app dashboard (e.g., `https://nurotra.com`). Multiple URLs can be comma-separated for CORS clearance.
* **`MONGO_URI`**: Production MongoDB Atlas connection string.
* **`JWT_SECRET`**: A cryptographically secure random string used to sign JSON Web Tokens.
* **`REDIS_HOST` & `REDIS_PORT` & `REDIS_PASSWORD`**: Redis instance credentials (required by BullMQ for background worker execution).

### External Integrations & API Keys
* **`OPENAI_API_KEY`** & **`GEMINI_API_KEY`**: API keys for AI agents.
* **`RESEND_API_KEY`** & **`EMAIL_FROM`**: Resend configuration for transactional email alerts.
* **`EMAIL_USER`** & **`EMAIL_PASS`**: SMTP configuration (if using Gmail SMTP instead of Resend).
* **`CLOUDINARY_CLOUD_NAME`**, **`CLOUDINARY_API_KEY`**, **`CLOUDINARY_API_SECRET`**: Media assets cloud storage.
* **`BROWSERLESS_URL`**: WebSocket URL for headless browser execution (e.g. `wss://chrome.browserless.io?token=YOUR_TOKEN`).
* **`GOOGLE_CLIENT_ID`** & **`GOOGLE_CLIENT_SECRET`**: Google Credentials for OAuth2 (Gmail, Google Drive, Calendar, OAuth Sign-In).

---

## 2. Google OAuth 2.0 Credentials Setup

For Google login and integrations (Gmail Sync, Drive, Calendar) to work correctly:
1. Go to the [Google Cloud Console](https://console.cloud.google.com/).
2. Select your project and navigate to **APIs & Services > Credentials**.
3. Under **OAuth 2.0 Client IDs**, edit your Web Client ID.
4. Update the **Authorized Redirect URIs** to match your production backend callback endpoints:
   - Add `https://<YOUR_BACKEND_DOMAIN>/api/integrations/google/callback`
   - Add `https://<YOUR_BACKEND_DOMAIN>/api/auth/google/callback`
5. Save changes. It may take a few minutes for Google to apply the updates globally.

---

## 3. Serving Frontend Static Files in Production

By default, Nurotra supports two main production hosting strategies:

### Strategy A: Mono-Host (Recommended)
The Express backend serves the React frontend static build assets.
1. Build the React app:
   ```bash
   npm run build
   ```
   This generates a `dist/` directory in the root.
2. Ensure your backend has `NODE_ENV=production` set. The Express server in `server/server.js` will automatically host files from `../dist` and handle single-page application (SPA) routing fallbacks.

### Strategy B: Split-Host
The React frontend is hosted on a static web service (like Vercel, Netlify, Cloudflare Pages), and the Express backend is hosted on a dynamic web service (like Render, AWS, VPS).
1. Deploy the frontend from the root directory. Configure your static hosting provider to redirect all URLs (`/*`) to `/index.html` (this is already configured in the root `vercel.json`).
2. Build settings: Set `VITE_API_URL` to your production backend URL (e.g. `https://api.nurotra.com`) in the build environment configuration of your frontend host.

---

## 4. Chrome Extension Custom Domain Configuration

If you deploy the Nurotra dashboard on a custom domain (e.g., `https://my-custom-nurotra.com`), the Chrome Extension needs to be allowed to run on this domain.

Update `nurotra-extension/manifest.json`:
1. Add your custom frontend URL to the `host_permissions` array:
   ```json
   "host_permissions": [
     "https://*.linkedin.com/*",
     ...
     "https://my-custom-nurotra.com/*"
   ]
   ```
2. Add your custom frontend URL to the `content_scripts` match array for `sync_script.js`:
   ```json
   "content_scripts": [
     ...
     {
       "matches": [
         "http://localhost:5173/*",
         "https://nurotra.online/*",
         "https://my-custom-nurotra.com/*"
       ],
       "js": ["sync_script.js"],
       "run_at": "document_idle"
     }
   ]
   ```
3. Reload/Reinstall the extension in Chrome (`chrome://extensions`).
4. Logging into your dashboard on the new custom domain will automatically trigger `sync_script.js`, which securely transmits the authentication token and the dynamic API endpoints to the extension worker.
