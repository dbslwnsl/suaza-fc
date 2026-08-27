import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";

import { Card, ErrorBanner, Header, Loading, Screen } from "@/components/screen";
import { getMatch, type Match } from "@/lib/matches";
import {
  getAttendees,
  intraInfoOf,
  nextSide,
  resetTeams,
  setCaptain,
  setSide,
  shuffleTeams,
  type Attendee,
  type Side,
} from "@/lib/team-builder";
import { useTeam } from "@/lib/team-context";

/**
 * 자체전 A/B 팀 편성.
 *
 * 웹은 드래그와 탭을 모두 제공하지만 앱은 탭 순환으로 간다.
 * 좁은 화면에서 세 영역 사이를 끌어 옮기는 것보다 탭이 빠르고 정확하다.
 *   미배정 → A → B → 미배정   (웹 cycle() 과 같은 순서)
 *
 * 쓰기 권한은 RLS(ma_write_staff)가 판정한다.
 */
export default function TeamBuilderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { team } = useTeam();

  const [match, setMatch] = useState<Match | null>(null);
  const [rows, setRows] = useState<Attendee[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isStaff =
    team?.role === "manager" ||
    team?.title === "president" ||
    team?.title === "head_coach" ||
    team?.title === "coach";

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setError(null);
      const [m, a] = await Promise.all([getMatch(id), getAttendees(id)]);
      setMatch(m);
      setRows(a);
    } catch (e) {
      setError(e instanceof Error ? e.message : "불러오지 못했습니다.");
    }
  }, [id]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  async function cycle(a: Attendee) {
    if (!isStaff || busy || !id) return;
    const next = nextSide(a.team);
    setBusy(true);
    setError(null);
    // 탭 반응은 즉시 보여주고, 서버 응답으로 확정한다.
    setRows((cur) =>
      cur.map((r) => (r.player_id === a.player_id ? { ...r, team: next } : r)),
    );
    try {
      await setSide(id, a.player_id, next);
      setRows(await getAttendees(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장하지 못했습니다.");
      setRows(await getAttendees(id));
    } finally {
      setBusy(false);
    }
  }

  function confirmShuffle() {
    Alert.alert(
      "자동 편성",
      "참석자를 무작위로 A/B 로 나눕니다. 기존 배정과 포메이션 배치, 주장이 초기화됩니다.",
      [
        { text: "취소", style: "cancel" },
        { text: "편성", style: "destructive", onPress: doShuffle },
      ],
    );
  }

  async function doShuffle() {
    if (!id || busy) return;
    setBusy(true);
    setError(null);
    try {
      await shuffleTeams(id, rows);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "편성하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  function confirmReset() {
    Alert.alert("배정 초기화", "전원을 미배정으로 되돌립니다.", [
      { text: "취소", style: "cancel" },
      { text: "초기화", style: "destructive", onPress: doReset },
    ]);
  }

  async function doReset() {
    if (!id || busy) return;
    setBusy(true);
    setError(null);
    try {
      await resetTeams(id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "초기화하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleCaptain(side: "A" | "B", playerId: string) {
    if (!isStaff || busy || !id || !match) return;
    const cur = side === "A" ? match.team_a_captain : match.team_b_captain;
    setBusy(true);
    setError(null);
    try {
      await setCaptain(id, side, cur === playerId ? null : playerId);
      setMatch(await getMatch(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <Screen>
        <Header title="팀 편성" back />
        <Loading />
      </Screen>
    );
  }

  if (!match) {
    return (
      <Screen>
        <Header title="팀 편성" back />
        <View className="items-center py-20">
          <Text className="text-[15px] text-suaza-ink-faint">
            경기를 찾을 수 없습니다.
          </Text>
        </View>
      </Screen>
    );
  }

  const info = intraInfoOf(match);
  const unassigned = rows.filter((r) => r.team === null);
  const teamA = rows.filter((r) => r.team === "A");
  const teamB = rows.filter((r) => r.team === "B");

  return (
    <Screen>
      <Header
        title="팀 편성"
        back
        right={
          isStaff ? (
            <View className="flex-row gap-2">
              <Pressable
                onPress={confirmReset}
                disabled={busy}
                hitSlop={6}
                className="px-3 py-1.5 rounded-lg border border-suaza-border"
              >
                <Text className="text-[13px] text-suaza-ink-muted">초기화</Text>
              </Pressable>
              <Pressable
                onPress={confirmShuffle}
                disabled={busy}
                hitSlop={6}
                className="px-3 py-1.5 rounded-lg bg-suaza-button"
              >
                <Text className="text-[13px] font-bold text-white">자동</Text>
              </Pressable>
            </View>
          ) : undefined
        }
      />
      <ErrorBanner message={error} />

      <ScrollView
        contentContainerClassName="p-5 gap-4"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {isStaff && (
          <Text className="text-[12px] text-suaza-ink-faint text-center">
            선수를 누르면 미배정 → {info.teamAName} → {info.teamBName} 순으로 바뀝니다.
          </Text>
        )}

        <Group
          title="미배정"
          count={unassigned.length}
          color="#8c94a6"
          rows={unassigned}
          onTap={cycle}
          tappable={isStaff && !busy}
        />

        <Group
          title={info.teamAName}
          count={teamA.length}
          color={info.teamAColor}
          rows={teamA}
          onTap={cycle}
          tappable={isStaff && !busy}
          captainId={match.team_a_captain}
          onCaptain={isStaff ? (pid) => toggleCaptain("A", pid) : undefined}
        />

        <Group
          title={info.teamBName}
          count={teamB.length}
          color={info.teamBColor}
          rows={teamB}
          onTap={cycle}
          tappable={isStaff && !busy}
          captainId={match.team_b_captain}
          onCaptain={isStaff ? (pid) => toggleCaptain("B", pid) : undefined}
        />

        {rows.length === 0 && (
          <Card>
            <Text className="text-[14px] text-suaza-ink-faint">
              참석자가 없습니다. 출석 투표가 끝난 뒤 편성하세요.
            </Text>
          </Card>
        )}
      </ScrollView>
    </Screen>
  );
}

function Group({
  title,
  count,
  color,
  rows,
  onTap,
  tappable,
  captainId,
  onCaptain,
}: {
  title: string;
  count: number;
  color: string;
  rows: Attendee[];
  onTap: (a: Attendee) => void;
  tappable: boolean;
  captainId?: string | null;
  onCaptain?: (playerId: string) => void;
}) {
  return (
    <View className="gap-2">
      <View className="flex-row items-center gap-2 px-1">
        <View
          className="w-3 h-3 rounded-full"
          style={{ backgroundColor: color }}
        />
        <Text className="text-[15px] font-bold text-suaza-ink">{title}</Text>
        <Text className="text-[13px] text-suaza-ink-muted">{count}명</Text>
      </View>

      <Card>
        {rows.length === 0 ? (
          <Text className="text-[13px] text-suaza-ink-faint">없음</Text>
        ) : (
          <View className="flex-row flex-wrap gap-2">
            {rows.map((a) => {
              const isCaptain = captainId === a.player_id;
              return (
                <Pressable
                  key={a.player_id}
                  onPress={() => tappable && onTap(a)}
                  onLongPress={() => onCaptain?.(a.player_id)}
                  disabled={!tappable}
                  className={
                    "px-3 py-2 rounded-xl border flex-row items-center gap-1.5 " +
                    (isCaptain
                      ? "bg-suaza-ink border-suaza-ink"
                      : "bg-suaza-bg border-suaza-divider")
                  }
                >
                  {isCaptain && <Text className="text-[11px]">Ⓒ</Text>}
                  <Text
                    className={
                      "text-[14px] " +
                      (isCaptain ? "text-white font-bold" : "text-suaza-ink")
                    }
                  >
                    {a.name}
                  </Text>
                  {a.positions?.[0] && (
                    <Text
                      className={
                        "text-[11px] " +
                        (isCaptain ? "text-white/70" : "text-suaza-ink-faint")
                      }
                    >
                      {a.positions[0]}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        )}
      </Card>

      {onCaptain && rows.length > 0 && (
        <Text className="text-[11px] text-suaza-ink-faint px-1">
          길게 누르면 주장으로 지정됩니다.
        </Text>
      )}
    </View>
  );
}
