-- The API refuses UPDATE without WHERE.
create or replace function public.radar_write(p_key text, p_revision bigint, p_state jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  current_revision bigint;
begin
  perform tracker.guard(p_key);
  if jsonb_typeof(p_state->'candidates') is distinct from 'array' then
    raise exception 'Data Radar tidak valid.' using errcode = '22023';
  end if;
  insert into tracker.radar_state default values on conflict do nothing;
  select revision into current_revision from tracker.radar_state where single for update;
  if current_revision <> coalesce(p_revision, 0) then return null; end if;

  delete from tracker.radar_candidates c
    where not exists (select 1 from jsonb_array_elements(p_state->'candidates') item where (item->>'id')::uuid = c.id);
  insert into tracker.radar_candidates as c (id, data)
    select (item->>'id')::uuid, item from jsonb_array_elements(p_state->'candidates') item
    on conflict (id) do update set data = excluded.data, updated_at = now() where c.data <> excluded.data;
  update tracker.radar_state set revision = current_revision + 1, data = p_state - 'candidates' where single;
  return current_revision + 1;
end $$;
