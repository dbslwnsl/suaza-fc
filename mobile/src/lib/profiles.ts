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
