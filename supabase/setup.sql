-- ===== База «Созвездия»: таблицы и правила доступа =====
-- Куда вставлять: Supabase -> SQL Editor -> New query -> вставить всё -> Run.
-- Запускать один раз. Секретов в этом файле нет.
--
-- SQL — это язык, на котором разговаривают с базой данных.
-- Таблица — как лист Excel: колонки (что храним) и строки (записи).

-- ---------- Профиль: один на человека ----------
create table public.profiles (
  user_id      uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  name         text not null default 'pyfok' check (char_length(name) between 1 and 40),
  achievements jsonb not null default '{}',          -- когда какое достижение получено
  updated_at   timestamptz not null default now()
);

-- ---------- Ветки ----------
create table public.branches (
  user_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id       text not null,
  title    text not null check (char_length(title) between 1 and 40),
  color    text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  position int  not null,                            -- место по кругу
  visible  boolean not null default false,           -- видно ли друзьям (пригодится на шаге 6)
  primary key (user_id, id)
);

-- ---------- Навыки ----------
create table public.skills (
  user_id   uuid not null default auth.uid(),
  id        text not null,
  branch_id text not null,
  name      text not null check (char_length(name) between 1 and 80),
  done      boolean not null default false,
  position  int not null,                            -- порядок внутри ветки
  primary key (user_id, id),
  -- удалили ветку — её навыки удаляются вместе с ней
  foreign key (user_id, branch_id) references public.branches (user_id, id) on delete cascade
);

-- ---------- Журнал опыта ----------
-- Сюда же потом будут писать Telegram-бот, Steam и GitHub (колонка source).
create table public.events (
  user_id   uuid not null default auth.uid(),
  id        text not null,
  branch_id text not null,
  skill_id  text,                                    -- пусто, если это кнопка "+опыт"
  xp        int  not null check (xp between 0 and 10000),
  label     text not null check (char_length(label) <= 100),
  source    text not null default 'manual',
  time      timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, branch_id) references public.branches (user_id, id) on delete cascade
);

-- ===== Замки (RLS — Row Level Security, "защита на уровне строк") =====
-- Без них любой, у кого есть публичный ключ, мог бы читать всю таблицу.
alter table public.profiles enable row level security;
alter table public.branches enable row level security;
alter table public.skills   enable row level security;
alter table public.events   enable row level security;

-- Правило для каждой таблицы: вошедший человек видит и меняет ТОЛЬКО свои строки.
-- using — какие строки можно видеть и трогать, with check — какие можно записывать.
create policy "own rows" on public.profiles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "own rows" on public.branches for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "own rows" on public.skills for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "own rows" on public.events for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ===== Кому вообще можно обращаться к таблицам =====
-- anon = гость без входа: не получает ничего. authenticated = вошедший.
revoke all on public.profiles, public.branches, public.skills, public.events from anon;
grant select, insert, update, delete
  on public.profiles, public.branches, public.skills, public.events to authenticated;

-- Доступ для друзей по ссылке добавим отдельно на шаге 6.
