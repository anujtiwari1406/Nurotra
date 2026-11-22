import { createContext, useContext, useState, useEffect } from "react";
import { authService } from "../services/apiService";

const AuthContext = createContext();

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    // Load session on mount
    useEffect(() => {
        const loadSession = async () => {
            const storedUser = localStorage.getItem("nurotra_user");
            if (storedUser) {
                const parsed = JSON.parse(storedUser);
                setUser(parsed); // Set partial immediately for guards
                if (parsed.token) {
                    try {
                        const fullUser = await authService.getMe(parsed.token);
                        if (fullUser) setUser(fullUser);
                    } catch (e) {
                        console.error("Session restore failed", e);
                        // If token is expired or unauthorized (401), cleanly clear the dead session
                        if (e.response?.status === 401 || e.message?.includes("401")) {
                            localStorage.removeItem("nurotra_user");
                            setUser(null);
                        }
                    }
                }
            }
            setLoading(false);
        };
        loadSession();
    }, []);

    const login = async (email, password) => {
        try {
            const userData = await authService.login({ email, password });
            setUser(userData);
            // localStorage.setItem("nurotra_user", JSON.stringify(userData)); // apiService handles this
            return userData;
        } catch (error) {
            // Re-throw with message
            throw new Error(error.response?.data?.message || "Login failed");
        }
    };

    const signup = async (data) => {
        try {
            const userData = await authService.register(data);
            // We do NOT setUser here because they are not verified yet.
            // verifyOtp will call setUser once they enter the code.
            return userData;
        } catch (error) {
            if (error.response?.data?.isWaitlisted) {
                const err = new Error(error.response.data.message);
                err.isWaitlisted = true;
                throw err;
            }
            throw new Error(error.response?.data?.message || "Signup failed");
        }
    };

    const loginWithToken = async (token) => {
        try {
            const userData = await authService.getMe(token);
            setUser(userData);
            return userData;
        } catch (error) {
            console.error("Token login failed", error);
            throw error;
        }
    };

    const logout = () => {
        authService.logout();
        setUser(null);
        window.location.href = "/";
    };

    const updateUser = (updates) => {
        setUser(prev => {
            const updated = { ...prev, ...updates };
            const safeData = {
                token: updated.token,
                _id: updated._id,
                role: updated.role,
                onboarding_completed: updated.onboarding_completed
            };
            localStorage.setItem("nurotra_user", JSON.stringify(safeData));
            return updated;
        });
    };

    return (
        <AuthContext.Provider value={{ user, token: user?.token, login, signup, logout, loginWithToken, updateUser, loading }}>
            {children}
        </AuthContext.Provider>
    );
}

export const useAuth = () => useContext(AuthContext);
