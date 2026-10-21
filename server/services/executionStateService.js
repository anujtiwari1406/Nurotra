const MissionExecution = require("../models/MissionExecution");
const crypto = require("crypto");
const failureClassifier = require("./failureClassifier");

// Configuration (can be moved to env vars)
const EXECUTION_HEARTBEAT_INTERVAL_MS = parseInt(process.env.EXECUTION_HEARTBEAT_INTERVAL_MS) || 10000;
const EXECUTION_LEASE_DURATION_MS = parseInt(process.env.EXECUTION_LEASE_DURATION_MS) || 60000;

class ExecutionStateService {
    
    /**
     * Atomically claims an execution by acquiring a lease.
     * Returns the claimed execution or null if another worker claimed it.
     */
    async claimExecution(chatId, userId, originalPrompt, tasks) {
        const workerId = process.pid.toString();
        const attemptId = crypto.randomUUID();
        const now = new Date();
        const leaseUntil = new Date(now.getTime() + EXECUTION_LEASE_DURATION_MS);
        
        // 1. Try to find an existing PENDING/FAILED execution for this chat
        let execution = await MissionExecution.findOneAndUpdate(
            {
                chatId,
                $or: [
                    { status: { $in: ['PENDING', 'FAILED', 'PAUSED', 'WAITING_FOR_USER', 'RETRYING', 'CANCELLED'] } },
                    { status: 'RUNNING', leaseUntil: { $lt: now } } // Stale lease reclamation
                ]
            },
            {
                $set: {
                    status: 'RUNNING',
                    attemptId,
                    workerId,
                    heartbeatAt: now,
                    leaseUntil,
                    startedAt: now,
                    isResumable: false // Reset during active run
                }
            },
            { new: true }
        );

        if (!execution) {
            // Check if there is an active execution that we are blocked by
            const active = await MissionExecution.findOne({ chatId, status: 'RUNNING', leaseUntil: { $gte: now } });
            if (active) {
                return null; // Another worker has the lease
            }

            // Create a new execution
            execution = await MissionExecution.create({
                chatId,
                userId,
                originalPrompt,
                tasks,
                status: 'RUNNING',
                attemptId,
                workerId,
                heartbeatAt: now,
                leaseUntil,
                startedAt: now,
                steps: []
            });
        }
        return execution;
    }

    /**
     * Extends the lease of an active execution. Must be called periodically by the worker.
     */
    async sendHeartbeat(executionId, attemptId) {
        const now = new Date();
        const leaseUntil = new Date(now.getTime() + EXECUTION_LEASE_DURATION_MS);
        
        const result = await MissionExecution.findOneAndUpdate(
            { _id: executionId, attemptId }, // Must match attemptId to prevent stale worker updates
            {
                $set: {
                    heartbeatAt: now,
                    leaseUntil
                }
            }
        );
        return !!result;
    }

    /**
     * Centralized Ownership-Aware Update: Modifies step status and records sanitized input/output.
     */
    async updateStepState(executionId, attemptId, stepData) {
        const { stepIndex, agent, action, status, inputContext, outputResult, failureCategory, error, recovery, idempotencyKey } = stepData;
        const now = new Date();
        const leaseUntil = new Date(now.getTime() + EXECUTION_LEASE_DURATION_MS);

        const execution = await MissionExecution.findOne({ 
            _id: executionId, 
            attemptId, 
            leaseUntil: { $gte: now },
            status: { $in: ['RUNNING', 'RETRYING'] }
        });
        if (!execution) {
            throw new Error("Lost execution ownership lease. Update aborted.");
        }
        
        let step = execution.steps.find(s => s.stepIndex === stepIndex);
        if (!step) {
            step = { stepIndex, agent, action, status: 'PENDING' };
            execution.steps.push(step);
        }

        step = execution.steps.find(s => s.stepIndex === stepIndex);
        step.status = status;
        step.lastAttemptId = attemptId;
        step.agent = agent;
        step.action = action;
        
        if (idempotencyKey) step.idempotencyKey = idempotencyKey;
        if (inputContext) step.inputContext = this.sanitizeData(inputContext);
        if (outputResult) step.outputResult = this.sanitizeData(outputResult);
        
        if (failureCategory) step.failureCategory = failureCategory;
        if (error) step.error = error;
        if (recovery) step.recovery = recovery;

        if (status === 'RUNNING' && !step.startedAt) step.startedAt = now;
        if (status === 'COMPLETED' || status === 'FAILED' || status === 'WAITING_FOR_USER') step.completedAt = now;

        if (status === 'FAILED') step.retryCount = (step.retryCount || 0) + 1;

        execution.heartbeatAt = now;
        execution.leaseUntil = leaseUntil;
        execution.currentStepIndex = stepIndex;

        await execution.save();
        return execution;
    }

    /**
     * Concludes the execution (COMPLETED, FAILED, WAITING_FOR_USER).
     */
    async concludeExecution(executionId, attemptId, finalStatus, failureSummary = null) {
        const now = new Date();
        const updateDoc = {
            status: finalStatus,
            completedAt: finalStatus === 'COMPLETED' ? now : undefined,
            failedAt: finalStatus === 'FAILED' ? now : undefined,
            failureSummary,
            isResumable: (finalStatus === 'FAILED' || finalStatus === 'WAITING_FOR_USER')
        };
        
        // Final state transition does not extend lease, it releases it effectively
        // Added status check to block invalid transitions (e.g. COMPLETED -> FAILED)
        const result = await MissionExecution.findOneAndUpdate(
            { 
                _id: executionId, 
                attemptId,
                status: { $in: ['RUNNING', 'RETRYING'] }
            },
            { $set: updateDoc },
            { new: true }
        );
        return result;
    }

