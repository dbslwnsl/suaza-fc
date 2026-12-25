import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  getMatchAttendance,
  type MatchAttendance,
  type VotePlayer,
} from "@/lib/attendance";
import { useAuth } from "@/lib/auth";
import { getNotices, type Notice } from "@/lib/board";
import { formatLongDate, formatStampDate } from "@/lib/datetime";
import { MEGAPHONE_ICON } from "@/lib/icons";
import {
  autoProgressDueMatches,
  getRecentMatches,
  getTeamName,
  getUpcomingMatch,
  isAttendanceVoteLocked,
  STATUS_BADGE_BG,
  STATUS_BADGE_TEXT,
  STATUS_LABEL,
  type HomeMatch,
} from "@/lib/matches";
import {
  getMyProfile,
  POSITION_COLOR,
  POSITION_ORDER,
  TITLE_BADGE_BG,
  TITLE_BADGE_TEXT,
  TITLE_LABEL,
  type MyProfile,
} from "@/lib/members";
import { supabase } from "@/lib/supabase";
import { useTeam } from "@/lib/team-context";

export default function HomeScreen() {
  const router = useRouter();
  const { session } = useAuth();
  // 현재 팀은 팀 컨텍스트가 정한다 — 다른 탭과 같은 팀을 보게 된다.
  const { team: current, loading: teamLoading, reload: reloadTeams } = useTeam();
  const team = current;

  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [upcoming, setUpcoming] = useState<HomeMatch | null>(null);
  const [recent, setRecent] = useState<HomeMatch[]>([]);
  const [attendance, setAttendance] = useState<MatchAttendance | null>(null);
  const [openNotice, setOpenNotice] = useState<Notice | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);

      // 시각이 지난 경기 상태를 먼저 정리해야 아래 "예정" 조회 결과가 맞다.
      await autoProgressDueMatches();

      if (!current) {
        setProfile(null);
        setNotices([]);
        setUpcoming(null);
        setRecent([]);
        setAttendance(null);
        return;
      }

      const [myProfile, teamNotices, next, past] = await Promise.all([
        getMyProfile(),
        getNotices(current.id),
        getUpcomingMatch(current.id),
        getRecentMatches(current.id),
      ]);

      setProfile(myProfile);
      setNotices(teamNotices);
      setUpcoming(next);
      setRecent(past);

      // 프로필 행이 없는 계정도 있으므로 내 id 는 프로필이 아니라 세션에서 받는다.
      const myId = session?.user.id ?? null;
      if (next && myId) {
        setAttendance(
          await getMatchAttendance(
            next.id,
            current.id,
            myId,
            !!myProfile?.is_injured || !!myProfile?.on_leave,
          ),
        );
      } else {
        setAttendance(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "불러오지 못했습니다.");
    }
  }, [session, current]);

  useEffect(() => {
    // 팀 목록이 올 때까지 기다린다 — 그 전에 돌면 "소속 팀 없음"이 잠깐 보인다.
    if (teamLoading) return;
    load().finally(() => setLoading(false));
  }, [load, teamLoading]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    // 팀이 바뀌면 current 가 바뀌어 위 effect 가 다시 불러온다.
    await reloadTeams();
    await load();
    setRefreshing(false);
  }, [load, reloadTeams]);

  if (loading || teamLoading) {
    return (
      <SafeAreaView
        className="flex-1 bg-white items-center justify-center"
        edges={["top"]}
      >
        <ActivityIndicator color="#121726" />
      </SafeAreaView>
    );
  }

  const locked = upcoming ? isAttendanceVoteLocked(upcoming) : false;

  return (
    <SafeAreaView className="flex-1 bg-white" edges={["top"]}>
      <ScrollView
        contentContainerClassName="px-6 py-8 gap-4"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {error && (
          <View className="p-3 rounded-xl bg-suaza-accent/10">
            <Text className="text-[13px] text-suaza-accent">{error}</Text>
          </View>
        )}

        {/* 헤더 — 팀 브랜딩 + 설정 진입. 설정은 탭 바에 없어서 여기가 유일한 입구다. */}
        <View className="flex-row items-center gap-2">
          {team?.emblem_url ? (
            <Image
              source={{ uri: team.emblem_url }}
              style={{ width: 28, height: 28, borderRadius: 8 }}
              contentFit="cover"
            />
          ) : (
            <View className="w-7 h-7 rounded-lg bg-suaza-button items-center justify-center">
              <Text className="text-[14px] font-bold text-white">
                {team?.name.charAt(0) ?? "?"}
              </Text>
            </View>
          )}
          <Text
            className="text-[28px] font-bold text-suaza-ink flex-1"
            numberOfLines={1}
          >
            {team?.name ?? "소속 팀 없음"}
          </Text>
          <Pressable
            onPress={() => router.push("/settings" as never)}
            hitSlop={8}
            className="px-3 py-1.5 rounded-lg border border-suaza-border"
          >
            <Text className="text-[13px] text-suaza-ink-muted">설정</Text>
          </Pressable>
          {/* 세션이 사라지면 _layout 의 AuthGate 가 로그인 화면으로 넘긴다. */}
          <Pressable
            onPress={() => supabase.auth.signOut()}
            hitSlop={8}
            className="px-3 py-1.5 rounded-lg border border-suaza-border"
          >
            <Text className="text-[13px] text-suaza-accent">로그아웃</Text>
          </Pressable>
        </View>

        {!team ? (
          <>
            <Pressable
              onPress={() => router.push("/join-team" as never)}
              className="p-4 rounded-2xl border border-suaza-border"
            >
              <Text className="text-[15px] font-bold text-suaza-ink">
                소속된 팀이 없습니다
              </Text>
              <Text className="text-[13px] text-suaza-ink-muted mt-1">
                팀에 가입 신청하면 회장 승인 후 이용할 수 있습니다.
              </Text>
              <Text className="text-[13px] font-bold text-[#2563EB] mt-2">
                팀 찾아보기 ›
              </Text>
            </Pressable>
            <Pressable
              onPress={() => router.push("/create-team" as never)}
              className="p-4 rounded-2xl border border-suaza-border"
            >
              <Text className="text-[15px] font-bold text-suaza-ink">
                새 팀을 만들고 싶으신가요?
              </Text>
              <Text className="text-[13px] text-suaza-ink-muted mt-1">
                팀 생성을 신청하면 운영자 승인 후 이용할 수 있습니다. 신청자는
                회장이 됩니다.
              </Text>
              <Text className="text-[13px] font-bold text-[#2563EB] mt-2">
                팀 만들기 ›
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            {/* 내 프로필 */}
            <View className="flex-row items-start gap-3">
              <View className="w-20 h-20 rounded-2xl overflow-hidden bg-gray-100 items-center justify-center">
                {profile?.avatar_url ? (
                  // expo-image 에는 className 이 적용되지 않는다(cssInterop 미등록). style 로 준다.
                  <Image
                    source={{ uri: profile.avatar_url }}
                    style={{ width: "100%", height: "100%" }}
                    contentFit="cover"
                  />
                ) : (
                  <Text className="text-[24px] font-bold text-suaza-ink">
                    {profile?.name?.charAt(0) ?? "?"}
                  </Text>
                )}
              </View>

              <View className="flex-1 gap-1">
                {profile ? (
                  <>
                    <View className="flex-row items-center gap-1.5 flex-wrap">
                      <Text className="text-[17px] font-bold text-suaza-ink">
                        {profile.name}
                      </Text>
                      {!!profile.title && (
                        <View
                          className={`px-2 py-0.5 rounded-full ${
                            TITLE_BADGE_BG[profile.title] ?? "bg-gray-100"
                          }`}
                        >
                          <Text
                            className={`text-[11px] ${
                              TITLE_BADGE_TEXT[profile.title] ?? "text-gray-700"
                            }`}
                          >
                            {TITLE_LABEL[profile.title] ?? profile.title}
                          </Text>
                        </View>
                      )}
                      {profile.jersey_number != null && (
                        <Text className="text-[14px] font-bold text-[#338CF2]">
                          #{profile.jersey_number}
                        </Text>
                      )}
                    </View>

                    <Text className="text-[12px] text-suaza-ink-muted">
                      {session?.user.email}
                    </Text>

                    {!!profile.positions?.length && (
                      <View className="flex-row items-center gap-2 flex-wrap">
                        {profile.positions.map((p) => (
                          <PositionBadge key={p} position={p} />
                        ))}
                      </View>
                    )}
                  </>
                ) : (
                  <>
                    <Text className="text-[17px] font-bold text-suaza-ink">
                      {session?.user.email}
                    </Text>
                    <Text className="text-[13px] text-amber-700">
                      ⚠️ 프로필 정보가 없습니다.
                    </Text>
                  </>
                )}
              </View>
            </View>

            <View className="h-px bg-suaza-border" />

            {/* 공지 최신 3건 */}
            {notices.length > 0 ? (
              <View className="border-l-2 border-suaza-accent pl-4">
                {notices.map((n, i) => (
                  <View
                    key={n.id}
                    // NativeWind 는 divide-y / first: / last: 를 지원하지 않아 삼항으로 대체한다.
                    className={`py-3 ${
                      i === 0 ? "pt-0" : "border-t border-suaza-border"
                    } ${i === notices.length - 1 ? "pb-0" : ""}`}
                  >
                    <NoticeCard
                      notice={n}
                      showLabel={i === 0}
                      onPress={() => setOpenNotice(n)}
                    />
                  </View>
                ))}
              </View>
            ) : (
              <View className="flex-row items-center gap-2">
                <View className="px-2 py-0.5 rounded bg-gray-200">
                  <Text className="text-[11px] font-medium text-gray-600">
                    공지
                  </Text>
                </View>
                <Text className="text-[13px] text-suaza-ink-muted">
                  등록된 공지가 없습니다
                </Text>
              </View>
            )}

            <View className="h-px bg-suaza-border" />

            {/* 다가오는 경기 + 출석 현황 */}
            {upcoming && (
              <View className="gap-3">
                {/* 투표는 경기 상세에서 한다 — 눌러서 들어간다. */}
                <Pressable
                  className="gap-1"
                  onPress={() => router.push(("/matches/" + upcoming.id) as never)}
                >
                  <View className="flex-row items-center justify-between gap-2">
                    <Text
                      className="text-[17px] font-bold text-suaza-ink flex-1"
                      numberOfLines={1}
                    >
                      vs {upcoming.opponent}
                    </Text>
                    <View
                      className={`px-2 py-0.5 rounded ${
                        STATUS_BADGE_BG[upcoming.status] ?? "bg-gray-100"
                      }`}
                    >
                      <Text
                        className={`text-[12px] ${
                          STATUS_BADGE_TEXT[upcoming.status] ?? "text-gray-700"
                        }`}
                      >
                        {STATUS_LABEL[upcoming.status] ?? upcoming.status}
                      </Text>
                    </View>
                  </View>
                  <View className="flex-row items-center gap-2">
                    <Text
                      className="text-[12px] text-suaza-ink-muted flex-1"
                      numberOfLines={1}
                    >
                      {formatLongDate(upcoming.match_date)}
                    </Text>
                    {locked && (
                      <View className="px-2 py-0.5 rounded-full bg-gray-100">
                        <Text className="text-[11px] font-bold text-gray-600">
                          투표마감
                        </Text>
                      </View>
                    )}
                  </View>
                </Pressable>

                {attendance && <AttendanceSummary attendance={attendance} />}
              </View>
            )}

            {/* 지난 경기 최근 2건 */}
            {recent.length > 0 && (
              <View className="gap-3">
                <View className="h-px bg-suaza-border" />
                <Pressable onPress={() => router.push("/matches")}>
                  <Text className="text-[17px] font-bold text-suaza-ink">
                    지난 경기
                  </Text>
                </Pressable>
                <View>
                  {recent.map((m, i) => (
                    <Pressable
                      key={m.id}
                      onPress={() => router.push(("/matches/" + m.id) as never)}
                      className={`py-4 ${
                        i === 0 ? "pt-0" : "border-t border-suaza-border"
                      }`}
                    >
                      <PastMatchCard match={m} />
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
          </>
        )}
      </ScrollView>

      <NoticeModal notice={openNotice} onClose={() => setOpenNotice(null)} />
    </SafeAreaView>
  );
}

function PositionBadge({ position }: { position: string }) {
  const color = POSITION_COLOR[position] ?? "#9CA3AF";
  return (
    <View
      className="flex-row items-center gap-1 px-2 py-0.5 rounded-md"
      // 포지션 색은 토큰이 아니라 값이라 style 로 준다(웹도 같은 방식).
      style={{ backgroundColor: color + "1A" }}
    >
      <View
        className="w-1.5 h-1.5 rounded-full"
        style={{ backgroundColor: color }}
      />
      <Text className="text-[12px] font-bold" style={{ color }}>
        {position}
      </Text>
    </View>
  );
}

function NoticeCard({
  notice,
  showLabel,
  onPress,
}: {
  notice: Notice;
  showLabel: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} className="gap-1">
      {showLabel && (
        <View className="flex-row items-center gap-1.5">
          <Image
            source={{ uri: MEGAPHONE_ICON }}
            style={{ width: 18, height: 18 }}
            contentFit="contain"
            transition={0}
          />
          <Text className="text-[17px] font-bold text-suaza-ink">공지</Text>
        </View>
      )}
      <Text className="text-[15px] font-bold text-suaza-ink" numberOfLines={1}>
        {notice.title}
      </Text>
      <Text className="text-[12px] text-suaza-ink-muted">
        {formatStampDate(notice.created_at)}
      </Text>
      <Text className="text-[13px] text-suaza-ink-muted" numberOfLines={3}>
        {notice.content}
      </Text>
    </Pressable>
  );
}

function NoticeModal({
  notice,
  onClose,
}: {
  notice: Notice | null;
  onClose: () => void;
}) {
  return (
    <Modal
      visible={notice != null}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable className="flex-1 bg-black/40 justify-end" onPress={onClose}>
        {/* 시트 안을 눌렀을 때 닫히지 않도록 이벤트를 흡수한다. */}
        <Pressable
          className="bg-white rounded-t-2xl max-h-[85%] pb-8"
          onPress={() => {}}
        >
          <View className="w-10 h-1 rounded-full bg-suaza-border self-center my-2" />
          <View className="flex-row items-center justify-between px-5 pb-3">
            <View className="flex-1 gap-1">
              <View className="flex-row items-center gap-1.5">
                <Image
                  source={{ uri: MEGAPHONE_ICON }}
                  style={{ width: 18, height: 18 }}
                  contentFit="contain"
                  transition={0}
                />
                <Text className="text-[17px] font-bold text-suaza-ink">공지</Text>
              </View>
              {notice && (
                <Text className="text-[12px] text-suaza-ink-muted">
                  {formatStampDate(notice.created_at)}
                </Text>
              )}
            </View>
            <Pressable onPress={onClose} hitSlop={8} className="px-2">
              <Text className="text-[18px] text-suaza-ink-muted">✕</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerClassName="px-5 pb-4 gap-2">
            <Text className="text-[16px] font-bold text-suaza-ink">
              {notice?.title}
            </Text>
            <Text className="text-[14px] text-suaza-ink leading-6">
              {notice?.content}
            </Text>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const STAT_COLOR = {
  attending: "#22C55E",
  absent: "#EF3E3E",
  undecided: "#9CA3AF",
  nonVoters: "#D1D5DB",
} as const;

/**
 * 출석 현황 — 집계와 참석자 명단만 보여주는 읽기 전용 패널.
 * 투표는 경기 상세 화면(matches/[id])에서 한다.
 */
function AttendanceSummary({ attendance }: { attendance: MatchAttendance }) {
  const { byStatus, nonVoters } = attendance;
  const stats = [
    { key: "attending", label: "참석", count: byStatus.attending.length },
    { key: "absent", label: "불참", count: byStatus.absent.length },
    { key: "undecided", label: "미정", count: byStatus.undecided.length },
    { key: "nonVoters", label: "미투표", count: nonVoters.length },
  ] as const;

  // 참석자를 주포지션(positions[0]) 기준으로 묶는다. 순서는 FW → MF → DF → GK → 기타.
  const groups: { position: string; players: VotePlayer[] }[] = [];
  for (const position of [...POSITION_ORDER, "기타"]) {
    const players = byStatus.attending.filter((p) => {
      const main = p.positions?.[0];
      return position === "기타"
        ? !main || !POSITION_ORDER.includes(main)
        : main === position;
    });
    if (players.length > 0) groups.push({ position, players });
  }

  return (
    <View className="gap-3">
      <View className="flex-row py-1">
        {stats.map((s, i) => (
          <View
            key={s.key}
            className={`flex-1 items-center gap-0.5 ${
              i < stats.length - 1 ? "border-r border-suaza-border" : ""
            }`}
          >
            <View
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: STAT_COLOR[s.key] }}
            />
            <Text className="text-[20px] font-bold text-suaza-ink">
              {s.count}
            </Text>
            <Text className="text-[11px] text-suaza-ink-muted">{s.label}</Text>
          </View>
        ))}
      </View>

      {groups.length > 0 ? (
        <View className="gap-1.5">
          {groups.map((g) => (
            <View key={g.position} className="flex-row items-start gap-2">
              <Text
                className="w-7 text-[11px] font-bold"
                style={{ color: POSITION_COLOR[g.position] ?? "#9CA3AF" }}
              >
                {g.position}
              </Text>
              <View className="flex-1 flex-row flex-wrap gap-x-2">
                {g.players.map((p) => (
                  <Text key={p.id} className="text-[12px] text-suaza-ink">
                    {p.name}
                  </Text>
                ))}
              </View>
            </View>
          ))}
        </View>
      ) : (
        <Text className="text-[12px] text-suaza-ink-faint">
          아직 참석한 멤버가 없어요
        </Text>
      )}
    </View>
  );
}

function PastMatchCard({ match }: { match: HomeMatch }) {
  const isIntra = match.opponent === "자체전";
  const accent = isIntra ? "#8B5CF6" : "#F0524F";
  const canceled = match.status === "canceled";
  const ourScore = match.our_score ?? 0;
  const oppScore = match.opponent_score ?? 0;
  // 표시되는 점수 기준으로 결과를 낸다 — 둘 다 미입력(0/0)이어도 동률이면 무승부.
  const result =
    ourScore > oppScore ? "win" : ourScore < oppScore ? "lose" : "draw";

  const teamLabel = (t: "A" | "B") => getTeamName(match, t);
  const homeName = isIntra ? teamLabel("A") : "수아자FC";
  const awayName = isIntra ? teamLabel("B") : match.opponent;

  const resultLabel = canceled
    ? "취소"
    : isIntra
      ? result === "draw"
        ? "무승부"
        : `${teamLabel(result === "win" ? "A" : "B")}승`
      : result === "win"
        ? "승"
        : result === "lose"
          ? "패"
          : "무";

  const badgeBg = canceled
    ? "bg-gray-100"
    : result === "win"
      ? "bg-green-100"
      : result === "lose"
        ? "bg-red-100"
        : "bg-gray-100";
  const badgeText = canceled
    ? "text-gray-500"
    : result === "win"
      ? "text-green-700"
      : result === "lose"
        ? "text-red-700"
        : "text-gray-700";

  return (
    <View className="flex-row gap-3">
      <View
        className="w-1 self-stretch rounded-full"
        style={{ backgroundColor: accent }}
      />
      <View className="flex-1 gap-1.5">
        <View className="flex-row items-center gap-2">
          <Text
            className="text-[15px] font-bold text-suaza-ink flex-1"
            numberOfLines={1}
          >
            {homeName}{" "}
            {canceled ? (
              "vs "
            ) : (
              <>
                <Text className="text-[17px] text-[#338CF2]">{ourScore}</Text>
                <Text className="text-[12px] font-normal text-suaza-ink-muted">
                  {" 종료 "}
                </Text>
                <Text className="text-[17px] text-[#338CF2]">{oppScore}</Text>
                {" "}
              </>
            )}
            {awayName}
          </Text>
          <View className={`px-2 py-0.5 rounded ${badgeBg}`}>
            <Text className={`text-[12px] font-bold ${badgeText}`}>
              {resultLabel}
            </Text>
          </View>
        </View>
        <View className="gap-0.5">
          <View className="flex-row items-center gap-2">
            <Text
              className="text-[12px] text-suaza-ink-muted flex-1"
              numberOfLines={1}
            >
              {formatLongDate(match.match_date)}
            </Text>
            <Text className="text-[12px] font-medium" style={{ color: accent }}>
              {isIntra ? "자체전" : "상대전"}
            </Text>
          </View>
          {!!match.location && (
            <Text className="text-[12px] text-suaza-ink-muted" numberOfLines={1}>
              {match.location}
            </Text>
          )}
        </View>
      </View>
    </View>
  );
}
