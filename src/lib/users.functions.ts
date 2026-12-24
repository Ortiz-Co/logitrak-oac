import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireAdmin, requireMember } from "@/lib/auth-middleware";
import { isDuplicate, tx } from "@/lib/db.server";
import { currentMember, isOwner } from "@/lib/session.server";
import { z } from "zod";
import { initialsFrom } from "./names";

export type AppUser = {
  id: string;
  first_name: string;
  last_name: string;
  initials: string;
  role: "admin" | "user";
  is_active: boolean;
  created_at: string;
  /** Only filled in for admins. */
  email: string | null;
  has_signed_in: boolean;
  /** Set in the site's settings, so it can't be changed on the Users page. */
  is_owner: boolean;
};

const workEmail = z.string().trim().toLowerCase().email("Enter a valid work email").max(200);
const role = z.enum(["admin", "user"]);

/** The signed-in person. `profile` is null when nobody is signed in. */
export const getMe = createServerFn({ method: "GET" }).handler(async () => {
  const member = await currentMember(getRequest());
  if (!member) return { profile: null, isAdmin: false };
  const { isAdmin, ...profile } = member;
  return { profile, isAdmin };
});

export const listUsers = createServerFn({ method: "GET" })
  .middleware([requireMember])
  .handler(async ({ context }) => {
    const { rows } = await tx((c) =>
      c.query(
        `select id, first_name, last_name, initials, role, is_active, created_at, email,
           entra_oid is not null as has_signed_in from members order by created_at, first_name`,
      ),
    );
    return rows.map((row) => {
      const owner = isOwner(row.email);
      return {
        ...row,
        role: owner ? "admin" : row.role,
        is_active: owner || row.is_active,
        is_owner: owner,
        email: context.member.isAdmin ? row.email : null,
      };
    }) as AppUser[];
  });

export const addMember = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) =>
    z
      .object({
        first_name: z.string().trim().min(1, "First name is required").max(60),
        last_name: z.string().trim().min(1, "Last name is required").max(60),
        email: workEmail,
        role: role.default("user"),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    try {
      await tx((c) =>
        c.query(
          "insert into members (email, first_name, last_name, initials, role) values ($1, $2, $3, $4, $5)",
          [
            data.email,
            data.first_name,
            data.last_name,
            initialsFrom(data.first_name, data.last_name, data.email),
            data.role,
          ],
        ),
      );
    } catch (error) {
      throw isDuplicate(error) ? new Error("That email is already added") : error;
    }
    return { email: data.email };
  });

/** The email can be corrected until the person has signed in with it. */
export const setMemberEmail = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), email: workEmail }).parse(input),
  )
  .handler(async ({ data }) => {
    try {
      const { rowCount } = await tx((c) =>
        c.query("update members set email = $2 where id = $1 and entra_oid is null", [
          data.id,
          data.email,
        ]),
      );
      if (!rowCount) throw new Error("This person has already signed in with that email.");
    } catch (error) {
      throw isDuplicate(error) ? new Error("That email is already in use") : error;
    }
    return { id: data.id };
  });

export const setMemberRole = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), role }).parse(input))
  .handler(async ({ data, context }) => {
    if (data.id === context.member.id) throw new Error("You can't change your own role");
    const { rowCount } = await tx((c) =>
      c.query("update members set role = $2 where id = $1", [data.id, data.role]),
    );
    if (!rowCount) throw new Error("That account no longer exists.");
    return { id: data.id };
  });

export const setUserActive = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), is_active: z.boolean() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    if (data.id === context.member.id) throw new Error("You can't change your own access");
    const { rowCount } = await tx((c) =>
      c.query("update members set is_active = $2 where id = $1", [data.id, data.is_active]),
    );
    if (!rowCount) throw new Error("That account no longer exists.");
    return data;
  });
