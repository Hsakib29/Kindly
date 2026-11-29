// First-run routing for the welcome wizard.
// Pure so it can be unit-tested without a DOM.

export type WelcomeStep = 1 | 2 | 3;

/**
 * Where a returning/first-run user should land:
 *  - no session            -> step 1 (sign in)
 *  - session, no API key   -> step 2 (connect Gemini)
 *  - session + API key     -> step 3 (done; welcome effectively skipped)
 */
export function initialWelcomeStep(hasSession: boolean, hasKey: boolean): WelcomeStep {
  if (!hasSession) return 1;
  if (!hasKey) return 2;
  return 3;
}
