"use client";

import { useTransition } from "react";
import { setTeamStatus } from "@/lib/team/actions";
import type { TeamStatus } from "@/lib/team/access";

// 팀 상태 전환 버튼 — 앱 관리자에게만 렌더된다. 실수 방지를 위해 확인창을 거친다.
export default function TeamStatusButton({
  current,
  teamName,
}: {
  current: TeamStatus;
  teamName: string;
}) {
  const [pending, startTransition] = useTransition();
  const next: TeamStatus = current === "active" ? "inactive" : "active";

  const onClick = () => {
    const ok = window.confirm(
      next === "inactive"
        ? `${teamName} 팀을 비활성화할까요?\n관리자를 제외한 모든 회원은 기록을 열람만 할 수 있게 됩니다.`
        : `${teamName} 팀을 다시 활성화할까요?\n모든 회원이 다시 수정할 수 있게 됩니다.`,
    );
    if (!ok) return;
    startTransition(() => setTeamStatus(next));
  };

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending}
      className={`h-[48px] rounded-lg text-base font-medium transition disabled:opacity-50 ${
        next === "inactive"
          ? "border border-red-300 text-red-600 hover:bg-red-50"
          : "bg-suaza-button text-white hover:opacity-90"
      }`}
    >
      {pending
        ? "변경 중..."
        : next === "inactive"
          ? "팀 비활성화"
          : "팀 다시 활성화"}
    </button>
  );
}
