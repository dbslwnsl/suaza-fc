# 웹 → 앱 전환 설계

웹의 Server Action 90개(15개 파일)를 앱에서 어떻게 대체할지 분류한 결과다.
화면을 만들 때마다 이 표를 보고 어느 갈래인지 먼저 정한다.

## 왜 이 분류가 먼저인가

Server Action 은 두 가지를 동시에 하고 있었다.

1. `service_role` 이 필요한 작업 수행
2. **그 액션에서만 강제되던 업무 규칙 검사**

앱은 Supabase 를 직접 호출하므로 2번이 통째로 사라진다. 클라이언트 검사는
표시용일 뿐 강제력이 없다. 실제로 출석 투표 마감이 이 상태였다(→ `0056`).

그래서 액션을 옮길 때마다 묻는다. **이 액션이 막고 있던 규칙이 DB 에도 있는가?**

## 세 갈래

### A. 앱에서 직접 호출 (RLS 로 충분)

대부분이 여기 해당한다. `0053_team_write_policies.sql` 이 스태프 쓰기를 RLS 로
강제하고 있어서, 권한 판정을 DB 가 한다.

RLS 가 커버하는 테이블: `matches`, `match_attendances`, `match_participations`,
`match_mercenaries`, `stat_definitions`, `formations`, `posts`, `post_comments`,
`match_comments`, `photos`, `profiles`

구현: `supabase.from(...)` 직접 호출. 권한 없으면 DB 가 거부한다.
**화면에서 버튼을 숨기는 것으로 권한을 대신하지 않는다.**

### B. DB 규칙을 추가해야 함

액션에만 있던 업무 규칙. 앱을 붙이는 순간 우회 가능해진다.

| 규칙 | 위치 | 상태 |
| --- | --- | --- |
| 출석 투표 마감 | `memberVoteAllowed` | `0056` **검증 완료**, 미적용 |
| 글 카테고리 권한 (`notice`) | `canUseCategory` | `0057` **검증 완료**, 미적용 |
| 홈 노출(`is_notice`) 권한 | 트리거가 이미 막고 있었음 | `0057` 은 팀 스코프만 좁힘 |
| 프로필 권한 컬럼 자기수정 | 막는 장치 없음 | `0058` **검증 완료**, 미적용 |
| 종료·취소된 경기 수정 차단 | `updateMatch` | `0059` **검증 완료**, 미적용 |
| 경기 시작 전 점수 변경 차단 | `incrementMatchScore` | `0059` **검증 완료**, 미적용 |

> `0058` 은 서버 액션 문제가 아니라 원래 있던 RLS 구멍이다.
> `profiles_update_self` 가 컬럼을 가리지 않아 본인 행의 `is_platform_admin` 을
> 스스로 켤 수 있었다. 켜지면 `is_team_member` 가 모든 팀에 true 를 돌려주므로
> 다른 팀 데이터가 전부 열린다(0054).

**검증 방법**: `supabase/tests/harness` 에서 실제 Postgres 로 확인했다.
적용 전 5개 구멍이 재현되고, 적용 후 18/18 통과한다. 자세한 것은 그 README 참고.

B 갈래는 모두 마이그레이션으로 옮겼고 하네스로 검증했다.
남은 것은 프로덕션 적용뿐이다.

### C. 서버가 필요함 (`service_role`)

앱에 넣을 수 없다. 앱 바이너리는 누구나 뜯어본다.
Route Handler 나 Edge Function 으로 노출하고 앱이 호출한다.

### 노출한 엔드포인트

미들웨어(`src/proxy.ts`)에서 `/api` 를 제외했다. 쿠키가 없는 앱 요청이
`/login` 으로 튕기기 때문이다. 대신 각 핸들러가 **스스로 인증한다**
(`src/lib/api/auth.ts` 의 `requireUser`).

| 엔드포인트 | 하는 일 |
| --- | --- |
| `POST /api/mobile/matches/:id/notify` | 경기 등록 알림. 스태프 확인 + 중복 발송 차단 |
| `POST /api/mobile/teams/join` | 가입 신청 저장 + 회장 알림 |
| `GET /api/mobile/teams/:id/join-requests` | 대기 중인 가입 신청 목록 |
| `POST /api/mobile/teams/:id/join-requests` | 승인 / 거절 |
| `POST /api/mobile/teams/create` | 팀 생성 신청 + 관리자 알림 |
| `GET·POST /api/mobile/admin/teams` | 플랫폼 팀 목록 / 승인·거절 |
| `GET·POST /api/mobile/admin/teams/:id` | 팀 상세 / 멤버 제외 · 팀 삭제 |
| `GET·POST /api/mobile/admin/signups` | 신규 가입 목록 / 승인 |

원칙:
1. 신원은 서버에서 확인한다. 클라이언트가 보낸 user_id 는 믿지 않는다
2. 권한 판정은 **사용자 토큰으로** 한다(RLS 적용). service_role 로 판정하면
   RLS 를 우회해 검사 자체가 무의미해진다
3. service_role 은 판정이 끝난 뒤 실제 특권 작업에만 쓴다

### 아직 서버에만 있는 것

