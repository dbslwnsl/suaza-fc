import { supabase } from "./supabase";

export type PlayerTotals = {
  matches: number;
  goals: number;
  assists: number;
  yellow: number;
  red: number;
};

/**
 * 선수 누적 기록.
 * 웹은 stat_definitions 기반의 확장 스탯까지 쓰지만, 여기서는 match_participations
 * 의 기본 4종만 집계한다. 확장 스탯은 화면을 옮길 때 함께 붙인다.
 *
 * archived_at 이 있는 행은 제외한다 — 웹 집계와 같은 기준(소프트 삭제).
 */
export async function getPlayerTotals(
  playerId: string,
  teamId: string,
): Promise<PlayerTotals> {
  const { data, error } = await supabase
    .from("match_participations")
    .select("goals, assists, yellow_cards, red_cards, match:matches!inner(team_id)")
    .eq("player_id", playerId)
    .is("archived_at", null)
    .eq("match.team_id", teamId);

  if (error) throw error;

  const rows = (data ?? []) as unknown as {
    goals: number | null;
    assists: number | null;
    yellow_cards: number | null;
    red_cards: number | null;
  }[];

  return rows.reduce<PlayerTotals>(
    (acc, r) => ({
      matches: acc.matches + 1,
      goals: acc.goals + (r.goals ?? 0),
      assists: acc.assists + (r.assists ?? 0),
      yellow: acc.yellow + (r.yellow_cards ?? 0),
      red: acc.red + (r.red_cards ?? 0),
    }),
    { matches: 0, goals: 0, assists: 0, yellow: 0, red: 0 },
  );
}
