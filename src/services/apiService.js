import axios from "axios";

import { API_BASE_URL } from "../config";

const BASE_URL = API_BASE_URL;
const API_URL = `${BASE_URL}/api/auth`;

// Create axios instance
const api = axios.create({
    baseURL: `${BASE_URL}/api`,
    timeout: 600000, // 10 minutes for long AI generation tasks
});

// Add token to headers if it exists
api.interceptors.request.use((config) => {
    try {
        const userStr = localStorage.getItem("nurotra_user");
        if (userStr) {
            const user = JSON.parse(userStr);
            if (user?.token) {
                config.headers.Authorization = `Bearer ${user.token}`;
            }
        }
    } catch (e) {
        console.error("Axios Request Interceptor: Error parsing user", e);
    }
    return config;
});

// Securely store user session without PII
const saveUserSession = (userData) => {
    if (!userData) return;
    const safeData = {
        token: userData.token,
        _id: userData._id,
        role: userData.role,
        onboarding_completed: userData.onboarding_completed
    };
    localStorage.setItem("nurotra_user", JSON.stringify(safeData));
};

// Handle 401 globally
api.interceptors.response.use(
    (response) => response,
    (error) => {
        if (error.response && error.response.status === 401) {
            console.warn("Global 401 detected: Session expired or unauthorized.");
            localStorage.removeItem("nurotra_user");
            if (!window.location.pathname.includes("/login")) {
                window.location.href = "/login?error=SessionExpired";
            }
        }
        return Promise.reject(error);
    }
);

export const authService = {
    register: async (userData) => {
        const response = await axios.post(`${API_URL}/register`, userData);
        return response.data;
    },

    login: async (userData) => {
        const response = await axios.post(`${API_URL}/login`, userData);
        if (response.data) {
            saveUserSession(response.data);
        }
        return response.data;
    },

    verifyOtp: async (email, otp) => {
        const response = await axios.post(`${API_URL}/verify-otp`, { email, otp });
        if (response.data && response.data.token) {
            saveUserSession(response.data);
        }
        return response.data;
    },

    logout: () => {
        localStorage.removeItem("nurotra_user");
    },

    resendOtp: async (email) => {
        const response = await axios.post(`${API_URL}/resend-otp`, { email });
        return response.data;
    },

    getMe: async (token) => {
        // Temporary set header just for this request if needed, 
        // OR rely on interceptor if we saved token to localStorage first
        const config = {
            headers: {
                Authorization: `Bearer ${token}`,
            },
        };
        const response = await axios.get(`${API_URL}/me`, config);
        // Ensure we save the full user data including token to local storage securely
        if (response.data) {
            const userData = { ...response.data, token };
            saveUserSession(userData);
            return userData;
        }
        return null;
    },

    submitOnboarding: async (data) => {
        // Using the api instance which handles the Authorization header automatically
        const response = await api.post("/auth/onboarding", data);
        if (response.data && response.data.token) {
            saveUserSession(response.data);
        }
        return response.data;
    }
};

export const profileService = {
    saveBrand: async (data, token) => {
        // Saving brand...
        const config = {
            headers: { Authorization: `Bearer ${token}` }
        };
        const response = await axios.post(`${API_URL.replace("/auth", "")}/brand`, data, config);
        return response.data;
    },
    saveInfluencer: async (data, token) => {
        const config = {
            headers: { Authorization: `Bearer ${token}` }
        };
        const response = await axios.post(`${API_URL.replace("/auth", "")}/influencer`, data, config);
        return response.data;
    },
    getBrand: async (token) => {
        const config = { headers: { Authorization: `Bearer ${token}` } };
        const response = await axios.get(`${API_URL.replace("/auth", "")}/brand`, config);
        return response.data;
    },
    getInfluencer: async (token) => {
        const config = { headers: { Authorization: `Bearer ${token}` } };
        const response = await axios.get(`${API_URL.replace("/auth", "")}/influencer`, config);
        return response.data;
    },
    getInfluencerById: async (userId) => {
        const response = await api.get(`/influencer/${userId}`);
        return response.data;
    },
    getBrandById: async (userId) => {
        const response = await api.get(`/brand/${userId}`);
        return response.data;
    }
};

