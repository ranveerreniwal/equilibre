-- ============================================================================
-- Équilibre migration 0070: app_config — a minimum-supported-version gate.
-- ----------------------------------------------------------------------------
-- No mechanism previously existed to stop an old, already-installed build
-- from talking to a schema that's moved past it (a breaking RPC signature
-- change, a removed column an old client still reads). A single-row table,
-- readable by anyone (including signed-out users — the gate has to run
-- before auth) but writable only via the dashboard/service role, no client
-- write path at all. lib/versionGate.ts reads this key and compares it
-- against the running app's own version (app.json).
-- ============================================================================

create table if not exists public.app_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.app_config enable row level security;

create policy "app_config readable by anyone"
  on public.app_config for select
  using (true);

-- Seed with the current shipped version, so the gate is a no-op until this
-- row is deliberately bumped ahead of a real build.
insert into public.app_config (key, value)
values ('min_supported_version', '"0.1.0"')
on conflict (key) do nothing;
