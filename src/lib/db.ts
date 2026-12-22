import { Pool, types, type QueryResultRow } from "pg";

// Return DATE columns as plain "YYYY-MM-DD" strings (no timezone shifting).
types.setTypeParser(1082, (v) => v);
// COUNT(*) etc. come back as bigint strings; our numbers are small.
types.setTypeParser(20, (v) => parseInt(v, 10));

const SCHEMA = `
create table if not exists users (
  id serial primary key,
  username text not null unique,
  name text not null,
  role text not null default 'member',
  password_hash text not null,
  color text not null default '#0f766e',
  active boolean not null default true,
  failed_logins int not null default 0,
  locked_until timestamptz,
  last_digest date,
  created_at timestamptz not null default now()
);
create table if not exists properties (
  id serial primary key,
  name text not null,
  town text,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists properties_name_key on properties (lower(name));
create table if not exists recurring (
  id serial primary key,
  title text not null,
  description text not null default '',
  link_url text,
  assignee_id int references users(id),
  property_id int references properties(id),
  day_of_month int not null,
  urgent boolean not null default false,
  active boolean not null default true,
  created_by int references users(id),
  created_at timestamptz not null default now()
);
create table if not exists tasks (
  id serial primary key,
  title text not null,
  description text not null default '',
  link_url text,
  assignee_id int references users(id),
  created_by int references users(id),
  property_id int references properties(id),
  due_date date,
  urgent boolean not null default false,
  done boolean not null default false,
  completed_at timestamptz,
  completed_by int references users(id),
  recurring_id int references recurring(id) on delete set null,
  period text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (recurring_id, period)
);
create index if not exists tasks_open_idx on tasks (done, due_date);
create table if not exists comments (
  id serial primary key,
  task_id int not null references tasks(id) on delete cascade,
  user_id int references users(id),
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists comments_task_idx on comments (task_id);
create table if not exists attachments (
  id serial primary key,
  task_id int not null references tasks(id) on delete cascade,
  user_id int references users(id),
  filename text not null,
  mime text not null,
  size int not null,
  data bytea not null,
  created_at timestamptz not null default now()
);
create index if not exists attachments_task_idx on attachments (task_id);
create table if not exists reminders (
  id serial primary key,
  task_id int not null references tasks(id) on delete cascade,
  user_id int not null references users(id),
  remind_at timestamptz not null,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists reminders_due_idx on reminders (remind_at) where sent_at is null;
create table if not exists notifications (
  id serial primary key,
  user_id int not null references users(id),
  actor_id int references users(id),
  task_id int references tasks(id) on delete cascade,
  kind text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on notifications (user_id, created_at desc);
create table if not exists push_subs (
  id serial primary key,
  user_id int not null references users(id),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create table if not exists meta (key text primary key, value text);
create table if not exists categories (
  id serial primary key,
  name text not null,
  color text not null default '#52525b',
  created_at timestamptz not null default now()
);
create unique index if not exists categories_name_key on categories (lower(name));
with first_time as (
  insert into meta (key, value) values ('categories_seeded', '1') on conflict do nothing returning 1
)
insert into categories (name, color)
select v.name, v.color from (values
  ('Maintenance', '#c2410c'), ('Leasing', '#1d4ed8'), ('Accounting', '#4d7c0f'),
  ('Owners', '#7c3aed'), ('Tenants', '#0e7490'), ('Office', '#52525b')
) as v(name, color) where exists (select 1 from first_time)
on conflict do nothing;
alter table tasks add column if not exists category_id int references categories(id) on delete set null;
alter table recurring add column if not exists category_id int references categories(id) on delete set null;
alter table recurring add column if not exists checklist text not null default '';
create table if not exists checklist_items (
  id serial primary key,
  task_id int not null references tasks(id) on delete cascade,
  text text not null,
  done boolean not null default false,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists checklist_task_idx on checklist_items (task_id);
create table if not exists property_contacts (
  id serial primary key,
  property_id int not null references properties(id) on delete cascade,
  name text not null,
  phone text,
  created_at timestamptz not null default now()
);
create index if not exists property_contacts_idx on property_contacts (property_id);
create table if not exists activity (
  id serial primary key,
  task_id int not null references tasks(id) on delete cascade,
  user_id int references users(id),
  text text not null,
  created_at timestamptz not null default now()
);
create index if not exists activity_task_idx on activity (task_id);
-- Large files live in file storage; small/older ones may still be stored in "data".
alter table attachments add column if not exists storage_path text;
alter table attachments alter column data drop not null;
-- The app reaches the database only from the server. Row level security with no
-- policies blocks every other route in (for example Supabase's public data API).
alter table users enable row level security;
alter table properties enable row level security;
alter table recurring enable row level security;
alter table tasks enable row level security;
alter table comments enable row level security;
alter table attachments enable row level security;
alter table reminders enable row level security;
alter table notifications enable row level security;
alter table push_subs enable row level security;
alter table meta enable row level security;
alter table categories enable row level security;
alter table checklist_items enable row level security;
alter table property_contacts enable row level security;
alter table activity enable row level security;
`;


type G = { pool?: Pool; ready?: Promise<void> };
const g = globalThis as unknown as { __rmr?: G };
const state: G = (g.__rmr ??= {});

export function dbUrl(): string {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return url;
}

function pool(): Pool {
  if (!state.pool) {
    // SSL is configured below, so drop ssl hints from the URL (they would override it).
    const url = new URL(dbUrl());
    const noSsl = url.searchParams.get("sslmode") === "disable";
    for (const k of ["sslmode", "sslrootcert", "supa", "pgbouncer"]) url.searchParams.delete(k);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    // Supabase serves a certificate from its own authority, which Node does not know.
    const selfSigned = /\.supabase\.(com|co)$/.test(url.hostname);
    state.pool = new Pool({
      connectionString: url.toString(),
      max: 5,
      ssl: local || noSsl ? undefined : { rejectUnauthorized: !selfSigned },
    });
  }
  return state.pool;
}

async function ensureSchema(): Promise<void> {
  const client = await pool().connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(770011)");
    await client.query(SCHEMA);
    await client.query("commit");
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export async function q<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (!state.ready) {
    state.ready = ensureSchema().catch((e) => {
      state.ready = undefined;
      throw e;
    });
  }
  await state.ready;
  const res = await pool().query<T>(text, params);
  return res.rows;
}

export async function q1<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T | undefined> {
  return (await q<T>(text, params))[0];
}
