"use client";

import {
  createContext,
  useContext,
  useMemo,
  useOptimistic,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  setAttendanceFor,
  setAttendingQuartersFor,
  setMyAttendingQuarters,
  setMyCondition,
  voteAttendance,
} from "@/lib/matches/actions";
import { quarterShortLabel } from "@/lib/matches/helpers";
import { POSITION_COLOR, type Position } from "@/lib/members/positions";
import AttendanceManagerBoard, {
  type Member,
} from "@/components/attendance-manager-board";

// 컨디션 1~5단계. 1=최상(빨강·12시) → 5=최하(파랑·6시).
const CONDITION_COLOR = [
  "#EF4444", // 1 빨강
  "#EAB308", // 2 노랑
  "#22C55E", // 3 초록 (기본)
  "#06B6D4", // 4 청록
  "#3B82F6", // 5 파랑
];
const CONDITION_DEG = [-90, -45, 0, 45, 90];
const CONDITION_LABEL = ["최상", "좋음", "보통", "나쁨", "최하"];

function ConditionChip({
  level,
  onCycle,
}: {
  /** 1~5 단계, 또는 null = 미설정(기본 보통=3 으로 표시). */
  level: number | null;
  onCycle: () => void;
}) {
  // 미설정(null)은 기본 "보통"(3)으로 표시한다.
  const lvl = level ?? 3;
  const idx = Math.min(5, Math.max(1, lvl)) - 1;
  const color = CONDITION_COLOR[idx];
  const deg = CONDITION_DEG[idx];
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onCycle();
      }}
      title={`컨디션 ${CONDITION_LABEL[idx]} (눌러서 변경)`}
      aria-label={`내 컨디션 ${lvl}단계 (눌러서 변경)`}
      className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border bg-white hover:scale-[1.02] active:scale-95 transition"
      style={{ borderColor: color, color }}
    >
      <span
        className="inline-flex items-center justify-center w-4 h-4 rounded-full"
        style={{ backgroundColor: `${color}26` }}
      >
        <svg
          width="10"
          height="10"
          viewBox="0 0 24 24"
          style={{ transform: `rotate(${deg}deg)` }}
        >
          <path
            d="M4 12 H17 M12 7 L18 12 L12 17"
            fill="none"
            stroke={color}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span>컨디션</span>
    </button>
  );
}

export type VotePlayer = {
  id: string;
  name: string;
  jersey_number?: number | null;
  // 주 포지션 목록(positions[0] = 주포지션) — 팀 편성 참석 리스트 분류에 사용
  positions?: string[] | null;
  // 컨디션 1~5 (null = 미설정)
  condition?: number | null;
  // 참석자만 의미. NULL = 전체 쿼터 참여, 배열 = 참여하는 쿼터 번호 집합(1-indexed)
  attending_quarters?: number[] | null;
  // 응답 시각 — 정렬 기준
  voted_at?: string | null;
  // 부상 여부 — 이름 옆 + 배지 표기 (미투표 시 기본 불참, 본인이 참석 표기하면 참석으로 표시)
  is_injured?: boolean | null;
  // 장기불참 여부 — 이름 옆 ― 배지 표기 (미투표 시 기본 불참, 참석 표기 시 참석으로 표시)
  on_leave?: boolean | null;
  // 시즌 카테고리 1위 — 이름 옆에 골드 딱지 표기
  isGoalKing?: boolean;
  isAssistKing?: boolean;
  isCleanSheetKing?: boolean;
  isRefereeKing?: boolean;
};

// 부상 표기용 빨강 + 배지 (명단 카드와 동일 디자인)
export function InjuryBadge() {
  return (
    <span
      className="shrink-0 inline-flex items-center justify-center w-3.5 h-3.5 rounded-[3px] bg-suaza-accent text-white align-middle"
      role="img"
      aria-label="부상"
      title="부상"
    >
      <svg viewBox="0 0 24 24" className="w-2 h-2" fill="currentColor" aria-hidden>
        <path d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z" />
      </svg>
    </span>
  );
}

// 장기불참 표기용 🚫 배지
export function OnLeaveBadge() {
  return (
    <span
      className="shrink-0 inline-flex items-center justify-center w-3.5 h-3.5 text-[12px] leading-none align-middle"
      role="img"
      aria-label="장기불참"
      title="장기불참"
    >
      🚫
    </span>
  );
}

type Groups = {
  attending: VotePlayer[];
  absent: VotePlayer[];
  undecided: VotePlayer[];
};

type Status = "attending" | "absent" | "undecided";

const OPTS: {
  value: Status;
  label: string;
  icon?: string;
  activeClass: string;
}[] = [
  {
    value: "attending",
    label: "참석",
    icon: "✓",
    activeClass: "bg-green-500 text-white border-green-500",
  },
  {
    value: "absent",
    label: "불참",
    activeClass: "bg-red-600 text-white border-red-600",
  },
  {
    value: "undecided",
    label: "미정",
    activeClass: "bg-gray-700 text-white border-gray-700",
  },
];

// 본인 투표와 매니저 드래그를 하나의 status 오버라이드로 통합한다.
// passthrough(EMPTY)는 모듈 상수로 둬야 useOptimistic 이 매 렌더 리셋·무한루프되지 않는다.
const EMPTY_OVERRIDES: ReadonlyMap<string, Status | null> = new Map();

type OverrideAction = { playerId: string; status: Status | null };

/**
 * 출석 낙관 상태 — 서버값(byStatus/nonVoters)을 base 로 두고, 변경분만
 * playerId→status 오버라이드 맵으로 관리한다. 본인 투표(vote)와 매니저 드래그(drag)가
 * 동일한 경로(addOverride)를 쓰므로, 칩과 상단 통계가 한 번의 렌더로 함께 갱신된다.
 * 본인 참여 쿼터(myQuarters)는 표시용으로만 별도 낙관 관리.
 */
