import { NextResponse } from "next/server";

import { isTeamStaff, jsonError, requireUser } from "@/lib/api/auth";
import { approveJoinRequest, rejectJoinRequest } from "@/lib/teams/admin-actions";

/**
 * 팀 가입 신청 목록 / 승인 / 거절.
 *
 *   GET  /api/mobile/teams/<teamId>/join-requests
 *   POST /api/mobile/teams/<teamId>/join-requests
 *        { "userId": "<uuid>", "action": "approve" | "reject" }
 *
 * 승인은 team_members.status 를 바꾸고 profiles.approved_at 도 푼다.
 * 남의 행을 고치는 일이라 service_role 이 필요하다(C 갈래).
 *
 * 권한은 여기서 두 번 본다.
 *   1) isTeamStaff — 사용자 토큰으로 판정(RLS 적용)
 *   2) approveJoinRequest 내부의 requireTeamManager
 * 웹 액션이 이미 검사하지만, 이 경로로도 들어오므로 앞단에서 먼저 거른다.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: teamId } = await params;

  const result = await requireUser(request);
  if ("error" in result) return result.error;
  const { auth } = result;

  if (!(await isTeamStaff(auth, teamId))) {
    return jsonError(403, "권한이 없습니다");
  }

  // 사용자 토큰으로 읽는다. RLS 가 팀 스코프를 함께 건다.
  const { data, error } = await auth.supabase
    .from("team_members")
    .select("user_id, joined_at, profile:profiles(name, jersey_number, positions)")
    .eq("team_id", teamId)
    .eq("status", "pending")
    .order("joined_at", { ascending: true });

  if (error) return jsonError(400, error.message);

  const rows = ((data ?? []) as unknown as {
    user_id: string;
    joined_at: string;
    profile:
      | { name: string; jersey_number: number | null; positions: string[] | null }
      | { name: string; jersey_number: number | null; positions: string[] | null }[]
      | null;
  }[]).map((r) => {
    const p = Array.isArray(r.profile) ? r.profile[0] : r.profile;
    return {
      userId: r.user_id,
      joinedAt: r.joined_at,
      name: p?.name ?? "?",
      jerseyNumber: p?.jersey_number ?? null,
      positions: p?.positions ?? null,
    };
  });

  return NextResponse.json({ ok: true, requests: rows });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: teamId } = await params;

  const result = await requireUser(request);
  if ("error" in result) return result.error;
  const { auth } = result;

  if (!(await isTeamStaff(auth, teamId))) {
    return jsonError(403, "권한이 없습니다");
  }

  let userId: string;
  let action: "approve" | "reject";
  try {
    const body = (await request.json()) as { userId?: unknown; action?: unknown };
    if (typeof body.userId !== "string" || !body.userId) {
      return jsonError(400, "userId 가 필요합니다");
    }
    if (body.action !== "approve" && body.action !== "reject") {
      return jsonError(400, "action 은 approve 또는 reject 여야 합니다");
    }
    userId = body.userId;
    action = body.action;
  } catch {
    return jsonError(400, "요청 본문이 올바르지 않습니다");
  }

  // 웹 액션을 그대로 쓴다. 승인/거절 절차와 알림이 한 곳에만 있게 유지한다.
  const res =
    action === "approve"
      ? await approveJoinRequest(teamId, userId, auth.userId)
      : await rejectJoinRequest(teamId, userId, auth.userId);

  if (!res.ok) return jsonError(400, res.error ?? "처리하지 못했습니다");
  return NextResponse.json({ ok: true });
}
