import { NextResponse } from "next/server";

import { jsonError, requireUser } from "@/lib/api/auth";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 신규 가입 승인 — 회장 전용.
 *
 *   GET  /api/mobile/admin/signups
 *   POST /api/mobile/admin/signups   { newId, oldId? }
 *
 * ── 왜 목록을 service_role 로 읽는가 ──────────────────────────
 * profiles_select_authenticated 는 `id = auth.uid() or shares_team_with(id)`
 * 다(0051). shares_team_with 는 양쪽 모두 status='active' 여야 참이므로,
 * **승인 대기자는 아직 어떤 팀에도 active 가 아니라 회장에게 보이지 않는다.**
 * 사용자 토큰으로 조회하면 목록이 늘 비어 있다.
 *
 * 그래서 목록만 service_role 로 읽고, 권한은 이 핸들러가 직접 검사한다.
 *
 * ── 승인은 RPC 가 한다 ────────────────────────────────────────
 * approve_and_merge_profile 은 security definer 이고 내부에서
 * "회장만" 을 검사한다(0044). 사용자 토큰으로 호출해야 auth.uid() 가
 * 신청 처리자를 가리키므로, 여기서는 service_role 을 쓰지 않는다.
 */
async function isPresident(userId: string): Promise<boolean> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("profiles")
    .select("title, deleted_at")
    .eq("id", userId)
    .maybeSingle();
  const row = data as { title?: string; deleted_at?: string | null } | null;
  return !!row && row.deleted_at == null && row.title === "president";
}

export async function GET(request: Request) {
  const result = await requireUser(request);
  if ("error" in result) return result.error;
  const { auth } = result;

  if (!(await isPresident(auth.userId))) {
    return jsonError(403, "회장만 처리할 수 있습니다");
  }

  const admin = createAdminClient();

  const { data: pending, error } = await admin
    .from("profiles")
    .select("id, name, jersey_number, joined_at")
    .is("approved_at", null)
    .is("deleted_at", null)
    .neq("id", auth.userId)
    .order("joined_at", { ascending: true });

  if (error) return jsonError(400, error.message);

  // 같은 이름의 soft-deleted 프로필 = 이관 가능한 옛 기록 후보.
  const { data: archived } = await admin
    .from("profiles")
    .select("id, name, jersey_number, deleted_at")
    .not("deleted_at", "is", null);

  const candidates = (archived ?? []) as {
    id: string;
    name: string;
    jersey_number: number | null;
  }[];

  const signups = ((pending ?? []) as {
    id: string;
    name: string;
    jersey_number: number | null;
    joined_at: string;
  }[]).map((p) => ({
    ...p,
    // 이름이 같은 옛 기록을 후보로 제시한다. 최종 선택은 회장이 한다.
    mergeCandidates: candidates
      .filter((c) => c.name === p.name)
      .map((c) => ({ id: c.id, name: c.name, jerseyNumber: c.jersey_number })),
  }));

  return NextResponse.json({ ok: true, signups });
}

export async function POST(request: Request) {
  const result = await requireUser(request);
  if ("error" in result) return result.error;
  const { auth } = result;

  let newId: string;
  let oldId: string | null;
  try {
    const body = (await request.json()) as { newId?: unknown; oldId?: unknown };
    if (typeof body.newId !== "string" || !body.newId) {
      return jsonError(400, "newId 가 필요합니다");
    }
    newId = body.newId;
    oldId = typeof body.oldId === "string" && body.oldId ? body.oldId : null;
  } catch {
    return jsonError(400, "요청 본문이 올바르지 않습니다");
  }

  // 사용자 토큰으로 호출한다 — RPC 안에서 auth.uid() 로 회장 여부를 본다.
  const { error } = await auth.supabase.rpc("approve_and_merge_profile", {
    p_new_id: newId,
    p_old_id: oldId,
  });
  if (error) return jsonError(400, error.message);

  // 웹 approveSignup 과 같이, 이 가입자의 팀 가입 신청도 함께 승인한다.
  // RLS(team_members update)가 "내가 매니저인 팀" 으로 제한한다.
  await auth.supabase
    .from("team_members")
    .update({ status: "active" })
    .eq("user_id", newId)
    .eq("status", "pending");

  return NextResponse.json({ ok: true });
}
