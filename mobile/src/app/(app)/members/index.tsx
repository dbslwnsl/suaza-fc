import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, TextInput, View } from "react-native";

import { Empty, ErrorBanner, Header, Loading, Screen } from "@/components/screen";
import { getTeamMembers, TITLE_LABEL, type Profile } from "@/lib/profiles";
import { useTeam } from "@/lib/team-context";

/** 직책 정렬 순서 — 웹 명단과 같은 순서로 보이게 한다. */
const TITLE_ORDER = [
  "president",
  "vice_president",
  "head_coach",
  "coach",
  "treasurer",
  "auditor",
  "player",
];

export default function MembersScreen() {
  const router = useRouter();
  const { team, loading: teamLoading } = useTeam();

  const [members, setMembers] = useState<Profile[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!team) {
      setMembers([]);
      return;
    }
    try {
      setError(null);
      const list = await getTeamMembers(team.id);
      list.sort((a, b) => {
        const ta = TITLE_ORDER.indexOf(a.title);
        const tb = TITLE_ORDER.indexOf(b.title);
        if (ta !== tb) return (ta < 0 ? 99 : ta) - (tb < 0 ? 99 : tb);
        return a.name.localeCompare(b.name, "ko");
      });
      setMembers(list);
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.nickname ?? "").toLowerCase().includes(q),
    );
  }, [members, query]);

  if (loading || teamLoading) {
    return (
      <Screen>
        <Header title="회원" />
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title="회원" subtitle={(team?.name ?? "") + "  " + members.length + "명"} />
      <ErrorBanner message={error} />

      <View className="px-5 pt-4">
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="이름으로 검색"
          placeholderTextColor="#B0B0B5"
          className="h-11 px-4 rounded-xl bg-white border border-suaza-border text-[15px] text-suaza-ink"
        />
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(m) => m.id}
        contentContainerClassName="p-5 gap-2"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        ListEmptyComponent={
          !error ? <Empty text={query ? "검색 결과가 없습니다." : "회원이 없습니다."} /> : null
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push(("/members/" + item.id) as never)}
            className="bg-white rounded-2xl border border-suaza-border px-4 py-3 flex-row items-center gap-3"
          >
            <View className="w-10 h-10 rounded-full bg-suaza-bg border border-suaza-divider items-center justify-center">
              <Text className="text-[13px] font-bold text-suaza-ink-muted">
                {item.jersey_number != null ? item.jersey_number : item.name.slice(0, 1)}
              </Text>
            </View>

            <View className="flex-1">
              <Text className="text-[15px] font-bold text-suaza-ink" numberOfLines={1}>
                {item.name}
                {item.nickname ? "  " + item.nickname : ""}
              </Text>
              <Text className="text-[12px] text-suaza-ink-muted mt-0.5" numberOfLines={1}>
                {TITLE_LABEL[item.title] ?? item.title}
                {item.positions?.length ? " · " + item.positions.join(", ") : ""}
              </Text>
            </View>

            {(item.is_injured || item.on_leave) && (
              <View className="px-2 py-1 rounded-md bg-suaza-accent/10">
                <Text className="text-[11px] text-suaza-accent">
                  {item.is_injured ? "부상" : "휴식"}
                </Text>
              </View>
            )}
          </Pressable>
        )}
      />
    </Screen>
  );
}
