/** The developer view, open only to accounts with the developer flag. */
export const DEVELOPER_PATH = "/developer";

/** Another model, effort or prompt per AI task. */
export const DEVELOPER_SETTINGS_PATH = `${DEVELOPER_PATH}/settings`;

/** Deleting what the app stored for a Course. */
export const DEVELOPER_CLEAR_PATH = `${DEVELOPER_PATH}/clear`;

/** One piece of work, such as the parse of a Material, by its run id. */
export function runPath(runId: string): string {
  return `${DEVELOPER_PATH}/runs/${runId}`;
}

/** One of several preparations of a Course, which share their run id. */
export function attemptPath(runId: string, attempt: number): string {
  return `${runPath(runId)}?preparation=${attempt}`;
}

/** The topics a preparation made, beside the Materials. */
export function runTopicsPath(runId: string): string {
  return `${runPath(runId)}/topics`;
}

/** Where one of these topics came from. */
export function topicStoryPath(runId: string, topicId: string): string {
  return `${runTopicsPath(runId)}/${topicId}`;
}

/** The conversation of an AI call; it leads to the call's place in it. */
export function callPath(callId: string): string {
  return `${DEVELOPER_PATH}/calls/${callId}`;
}

/** One AI call as it was stored. */
export function callRecordPath(callId: string): string {
  return `${callPath(callId)}/record`;
}

/** Marks a call on the page of its conversation. */
export const callAnchor = (callId: string) => `call-${callId}`;

/** A call's place on the page of the conversation that `first` began. */
export function conversationPath(first: string, callId = first): string {
  return callId === first
    ? callPath(first)
    : `${callPath(first)}#${callAnchor(callId)}`;
}
