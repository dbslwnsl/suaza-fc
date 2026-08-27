import { supabase } from "./supabase";

export type Post = {
  id: string;
  title: string;
  content: string;
  category: string;
  is_notice: boolean;
  created_at: string;
  author_id: string;
  author: { name: string; avatar_url: string | null } | null;
};

/** 웹 src/lib/board/helpers.ts 의 POST_CATEGORIES / CATEGORY_LABEL 과 같다. */
export const POST_CATEGORIES = ["notice", "free", "tactics", "qna"] as const;
export type PostCategory = (typeof POST_CATEGORIES)[number];

export const DEFAULT_CATEGORY: PostCategory = "free";

export const CATEGORY_LABEL: Record<string, string> = {
  notice: "공지",
  free: "자유",
  tactics: "훈련",
  qna: "질문",
};

/** 직책자만 쓸 수 있는 카테고리. 웹 STAFF_ONLY_CATEGORIES 와 같다. */
const STAFF_ONLY_CATEGORIES: string[] = ["notice"];

/** 일반회원(title=player)이 아닌 직책자 여부. */
export function isStaffTitle(title?: string | null): boolean {
  return !!title && title !== "player";
}

export function canUseCategory(category: string, title?: string | null): boolean {
  if (STAFF_ONLY_CATEGORIES.includes(category)) return isStaffTitle(title);
  return true;
}

/**
 * 홈 노출(is_notice) 체크 가능 여부. 웹 canHomeExpose 와 같다.
 * 매니저는 모든 카테고리, 감독·코치는 훈련(tactics) 글에 한해 가능.
 *
 * 화면 표시용 판단이다. 실제 강제는 DB 정책이 한다(0057).
 */
export function canHomeExpose(
  role: string | null | undefined,
  title: string | null | undefined,
  category: string,
): boolean {
  if (role === "manager") return true;
  return (title === "head_coach" || title === "coach") && category === "tactics";
}

const COLUMNS =
  "id, title, content, category, is_notice, created_at, author_id, author:profiles!posts_author_id_fkey(name, avatar_url)";

function normalize(rows: unknown): Post[] {
  return ((rows ?? []) as unknown as (Omit<Post, "author"> & {
    author: { name: string; avatar_url: string | null }[] | { name: string; avatar_url: string | null } | null;
  })[]).map((r) => ({
    ...r,
    // PostgREST 는 관계를 배열로 줄 때가 있다. 둘 다 받는다.
    author: Array.isArray(r.author) ? (r.author[0] ?? null) : r.author,
  }));
}

export async function getPosts(teamId: string, limit = 50): Promise<Post[]> {
  const { data, error } = await supabase
    .from("posts")
    .select(COLUMNS)
    .eq("team_id", teamId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return normalize(data);
}

/** 홈에 띄울 공지 몇 건. */
export async function getNotices(teamId: string, limit = 3): Promise<Post[]> {
  const { data, error } = await supabase
    .from("posts")
    .select(COLUMNS)
    .eq("team_id", teamId)
    .eq("is_notice", true)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return normalize(data);
}

export async function getPost(id: string): Promise<Post | null> {
  const { data, error } = await supabase
    .from("posts")
    .select(COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) throw error;
  return data ? normalize([data])[0] : null;
}

export function formatRelative(iso: string): string {
  const then = new Date(iso).getTime();
  const diffMin = Math.floor((Date.now() - then) / 60000);
  if (diffMin < 1) return "방금";
  if (diffMin < 60) return diffMin + "분 전";
  const h = Math.floor(diffMin / 60);
  if (h < 24) return h + "시간 전";
  const d = Math.floor(h / 24);
  if (d < 7) return d + "일 전";
  const dt = new Date(iso);
  return dt.getMonth() + 1 + "월 " + dt.getDate() + "일";
}

/**
 * 글 작성. RLS 가 최종 판정한다 —
 *   posts_insert_self : 본인 글 + 그 팀 멤버
 *   posts_write_guard : 카테고리·홈노출 권한 (0057, restrictive)
 * 화면에서 옵션을 숨기는 것은 편의일 뿐이고, 권한이 없으면 DB 가 거부한다.
 */
export async function createPost(input: {
  teamId: string;
  title: string;
  content: string;
  category: string;
  isNotice: boolean;
}): Promise<string> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("로그인이 필요합니다.");

  const title = input.title.trim();
  const content = input.content.trim();
  if (!title) throw new Error("제목을 입력해 주세요.");
  if (!content) throw new Error("내용을 입력해 주세요.");

  const { data, error } = await supabase
    .from("posts")
    .insert({
      team_id: input.teamId,
      author_id: auth.user.id,
      title,
      content,
      category: input.category,
      is_notice: input.isNotice,
    })
    .select("id")
    .single();

  if (error) throw error;
  return (data as { id: string }).id;
}

/**
 * 글 수정.
 * RLS 가 판정한다 — 본인 글은 posts_update_self_or_president,
 * 타인 글은 회장(is_president)만. 카테고리·홈노출은 0057 이 검사한다.
 */
export async function updatePost(
  id: string,
  fields: { title: string; content: string; category: string; isNotice: boolean },
): Promise<void> {
  const title = fields.title.trim();
  const content = fields.content.trim();
  if (!title) throw new Error("제목을 입력해 주세요.");
  if (!content) throw new Error("내용을 입력해 주세요.");

  const { error } = await supabase
    .from("posts")
    .update({
      title,
      content,
      category: fields.category,
      is_notice: fields.isNotice,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) throw error;
}

/** 글 삭제. 본인 글 또는 회장만 — RLS(posts_delete_self_or_president)가 판정한다. */
export async function deletePost(id: string): Promise<void> {
  const { error } = await supabase.from("posts").delete().eq("id", id);
  if (error) throw error;
}

/**
 * 이 글을 수정·삭제할 수 있는지 (화면 표시용).
 * 웹 0030 과 같은 기준 — 본인이거나 회장.
 * 실제 판정은 RLS 가 한다. 버튼을 숨기는 것으로 권한을 대신하지 않는다.
 */
export function canModifyPost(
  post: { author_id?: string | null },
  myId: string | undefined,
  myTitle: string | null | undefined,
): boolean {
  if (!myId) return false;
  return post.author_id === myId || myTitle === "president";
}