function useOptimisticVote(
  matchId: string,
  myStatus: string | null,
  myAttendingQuarters: number[] | null,
  me: VotePlayer | null,
  byStatus: Groups,
  nonVoters: VotePlayer[],
) {
  const [overrides, addOverride] = useOptimistic<
    ReadonlyMap<string, Status | null>,
    OverrideAction
  >(EMPTY_OVERRIDES, (prev, action) => {
    const next = new Map(prev);
    next.set(action.playerId, action.status);
    return next;
  });
  const [myQuarters, setMyQuarters] = useOptimistic<number[] | null>(
    myAttendingQuarters,
  );
  const [, startTransition] = useTransition();

  const myId = me?.id ?? null;
  const optimisticStatus: Status | null =
    myId && overrides.has(myId)
      ? overrides.get(myId) ?? null
      : (myStatus as Status | null);

  // 부상/장기불참 자기 자신 — 투표 시 "상태 해제 후 투표" 확인이 필요한지.
  const [pendingVote, setPendingVote] = useState<Status | null>(null);
  const [statusResolved, setStatusResolved] = useState(false);
  const statusBlockKind: "injured" | "on_leave" | null = statusResolved
    ? null
    : me?.is_injured
      ? "injured"
      : me?.on_leave
        ? "on_leave"
        : null;

  const performVote = (value: Status) => {
    if (!myId) return;
    // 토글: 이미 선택된 항목을 다시 누르면 미투표(null)
    const next: Status | null = optimisticStatus === value ? null : value;
    startTransition(async () => {
      addOverride({ playerId: myId, status: next });
      setMyQuarters(null);
      await voteAttendance(matchId, value);
    });
  };

  const vote = (value: Status) => {
    if (!myId) return;
    // 부상/장기불참 상태에서 '참석'으로 바꿀 때만 안내 팝업.
    // (불참/미정은 자동 불참과 어긋나지 않으므로 바로 반영)
    if (statusBlockKind && value === "attending") {
      setPendingVote(value);
      return;
    }
    performVote(value);
  };

  // 확인 팝업에서 "참석으로 표기" 선택 — 부상 상태는 그대로 두고(프로필에서만 변경)
  // 참석만 표기한다.
  const confirmStatusChange = () => {
    const value = pendingVote;
    setPendingVote(null);
    setStatusResolved(true);
    if (value) performVote(value);
  };
  const cancelStatusChange = () => setPendingVote(null);

  const setAttendingQuarters = (quarters: number[] | null) => {
    if (!myId || optimisticStatus !== "attending") return;
    // 모든 쿼터 해제(빈 배열) → 출석 취소(미투표)
    const emptied = Array.isArray(quarters) && quarters.length === 0;
    startTransition(async () => {
      if (emptied) {
        addOverride({ playerId: myId, status: null });
        setMyQuarters(null);
      } else {
        addOverride({ playerId: myId, status: "attending" });
        setMyQuarters(quarters);
      }
      await setMyAttendingQuarters(matchId, quarters);
    });
  };

  // 매니저 드래그 — 임의 선수의 status 변경. 본인 투표와 동일한 낙관 경로를 탄다.
  const drag = (playerId: string, status: Status | null) => {
    startTransition(async () => {
      addOverride({ playerId, status });
      await setAttendanceFor(matchId, playerId, status);
    });
  };

  const computed = useMemo(() => {
    const byName = (a: VotePlayer, b: VotePlayer) =>
      a.name.localeCompare(b.name, "ko");
    // 투표/변경 그룹(참석·불참·미정) 정렬: 방금 바꾼 사람(override) 맨 앞 →
    // 그다음 최근 투표(voted_at 내림차순) → 동시면 가나다.
    const byRecent = (a: VotePlayer, b: VotePlayer) => {
      const oa = overrides.has(a.id) ? 1 : 0;
      const ob = overrides.has(b.id) ? 1 : 0;
      if (oa !== ob) return ob - oa;
      const ta = a.voted_at ?? "";
      const tb = b.voted_at ?? "";
      if (ta !== tb) return tb < ta ? -1 : 1;
      return a.name.localeCompare(b.name, "ko");
    };
    const groups: Groups = { attending: [], absent: [], undecided: [] };
    const nv: VotePlayer[] = [];
    const place = (p: VotePlayer, base: Status | null) => {
      const status = overrides.has(p.id) ? overrides.get(p.id) ?? null : base;
      // 본인이 참석이면 참여 쿼터(낙관)를 칩에 반영
      const pp =
        myId && p.id === myId && status === "attending"
          ? { ...p, attending_quarters: myQuarters }
          : p;
      if (status === "attending") groups.attending.push(pp);
      else if (status === "absent") groups.absent.push(pp);
      else if (status === "undecided") groups.undecided.push(pp);
      else nv.push(pp);
    };
    for (const p of byStatus.attending) place(p, "attending");
    for (const p of byStatus.absent) place(p, "absent");
    for (const p of byStatus.undecided) place(p, "undecided");
    for (const p of nonVoters) place(p, null);
    groups.attending.sort(byRecent);
    groups.absent.sort(byRecent);
    groups.undecided.sort(byRecent);
    nv.sort(byName);

    return {
      groups,
      nonVoters: nv,
      counts: {
        attending: groups.attending.length,
        absent: groups.absent.length,
        undecided: groups.undecided.length,
        nonVoters: nv.length,
      },
    };
  }, [myId, byStatus, nonVoters, overrides, myQuarters]);

  return {
    optimisticStatus,
    optimisticQuarters: myQuarters,
    vote,
    setAttendingQuarters,
    drag,
    pendingVote,
    statusBlockKind,
    confirmStatusChange,
    cancelStatusChange,
    ...computed,
  };
}

