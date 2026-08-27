import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";

import { Card, ErrorBanner, Header, Loading, Screen } from "@/components/screen";
import { CATEGORY_LABEL, formatRelative, getPost, type Post } from "@/lib/posts";

export default function PostDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  const [post, setPost] = useState<Post | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setError(null);
      setPost(await getPost(id));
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

      <ScrollView
        contentContainerClassName="p-5 gap-4"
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

        <Text className="text-[12px] text-suaza-ink-faint text-center">
          댓글은 아직 앱에 옮기지 않았습니다.
        </Text>
      </ScrollView>
    </Screen>
  );
}
