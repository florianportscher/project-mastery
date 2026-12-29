/** The developer view, open only to accounts with the developer flag. */
export const DEVELOPER_PATH = "/developer";

/** One piece of work, such as the parse of a Material, by its run id. */
export function runPath(runId: string): string {
  return `${DEVELOPER_PATH}/runs/${runId}`;
}

export function callPath(callId: string): string {
  return `${DEVELOPER_PATH}/calls/${callId}`;
}
