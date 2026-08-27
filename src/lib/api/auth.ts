import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

// ============================================================
// 모바일 앱용 Route Handler 인증
//
// 웹은 쿠키 세션을 쓰지만 앱은 쿠키가 없다. Supabase 액세스 토큰을
// Authorization: Bearer 로 보낸다.
//
// 원칙:
//   1) 신원은 반드시 서버에서 확인한다. 클라이언트가 보낸 user_id 는 믿지 않는다.
//   2) 권한 판정은 **사용자 토큰으로** 한다(RLS 적용). service_role 로 판정하면
//      RLS 를 우회해 버려서 검사 자체가 무의미해진다.
//   3) service_role 은 판정이 끝난 뒤, 실제 특권 작업에만 쓴다.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export function jsonError(status: number, message: string) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

function bearer(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  if (!header.toLowerCase().startsWith("bearer ")) return null;
  const token = header.slice(7).trim();
  return token || null;
}

/** 사용자 토큰이 붙은 클라이언트 — RLS 가 그대로 적용된다. */
export function userClient(token: string) {
  if (!url || !anonKey) throw new Error("Supabase 환경변수가 없습니다.");
  return createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type Authed = {
  userId: string;
  token: string;
  /** RLS 가 적용되는 클라이언트. 권한 판정과 일반 읽기/쓰기에 쓴다. */
  supabase: ReturnType<typeof userClient>;
};

/**
 * Bearer 토큰을 검증하고 사용자를 확인한다.
 * 실패하면 NextResponse 를 돌려주므로 호출부에서 그대로 반환하면 된다.
 */
export async function requireUser(
  request: Request,
): Promise<{ auth: Authed } | { error: NextResponse }> {
  if (!url || !anonKey) {
    return { error: jsonError(500, "서버 설정 오류") };
  }

  const token = bearer(request);
  if (!token) return { error: jsonError(401, "인증이 필요합니다") };

  // getUser(token) 은 Supabase Auth 에 토큰을 검증시킨다.
  // 로컬에서 디코드만 하면 위조를 걸러내지 못한다.
  const anon = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await anon.auth.getUser(token);
  if (error || !data.user) {
    return { error: jsonError(401, "세션이 유효하지 않습니다") };
  }

  return {
    auth: { userId: data.user.id, token, supabase: userClient(token) },
  };
}

/**
 * 그 팀의 스태프(회장·감독·코치)인지 확인한다.
 * 사용자 토큰으로 조회하므로 RLS 가 함께 걸린다.
 */
export async function isTeamStaff(
  auth: Authed,
  teamId: string,
): Promise<boolean> {
  const { data } = await auth.supabase
    .from("team_members")
    .select("role, title")
    .eq("team_id", teamId)
    .eq("user_id", auth.userId)
    .eq("status", "active")
    .maybeSingle();

  if (!data) return false;
  const row = data as { role: string; title: string };
  return (
    row.role === "manager" ||
    row.title === "president" ||
    row.title === "head_coach" ||
    row.title === "coach"
  );
}
