import { supabase } from "./supabase";

export type Match = {
  id: string;
  opponent: string;
  match_date: string;
  location: string | null;
  our_score: number | null;
  opponent_score: number | null;
  status: string;
  /** 이 시각 이후에는 출석 투표 불가. null 이면 마감 시각 없음. */
  vote_deadline: string | null;
  /** 스태프가 투표를 수동 마감한 시각. null 이면 열려 있음. */
  vote_closed_at: string | null;
  /** 자체전 A/B 팀 이름·색. 자체전이 아니면 전부 null. */
  team_a_name: string | null;
  team_b_name: string | null;
  team_a_color: string | null;
  team_b_color: string | null;
  team_a_captain: string | null;
  team_b_captain: string | null;
};

/** 홈이 쓰는 확장 경기 — Match 전체에 쿼터 수만 더한다. Match 가 필요한 곳에 그대로 넘길 수 있다. */
export type HomeMatch = Match & {
  total_quarters: number | null;
};

// Supabase 의 타입 추론은 select() 인자가 **리터럴**일 때만 동작한다.
// 문자열 연결로 쪼개면 GenericStringError 가 되어 캐스팅이 막힌다.
// 그래서 아래 두 상수도 서로를 이어붙이지 않고 각각 한 줄로 쓴다.
const MATCH_COLUMNS =
  "id, opponent, match_date, location, our_score, opponent_score, status, vote_deadline, vote_closed_at, team_a_name, team_b_name, team_a_color, team_b_color, team_a_captain, team_b_captain";

const HOME_MATCH_COLUMNS =
  "id, opponent, match_date, location, our_score, opponent_score, status, vote_deadline, vote_closed_at, team_a_name, team_b_name, team_a_color, team_b_color, team_a_captain, team_b_captain, total_quarters";

/** 팀의 경기 목록 — 최신순. RLS 가 팀 스코프를 강제하므로 별도 API 없이 직접 조회한다. */
export async function getMatches(teamId: string): Promise<Match[]> {
  const { data, error } = await supabase
    .from("matches")
    .select(MATCH_COLUMNS)
    .eq("team_id", teamId)
    .order("match_date", { ascending: false });

  if (error) throw error;
  return (data ?? []) as Match[];
}

