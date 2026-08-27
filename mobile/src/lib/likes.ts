import { supabase } from "./supabase";

// ============================================================
// 좋아요
//
// 세 종류가 같은 모양이다 — (대상 id, user_id) 복합 기본키.
//   post_likes          post_id
//   comment_likes       comment_id  (게시글 댓글)
//   match_comment_likes comment_id  (경기 댓글)
//
// 토글은 "있으면 지우고 없으면 넣는다". 복합 기본키가 중복을 막으므로
// 경쟁 상태에서도 두 번 들어가지 않는다.
// ============================================================

export type LikeTarget = "post" | "comment" | "match_comment";

const TABLE: Record<LikeTarget, string> = {
  post: "post_likes",
  comment: "comment_likes",
  match_comment: "match_comment_likes",
};

const KEY: Record<LikeTarget, string> = {
  post: "post_id",
  comment: "comment_id",
  match_comment: "comment_id",
};

export type LikeState = {
  /** 대상 id → 좋아요 수 */
  counts: Record<string, number>;
  /** 내가 누른 대상 id 목록 */
  mine: Set<string>;
};

/**
 * 여러 대상의 좋아요를 한 번에 읽는다.
 * 목록 화면에서 항목마다 쿼리를 날리면 N+1 이 된다.
 */
export async function getLikes(
  target: LikeTarget,
  ids: string[],
): Promise<LikeState> {
  const empty: LikeState = { counts: {}, mine: new Set() };
  if (ids.length === 0) return empty;

  const { data: auth } = await supabase.auth.getUser();
  const myId = auth.user?.id;

  // Supabase 의 타입 추론은 select() 인자가 **리터럴**일 때만 동작한다.
  // 템플릿 문자열로 만들면 ParserError 가 되어 캐스팅이 막힌다.
  const res =
    target === "post"
      ? await supabase.from("post_likes").select("post_id, user_id").in("post_id", ids)
      : target === "comment"
        ? await supabase
            .from("comment_likes")
            .select("comment_id, user_id")
            .in("comment_id", ids)
        : await supabase
            .from("match_comment_likes")
            .select("comment_id, user_id")
            .in("comment_id", ids);

  if (res.error) throw res.error;

  const key = KEY[target];
  const counts: Record<string, number> = {};
  const mine = new Set<string>();

  for (const row of (res.data ?? []) as unknown as Record<string, string>[]) {
    const k = row[key];
    counts[k] = (counts[k] ?? 0) + 1;
    if (myId && row.user_id === myId) mine.add(k);
  }
  return { counts, mine };
}

/**
 * 좋아요 토글.
 * RLS 가 user_id = auth.uid() 를 강제하므로 남의 이름으로는 못 누른다.
 *
 * @returns 토글 후 내가 누른 상태인지
 */
export async function toggleLike(
  target: LikeTarget,
  id: string,
  liked: boolean,
): Promise<boolean> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("로그인이 필요합니다.");

  const table = TABLE[target];
  const key = KEY[target];

  if (liked) {
    const { error } = await supabase
      .from(table)
      .delete()
      .eq(key, id)
      .eq("user_id", auth.user.id);
    if (error) throw error;
    return false;
  }

  const { error } = await supabase
    .from(table)
    .insert({ [key]: id, user_id: auth.user.id });
  // 이미 눌러둔 상태였다면 복합 기본키 위반이 난다. 그건 실패가 아니다.
  if (error && error.code !== "23505") throw error;
  return true;
}
