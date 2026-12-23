-- Private tables for the tracker and the Radar. The API can reach only the functions at the end.
create schema tracker;
revoke all on schema tracker from public, anon, authenticated;

create table tracker.access (
  name text primary key,
  hash text not null check (hash ~ '^[0-9a-f]{64}$')
);

create table tracker.competitions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> ''),
  organizer text not null default '',
  project text not null default '',
  folder text not null default '',
  status text not null default 'option' check (status in ('option','planned','active','sent','waiting','finished','dropped')),
  start_date date,
  deadline_date date not null,
  deadline_time time,
  announcement_date date,
  submitted_at timestamp,
  url text not null default '' check (url = '' or url ~* '^https?://'),
  rules_url text not null default '' check (rules_url = '' or rules_url ~* '^https?://'),
  submit_url text not null default '' check (submit_url = '' or submit_url ~* '^https?://'),
  proof_url text not null default '' check (proof_url = '' or proof_url ~* '^https?://'),
  rules text not null default '',
  notes text not null default '',
  updated_by text not null default 'owner' check (updated_by in ('owner','mcp','csv','migration')),
  updated_at timestamptz not null default now(),
  check (start_date is null or start_date <= deadline_date)
);
comment on column tracker.competitions.deadline_time is 'WIB. Kosong jika jam belum pasti.';
comment on column tracker.competitions.submitted_at is 'WIB, tanpa zona waktu.';

-- Every edited or deleted row stays here, so an owner can restore it.
create table tracker.competition_history (
  id bigint generated always as identity primary key,
  competition_id uuid not null,
  action text not null,
  data jsonb not null,
  changed_at timestamptz not null default now()
);
create index competition_history_row on tracker.competition_history (competition_id, changed_at desc);

