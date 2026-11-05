// The account this device is signed in to, as kept here (sync.ts signs in and out). Nothing else
// is imported, so the remote and the routers can ask without the library's code.

export interface Account {
  /** The server's address, ending in "/": the site the web version is served from. */
  server: string;
  name: string;
  token: string;
}

export const ACCOUNT = "presenter.account";

/** The desktop app (its preload says so): it works without an account. */
export const isDesktop = Boolean((globalThis as { presenterDesktop?: unknown }).presenterDesktop);

export function account(): Account | null {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNT) ?? "null");
  } catch {
    return null;
  }
}
