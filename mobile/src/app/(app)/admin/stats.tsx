import { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";

import { Card, Empty, ErrorBanner, Header, Loading, Screen } from "@/components/screen";
import {
  getAllStatDefs,
  setStatHidden,
  setStatPointValue,
  type StatDefinition,
} from "@/lib/team-settings";
import { useTeam } from "@/lib/team-context";

/**
 * 기록 항목 관리 — 회장·감독·코치.
 * 판정은 RLS(stat_def_write_manager → is_team_staff)가 한다.
 *
 * 항목을 지우지 않고 숨긴다. 이미 기록된 custom_stats 값이 남아 있어서,
 * 지우면 과거 기록의 의미를 잃는다. 웹도 hidden_at 을 찍는다.
 */
export default function StatSettingsScreen() {
  const { team } = useTeam();

  const [rows, setRows] = useState<StatDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!team) return;
    try {
      setError(null);
      setRows(await getAllStatDefs(team.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "불러오지 못했습니다.");
    }
  }, [team]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  async function bumpPoint(d: StatDefinition, delta: number) {
    if (!team || busy) return;
    setBusy(true);
    setError(null);
    try {
      await setStatPointValue(team.id, d.key, d.point_value + delta);
      await load();
    } catch (e) {
      // 권한이 없으면 RLS 가 거부한다.
      setError(e instanceof Error ? e.message : "저장하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleHidden(d: StatDefinition) {
    if (!team || busy) return;
    setBusy(true);
    setError(null);
    try {
      await setStatHidden(team.id, d.key, d.hidden_at == null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <Screen>
        <Header title="기록 항목" back />
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title="기록 항목" subtitle={team?.name} back />
      <ErrorBanner message={error} />

      <ScrollView
        contentContainerClassName="p-5 gap-3"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <Text className="text-[12px] text-suaza-ink-faint px-1">
          포인트는 이 항목 1회당 더해지는 점수입니다. 숨긴 항목은 기록 입력 화면에
          나오지 않지만 과거 기록은 남습니다.
        </Text>

        {rows.length === 0 ? (
          <Empty text="항목이 없습니다." />
        ) : (
          rows.map((d) => {
            const hidden = d.hidden_at != null;
            return (
              <Card key={d.key}>
                <View className="flex-row items-center justify-between">
                  <View className="flex-1">
                    <Text
                      className={
                        "text-[16px] font-bold " +
                        (hidden ? "text-suaza-ink-faint" : "text-suaza-ink")
                      }
                    >
                      {d.label}
                    </Text>
                    <Text className="text-[12px] text-suaza-ink-faint mt-0.5">
                      {d.key}
                      {hidden ? " · 숨김" : ""}
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => toggleHidden(d)}
                    disabled={busy}
                    hitSlop={6}
                    className="px-3 py-1.5 rounded-lg border border-suaza-border"
                  >
                    <Text className="text-[13px] text-suaza-ink-muted">
                      {hidden ? "표시" : "숨기기"}
                    </Text>
                  </Pressable>
                </View>

                <View className="flex-row items-center justify-between mt-3">
                  <Text className="text-[14px] text-suaza-ink-muted">포인트</Text>
                  <View className="flex-row items-center gap-3">
                    <Step label="−" disabled={busy} onPress={() => bumpPoint(d, -1)} />
                    <Text className="text-[18px] font-bold text-suaza-ink w-8 text-center">
                      {d.point_value}
                    </Text>
                    <Step label="+" disabled={busy} onPress={() => bumpPoint(d, 1)} />
                  </View>
                </View>
              </Card>
            );
          })
        )}

        <View className="h-8" />
      </ScrollView>
    </Screen>
  );
}

function Step({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      className={
        "w-9 h-9 rounded-lg items-center justify-center border border-suaza-border " +
        (disabled ? "bg-suaza-bg opacity-50" : "bg-white")
      }
    >
      <Text className="text-[18px] leading-[18px] text-suaza-ink">{label}</Text>
    </Pressable>
  );
}
