import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";


import { Card, Empty, ErrorBanner, Header, Loading, Screen } from "@/components/screen";
import {
  formatMatchDate,
  getMatches,
  STATUS_LABEL,
  type Match,
} from "@/lib/matches";
import { formatRelative, getNotices, type Post } from "@/lib/posts";
import { getMyProfile, TITLE_LABEL, type Profile } from "@/lib/profiles";
import { useTeam } from "@/lib/team-context";

export default function HomeScreen() {
  const router = useRouter();
  const { team, loading: teamLoading } = useTeam();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [notices, setNotices] = useState<Post[]>([]);
  const [upcoming, setUpcoming] = useState<Match | null>(null);
  const [recent, setRecent] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!team) return;
    try {
      setError(null);
      const [p, n, all] = await Promise.all([
        getMyProfile(),
        getNotices(team.id, 3),
        getMatches(team.id),
      ]);
      setProfile(p);
      setNotices(n);
      // 웹 홈과 같은 기준: 예정/진행중 중 가장 이른 1건, 종료/취소 중 최근 2건.
      const live = all
        .filter((m) => m.status === "scheduled" || m.status === "in_progress")
        .sort(
          (a, b) =>
            new Date(a.match_date).getTime() - new Date(b.match_date).getTime(),
        );
      setUpcoming(live[0] ?? null);
      setRecent(
        all.filter((m) => m.status === "done" || m.status === "canceled").slice(0, 2),
      );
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
        <Header title="OurMatch" />
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header
        title="OurMatch"
        subtitle={team?.name}
        right={
          <Pressable
            onPress={() => router.push("/settings" as never)}
            hitSlop={8}
            className="px-3 py-1.5 rounded-lg border border-suaza-border"
          >
            <Text className="text-[13px] text-suaza-ink-muted">설정</Text>
          </Pressable>
        }
      />
      <ErrorBanner message={error} />

      <ScrollView
        contentContainerClassName="p-5 gap-4"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {/* 소속 팀이 없을 때 */}
        {!team && (
          <Card onPress={() => router.push("/join-team" as never)}>
            <Text className="text-[15px] font-bold text-suaza-ink">
              소속된 팀이 없습니다
            </Text>
            <Text className="text-[13px] text-suaza-ink-muted mt-1">
              팀에 가입 신청하면 회장 승인 후 이용할 수 있습니다.
            </Text>
            <Text className="text-[13px] font-bold text-[#2563EB] mt-2">
              팀 찾아보기 ›
            </Text>
          </Card>
        )}

        {/* 내 프로필 요약 */}
        {profile && (
          <Card>
            <View className="flex-row items-center gap-3">
              <View className="w-12 h-12 rounded-full bg-suaza-bg border border-suaza-divider items-center justify-center">
                <Text className="text-[18px]">
                  {profile.jersey_number != null ? profile.jersey_number : "⚽"}
                </Text>
              </View>
              <View className="flex-1">
                <Text className="text-[17px] font-bold text-suaza-ink">
                  {profile.name}
                  {profile.nickname ? "  " + profile.nickname : ""}
                </Text>
                <Text className="text-[13px] text-suaza-ink-muted mt-0.5">
                  {TITLE_LABEL[profile.title] ?? profile.title}
                  {profile.positions?.length
                    ? " · " + profile.positions.join(", ")
                    : ""}
                </Text>
              </View>
              {(profile.is_injured || profile.on_leave) && (
                <View className="px-2 py-1 rounded-md bg-suaza-accent/10">
                  <Text className="text-[11px] text-suaza-accent">
                    {profile.is_injured ? "부상" : "휴식"}
                  </Text>
                </View>
              )}
            </View>
          </Card>
        )}

        {/* 다가오는 경기 */}
        <View className="gap-2">
          <Text className="text-[15px] font-bold text-suaza-ink px-1">
            다가오는 경기
          </Text>
          {upcoming ? (
            <Card onPress={() => router.push(("/matches/" + upcoming.id) as never)}>
              <View className="flex-row items-center justify-between mb-1.5">
                <Text className="text-[13px] text-suaza-ink-muted">
                  {formatMatchDate(upcoming.match_date)}
                </Text>
                <View className="px-2 py-0.5 rounded-md bg-suaza-bg border border-suaza-divider">
                  <Text className="text-[11px] text-suaza-ink-muted">
                    {STATUS_LABEL[upcoming.status] ?? upcoming.status}
                  </Text>
                </View>
              </View>
              <Text className="text-[18px] font-bold text-suaza-ink">
                vs {upcoming.opponent}
              </Text>
              {upcoming.location && (
                <Text className="text-[13px] text-suaza-ink-faint mt-1">
                  {upcoming.location}
                </Text>
              )}
            </Card>
          ) : (
            <Card>
              <Text className="text-[14px] text-suaza-ink-faint">
                예정된 경기가 없습니다.
              </Text>
            </Card>
          )}
        </View>

        {/* 공지 */}
        <View className="gap-2">
          <Text className="text-[15px] font-bold text-suaza-ink px-1">공지</Text>
          {notices.length === 0 ? (
            <Card>
              <Text className="text-[14px] text-suaza-ink-faint">
                등록된 공지가 없습니다.
              </Text>
            </Card>
          ) : (
            notices.map((n) => (
              <Card key={n.id} onPress={() => router.push(("/board/" + n.id) as never)}>
                <Text className="text-[15px] font-bold text-suaza-ink" numberOfLines={1}>
                  {n.title}
                </Text>
                <Text className="text-[13px] text-suaza-ink-muted mt-1" numberOfLines={2}>
                  {n.content}
                </Text>
                <Text className="text-[12px] text-suaza-ink-faint mt-2">
                  {n.author?.name ?? "?"} · {formatRelative(n.created_at)}
                </Text>
              </Card>
            ))
          )}
        </View>

        {/* 최근 결과 */}
        <View className="gap-2">
          <Text className="text-[15px] font-bold text-suaza-ink px-1">
            최근 결과
          </Text>
          {recent.length === 0 ? (
            <Empty text="지난 경기가 없습니다." />
          ) : (
            recent.map((m) => (
              <Card key={m.id} onPress={() => router.push(("/matches/" + m.id) as never)}>
                <View className="flex-row items-center justify-between">
                  <View className="flex-1">
                    <Text className="text-[13px] text-suaza-ink-muted">
                      {formatMatchDate(m.match_date)}
                    </Text>
                    <Text className="text-[16px] font-bold text-suaza-ink mt-0.5">
                      vs {m.opponent}
                    </Text>
                  </View>
                  {m.our_score !== null && m.opponent_score !== null && (
                    <Text className="text-[18px] font-bold text-suaza-ink">
                      {m.our_score} : {m.opponent_score}
                    </Text>
                  )}
                </View>
              </Card>
            ))
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}
