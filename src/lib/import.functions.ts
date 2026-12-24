// Brings the data over from the old Lovable database. Remove this once the move is finished.
import { createServerFn } from "@tanstack/react-start";
import { list } from "@vercel/blob";
import { requireAdmin } from "@/lib/auth-middleware";
import { tx, type Client } from "@/lib/db.server";
import { z } from "zod";

const id = z.string().uuid();
const text = z
  .string()
  .nullish()
  .transform((v) => v ?? "");
const when = z.string().min(10);
const attachment = z.object({ path: z.string(), name: z.string(), size: z.number().optional() });

const bundle = z.object({
  members: z.array(
    z.object({
      id,
      email: z.string().trim().toLowerCase().email().nullable(),
      first_name: text,
      last_name: text,
      initials: text,
      role: z.enum(["admin", "user"]),
      is_active: z.boolean(),
      created_at: when,
    }),
  ),
  shipments: z.array(
    z.object({
      id,
      booth_number: text,
      show_name: text,
      exhibitor_name: text,
      pro_number: text,
      invoice_number: text,
      city: text,
      state: text,
      estimated_weight: text,
      shipping_date: text,
      delivery_date: text,
      actual_costs: text,
      final_invoice: text,
      actual_revenue: text,
      attachments: z.array(attachment),
      created_by: id.nullable(),
      created_by_initials: text,
      created_at: when,
      updated_at: when,
    }),
  ),
  shows: z.array(
    z.object({
      id,
      name: z.string().min(1),
      created_by: id.nullable(),
      created_by_initials: text,
      created_at: when,
      updated_at: when,
    }),
  ),
  audit: z.array(
    z.object({
      id,
      shipment_id: id.nullable(),
      exhibitor_name: text,
      action: z.string(),
      actor_id: id.nullable(),
      actor_initials: text,
      changes: z.record(z.unknown()),
      created_at: when,
    }),
  ),
});

/** Accepts the copied result as is, whether or not it is wrapped in a list or a column. */
function readBundle(raw: string) {
  let value: unknown = JSON.parse(raw);
  for (let i = 0; i < 4; i++) {
    if (Array.isArray(value) && value.length === 1) value = value[0];
    else if (typeof value === "string") value = JSON.parse(value);
    else if (value && typeof value === "object" && "data" in value) value = value.data;
    else break;
  }
  return bundle.parse(value);
}

async function insertAll(c: Client, table: string, rows: Record<string, unknown>[]) {
  for (const row of rows) {
    const names = Object.keys(row);
    await c.query(
      `insert into ${table} (${names.join(", ")}) values (${names.map((_, i) => `$${i + 1}`).join(", ")})`,
      names.map((name) => {
        const value = row[name];
        return value !== null && typeof value === "object" ? JSON.stringify(value) : value;
      }),
    );
  }
}

export const importData = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input: unknown) =>
    z.object({ json: z.string().min(2), replace: z.boolean() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    let from: z.infer<typeof bundle>;
    try {
      from = readBundle(data.json);
    } catch (error) {
      console.error(
        "Import could not be read",
        error instanceof z.ZodError ? error.issues.slice(0, 5) : error,
      );
      throw new Error("That doesn't look like the copied data. Copy it again and paste all of it.");
    }
    return tx(async (c) => {
      const here = (await c.query("select count(*)::int as n from shipments")).rows[0].n;
      if (here && !data.replace)
        throw new Error("Tick the box to replace what's already on this site.");
      // Someone may already have signed in here, so match people by email and keep their new record.
      const ids = new Map<string, string>();
      for (const m of from.members) {
        const existing = (
          await c.query(
            "select id from members where id = $1 or email = $2 order by (email = $2) desc nulls last",
            [m.id, m.email],
          )
        ).rows[0];
        if (existing) {
          await c.query(
            "update members set first_name = $2, last_name = $3, initials = $4 where id = $1",
            [existing.id, m.first_name, m.last_name, m.initials],
          );
          ids.set(m.id, existing.id);
        } else {
          // Without an email nobody can sign in with it, so it is only kept as a name on old records.
          await insertAll(c, "members", [{ ...m, is_active: m.is_active && Boolean(m.email) }]);
          ids.set(m.id, m.id);
        }
      }
      const person = (old: string | null) => (old ? (ids.get(old) ?? null) : null);

      await c.query("delete from shipment_audit");
      await c.query("delete from shipments");
      await c.query("delete from shows");
      await insertAll(
        c,
        "shows",
        from.shows.map((r) => ({ ...r, created_by: person(r.created_by) })),
      );
      await insertAll(
        c,
        "shipments",
        from.shipments.map((r) => ({ ...r, created_by: person(r.created_by) })),
      );
      await insertAll(
        c,
        "shipment_audit",
        from.audit.map((r) => ({ ...r, actor_id: person(r.actor_id) })),
      );
      const paths = [...new Set(from.shipments.flatMap((s) => s.attachments.map((a) => a.path)))];
      await c.query(
        "insert into files (path, uploaded_by) select unnest($1::text[]), $2 on conflict do nothing",
        [paths, context.member.id],
      );
      return {
        members: from.members.length,
        shipments: from.shipments.length,
        shows: from.shows.length,
        audit: from.audit.length,
        withoutOwner: from.shipments.filter((s) => !person(s.created_by)).length,
      };
    });
  });

/** How much is here now, and which attachments still need their file. */
export const importStatus = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const { rows } = await tx((c) => c.query("select attachments from shipments"));
    const all = new Map<string, z.infer<typeof attachment>>();
    for (const row of rows) {
      for (const file of row.attachments as z.infer<typeof attachment>[]) all.set(file.path, file);
    }
    const stored = new Set<string>();
    let storageReady = true;
    if (all.size) {
      try {
        let cursor: string | undefined;
        do {
          const page = await list({ limit: 1000, ...(cursor ? { cursor } : {}) });
          for (const blob of page.blobs) stored.add(blob.pathname);
          cursor = page.hasMore ? page.cursor : undefined;
        } while (cursor);
      } catch (error) {
        console.error(
          "File storage could not be read:",
          error instanceof Error ? error.message : error,
        );
        storageReady = false;
      }
    }
    return {
      shipments: rows.length,
      files: all.size,
      storageReady,
      missing: [...all.values()].filter((file) => !stored.has(file.path)),
    };
  });