// ───────────────────────────────────────────────────────────
// AttendanceProvider — 출석 낙관 상태를 페이지 트리에서 공유.
// AttendanceCardVote(투표)와 TeamBuilder(참석 리스트)가 같은 낙관 소스를 보도록 해,
// 투표/드래그 시 팀 편성 참석 리스트도 즉시 갱신된다.
// ───────────────────────────────────────────────────────────

export type AttendingMember = {
  id: string;
  name: string;
  team: "A" | "B" | null;
  positions: string[] | null;
  condition: number | null;
  isMercenary?: boolean;
};

type AttendanceCtxValue = ReturnType<typeof useOptimisticVote> & {
  attendingMembers: AttendingMember[];
};

const AttendanceCtx = createContext<AttendanceCtxValue | null>(null);

export function AttendanceProvider({
  matchId,
  myStatus,
  myAttendingQuarters,
  me,
  byStatus,
  nonVoters,
  baseTeam,
  mercenaries,
  children,
}: {
  matchId: string;
  myStatus: string | null;
  myAttendingQuarters: number[] | null;
  me: VotePlayer | null;
  byStatus: Groups;
  nonVoters: VotePlayer[];
  /** 참석자 팀 배정 서버값(낙관 base) — playerId→team */
  baseTeam: ReadonlyMap<string, "A" | "B" | null>;
  /** 용병(서버) — 참석 리스트에 그대로 포함 */
  mercenaries: AttendingMember[];
  children: ReactNode;
}) {
  const vote = useOptimisticVote(
    matchId,
    myStatus,
    myAttendingQuarters,
    me,
    byStatus,
    nonVoters,
  );
  const attendingMembers = useMemo<AttendingMember[]>(() => {
    const members = vote.groups.attending.map((p) => ({
      id: p.id,
      name: p.name,
      team: baseTeam.get(p.id) ?? null,
      positions: p.positions ?? null,
      condition: p.condition ?? null,
    }));
    return [...members, ...mercenaries];
  }, [vote.groups.attending, baseTeam, mercenaries]);

  return (
    <AttendanceCtx.Provider value={{ ...vote, attendingMembers }}>
      {children}
    </AttendanceCtx.Provider>
  );
}

export function useAttendanceCtx(): AttendanceCtxValue {
  const ctx = useContext(AttendanceCtx);
  if (!ctx)
    throw new Error("useAttendanceCtx must be used within AttendanceProvider");
  return ctx;
}

