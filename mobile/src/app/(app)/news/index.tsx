import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";

import { Empty, ErrorBanner, Header, Loading, Screen } from "@/components/screen";
import {
  getNotifications,
  markAllRead,
  markRead,
  TYPE_LABEL,
  type Notification,
} from "@/lib/news";
import { formatRelative } from "@/lib/posts";

export default function NewsScreen() {
  const router = useRouter();

  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      setItems(await getNotifications());
    } catch (e) {
      setError(e instanceof Error ? e.message : "불러오지 못했습니다.");
    }
  }, []);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const unread = items.filter((n) => n.read_at == null).length;

  async function onOpen(n: Notification) {
    if (n.read_at == null) {
      try {
        await markRead(n.id);
        setItems((cur) =>
          cur.map((x) =>
            x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x,
          ),
        );
      } catch {
        // 읽음 처리 실패는 이동을 막지 않는다.
      }
    }
    // 서버가 넣어준 url 은 웹 경로다(예: /matches/xxx). 앱 라우트와 모양이 같다.
    if (n.url) router.push(n.url as never);
  }

  async function onMarkAll() {
    try {
      await markAllRead();
      const now = new Date().toISOString();
      setItems((cur) => cur.map((x) => (x.read_at ? x : { ...x, read_at: now })));
    } catch (e) {
      setError(e instanceof Error ? e.message : "처리하지 못했습니다.");
    }
  }

  if (loading) {
    return (
      <Screen>
        <Header title="새소식" />
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header
        title="새소식"
        subtitle={unread > 0 ? "안읽음 " + unread + "건" : undefined}
        right={
          unread > 0 ? (
            <Pressable
              onPress={onMarkAll}
              hitSlop={8}
              className="px-3 py-1.5 rounded-lg border border-suaza-border"
            >
              <Text className="text-[13px] text-suaza-ink-muted">모두 읽음</Text>
            </Pressable>
          ) : undefined
        }
      />
      <ErrorBanner message={error} />

      <FlatList
        data={items}
        keyExtractor={(n) => n.id}
        contentContainerClassName="p-5 gap-2"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        ListEmptyComponent={!error ? <Empty text="새소식이 없습니다." /> : null}
        renderItem={({ item }) => {
          const isUnread = item.read_at == null;
          return (
            <Pressable
              onPress={() => onOpen(item)}
              className={
                "rounded-2xl border px-4 py-3 " +
                (isUnread
                  ? "bg-white border-suaza-ink"
                  : "bg-white border-suaza-border")
              }
            >
              <View className="flex-row items-center gap-2 mb-1">
                <View className="px-2 py-0.5 rounded-md bg-suaza-bg border border-suaza-divider">
                  <Text className="text-[11px] text-suaza-ink-muted">
                    {TYPE_LABEL[item.type] ?? item.type}
                  </Text>
                </View>
                {isUnread && <View className="w-1.5 h-1.5 rounded-full bg-suaza-accent" />}
                <Text className="text-[12px] text-suaza-ink-faint ml-auto">
                  {formatRelative(item.created_at)}
                </Text>
              </View>

              <Text
                className={
                  "text-[15px] " +
                  (isUnread ? "font-bold text-suaza-ink" : "text-suaza-ink-muted")
                }
                numberOfLines={1}
              >
                {item.title}
              </Text>
              {item.body && (
                <Text className="text-[13px] text-suaza-ink-muted mt-0.5" numberOfLines={2}>
                  {item.body}
                </Text>
              )}
            </Pressable>
          );
        }}
      />
    </Screen>
  );
}
