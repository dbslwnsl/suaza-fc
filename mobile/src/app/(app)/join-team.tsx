import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  Text,
  TextInput,
  View,
} from "react-native";

import { Card, Empty, ErrorBanner, Header, Loading, Screen } from "@/components/screen";
import { requestJoinTeam } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { useTeam } from "@/lib/team-context";

type TeamRow = {
  id: string;
  name: string;
  slug: string;
  region: string | null;
  description: string | null;
};

/**
 * 팀 가입 신청.
 *
 * 신청 저장은 RLS 로도 가능하지만, 그 팀 회장에게 알림을 보내려면 service_role
 * 이 필요하다. 그래서 서버 API 를 거친다(/api/mobile/teams/join).
 * 앱이 저장만 하고 알림을 빠뜨리는 상태를 만들지 않기 위해 서버가 둘 다 한다.
 */
export default function JoinTeamScreen() {
  const router = useRouter();
  const { teams: myTeams, reload } = useTeam();

  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const { data, error: e } = await supabase
        .from("teams")
        .select("id, name, slug, region, description")
        .eq("status", "active")
        .order("name");
      if (e) throw e;
      setTeams((data ?? []) as TeamRow[]);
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

  async function onJoin(team: TeamRow) {
    if (sending) return;
    setSending(team.id);
    setError(null);
    setSent(null);
    const res = await requestJoinTeam(team.id);
    setSending(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSent(team.name);
    // 승인되면 소속 목록에 뜬다. 지금은 pending 이라 목록에 안 나온다.
    await reload();
  }

  const mine = new Set(myTeams.map((t) => t.id));
  const filtered = query.trim()
    ? teams.filter((t) => t.name.toLowerCase().includes(query.trim().toLowerCase()))
    : teams;

  if (loading) {
    return (
      <Screen>
        <Header title="팀 가입" back />
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title="팀 가입" back />
      <ErrorBanner message={error} />

      {sent && (
        <View className="mx-5 mt-4 p-3 rounded-xl bg-suaza-bg border border-suaza-divider">
          <Text className="text-[13px] text-suaza-ink">
            {sent} 에 가입을 신청했습니다. 회장 승인 후 이용할 수 있습니다.
          </Text>
        </View>
      )}

      <View className="px-5 pt-4">
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="팀 이름으로 검색"
          placeholderTextColor="#B0B0B5"
          className="h-11 px-4 rounded-xl bg-white border border-suaza-border text-[15px] text-suaza-ink"
        />
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(t) => t.id}
        contentContainerClassName="p-5 gap-3"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        ListEmptyComponent={!error ? <Empty text="팀이 없습니다." /> : null}
        renderItem={({ item }) => {
          const already = mine.has(item.id);
          return (
            <Card>
              <View className="flex-row items-center justify-between gap-3">
                <View className="flex-1">
                  <Text className="text-[16px] font-bold text-suaza-ink">
                    {item.name}
                  </Text>
                  {item.region && (
                    <Text className="text-[13px] text-suaza-ink-muted mt-0.5">
                      {item.region}
                    </Text>
                  )}
                  {item.description && (
                    <Text
                      className="text-[13px] text-suaza-ink-faint mt-1"
                      numberOfLines={2}
                    >
                      {item.description}
                    </Text>
                  )}
                </View>

                {already ? (
                  <View className="px-3 py-1.5 rounded-lg bg-suaza-bg border border-suaza-divider">
                    <Text className="text-[13px] text-suaza-ink-muted">소속</Text>
                  </View>
                ) : (
                  <Pressable
                    onPress={() => onJoin(item)}
                    disabled={sending !== null}
                    className={
                      "px-3.5 py-1.5 rounded-lg " +
                      (sending === null ? "bg-suaza-button" : "bg-suaza-border")
                    }
                  >
                    {sending === item.id ? (
                      <ActivityIndicator color="#ffffff" size="small" />
                    ) : (
                      <Text className="text-[13px] font-bold text-white">신청</Text>
                    )}
                  </Pressable>
                )}
              </View>
            </Card>
          );
        }}
      />

      <View className="px-5 pb-4">
        <Pressable onPress={() => router.back()} className="items-center py-2">
          <Text className="text-[13px] text-suaza-ink-muted">돌아가기</Text>
        </Pressable>
      </View>
    </Screen>
  );
}
