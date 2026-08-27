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
};

const MATCH_COLUMNS =
  "id, opponent, match_date, location, our_score, opponent_score, status, vote_deadline, vote_closed_at";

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

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

export function formatMatchDate(iso: string): string {
  const d = new Date(iso);
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const weekday = WEEKDAYS[d.getDay()];
  const hours = String(d.getHours()).padStart(2, "0");
  const minutes = String(d.getMinutes()).padStart(2, "0");
  return `${month}월 ${day}일 (${weekday}) ${hours}:${minutes}`;
}

export const STATUS_LABEL: Record<string, string> = {
  scheduled: "예정",
  in_progress: "진행중",
  done: "종료",
  canceled: "취소",
};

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
 * 경기가 시작되었는가. 웹 helpers.ts 의 isMatchStarted 와 같은 기준.
 */
function isMatchStarted(m: Match): boolean {
  if (m.status === "in_progress" || m.status === "done") return true;
  if (m.status === "scheduled" && new Date(m.match_date) <= new Date()) {
    return true;
  }
  return false;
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
