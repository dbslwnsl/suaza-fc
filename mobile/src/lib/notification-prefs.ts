import AsyncStorage from "@react-native-async-storage/async-storage";

// ============================================================
// 알림 종류별 수신 설정
//
// 웹은 localStorage 에 저장한다 — 기기별 설정이지 계정 설정이 아니다.
// 앱도 같은 성격이라 AsyncStorage 에 둔다. 민감한 값이 아니므로
// SecureStore 를 쓰지 않는다(세션 토큰과 달리 새어도 문제가 없다).
//
// 주의: 지금은 **표시와 저장만** 한다. 서버는 이 설정을 보지 않고
// 모든 구독에 발송한다. 종류별 필터링은 발송 쪽(sendPushToUsers)에
// 조건을 넣어야 완성되며 그건 별도 작업이다.
// ============================================================

const PREFS_KEY = "notification-prefs";

export type PrefItem = {
  key: string;
  title: string;
  desc: string;
  color: string;
  comingSoon?: boolean;
};

export type PrefSection = {
  section: string;
  items: PrefItem[];
};

/** 웹 notification-settings.tsx 의 목록과 같다. */
export const PREF_SECTIONS: PrefSection[] = [
  {
    section: "경기",
    items: [
      { key: "match_schedule", title: "경기 일정", desc: "새로운 경기가 등록될 때", color: "#22C55E" },
      { key: "team_change", title: "팀 편성", desc: "내 팀 배정이 정해지거나 바뀔 때", color: "#6366F1" },
      { key: "coach_note", title: "감독 전달사항", desc: "전달사항이 등록·수정될 때", color: "#1D2E3E" },
      { key: "coach_comment", title: "감독·코치 코멘트", desc: "내 카드에 코멘트·답글이 달릴 때", color: "#E11D48" },
      { key: "coach_comment_like", title: "코멘트 좋아요", desc: "내 코멘트에 좋아요가 눌릴 때", color: "#EC4899" },
      { key: "match_comment", title: "경기 댓글", desc: "경기에 새 댓글·답글이 달릴 때", color: "#0EA5E9" },
      { key: "match_comment_like", title: "경기 댓글 좋아요", desc: "내 경기 댓글에 좋아요가 눌릴 때", color: "#EC4899" },
      { key: "match_result", title: "경기 결과", desc: "경기 결과가 입력될 때", color: "#1E293B", comingSoon: true },
    ],
  },
  {
    section: "게시판",
    items: [
      { key: "new_post", title: "새 글", desc: "게시판에 새 글이 등록될 때", color: "#3B82F6" },
      { key: "comment", title: "새 댓글", desc: "내 글·댓글에 댓글이 달릴 때", color: "#F97316" },
      { key: "like", title: "좋아요", desc: "내 글·댓글에 좋아요가 눌릴 때", color: "#EC4899" },
      { key: "notice", title: "공지사항", desc: "운영자 공지가 등록될 때", color: "#EF4444" },
    ],
  },
];

export type Prefs = Record<string, boolean>;

/** 저장된 값이 없으면 전부 켜진 것으로 본다 — 웹과 같은 기본값. */
export async function loadPrefs(): Promise<Prefs> {
  const out: Prefs = {};
  for (const s of PREF_SECTIONS) {
    for (const it of s.items) out[it.key] = true;
  }

  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Prefs;
      for (const [k, v] of Object.entries(saved)) {
        if (typeof v === "boolean") out[k] = v;
      }
    }
  } catch {
    // 저장값이 깨졌으면 기본값으로 간다. 설정 하나 때문에 화면이 막히면 안 된다.
  }
  return out;
}

export async function savePrefs(prefs: Prefs): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // 저장 실패는 조용히 넘긴다. 다음에 다시 켜면 된다.
  }
}
