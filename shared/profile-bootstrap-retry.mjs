/* ==== js/shared/profile-bootstrap-retry.mjs ====
   SOKOHAI — BOUNDED RETRY MECHANISM FOR PROFILE BOOTSTRAP
   Handles Firestore transaction failures with exponential backoff.
   Usage: retryProfileBootstrap(key, operation, options)
*/

export function retryProfileBootstrap(key, operation, options = {}) {
  const {
    maxRetries = 5,
    initialDelay = 1000, // 1 second
    maxDelay = 16000, // 16 seconds (exponential backoff cap)
    shouldRetry = (err) =>
      err &&
      err.code &&
      (
        err.code.includes('transaction') ||
        err.code.includes('aborted') ||
        err.code.includes('failed-precondition')
      ),
    logPrefix = '[PROFILE-BOOTSTRAP]'
  } = options;

  let attempts = 0;
  let lastError = null;

  async function attemptOperation() {
    attempts++;
    try {
      const result = await operation();
      console.log(`${logPrefix} ${key}: SUCCESS after ${attempts} attempt(s)`);
      return result;
    } catch (err) {
      lastError = err;

      // Log the error with details
      console.warn(
        `${logPrefix} ${key}: ATTEMPT ${attempts} FAILED`
      );
      console.warn(
        `${logPrefix} ${key}: Error code: ${err?.code || 'unknown'}`,
        `${logPrefix} ${key}: Error message: ${err?.message || 'unknown'}`
      );

      // Check if we should retry
      const errCode = err?.code || (err instanceof Error ? err.name : 'unknown');
      if (attempts >= maxRetries || !shouldRetry({ code: errCode, message: err?.message })) {
        console.error(
          `${logPrefix} ${key}: MAX RETRIES (${maxRetries}) REACHED or NON-RETRYABLE`,
          lastError
        );
        // Clear retry state marker
        if (typeof localStorage !== 'undefined') {
          try {
            localStorage.removeItem(`skh_profile_bootstrap_${key}`);
          } catch (e) {}
        }
        throw err;
      }

      // Calculate delay with exponential backoff
      const delay = Math.min(
        initialDelay * Math.pow(2, attempts - 1),
        maxDelay
      );

      console.log(
        `${logPrefix} ${key}: RETRYING in ${delay}ms...`
      );

      // Mark as retrying with TTL
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem(
            `skh_profile_bootstrap_${key}`,
            JSON.stringify({
              attempts: attempts,
              lastError: err?.code || 'unknown'
            })
          );
        } catch (e) {}
      }

      // Wait before retry
      await new Promise(resolve => setTimeout(resolve, delay));

      // Retry operation
      return attemptOperation();
    }
  }

  return attemptOperation();
}

/* Wrapper for wrapped operations (e.g., wrappedFirestoreTransaction) */
export function retryWrappedTransaction(key, transactionWrapper, options = {}) {
  return retryProfileBootstrap(key, async () => {
    const result = await transactionWrapper();
    return result;
  }, options);
}

/* Clear retry state for a given key */
export function clearProfileBootstrapRetryState(key) {
  if (typeof localStorage !== 'undefined') {
    try {
      const stored = localStorage.getItem(`skh_profile_bootstrap_${key}`);
      if (stored) {
        const data = JSON.parse(stored);
        console.log(
          `[PROFILE-BOOTSTRAP] ${key}: CLEARING RETRY STATE (attempts: ${data.attempts})`
        );
        localStorage.removeItem(`skh_profile_bootstrap_${key}`);
      }
    } catch (e) {
      console.warn(`[PROFILE-BOOTSTRAP] ${key}: Failed to clear retry state`, e);
    }
  }
}

/* Initialize retry state after role verification (auth state change) */
export async function initProfileBootstrapRetryState(user, db) {
  const profileBootstrapKey = `user_${user?.uid}_${Date.now()}`;
  clearProfileBootstrapRetryState(profileBootstrapKey);
}