/** 홈 상단에 띄울 가장 가까운 예정/진행중 경기 1건. 없으면 null. */
export async function getUpcomingMatch(teamId: string): Promise<HomeMatch | null> {
  const { data, error } = await supabase
    .from("matches")
    .select(HOME_MATCH_COLUMNS)
    .eq("team_id", teamId)
    .in("status", ["scheduled", "in_progress"])
    .order("match_date", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return (data as HomeMatch | null) ?? null;
}

/**
 * 홈 하단 "지난 경기" 최근 2건.
 * team_id 필터가 반드시 필요하다 — matches 의 SELECT 정책은 내가 속한 "모든" 팀을
 * 통과시키므로, 없으면 두 팀에 속한 회원의 홈에 다른 팀 경기가 섞인다.
 */
export async function getRecentMatches(teamId: string): Promise<HomeMatch[]> {
  const { data, error } = await supabase
    .from("matches")
    .select(HOME_MATCH_COLUMNS)
    .eq("team_id", teamId)
    .in("status", ["done", "canceled"])
    .order("match_date", { ascending: false })
    .limit(2);

  if (error) throw error;
  return (data ?? []) as HomeMatch[];
}

/**
 * 시각이 지난 경기를 scheduled 에서 in_progress, done 으로 일괄 전이한다.
 * 웹 홈이 나머지 조회 전에 먼저 부르는 것과 같다 — 이게 먼저 돌아야 "예정" 결과가 맞다.
 * 실패해도 던지지 않는다. 이게 막혀도 홈은 그려져야 한다.
 */
export async function autoProgressDueMatches(): Promise<void> {
  const { error } = await supabase.rpc("auto_progress_due_matches");
  if (error) console.log("[matches] 자동 상태 전이 실패:", error.message);
}

/**
 * 경기가 "시작됨" 상태인지.
 * status 가 in_progress/done 이거나, scheduled 라도 현재 시각이 경기 시각을 지났으면 시작된 것으로 본다.
 */
export function isMatchStarted(m: Pick<Match, "status" | "match_date">): boolean {
  if (m.status === "in_progress" || m.status === "done") return true;
  if (m.status === "scheduled" && new Date(m.match_date) <= new Date()) return true;
  return false;
}

/**
 * 출석 투표가 잠겼는지 — 경기 시작, 수동 종료(vote_closed_at), 마감시각 경과(vote_deadline).
 * 역할과 무관하게 잠긴다(매니저·감독 포함).
 *
 * 이건 화면 표시용 판단이다. 실제 강제는 DB 정책이 한다(0056_attendance_vote_window.sql).
 * 사유 문구까지 필요하면 아래 canVote 를 쓴다.
 */
export function isAttendanceVoteLocked(
  m: Pick<Match, "status" | "match_date"> & {
    vote_deadline: string | null;
    vote_closed_at: string | null;
  },
  nowMs: number = Date.now(),
): boolean {
  if (isMatchStarted(m)) return true;
  if (m.vote_closed_at != null) return true;
  if (m.vote_deadline != null && nowMs > new Date(m.vote_deadline).getTime()) return true;
  return false;
}

const DEFAULT_TEAM_NAME = { A: "A팀", B: "B팀" } as const;

/**
 * 자체전 A/B 팀 표시명 — 저장된 이름에 "팀" 접미사를 자동으로 붙인다.
 * 비어 있으면 "A팀"/"B팀", 이미 "팀" 으로 끝나면 그대로 쓴다.
 */
export function getTeamName(
  m: Pick<HomeMatch, "team_a_name" | "team_b_name">,
  team: "A" | "B",
): string {
  const raw = (team === "A" ? m.team_a_name : m.team_b_name) ?? "";
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_TEAM_NAME[team];
  return trimmed.endsWith("팀") ? trimmed : trimmed + "팀";
}

export const STATUS_LABEL: Record<string, string> = {
  scheduled: "예정",
  in_progress: "진행중",
  done: "종료",
  canceled: "취소",
};

// 웹은 "bg-* text-*" 한 문자열이지만 RN 은 배경이 View, 글자색이 Text 라 둘로 쪼갠다.
export const STATUS_BADGE_BG: Record<string, string> = {
  scheduled: "bg-blue-50",
  in_progress: "bg-amber-50",
  done: "bg-gray-100",
  canceled: "bg-red-50",
};

export const STATUS_BADGE_TEXT: Record<string, string> = {
  scheduled: "text-blue-700",
  in_progress: "text-amber-700",
  done: "text-gray-700",
  canceled: "text-red-700",
};

/** `9월 13일 (토) 19:00` — KST 고정. 구현은 datetime.ts 의 formatShortDate 다. */
export { formatShortDate as formatMatchDate } from "./datetime";

/** 경기 하나. 없으면 null. */
export async function getMatch(id: string): Promise<Match | null> {
  const { data, error } = await supabase
    .from("matches")
    .select(MATCH_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) throw error;
  return (data as Match | null) ?? null;
}

/**
 * 지금 출석 투표가 가능한가.
 * 웹 helpers.ts 의 isAttendanceVoteLocked 와 같은 기준을 그대로 옮겼다.
 * 잠금 사유: 경기 시작 · 수동 마감(vote_closed_at) · 마감시각 경과(vote_deadline).
 *
 * 주의: 이건 화면 표시용 판단일 뿐 강제력이 없다. 실제 강제는 DB 정책이 한다
 * (0056_attendance_vote_window.sql). 웹은 Server Action 이 막았지만 앱은
 * Supabase 를 직접 호출하므로 클라이언트 검사만으로는 우회된다.
 */
export function canVote(match: Match): { ok: boolean; reason?: string } {
  if (isMatchStarted(match)) {
    return { ok: false, reason: "경기가 시작되어 변경할 수 없습니다." };
  }
  if (match.vote_closed_at) {
    return { ok: false, reason: "투표가 마감되었습니다." };
  }
  if (match.vote_deadline && new Date(match.vote_deadline) < new Date()) {
    return { ok: false, reason: "투표 마감 시각이 지났습니다." };
  }
  return { ok: true };
}

/**
 * 벽시계 시각(연/월/일/시/분)을 항상 서울(KST, +09:00) 기준으로 해석해
 * 절대 UTC ISO 로 바꾼다. 웹 actions.ts 의 kstLocalToISO 와 같은 규칙이며,
 * 단말 타임존이 무엇이든 같은 값이 나온다.
 */
export function kstWallClockToISO(
  y: number,
  mo1: number,
  d: number,
  h: number,
  mi: number,
): string {
  const utcMs = Date.UTC(y, mo1 - 1, d, h, mi) - 9 * 60 * 60 * 1000;
  return new Date(utcMs).toISOString();
}

/** Date 객체의 벽시계 값을 KST 로 해석해 ISO 로. 피커가 준 값에 쓴다. */
export function dateToKstISO(d: Date): string {
  return kstWallClockToISO(
    d.getFullYear(),
    d.getMonth() + 1,
    d.getDate(),
    d.getHours(),
    d.getMinutes(),
  );
}

/** 경기 시간 기본값 — 웹 DEFAULT_MATCH_DURATION_HOURS 와 같다. */
export const DEFAULT_MATCH_DURATION_HOURS = 2;

/**
 * 경기 생성. 스태프만 가능하며, 판정은 RLS(matches_write_staff)가 한다.
 * 권한이 없으면 여기서 에러가 난다.
 *
 * 주의: 웹 createMatch 는 저장 후 팀 전원에게 푸시를 보낸다(notifyNewMatch).
 * 그건 service_role 이 필요해서 앱에서 못 한다(MIGRATION.md 의 C 갈래).
 * 서버 API 가 생기기 전까지 앱으로 만든 경기는 알림이 나가지 않는다.
 */
export async function createMatch(input: {
  teamId: string;
  opponent: string;
  matchDate: Date;
  location: string | null;
  voteDeadline: Date | null;
  durationHours: number;
  notes: string | null;
  teamAName?: string | null;
  teamBName?: string | null;
}): Promise<string> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("로그인이 필요합니다.");

  const opponent = input.opponent.trim();
  if (!opponent) throw new Error("상대팀을 입력해 주세요.");

  const isIntra = opponent === "자체전";

  const { data, error } = await supabase
    .from("matches")
    .insert({
      team_id: input.teamId,
      opponent,
      match_date: dateToKstISO(input.matchDate),
      location: input.location?.trim() || null,
      vote_deadline: input.voteDeadline ? dateToKstISO(input.voteDeadline) : null,
      duration_hours: input.durationHours,
      notes: input.notes?.trim() || null,
      team_a_name: isIntra ? input.teamAName?.trim() || null : null,
      team_b_name: isIntra ? input.teamBName?.trim() || null : null,
      // 새 경기는 항상 예정 상태 — 웹과 같다.
      status: "scheduled",
      created_by: auth.user.id,
    })
    .select("id")
    .single();

  if (error) throw error;
  return (data as { id: string }).id;
}

/**
 * 경기 시작 여부. 웹 helpers.ts 의 isMatchStarted 와 같은 기준.
 * 점수 입력이 열리는 조건이기도 하다.
 */
export function isStarted(m: Match): boolean {
  if (m.status === "in_progress" || m.status === "done") return true;
  return m.status === "scheduled" && new Date(m.match_date) <= new Date();
}

/**
 * 점수 증감. 스태프만 가능하며 판정은 RLS(matches_write_staff)가 한다.
 * 경기 시작 전에는 DB 트리거(0059)가 거부한다 — 화면 검사와 별개로 강제된다.
 * 0 미만으로는 내려가지 않는다. 웹 incrementMatchScore 와 같다.
 */
export async function incrementScore(
  match: Match,
  side: "our" | "opponent",
  delta: number,
): Promise<void> {
  const col = side === "our" ? "our_score" : "opponent_score";
  const cur = side === "our" ? (match.our_score ?? 0) : (match.opponent_score ?? 0);
  const next = Math.max(0, cur + delta);

  const { error } = await supabase
    .from("matches")
    .update({ [col]: next })
    .eq("id", match.id);
  if (error) throw error;
}
