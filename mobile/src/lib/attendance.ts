import { supabase } from "./supabase";

// 웹의 public.attendance_status enum 과 동일하다.
export type AttendanceStatus = "attending" | "absent" | "undecided";

export const ATTENDANCE_LABEL: Record<AttendanceStatus, string> = {
  attending: "참석",
  absent: "불참",
  undecided: "미정",
};

export type AttendanceRow = {
  player_id: string;
  status: AttendanceStatus;
  name: string;
};

/** 경기의 출석 현황 — 이름까지 붙여서. */
export async function getAttendances(matchId: string): Promise<AttendanceRow[]> {
  const { data, error } = await supabase
    .from("match_attendances")
    .select("player_id, status, player:profiles(name)")
    .eq("match_id", matchId);

  if (error) throw error;

  return ((data ?? []) as unknown as {
    player_id: string;
    status: AttendanceStatus;
    player: { name: string } | null;
  }[]).map((r) => ({
    player_id: r.player_id,
    status: r.status,
    name: r.player?.name ?? "?",
  }));
}

/**
 * 내 출석 상태를 바꾼다. 웹(setAttendance)과 같은 토글 의미:
 * 이미 같은 값이면 행을 지워 "미투표"로 되돌린다.
 *
 * RLS(ma_insert_self / ma_update_self / ma_delete_self)가 player_id = auth.uid()
 * 를 강제하므로 남의 출석은 건드릴 수 없다. 서버 액션 없이 직접 호출해도 안전하다.
 *
 * @returns 반영된 상태. 취소했으면 null.
 */
export async function toggleMyAttendance(
  matchId: string,
  status: Exclude<AttendanceStatus, "undecided">,
): Promise<AttendanceStatus | null> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("로그인이 필요합니다.");

  const { data: existing } = await supabase
    .from("match_attendances")
    .select("status")
    .eq("match_id", matchId)
    .eq("player_id", auth.user.id)
    .maybeSingle();

  if (existing?.status === status) {
    const { error } = await supabase
      .from("match_attendances")
      .delete()
      .eq("match_id", matchId)
      .eq("player_id", auth.user.id);
    if (error) throw error;
    return null;
  }

  const { error } = await supabase.from("match_attendances").upsert(
    {
      match_id: matchId,
      player_id: auth.user.id,
      status,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "match_id,player_id" },
  );
  if (error) throw error;
  return status;
}
