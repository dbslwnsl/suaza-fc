import { supabase } from "./supabase";

// ============================================================
// 기록 모델
//
// match_participations 의 실제 컬럼은 goals / assists 둘뿐이다.
// 나머지 기록(클린시트, MOM, 심판횟수 ...)은 custom_stats jsonb 에 들어가고,
// 어떤 항목이 있는지는 팀별 stat_definitions 가 정한다.
//
// 팀마다 항목이 다르므로 화면을 고정 필드로 짜면 안 된다.
// 정의를 읽어와서 그대로 렌더링한다.
// ============================================================

export type StatDef = {
  key: string;
  label: string;
  sort_order: number;
  point_value: number;
};

/** goals / assists 는 별도 컬럼이라 custom_stats 에 들어가지 않는다. */
export const COLUMN_STATS = ["goals", "assists"] as const;

/** 합계만 계산되는 파생 항목 — 직접 입력하지 않는다. */
export const DERIVED_STATS = ["points"] as const;

export async function getStatDefs(teamId: string): Promise<StatDef[]> {
  const { data, error } = await supabase
    .from("stat_definitions")
    .select("key, label, sort_order, point_value")
    .eq("team_id", teamId)
    .is("hidden_at", null)
    .order("sort_order");

  if (error) throw error;
  return (data ?? []) as StatDef[];
}

export type Participation = {
  id: string;
  player_id: string;
  goals: number;
  assists: number;
  custom_stats: Record<string, number>;
  name: string;
};

/**
 * 경기 참가 기록.
 * archived_at 이 있는 행은 소프트 삭제된 것이라 제외한다 — 웹 집계와 같은 기준.
 */
export async function getParticipations(
  matchId: string,
): Promise<Participation[]> {
  const { data, error } = await supabase
    .from("match_participations")
    .select("id, player_id, goals, assists, custom_stats, player:profiles(name)")
    .eq("match_id", matchId)
    .is("archived_at", null);

  if (error) throw error;

  return ((data ?? []) as unknown as {
    id: string;
    player_id: string;
    goals: number | null;
    assists: number | null;
    custom_stats: Record<string, number> | null;
    player: { name: string } | { name: string }[] | null;
  }[])
    .map((r) => {
      const p = Array.isArray(r.player) ? r.player[0] : r.player;
      return {
        id: r.id,
        player_id: r.player_id,
        goals: r.goals ?? 0,
        assists: r.assists ?? 0,
        custom_stats: r.custom_stats ?? {},
        name: p?.name ?? "?",
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

/** 한 항목의 값을 읽는다. goals/assists 는 컬럼, 나머지는 custom_stats. */
export function statValue(p: Participation, key: string): number {
  if (key === "goals") return p.goals;
  if (key === "assists") return p.assists;
  return p.custom_stats[key] ?? 0;
}

/**
 * 기록 증감. 스태프만 가능하며 판정은 RLS(mp_write_staff)가 한다.
 * 0 미만으로는 내려가지 않는다 — 웹 incrementStatForPlayer 와 같다.
 */
export async function incrementStat(
  participation: Participation,
  key: string,
  delta: number,
): Promise<void> {
  const next = Math.max(0, statValue(participation, key) + delta);

  const patch: Record<string, unknown> =
    key === "goals" || key === "assists"
      ? { [key]: next }
      : { custom_stats: { ...participation.custom_stats, [key]: next } };

  const { error } = await supabase
    .from("match_participations")
    .update(patch)
    .eq("id", participation.id);

  if (error) throw error;
}

/** 참가자 추가. 이미 있으면(소프트 삭제 포함) 되살린다. */
export async function addParticipant(
  matchId: string,
  playerId: string,
): Promise<void> {
  const { data: existing } = await supabase
    .from("match_participations")
    .select("id")
    .eq("match_id", matchId)
    .eq("player_id", playerId)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from("match_participations")
      .update({ archived_at: null })
      .eq("id", (existing as { id: string }).id);
    if (error) throw error;
    return;
  }

  const { error } = await supabase
    .from("match_participations")
    .insert({ match_id: matchId, player_id: playerId });
  if (error) throw error;
}

/**
 * 참가자 제외.
 * 행을 지우지 않고 archived_at 을 찍는다 — 웹과 같은 소프트 삭제.
 * 기록을 남겨두면 실수로 뺐을 때 되살릴 수 있다.
 */
export async function removeParticipant(participationId: string): Promise<void> {
  const { error } = await supabase
    .from("match_participations")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", participationId);
  if (error) throw error;
}
