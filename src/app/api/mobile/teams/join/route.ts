import { NextResponse } from "next/server";

import { jsonError, requireUser } from "@/lib/api/auth";
import { notifyTeamJoinRequest } from "@/lib/push/triggers";

/**
 * 팀 가입 신청.
 *
 *   POST /api/mobile/teams/join
 *   Authorization: Bearer <supabase access token>
 *   { "teamId": "<uuid>" }
 *
 * 신청 자체(team_members insert, status='pending')는 RLS 로 가능하지만,
 * 그 팀 회장·감독에게 알림을 보내는 것은 service_role 이 필요하다.
 * 둘을 한 곳에서 처리해 "신청은 됐는데 알림은 안 감" 을 피한다.
 *
 * insert 는 **사용자 토큰**으로 한다. RLS 가 남의 이름으로 신청하는 것을 막는다.
 */
export async function POST(request: Request) {
  const result = await requireUser(request);
  if ("error" in result) return result.error;
  const { auth } = result;

  let teamId: string;
  try {
    const body = (await request.json()) as { teamId?: unknown };
    if (typeof body.teamId !== "string" || !body.teamId) {
      return jsonError(400, "teamId 가 필요합니다");
    }
    teamId = body.teamId;
  } catch {
    return jsonError(400, "요청 본문이 올바르지 않습니다");
  }

  // 승인된(active) 팀에만 신청할 수 있다. 심사 중인 팀은 대상이 아니다.
  const { data: team } = await auth.supabase
    .from("teams")
    .select("id, name, status")
    .eq("id", teamId)
    .maybeSingle();

  if (!team) return jsonError(404, "팀을 찾을 수 없습니다");
  if ((team as { status: string }).status !== "active") {
    return jsonError(400, "아직 승인되지 않은 팀입니다");
  }

  // 웹 requestJoinTeam 과 같은 중복 판정.
  const { data: existing } = await auth.supabase
    .from("team_members")
    .select("status")
    .eq("team_id", teamId)
    .eq("user_id", auth.userId)
    .maybeSingle();

  const status = (existing as { status?: string } | null)?.status;
  if (status === "active") return jsonError(409, "이미 소속된 팀입니다");
  if (status === "pending") {
    return jsonError(409, "이미 가입 신청한 팀입니다 (승인 대기 중)");
  }

  const { error } = await auth.supabase.from("team_members").insert({
    team_id: teamId,
    user_id: auth.userId,
    status: "pending",
  });
  if (error) return jsonError(400, error.message);

  const { data: me } = await auth.supabase
    .from("profiles")
    .select("name")
    .eq("id", auth.userId)
    .maybeSingle();
  const applicantName = (me as { name?: string } | null)?.name ?? "새 회원";

  try {
    await notifyTeamJoinRequest(
      {
        title: "팀 가입 신청",
        body: `${applicantName} 님이 가입을 신청했어요`,
        url: "/admin/join-requests",
      },
      teamId,
    );
  } catch (e) {
    // 신청은 이미 저장됐다. 알림 실패로 신청을 되돌리지는 않는다 —
    // 회장이 관리 화면에서 목록으로 확인할 수 있다.
    console.error("[api] 가입 신청 알림 실패", e);
  }

  return NextResponse.json({ ok: true });
}
