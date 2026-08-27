import { supabase } from "./supabase";

// ============================================================
// 경기 댓글
//
// post_comments 와 달리 parent_id 가 있어 답글이 된다(0026).
// 한 단계만 쓴다 — 답글의 답글은 웹에서도 만들지 않는다.
// ============================================================

export type MatchComment = {
  id: string;
  parent_id: string | null;
  content: string;
  created_at: string;
  author_id: string;
  author: { name: string } | null;
  /** 이 댓글에 달린 답글. parent_id 로 묶어 넣는다. */
  replies: MatchComment[];
};

const COLUMNS =
  "id, parent_id, content, created_at, author_id, author:profiles!match_comments_author_id_fkey(name)";

type Raw = Omit<MatchComment, "author" | "replies"> & {
  author: { name: string } | { name: string }[] | null;
};

/** 평면 목록을 부모-답글 구조로 묶는다. */
export async function getMatchComments(matchId: string): Promise<MatchComment[]> {
  const { data, error } = await supabase
    .from("match_comments")
    .select(COLUMNS)
    .eq("match_id", matchId)
    .order("created_at", { ascending: true });

  if (error) throw error;

  const flat = ((data ?? []) as unknown as Raw[]).map((r) => ({
    ...r,
    author: Array.isArray(r.author) ? (r.author[0] ?? null) : r.author,
    replies: [] as MatchComment[],
  }));

  const byId = new Map(flat.map((c) => [c.id, c]));
  const roots: MatchComment[] = [];

  for (const c of flat) {
    if (c.parent_id) {
      // 부모가 지워졌으면 최상위로 올린다. 화면에서 사라지지 않게.
      const parent = byId.get(c.parent_id);
      if (parent) parent.replies.push(c);
      else roots.push(c);
    } else {
      roots.push(c);
    }
  }
  return roots;
}

/** 모든 댓글 id — 좋아요를 한 번에 읽을 때 쓴다. */
export function allIds(comments: MatchComment[]): string[] {
  const out: string[] = [];
  for (const c of comments) {
    out.push(c.id);
    for (const r of c.replies) out.push(r.id);
  }
  return out;
}

export async function addMatchComment(
  matchId: string,
  content: string,
  parentId: string | null = null,
): Promise<void> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("로그인이 필요합니다.");

  const body = content.trim();
  if (!body) throw new Error("내용을 입력해 주세요.");

  const { error } = await supabase.from("match_comments").insert({
    match_id: matchId,
    author_id: auth.user.id,
    parent_id: parentId,
    content: body,
  });
  if (error) throw error;
}

/** 본인 댓글 삭제. 스태프 삭제는 mc_delete_manager 가 따로 허용한다. */
export async function deleteMatchComment(id: string): Promise<void> {
  const { error } = await supabase.from("match_comments").delete().eq("id", id);
  if (error) throw error;
}
