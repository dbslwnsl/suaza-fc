-- ============================================================
-- 출석 투표 창(window)을 DB 에서 강제
--
-- 배경: 지금까지 "투표 마감" 은 웹의 Server Action(memberVoteAllowed)에서만
-- 검사했다. RLS 정책은 player_id = auth.uid() 만 보므로, anon 키와 세션만 있으면
-- 마감된 경기에도 투표할 수 있다. 웹 UI 로는 도달할 수 없었지만 API 는 열려 있었다.
--
-- 네이티브 앱은 Server Action 을 거치지 않고 Supabase 를 직접 호출한다.
-- 클라이언트 검사는 표시용일 뿐 강제력이 없으므로, 규칙을 DB 로 내린다.
-- 이렇게 하면 웹·앱·직접 API 호출이 모두 같은 규칙을 따른다.
--
-- 겸사겸사 ma_insert_self 의 구멍도 막는다. 기존 정책은 팀을 보지 않아서
-- A 팀 회원이 B 팀 경기에 자기 출석 행을 넣을 수 있었다.
-- ============================================================

-- ── 투표 가능 여부 ────────────────────────────────────────────
-- 웹 src/lib/matches/helpers.ts 의 isAttendanceVoteLocked 를 그대로 옮긴 것이다.
-- 판정이 두 곳에 생기므로, 한쪽을 고치면 다른 쪽도 반드시 같이 고칠 것.
--
-- security definer: matches 의 RLS 를 우회해 판정만 한다. 이 함수는 boolean 만
-- 돌려주므로 경기 내용이 새지 않는다.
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
      -- 수동 마감
      and m.vote_closed_at is null
      -- 마감 시각 경과
      and (m.vote_deadline is null or now() <= m.vote_deadline)
      -- 경기 시작 (isMatchStarted)
      and m.status not in ('in_progress', 'done')
      and not (m.status = 'scheduled' and m.match_date <= now())
  );
$$;

-- ── 본인 출석 쓰기 정책 3종을 다시 정의 ───────────────────────
-- 공통 조건: 본인 행이어야 하고, 투표 창이 열려 있어야 하고, 그 경기의 팀 멤버여야 한다.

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
  using (
    player_id = auth.uid()
    and public.attendance_vote_open(match_id)
  )
  with check (
    player_id = auth.uid()
    and public.attendance_vote_open(match_id)
  );

-- 삭제 = 투표 취소(미투표로 되돌리기). 이것도 창이 열려 있을 때만 허용한다.
drop policy if exists ma_delete_self on public.match_attendances;
create policy ma_delete_self on public.match_attendances
  for delete to authenticated
  using (
    player_id = auth.uid()
    and public.attendance_vote_open(match_id)
  );

-- ma_write_staff 는 건드리지 않는다.
-- RLS 정책은 permissive 이므로 OR 로 결합된다. 스태프는 마감 이후에도
-- 경기상세의 출석 보드(setAttendanceFor 등)로 조정할 수 있어야 한다.

notify pgrst, 'reload schema';
