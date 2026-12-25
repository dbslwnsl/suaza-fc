-- ============================================================
-- 0061: 팀 상태 변경 보호
--
-- 멀티팀 작업(0049_teams)의 정책이 이미 적용된 DB 에서는
--   - teams_update : 그 팀 매니저(회장·감독)가 자기 팀 행을 수정 가능
--   - teams_insert : 로그인한 누구나 팀 행 생성 가능
-- 이라, 0060 만으로는 화면에 버튼이 없어도 API 로
--   1) 회장·감독이 비활성 팀을 다시 active 로 되돌리거나
--   2) 누구든 status = 'inactive' 인 팀 행을 만들어 전체를 잠글 수 있다.
--
-- 그래서 팀 행 자체에 규칙을 건다. 앱 관리자(profiles.is_admin)가 아니면
--   - 팀을 inactive 로 만들 수 없고 (insert / update)
--   - 이미 inactive 인 팀은 어떤 컬럼도 수정할 수 없다 (상태 복구 포함).
-- JWT 가 없는 SQL Editor / service_role 은 그대로 통과한다.
-- ============================================================

create or replace function public.enforce_team_status_guard()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if coalesce(auth.role(), '') not in ('authenticated', 'anon') then
    return new;
  end if;
  if public.is_app_admin() then
    return new;
  end if;

  if new.status::text = 'inactive'
     or (tg_op = 'UPDATE' and old.status::text = 'inactive') then
    raise exception '팀 상태는 관리자만 변경할 수 있습니다';
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_team_status_guard_trg on public.teams;
create trigger enforce_team_status_guard_trg
  before insert or update on public.teams
  for each row execute function public.enforce_team_status_guard();

notify pgrst, 'reload schema';
