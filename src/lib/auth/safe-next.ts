// Where sign-in may send someone afterwards. An exact allowlist, because
// the value comes from the address bar: anything else goes to the dashboard.
// The open-door page is here so staff who tap the link in a "door didn't
// open" email while signed out still reach it.
export function safeNext(value: string | null | undefined): string | null {
  if (!value) return null;
  return value === "/login/set-password" || /^\/pods\/open-door\/\d{1,15}$/.test(value) ? value : null;
}

export function withNext(path: string, next: string | null): string {
  return next ? `${path}?next=${encodeURIComponent(next)}` : path;
}
