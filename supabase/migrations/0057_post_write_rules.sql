-- ============================================================
-- 게시글 쓰기 규칙을 DB 에서 강제
--
-- 배경: 0056 과 같은 문제다. posts_insert_self 는 author_id = auth.uid() 만
-- 검사한다. 카테고리 권한과 홈 노출(is_notice) 권한은 웹 Server Action
-- (canUseCategory / canHomeExpose)에서만 검사했다.
--
-- 실제 Postgres 에 마이그레이션 전체를 적용하고 authenticated 로 재현한 결과:
--
--   [뚫림] '공지(notice)' 카테고리로 글쓰기 — 아무 검사도 없었다
--   [뚫림] 다른 팀에 글쓰기               — posts_insert_self 가 팀을 안 본다
--   [막힘] is_notice = true               — enforce_post_notice 트리거(0003,
--                                           0022 에서 갱신)가 이미 막고 있었다
--
-- 즉 is_notice 자체는 원래 안전했다. 다만 그 트리거는 profiles.role 을 본다.
-- 멀티팀에서는 A 팀 매니저가 B 팀 글에서도 매니저로 판정된다.
-- 아래 정책은 team_members 기준이라 그 부분을 팀 스코프로 좁힌다.
--
-- 규칙 출처: src/lib/board/helpers.ts
--   canUseCategory : STAFF_ONLY_CATEGORIES(=notice) 는 title <> 'player' 만
--   canHomeExpose  : role='manager' 이거나, (head_coach|coach) 이면서 category='tactics'
--
-- 주의: posts 에는 UPDATE 정책이 여러 개 걸려 있다
--   (posts_update_self_or_president, posts_update_scoped ...).
-- RLS 의 permissive 정책은 OR 로 결합되므로, 새 permissive 정책을 추가해도
-- 아무것도 제한되지 않는다. 제한하려면 RESTRICTIVE 정책이어야 한다(AND 결합).
-- ============================================================

-- ── 현재 팀에서의 내 역할·직책 ────────────────────────────────
-- security definer 로 team_members 의 RLS 를 우회해 재귀 없이 판정한다.
create or replace function public.my_team_role(t uuid)
returns table (role text, title text)
language sql
stable
security definer
set search_path = public
as $$
  select tm.role, tm.title
  from public.team_members tm
  where tm.team_id = t
    and tm.user_id = auth.uid()
    and tm.status = 'active'
  limit 1;
$$;

-- ── 카테고리를 쓸 수 있는가 (canUseCategory) ──────────────────
create or replace function public.can_use_category(t uuid, cat text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when cat = 'notice' then coalesce(
      (select r.title <> 'player' from public.my_team_role(t) r), false)
    else true
  end;
$$;

-- ── 홈 노출을 켤 수 있는가 (canHomeExpose) ────────────────────
create or replace function public.can_home_expose(t uuid, cat text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select r.role = 'manager'
        or (r.title in ('head_coach', 'coach') and cat = 'tactics')
    from public.my_team_role(t) r
  ), false);
$$;

-- ── insert 정책: 팀 멤버 조건 추가 ────────────────────────────
-- posts 의 유일한 insert 정책이므로 교체해도 다른 경로를 막지 않는다.
drop policy if exists posts_insert_self on public.posts;
create policy posts_insert_self on public.posts
  for insert to authenticated
  with check (
    author_id = auth.uid()
    and team_id is not null
    and public.is_team_member(team_id)
  );

-- ── 카테고리·홈노출 규칙: RESTRICTIVE 로 모든 쓰기 경로에 AND ──
-- using(true) 이므로 조회·삭제에는 영향이 없다.
-- with check 만 걸려 insert 와 update 양쪽에 적용된다.
-- 글을 쓴 뒤 카테고리만 바꿔 공지로 올리는 우회도 여기서 막힌다.
drop policy if exists posts_write_guard on public.posts;
create policy posts_write_guard on public.posts
  as restrictive
  for all to authenticated
  using (true)
  with check (
    public.can_use_category(team_id, category)
    and (is_notice = false or public.can_home_expose(team_id, category))
  );

notify pgrst, 'reload schema';
