import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import { Card, ErrorBanner, Header, Loading, Screen } from "@/components/screen";
import { getTeamMembers, type Profile } from "@/lib/profiles";
import {
  addParticipant,
  DERIVED_STATS,
  getParticipations,
  getStatDefs,
  incrementStat,
  removeParticipant,
  statValue,
  type Participation,
  type StatDef,
} from "@/lib/stats";
import { useTeam } from "@/lib/team-context";

/**
 * 경기 참가·기록 입력.
 *
 * 기록 항목은 팀별 stat_definitions 가 정한다(골·어시·클린시트·MOM ...).
 * 팀마다 다르므로 화면을 고정 필드로 짜지 않고 정의를 읽어와 렌더링한다.
 *
 * 쓰기 권한은 RLS(mp_write_staff)가 판정한다. 화면에서 버튼을 숨기는 것은
 * 편의일 뿐이고, 권한이 없으면 DB 가 거부한다.
 */
export default function MatchRecordsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { team } = useTeam();

  const [defs, setDefs] = useState<StatDef[]>([]);
  const [rows, setRows] = useState<Participation[]>([]);
  const [members, setMembers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");

  const isStaff =
    team?.role === "manager" ||
    team?.title === "president" ||
    team?.title === "head_coach" ||
    team?.title === "coach";

  // 직접 입력하는 항목만 — points 같은 파생 항목은 증감 대상이 아니다.
  const editable = useMemo(
    () => defs.filter((d) => !(DERIVED_STATS as readonly string[]).includes(d.key)),
    [defs],
  );

  const load = useCallback(async () => {
    if (!id || !team) return;
    try {
      setError(null);
      const [d, p, m] = await Promise.all([
        getStatDefs(team.id),
        getParticipations(id),
        getTeamMembers(team.id),
      ]);
      setDefs(d);
      setRows(p);
      setMembers(m);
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

  async function bump(p: Participation, key: string, delta: number) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await incrementStat(p, key, delta);
      // 서버가 최종 상태다. 낙관적 갱신 대신 다시 읽는다 —
      // RLS 가 거부했을 때 화면이 거짓말하지 않게.
      setRows(await getParticipations(id!));
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  async function onAdd(playerId: string) {
    if (busy || !id) return;
    setBusy(true);
    setError(null);
    try {
      await addParticipant(id, playerId);
      setRows(await getParticipations(id));
      setAdding(false);
      setQuery("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "추가하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  async function onRemove(p: Participation) {
    if (busy || !id) return;
    setBusy(true);
    setError(null);
    try {
      await removeParticipant(p.id);
      setRows(await getParticipations(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "제외하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <Screen>
        <Header title="기록" back />
        <Loading />
      </Screen>
    );
  }

  const participatingIds = new Set(rows.map((r) => r.player_id));
  const candidates = members
    .filter((m) => !participatingIds.has(m.id))
    .filter((m) =>
      query.trim() ? m.name.includes(query.trim()) : true,
    );

  return (
    <Screen>
      <Header
        title="기록"
        back
        right={
          isStaff ? (
            <Pressable
              onPress={() => setAdding(true)}
              hitSlop={8}
              className="px-3 py-1.5 rounded-lg bg-suaza-button"
            >
              <Text className="text-[13px] font-bold text-white">참가 추가</Text>
            </Pressable>
          ) : undefined
        }
      />
      <ErrorBanner message={error} />

      <ScrollView
        contentContainerClassName="p-5 gap-3"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {rows.length === 0 ? (
          <Card>
            <Text className="text-[14px] text-suaza-ink-faint">
              참가 기록이 없습니다.
              {isStaff ? " 참가 추가로 선수를 넣으세요." : ""}
            </Text>
          </Card>
        ) : (
          rows.map((p) => (
            <Card key={p.id}>
              <View className="flex-row items-center justify-between mb-3">
                <Text className="text-[16px] font-bold text-suaza-ink">
                  {p.name}
                </Text>
                {isStaff && (
                  <Pressable onPress={() => onRemove(p)} hitSlop={8}>
                    <Text className="text-[12px] text-suaza-accent">제외</Text>
                  </Pressable>
                )}
              </View>

              <View className="gap-2">
                {editable.map((d) => (
                  <View key={d.key} className="flex-row items-center">
                    <Text
                      className="text-[14px] text-suaza-ink-muted flex-1"
                      numberOfLines={1}
                    >
                      {d.label}
                    </Text>

                    {isStaff ? (
                      <View className="flex-row items-center gap-2">
                        <StepButton
                          label="−"
                          disabled={busy}
                          onPress={() => bump(p, d.key, -1)}
                        />
                        <Text className="text-[16px] font-bold text-suaza-ink w-8 text-center">
                          {statValue(p, d.key)}
                        </Text>
                        <StepButton
                          label="+"
                          disabled={busy}
                          onPress={() => bump(p, d.key, 1)}
                        />
                      </View>
                    ) : (
                      <Text className="text-[16px] font-bold text-suaza-ink">
                        {statValue(p, d.key)}
                      </Text>
                    )}
                  </View>
                ))}
              </View>
            </Card>
          ))
        )}
      </ScrollView>

      {/* 참가자 추가 */}
      <Modal visible={adding} animationType="slide" onRequestClose={() => setAdding(false)}>
        <Screen>
          <View className="flex-row items-center gap-3 px-4 py-4 bg-white border-b border-suaza-divider">
            <Pressable onPress={() => setAdding(false)} hitSlop={12} className="px-1">
              <Text className="text-[24px] leading-[24px] text-suaza-ink">✕</Text>
            </Pressable>
            <Text className="text-[17px] font-bold text-suaza-ink flex-1">
              참가 추가
            </Text>
          </View>

          <View className="px-5 pt-4">
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="이름으로 검색"
              placeholderTextColor="#B0B0B5"
              className="h-11 px-4 rounded-xl bg-white border border-suaza-border text-[15px] text-suaza-ink"
            />
          </View>

          <ScrollView contentContainerClassName="p-5 gap-2">
            {candidates.length === 0 ? (
              <Text className="text-[14px] text-suaza-ink-faint text-center py-10">
                추가할 회원이 없습니다.
              </Text>
            ) : (
              candidates.map((m) => (
                <Pressable
                  key={m.id}
                  onPress={() => onAdd(m.id)}
                  disabled={busy}
                  className="bg-white rounded-2xl border border-suaza-border px-4 py-3 flex-row items-center gap-3"
                >
                  <View className="w-9 h-9 rounded-full bg-suaza-bg border border-suaza-divider items-center justify-center">
                    <Text className="text-[12px] font-bold text-suaza-ink-muted">
                      {m.jersey_number != null ? m.jersey_number : m.name.slice(0, 1)}
                    </Text>
                  </View>
                  <Text className="text-[15px] text-suaza-ink flex-1">{m.name}</Text>
                </Pressable>
              ))
            )}
          </ScrollView>
        </Screen>
      </Modal>
    </Screen>
  );
}

function StepButton({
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
