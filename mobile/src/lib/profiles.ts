import { supabase } from "./supabase";

export type Profile = {
  id: string;
  name: string;
  nickname: string | null;
  title: string;
  role: string;
  positions: string[] | null;
  avatar_url: string | null;
  jersey_number: number | null;
  preferred_foot: string | null;
  is_injured: boolean | null;
  on_leave: boolean | null;
};

const COLUMNS =
  "id, name, nickname, title, role, positions, avatar_url, jersey_number, preferred_foot, is_injured, on_leave";

/** 웹 src/lib/members/... 의 직책 라벨과 같다. */
export const TITLE_LABEL: Record<string, string> = {
  president: "회장",
  vice_president: "부회장",
  head_coach: "감독",
  coach: "코치",
  treasurer: "총무",
  auditor: "감사",
  player: "회원",
};

export const FOOT_LABEL: Record<string, string> = {
  left: "왼발",
  right: "오른발",
  both: "양발",
};

/** 웹 src/lib/members/positions.ts 와 같다. */
export const POSITIONS = ["GK", "DF", "MF", "FW"] as const;

export const POSITION_LABEL: Record<string, string> = {
  GK: "골키퍼",
  DF: "수비수",
  MF: "미드필더",
  FW: "공격수",
};

export const POSITION_COLOR: Record<string, string> = {
  GK: "#FCC733",
  DF: "#338CF2",
  MF: "#33BD73",
  FW: "#EF3E3E",
};

export const PREFERRED_FEET = ["left", "right", "both"] as const;

export async function getMyProfile(): Promise<Profile | null> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select(COLUMNS)
    .eq("id", auth.user.id)
    .maybeSingle();

  if (error) throw error;
  return (data as Profile | null) ?? null;
}

export async function getProfile(id: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select(COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) throw error;
  return (data as Profile | null) ?? null;
}

/**
 * 팀 회원 명단. team_members 를 통해 그 팀 소속만 가져온다.
 * 탈퇴(deleted_at) 회원은 제외한다 — 웹 명단과 같은 기준.
 */
export async function getTeamMembers(teamId: string): Promise<Profile[]> {
  const { data, error } = await supabase
    .from("team_members")
    .select("profile:profiles(" + COLUMNS + ", deleted_at)")
    .eq("team_id", teamId)
    .eq("status", "active");

  if (error) throw error;

  return ((data ?? []) as unknown as {
    profile: (Profile & { deleted_at: string | null }) | null;
  }[])
    .map((r) => r.profile)
    .filter((p): p is Profile & { deleted_at: string | null } => p != null)
    .filter((p) => p.deleted_at == null)
    .sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

/**
 * 내 프로필 수정.
 *
 * 권한 컬럼(role, title, is_platform_admin)은 여기서 다루지 않는다.
 * DB 트리거가 막는다 — enforce_profile_role_change(role),
 * enforce_profile_privilege_change(title, is_platform_admin, 0058).
 * 화면에서 빼는 것으로 대신하지 않는다.
 *
 * positions 는 제출 순서가 [주포지션, 부포지션] 이다. 순서를 보존하고
 * 중복을 제거해 최대 2개까지만 저장한다 — 웹 updateProfile 과 같은 규칙.
 */
export async function updateMyProfile(fields: {
  nickname: string | null;
  jersey_number: number | null;
  positions: string[];
  preferred_foot: string | null;
  is_injured: boolean;
  on_leave: boolean;
}): Promise<void> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("로그인이 필요합니다.");

  const valid = new Set<string>(POSITIONS);
  const positions = Array.from(new Set(fields.positions))
    .filter((p) => valid.has(p))
    .slice(0, 2);

  const { error } = await supabase
    .from("profiles")
    .update({
      nickname: fields.nickname?.trim() || null,
      jersey_number: fields.jersey_number,
      positions,
      preferred_foot: fields.preferred_foot,
      is_injured: fields.is_injured,
      on_leave: fields.on_leave,
    })
    .eq("id", auth.user.id);

  if (error) throw error;
}
