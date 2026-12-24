import { createServerFn } from "@tanstack/react-start";
import { requireMember } from "@/lib/auth-middleware";
import { tx, type Client } from "@/lib/db.server";
import type { Member } from "@/lib/session.server";
import { z } from "zod";

const exhibitorInput = z.object({
  booth_number: z.string().trim().max(50).default(""),
  show_name: z.string().trim().min(1, "Show is required").max(200),
  exhibitor_name: z.string().trim().max(200).default(""),
  pro_number: z.string().trim().max(100).default(""),
  invoice_number: z.string().trim().max(100).default(""),
  city: z.string().trim().max(120).default(""),
  state: z.string().trim().max(50).default(""),
  estimated_weight: z.string().trim().max(50).default(""),
  shipping_date: z.string().trim().max(50).default(""),
  delivery_date: z.string().trim().max(50).default(""),
  actual_costs: z.string().trim().max(50).default(""),
  final_invoice: z.string().trim().max(50).default(""),
  actual_revenue: z.string().trim().max(50).default(""),
});

export type ExhibitorInput = z.infer<typeof exhibitorInput>;

const attachmentSchema = z.object({
  path: z.string().min(1).max(500),
  name: z.string().min(1).max(300),
  size: z.number().nonnegative().optional(),
});
export type Attachment = z.infer<typeof attachmentSchema>;
const attachmentsField = z.array(attachmentSchema).max(20);

export type Exhibitor = ExhibitorInput & {
  id: string;
  attachments: Attachment[];
  created_by_initials: string;
  created_at: string;
  updated_at: string;
};

const FIELDS = [
  "booth_number",
  "show_name",
  "exhibitor_name",
  "pro_number",
  "invoice_number",
  "city",
  "state",
  "estimated_weight",
  "shipping_date",
  "delivery_date",
  "actual_costs",
  "final_invoice",
  "actual_revenue",
] as const satisfies readonly (keyof ExhibitorInput)[];

const COLUMNS = `id, ${FIELDS.join(", ")}, attachments, created_by_initials, created_at, updated_at`;

// Admins see every shipment; everyone else sees the ones they created.
const MINE = "($1::boolean or created_by = $2)";
const who = (member: Member) => [member.isAdmin, member.id];

/** Keeps a record of who changed what. */
async function logChange(
  c: Client,
  member: Member,
  action: "insert" | "update" | "delete",
  row: { id: string; exhibitor_name: string },
  changes: Record<string, { from: unknown; to: unknown }> = {},
) {
  await c.query(
    `insert into shipment_audit (shipment_id, exhibitor_name, action, actor_id, actor_initials, changes)
     values ($1, $2, $3, $4, $5, $6)`,
    [row.id, row.exhibitor_name, action, member.id, member.initials, JSON.stringify(changes)],
  );
}

/** A shipment can only point at files already on it, or files this person uploaded. */
async function checkFiles(c: Client, member: Member, next: Attachment[], current: Attachment[]) {
  const known = new Set(current.map((file) => file.path));
  const added = [...new Set(next.map((file) => file.path))].filter((path) => !known.has(path));
  if (!added.length) return;
  const { rows } = await c.query(
    "select path from files where path = any($1) and ($2::boolean or uploaded_by = $3)",
    [added, ...who(member)],
  );
  if (rows.length !== added.length)
    throw new Error("One of the attachments didn't upload. Add it again.");
}

export const listExhibitors = createServerFn({ method: "GET" })
  .middleware([requireMember])
  .handler(async ({ context }) => {
    const { rows } = await tx((c) =>
      c.query(
        `select ${COLUMNS} from shipments where ${MINE} order by created_at, id`,
        who(context.member),
      ),
    );
    return rows as Exhibitor[];
  });

export const getExhibitor = createServerFn({ method: "GET" })
  .middleware([requireMember])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { rows } = await tx((c) =>
      c.query(`select ${COLUMNS} from shipments where ${MINE} and id = $3`, [
        ...who(context.member),
        data.id,
      ]),
    );
    return (rows[0] ?? null) as Exhibitor | null;
  });

export const createExhibitor = createServerFn({ method: "POST" })
  .middleware([requireMember])
  .inputValidator((input: unknown) =>
    exhibitorInput.extend({ attachments: attachmentsField.default([]) }).parse(input),
  )
  .handler(async ({ data, context: { member } }) =>
    tx(async (c) => {
      await checkFiles(c, member, data.attachments, []);
      const values = FIELDS.map((_, i) => `$${i + 1}`).join(", ");
      const n = FIELDS.length;
      const { rows } = await c.query(
        `insert into shipments (${FIELDS.join(", ")}, attachments, created_by, created_by_initials)
         values (${values}, $${n + 1}, $${n + 2}, $${n + 3}) returning ${COLUMNS}`,
        [
          ...FIELDS.map((f) => data[f]),
          JSON.stringify(data.attachments),
          member.id,
          member.initials,
        ],
      );
      const row = rows[0] as Exhibitor;
      await logChange(c, member, "insert", row);
      return row;
    }),
  );

export const updateExhibitor = createServerFn({ method: "POST" })
  .middleware([requireMember])
  .inputValidator((input: unknown) =>
    exhibitorInput
      .extend({ id: z.string().uuid(), attachments: attachmentsField.optional() })
      .parse(input),
  )
  .handler(async ({ data, context: { member } }) =>
    tx(async (c) => {
      const old = (
        await c.query(`select ${COLUMNS} from shipments where ${MINE} and id = $3 for update`, [
          ...who(member),
          data.id,
        ])
      ).rows[0] as Exhibitor | undefined;
      if (!old) throw new Error("That record no longer exists. Please refresh and try again.");
      const attachments = data.attachments ?? old.attachments;
      await checkFiles(c, member, attachments, old.attachments);

      const changes: Record<string, { from: unknown; to: unknown }> = {};
      for (const f of FIELDS) if (old[f] !== data[f]) changes[f] = { from: old[f], to: data[f] };
      const paths = (list: Attachment[]) => JSON.stringify(list.map((file) => file.path));
      if (paths(old.attachments) !== paths(attachments)) {
        changes["attachments"] = { from: old.attachments, to: attachments };
      }
      if (!Object.keys(changes).length) return old;

      const n = FIELDS.length;
      const { rows } = await c.query(
        `update shipments set ${FIELDS.map((f, i) => `${f} = $${i + 1}`).join(", ")},
           attachments = $${n + 1}, updated_at = now() where id = $${n + 2} returning ${COLUMNS}`,
        [...FIELDS.map((f) => data[f]), JSON.stringify(attachments), data.id],
      );
      const row = rows[0] as Exhibitor;
      await logChange(c, member, "update", row, changes);
      return row;
    }),
  );

export const deleteExhibitor = createServerFn({ method: "POST" })
  .middleware([requireMember])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context: { member } }) =>
    tx(async (c) => {
      const { rows } = await c.query(
        `delete from shipments where ${MINE} and id = $3 returning id, exhibitor_name`,
        [...who(member), data.id],
      );
      if (rows[0]) await logChange(c, member, "delete", rows[0]);
      return { ok: true };
    }),
  );
