-- AD-014 (draft): connections to the office's own systems (mailbox, QQCatalyst...).
-- The OAuth token is encrypted by the app with a server key; the database only ever sees ciphertext, and nobody but
-- service_role (server code) can read even that. The owner sees the connection's status and can disconnect it.

create table public.connections (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices (id) on delete cascade,
  -- ConnectionSystem in contracts/work.ts: only systems with a login we hold (BTIS, carriers, CrossLink have no API).
  system text not null check (system in ('email', 'qqcatalyst', 'quoting')),
  -- Approved bytea column: ciphertext only, written by server code.
  token_ciphertext bytea,
  scopes text[] not null default '{}'::text[] check (cardinality(scopes) <= 50),
  -- ConnectionStatus in contracts/work.ts.
  status text not null default 'pending' check (status in ('pending', 'active', 'expired', 'revoked', 'error')),
  last_sync_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (office_id, system)
);

-- Disconnecting drops the token at once, whoever does it.
create function app.connections_drop_revoked_token() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'revoked' then
    new.token_ciphertext := null;
  end if;
  return new;
end $$;

create trigger connections_drop_revoked_token before insert or update on public.connections
  for each row execute function app.connections_drop_revoked_token();
create trigger connections_updated_at before update on public.connections
  for each row execute function app.touch_updated_at();

alter table public.connections enable row level security;
alter table public.connections force row level security;

revoke all on table public.connections from anon, authenticated;

-- No grant on token_ciphertext for authenticated: not readable, not writable, by any staff role.
grant select (id, office_id, system, scopes, status, last_sync_at, created_at, updated_at)
  on table public.connections to authenticated;
grant insert (office_id, system) on table public.connections to authenticated;
grant update (status) on table public.connections to authenticated;
grant delete on table public.connections to authenticated;

-- Owner only. The owner may start a connection (pending; server code finishes the OAuth flow) and may disconnect
-- it (revoked); any other status change is server code's.
create policy connections_select on public.connections for select to authenticated
  using (app.has_role(office_id, array['owner']));
create policy connections_insert on public.connections for insert to authenticated
  with check (app.has_role(office_id, array['owner']) and status = 'pending');
create policy connections_update on public.connections for update to authenticated
  using (app.has_role(office_id, array['owner']))
  with check (app.has_role(office_id, array['owner']) and status = 'revoked');
create policy connections_delete on public.connections for delete to authenticated
  using (app.has_role(office_id, array['owner']));

revoke all on function app.connections_drop_revoked_token() from public;
