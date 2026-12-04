-- ===== Синхронизация: две функции прямо в базе =====
-- Куда вставлять: Supabase -> SQL Editor -> New query -> вставить всё -> Run.
-- Секретов здесь нет.
--
-- Зачем функции? Если сохранять таблицы по очереди и интернет оборвётся посередине,
-- в облаке останется половина прогресса. Функция выполняется "всё или ничего".
--
-- security invoker = функция работает с правами того, кто её вызвал,
-- поэтому замки RLS из setup.sql продолжают действовать.

-- ---------- Забрать весь свой прогресс одним ответом ----------
create or replace function public.load_all()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'updated_at', p.updated_at,
    'achievements', p.achievements,
    'branches', coalesce((select jsonb_agg(jsonb_build_object(
        'id', b.id, 'title', b.title, 'color', b.color) order by b.position)
      from public.branches b where b.user_id = p.user_id), '[]'::jsonb),
    'skills', coalesce((select jsonb_agg(jsonb_build_object(
        'id', s.id, 'branch_id', s.branch_id, 'name', s.name, 'done', s.done) order by s.branch_id, s.position)
      from public.skills s where s.user_id = p.user_id), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object(
        'id', e.id, 'branch_id', e.branch_id, 'skill_id', e.skill_id, 'xp', e.xp,
        'label', e.label, 'source', e.source, 'time', e.time) order by e.time, e.id)
      from public.events e where e.user_id = p.user_id), '[]'::jsonb)
  )
  from public.profiles p
  where p.user_id = (select auth.uid());
$$;

-- ---------- Сохранить весь прогресс ----------
-- expected — "номер версии" (время), который видел сайт. Если в облаке уже другой,
-- значит другое устройство успело раньше: ничего не трогаем и сообщаем о конфликте.
create or replace function public.save_all(payload jsonb, expected timestamptz default null)
returns timestamptz
language plpgsql
security invoker
set search_path = ''
as $$
declare
  me      uuid := auth.uid();
  seen    timestamptz;
  stamp   timestamptz := clock_timestamp();
begin
  if me is null then
    raise exception 'not signed in';
  end if;
  -- два сохранения одного человека не должны идти одновременно
  perform pg_advisory_xact_lock(hashtext(me::text));

  select p.updated_at into seen from public.profiles p where p.user_id = me;
  if seen is distinct from expected then
    raise exception 'conflict' using errcode = 'PT409';
  end if;

  insert into public.profiles (user_id, name, achievements, updated_at)
  values (me, payload->>'name', payload->'achievements', stamp)
  on conflict (user_id) do update
    set name = excluded.name, achievements = excluded.achievements, updated_at = excluded.updated_at;

  -- навыки и журнал записываем заново
  delete from public.events e where e.user_id = me;
  delete from public.skills s where s.user_id = me;
  -- ветки обновляем на месте, чтобы не сбрасывать галочку "видно друзьям" (шаг 6)
  delete from public.branches b
  where b.user_id = me
    and b.id not in (select x->>'id' from jsonb_array_elements(payload->'branches') x);

  insert into public.branches (user_id, id, title, color, position)
  select me, x->>'id', x->>'title', x->>'color', (n - 1)::int
  from jsonb_array_elements(payload->'branches') with ordinality t(x, n)
  on conflict (user_id, id) do update
    set title = excluded.title, color = excluded.color, position = excluded.position;

  insert into public.skills (user_id, id, branch_id, name, done, position)
  select me, x->>'id', x->>'branch_id', x->>'name', (x->>'done')::boolean, (n - 1)::int
  from jsonb_array_elements(payload->'skills') with ordinality t(x, n);

  insert into public.events (user_id, id, branch_id, skill_id, xp, label, source, time)
  select me, x->>'id', x->>'branch_id', x->>'skill_id', (x->>'xp')::int,
         x->>'label', x->>'source', (x->>'time')::timestamptz
  from jsonb_array_elements(payload->'events') x;

  return stamp;
end;
$$;

-- Вызывать функции может только вошедший человек, гость — нет
revoke execute on function public.load_all() from public, anon;
revoke execute on function public.save_all(jsonb, timestamptz) from public, anon;
grant execute on function public.load_all() to authenticated;
grant execute on function public.save_all(jsonb, timestamptz) to authenticated;
