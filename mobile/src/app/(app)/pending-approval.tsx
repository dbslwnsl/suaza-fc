import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";

import { Card, Header, Loading, Screen } from "@/components/screen";
import { supabase } from "@/lib/supabase";
import { useTeam } from "@/lib/team-context";

type Pending = { teamName: string; joinedAt: string };

/**
 * 승인 대기.
 *
 * 가입 신청(team_members.status = 'pending')은 했지만 아직 승인 전인 상태다.
 * 이때 team_members 는 있지만 active 가 아니라 useTeam 의 목록에는 안 잡힌다.
 * 그래서 여기서 따로 조회한다.
 */
export default function PendingApprovalScreen() {
  const router = useRouter();
  const { teams, reload } = useTeam();

  const [rows, setRows] = useState<Pending[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return;

    const { data } = await supabase
      .from("team_members")
      .select("joined_at, team:teams(name)")
      .eq("user_id", auth.user.id)
      .eq("status", "pending");

    setRows(
      ((data ?? []) as unknown as {
        joined_at: string;
        team: { name: string } | { name: string }[] | null;
      }[]).map((r) => {
        const t = Array.isArray(r.team) ? r.team[0] : r.team;
        return { teamName: t?.name ?? "?", joinedAt: r.joined_at };
      }),
    );
    await reload();
  }, [reload]);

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
        <Header title="승인 대기" back />
        <Loading />
      </Screen>
    );
  }

  const approved = teams.length > 0;

  return (
    <Screen>
      <Header title="승인 대기" back />
      <ScrollView
        contentContainerClassName="p-5 gap-4"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {approved ? (
          <Card>
            <Text className="text-[15px] font-bold text-suaza-ink">
              승인되었습니다
            </Text>
            <Text className="text-[13px] text-suaza-ink-muted mt-1">
              이제 팀 기능을 이용할 수 있습니다.
            </Text>
            <Pressable
              onPress={() => router.replace("/" as never)}
              className="mt-4 h-11 rounded-xl bg-suaza-button items-center justify-center"
            >
              <Text className="text-white text-[15px] font-bold">홈으로</Text>
            </Pressable>
          </Card>
        ) : rows.length === 0 ? (
          <Card>
            <Text className="text-[15px] font-bold text-suaza-ink">
              신청 내역이 없습니다
            </Text>
            <Text className="text-[13px] text-suaza-ink-muted mt-1">
              팀에 가입 신청하거나 새 팀을 만들어 보세요.
            </Text>
            <View className="flex-row gap-2 mt-4">
              <Pressable
                onPress={() => router.push("/join-team" as never)}
                className="flex-1 h-11 rounded-xl bg-suaza-button items-center justify-center"
              >
                <Text className="text-white text-[14px] font-bold">팀 가입</Text>
              </Pressable>
              <Pressable
                onPress={() => router.push("/create-team" as never)}
                className="flex-1 h-11 rounded-xl border border-suaza-border bg-white items-center justify-center"
              >
                <Text className="text-suaza-ink text-[14px]">팀 만들기</Text>
              </Pressable>
            </View>
          </Card>
        ) : (
          rows.map((r) => (
            <Card key={r.teamName}>
              <Text className="text-[15px] font-bold text-suaza-ink">
                {r.teamName}
              </Text>
              <Text className="text-[13px] text-suaza-ink-muted mt-1">
                회장 승인을 기다리고 있습니다.
              </Text>
            </Card>
          ))
        )}

        <Text className="text-[12px] text-suaza-ink-faint text-center">
          아래로 당기면 상태를 다시 확인합니다.
        </Text>
      </ScrollView>
    </Screen>
  );
}
