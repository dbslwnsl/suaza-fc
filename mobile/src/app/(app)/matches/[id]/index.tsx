import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  ATTENDANCE_LABEL,
  getAttendances,
  toggleMyAttendance,
  type AttendanceRow,
  type AttendanceStatus,
} from "@/lib/attendance";
import { useAuth } from "@/lib/auth";
import {
  canVote,
  formatMatchDate,
  getMatch,
  STATUS_LABEL,
  type Match,
} from "@/lib/matches";

export default function MatchDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session } = useAuth();
  const myId = session?.user.id;

  const [match, setMatch] = useState<Match | null>(null);
  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [voting, setVoting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setError(null);
      const [m, a] = await Promise.all([getMatch(id), getAttendances(id)]);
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

  const myStatus = rows.find((r) => r.player_id === myId)?.status ?? null;

  async function vote(next: Exclude<AttendanceStatus, "undecided">) {
    if (!id || voting) return;
    setVoting(true);
    setError(null);
    try {
      await toggleMyAttendance(id, next);
      // 서버가 최종 상태다. 낙관적 갱신 대신 다시 읽는다 —
      // 마감 등으로 RLS/정책이 거부했을 때 화면이 거짓말하지 않게.
      setRows(await getAttendances(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장하지 못했습니다.");
    } finally {
      setVoting(false);
    }
  }

  if (loading) {
    return (
      <SafeAreaView className="flex-1 bg-suaza-bg items-center justify-center">
        <ActivityIndicator color="#121726" />
      </SafeAreaView>
    );
  }

  if (!match) {
    return (
      <SafeAreaView className="flex-1 bg-suaza-bg">
        <Header onBack={() => router.back()} title="경기" />
        <View className="items-center py-20">
          <Text className="text-[15px] text-suaza-ink-faint">
            경기를 찾을 수 없습니다.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const gate = canVote(match);
  const attending = rows.filter((r) => r.status === "attending");
  const absent = rows.filter((r) => r.status === "absent");

  return (
    <SafeAreaView className="flex-1 bg-suaza-bg">
      <Header onBack={() => router.back()} title={"vs " + match.opponent} />

      <ScrollView
        contentContainerClassName="p-5 gap-4"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {error && (
          <View className="p-3 rounded-xl bg-suaza-accent/10">
            <Text className="text-[13px] text-suaza-accent">{error}</Text>
          </View>
        )}

        {/* 경기 정보 */}
        <View className="bg-white rounded-2xl border border-suaza-border p-4 gap-2">
          <View className="flex-row items-center justify-between">
            <Text className="text-[13px] text-suaza-ink-muted">
              {formatMatchDate(match.match_date)}
            </Text>
            <View className="px-2 py-0.5 rounded-md bg-suaza-bg border border-suaza-divider">
              <Text className="text-[11px] text-suaza-ink-muted">
                {STATUS_LABEL[match.status] ?? match.status}
              </Text>
            </View>
          </View>

          <Text className="text-[22px] font-bold text-suaza-ink">
            vs {match.opponent}
          </Text>

          {match.our_score !== null && match.opponent_score !== null && (
            <Text className="text-[28px] font-bold text-suaza-ink">
              {match.our_score} : {match.opponent_score}
            </Text>
          )}

          {match.location && (
            <Text className="text-[14px] text-suaza-ink-faint">
              {match.location}
            </Text>
          )}
        </View>

        {/* 출석 투표 — 앱에서 직접 쓰기(RLS) */}
        <View className="bg-white rounded-2xl border border-suaza-border p-4 gap-3">
          <Text className="text-[15px] font-bold text-suaza-ink">출석 투표</Text>

          {gate.ok ? (
            <>
              <View className="flex-row gap-2">
                <VoteButton
                  label="참석"
                  selected={myStatus === "attending"}
                  disabled={voting}
                  onPress={() => vote("attending")}
                />
                <VoteButton
                  label="불참"
                  selected={myStatus === "absent"}
                  disabled={voting}
                  onPress={() => vote("absent")}
                />
              </View>
              <Text className="text-[12px] text-suaza-ink-faint">
                {myStatus
                  ? "현재 " +
                    ATTENDANCE_LABEL[myStatus] +
                    " — 같은 버튼을 다시 누르면 취소됩니다."
                  : "아직 투표하지 않았습니다."}
              </Text>
            </>
          ) : (
            <Text className="text-[13px] text-suaza-ink-faint">{gate.reason}</Text>
          )}
        </View>

        {/* 팀 편성 — 자체전만 */}
        {match.opponent === "자체전" && (
          <Pressable
            onPress={() => router.push(("/matches/" + id + "/teams") as never)}
            className="bg-white rounded-2xl border border-suaza-border p-4 flex-row items-center justify-between"
          >
            <Text className="text-[15px] font-bold text-suaza-ink">팀 편성</Text>
            <Text className="text-[20px] leading-[20px] text-suaza-ink-faint">›</Text>
          </Pressable>
        )}

        {/* 기록 */}
        <Pressable
          onPress={() => router.push(("/matches/" + id + "/records") as never)}
          className="bg-white rounded-2xl border border-suaza-border p-4 flex-row items-center justify-between"
        >
          <Text className="text-[15px] font-bold text-suaza-ink">기록</Text>
          <Text className="text-[20px] leading-[20px] text-suaza-ink-faint">›</Text>
        </Pressable>

        {/* 포메이션 */}
        <Pressable
          onPress={() => router.push(("/matches/" + id + "/formation") as never)}
          className="bg-white rounded-2xl border border-suaza-border p-4 flex-row items-center justify-between"
        >
          <Text className="text-[15px] font-bold text-suaza-ink">포메이션</Text>
          <Text className="text-[20px] leading-[20px] text-suaza-ink-faint">›</Text>
        </Pressable>

        {/* 현황 */}
        <View className="bg-white rounded-2xl border border-suaza-border p-4 gap-3">
          <View className="flex-row items-baseline gap-2">
            <Text className="text-[15px] font-bold text-suaza-ink">현황</Text>
            <Text className="text-[13px] text-suaza-ink-muted">
              참석 {attending.length} · 불참 {absent.length}
            </Text>
          </View>

          <NameGroup title="참석" rows={attending} myId={myId} />
          <NameGroup title="불참" rows={absent} myId={myId} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Header({ onBack, title }: { onBack: () => void; title: string }) {
  return (
    <View className="flex-row items-center gap-3 px-4 py-4 bg-white border-b border-suaza-divider">
      <Pressable onPress={onBack} hitSlop={12} className="px-1">
        <Text className="text-[24px] leading-[24px] text-suaza-ink">‹</Text>
      </Pressable>
      <Text
        className="text-[17px] font-bold text-suaza-ink flex-1"
        numberOfLines={1}
      >
        {title}
      </Text>
    </View>
  );
}

function VoteButton({
  label,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const base = "flex-1 h-12 rounded-xl items-center justify-center border ";
  const tone = selected
    ? "bg-suaza-button border-suaza-button"
    : "bg-white border-suaza-border";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      className={base + tone + (disabled ? " opacity-50" : "")}
    >
      <Text
        className={
          "text-[15px] font-bold " + (selected ? "text-white" : "text-suaza-ink")
        }
      >
        {label}
      </Text>
    </Pressable>
  );
}

function NameGroup({
  title,
  rows,
  myId,
}: {
  title: string;
  rows: AttendanceRow[];
  myId?: string;
}) {
  return (
    <View className="gap-1.5">
      <Text className="text-[13px] text-suaza-ink-muted">
        {title} ({rows.length})
      </Text>
      {rows.length === 0 ? (
        <Text className="text-[13px] text-suaza-ink-faint">없음</Text>
      ) : (
        <View className="flex-row flex-wrap gap-1.5">
          {rows.map((r) => {
            const mine = r.player_id === myId;
            return (
              <View
                key={r.player_id}
                className={
                  "px-2.5 py-1 rounded-full border " +
                  (mine
                    ? "bg-suaza-ink border-suaza-ink"
                    : "bg-suaza-bg border-suaza-divider")
                }
              >
                <Text
                  className={
                    "text-[12px] " + (mine ? "text-white" : "text-suaza-ink-muted")
                  }
                >
                  {r.name}
                </Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}
