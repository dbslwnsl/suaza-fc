"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

// 터치 기기 여부 — SSR 안전하게 읽기 (마운트 후 클라이언트 값). 변하지 않으므로 구독은 no-op.
const subscribeNoop = () => () => {};
const getTouchSnapshot = () =>
  typeof window !== "undefined" &&
  ("ontouchstart" in window || navigator.maxTouchPoints > 0);
const getTouchServerSnapshot = () => false;

export type Member = {
  id: string;
  name: string;
  jersey_number?: number | null;
  attending_quarters?: number[] | null;
  is_injured?: boolean | null;
  on_leave?: boolean | null;
  isGoalKing?: boolean;
  isAssistKing?: boolean;
  isCleanSheetKing?: boolean;
  isRefereeKing?: boolean;
};

type Status = "attending" | "absent" | "undecided" | null;

type ByStatus = {
  attending: Member[];
  absent: Member[];
  undecided: Member[];
};

// 롱프레스 대기 중 이 거리(px) 이상 움직이면 스크롤 의도로 보고 롱프레스를 취소한다.
// 캡슐 위 작은 움직임엔 너무 예민하지 않도록 여유를 둔다. (세로 스크롤은 어차피
// 네이티브 pan-y 가 시작되며 pointercancel 로도 롱프레스가 취소된다.)
const LP_CANCEL_DIST = 12;

// data-drop-status 인코딩: null(미투표) → "none"
const encodeStatus = (s: Status) => (s == null ? "none" : s);
const decodeStatus = (s: string): Status => (s === "none" ? null : (s as Status));

