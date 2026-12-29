// Public API of the auth feature for server code only.
import "server-only";

export { confirmEmailLink, emailLinkPage } from "./server/confirm-email-link";
export { isDatabaseUp } from "./server/health";
export { getProfile, requireDeveloper } from "./server/profile";
