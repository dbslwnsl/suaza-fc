-- ============================================================
-- 회원 프로필에 활동 지역 추가
--
-- 회원가입 때 선택 입력으로 받는다. 자유 입력, 30자 이내.
-- teams.region(0054)과 같은 형태지만 서로 독립이다 — 팀의 활동 지역과
-- 회원 개인의 활동 지역은 다를 수 있다.
--
-- 기존 회원은 null 로 남는다. 읽는 쪽은 null 을 "미입력"으로 다룬다.
-- ============================================================

alter table public.profiles
  add column if not exists region text;

alter table public.profiles
  drop constraint if exists profiles_region_length;
alter table public.profiles
  add constraint profiles_region_length
  check (region is null or char_length(region) <= 30);

notify pgrst, 'reload schema';
