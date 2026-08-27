import { NextResponse } from "next/server";

import { isTeamStaff, jsonError, requireUser } from "@/lib/api/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyNewMatch } from "@/lib/push/triggers";

/**
 * 앱에서 경기를 만든 뒤 호출하는 알림 엔드포인트.
 *
 * 웹 createMatch 는 저장과 알림을 한 액션에서 처리하지만, 앱은 저장을
 * Supabase 직접 호출로 하므로(RLS 가 스태프를 강제) 알림만 여기로 온다.
 * 알림 발송은 남의 구독을 읽고 남의 알림함에 쓰기 때문에 service_role 이 필요하다.
 *
 *   POST /api/mobile/matches/<id>/notify
 *   Authorization: Bearer <supabase access token>
 *
 * 검증 순서:
 *   1) 토큰으로 신원 확인
 *   2) 사용자 토큰으로 경기 조회 — RLS 가 남의 팀 경기를 걸러낸다
 *   3) 그 팀 스태프인지 확인
 *   4) 이미 알림을 보낸 경기면 중복 발송하지 않는다
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const result = await requireUser(request);
  if ("error" in result) return result.error;
  const { auth } = result;

  // 사용자 토큰으로 읽는다. 남의 팀 경기라면 여기서 null 이 된다.
  const { data: match } = await auth.supabase
    .from("matches")
    .select("id, team_id, opponent, match_date, location")
    .eq("id", id)
    .maybeSingle();

  if (!match) return jsonError(404, "경기를 찾을 수 없습니다");

  const m = match as {
    id: string;
    team_id: string;
    opponent: string;
    match_date: string;
    location: string | null;
  };

  if (!(await isTeamStaff(auth, m.team_id))) {
    return jsonError(403, "권한이 없습니다");
  }

  // 중복 발송 방지. 같은 경기로 이미 알림이 나갔으면 조용히 끝낸다.
  // 앱이 재시도하거나 악의적으로 반복 호출해도 회원들에게 여러 번 가지 않는다.
  const admin = createAdminClient();
  const { count } = await admin
    .from("notifications")
    .select("*", { count: "exact", head: true })
    .eq("type", "match_schedule")
    .eq("url", `/matches/${m.id}`);

  if ((count ?? 0) > 0) {
    return NextResponse.json({ ok: true, skipped: "already_notified" });
  }

  const dateLabel = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "long",
    day: "numeric",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(m.match_date));

  const isIntra = m.opponent === "자체전";

  try {
    await notifyNewMatch(
      {
        title: isIntra ? "새 자체전 일정" : "새 경기 일정",
        body:
          `${isIntra ? "자체전" : `vs ${m.opponent}`} · ${dateLabel}` +
          (m.location ? ` · ${m.location}` : ""),
        url: `/matches/${m.id}`,
      },
      auth.userId,
      m.team_id,
    );
  } catch (e) {
    console.error("[api] 경기 알림 실패", e);
    return jsonError(500, "알림 발송에 실패했습니다");
  }

  return NextResponse.json({ ok: true });
}
