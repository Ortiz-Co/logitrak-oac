import { createServerFn } from "@tanstack/react-start";
import { requireMember } from "@/lib/auth-middleware";
import { isDuplicate, tx } from "@/lib/db.server";
import { z } from "zod";

export type DirectoryEntry = {
  id: string;
  name: string;
  created_by_initials: string;
  created_at: string;
};

const COLUMNS = "id, name, created_by_initials, created_at";
const showName = z.string().trim().min(1, "Show name is required").max(200);

const friendly = (error: unknown) =>
  isDuplicate(error) ? new Error("That show is already on the list") : error;

export const listDirectory = createServerFn({ method: "GET" })
  .middleware([requireMember])
  .handler(async () => {
    const { rows } = await tx((c) => c.query(`select ${COLUMNS} from shows order by name`));
    return rows as DirectoryEntry[];
  });

export const createDirectoryEntry = createServerFn({ method: "POST" })
  .middleware([requireMember])
  .inputValidator((input: unknown) => z.object({ name: showName }).parse(input))
  .handler(async ({ data, context: { member } }) => {
    try {
      const { rows } = await tx((c) =>
        c.query(
          `insert into shows (name, created_by, created_by_initials) values ($1, $2, $3) returning ${COLUMNS}`,
          [data.name.toUpperCase(), member.id, member.initials],
        ),
      );
      return rows[0] as DirectoryEntry;
    } catch (error) {
      throw friendly(error);
    }
  });

export const deleteDirectoryEntry = createServerFn({ method: "POST" })
  .middleware([requireMember])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    await tx((c) => c.query("delete from shows where id = $1", [data.id]));
    return { ok: true };
  });

export const updateDirectoryEntry = createServerFn({ method: "POST" })
  .middleware([requireMember])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), name: showName }).parse(input),
  )
  .handler(async ({ data, context: { member } }) => {
    const name = data.name.toUpperCase();
    try {
      return await tx(async (c) => {
        const old = (await c.query("select name from shows where id = $1 for update", [data.id]))
          .rows[0];
        if (!old) throw new Error("That show is no longer on the list. Please refresh.");
        const { rows } = await c.query(
          `update shows set name = $2, updated_at = now() where id = $1 returning ${COLUMNS}`,
          [data.id, name],
        );
        // Shows are shared, so a rename carries over to every shipment that uses it.
        if (old.name !== name) {
          await c.query(
            `with renamed as (
               update shipments set show_name = $2, updated_at = now() where show_name = $1
               returning id, exhibitor_name)
             insert into shipment_audit (shipment_id, exhibitor_name, action, actor_id, actor_initials, changes)
             select id, exhibitor_name, 'update', $3, $4,
               jsonb_build_object('show_name', jsonb_build_object('from', $1::text, 'to', $2::text))
             from renamed`,
            [old.name, name, member.id, member.initials],
          );
        }
        return rows[0] as DirectoryEntry;
      });
    } catch (error) {
      throw friendly(error);
    }
  });
