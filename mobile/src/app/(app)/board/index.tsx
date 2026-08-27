import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";

import { Card, Empty, ErrorBanner, Header, Loading, Screen } from "@/components/screen";
import { CATEGORY_LABEL, formatRelative, getPosts, type Post } from "@/lib/posts";
import { useTeam } from "@/lib/team-context";

export default function BoardScreen() {
  const router = useRouter();
  const { team, loading: teamLoading } = useTeam();

  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!team) {
      setPosts([]);
      return;
    }
    try {
      setError(null);
      setPosts(await getPosts(team.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "불러오지 못했습니다.");
    }
  }, [team]);

  useEffect(() => {
    if (teamLoading) return;
    load().finally(() => setLoading(false));
  }, [load, teamLoading]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  if (loading || teamLoading) {
    return (
      <Screen>
        <Header title="게시판" />
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header
        title="게시판"
        subtitle={team?.name}
        right={
          <Pressable
            onPress={() => router.push("/board/new" as never)}
            hitSlop={8}
            className="px-3 py-1.5 rounded-lg bg-suaza-button"
          >
            <Text className="text-[13px] font-bold text-white">글쓰기</Text>
          </Pressable>
        }
      />
      <ErrorBanner message={error} />

      <FlatList
        data={posts}
        keyExtractor={(p) => p.id}
        contentContainerClassName="p-5 gap-3"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        ListEmptyComponent={!error ? <Empty text="글이 없습니다." /> : null}
        renderItem={({ item }) => (
          <Card onPress={() => router.push(("/board/" + item.id) as never)}>
            <View className="flex-row items-center gap-2 mb-1.5">
              {item.is_notice && (
                <View className="px-2 py-0.5 rounded-md bg-suaza-accent">
                  <Text className="text-[11px] font-bold text-white">공지</Text>
                </View>
              )}
              <View className="px-2 py-0.5 rounded-md bg-suaza-bg border border-suaza-divider">
                <Text className="text-[11px] text-suaza-ink-muted">
                  {CATEGORY_LABEL[item.category] ?? item.category}
                </Text>
              </View>
            </View>

            <Text className="text-[16px] font-bold text-suaza-ink" numberOfLines={1}>
              {item.title}
            </Text>
            <Text className="text-[13px] text-suaza-ink-muted mt-1" numberOfLines={2}>
              {item.content}
            </Text>
            <Text className="text-[12px] text-suaza-ink-faint mt-2">
              {item.author?.name ?? "?"} · {formatRelative(item.created_at)}
            </Text>
          </Card>
        )}
      />
    </Screen>
  );
}
