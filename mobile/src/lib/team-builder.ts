import { supabase } from "./supabase";

// ============================================================
// 자체전 A/B 팀 편성
//
// 배정은 match_attendances.team 에 'A' | 'B' | null 로 저장한다(0018).
// 참석(attending) 회원만 편성 대상이다.
//
// 웹은 드래그와 탭을 모두 제공하는데, 앱에서는 탭 순환으로 간다.
// 좁은 화면에서 세 영역 사이를 끌어 옮기는 것보다 탭이 빠르고 정확하다.
//   미배정 → A → B → 미배정
// 웹 team-builder.tsx 의 cycle() 과 같은 순서다.
// ============================================================

export type Side = "A" | "B" | null;

export type Attendee = {
  player_id: string;
  name: string;
  team: Side;
  positions: string[] | null;
  jersey_number: number | null;
};

export type IntraInfo = {
  teamAName: string;
  teamBName: string;
  teamAColor: string;
  teamBColor: string;
};

const DEFAULT_A_COLOR = "#338CF2";
const DEFAULT_B_COLOR = "#EF3E3E";

export function intraInfoOf(m: {
  team_a_name: string | null;
  team_b_name: string | null;
  team_a_color: string | null;
  team_b_color: string | null;
}): IntraInfo {
  return {
    teamAName: m.team_a_name?.trim() || "A팀",
    teamBName: m.team_b_name?.trim() || "B팀",
    teamAColor: m.team_a_color || DEFAULT_A_COLOR,
    teamBColor: m.team_b_color || DEFAULT_B_COLOR,
  };
}

/** 참석자 목록 — 편성 대상. 불참·미투표는 제외한다. */
export async function getAttendees(matchId: string): Promise<Attendee[]> {
  const { data, error } = await supabase
    .from("match_attendances")
    .select("player_id, team, player:profiles(name, positions, jersey_number)")
    .eq("match_id", matchId)
    .eq("status", "attending");

  if (error) throw error;

  return ((data ?? []) as unknown as {
    player_id: string;
    team: Side;
    player:
      | { name: string; positions: string[] | null; jersey_number: number | null }
      | { name: string; positions: string[] | null; jersey_number: number | null }[]
      | null;
  }[])
    .map((r) => {
      const p = Array.isArray(r.player) ? r.player[0] : r.player;
      return {
        player_id: r.player_id,
        name: p?.name ?? "?",
        team: r.team,
        positions: p?.positions ?? null,
        jersey_number: p?.jersey_number ?? null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

/** 다음 배정 상태. 웹 cycle() 과 같다. */
export function nextSide(cur: Side): Side {
  return cur === null ? "A" : cur === "A" ? "B" : null;
}

/**
 * 배정 저장. 스태프만 가능하며 판정은 RLS(ma_write_staff)가 한다.
 *
 * 주의: 0056 이 ma_update_self 를 투표 창으로 제한했지만 ma_write_staff 는
 * 그대로다. RLS 정책은 permissive 라 OR 로 결합되므로 스태프 경로는 살아 있다.
 */
export async function setSide(
  matchId: string,
  playerId: string,
  team: Side,
): Promise<void> {
  const { error } = await supabase
    .from("match_attendances")
    .update({ team, updated_at: new Date().toISOString() })
    .eq("match_id", matchId)
    .eq("player_id", playerId);
  if (error) throw error;
}

/**
 * 자동 편성 — 참석자를 섞어 절반씩 A/B 로 나눈다.
 * 웹 shuffleTeams 와 같은 방식(Fisher-Yates, 앞 절반 A).
 *
 * 웹은 팀이 바뀐 선수의 포메이션 배치를 지우고 주장도 초기화한다.
 * 앱도 같이 처리한다 — 안 하면 B팀 선수가 A팀 포메이션에 남는다.
 */
export async function shuffleTeams(
  matchId: string,
  attendees: Attendee[],
): Promise<void> {
  const ids = attendees.map((a) => a.player_id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }

  const half = Math.ceil(ids.length / 2);
  const now = new Date().toISOString();

  for (let i = 0; i < ids.length; i++) {
    const team: Side = i < half ? "A" : "B";
    const { error } = await supabase
      .from("match_attendances")
      .update({ team, updated_at: now })
      .eq("match_id", matchId)
      .eq("player_id", ids[i]);
    if (error) throw error;
  }

  await clearFormationPlayers(matchId);
  await clearCaptains(matchId);
}

/** 전원 미배정으로 되돌린다. */
export async function resetTeams(matchId: string): Promise<void> {
  const { error } = await supabase
    .from("match_attendances")
    .update({ team: null, updated_at: new Date().toISOString() })
    .eq("match_id", matchId)
    .eq("status", "attending");
  if (error) throw error;

  await clearFormationPlayers(matchId);
  await clearCaptains(matchId);
}

/** 포메이션에 배치된 선수만 비운다. 좌표와 shape 는 그대로 둔다. */
async function clearFormationPlayers(matchId: string): Promise<void> {
  const { data } = await supabase
    .from("formations")
    .select("id, positions")
    .eq("match_id", matchId)
    .maybeSingle();

  if (!data) return;
  const row = data as { id: string; positions: unknown };
  if (!Array.isArray(row.positions)) return;

  const cleared = (row.positions as { player_id: string | null }[]).map((p) => ({
    ...p,
    player_id: null,
  }));

  await supabase.from("formations").update({ positions: cleared }).eq("id", row.id);
}

async function clearCaptains(matchId: string): Promise<void> {
  await supabase
    .from("matches")
    .update({ team_a_captain: null, team_b_captain: null })
    .eq("id", matchId);
}

/** 주장 지정. null 이면 해제. */
export async function setCaptain(
  matchId: string,
  side: "A" | "B",
  playerId: string | null,
): Promise<void> {
  const col = side === "A" ? "team_a_captain" : "team_b_captain";
  const { error } = await supabase
    .from("matches")
    .update({ [col]: playerId })
    .eq("id", matchId);
  if (error) throw error;
}
