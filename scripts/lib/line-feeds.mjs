/** Git may check files out with CRLF (core.autocrlf on Windows). */
export const withLineFeeds = (text) => text.replaceAll('\r\n', '\n');
