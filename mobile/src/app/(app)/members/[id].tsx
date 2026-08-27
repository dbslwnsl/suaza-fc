import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";

import { Card, ErrorBanner, Header, Loading, Screen } from "@/components/screen";
import { getPlayerTotals, type PlayerTotals } from "@/lib/player-stats";
import { FOOT_LABEL, getProfile, TITLE_LABEL, type Profile } from "@/lib/profiles";
import { useTeam } from "@/lib/team-context";

export default function MemberDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { team } = useTeam();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [totals, setTotals] = useState<PlayerTotals | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setError(null);
      const p = await getProfile(id);
      setProfile(p);
      setTotals(team ? await getPlayerTotals(id, team.id) : null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "불러오지 못했습니다.");
    }
  }, [id, team]);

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
        <Header title="회원" back />
        <Loading />
      </Screen>
    );
  }

  if (!profile) {
    return (
      <Screen>
        <Header title="회원" back />
        <View className="items-center py-20">
          <Text className="text-[15px] text-suaza-ink-faint">
            회원을 찾을 수 없습니다.
          </Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title={profile.name} back />
      <ErrorBanner message={error} />

      <ScrollView
        contentContainerClassName="p-5 gap-4"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <Card>
          <View className="flex-row items-center gap-4">
            <View className="w-16 h-16 rounded-full bg-suaza-bg border border-suaza-divider items-center justify-center">
              <Text className="text-[20px] font-bold text-suaza-ink-muted">
                {profile.jersey_number != null
                  ? profile.jersey_number
                  : profile.name.slice(0, 1)}
              </Text>
            </View>
            <View className="flex-1">
              <Text className="text-[20px] font-bold text-suaza-ink">
                {profile.name}
              </Text>
              {profile.nickname && (
                <Text className="text-[14px] text-suaza-ink-muted mt-0.5">
                  {profile.nickname}
                </Text>
              )}
              <Text className="text-[13px] text-suaza-ink-muted mt-1">
                {TITLE_LABEL[profile.title] ?? profile.title}
              </Text>
            </View>
          </View>

          <View className="flex-row flex-wrap gap-1.5 mt-4">
            {profile.positions?.map((p) => (
              <View
                key={p}
                className="px-2.5 py-1 rounded-full bg-suaza-bg border border-suaza-divider"
              >
                <Text className="text-[12px] text-suaza-ink-muted">{p}</Text>
              </View>
            ))}
            {profile.preferred_foot && (
              <View className="px-2.5 py-1 rounded-full bg-suaza-bg border border-suaza-divider">
                <Text className="text-[12px] text-suaza-ink-muted">
                  {FOOT_LABEL[profile.preferred_foot] ?? profile.preferred_foot}
                </Text>
              </View>
            )}
            {profile.is_injured && (
              <View className="px-2.5 py-1 rounded-full bg-suaza-accent/10">
                <Text className="text-[12px] text-suaza-accent">부상</Text>
              </View>
            )}
            {profile.on_leave && (
              <View className="px-2.5 py-1 rounded-full bg-suaza-accent/10">
                <Text className="text-[12px] text-suaza-accent">휴식</Text>
              </View>
            )}
          </View>
        </Card>

        {totals && (
          <View className="gap-2">
            <Text className="text-[15px] font-bold text-suaza-ink px-1">기록</Text>
            <Card>
              {/* 항목은 팀별 stat_definitions 가 정한다. 고정 필드로 짜지 않는다. */}
              <View className="flex-row flex-wrap">
                <Stat label="출전" value={totals.matches} />
                {totals.defs.map((d) => (
                  <Stat key={d.key} label={d.label} value={totals.byKey[d.key] ?? 0} />
                ))}
              </View>
            </Card>
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  // 항목 수가 팀마다 다르므로 고정 너비(1/4)로 감싸 여러 줄이 되어도 정렬을 유지한다.
  return (
    <View className="w-1/4 items-center py-2">
      <Text className="text-[20px] font-bold text-suaza-ink">{value}</Text>
      <Text className="text-[12px] text-suaza-ink-muted mt-0.5" numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}