export default function AttendanceManagerBoard({
  byStatus,
  nonVoters,
  totalQuarters = 4,
  quarterActions,
  readonly = false,
  onDrop,
  onMemberClick,
}: {
  byStatus: ByStatus;
  nonVoters: Member[];
  totalQuarters?: number;
  quarterActions?: (string | null)[] | null;
  /** true 면 드래그앤드롭을 막고 보기 전용으로 렌더 (일반 회원 화면) */
  readonly?: boolean;
  /** 드롭 시 부모의 통합 낙관 상태에 위임 — 칩·상단 통계가 한 번의 렌더로 함께 갱신된다.
   *  byStatus/nonVoters 는 이미 부모에서 낙관 반영된 값이므로 보드는 순수 표시만 한다. */
  onDrop?: (playerId: string, status: Status) => void;
  /** 참석(전체/일부) 멤버 클릭 시 호출 — 매니저가 쿼터를 수정하는 용도. (드래그와 충돌하지 않게 처리) */
  onMemberClick?: (m: Member) => void;
}) {
  const [dragging, setDragging] = useState(false);
  // 드래그 직후 발생하는 click 을 무시하기 위한 플래그 (터치 롱프레스 드래그용)
  const suppressClickRef = useRef(false);

  const handleMemberClick = (m: Member) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (readonly) return;
    onMemberClick?.(m);
  };

  // 터치 기기 여부 — 터치에서는 네이티브 HTML5 드래그가 동작하지 않으므로
  // 포인터 기반 롱프레스 드래그를 사용한다. (마우스는 기존 네이티브 DnD 유지)
  const isTouch = useSyncExternalStore(
    subscribeNoop,
    getTouchSnapshot,
    getTouchServerSnapshot,
  );

  // 포인터 드래그(터치) 상태 — 손가락 따라다니는 고스트 + 현재 올라간 섹션
  const [pdrag, setPdrag] = useState<{
    name: string;
    x: number;
    y: number;
    overStatus?: Status;
  } | null>(null);
  const lpTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lpStart = useRef<{ x: number; y: number } | null>(null);
  const dragMember = useRef<Member | null>(null);
  // 현재 제스처 모드: 롱프레스 대기 / 스크롤(네이티브) / 드래그
  const modeRef = useRef<"pending" | "scroll" | "drag" | null>(null);

  useEffect(() => {
    // 드래그(롱프레스 확정) 중에만 네이티브 스크롤을 막아 고스트만 움직이게 한다.
    // 그 외(대기/스크롤)에는 touch-action: pan-y 로 네이티브 세로 스크롤(관성 포함)이 그대로 동작한다.
    const onTouchMove = (e: TouchEvent) => {
      if (modeRef.current === "drag") e.preventDefault();
    };
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      document.removeEventListener("touchmove", onTouchMove);
      if (lpTimer.current) clearTimeout(lpTimer.current);
    };
  }, []);

  const handleDrop = (playerId: string, status: Status) => {
    if (readonly) return;
    onDrop?.(playerId, status);
  };

  // 손가락 좌표 아래의 드롭 섹션 status 를 찾는다. 섹션 위가 아니면 undefined.
  function statusFromPoint(x: number, y: number): Status | undefined {
    let el = document.elementFromPoint(x, y) as HTMLElement | null;
    while (el) {
      const s = el.dataset?.dropStatus;
      if (s != null) return decodeStatus(s);
      el = el.parentElement;
    }
    return undefined;
  }

  function cancelLongPress() {
    if (lpTimer.current) {
      clearTimeout(lpTimer.current);
      lpTimer.current = null;
    }
  }

  function startPointerDrag(member: Member, e: React.PointerEvent) {
    if (readonly) return;
    suppressClickRef.current = false;
    lpStart.current = { x: e.clientX, y: e.clientY };
    modeRef.current = "pending";
    const target = e.currentTarget as HTMLElement;
    const ptrId = e.pointerId;
    const sx = e.clientX;
    const sy = e.clientY;
    cancelLongPress();
    lpTimer.current = setTimeout(() => {
      if (modeRef.current !== "pending") return; // 그 사이 스크롤로 전환됐으면 취소
      modeRef.current = "drag";
      dragMember.current = member;
      // 드래그가 확정됐으니 직후의 click(쿼터 편집 열기)은 무시한다.
      suppressClickRef.current = true;
      // 드래그 확정 시점에만 포인터 캡처 — 그 전엔 네이티브 스크롤(pan-y)을 방해하지 않는다.
      try {
        target.setPointerCapture(ptrId);
      } catch {}
      setDragging(true);
      setPdrag({ name: member.name, x: sx, y: sy, overStatus: undefined });
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        try {
          navigator.vibrate(30);
        } catch {}
      }
    }, 250);
  }

  function movePointerDrag(e: React.PointerEvent) {
    // 롱프레스 인식 전 손가락이 LP_CANCEL_DIST 이상 움직이면 = 스크롤 의도 → 롱프레스를 취소한다.
    // 이후엔 손가락을 뗄 때(pointerup/cancel)까지 롱프레스가 다시 발동하지 않으며,
    // 세로 스크롤은 네이티브(touch-action: pan-y)가 관성까지 포함해 끊김 없이 처리한다.
    // (네이티브 스크롤이 시작되면 브라우저가 pointercancel 을 보내 endPointerDrag 로도 취소된다.)
    if (modeRef.current === "pending" && lpStart.current) {
      const dx = e.clientX - lpStart.current.x;
      const dy = e.clientY - lpStart.current.y;
      if (dx * dx + dy * dy > LP_CANCEL_DIST * LP_CANCEL_DIST) {
        cancelLongPress();
        modeRef.current = "scroll";
      }
    }
    // 드래그(롱프레스 인식 후): 고스트 위치 + 올라간 섹션 갱신 (스크롤 안 함)
    if (modeRef.current === "drag" && dragMember.current) {
      const s = statusFromPoint(e.clientX, e.clientY);
      setPdrag((prev) =>
        prev ? { ...prev, x: e.clientX, y: e.clientY, overStatus: s } : prev,
      );
    }
  }

  function endPointerDrag(e: React.PointerEvent) {
    if (modeRef.current === "drag" && dragMember.current) {
      const s = statusFromPoint(e.clientX, e.clientY);
      if (s !== undefined) handleDrop(dragMember.current.id, s);
    }
    dragMember.current = null;
    modeRef.current = null;
    setPdrag(null);
    setDragging(false);
    cancelLongPress();
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
  }

  const pointerDrag = isTouch && !readonly
    ? {
        onStart: startPointerDrag,
        onMove: movePointerDrag,
        onEnd: endPointerDrag,
      }
    : null;

  // 참석을 전체/일부로 분리
  const isFull = (m: Member) =>
    m.attending_quarters == null || m.attending_quarters.length >= totalQuarters;
  const full = byStatus.attending.filter(isFull);
  const partial = byStatus.attending.filter((m) => !isFull(m));
  // 불참 안에서 불참 응답 → 부상 → 장기불참 순으로 모아 배지가 흩어지지 않게 한다.
  // (sort 는 stable — 같은 묶음 안에서는 부모가 정한 순서 유지)
  const absentRank = (m: Member) => (m.on_leave ? 2 : m.is_injured ? 1 : 0);
  const absentSorted = [...byStatus.absent].sort(
    (a, b) => absentRank(a) - absentRank(b),
  );
  const absentInjured = byStatus.absent.filter(
    (m) => m.is_injured && !m.on_leave,
  ).length;
  const absentOnLeave = byStatus.absent.filter((m) => m.on_leave).length;
  return (
    <div className="flex flex-col gap-3">
      {/* 전체 참여 — 참석 드롭 타깃 */}
      <DropSection
        label="전체 참여"
        count={full.length}
        status="attending"
        dotColor="#22C55E"
        dragging={dragging}
        hoverClass="ring-2 ring-green-400"
        onDrop={handleDrop}
        readonly={readonly}
        pointerOver={pdrag?.overStatus === "attending"}
      >
        {full.length === 0 ? (
          <span className="text-sm text-suaza-ink-faint">—</span>
        ) : (
          full.map((m) => (
            <Chip
              key={m.id}
              member={m}
              chipClass="border-green-300 text-suaza-ink"
              onDragStateChange={setDragging}
              readonly={readonly}
              isTouch={isTouch}
              pointerDrag={pointerDrag}
              onClick={onMemberClick ? () => handleMemberClick(m) : undefined}
            />
          ))
        )}
      </DropSection>

      {/* 일부 참여 — 드롭 타깃 아님(쿼터는 본인이 선택). 끌어내기만 가능.
          DropSection 과 동일한 패딩/테두리로 좌측 정렬을 맞춤. */}
      {partial.length > 0 && (
        <div className="flex flex-col gap-2 p-1.5 border border-transparent">
          <span className="self-start inline-flex items-center gap-1.5 text-base font-bold text-suaza-ink">
            <span
              className="shrink-0 w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: "#22C55E" }}
            />
            일부 참여 {partial.length}
          </span>
          {/* 멤버별 칸: 이름 + 참여 쿼터 세그먼트 바.
              칸을 이름 칩 폭에 맞춰(flex, 고정폭 X) 바가 이름 폭과 동일해진다. */}
          <div className={CHIP_GRID_CLS}>
            {partial.map((m) => (
              <div key={m.id} className="flex flex-col items-center gap-1 min-w-0">
                <Chip
                  member={m}
                  chipClass="border-green-300 text-suaza-ink"
                  onDragStateChange={setDragging}
                  readonly={readonly}
                  isTouch={isTouch}
                  pointerDrag={pointerDrag}
                  onClick={onMemberClick ? () => handleMemberClick(m) : undefined}
                />
                <QuarterSegments
                  quarters={m.attending_quarters ?? null}
                  totalQuarters={totalQuarters}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 불참 / 미정 — 전체·일부 참여와 같은 레벨의 드롭 섹션 */}
      <DropSection
        label="불참"
        count={byStatus.absent.length}
        status="absent"
        dotColor="#EF3E3E"
        dragging={dragging}
        hoverClass="ring-2 ring-red-400"
        onDrop={handleDrop}
        readonly={readonly}
        pointerOver={pdrag?.overStatus === "absent"}
        headerRight={
          absentInjured + absentOnLeave > 0 ? (
            <span className="flex items-center gap-2.5 text-[11px] text-suaza-ink-muted">
              {absentInjured > 0 && (
                <span className="inline-flex items-center gap-1">
                  <InjuryBadge inline />
                  부상 {absentInjured}
                </span>
              )}
              {absentOnLeave > 0 && (
                <span className="inline-flex items-center gap-1">
                  <OnLeaveBadge inline />
                  장기불참 {absentOnLeave}
                </span>
              )}
            </span>
          ) : undefined
        }
      >
        {byStatus.absent.length === 0 ? (
          <span className="text-sm text-suaza-ink-faint">—</span>
        ) : (
          absentSorted.map((m) => (
            <Chip
              key={m.id}
              member={m}
              onDragStateChange={setDragging}
              readonly={readonly}
              isTouch={isTouch}
              pointerDrag={pointerDrag}
            />
          ))
        )}
      </DropSection>

      <DropSection
        label="미정"
        count={byStatus.undecided.length}
        status="undecided"
        dotColor="#9CA3AF"
        dragging={dragging}
        hoverClass="ring-2 ring-gray-400"
        onDrop={handleDrop}
        readonly={readonly}
        pointerOver={pdrag?.overStatus === "undecided"}
      >
        {byStatus.undecided.length === 0 ? (
          <span className="text-sm text-suaza-ink-faint">—</span>
        ) : (
          byStatus.undecided.map((m) => (
            <Chip
              key={m.id}
              member={m}
              onDragStateChange={setDragging}
              readonly={readonly}
              isTouch={isTouch}
              pointerDrag={pointerDrag}
            />
          ))
        )}
      </DropSection>

      <div className="h-px bg-suaza-border my-1" />

      <DropSection
        label="미투표"
        count={nonVoters.length}
        status={null}
        dotColor="#D1D5DB"
        dragging={dragging}
        hoverClass="ring-2 ring-gray-400"
        onDrop={handleDrop}
        readonly={readonly}
        pointerOver={pdrag?.overStatus === null}
      >
        {nonVoters.length === 0 ? (
          <span className="text-sm text-suaza-ink-faint">—</span>
        ) : (
          nonVoters.map((m) => (
            <Chip
              key={m.id}
              member={m}
              onDragStateChange={setDragging}
              muted
              readonly={readonly}
              isTouch={isTouch}
              pointerDrag={pointerDrag}
            />
          ))
        )}
      </DropSection>

      {/* 포인터 드래그 고스트 — 손가락을 따라다님.
          롱프레스로 "잡혔다"는 느낌을 주기 위해 살짝 확대 + 강한 그림자/하이라이트. */}
      {pdrag && (
        <div
          className="fixed z-50 pointer-events-none -translate-x-1/2 -translate-y-1/2 px-2.5 py-0.5 rounded-full text-xs font-medium text-suaza-ink bg-red-50 border border-suaza-border"
          style={{
            left: pdrag.x,
            top: pdrag.y,
            // 부드럽게 퍼지는 다층 그림자 (그라데이션처럼 자연스럽게)
            boxShadow:
              "0 12px 26px rgba(0,0,0,0.30), 0 5px 10px rgba(0,0,0,0.20), 0 2px 4px rgba(0,0,0,0.12)",
          }}
        >
          {pdrag.name}
        </div>
      )}
    </div>
  );
}

type PointerDrag = {
  onStart: (member: Member, e: React.PointerEvent) => void;
  onMove: (e: React.PointerEvent) => void;
  onEnd: (e: React.PointerEvent) => void;
} | null;

function DropSection({
  label,
  count,
  status,
  dotColor,
  dragging,
  hoverClass,
  onDrop,
  readonly,
  pointerOver = false,
  headerRight,
  children,
}: {
  label: string;
  count: number;
  status: Status;
  /** 헤더 라벨 앞 컬러 점 (일반 회원 화면과 동일한 시각 표시). 미지정 시 점 없음. */
  dotColor?: string;
  dragging: boolean;
  hoverClass: string;
  onDrop: (playerId: string, status: Status) => void;
  readonly?: boolean;
  /** 포인터(터치) 드래그가 이 섹션 위에 올라온 상태 */
  pointerOver?: boolean;
  /** 헤더 우측 보조 표기 (예: 불참의 부상·장기불참 인원 범례) */
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [over, setOver] = useState(false);
  const highlight = over || pointerOver;
  return (
    <div
      data-drop-status={encodeStatus(status)}
      onDragOver={
        readonly
          ? undefined
          : (e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (!over) setOver(true);
            }
      }
      onDragLeave={readonly ? undefined : () => setOver(false)}
      onDrop={
        readonly
          ? undefined
          : (e) => {
              e.preventDefault();
              setOver(false);
              const playerId = e.dataTransfer.getData("text/plain");
              if (playerId) onDrop(playerId, status);
            }
      }
      className={`flex flex-col gap-1.5 p-1.5 rounded-md border border-dashed transition ${
        dragging ? "border-suaza-border" : "border-transparent"
      } ${highlight ? hoverClass + " bg-blue-50" : ""}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-base font-bold text-suaza-ink">
          {dotColor && (
            <span
              className="shrink-0 w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: dotColor }}
            />
          )}
          {label} {count}
        </span>
        {headerRight}
      </div>
      <div className={`${CHIP_GRID_CLS} mt-1 min-h-[24px]`}>{children}</div>
    </div>
  );
}

// 이름 캡슐 격자 — 모든 캡슐을 같은 폭으로 맞춘다(모바일 약 5칸, 넓은 화면은 자동으로 더 많이).
// 세로 간격은 캡슐 모서리에 얹히는 부상·장기불참 배지가 윗줄과 닿지 않을 만큼 둔다.
const CHIP_GRID_CLS =
  "grid grid-cols-[repeat(auto-fill,minmax(52px,1fr))] gap-x-1.5 gap-y-2";

// 참여 쿼터 세그먼트 바 — 쿼터 선택기와 비슷하게, 참여 쿼터는 초록 채움/그 외 회색.
// quarters == null 이면 전체 참여(모두 채움).
function QuarterSegments({
  quarters,
  totalQuarters,
}: {
  quarters: number[] | null;
  totalQuarters: number;
}) {
  return (
    <div className="flex w-[85%] gap-px">
      {Array.from({ length: totalQuarters }, (_, i) => {
        const on = quarters == null || quarters.includes(i + 1);
        return (
          <span
            key={i}
            className={`flex-1 h-1.5 first:rounded-l-sm last:rounded-r-sm ${
              on ? "bg-green-500" : "bg-gray-200"
            }`}
          />
        );
      })}
    </div>
  );
}

function Chip({
  member,
  chipClass = "border-suaza-border text-suaza-ink-muted",
  onDragStateChange,
  muted,
  readonly,
  isTouch,
  pointerDrag,
  onClick,
}: {
  member: Member;
  chipClass?: string;
  onDragStateChange: (dragging: boolean) => void;
  muted?: boolean;
  readonly?: boolean;
  /** 터치 기기 여부 — 네이티브 draggable 을 끄고 포인터 드래그를 사용 */
  isTouch?: boolean;
  pointerDrag?: PointerDrag;
  /** 칩 클릭 (드래그가 아닌 탭) — 매니저 쿼터 편집 등. 드래그와 충돌하지 않게 호출부에서 처리. */
  onClick?: () => void;
}) {
  const usePointer = !!isTouch && !readonly && !!pointerDrag;
  // 마우스(비터치)에서만 네이티브 HTML5 드래그 사용
  const nativeDraggable = !readonly && !isTouch;
  return (
    <span
      draggable={nativeDraggable}
      onDragStart={
        nativeDraggable
          ? (e) => {
              e.dataTransfer.setData("text/plain", member.id);
              e.dataTransfer.effectAllowed = "move";
              setTimeout(() => onDragStateChange(true), 0);
            }
          : undefined
      }
      onDragEnd={nativeDraggable ? () => onDragStateChange(false) : undefined}
      onPointerDown={
        usePointer ? (e) => pointerDrag!.onStart(member, e) : undefined
      }
      onPointerMove={usePointer ? pointerDrag!.onMove : undefined}
      onPointerUp={usePointer ? pointerDrag!.onEnd : undefined}
      onPointerCancel={usePointer ? pointerDrag!.onEnd : undefined}
      onClick={onClick}
      // touch-action: pan-y — 세로 스크롤은 네이티브(관성 포함)에 맡긴다.
      // 스크롤이 시작되면 브라우저가 pointercancel 을 보내 롱프레스가 취소되고,
      // 롱프레스가 확정된(드래그) 동안에만 touchmove 를 preventDefault 해 스크롤을 막는다.
      style={usePointer ? { touchAction: "pan-y" } : undefined}
      className={`select-none ${
        readonly
          ? "cursor-default"
          : onClick
            ? "cursor-pointer active:cursor-grabbing"
            : "cursor-grab active:cursor-grabbing"
      } relative flex items-center justify-center w-full h-6 px-0.5 rounded-full text-xs border bg-white ${
        readonly ? "" : "hover:bg-gray-50"
      } ${chipClass} ${muted ? "opacity-80" : ""}`}
    >
      {/* 배지는 캡슐 왼쪽 위 모서리에 얹어 캡슐 폭에 영향을 주지 않는다.
          장기불참이 부상보다 우선(둘 다면 장기불참만 표기). */}
      {member.on_leave ? (
        <OnLeaveBadge />
      ) : member.is_injured ? (
        <InjuryBadge />
      ) : null}
      <span className="truncate">{member.name}</span>
    </span>
  );
}

// 캡슐 모서리에 얹는 배지 위치. inline 이면 범례용으로 흐름 안에 그린다.
const CORNER_BADGE_CLS =
  "absolute -top-[5px] -left-[3px] ring-[1.5px] ring-suaza-bg";

// 부상 표기용 빨강 + 배지 (사각)
function InjuryBadge({ inline = false }: { inline?: boolean }) {
  return (
    <span
      className={`shrink-0 inline-flex items-center justify-center w-3.5 h-3.5 rounded-[4px] bg-suaza-accent text-white ${
        inline ? "" : CORNER_BADGE_CLS
      }`}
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

// 장기불참 표기용 회색 금지 배지 (원형) — 부상 배지와 모양·밝기로 구분된다.
function OnLeaveBadge({ inline = false }: { inline?: boolean }) {
  return (
    <span
      className={`shrink-0 inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-[#4B5563] text-white ${
        inline ? "" : CORNER_BADGE_CLS
      }`}
      role="img"
      aria-label="장기불참"
      title="장기불참"
    >
      <svg
        viewBox="0 0 24 24"
        className="w-2.5 h-2.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        aria-hidden
      >
        <circle cx="12" cy="12" r="8" />
        <path d="M6.5 6.5l11 11" />
      </svg>
    </span>
  );
}
