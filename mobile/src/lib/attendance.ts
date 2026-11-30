import { supabase } from "./supabase";

// ============================================================
// 출석 — 조회와 투표
//
// 쓰기는 테이블에 직접 한다. 본인 행인지(player_id = auth.uid())와 투표 마감은
// DB 정책이 강제한다(0056_attendance_vote_window.sql). 화면의 잠금 표시는
// matches.ts 의 canVote / isAttendanceVoteLocked 가 맡는다.
// ============================================================

// 웹의 public.attendance_status enum 과 동일하다.
export type AttendanceStatus = "attending" | "absent" | "undecided";

export const ATTENDANCE_LABEL: Record<AttendanceStatus, string> = {
  attending: "참석",
  absent: "불참",
  undecided: "미정",
};

export type AttendanceRow = {
  player_id: string;
  status: AttendanceStatus;
  name: string;
};

/** 경기의 출석 현황 — 이름까지 붙여서. */
export async function getAttendances(matchId: string): Promise<AttendanceRow[]> {
  const { data, error } = await supabase
    .from("match_attendances")
    .select("player_id, status, player:profiles(name)")
    .eq("match_id", matchId);

  if (error) throw error;

  return ((data ?? []) as unknown as {
    player_id: string;
    status: AttendanceStatus;
    player: { name: string } | null;
  }[]).map((r) => ({
    player_id: r.player_id,
    status: r.status,
    name: r.player?.name ?? "?",
  }));
}

/**
 * 내 출석 상태를 바꾼다. 웹(setAttendance)과 같은 토글 의미:
 * 이미 같은 값이면 행을 지워 "미투표"로 되돌린다.
 *
 * RLS(ma_insert_self / ma_update_self / ma_delete_self)가 player_id = auth.uid()
 * 를 강제하므로 남의 출석은 건드릴 수 없다. 서버 액션 없이 직접 호출해도 안전하다.
 *
 * @returns 반영된 상태. 취소했으면 null.
 */
export async function toggleMyAttendance(
  matchId: string,
  status: Exclude<AttendanceStatus, "undecided">,
): Promise<AttendanceStatus | null> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("로그인이 필요합니다.");

  const { data: existing } = await supabase
    .from("match_attendances")
    .select("status")
    .eq("match_id", matchId)
    .eq("player_id", auth.user.id)
    .maybeSingle();

  if (existing?.status === status) {
    const { error } = await supabase
      .from("match_attendances")
      .delete()
      .eq("match_id", matchId)
      .eq("player_id", auth.user.id);
    if (error) throw error;
    return null;
  }

  const { error } = await supabase.from("match_attendances").upsert(
    {
      match_id: matchId,
      player_id: auth.user.id,
      status,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "match_id,player_id" },
  );
  if (error) throw error;
  return status;
}

// ============================================================
// 출석 집계 조회 — 홈의 출석 현황 패널용
// ============================================================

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

type VoteRow = {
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

  for (const row of (votesRes.data ?? []) as unknown as VoteRow[]) {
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
