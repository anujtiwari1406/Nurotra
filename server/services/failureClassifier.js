class FailureClassifier {
    /**
     * Classifies an error into a standardized category.
     * @param {Error} error 
     * @param {String} agent - e.g., 'docs_agent', 'communication_agent'
     * @param {String} action - e.g., 'Send Email', 'Web Search'
     * @returns {String} Category: 'TRANSIENT', 'RATE_LIMIT', 'AUTH', 'VALIDATION', 'PERMANENT', 'AMBIGUOUS'
     */
    classifyError(error, agent, action) {
        if (!error) return 'PERMANENT';
        
        const message = (error.message || error.toString()).toLowerCase();
        
        // 1. Auth Errors
        if (message.includes('401') || message.includes('unauthorized') || message.includes('token expired') || message.includes('authentication')) {
            return 'AUTH';
        }
        
        // 2. Rate Limits
        if (message.includes('429') || message.includes('rate limit') || message.includes('too many requests')) {
            return 'RATE_LIMIT';
        }
        
        // 3. Validation / Bad Input
        if (message.includes('400') || message.includes('bad request') || message.includes('invalid input') || message.includes('validation')) {
            return 'VALIDATION';
        }

        // 4. Not Found / Deleted
        if (message.includes('404') || message.includes('not found')) {
            return 'PERMANENT';
        }

        // 5. Transient / Network
        if (
            message.includes('500') || message.includes('502') || message.includes('503') || message.includes('504') || 
            message.includes('timeout') || message.includes('econnrefused') || message.includes('network')
        ) {
            // Check for Ambiguous operations
            if (this.isOperationAmbiguous(agent, action)) {
                return 'AMBIGUOUS'; // Network failed, but we might have fired the request successfully
            }
            return 'TRANSIENT';
        }

        // Default
        return 'PERMANENT';
    }

    /**
     * Determines if an operation is IDEMPOTENT, SAFE_TO_RETRY, or AMBIGUOUS.
     * @param {String} agent 
     * @param {String} action 
     * @returns {String}
     */
    getOperationSemantics(agent, action) {
        const ag = (agent || '').toLowerCase();
        const act = (action || '').toLowerCase();
        
        if (ag === 'docs_agent') return 'IDEMPOTENT'; // Re-creates or overwrites document
        if (ag === 'time_agent') return 'IDEMPOTENT'; // Reuses existing task
        
        if (ag === 'action_agent') {
            if (act.includes('search') || act.includes('read') || act.includes('browse') || act.includes('fetch')) {
                return 'SAFE_TO_RETRY';
            }
            if (act.includes('form') || act.includes('submit')) {
                return 'AMBIGUOUS';
            }
            return 'SAFE_TO_RETRY'; // Default for action agent read ops
        }

        if (ag === 'communication_agent') {
            // Sending emails, messages, whatsapp are ambiguous if network crashes mid-flight
            if (act.includes('send') || act.includes('email') || act.includes('message') || act.includes('broadcast') || act.includes('reply')) {
                return 'AMBIGUOUS';
            }
            if (act.includes('schedule') || act.includes('calendar')) {
                return 'IDEMPOTENT'; // Calendar APIs can use idempotency keys if implemented, assuming so.
            }
            return 'SAFE_TO_RETRY'; // Read history/contacts
        }
        
        return 'AMBIGUOUS'; // Conservative default
    }

    isOperationAmbiguous(agent, action) {
        return this.getOperationSemantics(agent, action) === 'AMBIGUOUS';
    }

    /**
     * Returns structured recovery options for ambiguous failures.
     */
    getRecoveryMetadata(agent, action) {
        if (this.isOperationAmbiguous(agent, action)) {
            return {
                type: 'CONFIRM_EXTERNAL_OPERATION',
                question: `A connection error occurred while performing: '${action}'. Was the operation successfully completed externally?`,
                options: ['CONFIRMED_SUCCESS', 'NOT_COMPLETED']
            };
        }
        return null;
    }
}

module.exports = new FailureClassifier();
