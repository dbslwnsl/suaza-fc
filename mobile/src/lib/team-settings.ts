import { supabase } from "./supabase";

// ============================================================
// 팀 설정 · 기록 항목 관리
//
// 둘 다 RLS 가 판정한다 — teams_update(is_team_manager),
// stat_def_write_manager(is_team_staff). service_role 이 필요 없다.
// ============================================================

export type TeamSettings = {
  id: string;
  name: string;
  slug: string;
  invite_code: string;
  region: string | null;
  description: string | null;
};

export async function getTeamSettings(teamId: string): Promise<TeamSettings | null> {
  const { data, error } = await supabase
    .from("teams")
    .select("id, name, slug, invite_code, region, description")
    .eq("id", teamId)
    .maybeSingle();

  if (error) throw error;
  return (data as TeamSettings | null) ?? null;
}

export async function updateTeamSettings(
  teamId: string,
  fields: { name: string; region: string | null; description: string | null },
): Promise<void> {
  const name = fields.name.trim();
  // 웹 updateTeamName 과 같은 제한.
  if (!name) throw new Error("팀 이름을 입력해 주세요.");
  if (name.length > 20) throw new Error("팀 이름은 20자 이내로 입력해 주세요.");

  const { error } = await supabase
    .from("teams")
    .update({
      name,
      region: fields.region?.trim() || null,
      description: fields.description?.trim() || null,
    })
    .eq("id", teamId);
  if (error) throw error;
}

// 헷갈리는 글자(I, O, 0, 1)를 뺀 32자 — 웹 regenerateInviteCode 와 같다.
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * 초대 코드 재발급.
 * invite_code 가 unique 라 충돌할 수 있어 몇 번 재시도한다(웹과 같은 방식).
 */
export async function regenerateInviteCode(teamId: string): Promise<string> {
  for (let i = 0; i < 3; i++) {
    const code = Array.from({ length: 6 }, () =>
      CODE_CHARS.charAt(Math.floor(Math.random() * CODE_CHARS.length)),
    ).join("");

    const { error } = await supabase
      .from("teams")
      .update({ invite_code: code })
      .eq("id", teamId);

    if (!error) return code;
    // 23505 = unique 위반. 다른 코드로 다시 시도한다.
    if (error.code !== "23505") throw error;
  }
  throw new Error("초대 코드를 만들지 못했습니다. 다시 시도해 주세요.");
}

// ── 기록 항목 ────────────────────────────────────────────────

export type StatDefinition = {
  key: string;
  label: string;
  sort_order: number;
  point_value: number;
  hidden_at: string | null;
};

/** 숨긴 항목까지 포함해 관리 화면에서 쓴다. */
export async function getAllStatDefs(teamId: string): Promise<StatDefinition[]> {
  const { data, error } = await supabase
    .from("stat_definitions")
    .select("key, label, sort_order, point_value, hidden_at")
    .eq("team_id", teamId)
    .order("sort_order");

  if (error) throw error;
  return (data ?? []) as StatDefinition[];
}

export async function setStatPointValue(
  teamId: string,
  key: string,
  value: number,
): Promise<void> {
  const { error } = await supabase
    .from("stat_definitions")
    .update({ point_value: Math.max(0, value) })
    .eq("team_id", teamId)
    .eq("key", key);
  if (error) throw error;
}

/**
 * 항목 숨기기 / 되살리기.
 * 행을 지우지 않는다 — 이미 기록된 custom_stats 값이 남아 있기 때문이다.
 * 웹 removeStatDefinition 도 hidden_at 을 찍는다.
 */
export async function setStatHidden(
  teamId: string,
  key: string,
  hidden: boolean,
): Promise<void> {
  const { error } = await supabase
    .from("stat_definitions")
    .update({ hidden_at: hidden ? new Date().toISOString() : null })
    .eq("team_id", teamId)
    .eq("key", key);
  if (error) throw error;
}
