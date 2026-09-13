// ============================================================
// 인라인 SVG 아이콘 (data URI)
//
// 웹 하단탭(src/components/bottom-tabs.tsx)과 공지 라벨의 아이콘을 앱에서 같은
// 모양으로 낸다. expo-image 의 source 로 그대로 넘긴다.
//
// 왜 SVG 라이브러리를 안 쓰나 — react-native-svg 도 @expo/vector-icons 도 설치돼
// 있지 않다. react-native-svg 는 네이티브 모듈이라 추가하면 개발 빌드를 다시 만들어야
// 한다. expo-image 는 이미 있고 SVG data URI 를 iOS/Android/웹 모두에서 그린다.
//
// 왜 base64 인가 — expo-image 의 안드로이드 구현은 "data:" 로 시작하는 URI 를 전부
// 가로채 무조건 base64 로 디코드한다(Base64ModelLoader.kt). percent-encoding 으로
// 넣으면 디코드가 실패하는데 에러도 안 나고 빈 칸만 남는다. iOS·웹은 둘 다 되지만
// 안드로이드 때문에 base64 로 통일한다.
//
// btoa 는 Hermes 에 있다는 보장이 없어 쓰지 않는다. 아래 인코더는 ASCII 전용이므로
// SVG 문자열에 한글을 넣지 말 것.
// ============================================================

const BASE64_CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** ASCII 문자열 → base64. 아이콘 SVG 전용이라 멀티바이트는 다루지 않는다. */
function toBase64(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i += 3) {
    const c0 = input.charCodeAt(i);
    const c1 = i + 1 < input.length ? input.charCodeAt(i + 1) : NaN;
    const c2 = i + 2 < input.length ? input.charCodeAt(i + 2) : NaN;
    out += BASE64_CHARS[c0 >> 2];
    out += BASE64_CHARS[((c0 & 3) << 4) | (isNaN(c1) ? 0 : c1 >> 4)];
    out += isNaN(c1) ? "=" : BASE64_CHARS[((c1 & 15) << 2) | (isNaN(c2) ? 0 : c2 >> 6)];
    out += isNaN(c2) ? "=" : BASE64_CHARS[c2 & 63];
  }
  return out;
}

/** 웹 아이콘 5종이 공유하는 svg 껍데기. stroke 색만 갈아끼운다. */
function svgUri(body: string, stroke: string): string {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"' +
    ` fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round"` +
    ` stroke-linejoin="round">${body}</svg>`;
  return `data:image/svg+xml;base64,${toBase64(svg)}`;
}

/** 탭 아이콘은 활성/비활성 색이 다르다. 색이 URI 에 구워지므로 두 벌을 미리 만든다. */
export type IconPair = { active: string; inactive: string };

const TAB_ACTIVE = "#1d2e3e"; // suaza-button
const TAB_INACTIVE = "#737a8c"; // suaza-ink-muted

function tabIcon(body: string): IconPair {
  return { active: svgUri(body, TAB_ACTIVE), inactive: svgUri(body, TAB_INACTIVE) };
}

/** 웹 bottom-tabs.tsx 의 IconUsers / IconCalendar / IconHome / IconBoard / IconBell. */
export const TAB_ICONS = {
  members: tabIcon(
    '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>' +
      '<path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  ),
  matches: tabIcon(
    '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/>' +
      '<line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
  ),
  home: tabIcon(
    '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>' +
      '<polyline points="9 22 9 12 15 12 15 22"/>',
  ),
  board: tabIcon(
    '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>' +
      '<polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/>' +
      '<line x1="8" y1="17" x2="16" y2="17"/>',
  ),
  news: tabIcon(
    '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/>' +
      '<path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  ),
} as const;

/** 홈 공지 라벨의 확성기. 웹 notice-card.tsx 의 Megaphone (suaza-accent). */
export const MEGAPHONE_ICON = svgUri(
  '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
  "#ef3e3e",
);
