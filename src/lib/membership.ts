import { supabase } from "@/integrations/supabase/client";

/** What the database says about the signed-in account. */
const MESSAGES: Record<string, string> = {
  inactive: "Your access has been removed. Ask an admin if you need it back.",
  no_access:
    "This login doesn't have access. If you've already used Microsoft to sign in, use that button instead.",
  not_invited: "You don't have access yet. Ask an admin to add your work email.",
  wrong_tenant: "Please sign in with your Ortiz&Co. Microsoft account.",
  not_configured: "Microsoft sign-in isn't finished being set up yet. Use your username for now.",
  conflict: "We couldn't connect this Microsoft account. Ask an admin for help.",
};

/**
 * The backend's Microsoft sign-in has to start on an address Lovable serves; it
 * then returns to `returnTo` with the session. `returnTo` must be listed in
 * Lovable under Users > Settings > Advanced > Redirect URLs.
 */
const SIGN_IN_START = "https://logitrak-oac.lovable.app/~oauth/initiate";

export function microsoftSignInUrl(returnTo: string): string {
  const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const params = new URLSearchParams({
    provider: "microsoft",
    redirect_uri: returnTo,
    state,
    prompt: "select_account",
  });
  return `${SIGN_IN_START}?${params.toString()}`;
}

const confirmed = new Set<string>();

/**
 * Connects a first Microsoft sign-in to the person's account and confirms the
 * login has access. Returns a message when it doesn't, or null when all is well.
 * The database rules are what protect the data; this only explains the outcome.
 */
export async function checkMembership(userId: string): Promise<string | null> {
  if (confirmed.has(userId)) return null;
  const { data, error } = await supabase.rpc("claim_membership");
  if (error) {
    console.error("Membership check failed", error);
    // Don't lock out password users if the check itself is unavailable.
    const { data: session } = await supabase.auth.getSession();
    return session.session?.user.app_metadata.provider === "azure"
      ? "We couldn't finish signing you in. Please try again."
      : null;
  }
  if (data === "ok") {
    confirmed.add(userId);
    return null;
  }
  return MESSAGES[data] ?? "This login doesn't have access.";
}

const NOTICE_KEY = "logitrak-sign-in-notice";

export function saveSignInNotice(message: string) {
  try {
    sessionStorage.setItem(NOTICE_KEY, message);
  } catch {
    /* storage blocked: the person just sees the sign-in page */
  }
}

export function takeSignInNotice(): string | null {
  try {
    const message = sessionStorage.getItem(NOTICE_KEY);
    sessionStorage.removeItem(NOTICE_KEY);
    return message;
  } catch {
    return null;
  }
}

/** Reads the error Microsoft or the sign-in service puts in the return address. */
export function readOAuthError(): string | null {
  const query = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const code = query.get("error") ?? hash.get("error");
  if (!code) return null;
  console.error("Microsoft sign-in failed", query.get("error_description") ?? hash.get("error_description") ?? code);
  return code === "access_denied"
    ? "Microsoft sign-in was cancelled or not allowed."
    : "Microsoft sign-in didn't work. Please try again or use your username.";
}
