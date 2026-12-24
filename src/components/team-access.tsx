"use client";

import { createContext, useContext } from "react";

type TeamAccessValue = {
  /** 팀이 비활성 상태인가 */
  inactive: boolean;
  /** 현재 사용자가 팀 데이터를 수정할 수 있는가 (활성 팀이거나 앱 관리자) */
  canWrite: boolean;
};

const TeamAccessContext = createContext<TeamAccessValue>({
  inactive: false,
  canWrite: true,
});

/** 루트 레이아웃에서 서버가 판정한 팀 접근 상태를 클라이언트 컴포넌트에 내려준다. */
export function TeamAccessProvider({
  inactive,
  canWrite,
  children,
}: TeamAccessValue & { children: React.ReactNode }) {
  return (
    <TeamAccessContext.Provider value={{ inactive, canWrite }}>
      {children}
    </TeamAccessContext.Provider>
  );
}

/** 쓰기 UI(작성·수정·삭제·좋아요·투표) 노출 여부. 비활성 팀의 일반 회원은 false. */
export function useCanWrite(): boolean {
  return useContext(TeamAccessContext).canWrite;
}

/**
 * 쓰기 전용 UI(작성 폼·수정/삭제 메뉴 등)를 감싸, 쓰기 불가일 때 아예 렌더하지 않는다.
 *   const NewCommentForm = writeOnly(NewCommentFormImpl);
 */
export function writeOnly<P extends object>(Component: React.ComponentType<P>) {
  function WriteOnly(props: P) {
    const canWrite = useCanWrite();
    return canWrite ? <Component {...props} /> : null;
  }
  WriteOnly.displayName = `writeOnly(${Component.displayName ?? Component.name})`;
  return WriteOnly;
}
