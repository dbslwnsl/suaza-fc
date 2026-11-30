import type { ReactNode } from "react";
import { PaintedColor } from "@/components/team-color-canvas";

// ============================================================
// 유니폼 색 그리기 — 삼성 인터넷 다크 모드에서도 색이 그대로 보이게 한다.
//
// 삼성 인터넷은 다크 모드에서 사이트의 다크 테마를 쓰지 않는다. 라이트 테마를
// 받아서(prefers-color-scheme: light) 브라우저가 색을 직접 어둡게 바꾼다.
// 사용자가 고른 유니폼 색도 같이 바뀌어서 흰 유니폼이 검게, 검은 유니폼이 희게
// 보인다. 실기기(Samsung Internet 31)에서 방식별로 확인한 결과:
//
//   배경색 / gradient / mask   흰색→어두운 회색, 주황→검붉은색
//   SVG 도형 / <img>           흰색→회색, 검정→밝은 회색
//   버튼 안의 배경색           검정→흰색
//   글자                       검정→흰색 (밝은 글자는 그대로)
//   canvas                     네 색 모두 그대로
//
// 그래서 유니폼 색은 canvas 로 칠한다(team-color-canvas.tsx).
// canvas 는 자바스크립트가 돈 뒤에 그려지므로, 그 전까지는 같은 자리에 배경색·SVG
// 로 대체 표시를 깔아 두고 canvas 가 그려지면 숨긴다.
//
// 유니폼 색을 화면에 칠할 때는 style={{ backgroundColor }} 나 fill 을 직접 쓰지
// 말고 이 파일의 컴포넌트를 쓸 것.
// ============================================================

/** 밝은 색 위에 올리는 글자·표시의 색. 토큰(text-suaza-ink)은 다크 모드에서 밝아지므로 고정값을 쓴다. */
const INK_ON_LIGHT = "#121726";
/** 아주 어두운 색이 어두운 화면에 묻히지 않도록 두르는 선의 색. */
const DARK_EDGE = "#737a8c";

/** hex 색상의 밝기 판단 (Rec. 601 luma > 200 이면 밝은 색). */
export function isLightHex(hex: string): boolean {
  return luma(hex) > 200;
}

function isVeryDark(hex: string): boolean {
  return luma(hex) < 60;
}

