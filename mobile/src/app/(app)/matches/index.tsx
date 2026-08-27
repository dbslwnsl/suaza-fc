import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";

import { Card, Empty, ErrorBanner, Header, Loading, Screen } from "@/components/screen";
import {
  formatMatchDate,
  getMatches,
  STATUS_LABEL,
  type Match,
} from "@/lib/matches";
import { useTeam } from "@/lib/team-context";

export default function MatchesScreen() {
  const router = useRouter();
  const { team, loading: teamLoading } = useTeam();

  // 웹 matches/page.tsx 와 같은 기준. 버튼 노출용이며, 실제 권한은 RLS 가 판정한다.
  const isStaff =
    team?.role === "manager" ||
    team?.title === "president" ||
    team?.title === "head_coach" ||
    team?.title === "coach";

  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!team) {
      setMatches([]);
      return;
    }
    try {
      setError(null);
      setMatches(await getMatches(team.id));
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
        <Header title="경기" />
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header
        title="경기"
        subtitle={team?.name}
        right={
          isStaff ? (
            <Pressable
              onPress={() => router.push("/matches/new" as never)}
              hitSlop={8}
              className="px-3 py-1.5 rounded-lg bg-suaza-button"
            >
              <Text className="text-[13px] font-bold text-white">등록</Text>
            </Pressable>
          ) : undefined
        }
      />
      <ErrorBanner message={error} />

      <FlatList
        data={matches}
        keyExtractor={(m) => m.id}
        contentContainerClassName="p-5 gap-3"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        ListEmptyComponent={
          !error ? (
            <Empty text={team ? "등록된 경기가 없습니다." : "소속된 팀이 없습니다."} />
          ) : null
        }
        renderItem={({ item }) => (
          <Card onPress={() => router.push(("/matches/" + item.id) as never)}>
            <View className="flex-row items-center justify-between mb-2">
              <Text className="text-[13px] text-suaza-ink-muted">
                {formatMatchDate(item.match_date)}
              </Text>
              <View className="px-2 py-0.5 rounded-md bg-suaza-bg border border-suaza-divider">
                <Text className="text-[11px] text-suaza-ink-muted">
                  {STATUS_LABEL[item.status] ?? item.status}
                </Text>
              </View>
            </View>

            <View className="flex-row items-center justify-between">
              <Text
                className="text-[17px] font-bold text-suaza-ink flex-1"
                numberOfLines={1}
              >
                vs {item.opponent}
              </Text>
              {item.our_score !== null && item.opponent_score !== null && (
                <Text className="text-[17px] font-bold text-suaza-ink ml-3">
                  {item.our_score} : {item.opponent_score}
                </Text>
              )}
            </View>

            {item.location && (
              <Text className="text-[13px] text-suaza-ink-faint mt-1.5" numberOfLines={1}>
                {item.location}
              </Text>
            )}
          </Card>
        )}
      />
    </Screen>
  );
}
