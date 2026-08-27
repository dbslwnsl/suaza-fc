import { NextResponse } from "next/server";

import { jsonError, requireUser } from "@/lib/api/auth";
import { notifyTeamCreateRequest } from "@/lib/push/triggers";

/**
 * 팀 생성 신청.
 *
 *   POST /api/mobile/teams/create
 *   { "name": "...", "region": "...", "description": "..." }
 *
 * 팀은 create_team_with_owner RPC 가 만든다(security definer, 0054).
 * 만들어진 팀은 status='pending' 이라 승인 전까지 목록에 뜨지 않는다.
 *
 * RPC 는 사용자 토큰으로 호출한다 — 함수 안에서 auth.uid() 로 신청자를 잡아
 * 회장으로 등록하기 때문이다. service_role 로 부르면 신청자를 알 수 없다.
 *
 * 플랫폼 관리자 알림만 service_role 이 필요하다.
 */
export async function POST(request: Request) {
  const result = await requireUser(request);
  if ("error" in result) return result.error;
  const { auth } = result;

  let name: string;
  let region: string;
  let description: string;
  try {
    const body = (await request.json()) as Record<string, unknown>;
    name = typeof body.name === "string" ? body.name.trim() : "";
    region = typeof body.region === "string" ? body.region.trim() : "";
    description = typeof body.description === "string" ? body.description.trim() : "";
  } catch {
    return jsonError(400, "요청 본문이 올바르지 않습니다");
  }

  // 웹 createTeam 과 같은 검증.
  if (!name) return jsonError(400, "팀 이름을 입력해 주세요");
  if (name.length > 20) return jsonError(400, "팀 이름은 20자 이내로 입력해 주세요");
  if (region.length > 30) return jsonError(400, "활동 지역은 30자 이내로 입력해 주세요");
  if (description.length > 100) {
    return jsonError(400, "팀 소개는 100자 이내로 입력해 주세요");
  }

  // slug 는 이름에서 만든다. 한글이 그대로 들어가지 않게 영숫자만 남기고,
  // 비면 무작위 문자열로 대체한다. unique 라 충돌하면 RPC 가 에러를 낸다.
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const slug =
    (base || "team") + "-" + Math.random().toString(36).slice(2, 8);

  const { data: teamId, error } = await auth.supabase.rpc(
    "create_team_with_owner",
    {
      p_name: name,
      p_slug: slug,
      p_region: region || null,
      p_description: description || null,
    },
  );

  if (error) return jsonError(400, error.message);

  try {
    await notifyTeamCreateRequest({
      title: "팀 생성 신청",
      body: `${name} 팀 생성이 신청되었습니다`,
      url: "/admin/teams",
    });
  } catch (e) {
    // 팀은 이미 만들어졌다. 알림 실패로 되돌리지 않는다 —
    // 관리자가 팀 관리 화면에서 목록으로 확인할 수 있다.
    console.error("[api] 팀 생성 알림 실패", e);
  }

  return NextResponse.json({ ok: true, teamId });
}