| 액션 | 이유 |
| --- | --- |
| `sendPushToAll` / `sendPushToUsers` / `sendPushToPresident` | 남의 구독 조회 + 발송 |
| `recordForAll` / `recordForUsers` | 남의 알림함에 기록 |
| `notifyTeamCreateRequest` / `notifyTeamJoinRequest` | 위 두 개를 부름 |
| `approveJoinRequest` / `rejectJoinRequest` | 가입 승인 |
| `approveTeam` / `rejectTeam` / `deleteTeam` / `removeTeamMember` | 플랫폼 운영 |
| `setMemberStatus` / `softDeleteMember` | `auth.admin` 호출 |
| `devSetMyRoleTitle` | 개발 도구. 앱에는 넣지 않는다 |

약 14개다. 처음에 90개를 전부 API 로 빼야 한다고 봤지만, 실제로 서버가
필요한 것은 이 정도다.

## 앱에 없어도 되는 것

- `revalidatePath` (143회) — Next 캐시 무효화. 앱은 화면 단위로 다시 읽는다
- `redirect` (164회) — 네비게이션 스택으로 대체

## 화면 진행

| 화면 | 갈래 | 상태 |
| --- | --- | --- |
| 로그인 | A | 완료 |
| 경기 목록 | A | 완료 |
| 경기 상세 · 출석 투표 | A + B(0056) | 완료 |
| 포메이션 드래그 + 선수 배정 | A | 완료 |
| 자체전 팀 편성 · 주장 | A | 완료 |
| 홈 | A | 완료 |
| 회원 명단 · 프로필 | A | 완료 |
| 게시판 목록 · 글 보기 | A | 완료 |
| 글 수정 · 삭제 | A + B(0057) | 완료 |
| 좋아요 (글·댓글·경기댓글) | A | 완료 |
| 새소식(알림함) | A | 완료 |
| 설정 · 프로필 편집 | A + B(0058) | 완료 |
| 글쓰기 | A + B(0057) | 완료 |
| 댓글 | A | 완료 |
| 갤러리 | — | 웹에도 없음(스텁). 같은 상태로 둠 |
| 약관 · 개인정보 | A | 완료 |
| 알림 설정 | A | 완료 (기기 저장) |
| 승인 대기 | A | 완료 |
| 새 비밀번호 (딥링크) | A | 완료 |
| 플랫폼 팀 관리 · 상세 | C | 완료 (서버 API) |
| 신규 가입 승인 | C | 완료 (서버 API) |
| 경기 생성 (스태프) | A + C | 완료 (알림은 서버 API 경유) |
| 회원가입 | A | 완료 |
| 비밀번호 재설정 요청 | A | 완료 (링크는 웹으로) |
| 팀 가입 신청 | C | 완료 (서버 API) |
| 팀 설정 (이름·지역·소개·초대코드) | A | 완료 |
| 기록 항목 관리 | A | 완료 |
| 팀 생성 신청 | C | 완료 (서버 API) |
| 가입 승인 관리 (회장) | C | 완료 (서버 API) |
| 경기 참가·기록 입력 | A | 완료 |
| 점수 입력 | A + B(0059) | 완료 |
| 경기 댓글 · 답글 | A | 완료 |
| 푸시 등록 | C | 코드 완료, FCM 자격증명 대기 |

## 스키마에서 주의할 것

`match_participations` 의 실제 컬럼은 `goals` / `assists` 둘뿐이다.
`yellow_cards` · `red_cards` · `minutes_played` 는 **없다**(0001 이후 제거됨).
나머지 기록은 `custom_stats` jsonb 에 들어가고, 어떤 항목이 있는지는 팀별
`stat_definitions` 가 정한다.

수아자FC 기준 항목: 골, 어시, 출석, 클린시트, 심판횟수, MOM, 승리포인트, 포인트

팀마다 다르므로 **화면을 고정 필드로 짜면 안 된다.** 정의를 읽어와 렌더링한다.

> 처음에 `yellow_cards` 를 조회하는 코드를 썼다가 실제 DB 에 돌려보고 알았다.
> 타입체크는 컬럼 오류를 잡지 못한다. 쿼리는 반드시 실제 스키마에 실행해 볼 것.

## 웹 액션을 앱에서 부를 때

웹의 Server Action 은 신원을 **쿠키 세션**에서 읽는다(`createClient()`).
앱은 쿠키가 없고 `Authorization: Bearer` 로 오므로, 그대로 부르면
`getUser()` 가 null 이 되어 권한 검사가 항상 실패한다.

그래서 다음 액션들에 `callerId` 인자를 더했다. 주면 그 사용자로 판정하고,
안 주면 기존처럼 쿠키에서 읽는다. 웹 경로는 그대로다.

    approveJoinRequest / rejectJoinRequest
    approveTeam / rejectTeam / removeTeamMember / deleteTeam

`callerId` 는 **반드시 서버에서 검증된 값**이어야 한다.
Route Handler 가 `requireUser` 로 토큰을 검증한 뒤 그 결과만 넘긴다.

## RLS 때문에 서버를 거쳐야 하는 조회

`profiles_select_authenticated` 는 `id = auth.uid() or shares_team_with(id)` 다.
`shares_team_with` 는 양쪽이 모두 `status='active'` 여야 참이므로
**승인 대기자는 회장에게 보이지 않는다.** 사용자 토큰으로 조회하면 늘 빈 목록이다.

그래서 `/api/mobile/admin/signups` 는 목록만 `service_role` 로 읽고
권한은 핸들러가 직접 검사한다. (웹 `/admin/signups` 도 플랫폼 관리자가 아닌
회장에게는 같은 이유로 빈 목록일 것이다 — 기존 문제다.)
