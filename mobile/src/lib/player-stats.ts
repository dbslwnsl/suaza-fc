import { getStatDefs, type StatDef } from "./stats";
import { supabase } from "./supabase";

export type PlayerTotals = {
  matches: number;
  /** stat_definitions 의 key → 누적값. 팀마다 항목이 다르다. */
  byKey: Record<string, number>;
  defs: StatDef[];
};

/**
 * 선수 누적 기록.
 *
 * match_participations 의 실제 컬럼은 goals / assists 뿐이고, 나머지는
 * custom_stats jsonb 에 들어간다. 어떤 항목이 있는지는 팀별 stat_definitions
 * 가 정하므로 화면을 고정 필드로 짜지 않고 정의를 읽어와 합산한다.
 *
 * archived_at 이 있는 행은 제외한다 — 웹 집계와 같은 기준(소프트 삭제).
 */
export async function getPlayerTotals(
  playerId: string,
  teamId: string,
): Promise<PlayerTotals> {
  const [defs, rows] = await Promise.all([
    getStatDefs(teamId),
    supabase
      .from("match_participations")
      .select("goals, assists, custom_stats, match:matches!inner(team_id)")
      .eq("player_id", playerId)
      .is("archived_at", null)
      .eq("match.team_id", teamId)
      .then(({ data, error }) => {
        if (error) throw error;
        return (data ?? []) as unknown as {
          goals: number | null;
          assists: number | null;
          custom_stats: Record<string, number> | null;
        }[];
      }),
  ]);

  const byKey: Record<string, number> = {};
  for (const d of defs) byKey[d.key] = 0;

  for (const r of rows) {
    byKey.goals = (byKey.goals ?? 0) + (r.goals ?? 0);
    byKey.assists = (byKey.assists ?? 0) + (r.assists ?? 0);
    for (const [k, v] of Object.entries(r.custom_stats ?? {})) {
      if (typeof v === "number") byKey[k] = (byKey[k] ?? 0) + v;
    }
  }

  return { matches: rows.length, byKey, defs };
}