export const matchService = {
    getBrandMatches: async (nuroId) => {
        const response = await api.post("/match/brand", { nuroId });
        return response.data;
    },
    getInfluencerMatches: async (nuroId) => {
        const response = await api.post("/match/influencer", { nuroId });
        return response.data;
    }
};


export const chatService = {
    accessChat: async (userId) => {
        const response = await api.post("/chat", { userId });
        return response.data;
    },
    fetchChats: async () => {
        const response = await api.get("/chat");
        return response.data;
    },
    sendMessage: async (content, chatId, attachments = [], type = "text") => {
        const response = await api.post("/message", { content, chatId, attachments, type });
        return response.data;
    },
    fetchMessages: async (chatId) => {
        const response = await api.get(`/message/${chatId}`);
        return response.data;
    },
    uploadFile: async (file) => {
        const formData = new FormData();
        formData.append("file", file);
        const response = await api.post("/upload", formData);
        return response.data;
    },
    recordCollaboration: async (chatId, status) => {
        const response = await api.post("/chat/collab/record", { chatId, status });
        return response.data;
    }
};


export const aiService = {
    suggestReplies: async (chatId) => {
        const response = await api.post("/chat/ai/suggest", { chatId });
        return response.data.suggestions;
    },
    generateOpener: async (matchContext) => {
        const response = await api.post("/chat/ai/opener", { matchContext });
        return response.data.opener;
    },
    enhanceText: async (text) => {
        const response = await api.post("/chat/ai/enhance", { text });
        return response.data.enhancedText;
    },
    summarizeChat: async (chatId) => {
        const response = await api.post("/chat/ai/summarize", { chatId });
        return response.data;
    },
    analyzeProfile: async (profileData) => {
        const response = await api.post("/chat/ai/analyze-profile", { profileData });
        return response.data;
    }
};

export const nuroService = {
    getMemory: async () => {
        const response = await api.get("/nuro/memory");
        return response.data;
    },
    getPublicMemory: async (userId) => {
        const response = await api.get(`/nuro/memory/${userId}`);
        return response.data;
    },
    saveFeedback: async (response, context) => {
        const res = await api.post("/nuro/feedback", { response, context });
        return res.data;
    },
    markGuideSeen: async (guideId) => {
        const res = await api.post("/nuro/guide-seen", { guideId });
        return res.data;
    }
};

export const adminService = {
    get: async (url, config) => {
        const response = await api.get(`/admin${url.startsWith('/') ? url : '/' + url}`, config);
        return response;
    },
    post: async (url, data, config) => {
        const response = await api.post(`/admin${url.startsWith('/') ? url : '/' + url}`, data, config);
        return response;
    },
    patch: async (url, data, config) => {
        const response = await api.patch(`/admin${url.startsWith('/') ? url : '/' + url}`, data, config);
        return response;
    },
    getStats: async (params) => {
        const response = await api.get("/admin/stats", { params });
        return response.data;
    },
    getUsers: async (params) => {
        const response = await api.get("/admin/users", { params });
        return response.data;
    },
    updateUser: async (userId, data) => {
        const response = await api.patch(`/admin/users/${userId}`, data);
        return response.data;
    },
    addNote: async (userId, data) => {
        const response = await api.post(`/admin/users/${userId}/notes`, data);
        return response.data;
    },
    getUserTimeline: async (userId) => {
        const response = await api.get(`/admin/users/${userId}/timeline`);
        return response.data;
    },
    triggerBulkAction: async (data) => {
        const response = await api.post(`/admin/bulk-action`, data);
        return response.data;
    }
};

export const timeAgentService = {
    planTask: async (prompt, history = []) => {
        const response = await api.post("/time-agent/plan", { prompt, history });
        return response.data;
    },
    getTasks: async () => {
        const response = await api.get("/time-agent/tasks");
        return response.data;
    },
    resumeTask: async (taskId) => {
        const response = await api.post("/time-agent/resume", { taskId });
        return response.data;
    }
};

