import { supabase } from "./supabase";

export type MyProfile = {
  id: string;
  name: string;
  title: string;
  positions: string[] | null;
  role: string;
  avatar_url: string | null;
  jersey_number: number | null;
  is_injured: boolean | null;
  on_leave: boolean | null;
};

/**
 * 로그인한 본인 프로필. 웹 홈(src/app/page.tsx)과 같은 쿼리다.
 * nickname 과 preferred_foot 은 웹에서도 pointer-fine(마우스 기기) 전용이라
 * 앱 화면에서는 원래 보이지 않는다 — 조회하지 않는다.
 *
 * 프로필 행이 없는 계정이 있을 수 있으므로 null 을 정상 결과로 돌려준다.
 */
export async function getMyProfile(): Promise<MyProfile | null> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select(
      "name, title, positions, role, avatar_url, jersey_number, is_injured, on_leave",
    )
    .eq("id", auth.user.id)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return { id: auth.user.id, ...(data as Omit<MyProfile, "id">) };
}

/** 포지션별 고유 색 — 웹 src/lib/members/positions.ts 와 같은 값을 유지한다. */
export const POSITION_COLOR: Record<string, string> = {
  GK: "#FCC733",
  DF: "#338CF2",
  MF: "#33BD73",
  FW: "#EF3E3E",
};

/** 참석자 명단 그룹 순서. 웹과 같이 공격수부터 세운다. */
export const POSITION_ORDER = ["FW", "MF", "DF", "GK"];

export const TITLE_LABEL: Record<string, string> = {
  president: "회장",
  vice_president: "부회장",
  treasurer: "총무",
  auditor: "감사",
  head_coach: "감독",
  coach: "코치",
  player: "회원",
};

// 웹의 TITLE_BADGE 는 "bg-* text-*" 한 문자열이지만, RN 은 배경이 View·글자색이 Text 라
// 두 맵으로 쪼갠다.
export const TITLE_BADGE_BG: Record<string, string> = {
  president: "bg-purple-100",
  vice_president: "bg-purple-50",
  treasurer: "bg-blue-100",
  auditor: "bg-amber-100",
  head_coach: "bg-red-100",
  coach: "bg-orange-100",
  player: "bg-gray-100",
};

export const TITLE_BADGE_TEXT: Record<string, string> = {
  president: "text-purple-700",
  vice_president: "text-purple-600",
  treasurer: "text-blue-700",
  auditor: "text-amber-700",
  head_coach: "text-red-700",
  coach: "text-orange-700",
  player: "text-gray-700",
};
