import { createClient } from "@/lib/supabase/server";
import { getTeamAccess, TEAM_STATUS_LABEL } from "@/lib/team/access";
import TeamStatusButton from "./team-status-button";

// 팀 상태 — 모든 회원이 열람, 변경은 앱 관리자(profiles.is_admin)만.
export default async function TeamSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string }>;
}) {
  const { error, message } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const access = await getTeamAccess();
  const inactive = access.status === "inactive";

  return (
    <main className="flex-1 bg-white sm:bg-suaza-bg px-6 sm:px-8 py-8 sm:py-12">
      <div className="max-w-[600px] mx-auto bg-white sm:rounded-2xl sm:p-12 sm:shadow-[0_8px_32px_0_rgba(0,0,0,0.06)] flex flex-col gap-6">
        <header>
          <h1 className="text-2xl sm:text-[28px] font-bold text-suaza-ink">
            팀 상태
          </h1>
        </header>

        {message && (
          <p className="-mt-2 p-3 bg-green-50 text-green-700 rounded-lg text-sm">
            {message}
          </p>
        )}
        {error && (
          <p className="-mt-2 p-3 bg-red-50 text-red-700 rounded-lg text-sm">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3">
          <span className="min-w-0 truncate text-lg font-bold text-suaza-ink">
            {access.teamName}
          </span>
          <span
            className={`shrink-0 text-xs font-bold px-2.5 py-1 rounded-full ${
              inactive
                ? "bg-gray-200 text-gray-600"
                : "bg-green-50 text-green-700"
            }`}
          >
            {TEAM_STATUS_LABEL[access.status]}
          </span>
        </div>

        <p className="text-sm text-suaza-ink-muted -mt-3">
          {inactive
            ? "활동이 종료된 팀입니다. 경기·기록·게시판 등 모든 내용은 그대로 열람할 수 있지만, 새로 작성하거나 수정할 수는 없습니다."
            : "활동 중인 팀입니다. 팀을 비활성화하면 관리자를 제외한 모든 회원에게 읽기 전용으로 바뀌고, 신규 가입도 닫힙니다."}
        </p>

        {access.isAdmin ? (
          <TeamStatusButton current={access.status} teamName={access.teamName} />
        ) : (
          <p className="text-xs text-suaza-ink-faint">
            팀 상태는 관리자만 변경할 수 있습니다.
          </p>
        )}
      </div>
    </main>
  );
}
