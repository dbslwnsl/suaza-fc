# 마이그레이션 검증 하네스

Docker 없이 **실제 Postgres** 를 띄워 마이그레이션과 RLS 정책을 검증한다.
`embedded-postgres` 가 플랫폼에 맞는 Postgres 바이너리를 받아 실행한다.

RLS 는 눈으로 읽어서 판단하기 어렵다. permissive 정책은 OR 로 결합되고,
트리거·컬럼 권한·security definer 함수가 섞이면 실제 동작이 직관과 어긋난다.
그래서 **읽지 말고 돌려본다.**

## 실행

```bash
cd supabase/tests/harness
npm install

npm run boot      # 별도 터미널에서 계속 띄워둔다 (127.0.0.1:55433)
npm run migrate   # 스텁 + 마이그레이션 전체 적용
npm run verify    # 최신 정책이 실제로 막는지 확인
```

취약점이 **정말 있었는지** 확인하려면:

```bash
npm run verify:before   # 0056~0058 을 뺀 DB 를 새로 만들어 같은 시도를 한다
```

## 스텁 (`stub.sql`)

Supabase 가 제공하지만 마이그레이션 파일에는 없는 것들을 최소한으로 만든다.

- `anon` / `authenticated` / `service_role` 역할
- `auth.users` 테이블, `auth.uid()` — JWT 클레임의 `sub` 를 읽는다
- `storage.buckets` / `storage.objects`

## 알려진 적용 실패 4건 (환경 차이)

| 파일 | 이유 |
| --- | --- |
| `0006_avatars_bucket.sql` | `storage.foldername()` — Supabase 스토리지 전용 헬퍼 |
| `0007_auto_progress_match.sql` | `in_progress` enum 값이 0013 에서 추가되는데 파일 순서상 먼저 온다 |
| `0008_status_overridden.sql` | 위와 같음 |
| `0008_status_override.sql` | 위와 같음 |

RLS 검증 대상 테이블에는 영향이 없다. 프로덕션에서는 적용 순서가 달라 문제되지 않았다.

## 테스트를 쓸 때 주의할 것

- **소유자(postgres)는 RLS 를 우회한다.** 반드시 `set local role authenticated` 로
  바꾸고, `request.jwt.claims` 에 `sub` 를 넣어야 `auth.uid()` 가 동작한다
- `auth.users` 에 넣으면 `handle_new_user` 트리거가 프로필을 만든다.
  프로필은 insert 가 아니라 **update** 로 채운다
- 각 시도는 트랜잭션 안에서 하고 롤백한다. 테스트끼리 상태를 남기지 않는다

## 검증 이력

| 시점 | 결과 |
| --- | --- |
| 0056~0058 적용 후 | 18/18 통과 |
| 0056~0058 적용 전 | 구멍 5개 재현 (마감 후 투표, 타팀 출석 삽입, `notice` 카테고리, 자기 `title` 변경, 자기 `is_platform_admin` 승격) |
