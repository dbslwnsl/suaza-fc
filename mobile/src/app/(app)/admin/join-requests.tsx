import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";

import { Card, Empty, ErrorBanner, Header, Loading, Screen } from "@/components/screen";
import { decideJoinRequest, getJoinRequests, type JoinRequest } from "@/lib/api";
import { formatRelative } from "@/lib/posts";
import { useTeam } from "@/lib/team-context";

/**
 * 팀 가입 신청 관리 (회장·감독).
 *
 * 승인은 남의 team_members 와 profiles 를 고치므로 service_role 이 필요하다.
 * 앱에서 직접 못 하고 서버 API 를 거친다(C 갈래).
 * 서버가 권한을 다시 확인하므로 이 화면의 접근 제한은 편의일 뿐이다.
 */
export default function JoinRequestsScreen() {
  const { team } = useTeam();

  const [rows, setRows] = useState<JoinRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!team) return;
    const res = await getJoinRequests(team.id);
    if (!res.ok) {
      setError(res.error);
      setRows([]);
      return;
    }
    setError(null);
    setRows(res.data.requests);
  }, [team]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  async function decide(r: JoinRequest, action: "approve" | "reject") {
    if (!team || busy) return;
    setBusy(r.userId);
    setError(null);
    const res = await decideJoinRequest(team.id, r.userId, action);
    setBusy(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    await load();
  }

  function confirmReject(r: JoinRequest) {
    Alert.alert("가입 거절", `${r.name} 님의 신청을 거절합니다.`, [
      { text: "취소", style: "cancel" },
      { text: "거절", style: "destructive", onPress: () => decide(r, "reject") },
    ]);
  }

  if (loading) {
    return (
      <Screen>
        <Header title="가입 신청" back />
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header
        title="가입 신청"
        subtitle={rows.length > 0 ? rows.length + "건 대기" : undefined}
        back
      />
      <ErrorBanner message={error} />

      <ScrollView
        contentContainerClassName="p-5 gap-3"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {rows.length === 0 ? (
          <Empty text="대기 중인 신청이 없습니다." />
        ) : (
          rows.map((r) => (
            <Card key={r.userId}>
              <View className="flex-row items-center gap-3">
                <View className="w-10 h-10 rounded-full bg-suaza-bg border border-suaza-divider items-center justify-center">
                  <Text className="text-[13px] font-bold text-suaza-ink-muted">
                    {r.jerseyNumber != null ? r.jerseyNumber : r.name.slice(0, 1)}
                  </Text>
                </View>
                <View className="flex-1">
                  <Text className="text-[16px] font-bold text-suaza-ink">
                    {r.name}
                  </Text>
                  <Text className="text-[12px] text-suaza-ink-muted mt-0.5">
                    {r.positions?.length ? r.positions.join(", ") + " · " : ""}
                    {formatRelative(r.joinedAt)} 신청
                  </Text>
                </View>
              </View>

              <View className="flex-row gap-2 mt-3">
                <Pressable
                  onPress={() => confirmReject(r)}
                  disabled={busy !== null}
                  className="flex-1 h-10 rounded-xl items-center justify-center border border-suaza-border bg-white"
                >
                  <Text className="text-[14px] text-suaza-accent">거절</Text>
                </Pressable>
                <Pressable
                  onPress={() => decide(r, "approve")}
                  disabled={busy !== null}
                  className={
                    "flex-1 h-10 rounded-xl items-center justify-center " +
                    (busy === null ? "bg-suaza-button" : "bg-suaza-border")
                  }
                >
                  {busy === r.userId ? (
                    <ActivityIndicator color="#ffffff" size="small" />
                  ) : (
                    <Text className="text-[14px] font-bold text-white">승인</Text>
                  )}
                </Pressable>
              </View>
            </Card>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}