    /**
     * Sanitizes sensitive data before DB persistence.
     */
    sanitizeData(data) {
        if (!data) return data;

        // Strip raw Buffer / binary before serializing
        if (Buffer.isBuffer(data)) return '[BINARY_BUFFER_REDACTED]';

        let serialized = data;
        if (typeof data !== 'string') {
            try {
                serialized = JSON.stringify(data, (key, value) => {
                    if (Buffer.isBuffer(value)) return '[BINARY_BUFFER_REDACTED]';
                    return value;
                });
            } catch (e) {
                return '[UNSERIALIZABLE_REDACTED]';
            }
        }

        // Reject oversized top-level strings
        if (typeof serialized === 'string' && serialized.length > 50000) {
            return '[PAYLOAD_TOO_LARGE_REDACTED]';
        }

        const SENSITIVE_PATTERNS = [
            'token', 'password', 'secret', 'key', 'authorization', 'auth',
            'cookie', 'session', 'signature', 'credentials', 'privatekey',
            'accesstoken', 'refreshtoken', 'apikey', 'api_key', 'clientsecret',
            'client_secret', 'bearer', 'credential', 'private_key', 'sig'
        ];

        const isSensitiveKey = (k) => {
            const lk = k.toLowerCase().replace(/[_-]/g, '');
            return SENSITIVE_PATTERNS.some(p => lk.includes(p.replace(/_/g, '')));
        };

        try {
            const parsed = typeof data === 'string' ? JSON.parse(data) : JSON.parse(serialized);
            const sanitizeObj = (obj) => {
                if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
                Object.keys(obj).forEach(key => {
                    if (isSensitiveKey(key)) {
                        obj[key] = '[REDACTED]';
                    } else if (Buffer.isBuffer(obj[key])) {
                        obj[key] = '[BINARY_BUFFER_REDACTED]';
                    } else if (typeof obj[key] === 'object' && obj[key] !== null) {
                        sanitizeObj(obj[key]);
                    } else if (typeof obj[key] === 'string' && obj[key].length > 10000) {
                        obj[key] = '[TRUNCATED]';
                    }
                });
            };
            sanitizeObj(parsed);
            return parsed;
        } catch (e) {
            // Not JSON — treat as plain string
            if (typeof serialized === 'string' && serialized.length > 10000) return '[TRUNCATED]';
            return serialized;
        }
    }

    /**
     * Finds stale executions and transitions them to WAITING_FOR_USER or FAILED
     * depending on the active step's retry safety.
     */
    async recoverStaleExecutions() {
        const now = new Date();
        const staleExecutions = await MissionExecution.find({
            status: 'RUNNING',
            leaseUntil: { $lt: now }
        });

        if (staleExecutions.length > 0) {
            console.log(`[RECOVERY] Found ${staleExecutions.length} stale executions.`);
        }

        for (const exec of staleExecutions) {
            try {
                // Find the active running step
                const activeStep = exec.steps.find(s => s.status === 'RUNNING');
                
                if (activeStep) {
                    const semantics = failureClassifier.getOperationSemantics(activeStep.agent, activeStep.action);
                    
                    if (semantics === 'AMBIGUOUS') {
                        activeStep.status = 'WAITING_FOR_USER';
                        activeStep.failureCategory = 'AMBIGUOUS';
                        activeStep.error = 'Execution lease expired. External side-effect status is ambiguous.';
                        activeStep.recovery = failureClassifier.getRecoveryMetadata(activeStep.agent, activeStep.action);
                        
                        exec.status = 'WAITING_FOR_USER';
                        exec.failureSummary = 'Execution crashed/expired during ambiguous external action.';
                        exec.isResumable = true;
                    } else {
                        // SAFE_TO_RETRY or IDEMPOTENT
                        activeStep.status = 'FAILED';
                        activeStep.failureCategory = 'TRANSIENT';
                        activeStep.error = 'Execution lease expired.';
                        
                        exec.status = 'FAILED';
                        exec.failureSummary = 'Execution lease expired.';
                        exec.isResumable = true;
                    }
                } else {
                    // No active step was running (should be rare)
                    exec.status = 'FAILED';
                    exec.failureSummary = 'Execution lease expired before running any step.';
                    exec.isResumable = true;
                }

                exec.failedAt = now;
                const result = await MissionExecution.findOneAndUpdate(
                    {
                        _id: exec._id,
                        attemptId: exec.attemptId,
                        status: 'RUNNING',
                        leaseUntil: { $lt: now }
                    },
                    {
                        $set: {
                            status: exec.status,
                            failureSummary: exec.failureSummary,
                            isResumable: exec.isResumable,
                            failedAt: exec.failedAt,
                            steps: exec.steps
                        }
                    },
                    { new: true }
                );
                if (result) {
                    console.log(`[RECOVERY] Executed crash recovery for execution ${exec._id}. Status transitioned to ${exec.status}`);
                } else {
                    console.log(`[RECOVERY] Recovery bypassed for execution ${exec._id}. Newer worker has claimed ownership.`);
                }
            } catch (err) {
                console.error(`[RECOVERY] Failed to recover stale execution ${exec._id}:`, err);
            }
        }
    }
}

module.exports = new ExecutionStateService();
