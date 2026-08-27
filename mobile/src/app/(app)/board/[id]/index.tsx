import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import { Card, ErrorBanner, Header, Loading, Screen } from "@/components/screen";
import { useAuth } from "@/lib/auth";
import {
  addComment,
  deleteComment,
  getComments,
  type Comment,
} from "@/lib/comments";
import { getLikes, toggleLike, type LikeState } from "@/lib/likes";
import {
  canModifyPost,
  CATEGORY_LABEL,
  deletePost,
  formatRelative,
  getPost,
  type Post,
} from "@/lib/posts";
import { useTeam } from "@/lib/team-context";

const EMPTY: LikeState = { counts: {}, mine: new Set() };

export default function PostDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session } = useAuth();
  const { team } = useTeam();
  const myId = session?.user.id;

  const [post, setPost] = useState<Post | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [postLike, setPostLike] = useState<LikeState>(EMPTY);
  const [commentLike, setCommentLike] = useState<LikeState>(EMPTY);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setError(null);
      const [p, c] = await Promise.all([getPost(id), getComments(id)]);
      setPost(p);
      setComments(c);
      // 좋아요는 대상 id 를 모아 한 번에 읽는다. 항목마다 쿼리하면 N+1 이다.
      const [pl, cl] = await Promise.all([
        getLikes("post", [id]),
        getLikes("comment", c.map((x) => x.id)),
      ]);
      setPostLike(pl);
      setCommentLike(cl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "불러오지 못했습니다.");
    }
  }, [id]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  async function onSend() {
    if (!id || posting || !draft.trim()) return;
    setPosting(true);
    setError(null);
    try {
      await addComment(id, draft);
      setDraft("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "등록하지 못했습니다.");
    } finally {
      setPosting(false);
    }
  }

  async function onDeleteComment(commentId: string) {
    setError(null);
    try {
      await deleteComment(commentId);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "삭제하지 못했습니다.");
    }
  }

  /** 낙관적으로 먼저 반영하고, 실패하면 다시 읽어 되돌린다. */
  async function like(
    target: "post" | "comment",
    targetId: string,
    state: LikeState,
    setState: (s: LikeState) => void,
  ) {
    const liked = state.mine.has(targetId);
    const mine = new Set(state.mine);
    if (liked) mine.delete(targetId);
    else mine.add(targetId);
    setState({
      counts: {
        ...state.counts,
        [targetId]: (state.counts[targetId] ?? 0) + (liked ? -1 : 1),
      },
      mine,
    });
    try {
      await toggleLike(target, targetId, liked);
    } catch {
      await load();
    }
  }

  function confirmDelete() {
    Alert.alert("글 삭제", "되돌릴 수 없습니다.", [
      { text: "취소", style: "cancel" },
      {
        text: "삭제",
        style: "destructive",
        onPress: async () => {
          if (!id) return;
          try {
            await deletePost(id);
            router.back();
          } catch (e) {
            setError(e instanceof Error ? e.message : "삭제하지 못했습니다.");
          }
        },
      },
    ]);
  }

  if (loading) {
    return (
      <Screen>
        <Header title="글" back />
        <Loading />
      </Screen>
    );
  }

  if (!post) {
    return (
      <Screen>
        <Header title="글" back />
        <View className="items-center py-20">
          <Text className="text-[15px] text-suaza-ink-faint">
            글을 찾을 수 없습니다.
          </Text>
        </View>
      </Screen>
    );
  }

  // 화면 표시용 판단. 실제 권한은 RLS(posts_update/delete_self_or_president)가 판정한다.
  const canModify = canModifyPost(post, myId, team?.title);
  const liked = postLike.mine.has(post.id);

  return (
    <Screen>
      <Header
        title={post.title}
        back
        right={
          canModify ? (
            <View className="flex-row gap-2">
              <Pressable
                onPress={() => router.push(("/board/" + post.id + "/edit") as never)}
                hitSlop={6}
                className="px-3 py-1.5 rounded-lg border border-suaza-border"
              >
                <Text className="text-[13px] text-suaza-ink-muted">수정</Text>
              </Pressable>
              <Pressable
                onPress={confirmDelete}
                hitSlop={6}
                className="px-3 py-1.5 rounded-lg border border-suaza-border"
              >
                <Text className="text-[13px] text-suaza-accent">삭제</Text>
              </Pressable>
            </View>
          ) : undefined
        }
      />
      <ErrorBanner message={error} />

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={80}
      >
        <ScrollView
          contentContainerClassName="p-5 gap-4"
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
        >
          <Card>
            <View className="flex-row items-center gap-2 mb-2">
              {post.is_notice && (
                <View className="px-2 py-0.5 rounded-md bg-suaza-accent">
                  <Text className="text-[11px] font-bold text-white">공지</Text>
                </View>
              )}
              <View className="px-2 py-0.5 rounded-md bg-suaza-bg border border-suaza-divider">
                <Text className="text-[11px] text-suaza-ink-muted">
                  {CATEGORY_LABEL[post.category] ?? post.category}
                </Text>
              </View>
            </View>

            <Text className="text-[20px] font-bold text-suaza-ink">{post.title}</Text>
            <Text className="text-[12px] text-suaza-ink-faint mt-1.5">
              {post.author?.name ?? "?"} · {formatRelative(post.created_at)}
            </Text>

            <View className="h-px bg-suaza-divider my-4" />

            <Text className="text-[15px] leading-6 text-suaza-ink">{post.content}</Text>

            <Pressable
              onPress={() => like("post", post.id, postLike, setPostLike)}
              hitSlop={8}
              className="flex-row items-center gap-1.5 mt-4 self-start"
            >
              <Text className="text-[16px]">{liked ? "♥" : "♡"}</Text>
              <Text
                className={
                  "text-[14px] " +
                  (liked ? "text-suaza-accent font-bold" : "text-suaza-ink-muted")
                }
              >
                {postLike.counts[post.id] ?? 0}
              </Text>
            </Pressable>
          </Card>

          {/* 댓글 */}
          <View className="gap-2">
            <Text className="text-[15px] font-bold text-suaza-ink px-1">
              댓글 {comments.length}
            </Text>

            {comments.length === 0 ? (
              <Card>
                <Text className="text-[14px] text-suaza-ink-faint">
                  첫 댓글을 남겨보세요.
                </Text>
              </Card>
            ) : (
              comments.map((c) => {
                const cLiked = commentLike.mine.has(c.id);
                return (
                  <Card key={c.id}>
                    <View className="flex-row items-center justify-between mb-1">
                      <Text className="text-[13px] font-bold text-suaza-ink">
                        {c.author?.name ?? "?"}
                      </Text>
                      <Text className="text-[12px] text-suaza-ink-faint">
                        {formatRelative(c.created_at)}
                      </Text>
                    </View>
                    <Text className="text-[14px] leading-5 text-suaza-ink">
                      {c.content}
                    </Text>

                    <View className="flex-row items-center gap-4 mt-2">
                      <Pressable
                        onPress={() =>
                          like("comment", c.id, commentLike, setCommentLike)
                        }
                        hitSlop={6}
                        className="flex-row items-center gap-1"
                      >
                        <Text className="text-[12px]">{cLiked ? "♥" : "♡"}</Text>
                        <Text
                          className={
                            "text-[12px] " +
                            (cLiked
                              ? "text-suaza-accent font-bold"
                              : "text-suaza-ink-faint")
                          }
                        >
                          {commentLike.counts[c.id] ?? 0}
                        </Text>
                      </Pressable>

                      {c.author_id === myId && (
                        <Pressable onPress={() => onDeleteComment(c.id)} hitSlop={6}>
                          <Text className="text-[12px] text-suaza-accent">삭제</Text>
                        </Pressable>
                      )}
                    </View>
                  </Card>
                );
              })
            )}
          </View>
        </ScrollView>

        <View className="flex-row items-end gap-2 px-4 py-3 bg-white border-t border-suaza-divider">
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="댓글을 입력하세요"
            placeholderTextColor="#B0B0B5"
            multiline
            className="flex-1 max-h-24 min-h-[44px] px-4 py-2.5 rounded-xl bg-suaza-bg border border-suaza-border text-[15px] text-suaza-ink"
          />
          <Pressable
            onPress={onSend}
            disabled={posting || !draft.trim()}
            className={
              "h-11 px-4 rounded-xl items-center justify-center " +
              (draft.trim() && !posting ? "bg-suaza-button" : "bg-suaza-border")
            }
          >
            {posting ? (
              <ActivityIndicator color="#ffffff" size="small" />
            ) : (
              <Text className="text-[14px] font-bold text-white">등록</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
