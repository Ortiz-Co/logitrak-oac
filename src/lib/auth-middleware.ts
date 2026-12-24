import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { currentMember } from "./session.server";

/** Only people with access get past this. Adds them to the function's context. */
export const requireMember = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const member = await currentMember(getRequest());
  if (!member) throw new Error("Unauthorized: Please sign in again.");
  return next({ context: { member } });
});

export const requireAdmin = createMiddleware({ type: "function" })
  .middleware([requireMember])
  .server(async ({ next, context }) => {
    if (!context.member.isAdmin) throw new Error("Only admins can do that");
    return next();
  });
