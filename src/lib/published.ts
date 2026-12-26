/** True on any real host, whichever company runs it. Local shortcuts, such as the preview sign-in code, must stay off there. */
export function isPublished(): boolean {
  return process.env.NODE_ENV === "production" || (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
}
