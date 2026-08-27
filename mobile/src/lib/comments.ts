import { supabase } from "./supabase";

export type Comment = {
  id: string;
  content: string;
  created_at: string;
  author_id: string;
  author: { name: string } | null;
};

const COLUMNS =
  "id, content, created_at, author_id, author:profiles!post_comments_author_id_fkey(name)";

function normalize(rows: unknown): Comment[] {
  return ((rows ?? []) as unknown as (Omit<Comment, "author"> & {
    author: { name: string }[] | { name: string } | null;
  })[]).map((r) => ({
    ...r,
    author: Array.isArray(r.author) ? (r.author[0] ?? null) : r.author,
  }));
}

export async function getComments(postId: string): Promise<Comment[]> {
  const { data, error } = await supabase
    .from("post_comments")
    .select(COLUMNS)
    .eq("post_id", postId)
    .order("created_at", { ascending: true });

  if (error) throw error;
  return normalize(data);
}

/**
 * 댓글 작성. RLS(pc_insert_self)가 author_id = auth.uid() 를 강제하므로
 * 남의 이름으로는 쓸 수 없다.
 */
export async function addComment(postId: string, content: string): Promise<void> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("로그인이 필요합니다.");

  const body = content.trim();
  if (!body) throw new Error("내용을 입력해 주세요.");

  const { error } = await supabase.from("post_comments").insert({
    post_id: postId,
    author_id: auth.user.id,
    content: body,
  });
  if (error) throw error;
}

/** 본인 댓글 삭제. 스태프 삭제는 pc_delete_manager 가 따로 허용한다. */
export async function deleteComment(id: string): Promise<void> {
  const { error } = await supabase.from("post_comments").delete().eq("id", id);
  if (error) throw error;
}
