// Microsoft 365 sign-in (OpenID Connect with PKCE), the same way Contract Builder does it.
import { createFileRoute } from "@tanstack/react-router";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { tx } from "@/lib/db.server";
import {
  FLOW,
  SESSION,
  SESSION_SECONDS,
  cookie,
  isOwner,
  missingSettings,
  readCookie,
  seal,
  unseal,
} from "@/lib/session.server";
import { initialsFrom } from "@/lib/names";

const setting = (name: string) => (process.env[name] ?? "").trim();
// A stand-in sign-in server can be used in local tests, never on Vercel.
const loginBase = () =>
  (!process.env["VERCEL"] && process.env["TEST_LOGIN_BASE"]) || "https://login.microsoftonline.com";
const authority = () => `${loginBase()}/${encodeURIComponent(setting("ENTRA_TENANT_ID"))}`;
const random = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");

function origin(request: Request) {
  const host = request.headers.get("host") ?? new URL(request.url).host;
  const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(host);
  return `${local ? "http" : "https"}://${host}`;
}

/** Microsoft only returns people to registered addresses, so each site uses one fixed address. */
function homeOrigin(request: Request) {
  const fixed =
    process.env["VERCEL_ENV"] === "production"
      ? process.env["VERCEL_PROJECT_PRODUCTION_URL"]
      : process.env["VERCEL_ENV"] === "preview"
        ? process.env["VERCEL_BRANCH_URL"]
        : undefined;
  return fixed ? `https://${fixed}` : origin(request);
}

function go(to: string, cookies: string[] = []) {
  const headers = new Headers({ location: to, "cache-control": "no-store" });
  for (const value of cookies) headers.append("set-cookie", value);
  return new Response(null, { status: 302, headers });
}

const problem = (code: string, as = "") =>
  go(`/auth?problem=${code}${as ? `&as=${encodeURIComponent(as)}` : ""}`, [cookie(FLOW, "", 0)]);

async function login(request: Request) {
  if (missingSettings().length) {
    console.error("Missing settings:", missingSettings().join(", "));
    return go(`/auth?problem=setup&missing=${missingSettings().join(",")}`);
  }
  const url = new URL(request.url);
  const home = homeOrigin(request);
  if (home !== origin(request)) return go(`${home}/api/auth/login${url.search}`);
  const flow = { state: random(), nonce: random(), verifier: random() };
  const challenge = Buffer.from(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(flow.verifier)),
  ).toString("base64url");
  const query = new URLSearchParams({
    client_id: setting("ENTRA_CLIENT_ID"),
    response_type: "code",
    response_mode: "query",
    redirect_uri: `${home}/api/auth/callback`,
    scope: "openid profile email",
    state: flow.state,
    nonce: flow.nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  if (url.searchParams.has("pick")) query.set("prompt", "select_account");
  return go(`${authority()}/oauth2/v2.0/authorize?${query}`, [
    cookie(FLOW, await seal(flow, "flow", 600), 600),
  ]);
}

/** Connects a Microsoft account to the person an admin added, by work email, the first time. */
async function findMember(oid: string, email: string, name: string) {
  return tx(async (c) => {
    const known = (
      await c.query("select id, email, is_active from members where entra_oid = $1 for update", [
        oid,
      ])
    ).rows[0];
    if (known) {
      if (!known.is_active && !isOwner(known.email)) return { problem: "removed" };
      await c.query("update members set last_seen_at = now() where id = $1", [known.id]);
      return { id: known.id as string };
    }
    if (isOwner(email)) {
      const [first = "", ...rest] = name.split(/\s+/);
      const last = rest.join(" ");
      await c.query(
        `insert into members (email, first_name, last_name, initials, role)
         values ($1, $2, $3, $4, 'admin') on conflict (email) do nothing`,
        [email, first, last, initialsFrom(first, last, email)],
      );
    }
    const added = (
      await c.query("select id, entra_oid, is_active from members where email = $1 for update", [
        email,
      ])
    ).rows[0];
    if (!added) return { problem: "not_added" };
    if (added.entra_oid) return { problem: "conflict" };
    if (!added.is_active && !isOwner(email)) return { problem: "removed" };
    await c.query("update members set entra_oid = $2, last_seen_at = now() where id = $1", [
      added.id,
      oid,
    ]);
    return { id: added.id as string };
  });
}

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

async function callback(request: Request) {
  if (missingSettings().length) return go(`/auth?problem=setup&missing=${missingSettings().join(",")}`);
  const url = new URL(request.url);
  const flow = await unseal(readCookie(request, FLOW), "flow");
  if (url.searchParams.get("error")) {
    console.error("Microsoft declined the sign-in:", url.searchParams.get("error"));
    return problem("declined");
  }
  const code = url.searchParams.get("code");
  if (!flow || !code || url.searchParams.get("state") !== flow["state"]) return problem("expired");

  const response = await fetch(`${authority()}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: setting("ENTRA_CLIENT_ID"),
      client_secret: setting("ENTRA_CLIENT_SECRET"),
      grant_type: "authorization_code",
      code,
      redirect_uri: `${homeOrigin(request)}/api/auth/callback`,
      code_verifier: String(flow["verifier"]),
    }),
  });
  const tokens = (await response.json()) as {
    id_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!response.ok || !tokens.id_token) {
    const detail = String(tokens.error_description ?? "");
    console.error("Microsoft refused the code:", tokens.error, detail.slice(0, 200));
    return problem(/AADSTS7000(215|222)/.test(detail) ? "secret" : "refused");
  }

  jwks ??= createRemoteJWKSet(new URL(`${authority()}/discovery/v2.0/keys`));
  const tenant = setting("ENTRA_TENANT_ID");
  const { payload } = await jwtVerify(tokens.id_token, jwks, {
    audience: setting("ENTRA_CLIENT_ID"),
    issuer: `${loginBase()}/${tenant}/v2.0`,
    algorithms: ["RS256"],
  });
  if (payload["nonce"] !== flow["nonce"] || payload["tid"] !== tenant || !payload["oid"]) {
    return problem("refused");
  }
  // preferred_username is the sign-in name the organization assigns. The email claim
  // can be edited by the person, so it is not used to decide who they are.
  const email = String(payload["preferred_username"] ?? "")
    .trim()
    .toLowerCase();
  const found = await findMember(String(payload["oid"]), email, String(payload["name"] ?? ""));
  if (!found.id) return problem(found.problem ?? "refused", email);
  return go("/shows", [
    cookie(SESSION, await seal({ sub: found.id }, "session", SESSION_SECONDS), SESSION_SECONDS),
    cookie(FLOW, "", 0),
  ]);
}

export const Route = createFileRoute("/api/auth/$step")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        try {
          if (params.step === "login") return await login(request);
          if (params.step === "callback") return await callback(request);
          if (params.step === "logout") return go("/auth?signedout=1", [cookie(SESSION, "", 0)]);
          return new Response("Not found", { status: 404 });
        } catch (error) {
          // The message only: the full error can hold personal details from the sign-in.
          console.error("Sign-in failed:", error instanceof Error ? error.message : "unknown");
          return problem("failed");
        }
      },
    },
  },
});
