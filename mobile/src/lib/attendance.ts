import { supabase } from "./supabase";

// ============================================================
// 출석 집계 조회
//
// 지금은 읽기 전용이다. 투표(쓰기)를 붙일 때 반드시 같이 처리할 것:
// match_attendances 의 쓰기 정책은 본인 행(player_id = auth.uid())인지만 검사하고
// 투표 마감은 보지 않는다. 웹은 Server Action 이 막지만 앱은 테이블에 직접 쓰므로,
// 쓰기 직전에 matches.ts 의 isAttendanceVoteLocked 를 다시 호출해야 한다.
// ============================================================

export type AttendanceStatus = "attending" | "absent" | "undecided";

export type VotePlayer = {
  id: string;
  name: string;
  jersey_number: number | null;
  positions: string[] | null;
  attending_quarters: number[] | null;
  voted_at: string | null;
  is_injured: boolean | null;
  on_leave: boolean | null;
};

export type AttendanceGroups = {
  attending: VotePlayer[];
  absent: VotePlayer[];
  undecided: VotePlayer[];
};

export type MatchAttendance = {
  myStatus: AttendanceStatus | null;
  myAttendingQuarters: number[] | null;
  byStatus: AttendanceGroups;
  /** 아직 투표하지 않은 회원. 부상·장기불참자는 여기 대신 absent 로 옮긴다. */
  nonVoters: VotePlayer[];
};

type AttendanceRow = {
  status: string;
  attending_quarters: number[] | null;
  updated_at: string | null;
  player: {
    id: string;
    name: string;
    jersey_number: number | null;
    positions: string[] | null;
    deleted_at: string | null;
    is_injured: boolean | null;
    on_leave: boolean | null;
  } | null;
};

type MemberRow = {
  id: string;
  name: string;
  jersey_number: number | null;
  positions: string[] | null;
  is_injured: boolean | null;
  on_leave: boolean | null;
};

const byName = (a: VotePlayer, b: VotePlayer) => a.name.localeCompare(b.name, "ko");

/**
 * 경기 1건의 출석 현황. 웹 홈의 서버 집계와 같은 규칙이다.
 *
 * meBlocked 는 본인이 부상/장기불참인지 여부 — 투표 행이 없을 때 기본값을 불참으로
 * 잡는 데 쓴다(웹과 동일).
 */
export async function getMatchAttendance(
  matchId: string,
  teamId: string,
  myId: string,
  meBlocked: boolean,
): Promise<MatchAttendance> {
  const [votesRes, mineRes, membersRes] = await Promise.all([
    supabase
      .from("match_attendances")
      .select(
        "status, attending_quarters, updated_at, " +
          "player:profiles(id, name, jersey_number, positions, deleted_at, is_injured, on_leave)",
      )
      .eq("match_id", matchId),
    supabase
      .from("match_attendances")
      .select("status, attending_quarters")
      .eq("match_id", matchId)
      .eq("player_id", myId)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select(
        "id, name, jersey_number, positions, is_injured, on_leave, team_members!inner(team_id)",
      )
      .eq("team_members.team_id", teamId)
      .eq("team_members.status", "active")
      .is("deleted_at", null)
      .order("name", { ascending: true }),
  ]);

  if (votesRes.error) throw votesRes.error;
  if (mineRes.error) throw mineRes.error;
  if (membersRes.error) throw membersRes.error;

  const byStatus: AttendanceGroups = { attending: [], absent: [], undecided: [] };
  const voted = new Set<string>();

  for (const row of (votesRes.data ?? []) as unknown as AttendanceRow[]) {
    // 팀에서 빠진 회원은 RLS 때문에 조인이 에러 없이 null 로 내려온다.
    // 소프트 삭제된 회원도 같이 제외한다.
    if (!row.player || row.player.deleted_at) continue;

    const player: VotePlayer = {
      id: row.player.id,
      name: row.player.name,
      jersey_number: row.player.jersey_number,
      positions: row.player.positions,
      attending_quarters: row.attending_quarters,
      voted_at: row.updated_at,
      is_injured: row.player.is_injured,
      on_leave: row.player.on_leave,
    };

    voted.add(player.id);
    // 명시적으로 투표한 행은 부상·장기불참이어도 그 선택을 그대로 존중한다.
    if (row.status === "attending") byStatus.attending.push(player);
    else if (row.status === "absent") byStatus.absent.push(player);
    else byStatus.undecided.push(player);
  }

  const nonVoters: VotePlayer[] = [];
  for (const m of (membersRes.data ?? []) as unknown as MemberRow[]) {
    if (voted.has(m.id)) continue;

    const player: VotePlayer = {
      id: m.id,
      name: m.name,
      jersey_number: m.jersey_number,
      positions: m.positions,
      attending_quarters: null,
      voted_at: null,
      is_injured: m.is_injured,
      on_leave: m.on_leave,
    };

    // 부상·장기불참자는 투표를 안 했어도 미투표가 아니라 불참으로 센다.
    if (m.is_injured || m.on_leave) byStatus.absent.push(player);
    else nonVoters.push(player);
  }

  byStatus.attending.sort(byName);
  byStatus.absent.sort(byName);
  byStatus.undecided.sort(byName);
  nonVoters.sort(byName);

  const mine = mineRes.data as {
    status: string;
    attending_quarters: number[] | null;
  } | null;

  return {
    myStatus: (mine?.status as AttendanceStatus | undefined) ?? (meBlocked ? "absent" : null),
    myAttendingQuarters: mine?.attending_quarters ?? null,
    byStatus,
    nonVoters,
  };
}
