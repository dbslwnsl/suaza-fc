import { supabase } from "./supabase";

export type Match = {
  id: string;
  opponent: string;
  match_date: string;
  location: string | null;
  our_score: number | null;
  opponent_score: number | null;
  status: string;
};

/** 홈이 쓰는 확장 경기 — 출석 잠금 판정과 자체전 팀명에 컬럼이 더 필요하다. */
export type HomeMatch = Match & {
  team_a_name: string | null;
  team_b_name: string | null;
  vote_deadline: string | null;
  vote_closed_at: string | null;
  total_quarters: number | null;
};

// 한 줄 문자열이어야 한다 — supabase-js 는 select 문자열의 리터럴 타입으로 행 타입을
// 만들기 때문에, 문자열을 이어붙이면 타입이 string 으로 뭉개져 결과가 에러 타입이 된다.
const HOME_MATCH_COLUMNS =
  "id, opponent, match_date, location, our_score, opponent_score, status, team_a_name, team_b_name, vote_deadline, vote_closed_at, total_quarters";

/** 팀의 경기 목록 — 최신순. RLS 가 팀 스코프를 강제하므로 별도 API 없이 직접 조회한다. */
export async function getMatches(teamId: string): Promise<Match[]> {
  const { data, error } = await supabase
    .from("matches")
    .select("id, opponent, match_date, location, our_score, opponent_score, status")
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
 * 주의: DB 는 이 잠금을 강제하지 않는다. match_attendances 쓰기 정책은 본인 행인지만
 * 검사한다. 웹은 Server Action 이 다시 막지만 앱은 테이블에 직접 쓰므로, 투표 기능을
 * 붙일 때 쓰기 직전에 이 함수를 반드시 다시 호출해야 한다.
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
