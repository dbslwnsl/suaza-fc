"use client";

import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from "react";
import { TeamColorFill, TeamColorText } from "@/components/team-color";

type IntraColorsContextValue = {
  colorA: string;
  colorB: string;
  setColorA: (color: string) => void;
  setColorB: (color: string) => void;
};

const IntraColorsContext = createContext<IntraColorsContextValue | null>(null);

/**
 * 자체전 A·B 팀 유니폼 색을 페이지 트리 내에서 공유한다.
 * - TeamBuilder 의 색 선택이 즉시 VSCard 상단 동그라미에도 반영되도록 한다.
 * - 서버 액션은 백그라운드로 진행되므로, server revalidate 응답을 기다리지 않는다.
 */
export function IntraTeamColorsProvider({
  initialA,
  initialB,
  children,
}: {
  initialA: string;
  initialB: string;
  children: ReactNode;
}) {
  const [colorA, setColorA] = useState(initialA);
  const [colorB, setColorB] = useState(initialB);
  return (
    <IntraColorsContext.Provider
      value={{ colorA, colorB, setColorA, setColorB }}
    >
      {children}
    </IntraColorsContext.Provider>
  );
}

export function useIntraTeamColors(): IntraColorsContextValue | null {
  return useContext(IntraColorsContext);
}

/**
 * 자체전 VSCard 의 A·B 팀 동그라미. Provider 가 있으면 context 색을 즉시 반영,
 * 없으면 서버 prop(fallbackColor) 그대로 표시.
 */
export function IntraTeamCircle({
  letter,
  subtitle,
  fallbackColor,
}: {
  letter: "A" | "B";
  subtitle: string;
  fallbackColor: string;
}) {
  const ctx = useIntraTeamColors();
  const color =
    ctx == null
      ? fallbackColor
      : letter === "A"
        ? ctx.colorA
        : ctx.colorB;
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative overflow-hidden w-16 h-16 desktop:w-24 desktop:h-24 rounded-full flex items-center justify-center">
        <TeamColorFill color={color} />
        <TeamColorText
          color={color}
          className="text-2xl desktop:text-4xl font-bold"
        >
          {letter}
        </TeamColorText>
      </div>
      <span className="text-sm desktop:text-lg font-bold text-suaza-ink text-center break-keep">
        {subtitle}
      </span>
    </div>
  );
}
