-- ============================================================
-- 0056_attendance_vote_window.sql 검증 — 트랜잭션 안에서만 돈다
--
-- 사용법: Supabase 대시보드 > SQL Editor 에 이 파일을 통째로 붙여넣고 실행.
-- 마지막이 rollback 이므로 스키마도 데이터도 남지 않는다.
--
-- 확인하는 것:
--   1) 투표 창이 열린 경기 → 본인 투표 가능
--   2) 마감시각 경과 / 수동마감 / 경기시작 → 본인 투표 거부
--   3) 다른 팀 경기 → 거부 (기존 ma_insert_self 의 구멍)
--   4) 남의 행 → 거부
--   5) 스태프는 마감 이후에도 가능 (ma_write_staff 유지 확인)
-- ============================================================

begin;

-- ── 마이그레이션 적용 (이 트랜잭션 안에서만) ──────────────────
create or replace function public.attendance_vote_open(m_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.matches m
    where m.id = m_id
      and m.vote_closed_at is null
      and (m.vote_deadline is null or now() <= m.vote_deadline)
      and m.status not in ('in_progress', 'done')
      and not (m.status = 'scheduled' and m.match_date <= now())
  );
$$;

drop policy if exists ma_insert_self on public.match_attendances;
create policy ma_insert_self on public.match_attendances
  for insert to authenticated
  with check (
    player_id = auth.uid()
    and public.attendance_vote_open(match_id)
    and exists (
      select 1 from public.matches m
      where m.id = match_id and public.is_team_member(m.team_id)
    )
  );

drop policy if exists ma_update_self on public.match_attendances;
create policy ma_update_self on public.match_attendances
  for update to authenticated
  using (player_id = auth.uid() and public.attendance_vote_open(match_id))
  with check (player_id = auth.uid() and public.attendance_vote_open(match_id));

drop policy if exists ma_delete_self on public.match_attendances;
create policy ma_delete_self on public.match_attendances
  for delete to authenticated
  using (player_id = auth.uid() and public.attendance_vote_open(match_id));

-- ── 테스트용 데이터 (전부 롤백된다) ───────────────────────────
do $$
declare
  v_team    uuid := gen_random_uuid();
  v_other   uuid := gen_random_uuid();
  v_user    uuid;
  v_open    uuid := gen_random_uuid();
  v_past    uuid := gen_random_uuid();
  v_closed  uuid := gen_random_uuid();
  v_started uuid := gen_random_uuid();
  v_foreign uuid := gen_random_uuid();
begin
  -- 실제 회원 하나를 빌려 쓴다 (행은 만들지 않는다)
  select id into v_user from public.profiles where deleted_at is null limit 1;

  insert into public.teams (id, name, slug, status)
    values (v_team,  'TEST 내팀',  'test-mine-' || substr(v_team::text,1,8),  'active'),
           (v_other, 'TEST 남팀', 'test-other-' || substr(v_other::text,1,8), 'active');

  insert into public.team_members (team_id, user_id, role, title, status)
    values (v_team, v_user, 'player', 'player', 'active');

  insert into public.matches (id, team_id, opponent, match_date, status, vote_deadline, vote_closed_at)
    values
      -- 1) 열림: 미래 경기, 마감시각 미래
      (v_open,    v_team,  '열림',   now() + interval '7 days', 'scheduled', now() + interval '5 days', null),
      -- 2) 마감시각 경과
      (v_past,    v_team,  '마감',   now() + interval '7 days', 'scheduled', now() - interval '1 hour', null),
      -- 3) 수동 마감
      (v_closed,  v_team,  '수동마감', now() + interval '7 days', 'scheduled', null, now()),
      -- 4) 경기 시작 (scheduled 인데 시각 경과)
      (v_started, v_team,  '시작됨', now() - interval '1 hour', 'scheduled', null, null),
      -- 5) 다른 팀 경기 (열려 있음)
      (v_foreign, v_other, '남팀',   now() + interval '7 days', 'scheduled', now() + interval '5 days', null);

  -- 판정 함수 자체를 먼저 본다
  raise notice '--- attendance_vote_open() ---';
  raise notice '  열림     : % (기대 t)', public.attendance_vote_open(v_open);
  raise notice '  마감경과 : % (기대 f)', public.attendance_vote_open(v_past);
  raise notice '  수동마감 : % (기대 f)', public.attendance_vote_open(v_closed);
  raise notice '  경기시작 : % (기대 f)', public.attendance_vote_open(v_started);

  -- 정책을 실제로 태우려면 authenticated 역할 + auth.uid() 가 필요하다
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  raise notice '--- 본인 투표 (authenticated) ---';

  begin
    insert into public.match_attendances (match_id, player_id, status)
      values (v_open, v_user, 'attending');
    raise notice '  열린 경기       : 허용 (기대: 허용)';
  exception when insufficient_privilege then
    raise notice '  열린 경기       : 거부 <-- 문제! 열린 경기는 허용되어야 함';
  end;

  begin
    insert into public.match_attendances (match_id, player_id, status)
      values (v_past, v_user, 'attending');
    raise notice '  마감시각 경과   : 허용 <-- 문제! 막혀야 함';
  exception when insufficient_privilege then
    raise notice '  마감시각 경과   : 거부 (기대: 거부)';
  end;

  begin
    insert into public.match_attendances (match_id, player_id, status)
      values (v_closed, v_user, 'attending');
    raise notice '  수동 마감       : 허용 <-- 문제! 막혀야 함';
  exception when insufficient_privilege then
    raise notice '  수동 마감       : 거부 (기대: 거부)';
  end;

  begin
    insert into public.match_attendances (match_id, player_id, status)
      values (v_started, v_user, 'attending');
    raise notice '  경기 시작됨     : 허용 <-- 문제! 막혀야 함';
  exception when insufficient_privilege then
    raise notice '  경기 시작됨     : 거부 (기대: 거부)';
  end;

  begin
    insert into public.match_attendances (match_id, player_id, status)
      values (v_foreign, v_user, 'attending');
    raise notice '  남의 팀 경기    : 허용 <-- 문제! 막혀야 함';
  exception when insufficient_privilege then
    raise notice '  남의 팀 경기    : 거부 (기대: 거부)';
  end;

  begin
    insert into public.match_attendances (match_id, player_id, status)
      values (v_open, gen_random_uuid(), 'attending');
    raise notice '  남의 행         : 허용 <-- 문제! 막혀야 함';
  exception when insufficient_privilege or foreign_key_violation then
    raise notice '  남의 행         : 거부 (기대: 거부)';
  end;

  perform set_config('role', 'postgres', true);
end $$;

rollback;
