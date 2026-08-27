import { supabase } from "./supabase";

// ============================================================
// 서버 API 호출
//
// service_role 이 필요한 작업(알림 발송, 팀 가입 신청 등)은 앱에서 못 한다.
// 앱 바이너리는 누구나 뜯어보므로 그 키를 넣을 수 없다.
// 웹의 Route Handler(/api/mobile/**)를 거친다.
//
// 인증은 Supabase 액세스 토큰을 Authorization: Bearer 로 보낸다.
// 서버가 그 토큰을 Supabase Auth 에 검증시키고, 권한 판정도 서버가 한다.
// ============================================================

const BASE =
  process.env.EXPO_PUBLIC_API_BASE_URL?.replace(/\/+$/, "") ??
  "https://ourmatch.kr";

export type ApiResult<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string };

async function call<T>(
  path: string,
  init?: { method?: string; body?: unknown },
): Promise<ApiResult<T>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, error: "로그인이 필요합니다." };

  let res: Response;
  try {
    res = await fetch(BASE + path, {
      method: init?.method ?? "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
      },
      body: init?.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    return { ok: false, error: "서버에 연결하지 못했습니다." };
  }

  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    // 본문이 JSON 이 아니면 상태 코드만으로 판단한다.
  }

  if (!res.ok) {
    const msg =
      (json as { error?: string } | null)?.error ??
      `요청이 실패했습니다 (${res.status})`;
    return { ok: false, error: msg };
  }

  return { ok: true, data: json as T };
}

/**
 * 경기 등록 후 팀 전원에게 알림.
 * 서버가 스태프 여부를 다시 확인하고, 같은 경기로 이미 보냈으면 건너뛴다.
 */
export function notifyNewMatch(matchId: string) {
  return call<{ skipped?: string }>(`/api/mobile/matches/${matchId}/notify`);
}

/** 팀 가입 신청 — 신청 저장과 회장 알림을 서버가 함께 처리한다. */
export function requestJoinTeam(teamId: string) {
  return call(`/api/mobile/teams/join`, { body: { teamId } });
}

export type JoinRequest = {
  userId: string;
  joinedAt: string;
  name: string;
  jerseyNumber: number | null;
  positions: string[] | null;
};

/** 팀 가입 신청 목록 — 스태프만. 서버가 권한을 다시 확인한다. */
export function getJoinRequests(teamId: string) {
  return call<{ requests: JoinRequest[] }>(
    `/api/mobile/teams/${teamId}/join-requests`,
    { method: "GET" },
  );
}

/**
 * 가입 승인 / 거절.
 * 남의 team_members 와 profiles 를 고치므로 service_role 이 필요하다.
 * 서버가 웹과 같은 액션(approveJoinRequest / rejectJoinRequest)을 호출한다.
 */
export function decideJoinRequest(
  teamId: string,
  userId: string,
  action: "approve" | "reject",
) {
  return call(`/api/mobile/teams/${teamId}/join-requests`, {
    body: { userId, action },
  });
}
