import {
  SLOT_LAYOUT,
  type Formation,
  type FormationPosition,
  type Slot,
} from "./formation-slots";
import { supabase } from "./supabase";

export { SHAPES, type Formation, type FormationPosition, type Slot } from "./formation-slots";

/** 슬롯 순서(GK → DF → MF → FW)에 대응하는 대분류. 토큰 색을 정하는 데 쓴다. */
export function roleOf(label: string): "GK" | "DF" | "MF" | "FW" {
  if (label === "GK") return "GK";
  if (["CB", "LCB", "RCB", "LB", "RB", "LWB", "RWB"].includes(label)) return "DF";
  if (["ST", "LW", "RW", "CF"].includes(label)) return "FW";
  return "MF";
}

export const ROLE_COLOR: Record<string, string> = {
  GK: "#f59e0b",
  DF: "#3b82f6",
  MF: "#10b981",
  FW: "#ef4444",
};

export function slotsFor(shape: string): Slot[] {
  return SLOT_LAYOUT[shape] ?? SLOT_LAYOUT["4-4-2"];
}

/** 경기의 포메이션. 없으면 null. */
export async function getFormation(matchId: string): Promise<Formation | null> {
  const { data, error } = await supabase
    .from("formations")
    .select("id, match_id, shape, positions")
    .eq("match_id", matchId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const row = data as {
    id: string;
    match_id: string;
    shape: string;
    positions: unknown;
  };

  return {
    id: row.id,
    match_id: row.match_id,
    shape: row.shape,
    positions: Array.isArray(row.positions)
      ? (row.positions as FormationPosition[])
      : [],
  };
}

/**
 * 포메이션 저장(업서트). match_id 가 unique 이므로 경기당 하나다.
 *
 * RLS: formations_write_staff(회장·감독·코치) 또는 formations_*_captain
 * (자체전 팀 주장)이 허용한다. 권한이 없으면 여기서 에러가 난다 —
 * 클라이언트에서 막는 게 아니라 DB 가 막는다.
 */
export async function saveFormation(
  matchId: string,
  shape: string,
  positions: FormationPosition[],
): Promise<void> {
  const { error } = await supabase.from("formations").upsert(
    {
      match_id: matchId,
      shape,
      positions,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "match_id" },
  );
  if (error) throw error;
}

/** 저장된 좌표가 없을 때 쓸 기본 배치 — 그 shape 의 슬롯 좌표 그대로. */
export function defaultPositions(shape: string): FormationPosition[] {
  return slotsFor(shape).map((s) => ({
    player_id: null,
    x: s.x,
    y: s.y,
    role: s.label,
  }));
}
