-- ============================================================
-- 프로필의 권한 관련 컬럼을 본인이 못 바꾸게 막는다
--
-- 배경:
--   profiles_update_self 는 `using (id = auth.uid())` 뿐이다. RLS 는 행 단위라
--   컬럼을 가리지 않으므로, 본인 행의 **모든 컬럼**을 고칠 수 있다.
--   컬럼 단위 GRANT 도 걸려 있지 않다.
--
--   role 은 enforce_profile_role_change 트리거가 막고 있고,
--   title 을 president/head_coach 로 바꾸면 auto_promote_manager_by_title 이
--   role 을 manager 로 올리다가 그 트리거에 걸린다.
--
--   그런데 다음 두 가지는 아무것도 막지 않는다.
--
--   1) is_platform_admin  ← 심각
--      본인이 true 로 바꾸면 is_team_member / shares_team_with 가 모든 팀에
--      대해 true 를 돌려준다(0054). 즉 다른 모든 팀의 경기·게시글·명단·출석을
--      열람할 수 있게 된다. 멀티테넌시가 뚫린다.
--
--   2) title 을 coach / treasurer 등으로 self 지정
--      profiles.title 을 읽는 경로(isStaffTitle 등)에서 직책자로 취급된다.
--
--   웹 UI 로는 도달할 수 없지만 REST API 는 열려 있다.
--     PATCH /rest/v1/profiles?id=eq.<나> {"is_platform_admin": true}
--
-- 이 마이그레이션은 기존 트리거와 같은 방식으로 막는다.
-- service_role / SQL Editor / 마이그레이션(auth.uid() is null)은 그대로 통과한다.
-- ============================================================

create or replace function public.enforce_profile_privilege_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_uid uuid := auth.uid();
  caller_is_admin boolean;
  caller_role text;
begin
  -- 서버측(service_role, SQL Editor, 마이그레이션) 호출은 통과.
  -- 기존 enforce_profile_role_change 와 같은 기준이다.
  if caller_uid is null then
    return new;
  end if;

  -- ── is_platform_admin: 플랫폼 관리자만 바꿀 수 있다 ──────────
  if old.is_platform_admin is distinct from new.is_platform_admin then
    select p.is_platform_admin into caller_is_admin
      from public.profiles p where p.id = caller_uid;
    if not coalesce(caller_is_admin, false) then
      raise exception 'Only platform admins can change is_platform_admin';
    end if;
  end if;

  -- ── title: 매니저만 바꿀 수 있다 (본인 것이든 남의 것이든) ──
  -- 직책 부여는 회장·감독이 한다. 일반 회원이 자기 title 을 'coach' 등으로
  -- 올리면 profiles.title 을 읽는 경로(isStaffTitle 등)에서 직책자로 취급된다.
  --
  -- 매니저 본인이 자기 직책을 조정하는 것은 정상 흐름이므로 막지 않는다.
  -- 이미 매니저인 사람에게는 권한 상승이 아니다.
  -- role 자체는 enforce_profile_role_change 가 따로 막는다.
  if old.title is distinct from new.title then
    select p.role::text into caller_role
      from public.profiles p where p.id = caller_uid;
    if coalesce(caller_role, 'player') <> 'manager' then
      raise exception 'Only managers can change a title';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_profile_privilege_change_trg on public.profiles;
create trigger enforce_profile_privilege_change_trg
  before update on public.profiles
  for each row execute function public.enforce_profile_privilege_change();

notify pgrst, 'reload schema';