export const workspaceService = {
    downloadFile: async (docId, fileName, format) => {
        try {
            const url = format
                ? `/workspace/download/${docId}?format=${format}`
                : `/workspace/download/${docId}`;

            const response = await api.get(url, {
                responseType: 'blob'
            });

            // Extract filename and mime type from headers
            let finalName = fileName || 'document';
            const headers = response.headers || {};
            const cdHeader = headers['content-disposition'] || headers['Content-Disposition'];
            const mimeType = headers['content-type'] || headers['Content-Type'] || 'application/octet-stream';

            if (cdHeader) {
                const match = cdHeader.match(/filename="?([^"]+)"?/);
                if (match && match[1]) {
                    finalName = match[1];
                }
            }

            // Ensure correct extension based on format or mime type
            const cleanFormat = format ? String(format).toLowerCase().replace('.', '').trim() : null;
            const targetExt = (cleanFormat === 'doc' || cleanFormat === 'word' || cleanFormat === 'docs') ? 'docx' : (cleanFormat === 'ppt' || cleanFormat === 'presentation') ? 'pptx' : cleanFormat;
            if (targetExt && !finalName.toLowerCase().endsWith('.' + targetExt)) {
                finalName = finalName.replace(/\.[^/.]+$/, '') + '.' + targetExt;
            } else if (!finalName.includes('.')) {
                if (mimeType.includes('wordprocessingml')) finalName += '.docx';
                else if (mimeType.includes('spreadsheetml')) finalName += '.xlsx';
                else if (mimeType.includes('presentationml')) finalName += '.pptx';
                else if (mimeType.includes('pdf')) finalName += '.pdf';
            }

            const blobUrl = window.URL.createObjectURL(new Blob([response.data], { type: mimeType }));
            const link = document.createElement('a');
            link.href = blobUrl;
            link.setAttribute('download', finalName);
            document.body.appendChild(link);
            link.click();
            link.parentNode.removeChild(link);
            window.URL.revokeObjectURL(blobUrl);

            return { success: true };
        } catch (error) {
            console.error('Failed to download file:', error);
            throw error;
        }
    },

    downloadByUrl: async (fullUrl, fileName) => {
        if (!fullUrl) return;

        // Ensure we only use the path if it's a relative/same-origin URL
        const path = fullUrl.includes('http')
            ? fullUrl.replace(window.location.origin, "").replace(/^https?:\/\/[^\/]+/, "")
            : fullUrl;

        try {
            const response = await api.get(path, {
                responseType: 'blob'
            });

            const headers = response.headers || {};
            const cdHeader = headers['content-disposition'] || headers['Content-Disposition'];
            const mimeType = headers['content-type'] || headers['Content-Type'] || 'application/octet-stream';

            let finalName = fileName || 'document';
            if (cdHeader) {
                const match = cdHeader.match(/filename="?([^"]+)"?/);
                if (match && match[1]) {
                    finalName = match[1];
                }
            } else if (!finalName.includes('.')) {
                // Fallback extensions based on MIME
                if (mimeType.includes('wordprocessingml')) finalName += '.docx';
                else if (mimeType.includes('spreadsheetml')) finalName += '.xlsx';
                else if (mimeType.includes('presentationml')) finalName += '.pptx';
                else if (mimeType.includes('pdf')) finalName += '.pdf';
            }

            const blobUrl = window.URL.createObjectURL(new Blob([response.data], { type: mimeType }));
            const link = document.createElement('a');
            link.href = blobUrl;
            link.setAttribute('download', finalName);
            document.body.appendChild(link);
            link.click();
            link.parentNode.removeChild(link);
            window.URL.revokeObjectURL(blobUrl);

            return { success: true };
        } catch (error) {
            console.error('Download by URL failed:', error);
            return { success: false, error: error.message };
        }
    }
};

export default api;
