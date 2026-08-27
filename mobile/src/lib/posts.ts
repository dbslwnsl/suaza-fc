import { supabase } from "./supabase";

export type Post = {
  id: string;
  title: string;
  content: string;
  category: string;
  is_notice: boolean;
  created_at: string;
  author: { name: string; avatar_url: string | null } | null;
};

/** 웹 src/lib/board/helpers.ts 의 카테고리 라벨과 같다. */
export const CATEGORY_LABEL: Record<string, string> = {
  free: "자유",
  notice: "공지",
  question: "질문",
  suggestion: "건의",
};

const COLUMNS =
  "id, title, content, category, is_notice, created_at, author:profiles!posts_author_id_fkey(name, avatar_url)";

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
