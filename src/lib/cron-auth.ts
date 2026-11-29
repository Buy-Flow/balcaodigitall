/** Public application keys never authorize scheduled side effects. */
export function isAuthorizedCronRequest(headers: Headers, secret: string | undefined): boolean {
  if (!secret) return false;
  const provided = headers.get("x-cron-secret") ?? headers.get("x-cron-key");
  return provided === secret;
}