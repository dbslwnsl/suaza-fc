-- ============================================================
-- 경기 수정 규칙을 DB 에서 강제
--
-- 웹 Server Action 에만 있던 두 규칙을 옮긴다.
--
--   1) 종료·취소된 경기는 정보를 수정할 수 없다   (updateMatch)
--   2) 경기 시작 전에는 점수를 바꿀 수 없다        (incrementMatchScore)
--
-- 앱은 Supabase 를 직접 호출하므로 이 규칙들이 사라진다. 스태프만 도달할 수
-- 있는 경로라 0058 만큼 심각하진 않지만, 규칙이 코드 한 곳에만 있으면
-- 경로가 늘어날 때마다 다시 빠진다.
--
-- ── 왜 정책이 아니라 트리거인가 ────────────────────────────────
-- RLS 는 행 단위라 "이 컬럼만" 을 표현할 수 없다. 그런데 규칙 1 은 컬럼별로
-- 다르다. incrementMatchScore 는 **종료된 경기에도 점수 정정을 허용**한다
-- (isMatchStarted 가 done 에 true 를 돌려주기 때문). 즉 종료 경기라도
-- 점수는 고칠 수 있고 상대팀·일시·장소는 못 고친다.
--
-- 단순히 "종료 경기 update 금지" 로 막으면 점수 정정 흐름이 깨진다.
-- 그래서 컬럼을 구분할 수 있는 트리거로 간다.
--
-- ── 서버 컨텍스트는 통과 ──────────────────────────────────────
-- auth.uid() 가 null 이면(service_role, SQL Editor, 마이그레이션) 그대로 둔다.
-- 기존 enforce_profile_role_change / enforce_post_notice 와 같은 기준이다.
--
-- 주의: auto_progress_match 같은 RPC 는 로그인 사용자가 호출하므로
-- auth.uid() 가 null 이 아니다. 그 경로는 status 만 바꾸고 old.status 가
-- done/canceled 면 함수 자체가 먼저 빠져나가므로 아래 규칙에 걸리지 않는다.
-- ============================================================

create or replace function public.enforce_match_edit_window()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_uid uuid := auth.uid();
  was_started boolean;
begin
  if caller_uid is null then
    return new;
  end if;

  -- ── 1) 종료·취소된 경기: 정보 컬럼 수정 금지 ─────────────────
  -- 점수(our_score / opponent_score)와 상태(status)는 제외한다.
  -- 점수는 경기 후 정정이 정상 흐름이고, 상태는 자동 진행 RPC 가 다룬다.
  if old.status in ('done', 'canceled') then
    if new.opponent       is distinct from old.opponent
    or new.match_date     is distinct from old.match_date
    or new.location       is distinct from old.location
    or new.vote_deadline  is distinct from old.vote_deadline
    or new.duration_hours is distinct from old.duration_hours
    or new.total_quarters is distinct from old.total_quarters
    or new.team_a_name    is distinct from old.team_a_name
    or new.team_b_name    is distinct from old.team_b_name
    then
      raise exception '종료된 경기는 정보를 수정할 수 없습니다';
    end if;
  end if;

  -- ── 2) 경기 시작 전에는 점수 변경 금지 ───────────────────────
  -- 웹 helpers.ts 의 isMatchStarted 와 같은 기준:
  --   status 가 in_progress/done 이거나, scheduled 인데 match_date 가 지났으면 시작된 것.
  if new.our_score      is distinct from old.our_score
  or new.opponent_score is distinct from old.opponent_score
  then
    was_started :=
      old.status in ('in_progress', 'done')
      or (old.status = 'scheduled' and old.match_date <= now());
    if not was_started then
      raise exception '경기 시작 전에는 점수를 변경할 수 없습니다';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_match_edit_window_trg on public.matches;
create trigger enforce_match_edit_window_trg
  before update on public.matches
  for each row execute function public.enforce_match_edit_window();

notify pgrst, 'reload schema';