function luma(hex: string): number {
  const m = hex.match(/^#([0-9A-Fa-f]{6})$/);
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 0xff;
  const g = (n >> 8) & 0xff;
  const b = n & 0xff;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * 부모를 유니폼 색으로 채우는 층.
 * 부모에는 `relative overflow-hidden` 과 원하는 모서리(`rounded-full` 등)를 주고,
 * 이 위에 올릴 내용에는 `relative` 를 준다.
 */
export function TeamColorFill({
  color,
  check,
}: {
  color: string;
  /** true 면 가운데에 선택 표시(체크)를 같이 그린다. */
  check?: boolean;
}) {
  return (
    <>
      <PaintedColor
        color={color}
        check={check ? (isLightHex(color) ? INK_ON_LIGHT : "#ffffff") : undefined}
      />
      <span
        aria-hidden="true"
        className="absolute inset-0 peer-data-[painted]:invisible"
        style={{ backgroundColor: color }}
      />
    </>
  );
}

/**
 * 색 선택 칸(동그라미)의 내용물 — 색 채움 + 선택 테두리.
 * 부모에는 `relative rounded-full` 과 크기를 준다. 테두리가 바깥으로 나가므로
 * 부모에 `overflow-hidden` 을 주면 안 된다.
 *
 * 테두리는 SVG 선으로 그린다. 색을 테마 토큰(suaza-ink)에 맡겨야 라이트에서는
 * 어둡게, 다크에서는 밝게 나오는데, canvas 는 토큰을 따라가지 못하고 삼성
 * 인터넷이 뒤집어 주지도 않는다. ring/outline/border 는 삼성 인터넷에서 거의
 * 보이지 않았고, SVG 선이 가장 또렷했다.
 */
export function TeamColorSwatch({
  color,
  selected,
  gap = 1,
  check = false,
}: {
  color: string;
  selected: boolean;
  /** 칸과 선택 테두리 사이 간격(px) */
  gap?: number;
  /** 선택됐을 때 칸 안에 체크 표시도 그린다. */
  check?: boolean;
}) {
  return (
    <>
      <span className="absolute inset-0 rounded-full overflow-hidden">
        <TeamColorFill color={color} check={check && selected} />
      </span>
      {/* 아주 어두운 색은 어두운 화면에서 묻히므로 얇은 선을 두른다(유니폼 아이콘과 같은 색). */}
      {isVeryDark(color) && (
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
        >
          <circle
            cx="50"
            cy="50"
            r="50"
            fill="none"
            stroke={DARK_EDGE}
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
      {selected && (
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          className="absolute overflow-visible pointer-events-none text-suaza-ink"
          // 선(2px)의 중심이 칸 바깥 gap+1px 에 오도록 그 만큼 밖으로 넓힌다.
          style={{ inset: -(gap + 1) }}
        >
          <circle
            cx="50"
            cy="50"
            r="50"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
    </>
  );
}

/** 유니폼 색 위에 올리는 글자. 밝은 색 위에서는 어둡게, 그 외에는 희게. */
export function TeamColorText({
  color,
  className = "",
  children,
}: {
  color: string;
  className?: string;
  children: ReactNode;
}) {
  if (isLightHex(color)) {
    // 어두운 글자색은 삼성 인터넷이 밝게 뒤집어 흰 칸 위에서 사라진다.
    // 어두운 배경색을 글자 모양으로 잘라서 그리면 뒤집히지 않는다.
    return (
      <span
        className={`relative bg-clip-text text-transparent ${className}`}
        style={{ backgroundColor: INK_ON_LIGHT }}
      >
        {children}
      </span>
    );
  }
  return <span className={`relative text-white ${className}`}>{children}</span>;
}

// 유니폼 상의 실루엣 두 가지. 화면마다 쓰던 모양을 그대로 유지한다.
const JERSEY = {
  /** 각진 작은 아이콘 — 팀 이름 아래, 경기 등록 화면 */
  mini: {
    d: "M9 3 L6 4 L3 7 L4 10.5 L7 10 L7 21 L17 21 L17 10 L20 10.5 L21 7 L18 4 L15 3 L14 4.5 L12 5 L10 4.5 Z",
    lightStroke: { color: DARK_EDGE, width: 0.6 },
    stroke: { color: "rgba(0,0,0,0.25)", width: 0.4 },
  },
  /** 둥근 목선 아이콘 — 팀 편성 */
  round: {
    d: "M8.6 3 L4 5.2 L2.2 9 L5.1 10.7 L6.5 9.5 V21 H17.5 V9.5 L18.9 10.7 L21.8 9 L20 5.2 L15.4 3 C15.4 4.5 13.9 5.4 12 5.4 C10.1 5.4 8.6 4.5 8.6 3 Z",
    lightStroke: { color: "rgba(0,0,0,0.28)", width: 0.9 },
    stroke: { color: "rgba(0,0,0,0.28)", width: 0.9 },
  },
} as const;

/**
 * 유니폼 상의 아이콘. className 으로 크기를 준다(예: "w-5 h-5").
 */
export function TeamJersey({
  color,
  variant = "mini",
  className = "",
}: {
  color: string;
  variant?: keyof typeof JERSEY;
  className?: string;
}) {
  const shape = JERSEY[variant];
  // 아주 어두운 색은 어두운 화면에서 묻히므로 회색 외곽선을 준다.
  const stroke = isLightHex(color)
    ? shape.lightStroke
    : isVeryDark(color)
      ? { color: DARK_EDGE, width: 0.6 }
      : shape.stroke;

  return (
    <span
      aria-hidden="true"
      className={`relative inline-block shrink-0 ${className}`}
    >
      <PaintedColor color={color} path={shape.d} stroke={stroke} />
      <svg
        viewBox="0 0 24 24"
        className="absolute inset-0 w-full h-full peer-data-[painted]:invisible"
        fill={color}
        stroke={stroke.color}
        strokeWidth={stroke.width}
        strokeLinejoin="round"
      >
        <path d={shape.d} />
      </svg>
    </span>
  );
}
