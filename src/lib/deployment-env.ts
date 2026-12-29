/**
 * The commit Vercel deployed, or undefined outside a deployment. Server-side
 * only: the variable is not exposed to the browser.
 */
export function deployedCommit(): string | undefined {
  return process.env.VERCEL_GIT_COMMIT_SHA || undefined;
}