create table tracker.sessions (
  digest text primary key check (digest ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null
);

create table tracker.radar_candidates (
  id uuid primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create table tracker.radar_state (
  single boolean primary key default true check (single),
  revision bigint not null default 0,
  data jsonb not null default '{}'
);

alter table tracker.access enable row level security;
alter table tracker.competitions enable row level security;
alter table tracker.competition_history enable row level security;
alter table tracker.sessions enable row level security;
alter table tracker.radar_candidates enable row level security;
alter table tracker.radar_state enable row level security;

create function tracker.guard(p_key text) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_key is null or not exists (
    select 1 from tracker.access where name = 'server' and hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex')
  ) then
    raise exception 'Akses ditolak.' using errcode = '28000';
  end if;
end $$;

-- The same field names and text formats as the application.
create function tracker.competition_json(r tracker.competitions) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'name', r.name, 'organizer', r.organizer, 'project', r.project, 'folder', r.folder, 'status', r.status,
    'start', coalesce(to_char(r.start_date, 'YYYY-MM-DD'), ''), 'deadline', to_char(r.deadline_date, 'YYYY-MM-DD'),
    'time', coalesce(to_char(r.deadline_time, 'HH24:MI'), ''), 'announcement', coalesce(to_char(r.announcement_date, 'YYYY-MM-DD'), ''),
    'submittedAt', coalesce(to_char(r.submitted_at, 'YYYY-MM-DD"T"HH24:MI'), ''),
    'url', r.url, 'rulesUrl', r.rules_url, 'submitUrl', r.submit_url, 'proofUrl', r.proof_url, 'rules', r.rules, 'notes', r.notes,
    'updatedBy', r.updated_by, 'updatedAt', to_char(r.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  )
$$;

create function tracker.keep_history() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into tracker.competition_history (competition_id, action, data) values (old.id, lower(tg_op), tracker.competition_json(old));
  return null;
end $$;
create trigger keep_history after update or delete on tracker.competitions
  for each row execute function tracker.keep_history();

create function public.tracker_list(p_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform tracker.guard(p_key);
  return (select coalesce(jsonb_agg(tracker.competition_json(c) order by c.deadline_date, c.id), '[]') from tracker.competitions c);
end $$;

-- Insert, replace or delete one row. The complete previous row must still match.
create function public.tracker_write(p_key text, p_before jsonb, p_after jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  found_row tracker.competitions;
begin
  perform tracker.guard(p_key);
  if p_before is not null then
    select * into found_row from tracker.competitions where id = (p_before->>'id')::uuid for update;
    if not found or tracker.competition_json(found_row) <> p_before then return false; end if;
    if p_after is null then
      delete from tracker.competitions where id = found_row.id;
      return true;
    end if;
    if p_after->>'id' is distinct from p_before->>'id' then return false; end if;
  elsif p_after is null then
    raise exception 'Data kosong.' using errcode = '22023';
  end if;

  insert into tracker.competitions as c (
    id, name, organizer, project, folder, status, start_date, deadline_date, deadline_time, announcement_date, submitted_at,
    url, rules_url, submit_url, proof_url, rules, notes, updated_by, updated_at
  ) values (
    (p_after->>'id')::uuid, p_after->>'name', p_after->>'organizer', p_after->>'project', p_after->>'folder', p_after->>'status',
    nullif(p_after->>'start', '')::date, (p_after->>'deadline')::date, nullif(p_after->>'time', '')::time,
    nullif(p_after->>'announcement', '')::date, nullif(p_after->>'submittedAt', '')::timestamp,
    p_after->>'url', p_after->>'rulesUrl', p_after->>'submitUrl', p_after->>'proofUrl', p_after->>'rules', p_after->>'notes',
    p_after->>'updatedBy', (p_after->>'updatedAt')::timestamptz
  )
  on conflict (id) do update set
    name = excluded.name, organizer = excluded.organizer, project = excluded.project, folder = excluded.folder, status = excluded.status,
    start_date = excluded.start_date, deadline_date = excluded.deadline_date, deadline_time = excluded.deadline_time,
    announcement_date = excluded.announcement_date, submitted_at = excluded.submitted_at, url = excluded.url, rules_url = excluded.rules_url,
    submit_url = excluded.submit_url, proof_url = excluded.proof_url, rules = excluded.rules, notes = excluded.notes,
    updated_by = excluded.updated_by, updated_at = excluded.updated_at
  where p_before is not null;
  -- A new row with an existing id changes nothing.
  return found;
end $$;

create function public.tracker_session(p_key text, p_action text, p_digest text, p_expires bigint default null) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform tracker.guard(p_key);
  if p_action = 'valid' then
    return exists (select 1 from tracker.sessions where digest = p_digest and expires_at > now());
  elsif p_action = 'signIn' then
    delete from tracker.sessions where expires_at <= now();
    insert into tracker.sessions values (p_digest, to_timestamp(p_expires / 1000.0));
  elsif p_action = 'signOut' then
    delete from tracker.sessions where digest = p_digest;
  else
    raise exception 'Tindakan tidak dikenal.' using errcode = '22023';
  end if;
  return true;
end $$;

create function public.radar_read(p_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform tracker.guard(p_key);
  return (
    select jsonb_build_object('revision', s.revision, 'state', s.data || jsonb_build_object('candidates',
      (select coalesce(jsonb_agg(c.data order by c.data->>'created', c.id), '[]') from tracker.radar_candidates c)))
    from tracker.radar_state s
  );
end $$;

-- Save one complete revision. Returns null when another writer was first.
create function public.radar_write(p_key text, p_revision bigint, p_state jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  current_revision bigint;
begin
  perform tracker.guard(p_key);
  if jsonb_typeof(p_state->'candidates') is distinct from 'array' then
    raise exception 'Data Radar tidak valid.' using errcode = '22023';
  end if;
  insert into tracker.radar_state default values on conflict do nothing;
  select revision into current_revision from tracker.radar_state for update;
  if current_revision <> coalesce(p_revision, 0) then return null; end if;

  delete from tracker.radar_candidates c
    where not exists (select 1 from jsonb_array_elements(p_state->'candidates') item where (item->>'id')::uuid = c.id);
  insert into tracker.radar_candidates as c (id, data)
    select (item->>'id')::uuid, item from jsonb_array_elements(p_state->'candidates') item
    on conflict (id) do update set data = excluded.data, updated_at = now() where c.data <> excluded.data;
  update tracker.radar_state set revision = current_revision + 1, data = p_state - 'candidates';
  return current_revision + 1;
end $$;

revoke all on all functions in schema tracker from public, anon, authenticated;
revoke all on function public.tracker_list(text), public.tracker_write(text, jsonb, jsonb), public.tracker_session(text, text, text, bigint),
  public.radar_read(text), public.radar_write(text, bigint, jsonb) from public, anon, authenticated;
-- The publishable key uses this role. Every function also checks the server secret.
grant execute on function public.tracker_list(text), public.tracker_write(text, jsonb, jsonb), public.tracker_session(text, text, text, bigint),
  public.radar_read(text), public.radar_write(text, bigint, jsonb) to anon;

-- Then store only the SHA-256 hash of TRACKER_SUPABASE_SECRET. Run it by hand and do not save it in Git:
-- insert into tracker.access (name, hash) values ('server', '<hash>') on conflict (name) do update set hash = excluded.hash;
