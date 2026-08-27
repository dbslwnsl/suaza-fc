import { NextResponse } from "next/server";

import { jsonError, requireUser } from "@/lib/api/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { approveTeam, rejectTeam } from "@/lib/teams/platform-actions";

/**
 * 플랫폼 팀 관리 — 플랫폼 관리자 전용.
 *
 *   GET  /api/mobile/admin/teams          팀 목록 (pending 우선)
 *   POST /api/mobile/admin/teams          { teamId, action: "approve" | "reject" }
 *
 * 승인/거절은 남의 팀과 프로필을 고치므로 service_role 이 필요하다.
 *
 * 권한 판정 주의:
 * is_platform_admin 은 profiles 컬럼이라 사용자 토큰으로 읽을 수 있다.
 * 하지만 그 값 자체가 판정 근거이므로, 클라이언트가 보낸 값이 아니라
 * **서버가 DB 에서 직접 읽은 값**을 쓴다.
 */
async function requirePlatformAdmin(userId: string): Promise<boolean> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("profiles")
    .select("is_platform_admin")
    .eq("id", userId)
    .maybeSingle();
  return (data as { is_platform_admin?: boolean } | null)?.is_platform_admin === true;
}

export async function GET(request: Request) {
  const result = await requireUser(request);
  if ("error" in result) return result.error;
  const { auth } = result;

  if (!(await requirePlatformAdmin(auth.userId))) {
    return jsonError(403, "권한이 없습니다");
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("teams")
    .select("id, name, slug, status, region, description, created_at")
    .order("created_at", { ascending: false });

  if (error) return jsonError(400, error.message);

  const teams = (data ?? []) as {
    id: string;
    name: string;
    slug: string;
    status: string;
    region: string | null;
    description: string | null;
    created_at: string;
  }[];

  // 각 팀의 활성 멤버 수도 함께 준다 — 목록에서 규모를 보려면 필요하다.
  const counts: Record<string, number> = {};
  const { data: members } = await admin
    .from("team_members")
    .select("team_id")
    .eq("status", "active");
  for (const m of (members ?? []) as { team_id: string }[]) {
    counts[m.team_id] = (counts[m.team_id] ?? 0) + 1;
  }

  // 승인 대기를 먼저 보여준다.
  const sorted = [...teams].sort((a, b) => {
    if (a.status === b.status) return 0;
    return a.status === "pending" ? -1 : 1;
  });

  return NextResponse.json({
    ok: true,
    teams: sorted.map((t) => ({ ...t, memberCount: counts[t.id] ?? 0 })),
  });
}

export async function POST(request: Request) {
  const result = await requireUser(request);
  if ("error" in result) return result.error;
  const { auth } = result;

  if (!(await requirePlatformAdmin(auth.userId))) {
    return jsonError(403, "권한이 없습니다");
  }

  let teamId: string;
  let action: "approve" | "reject";
  try {
    const body = (await request.json()) as { teamId?: unknown; action?: unknown };
    if (typeof body.teamId !== "string" || !body.teamId) {
      return jsonError(400, "teamId 가 필요합니다");
    }
    if (body.action !== "approve" && body.action !== "reject") {
      return jsonError(400, "action 은 approve 또는 reject 여야 합니다");
    }
    teamId = body.teamId;
    action = body.action;
  } catch {
    return jsonError(400, "요청 본문이 올바르지 않습니다");
  }

  // 웹 액션을 그대로 쓴다. 승인 절차와 알림이 한 곳에만 있게 유지한다.
  const res =
    action === "approve" ? await approveTeam(teamId, auth.userId) : await rejectTeam(teamId, auth.userId);

  if (!res.ok) return jsonError(400, res.error ?? "처리하지 못했습니다");
  return NextResponse.json({ ok: true });
}
