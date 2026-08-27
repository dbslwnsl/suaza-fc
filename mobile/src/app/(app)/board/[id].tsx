import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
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
import { CATEGORY_LABEL, formatRelative, getPost, type Post } from "@/lib/posts";

export default function PostDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const myId = session?.user.id;

  const [post, setPost] = useState<Post | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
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
      // 서버가 최종 상태다. 낙관적 추가 대신 다시 읽는다.
      setComments(await getComments(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "등록하지 못했습니다.");
    } finally {
      setPosting(false);
    }
  }

  async function onDelete(commentId: string) {
    if (!id) return;
    setError(null);
    try {
      await deleteComment(commentId);
      setComments(await getComments(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "삭제하지 못했습니다.");
    }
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

  return (
    <Screen>
      <Header title={post.title} back />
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
              comments.map((c) => (
                <Card key={c.id}>
                  <View className="flex-row items-center justify-between mb-1">
                    <Text className="text-[13px] font-bold text-suaza-ink">
                      {c.author?.name ?? "?"}
                    </Text>
                    <View className="flex-row items-center gap-3">
                      <Text className="text-[12px] text-suaza-ink-faint">
                        {formatRelative(c.created_at)}
                      </Text>
                      {c.author_id === myId && (
                        <Pressable onPress={() => onDelete(c.id)} hitSlop={8}>
                          <Text className="text-[12px] text-suaza-accent">삭제</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                  <Text className="text-[14px] leading-5 text-suaza-ink">
                    {c.content}
                  </Text>
                </Card>
              ))
            )}
          </View>
        </ScrollView>

        {/* 입력 바 */}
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
