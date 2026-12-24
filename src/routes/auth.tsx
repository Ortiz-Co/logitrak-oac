import { createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import oacMark from "@/assets/oac-mark.svg";
import freightLogo from "@/assets/freighttrak-logo.svg";
import { twButtonClass } from "@/components/ui/tw";
import { getMe } from "@/lib/users.functions";

const PROBLEMS: Record<string, string> = {
  setup: "Sign-in isn't set up yet. An admin still needs to finish the site's settings.",
  declined: "Microsoft sign-in was cancelled or not allowed. Please try again.",
  expired: "That sign-in took too long. Please try again.",
  secret: "Microsoft didn't accept this site's client secret. An admin needs to update it.",
  refused: "Microsoft didn't accept the sign-in. If it keeps happening, tell an admin.",
  not_added: "You don't have access yet. Ask an admin to add your work email.",
  removed: "Your access has been removed. Ask an admin if you need it back.",
  conflict: "This email is already connected to another Microsoft account. Ask an admin for help.",
  failed: "Something went wrong on our side. Please try again in a minute.",
  ended: "Your session ended. Please sign in again.",
};

type Search = { problem?: string; missing?: string; as?: string; signedout?: string };

export const Route = createFileRoute("/auth")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Sign in | FreightTRAK Admin" },
      {
        name: "description",
        content: "Sign in to the FreightTRAK exhibitor shipping tracker admin console.",
      },
      { property: "og:title", content: "Sign in | FreightTRAK Admin" },
      {
        property: "og:description",
        content: "Sign in to the FreightTRAK exhibitor shipping tracker admin console.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): Search => {
    const text = (name: string) =>
      search[name] == null ? {} : { [name]: String(search[name]).slice(0, 200) };
    return { ...text("problem"), ...text("as"), ...text("missing"), ...text("signedout") };
  },
  beforeLoad: async () => {
    const me = await getMe().catch(() => null);
    if (me?.profile) throw redirect({ to: "/shows" });
  },
  component: AuthPage,
});

function AuthPage() {
  const { problem, as, missing, signedout } = Route.useSearch();
  const [opening, setOpening] = useState(false);
  const message = problem ? (PROBLEMS[problem] ?? PROBLEMS["failed"]) : null;
  const account = as && /^[^\s@<>]+@[^\s@<>]+$/.test(as) ? as : null;
  const names = missing && /^[A-Z_,]+$/.test(missing) ? missing.replaceAll(",", ", ") : null;
  // Let people choose the account when the last one didn't work or they just signed out.
  const signIn = `/api/auth/login${problem || signedout ? "?pick=1" : ""}`;

  // Lock page scrolling while the sign-in screen is mounted.
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtml = html.style.overflow;
    const prevBody = body.style.overflow;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    return () => {
      html.style.overflow = prevHtml;
      body.style.overflow = prevBody;
    };
  }, []);

  return (
    <div className="flex h-[100dvh] max-h-[100dvh] flex-col overflow-hidden bg-background">
      <header className="flex shrink-0 items-center gap-3 border-b border-border px-6 py-5 sm:px-10">
        <img src={oacMark} alt="Ortiz&Co" className="size-9" />
        <span aria-hidden className="h-7 w-px bg-border" />
        <img src={freightLogo} alt="LOGITRAK" className="h-5 w-auto" />
      </header>

      <main className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-4 py-10 sm:px-10">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 shadow-sm sm:p-10">
          <h1 className="sr-only">Log in</h1>

          {message ? (
            <div className="mb-6 text-sm" role="alert">
              <p className="text-destructive">{message}</p>
              {names ? <p className="mt-1 text-muted-foreground">Missing: {names}</p> : null}
              {account ? (
                <p className="mt-1 text-muted-foreground">You signed in as {account}.</p>
              ) : null}
            </div>
          ) : signedout ? (
            <p className="mb-6 text-center text-sm text-muted-foreground" role="status">
              You're signed out.
            </p>
          ) : null}

          <a
            href={signIn}
            onClick={() => setOpening(true)}
            className={`${twButtonClass("secondary")} w-full gap-x-3 py-3 text-base`}
          >
            <svg viewBox="0 0 21 21" className="size-5" aria-hidden="true">
              <path fill="#f25022" d="M1 1h9v9H1z" />
              <path fill="#7fba00" d="M11 1h9v9h-9z" />
              <path fill="#00a4ef" d="M1 11h9v9H1z" />
              <path fill="#ffb900" d="M11 11h9v9h-9z" />
            </svg>
            {opening ? "Opening Microsoft..." : "Sign in with Microsoft"}
          </a>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            Use your Ortiz&Co. work account.
          </p>
        </div>
      </main>
    </div>
  );
}

