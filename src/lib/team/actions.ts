"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getTeamAccess, type TeamStatus } from "./access";

/** 팀 상태 변경 — 앱 관리자 전용 (DB 의 teams_update_admin 정책이 최종 강제). */
export async function setTeamStatus(next: TeamStatus) {
  if (next !== "active" && next !== "inactive") {
    redirect(`/settings/team?error=${encodeURIComponent("잘못된 상태입니다")}`);
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const access = await getTeamAccess();
  if (!access.isAdmin || !access.teamId) {
    redirect(
      `/settings/team?error=${encodeURIComponent("팀 상태는 관리자만 변경할 수 있습니다")}`,
    );
  }

  const { data, error } = await supabase
    .from("teams")
    .update({
      status: next,
      status_changed_at: new Date().toISOString(),
      status_changed_by: user.id,
    })
    .eq("id", access.teamId)
    .select("id");

  if (error || (data ?? []).length === 0) {
    redirect(
      `/settings/team?error=${encodeURIComponent(error?.message ?? "팀 상태를 변경하지 못했습니다")}`,
    );
  }

  revalidatePath("/", "layout");
  redirect(
    `/settings/team?message=${encodeURIComponent(
      next === "inactive" ? "팀을 비활성화했습니다" : "팀을 다시 활성화했습니다",
    )}`,
  );
}
