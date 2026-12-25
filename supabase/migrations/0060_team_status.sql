-- ============================================================
-- 0060: 팀 상태(active / inactive) + 비활성 팀 쓰기 잠금
--
-- - public.teams: 팀 자체의 상태를 가진다. 지금은 팀이 하나(SUAZA FC)지만,
--   이후 다른 팀을 추가할 것을 고려해 "팀" 을 독립된 행으로 둔다.
-- - 팀이 inactive 면 팀 내 모든 데이터가 읽기 전용이 된다.
--   (경기·출석·기록·포메이션·게시판·댓글·좋아요·프로필·기록 항목·아바타 등)
-- - 예외: 앱 관리자(profiles.is_admin = true)는 비활성 팀도 수정할 수 있다.
-- - 잠그지 않는 것: 개인 수신함/기기 상태(notifications, push_subscriptions),
--   그리고 auth(로그인·비밀번호 재설정).
--
-- 이 마이그레이션만 적용해서는 아무것도 잠기지 않는다 (팀 기본값 = active).
-- 적용 후 순서:
--   1) 관리자 계정 지정 (SQL Editor 에서 1회)
--        update public.profiles set is_admin = true where id = '<auth user id>';
--   2) 팀 비활성화 — 앱의 설정 > 팀 상태 화면, 또는
--        update public.teams set status = 'inactive', status_changed_at = now();
--
-- 여러 팀으로 확장할 때 바꿀 곳은 team_is_inactive() 하나다
-- (지금은 "유일한 팀" 의 상태를 보지만, 그때는 대상 행의 team_id 로 조회).
-- ============================================================

-- ------------------------------------------------------------
-- 1. teams
-- ------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'team_status') then
    create type public.team_status as enum ('active', 'inactive');
  end if;
end $$;

create table if not exists public.teams (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  status            public.team_status not null default 'active',
  status_changed_at timestamptz,
  status_changed_by uuid references public.profiles(id) on delete set null,
  created_at        timestamptz not null default now()
);

-- 멀티팀 작업(react/dev 브랜치의 0049_teams ~ 0054)이 먼저 적용된 DB 에는
-- teams 가 이미 있어 위 create table 이 건너뛰어진다. 그 경우 빠진 컬럼만 보탠다.
-- (그쪽 teams.status 는 text 'pending' | 'active' — 여기에 'inactive' 값이 추가되는 셈.)
alter table public.teams
  add column if not exists status text not null default 'active',
  add column if not exists status_changed_at timestamptz,
  add column if not exists status_changed_by uuid references public.profiles(id) on delete set null;

comment on table public.teams is
  '팀. status = inactive 면 팀 내 데이터는 읽기 전용(앱 관리자 제외).';

insert into public.teams (name)
select 'SUAZA FC'
where not exists (select 1 from public.teams);

-- ------------------------------------------------------------
-- 2. 앱 관리자 플래그
--    role = 'manager' 는 회장·감독에게 자동 부여되므로(0011) "앱 운영자 본인"
--    을 가리키기엔 넓다. 팀 상태와 무관하게 수정 가능한 계정은 별도 플래그로 둔다.
-- ------------------------------------------------------------
alter table public.profiles
  add column if not exists is_admin boolean not null default false;

comment on column public.profiles.is_admin is
  '앱 관리자. 비활성 팀도 수정 가능하고 팀 상태를 바꿀 수 있다. SQL Editor / service_role 로만 변경.';

-- is_admin 은 로그인 사용자가 스스로(또는 매니저가) 바꿀 수 없다.
-- JWT 없는 컨텍스트(SQL Editor, service_role)에서만 변경 허용.
create or replace function public.enforce_profile_admin_flag()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if coalesce(auth.role(), '') not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.is_admin then
      raise exception 'is_admin 은 앱에서 변경할 수 없습니다';
    end if;
  elsif new.is_admin is distinct from old.is_admin then
    raise exception 'is_admin 은 앱에서 변경할 수 없습니다';
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_profile_admin_flag_trg on public.profiles;
create trigger enforce_profile_admin_flag_trg
  before insert or update on public.profiles
  for each row execute function public.enforce_profile_admin_flag();

-- ------------------------------------------------------------
-- 3. 판정 함수
-- ------------------------------------------------------------
create or replace function public.is_app_admin() returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(
    (select is_admin from public.profiles
      where id = auth.uid() and deleted_at is null),
    false
  );
$$;

-- 지금은 팀이 하나뿐이라 "비활성 팀이 있는가" 로 본다.
create or replace function public.team_is_inactive() returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.teams where status = 'inactive');
$$;

