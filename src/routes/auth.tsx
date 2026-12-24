import { createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import oacMark from "@/assets/oac-mark.svg";
import logo from "@/assets/freighttrak-logo.svg";
import logoLight from "@/assets/freighttrak-logo-light.svg";
import { HallFloor } from "@/components/HallFloor";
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
      { title: "Sign in | LogiTrak" },
      {
        name: "description",
        content: "Sign in to LogiTrak, the Ortiz&Co. exhibitor freight tracker.",
      },
      { property: "og:title", content: "Sign in | LogiTrak" },
      {
        property: "og:description",
        content: "Sign in to LogiTrak, the Ortiz&Co. exhibitor freight tracker.",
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
    <div className="grid h-[100dvh] grid-rows-[minmax(150px,30%)_1fr] bg-background lg:grid-cols-[minmax(440px,5fr)_7fr] lg:grid-rows-1">
      <div className="relative overflow-hidden bg-[#0a1b2d] lg:order-2">
        <HallFloor className="absolute inset-0 size-full" />
        <div className="absolute inset-0 flex items-center justify-center">
          <img
            src={logoLight}
            alt="LogiTrak"
            className="h-auto w-[min(44%,340px)]"
          />
        </div>
      </div>

      <main className="flex flex-col overflow-y-auto px-6 py-8 sm:px-12 lg:px-16 lg:py-10">
        <div className="mx-auto my-auto w-full max-w-sm">
          <div className="flex items-center gap-3">
            <img src={oacMark} alt="Ortiz&Co." className="size-9" />
            <span aria-hidden className="hidden h-7 w-px bg-border lg:block" />
            <img src={logo} alt="LogiTrak" className="hidden h-5 w-auto lg:block" />
          </div>

          <h1 className="mt-6 text-3xl font-semibold tracking-tight text-foreground lg:mt-10">
            {signedout ? "You're signed out" : "Welcome back"}
          </h1>
          <p className="mt-2 text-base text-muted-foreground">
            Sign in to track the freight for your shows.
          </p>

          {message ? (
            <div className="mt-6 rounded-xl bg-destructive/8 px-4 py-3 text-sm" role="alert">
              <p className="font-medium text-destructive">{message}</p>
              {names ? <p className="mt-1 text-foreground">Missing: {names}</p> : null}
              {account ? <p className="mt-1 text-foreground">You signed in as {account}.</p> : null}
            </div>
          ) : null}

          <a
            href={signIn}
            onClick={() => setOpening(true)}
            className="mt-8 flex h-13 w-full items-center justify-center gap-3 rounded-xl bg-[#0a1b2d] text-base font-semibold text-white transition-colors hover:bg-[#183552] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-primary"
          >
            <svg viewBox="0 0 21 21" className="size-5" aria-hidden="true">
              <path fill="#f25022" d="M1 1h9v9H1z" />
              <path fill="#7fba00" d="M11 1h9v9h-9z" />
              <path fill="#00a4ef" d="M1 11h9v9H1z" />
              <path fill="#ffb900" d="M11 11h9v9h-9z" />
            </svg>
            {opening ? "Opening Microsoft..." : "Sign in with Microsoft"}
          </a>
          <p className="mt-4 text-sm text-muted-foreground">
            Use your Ortiz&Co. work account. If you can't get in, ask a LogiTrak admin to add you.
          </p>
        </div>

        <p className="mx-auto mt-8 w-full max-w-sm text-sm text-muted-foreground">
          © {new Date().getFullYear()} Ortiz&Co.
        </p>
      </main>
    </div>
  );
}
