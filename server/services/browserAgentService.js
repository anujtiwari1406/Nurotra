const puppeteer = require('puppeteer');

class BrowserAgentService {
    constructor() {
        this.browser = null;
        this.page = null;
        this.socket = null; // We'll inject socket.io for real-time streaming
        this.sessions = new Map();
    }

    /**
     * Initializes the Socket.IO instance for broadcasting
     */
    setSocket(io) {
        this.io = io;
    }

    /**
     * Emit an event to the frontend
     */
    emitLog(sessionId, message, type = 'info', metadata = {}) {
        console.log(`[BrowserAgent] ${message}`);
        if (this.io) {
            this.io.to(sessionId).emit('browser:log', { message, type, ...metadata, timestamp: Date.now() });
        }
    }

    /**
     * Emit a screenshot to the frontend
     */
    emitScreenshot(sessionId, base64Image) {
        if (this.io) {
            this.io.to(sessionId).emit('browser:screenshot', { image: `data:image/jpeg;base64,${base64Image}`, timestamp: Date.now() });
        }
    }

    /**
     * Start a new browser session
     */
    async launchSession(sessionId) {
        this.emitLog(sessionId, 'Launching browser session...', 'system');
        
        try {
            const browser = await puppeteer.launch({
                headless: true, // Use new headless mode
                args: [
                    '--no-sandbox',
                    '--disable-setuid-sandbox',
                    '--disable-dev-shm-usage',
                    '--disable-accelerated-2d-canvas',
                    '--disable-gpu',
                    '--window-size=1280,800'
                ],
                defaultViewport: { width: 1280, height: 800 }
            });

            const page = await browser.newPage();
            // Set user agent to avoid bot detection on some sites
            await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
            
            this.sessions.set(sessionId, { browser, page });
            this.emitLog(sessionId, 'Browser session established.', 'success');
            return true;
        } catch (error) {
            this.emitLog(sessionId, `Failed to launch browser: ${error.message}`, 'error');
            throw error;
        }
    }

    /**
     * Close a browser session
     */
    async closeSession(sessionId) {
        const session = this.sessions.get(sessionId);
        if (session) {
            this.emitLog(sessionId, 'Closing browser session...', 'system');
            await session.browser.close();
            this.sessions.delete(sessionId);
            this.emitLog(sessionId, 'Session terminated.', 'info');
        }
    }

    /**
     * Get current page for session
     */
    getPage(sessionId) {
        const session = this.sessions.get(sessionId);
        if (!session) throw new Error(`No active browser session for ID: ${sessionId}`);
        return session.page;
    }

    /**
     * Action: Navigate to URL
     */
    async navigateTo(sessionId, url) {
        const page = this.getPage(sessionId);
        this.emitLog(sessionId, `Navigating to: ${url}`, 'action');
        
        // Add protocol if missing
        const fullUrl = url.startsWith('http') ? url : `https://${url}`;
        
        await page.goto(fullUrl, { waitUntil: 'networkidle2', timeout: 30000 });
        this.emitLog(sessionId, `Page loaded: ${await page.title()}`, 'success');
        
        return await this.captureState(sessionId);
    }

    /**
     * Action: Click an element by fuzzy text or selector
     */
    async clickElement(sessionId, selectorOrText) {
        const page = this.getPage(sessionId);
        this.emitLog(sessionId, `Clicking on: ${selectorOrText}`, 'action');
        
        // First try it as a CSS selector
        try {
            await page.waitForSelector(selectorOrText, { timeout: 2000 });
            await page.click(selectorOrText);
        } catch (e) {
            // Fallback: try finding by text content (XPath)
            try {
                const elements = await page.$x(`//*[contains(text(), '${selectorOrText}')]`);
                if (elements.length > 0) {
                    await elements[0].click();
                } else {
                    throw new Error(`Could not find element matching "${selectorOrText}"`);
                }
            } catch (err) {
                this.emitLog(sessionId, `Click failed: ${err.message}`, 'error');
                throw err;
            }
        }
        
        // Wait for potential navigation or DOM update
        await new Promise(resolve => setTimeout(resolve, 2000));
        return await this.captureState(sessionId);
    }

    /**
     * Action: Type text into an element
     */
    async typeText(sessionId, selectorOrText, text) {
        const page = this.getPage(sessionId);
        this.emitLog(sessionId, `Typing into: ${selectorOrText}`, 'action');
        
        try {
            await page.waitForSelector(selectorOrText, { timeout: 2000 });
            await page.click(selectorOrText, { clickCount: 3 }); // Select all
            await page.keyboard.press('Backspace'); // Clear current
            await page.type(selectorOrText, text, { delay: 50 });
        } catch (e) {
            this.emitLog(sessionId, `Typing failed: ${e.message}`, 'error');
            throw e;
        }

        return await this.captureState(sessionId);
    }

    /**
     * Action: Press a key (like Enter)
     */
    async pressKey(sessionId, key) {
        const page = this.getPage(sessionId);
        this.emitLog(sessionId, `Pressing key: ${key}`, 'action');
        await page.keyboard.press(key);
        await new Promise(resolve => setTimeout(resolve, 2000));
        return await this.captureState(sessionId);
    }

    /**
     * Action: Capture State (Screenshot + Minimal DOM)
     */
    async captureState(sessionId) {
        const page = this.getPage(sessionId);
        
        // Take screenshot
        const screenshotBuffer = await page.screenshot({ type: 'jpeg', quality: 50, encoding: 'base64' });
        this.emitScreenshot(sessionId, screenshotBuffer);

        // Get simplified DOM representation for the AI to read
        // It injects a script, grabs all interactive elements (a, button, input)
        const interactiveElements = await page.evaluate(() => {
            const elements = Array.from(document.querySelectorAll('a, button, input, textarea, [role="button"]'));
            return elements.map(el => {
                const rect = el.getBoundingClientRect();
                // Only return visible elements
                if (rect.width > 0 && rect.height > 0) {
                    return {
                        tag: el.tagName.toLowerCase(),
                        text: el.innerText || el.value || el.placeholder || el.getAttribute('aria-label') || '',
                        id: el.id,
                        class: el.className,
                        type: el.type || '',
                        href: el.href || ''
                    };
                }
                return null;
            }).filter(Boolean);
        });

        // Give basic context
        const context = {
            url: await page.url(),
            title: await page.title(),
            interactiveElements: interactiveElements.slice(0, 50) // Cap to avoid huge prompt
        };

        return { screenshot: screenshotBuffer, context };
    }
}

module.exports = new BrowserAgentService();