-- 현재 요청이 잠금 대상인가.
-- 로그인 사용자(authenticated)·anon 요청만 잠근다. JWT 가 없는 SQL Editor,
-- service_role(서버 admin 클라이언트), 가입 시 auth 트리거는 통과.
create or replace function public.team_write_locked() returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(auth.role(), '') in ('authenticated', 'anon')
     and public.team_is_inactive()
     and not public.is_app_admin();
$$;

grant execute on function public.is_app_admin() to anon, authenticated;
grant execute on function public.team_is_inactive() to anon, authenticated;
grant execute on function public.team_write_locked() to anon, authenticated;

-- ------------------------------------------------------------
-- 4. teams RLS — 상태는 누구나(로그인 화면 포함) 조회, 변경은 앱 관리자만
-- ------------------------------------------------------------
alter table public.teams enable row level security;

drop policy if exists teams_select_all on public.teams;
create policy teams_select_all on public.teams
  for select to anon, authenticated
  using (true);

drop policy if exists teams_update_admin on public.teams;
create policy teams_update_admin on public.teams
  for update to authenticated
  using (public.is_app_admin())
  with check (public.is_app_admin());

-- ------------------------------------------------------------
-- 5. 쓰기 잠금 트리거
--    RLS 정책 대신 statement 트리거를 쓰는 이유:
--    - security definer 함수(승인·자동 진행 등) 경유 쓰기까지 한 번에 막는다.
--    - update/delete 가 "0행 성공" 으로 조용히 끝나지 않고 명확한 에러가 난다.
-- ------------------------------------------------------------
create or replace function public.enforce_team_write_lock()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if public.team_write_locked() then
    raise exception '비활성화된 팀은 수정할 수 없습니다';
  end if;
  return null;
end;
$$;

-- public 스키마의 모든 테이블에 잠금 트리거를 건다 (이미 있으면 건너뜀).
-- 새 테이블을 추가하는 마이그레이션은 끝에서 이 함수를 다시 호출할 것:
--   select public.apply_team_write_lock();
create or replace function public.apply_team_write_lock()
returns void
language plpgsql
set search_path = public
as $$
declare
  r record;
begin
  for r in
    select c.oid, c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      -- teams: 자체 RLS 로 보호 / notifications·push_subscriptions: 개인 상태
      and c.relname not in ('teams', 'notifications', 'push_subscriptions')
      and not exists (
        select 1 from pg_trigger t
        where t.tgrelid = c.oid and t.tgname = 'team_write_lock_trg'
      )
  loop
    execute format(
      'create trigger team_write_lock_trg
         before insert or update or delete on public.%I
         for each statement execute function public.enforce_team_write_lock()',
      r.relname
    );
  end loop;
end;
$$;

revoke execute on function public.apply_team_write_lock() from public, anon, authenticated;

select public.apply_team_write_lock();

-- ------------------------------------------------------------
-- 6. 스토리지(아바타 등) — 트리거를 걸 수 없어 restrictive 정책으로 잠근다
-- ------------------------------------------------------------
drop policy if exists "team_write_lock_insert" on storage.objects;
create policy "team_write_lock_insert" on storage.objects
  as restrictive for insert to authenticated
  with check (not public.team_write_locked());

drop policy if exists "team_write_lock_update" on storage.objects;
create policy "team_write_lock_update" on storage.objects
  as restrictive for update to authenticated
  using (not public.team_write_locked())
  with check (not public.team_write_locked());

drop policy if exists "team_write_lock_delete" on storage.objects;
create policy "team_write_lock_delete" on storage.objects
  as restrictive for delete to authenticated
  using (not public.team_write_locked());

-- ------------------------------------------------------------
-- 7. 경기 자동 진행 — 비활성 팀에서는 아무것도 바꾸지 않는다
--    (페이지 로드마다 호출되므로, 잠금 트리거 에러를 내는 대신 조용히 종료)
--    본문은 0017 과 동일.
-- ------------------------------------------------------------
create or replace function public.auto_progress_due_matches()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.team_is_inactive() then
    return;
  end if;

  -- 1) 종료 시각 이후: done (수동 override 존중)
  update public.matches m
     set status = 'done', updated_at = now()
   where m.status in ('scheduled', 'in_progress')
     and now() >= m.match_date + (coalesce(m.duration_hours, 2) * interval '1 hour')
     and (
       m.status_overridden_at is null
       or m.status_overridden_at
            < m.match_date + (coalesce(m.duration_hours, 2) * interval '1 hour')
     );

  -- 2) 시작 ~ 종료 사이: scheduled → in_progress (수동 override 존중)
  update public.matches m
     set status = 'in_progress', updated_at = now()
   where m.status = 'scheduled'
     and now() >= m.match_date
     and now() < m.match_date + (coalesce(m.duration_hours, 2) * interval '1 hour')
     and (
       m.status_overridden_at is null
       or m.status_overridden_at < m.match_date
     );
end;
$$;

notify pgrst, 'reload schema';
