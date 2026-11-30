// ============================================================
// KST 고정 날짜 포맷
//
// 웹은 Intl.DateTimeFormat 에 timeZone: "Asia/Seoul" 을 넘겨 KST 로 고정한다.
// 앱에서는 그 방식을 믿을 수 없다 — Hermes 는 ICU 가 제한적이라 timeZone 옵션이
// 조용히 무시될 수 있고, 그러면 기기 타임존에 따라 경기 시간이 웹과 다르게 보인다.
//
// 그래서 +09:00 을 직접 더한 뒤 UTC 게터로 읽는다. KST 는 서머타임이 없는 고정
// 오프셋이라 이 방식이 성립한다. 다른 타임존으로 확장할 수는 없다.
// ============================================================

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

export type KstParts = {
  year: number;
  month: number;
  day: number;
  weekday: string;
  /** 2자리 0 패딩 */
  hour: string;
  /** 2자리 0 패딩 */
  minute: string;
};

/** ISO 문자열을 KST 기준 조각으로 쪼갠다. 기기 타임존과 무관하게 웹과 같은 표기가 나온다. */
export function kstParts(iso: string): KstParts {
  const d = new Date(new Date(iso).getTime() + KST_OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    weekday: WEEKDAYS[d.getUTCDay()],
    hour: String(d.getUTCHours()).padStart(2, "0"),
    minute: String(d.getUTCMinutes()).padStart(2, "0"),
  };
}

/** `9월 13일 (토) 19:00` — 연도가 필요 없는 목록용. */
export function formatShortDate(iso: string): string {
  const p = kstParts(iso);
  return `${p.month}월 ${p.day}일 (${p.weekday}) ${p.hour}:${p.minute}`;
}

/** `2026년 9월 13일 (토) 19:00` — 웹 홈·지난경기 카드와 같은 표기. */
export function formatLongDate(iso: string): string {
  const p = kstParts(iso);
  return `${p.year}년 ${p.month}월 ${p.day}일 (${p.weekday}) ${p.hour}:${p.minute}`;
}

/** `2026.09.13 19:00` — 공지 목록·모달. 웹 notice-card.tsx 와 같은 표기. */
export function formatStampDate(iso: string): string {
  const p = kstParts(iso);
  const month = String(p.month).padStart(2, "0");
  const day = String(p.day).padStart(2, "0");
  return `${p.year}.${month}.${day} ${p.hour}:${p.minute}`;
}
