import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type TeamStatus = "active" | "inactive";

export type TeamAccess = {
  teamId: string | null;
  teamName: string;
  status: TeamStatus;
  /** 앱 관리자(profiles.is_admin) — 비활성 팀도 수정 가능 */
  isAdmin: boolean;
  /** 현재 사용자가 팀 데이터를 수정할 수 있는가 (활성 팀이거나 앱 관리자) */
  canWrite: boolean;
};

/** DB 잠금 트리거(0060)가 내는 메시지와 동일하게 유지할 것. */
export const TEAM_LOCKED_MESSAGE = "비활성화된 팀은 수정할 수 없습니다";

export const TEAM_STATUS_LABEL: Record<TeamStatus, string> = {
  active: "활성",
  inactive: "비활성",
};

/**
 * 팀 상태 + 현재 사용자의 쓰기 가능 여부. 요청당 1회만 조회(cache).
 *
 * 실제 잠금은 DB(0060 의 트리거·정책)가 강제한다. 이 값은 화면에서 쓰기 UI 를
 * 숨기고, service_role 로 RLS 를 우회하는 서버 코드를 막는 데 쓴다.
 *
 * 마이그레이션 0060 미적용 환경(teams 테이블/is_admin 컬럼 없음)에서는
 * 조회가 실패하므로 "활성 팀" 으로 취급한다.
 */
export const getTeamAccess = cache(async (): Promise<TeamAccess> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: team }, { data: me }] = await Promise.all([
    supabase
      .from("teams")
      .select("id, name, status")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
    user
      ? supabase
          .from("profiles")
          .select("is_admin")
          .eq("id", user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const status: TeamStatus = team?.status === "inactive" ? "inactive" : "active";
  const isAdmin = !!(me as { is_admin?: boolean | null } | null)?.is_admin;

  return {
    teamId: (team?.id as string | undefined) ?? null,
    teamName: (team?.name as string | undefined) ?? "SUAZA FC",
    status,
    isAdmin,
    canWrite: status === "active" || isAdmin,
  };
});

/** 쓰기 가능하면 null, 잠겨 있으면 안내 메시지. 서버 액션 가드용. */
export async function teamLockError(): Promise<string | null> {
  const { canWrite } = await getTeamAccess();
  return canWrite ? null : TEAM_LOCKED_MESSAGE;
}

/**
 * 알림·푸시 같은 부수효과 지점용. 요청 컨텍스트 밖(쿠키 접근 불가)에서 호출돼
 * 판정에 실패하면 기존 동작을 유지하도록 true 를 반환한다.
 */
export async function canWriteOrDefault(): Promise<boolean> {
  try {
    return (await getTeamAccess()).canWrite;
  } catch {
    return true;
  }
}
