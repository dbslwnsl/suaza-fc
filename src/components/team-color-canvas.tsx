"use client";

import { useEffect, useRef } from "react";

/** canvas 내부 해상도. 가장 큰 사용처(96px 동그라미)에서도 가장자리가 깨지지 않을 크기. */
const SIZE = 192;
/** 유니폼 실루엣과 체크 표시가 쓰는 좌표계(24 x 24). */
const UNIT = 24;

/**
 * 색을 canvas 에 직접 칠한다. 부모를 꽉 채우며(absolute inset-0), 모양은 부모가
 * `rounded-full overflow-hidden` 으로 자르거나 `path` 로 준다.
 *
 * canvas 를 쓰는 이유는 team-color.tsx 머리말 참고 — 삼성 인터넷이 바꾸지 않는
 * 유일한 방식이다.
 *
 * 다 그리면 `data-painted` 를 붙인다. 형제 요소(대체 표시)는 Tailwind 의
 * `peer-data-[painted]:invisible` 로 그때 숨긴다.
 */
export function PaintedColor({
  color,
  path,
  stroke,
  check,
}: {
  color: string;
  /** 주면 이 모양(24x24 좌표의 SVG path)으로만 칠한다. 없으면 전체를 칠한다. */
  path?: string;
  /** path 의 외곽선 */
  stroke?: { color: string; width: number };
  /** 주면 가운데에 이 색으로 체크 표시를 그린다. */
  check?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const strokeColor = stroke?.color;
  const strokeWidth = stroke?.width;

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);

    if (path) {
      ctx.scale(SIZE / UNIT, SIZE / UNIT);
      const shape = new Path2D(path);
      ctx.fillStyle = color;
      ctx.fill(shape);
      if (strokeColor && strokeWidth) {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = strokeWidth;
        ctx.lineJoin = "round";
        ctx.stroke(shape);
      }
    } else {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, SIZE, SIZE);
    }

    if (check) {
      // 칸의 절반 크기로 가운데에 그린다 (기존 w-6 체크 / w-12 칸 비율).
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.translate(SIZE / 4, SIZE / 4);
      ctx.scale(SIZE / 2 / UNIT, SIZE / 2 / UNIT);
      ctx.strokeStyle = check;
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(20, 6);
      ctx.lineTo(9, 17);
      ctx.lineTo(4, 12);
      ctx.stroke();
    }

    canvas.dataset.painted = "";
  }, [color, path, strokeColor, strokeWidth, check]);

  return (
    <canvas
      ref={ref}
      width={SIZE}
      height={SIZE}
      aria-hidden="true"
      className="peer absolute inset-0 w-full h-full"
    />
  );
}
