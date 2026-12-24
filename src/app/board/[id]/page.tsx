import Link from "next/link";
import { notFound } from "next/navigation";
import { getTeamAccess } from "@/lib/team/access";
import { createClient } from "@/lib/supabase/server";
import { deletePost, updatePost } from "@/lib/board/actions";
import {
  CATEGORY_LABEL,
  DEFAULT_CATEGORY,
  categoryBadgeClass,
  formatPostDate,
  type PostCategory,
} from "@/lib/board/helpers";
import CommentSection, { type Comment } from "./comment-section";
import PostActions from "./post-actions";
import PostFields from "../post-fields";

type Post = {
  id: string;
  title: string;
  content: string;
  is_notice: boolean;
  category: PostCategory;
  author_id: string;
  created_at: string;
  updated_at: string;
  author: { name: string } | null;
};

export default async function PostDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; message?: string; edit?: string }>;
}) {
  const { id } = await params;
  const { error, message, edit } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: post }, { data: me }, { data: commentsRaw }] =
    await Promise.all([
      supabase
        .from("posts")
        .select(
          "id, title, content, is_notice, category, author_id, created_at, updated_at, author:profiles!posts_author_id_fkey(name)",
        )
        .eq("id", id)
        .single(),
      supabase
        .from("profiles")
        .select("role, title, name, avatar_url")
        .eq("id", user.id)
        .single(),
      supabase
        .from("post_comments")
        .select(
          "id, content, created_at, updated_at, author_id, parent_id, author:profiles!post_comments_author_id_fkey(name, avatar_url, title)",
        )
        .eq("post_id", id)
        .order("created_at", { ascending: true }),
    ]);

  // 좋아요 — 행 개수 = 좋아요 수, 본인 행 존재 = 내가 누름.
  // (마이그레이션 0044 미적용 등으로 테이블이 없으면 error 만 받고 0/false 로 처리)
  const { data: likeRows } = await supabase
    .from("post_likes")
    .select("user_id, user:profiles(name, avatar_url)")
    .eq("post_id", id);
  const likeRowsT = (likeRows ?? []) as unknown as {
    user_id: string;
    user: { name: string; avatar_url: string | null } | null;
  }[];
  const likeCount = likeRowsT.length;
  const likedByMe = likeRowsT.some((r) => r.user_id === user.id);
  const likers = likeRowsT.map((r) => ({
    id: r.user_id,
    name: r.user?.name ?? "(알 수 없음)",
    avatar_url: r.user?.avatar_url ?? null,
  }));

  // 댓글 좋아요 — 이 글의 댓글들에 대한 좋아요 행을 모아 댓글별 수/본인여부 계산.
  // (마이그레이션 0045 미적용 시 테이블이 없으면 빈 값으로 처리)
  const commentIds = (commentsRaw ?? []).map((c) => c.id as string);
  const likeCountByComment = new Map<string, number>();
  const likedCommentIds = new Set<string>();
  const likersByComment = new Map<
    string,
    { id: string; name: string; avatar_url: string | null }[]
  >();
  if (commentIds.length > 0) {
    const { data: commentLikeRows } = await supabase
      .from("comment_likes")
      .select("comment_id, user_id, user:profiles(name, avatar_url)")
      .in("comment_id", commentIds);
    for (const r of (commentLikeRows ?? []) as unknown as {
      comment_id: string;
      user_id: string;
      user: { name: string; avatar_url: string | null } | null;
    }[]) {
      likeCountByComment.set(
        r.comment_id,
        (likeCountByComment.get(r.comment_id) ?? 0) + 1,
      );
      if (r.user_id === user.id) likedCommentIds.add(r.comment_id);
      const arr = likersByComment.get(r.comment_id) ?? [];
      arr.push({
        id: r.user_id,
        name: r.user?.name ?? "(알 수 없음)",
        avatar_url: r.user?.avatar_url ?? null,
      });
      likersByComment.set(r.comment_id, arr);
    }
  }

  if (!post) notFound();
  const p = post as unknown as Post;
  const isAuthor = p.author_id === user.id;
  const myRole = me?.role ?? "player";
  // 비활성 팀의 일반 회원은 읽기 전용 — 수정/삭제 UI 숨김.
  const { canWrite } = await getTeamAccess();
  const isManager = canWrite && myRole === "manager";
  const myTitle = me?.title ?? "player";
  const myName = (me as { name?: string | null } | null)?.name ?? null;
  const myAvatarUrl =
    (me as { avatar_url?: string | null } | null)?.avatar_url ?? null;
  // 타인 글 수정/삭제는 회장(president)만 가능. 그 외(감독 포함)는 본인 글만.
  const isPresident = myTitle === "president";
  const canEdit = canWrite && (isAuthor || isPresident);
  const editing = edit === "1" && canEdit;
  const comments: Comment[] = (
    (commentsRaw ?? []) as unknown as Omit<
      Comment,
      "like_count" | "liked_by_me" | "likers"
    >[]
  ).map((c) => ({
    ...c,
    like_count: likeCountByComment.get(c.id) ?? 0,
    liked_by_me: likedCommentIds.has(c.id),
    likers: likersByComment.get(c.id) ?? [],
  }));

  return (
    <main className="flex-1 bg-white sm:bg-suaza-bg px-6 sm:px-8 py-8 sm:py-12">
      <div className="max-w-[600px] mx-auto bg-white sm:rounded-2xl sm:p-12 sm:shadow-[0_8px_32px_0_rgba(0,0,0,0.06)] flex flex-col gap-6">
        {message && (
          <p className="-mt-2 p-3 bg-green-50 text-green-700 rounded-lg text-sm">
            {message}
          </p>
        )}
        {error && (
          <p className="-mt-2 p-3 bg-red-50 text-red-700 rounded-lg text-sm">
            {error}
          </p>
        )}

        {editing ? (
          <form action={updatePost.bind(null, p.id)} className="flex flex-col gap-4">
            <PostFields
              role={myRole}
              title={myTitle}
              defaultCategory={p.category ?? DEFAULT_CATEGORY}
              defaultIsNotice={p.is_notice}
            />

            <label className="flex flex-col gap-2">
              <span className="text-suaza-ink text-base">제목</span>
              <input
                type="text"
                name="title"
                defaultValue={p.title}
                required
                maxLength={120}
                className="w-full px-4 py-3 rounded-lg border border-suaza-border text-base text-suaza-ink focus:outline-none focus:border-suaza-button"
              />
            </label>

            <label className="flex flex-col gap-2">
              <span className="text-suaza-ink text-base">내용</span>
              <textarea
                name="content"
                required
                rows={10}
                defaultValue={p.content}
                className="w-full px-4 py-3 rounded-lg border border-suaza-border text-base text-suaza-ink focus:outline-none focus:border-suaza-button resize-none"
              />
            </label>

            <div className="flex gap-2">
              <Link
                href={`/board/${p.id}`}
                className="flex-1 h-[52px] rounded-lg border border-suaza-border text-suaza-ink text-base font-medium flex items-center justify-center hover:bg-gray-50"
              >
                취소
              </Link>
              <button
                type="submit"
                className="flex-1 h-[52px] rounded-lg bg-suaza-button text-white text-base font-medium hover:opacity-90"
              >
                저장
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-suaza-ink">
                {p.title}
              </h1>
              <div className="text-sm text-suaza-ink-muted flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="truncate">
                    {p.author?.name ?? "(알 수 없음)"}
                  </span>
                  <span className="shrink-0">{formatPostDate(p.created_at)}</span>
                  {/* 카테고리/공지 뱃지 — 날짜 바로 옆 */}
                  {p.is_notice && p.category !== "notice" && (
                    <span className="shrink-0 text-[11px] px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-medium">
                      공지
                    </span>
                  )}
                  {p.category && (
                    <span
                      className={`shrink-0 text-[11px] px-2 py-0.5 rounded font-medium ${categoryBadgeClass(p.category, p.is_notice)}`}
                    >
                      {CATEGORY_LABEL[p.category]}
                    </span>
                  )}
                </div>
                {canEdit && (
                  <div className="flex items-center gap-3 shrink-0">
                    <Link
                      href={`/board/${p.id}?edit=1`}
                      className="text-xs font-medium text-blue-600 hover:underline"
                    >
                      수정
                    </Link>
                    <form action={deletePost.bind(null, p.id)}>
                      <button
                        type="submit"
                        className="text-xs font-medium text-red-600 hover:underline"
                      >
                        삭제
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </div>

            <div className="text-suaza-ink whitespace-pre-wrap leading-relaxed">
              {p.content}
            </div>

            <PostActions
              postId={p.id}
              initialLikes={likeCount}
              initialLiked={likedByMe}
              likers={likers}
            />

            <CommentSection
              postId={p.id}
              comments={comments}
              myUserId={user.id}
              myName={myName}
              myAvatarUrl={myAvatarUrl}
              isManager={isManager}
            />
          </>
        )}
      </div>
    </main>
  );
}
