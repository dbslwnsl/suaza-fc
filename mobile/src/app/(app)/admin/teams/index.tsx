import { useRouter } from "expo-router";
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
import { decideTeam, getAdminTeams, type AdminTeam } from "@/lib/api";
import { formatRelative } from "@/lib/posts";

/**
 * 플랫폼 팀 관리 — 플랫폼 관리자 전용.
 * 승인/거절은 남의 팀을 고치므로 service_role 이 필요하다. 서버 API 를 거친다.
 */
export default function AdminTeamsScreen() {
  const router = useRouter();
  const [teams, setTeams] = useState<AdminTeam[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await getAdminTeams();
    if (!res.ok) {
      setError(res.error);
      setTeams([]);
      return;
    }
    setError(null);
    setTeams(res.data.teams);
  }, []);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  async function decide(t: AdminTeam, action: "approve" | "reject") {
    if (busy) return;
    setBusy(t.id);
    setError(null);
    const res = await decideTeam(t.id, action);
    setBusy(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    await load();
  }

  function confirmReject(t: AdminTeam) {
    Alert.alert("팀 거절", t.name + " 팀을 거절합니다. 되돌릴 수 없습니다.", [
      { text: "취소", style: "cancel" },
      { text: "거절", style: "destructive", onPress: () => decide(t, "reject") },
    ]);
  }

  if (loading) {
    return (
      <Screen>
        <Header title="팀 관리" back />
        <Loading />
      </Screen>
    );
  }

  const pending = teams.filter((t) => t.status === "pending");

  return (
    <Screen>
      <Header
        title="팀 관리"
        subtitle={
          pending.length > 0
            ? pending.length + "건 승인 대기"
            : teams.length + "개 팀"
        }
        back
      />
      <ErrorBanner message={error} />

      <ScrollView
        contentContainerClassName="p-5 gap-3"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {teams.length === 0 ? (
          <Empty text="팀이 없습니다." />
        ) : (
          teams.map((t) => {
            const isPending = t.status === "pending";
            return (
              <Card
                key={t.id}
                onPress={() => router.push(("/admin/teams/" + t.id) as never)}
              >
                <View className="flex-row items-center gap-2 mb-1">
                  <Text className="text-[16px] font-bold text-suaza-ink flex-1">
                    {t.name}
                  </Text>
                  <View
                    className={
                      "px-2 py-0.5 rounded-md " +
                      (isPending
                        ? "bg-suaza-accent"
                        : "bg-suaza-bg border border-suaza-divider")
                    }
                  >
                    <Text
                      className={
                        "text-[11px] " +
                        (isPending
                          ? "font-bold text-white"
                          : "text-suaza-ink-muted")
                      }
                    >
                      {isPending ? "승인 대기" : "활성"}
                    </Text>
                  </View>
                </View>

                <Text className="text-[12px] text-suaza-ink-muted">
                  {t.region ? t.region + " · " : ""}
                  멤버 {t.memberCount}명 · {formatRelative(t.created_at)}
                </Text>
                {t.description && (
                  <Text
                    className="text-[13px] text-suaza-ink-faint mt-1"
                    numberOfLines={2}
                  >
                    {t.description}
                  </Text>
                )}

                {isPending && (
                  <View className="flex-row gap-2 mt-3">
                    <Pressable
                      onPress={() => confirmReject(t)}
                      disabled={busy !== null}
                      className="flex-1 h-10 rounded-xl items-center justify-center border border-suaza-border bg-white"
                    >
                      <Text className="text-[14px] text-suaza-accent">거절</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => decide(t, "approve")}
                      disabled={busy !== null}
                      className={
                        "flex-1 h-10 rounded-xl items-center justify-center " +
                        (busy === null ? "bg-suaza-button" : "bg-suaza-border")
                      }
                    >
                      {busy === t.id ? (
                        <ActivityIndicator color="#ffffff" size="small" />
                      ) : (
                        <Text className="text-[14px] font-bold text-white">승인</Text>
                      )}
                    </Pressable>
                  </View>
                )}
              </Card>
            );
          })
        )}
      </ScrollView>
    </Screen>
  );
}
