// The site's own Postgres database (Neon, connected through Vercel).
import pg from "pg";

// Dates travel to the browser as text, the way the screens expect them.
pg.types.setTypeParser(pg.types.builtins.TIMESTAMPTZ, (value) => new Date(value).toISOString());

export type Client = pg.PoolClient;

let pool: pg.Pool | undefined;
let ready: Promise<void> | undefined;

function getPool() {
  pool ??= new pg.Pool({
    connectionString: process.env["DATABASE_URL"] || process.env["POSTGRES_URL"],
    max: 3,
    idleTimeoutMillis: 10_000,
  });
  return pool;
}

const SCHEMA = `
create table if not exists members (
  id uuid primary key default gen_random_uuid(),
  email text unique check (email = lower(btrim(email))),
  entra_oid text unique,
  first_name text not null default '',
  last_name text not null default '',
  initials text not null default '',
  role text not null default 'user' check (role in ('admin', 'user')),
  is_active boolean not null default true,
  last_seen_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists shipments (
  id uuid primary key default gen_random_uuid(),
  booth_number text not null default '',
  show_name text not null default '',
  exhibitor_name text not null default '',
  pro_number text not null default '',
  invoice_number text not null default '',
  city text not null default '',
  state text not null default '',
  estimated_weight text not null default '',
  shipping_date text not null default '',
  delivery_date text not null default '',
  actual_costs text not null default '',
  final_invoice text not null default '',
  actual_revenue text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  created_by uuid references members (id),
  created_by_initials text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shipments_created_by on shipments (created_by);
create index if not exists shipments_attachments on shipments using gin (attachments jsonb_path_ops);
create table if not exists shows (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid references members (id),
  created_by_initials text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists shows_name on shows (upper(name));
create table if not exists shipment_audit (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid,
  exhibitor_name text not null default '',
  action text not null,
  actor_id uuid,
  actor_initials text not null default '',
  changes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists shipment_audit_created_at on shipment_audit (created_at desc);
create table if not exists files (
  path text primary key,
  uploaded_by uuid references members (id),
  created_at timestamptz not null default now()
);`;

async function run<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const c = await getPool().connect();
  try {
    await c.query("begin");
    const result = await fn(c);
    await c.query("commit");
    return result;
  } catch (error) {
    await c.query("rollback").catch(() => {});
    throw error;
  } finally {
    c.release();
  }
}

/** Runs work in one transaction. The tables are created the first time. */
export async function tx<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  ready ??= run(async (c) => {
    await c.query("select pg_advisory_xact_lock(727200)");
    await c.query(SCHEMA);
  }).catch((error) => {
    ready = undefined;
    throw error;
  });
  await ready;
  return run(fn);
}

export const isDuplicate = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === "23505";
