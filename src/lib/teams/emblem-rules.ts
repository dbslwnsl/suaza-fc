// 팀 엠블럼(팀 이미지) 파일 규칙 — 팀 생성과 팀 설정이 같이 쓴다.
// 모바일 mobile/src/lib/team-emblem.ts 와 같은 규칙. 한쪽을 고치면 다른 쪽도 같이 고칠 것.

export const MAX_EMBLEM_BYTES = 5 * 1024 * 1024;

export const EMBLEM_EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** `<input type="file" accept>` 에 넣는 값. */
export const EMBLEM_ACCEPT = Object.keys(EMBLEM_EXT_BY_MIME).join(",");

/** 문제가 없으면 null, 있으면 안내 문구. */
export function checkEmblemFile(file: File | null | undefined): string | null {
  if (!file || file.size === 0) return "팀 이미지를 선택해 주세요";
  if (file.size > MAX_EMBLEM_BYTES) return "5MB 이하 이미지만 업로드 가능합니다";
  if (!EMBLEM_EXT_BY_MIME[file.type]) return "JPG/PNG/WEBP 만 가능합니다";
  return null;
}