// 부상/장기불참 회원이 '참석'을 누르면, 상태는 그대로 두고 참석만 표기한다는 안내 팝업.
function StatusChangeModal({
  open,
  kind,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  kind: "injured" | "on_leave" | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open || typeof document === "undefined") return null;
  const label = kind === "on_leave" ? "장기불참" : "부상";
  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-6"
      role="dialog"
      aria-modal="true"
    >
      <div className="absolute inset-0 bg-black/40" onClick={onCancel} />
      <div className="relative w-full max-w-[320px] bg-white rounded-2xl shadow-xl p-5 flex flex-col gap-3">
        <h3 className="font-bold text-suaza-ink">참석으로 표기</h3>
        <p className="text-sm text-suaza-ink-muted leading-relaxed">
          현재 <b className="text-suaza-ink">{label}</b> 상태예요. 참석으로
          표기해도 <b className="text-suaza-ink">{label}</b> 상태는 그대로
          유지되며, 해제는 <b className="text-suaza-ink">프로필</b>에서만
          가능합니다. 참석으로 표기할까요?
        </p>
        <div className="flex gap-2 mt-1">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 h-10 rounded-lg border border-suaza-border text-suaza-ink font-medium hover:bg-gray-50 transition"
          >
            취소
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 h-10 rounded-lg bg-suaza-button text-white font-bold hover:opacity-90 transition"
          >
            참석으로 표기
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function VoteButtons({
  status,
  onVote,
  tall = false,
}: {
  status: string | null;
  onVote: (value: Status) => void;
  /** true 면 막대(세그먼트)와 동일하게 항상 h-9 (홈 화면용) */
  tall?: boolean;
}) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {OPTS.map((o) => {
        const active = status === o.value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onVote(o.value)}
            className={`${tall ? "h-9" : "h-7 desktop:h-9"} w-full rounded-lg border text-xs desktop:text-sm font-medium transition flex items-center justify-center gap-1 ${
              active
                ? o.activeClass
                : "bg-white border-suaza-border text-suaza-ink hover:bg-gray-100"
            }`}
          >
            {o.icon && active && <span>{o.icon}</span>}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// 쿼터 라벨(1-indexed): 준비운동 → "준비", 훈련 → "훈련", 그 외엔 게임 쿼터 번호(NQ).
function quarterTabLabel(
  q: number,
  quarterActions?: (string | null)[] | null,
): string {
  const a = quarterActions?.[q - 1] ?? null;
  if (a === "warmup") return "준비";
  if (a === "training") return "훈련";
  let nonGameBefore = 0;
  for (let i = 0; i < q - 1; i++) {
    const ai = quarterActions?.[i] ?? null;
    if (ai === "warmup" || ai === "training") nonGameBefore += 1;
  }
  return `${q - nonGameBefore}Q`;
}

// ───────────────────────────────────────────────────────────
// 쿼터별 참석 가능 인원 — 쿼터 타일(인원 수)을 누르면 그 쿼터 명단을 포지션별로 표시
// ───────────────────────────────────────────────────────────

const QUARTER_ROSTER_ORDER: Position[] = ["GK", "DF", "MF", "FW"];

function QuarterAvailability({
  attending,
  totalQuarters,
  quarterActions,
}: {
  attending: VotePlayer[];
  totalQuarters: number;
  quarterActions?: (string | null)[] | null;
}) {
  // 선택된 쿼터(1-indexed). null = 명단 접힘(기본). 선택된 타일을 한 번 더 누르면 접는다.
  const [selected, setSelected] = useState<number | null>(null);
  // 쿼터 수가 줄어든 경우 등 범위를 벗어나면 1쿼터로.
  const sel =
    selected != null && selected > totalQuarters ? 1 : selected;

  // attending_quarters: null = 전체 쿼터 참여
  const attends = (p: VotePlayer, q: number) =>
    p.attending_quarters == null || p.attending_quarters.includes(q);

  const counts = useMemo(
    () =>
      Array.from(
        { length: totalQuarters },
        (_, i) =>
          attending.filter(
            (p) =>
              p.attending_quarters == null ||
              p.attending_quarters.includes(i + 1),
          ).length,
      ),
    [attending, totalQuarters],
  );

  const byName = (a: VotePlayer, b: VotePlayer) =>
    a.name.localeCompare(b.name, "ko");
  const present =
    sel == null ? [] : attending.filter((p) => attends(p, sel)).sort(byName);
  const missing =
    sel == null ? [] : attending.filter((p) => !attends(p, sel)).sort(byName);

  const primaryOf = (p: VotePlayer): string => {
    const primary = p.positions?.[0];
    return primary && (QUARTER_ROSTER_ORDER as string[]).includes(primary)
      ? primary
      : "기타";
  };
  const rows = [...QUARTER_ROSTER_ORDER, "기타"]
    .map((pos) => ({
      pos,
      members: present.filter((p) => primaryOf(p) === pos),
    }))
    // 포지션 미지정("기타")은 해당자가 있을 때만 표시
    .filter((r) => r.pos !== "기타" || r.members.length > 0);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold text-suaza-ink">쿼터별 참석 가능</h3>
        <span className="text-[11px] text-suaza-ink-muted">
          쿼터를 누르면 명단
        </span>
      </div>
      <div
        role="group"
        aria-label="쿼터 선택"
        className="grid gap-1.5"
        style={{
          gridTemplateColumns: `repeat(${totalQuarters}, minmax(0, 1fr))`,
        }}
      >
        {counts.map((count, i) => {
          const q = i + 1;
          const active = q === sel;
          return (
            <button
              key={q}
              type="button"
              onClick={() => setSelected(active ? null : q)}
              aria-pressed={active}
              aria-expanded={active}
              className={`h-14 rounded-[10px] border flex flex-col items-center justify-center gap-0.5 transition ${
                active
                  ? "bg-suaza-button border-suaza-button text-white"
                  : "bg-white border-suaza-border text-suaza-ink hover:bg-gray-50"
              }`}
            >
              <span
                className={`text-[11px] leading-none font-medium ${
                  active ? "text-white/70" : "text-suaza-ink-muted"
                }`}
              >
                {quarterTabLabel(q, quarterActions)}
              </span>
              <span className="text-xl leading-6 font-bold tabular-nums">
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {sel != null && (
      <div className="rounded-xl border border-suaza-border p-3 flex flex-col gap-2">
        <div className="flex items-baseline gap-1.5">
          <span className="text-sm font-bold text-suaza-ink">
            {quarterTabLabel(sel, quarterActions)}
          </span>
          <span className="text-xs text-suaza-ink-muted">
            참석 가능 {present.length}명
          </span>
        </div>
        <div className="flex flex-col gap-0.5">
          {rows.map((r) => (
            <div key={r.pos} className="flex items-start gap-2">
              <span
                className="shrink-0 w-10 text-[11px] font-bold leading-6 tabular-nums"
                style={{
                  color:
                    r.pos === "기타"
                      ? "#9CA3AF"
                      : POSITION_COLOR[r.pos as Position],
                }}
              >
                {r.pos} {r.members.length}
              </span>
              <div className="flex flex-wrap gap-x-2 flex-1 min-w-0">
                {r.members.length === 0 ? (
                  <span className="text-xs text-suaza-ink-faint leading-6">
                    —
                  </span>
                ) : (
                  r.members.map((m) => (
                    <span
                      key={m.id}
                      className="text-xs text-suaza-ink leading-6"
                    >
                      {m.name}
                    </span>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
        {missing.length > 0 && (
          <div className="flex items-start gap-2 border-t border-suaza-divider pt-2">
            <span className="shrink-0 w-10 text-[11px] font-bold leading-5 text-suaza-ink-muted tabular-nums">
              빠짐 {missing.length}
            </span>
            <div className="flex flex-wrap gap-x-2 flex-1 min-w-0">
              {missing.map((m) => (
                <span
                  key={m.id}
                  className="text-xs text-suaza-ink-muted leading-5"
                >
                  {m.name}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
      )}
    </div>
  );
}

// ───────────────────────────────────────────────────────────
// 쿼터 선택기 (참석 응답 시에만 노출)
// ───────────────────────────────────────────────────────────

function QuarterPicker({
  totalQuarters,
  selected, // null = 전체, 또는 참여 쿼터 번호 배열
  quarterActions,
  onChange,
  bare = false,
}: {
  totalQuarters: number;
  selected: number[] | null;
  quarterActions?: (string | null)[] | null;
  onChange: (quarters: number[] | null) => void;
  /** true 면 카드(테두리·배경·패딩) 없이 내용만 렌더 */
  bare?: boolean;
}) {
  // null = 전체 참여. 특정 쿼터를 누르면 그 쿼터만 토글(비활성화).
  const isAttending = (q: number) => selected === null || selected.includes(q);

  const label = (q: number) => quarterTabLabel(q, quarterActions);

  // 연속 구간(시작~끝) 선택 — 가운데 빈칸이 생기지 않는다.
  // - 구간 밖을 누르면 그쪽 경계를 눌린 쿼터까지 확장
  // - 구간 안쪽을 누르면 가까운 경계를 눌린 쿼터로 당김 (눌린 쿼터는 선택 유지)
  //   예) 전체 선택에서 뒤에서 2번째를 누르면 1~뒤에서2번째, 앞에서 2번째를 누르면 2번째~끝
  // - 경계(시작/끝)를 누르면 그 쿼터만 해제(구간 한 칸 축소),
  //   마지막 하나를 누르면 전체 해제(→ 출석 취소)
  const toggle = (q: number) => {
    const cur =
      selected === null
        ? Array.from({ length: totalQuarters }, (_, i) => i + 1)
        : [...selected];
    let next: number[];
    if (cur.length === 0) {
      next = [q];
    } else {
      // 과거 데이터에 빈칸이 있어도 min~max 를 현재 구간으로 간주
      let s = Math.min(...cur);
      let e = Math.max(...cur);
      if (q < s) s = q;
      else if (q > e) e = q;
      else if (s === e) [s, e] = [1, 0]; // 마지막 하나 해제 → 빈 선택
      else if (q === s) s = s + 1;
      else if (q === e) e = e - 1;
      else if (q - s <= e - q) s = q;
      else e = q;
      next = [];
      for (let i = s; i <= e; i++) next.push(i);
    }
    onChange(next.length === totalQuarters ? null : next);
  };

  // 홈(bare): 카드 없이 "참석한 구간을 선택하세요" 라벨 + 이어진 막대(세그먼트) 형태
  if (bare) {
    return (
      <div className="flex flex-col gap-2">
        <span className="text-xs text-suaza-ink-muted">
          참석할 구간을 선택하세요
        </span>
        <div className="flex rounded-lg overflow-hidden border border-suaza-border">
          {Array.from({ length: totalQuarters }, (_, i) => {
            const q = i + 1;
            const active = isAttending(q);
            return (
              <button
                key={q}
                type="button"
                onClick={() => toggle(q)}
                className={`flex-1 h-9 flex items-center justify-center text-xs font-bold transition ${
                  i > 0 ? "border-l border-suaza-border" : ""
                } ${
                  active
                    ? "bg-green-500 text-white"
                    : "bg-gray-50 text-suaza-ink-muted hover:bg-gray-100"
                }`}
              >
                {label(q)}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-lg border border-suaza-border p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-sm font-medium text-suaza-ink">
          <span>⚽</span>
          <span>참석쿼터</span>
        </div>
        <button
          type="button"
          onClick={() => onChange(null)}
          className={`shrink-0 inline-flex items-center justify-center h-5 px-2 rounded-full text-xs leading-none font-medium border transition ${
            selected === null
              ? "bg-green-600 text-white border-green-600"
              : "bg-white text-suaza-ink-muted border-suaza-border hover:bg-gray-50"
          }`}
        >
          전체
        </button>
      </div>
      <div
        className="grid gap-2"
        style={{
          gridTemplateColumns: `repeat(${totalQuarters}, minmax(0, 1fr))`,
        }}
      >
        {Array.from({ length: totalQuarters }, (_, i) => {
          const q = i + 1;
          const active = isAttending(q);
          return (
            <button
              key={q}
              type="button"
              onClick={() => toggle(q)}
              className={`h-7 desktop:h-9 w-full rounded-lg border flex items-center justify-center transition ${
                active
                  ? "border-transparent bg-green-500 text-white"
                  : "border-suaza-border bg-gray-50 text-suaza-ink-muted hover:bg-gray-100"
              }`}
            >
              <span className="text-[11px] desktop:text-sm font-bold">
                {label(q)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ───────────────────────────────────────────────────────────
// 경기 상세 카드용 패널 (버튼 + 카운트 + 명단)
// ───────────────────────────────────────────────────────────

export function AttendanceCardVote({
  matchId,
  myName,
  myCondition,
  isManager,
  totalQuarters,
  quarterActions,
  locked,
  lockedMessage = "🔒 경기 시작 후에는 출석 투표를 변경할 수 없습니다",
}: {
  matchId: string;
  myName: string | null;
  /** 1~5 단계 또는 null = 미설정(기본 보통=3 으로 표시). */
  myCondition?: number | null;
  isManager: boolean;
  totalQuarters: number;
  quarterActions?: (string | null)[] | null;
  locked: boolean;
  lockedMessage?: ReactNode;
}) {
  // 출석 낙관 상태는 AttendanceProvider 가 소유 — TeamBuilder 와 같은 소스를 공유한다.
  const {
    optimisticStatus,
    optimisticQuarters,
    vote,
    setAttendingQuarters,
    drag,
    groups,
    nonVoters: nv,
    counts,
    pendingVote,
    statusBlockKind,
    confirmStatusChange,
    cancelStatusChange,
  } = useAttendanceCtx();

  // 본인 컨디션 — 미설정(null)은 기본 "보통"(3)으로 표시되며,
  // 클릭 시 (3 기준) 4→5→1→…→5→1 순환. 낙관적 반영 + 서버 저장.
  const [condition, setCondition] = useState<number | null>(
    myCondition ?? null,
  );
  const [, startConditionTransition] = useTransition();
  // 매니저가 클릭한 참석 멤버 — 쿼터 편집 모달 대상
  const [editing, setEditing] = useState<Member | null>(null);
  const cycleCondition = () => {
    const cur = condition ?? 3;
    const next: number = cur >= 5 ? 1 : cur + 1;
    setCondition(next);
    startConditionTransition(() => {
      setMyCondition(matchId, next);
    });
  };

  return (
    <>
      <StatusChangeModal
        open={pendingVote != null}
        kind={statusBlockKind}
        onConfirm={confirmStatusChange}
        onCancel={cancelStatusChange}
      />
      {/* My response — 잠기면 역할과 무관하게 동일한 안내를 보여준다.
          매니저·감독은 아래 보드(드래그앤드랍)로 출석을 변경한다. */}
      {locked ? (
        <div className="bg-gray-50 rounded-xl p-3 text-center text-xs text-suaza-ink-muted">
          {lockedMessage}
        </div>
      ) : (
        <div className="bg-red-50/50 rounded-xl p-3 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-full bg-suaza-accent text-white text-xs font-bold flex items-center justify-center shrink-0">
              {myName?.charAt(0) ?? "?"}
            </span>
            <span className="text-sm font-medium text-suaza-ink min-w-0 truncate">
              <span className="desktop:hidden">내 응답</span>
              <span className="hidden desktop:inline">
                {myName
                  ? `${myName} 님의 응답을 알려주세요`
                  : "응답을 알려주세요"}
              </span>
            </span>
            <div className="ml-auto">
              <ConditionChip level={condition} onCycle={cycleCondition} />
            </div>
          </div>
          <VoteButtons status={optimisticStatus} onVote={vote} tall />
          {optimisticStatus === "attending" && (
            <QuarterPicker
              bare
              totalQuarters={totalQuarters}
              selected={optimisticQuarters}
              quarterActions={quarterActions}
              onChange={setAttendingQuarters}
            />
          )}
        </div>
      )}

      {/* Stats row */}
      <div className="grid grid-cols-4 gap-2 py-2">
        <StatCount label="참석" value={counts.attending} color="#22C55E" />
        <StatCount label="불참" value={counts.absent} color="#EF3E3E" />
        <StatCount label="미정" value={counts.undecided} color="#9CA3AF" />
        <StatCount label="미투표" value={counts.nonVoters} color="#D1D5DB" />
      </div>

      {/* 쿼터별 참석 가능 인원 — 참석자가 있고 쿼터가 2개 이상일 때만 */}
      {totalQuarters > 1 && groups.attending.length > 0 && (
        <QuarterAvailability
          attending={groups.attending}
          totalQuarters={totalQuarters}
          quarterActions={quarterActions}
        />
      )}

      {/* 모든 회원이 동일한 보드 뷰를 본다. 매니저·감독만 드래그앤드롭으로 변경 가능하고,
          일반 회원은 같은 레이아웃을 보기 전용(readonly)으로 본다.
          드롭은 부모의 통합 낙관(drag)에 위임 → 칩·상단 통계가 한 번에 갱신. */}
      <AttendanceManagerBoard
        byStatus={groups}
        nonVoters={nv}
        totalQuarters={totalQuarters}
        quarterActions={quarterActions}
        readonly={!isManager}
        onDrop={isManager ? drag : undefined}
        onMemberClick={isManager ? setEditing : undefined}
      />

      {editing && (
        <QuarterEditModal
          matchId={matchId}
          member={editing}
          totalQuarters={totalQuarters}
          quarterActions={quarterActions}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

// 매니저가 참석 멤버를 클릭했을 때 — 참여 쿼터를 세그먼트 바로 수정하는 바텀시트.
// 마감/종료 후에도 권한자가 쿼터를 조정할 수 있다.
function QuarterEditModal({
  matchId,
  member,
  totalQuarters,
  quarterActions,
  onClose,
}: {
  matchId: string;
  member: Member;
  totalQuarters: number;
  quarterActions?: (string | null)[] | null;
  onClose: () => void;
}) {
  const [quarters, setQuarters] = useState<number[] | null>(
    member.attending_quarters ?? null,
  );
  const [, startTransition] = useTransition();

  const apply = (q: number[] | null) => {
    setQuarters(q);
    startTransition(() => setAttendingQuartersFor(matchId, member.id, q));
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={`${member.name} 참여 쿼터 수정`}
    >
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative w-full max-w-[600px] bg-white rounded-t-2xl shadow-xl flex flex-col gap-3 p-4">
        <div className="pt-1 flex justify-center">
          <span className="w-9 h-1 rounded-full bg-gray-300" aria-hidden />
        </div>
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-suaza-ink text-sm">
            {member.name} · 참여 쿼터
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="w-7 h-7 inline-flex items-center justify-center rounded-full text-suaza-ink-muted hover:text-suaza-ink hover:bg-gray-100 transition"
          >
            ✕
          </button>
        </div>
        <QuarterPicker
          bare
          totalQuarters={totalQuarters}
          selected={quarters}
          quarterActions={quarterActions}
          onChange={apply}
        />
        <p className="text-[11px] text-suaza-ink-faint">
          전부 해제하면 불참으로 이동합니다.
        </p>
      </div>
    </div>,
    document.body,
  );
}

// ───────────────────────────────────────────────────────────
// 홈 화면 컴팩트 패널 (버튼 + 간단 명단)
// ───────────────────────────────────────────────────────────

export function AttendanceCompactVote({
  matchId,
  me,
  myStatus,
  myAttendingQuarters = null,
  byStatus,
  nonVoters,
  isManager,
  totalQuarters = 4,
  quarterActions,
  locked = false,
}: {
  matchId: string;
  me: VotePlayer | null;
  myStatus: string | null;
  myAttendingQuarters?: number[] | null;
  byStatus: Groups;
  nonVoters: VotePlayer[];
  isManager: boolean;
  totalQuarters?: number;
  quarterActions?: (string | null)[] | null;
  locked?: boolean;
  lockedMessage?: ReactNode;
}) {
  const {
    optimisticStatus,
    optimisticQuarters,
    vote,
    setAttendingQuarters,
    groups,
    counts,
    pendingVote,
    statusBlockKind,
    confirmStatusChange,
    cancelStatusChange,
  } = useOptimisticVote(
    matchId,
    myStatus,
    myAttendingQuarters,
    me,
    byStatus,
    nonVoters,
  );

  return (
    <>
      <StatusChangeModal
        open={pendingVote != null}
        kind={statusBlockKind}
        onConfirm={confirmStatusChange}
        onCancel={cancelStatusChange}
      />
      {!locked && (
        <>
          <VoteButtons status={optimisticStatus} onVote={vote} tall />
          {optimisticStatus === "attending" && (
            <QuarterPicker
              bare
              totalQuarters={totalQuarters}
              selected={optimisticQuarters}
              quarterActions={quarterActions}
              onChange={setAttendingQuarters}
            />
          )}
        </>
      )}

      {/* 통계 줄 */}
      <div className="grid grid-cols-4 gap-2 py-1">
        <StatCount label="참석" value={counts.attending} color="#22C55E" />
        <StatCount label="불참" value={counts.absent} color="#EF3E3E" />
        <StatCount label="미정" value={counts.undecided} color="#9CA3AF" />
        <StatCount label="미투표" value={counts.nonVoters} color="#D1D5DB" />
      </div>

      {/* 참석자 — 주 포지션(FW/MF/DF/GK)별 그룹 (팀 편성 카드와 동일 방식) */}
      <AttendingByPosition attending={groups.attending} />
    </>
  );
}

// 참석자를 주 포지션(positions[0]) 기준 FW→MF→DF→GK 로 묶어 칩으로 표기. 미지정은 "기타".
const ATTEND_POSITION_ORDER: Position[] = ["FW", "MF", "DF", "GK"];
function AttendingByPosition({ attending }: { attending: VotePlayer[] }) {
  const positionGroups = useMemo(() => {
    const buckets = new Map<string, VotePlayer[]>();
    for (const p of attending) {
      const primary = p.positions?.[0];
      const key =
        primary && (ATTEND_POSITION_ORDER as string[]).includes(primary)
          ? primary
          : "기타";
      const arr = buckets.get(key);
      if (arr) arr.push(p);
      else buckets.set(key, [p]);
    }
    const byName = (a: VotePlayer, b: VotePlayer) =>
      a.name.localeCompare(b.name, "ko");
    const result: { pos: string; members: VotePlayer[] }[] = [];
    for (const pos of ATTEND_POSITION_ORDER) {
      const arr = buckets.get(pos);
      if (arr?.length) result.push({ pos, members: arr.sort(byName) });
    }
    const etc = buckets.get("기타");
    if (etc?.length) result.push({ pos: "기타", members: etc.sort(byName) });
    return result;
  }, [attending]);

  if (attending.length === 0) {
    return (
      <p className="text-xs text-suaza-ink-faint py-1">
        아직 참석한 멤버가 없어요
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      {positionGroups.map((g) => (
        <div key={g.pos} className="flex items-start gap-2">
          <span
            className="shrink-0 w-7 text-[11px] font-bold leading-6"
            style={{
              color: g.pos === "기타" ? "#9CA3AF" : POSITION_COLOR[g.pos as Position],
            }}
          >
            {g.pos}
          </span>
          <div className="flex flex-wrap gap-x-2 flex-1 min-w-0">
            {g.members.map((m) => (
              <span key={m.id} className="text-xs text-suaza-ink leading-6">
                {m.name}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// ───────────────────────────────────────────────────────────
// 멤버별 참여 쿼터 (참석자만 그룹화)
// ───────────────────────────────────────────────────────────

function AttendingByQuarterSection({
  attending,
  totalQuarters,
  quarterActions,
}: {
  attending: VotePlayer[];
  totalQuarters: number;
  quarterActions?: (string | null)[] | null;
}) {
  // 전체 참여(A) / 일부 참여 분리
  const { full, partial } = useMemo(() => {
    const isFull = (p: VotePlayer) =>
      p.attending_quarters == null ||
      p.attending_quarters.length >= totalQuarters;
    const byName = (a: VotePlayer, b: VotePlayer) =>
      a.name.localeCompare(b.name, "ko");
    const full = attending.filter(isFull).sort(byName);
    // 일부: 참여 쿼터 많은 순 → 이름순
    const partial = attending
      .filter((p) => !isFull(p))
      .sort((a, b) => {
        const d =
          (b.attending_quarters?.length ?? 0) -
          (a.attending_quarters?.length ?? 0);
        return d !== 0 ? d : byName(a, b);
      });
    return { full, partial };
  }, [attending, totalQuarters]);

  // 일부 참여 멤버를 "동일한 참여 쿼터"끼리 묶는다.
  // 같은 쿼터 조합의 멤버들은 한 라인에 모아 표기하고, 쿼터는 한 번만 보여준다.
  const partialGroups = useMemo(() => {
    const map = new Map<
      string,
      { quarters: number[]; members: VotePlayer[] }
    >();
    for (const p of partial) {
      const qs = [...(p.attending_quarters ?? [])].sort((a, b) => a - b);
      const key = qs.join(",");
      const g = map.get(key);
      if (g) g.members.push(p);
      else map.set(key, { quarters: qs, members: [p] });
    }
    const groups = [...map.values()];
    for (const g of groups) {
      g.members.sort((a, b) => a.name.localeCompare(b.name, "ko"));
    }
    // 그룹 정렬: 참여 쿼터 많은 순 → 쿼터 조합 사전순
    groups.sort(
      (a, b) =>
        b.quarters.length - a.quarters.length ||
        a.quarters.join(",").localeCompare(b.quarters.join(",")),
    );
    return groups;
  }, [partial]);

  return (
    <div className="bg-suaza-bg/30 rounded-xl p-3 desktop:p-4 flex flex-col gap-3">
      <h3 className="text-sm font-bold text-suaza-ink flex items-center gap-1.5">
        <span>👥</span>
        멤버별 참여 쿼터
      </h3>
      {attending.length === 0 ? (
        <p className="text-xs text-suaza-ink-faint py-2 text-center">
          아직 참석 응답한 멤버가 없어요
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {/* 전체 참여 — 이름 묶음 */}
          {full.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-1.5">
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: "#22C55E" }}
                />
                <span className="text-xs font-bold text-suaza-ink">
                  전체 참여
                </span>
                <span className="text-[11px] text-suaza-ink-muted">
                  {full.length}명
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {full.map((m) => (
                  <span
                    key={m.id}
                    className="inline-flex items-center gap-0.5 text-xs px-2 py-0.5 rounded-full border bg-white text-suaza-ink"
                    style={{ borderColor: "#22C55E" }}
                  >
                    {m.is_injured && <InjuryBadge />}
                    {m.on_leave && <OnLeaveBadge />}
                          {m.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* 일부 참여 — 이름 + 쿼터 번호 */}
          {partial.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-1.5">
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: "#22C55E" }}
                />
                <span className="text-xs font-bold text-suaza-ink">
                  일부 참여
                </span>
                <span className="text-[11px] text-suaza-ink-muted">
                  {partial.length}명
                </span>
              </div>
              <ul className="flex flex-col gap-1.5">
                {partialGroups.map((g) => (
                  <li
                    key={g.quarters.join(",")}
                    className="flex items-center justify-between gap-2"
                  >
                    {/* 같은 쿼터에 참여하는 멤버들을 한 라인에 모아 표기 */}
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-w-0">
                      {g.members.map((m) => (
                        <span
                          key={m.id}
                          className="inline-flex items-center gap-0.5 text-xs px-2 py-0.5 rounded-full border bg-white text-suaza-ink"
                          style={{ borderColor: "#22C55E" }}
                        >
                          {m.is_injured && <InjuryBadge />}
                          {m.on_leave && <OnLeaveBadge />}
                          {m.name}
                        </span>
                      ))}
                    </div>
                    {/* 이름 / 쿼터 경계 + 참여 쿼터 (그룹당 한 번) */}
                    <div className="shrink-0 flex items-center gap-2">
                      <span
                        aria-hidden
                        className="w-px h-4 bg-suaza-border"
                      />
                      <QuarterDots
                        quarters={g.quarters}
                        quarterActions={quarterActions}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// 전체 참여는 "A" 한 개, 일부 참여는 참여하는 쿼터 번호만 초록 동그라미로.
const DOT_CLS =
  "w-4 h-4 rounded-full bg-green-500 text-white flex items-center justify-center text-[9px] font-bold leading-none";

function QuarterDots({
  quarters,
  quarterActions,
}: {
  quarters: number[] | null;
  quarterActions?: (string | null)[] | null;
}) {
  if (quarters == null) {
    return (
      <span className={DOT_CLS} title="전체 참여">
        A
      </span>
    );
  }
  return (
    <div className="flex items-center gap-0.5">
      {quarters.map((q) => (
        <span key={q} className={DOT_CLS} title={`${q}Q`}>
          {quarterShortLabel(q - 1, quarterActions)}
        </span>
      ))}
    </div>
  );
}

// ───────────────────────────────────────────────────────────
// 표시용 서브 컴포넌트
// ───────────────────────────────────────────────────────────

function StatCount({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: string;
}) {
  return (
    <div className="flex flex-col items-center gap-0.5 border-r border-suaza-border last:border-r-0">
      <div className="flex items-center gap-1">
        <span
          className="w-1.5 h-1.5 rounded-full"
          style={{ backgroundColor: color }}
        />
        <span className="text-xl font-bold text-suaza-ink">{value}</span>
      </div>
      <span className="text-[11px] text-suaza-ink-muted">{label}</span>
    </div>
  );
}

function MemberGroup({
  label,
  count,
  color,
  members,
  muted = false,
}: {
  label: string;
  count: number;
  color: string;
  members: VotePlayer[];
  muted?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5">
        <span
          className="w-1.5 h-1.5 rounded-full"
          style={{ backgroundColor: color }}
        />
        <span
          className={`text-xs font-bold ${muted ? "text-suaza-ink-muted" : "text-suaza-ink"}`}
        >
          {label} {count}
        </span>
      </div>
      <div className="flex flex-wrap gap-1">
        {members.length === 0 ? (
          <span className="text-xs text-suaza-ink-faint">—</span>
        ) : (
          members.map((m) => (
            <span
              key={m.id}
              className={`inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full border transition ${
                muted ? "text-suaza-ink-muted bg-gray-50" : "text-suaza-ink bg-white"
              }`}
              style={{ borderColor: muted ? "#E5E7EB" : color }}
            >
              {m.is_injured && <InjuryBadge />}
              {m.on_leave && <OnLeaveBadge />}
              {m.name}
            </span>
          ))
        )}
      </div>
    </div>
  );
}

function AttendanceRow({
  label,
  count,
  badgeClass,
  members,
}: {
  label: string;
  count: number;
  badgeClass: string;
  members: VotePlayer[];
}) {
  return (
    <div className="flex items-start gap-2">
      <span
        className={`shrink-0 text-xs px-2 py-0.5 rounded font-medium ${badgeClass}`}
      >
        {label} {count}
      </span>
      <span className="text-sm text-suaza-ink-muted leading-relaxed break-keep">
        {members.length > 0
          ? members.map((m, i) => (
              <span key={m.id} className="inline-flex items-center gap-0.5">
                {m.is_injured && <InjuryBadge />}
                {m.on_leave && <OnLeaveBadge />}
                  {m.name}
                {i < members.length - 1 ? <span>,&nbsp;</span> : null}
              </span>
            ))
          : "—"}
      </span>
    </div>
  );
}

function NonVoterRow({ members }: { members: VotePlayer[] }) {
  if (members.length === 0) {
    return (
      <p className="text-[11px] text-suaza-ink-faint">
        모두 투표를 완료했어요 ✓
      </p>
    );
  }
  const names = members.map((m) => m.name).join(", ");
  return (
    <div className="flex flex-col gap-0.5 text-[11px] text-suaza-ink-faint">
      <span className="font-medium">미투표 ({members.length})</span>
      <span className="break-keep">{names}</span>
    </div>
  );
}
