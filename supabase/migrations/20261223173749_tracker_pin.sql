-- Sign in with a short PIN. The server sends only an HMAC of the PIN, keyed with the owner key.
-- The HMAC uses the row 'pin' in tracker.access. tracker.guard reads only the row 'server'.
create table tracker.pin_attempts (
  id bigint generated always as identity primary key,
  client text not null check (client ~ '^[0-9a-f]{64}$'),
  at timestamptz not null default now()
);
create index pin_attempts_time on tracker.pin_attempts (at);
alter table tracker.pin_attempts enable row level security;
revoke all on tracker.pin_attempts from public, anon, authenticated;

-- A short PIN needs a limit: 5 wrong tries per client in 15 minutes, and 30 in total per day.
create function public.tracker_pin(p_key text, p_action text, p_hash text default null, p_client text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  saved text;
begin
  perform tracker.guard(p_key);
  -- One request at a time, so parallel tries cannot pass the limit together.
  perform pg_advisory_xact_lock(hashtext('tracker_pin'));
  select hash into saved from tracker.access where name = 'pin';
  if p_action = 'has' then
    return case when saved is null then 'none' else 'ok' end;
  elsif p_action = 'set' then
    insert into tracker.access (name, hash) values ('pin', p_hash) on conflict (name) do update set hash = excluded.hash;
    delete from tracker.pin_attempts where true;
    return 'ok';
  elsif p_action = 'clear' then
    delete from tracker.access where name = 'pin';
    return 'ok';
  elsif p_action = 'check' then
    if saved is null then return 'none'; end if;
    if p_hash is null or p_client is null then raise exception 'Data kosong.' using errcode = '22023'; end if;
    delete from tracker.pin_attempts where at < now() - interval '1 day';
    if (select count(*) from tracker.pin_attempts) >= 30
      or (select count(*) from tracker.pin_attempts where client = p_client and at > now() - interval '15 minutes') >= 5 then
      return 'locked';
    end if;
    if saved = p_hash then
      delete from tracker.pin_attempts where client = p_client;
      return 'ok';
    end if;
    insert into tracker.pin_attempts (client) values (p_client);
    return 'wrong';
  end if;
  raise exception 'Tindakan tidak dikenal.' using errcode = '22023';
end $$;

revoke all on function public.tracker_pin(text, text, text, text) from public, anon, authenticated;
grant execute on function public.tracker_pin(text, text, text, text) to anon;
