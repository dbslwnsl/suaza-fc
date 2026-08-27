import { NextResponse } from "next/server";

import { jsonError, requireUser } from "@/lib/api/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { deleteTeam, removeTeamMember } from "@/lib/teams/platform-actions";

/**
 * 팀 상세 / 멤버 관리 — 플랫폼 관리자 전용.
 *
 *   GET  /api/mobile/admin/teams/<id>   팀 정보 + 멤버 목록
 *   POST /api/mobile/admin/teams/<id>
 *        { action: "removeMember", userId }  또는  { action: "deleteTeam" }
 *
 * 남의 팀 멤버를 빼거나 팀을 지우는 일이라 service_role 이 필요하다.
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

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: teamId } = await params;

  const result = await requireUser(request);
  if ("error" in result) return result.error;
  const { auth } = result;

  if (!(await requirePlatformAdmin(auth.userId))) {
    return jsonError(403, "권한이 없습니다");
  }

  const admin = createAdminClient();

  const { data: team } = await admin
    .from("teams")
    .select("id, name, slug, status, region, description, invite_code, created_at")
    .eq("id", teamId)
    .maybeSingle();

  if (!team) return jsonError(404, "팀을 찾을 수 없습니다");

  const { data: members } = await admin
    .from("team_members")
    .select("user_id, role, title, status, joined_at, profile:profiles(name, jersey_number)")
    .eq("team_id", teamId)
    .order("joined_at", { ascending: true });

  const rows = ((members ?? []) as unknown as {
    user_id: string;
    role: string;
    title: string;
    status: string;
    joined_at: string;
    profile:
      | { name: string; jersey_number: number | null }
      | { name: string; jersey_number: number | null }[]
      | null;
  }[]).map((m) => {
    const p = Array.isArray(m.profile) ? m.profile[0] : m.profile;
    return {
      userId: m.user_id,
      name: p?.name ?? "?",
      jerseyNumber: p?.jersey_number ?? null,
      role: m.role,
      title: m.title,
      status: m.status,
      joinedAt: m.joined_at,
    };
  });

  return NextResponse.json({ ok: true, team, members: rows });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: teamId } = await params;

  const result = await requireUser(request);
  if ("error" in result) return result.error;
  const { auth } = result;

  if (!(await requirePlatformAdmin(auth.userId))) {
    return jsonError(403, "권한이 없습니다");
  }

  let body: { action?: unknown; userId?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonError(400, "요청 본문이 올바르지 않습니다");
  }

  if (body.action === "deleteTeam") {
    const res = await deleteTeam(teamId, auth.userId);
    if (!res.ok) return jsonError(400, res.error ?? "삭제하지 못했습니다");
    return NextResponse.json({ ok: true });
  }

  if (body.action === "removeMember") {
    if (typeof body.userId !== "string" || !body.userId) {
      return jsonError(400, "userId 가 필요합니다");
    }
    const res = await removeTeamMember(teamId, body.userId, auth.userId);
    if (!res.ok) return jsonError(400, res.error ?? "처리하지 못했습니다");
    return NextResponse.json({ ok: true });
  }

  return jsonError(400, "action 이 올바르지 않습니다");
}
