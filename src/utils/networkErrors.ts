const NETWORK_CODES = new Set([
   "ECONNRESET",
   "ECONNREFUSED",
   "ECONNABORTED",
   "ETIMEDOUT",
   "EPIPE",
   "EHOSTUNREACH",
   "ENETUNREACH",
   "ENOTFOUND",
   "EAI_AGAIN",
]);

/**
 * A dropped or refused connection. Uncaught, one of these comes from a socket nobody listens to
 * any more: discord.js (@discordjs/ws 1.2.3) drops the error listener of a gateway connection
 * it replaces while that connection is still connecting, and the abandoned socket's later
 * failure ("socket hang up") would otherwise end the process. Every request the bot makes
 * itself is a promise and handles its own errors.
 */
export function isNetworkError(error: unknown): boolean {
   const code = (error as { code?: unknown } | null)?.code;
   return typeof code === "string" && NETWORK_CODES.has(code);
}
