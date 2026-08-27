import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import { Card, ErrorBanner, Header, Loading, Screen } from "@/components/screen";
import {
  FOOT_LABEL,
  getMyProfile,
  POSITION_COLOR,
  POSITION_LABEL,
  POSITIONS,
  PREFERRED_FEET,
  TITLE_LABEL,
  updateMyProfile,
  type Profile,
} from "@/lib/profiles";
import { supabase } from "@/lib/supabase";
import { useTeam } from "@/lib/team-context";

export default function SettingsScreen() {
  const router = useRouter();
  const { team, teams, select } = useTeam();

  // 메뉴 노출용. 실제 권한은 RLS 와 서버 API 가 판정한다.
  const isManager = team?.role === "manager";
  const isPresident = team?.title === "president";
  const isStaff =
    isManager ||
    team?.title === "president" ||
    team?.title === "head_coach" ||
    team?.title === "coach";

  const [profile, setProfile] = useState<Profile | null>(null);
  const [nickname, setNickname] = useState("");
  const [jersey, setJersey] = useState("");
  const [positions, setPositions] = useState<string[]>([]);
  const [foot, setFoot] = useState<string | null>(null);
  const [injured, setInjured] = useState(false);
  const [onLeave, setOnLeave] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const p = await getMyProfile();
      setProfile(p);
      if (p) {
        setNickname(p.nickname ?? "");
        setJersey(p.jersey_number != null ? String(p.jersey_number) : "");
        setPositions(p.positions ?? []);
        setFoot(p.preferred_foot);
        setInjured(!!p.is_injured);
        setOnLeave(!!p.on_leave);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "불러오지 못했습니다.");
    }
  }, []);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  /** 탭하면 [주, 부] 순서로 최대 2개까지 토글된다. 웹과 같은 규칙. */
  function togglePosition(p: string) {
    setSaved(false);
    setPositions((cur) => {
      if (cur.includes(p)) return cur.filter((x) => x !== p);
      if (cur.length >= 2) return [cur[1], p];
      return [...cur, p];
    });
  }

  async function onSave() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const n = jersey.trim() === "" ? null : Number(jersey.trim());
      if (n !== null && (!Number.isInteger(n) || n < 0 || n > 999)) {
        throw new Error("등번호는 0~999 사이 숫자여야 합니다.");
      }
      await updateMyProfile({
        nickname: nickname || null,
        jersey_number: n,
        positions,
        preferred_foot: foot,
        is_injured: injured,
        on_leave: onLeave,
      });
      setSaved(true);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <Screen>
        <Header title="설정" back />
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header
        title="설정"
        back
        right={
          <Pressable
            onPress={onSave}
            disabled={saving}
            className={
              "px-3.5 py-1.5 rounded-lg " + (saving ? "bg-suaza-border" : "bg-suaza-button")
            }
          >
            {saving ? (
              <ActivityIndicator color="#ffffff" size="small" />
            ) : (
              <Text className="text-[13px] font-bold text-white">
                {saved ? "저장됨" : "저장"}
              </Text>
            )}
          </Pressable>
        }
      />
      <ErrorBanner message={error} />

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerClassName="p-5 gap-4" keyboardShouldPersistTaps="handled">
          {/* 계정 */}
          {profile && (
            <Card>
              <Text className="text-[17px] font-bold text-suaza-ink">
                {profile.name}
              </Text>
              <Text className="text-[13px] text-suaza-ink-muted mt-0.5">
                {TITLE_LABEL[profile.title] ?? profile.title}
                {team ? " · " + team.name : ""}
              </Text>
              <Text className="text-[12px] text-suaza-ink-faint mt-2">
                이름과 직책은 여기서 바꿀 수 없습니다. 직책 변경은 회장·감독이 합니다.
              </Text>
            </Card>
          )}

          {/* 팀 전환 — 소속이 둘 이상일 때만 */}
          {teams.length > 1 && (
            <View className="gap-2">
              <Text className="text-[13px] text-suaza-ink-muted px-1">팀 전환</Text>
              <View className="flex-row flex-wrap gap-2">
                {teams.map((t) => (
                  <Pressable
                    key={t.id}
                    onPress={() => select(t.id)}
                    className={
                      "px-3 py-1.5 rounded-full border " +
                      (t.id === team?.id
                        ? "bg-suaza-ink border-suaza-ink"
                        : "bg-white border-suaza-border")
                    }
                  >
                    <Text
                      className={
                        "text-[13px] " +
                        (t.id === team?.id
                          ? "text-white font-bold"
                          : "text-suaza-ink-muted")
                      }
                    >
                      {t.name}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          {/* 프로필 */}
          <View className="gap-2">
            <Text className="text-[13px] text-suaza-ink-muted px-1">프로필</Text>

            <Card>
              <Text className="text-[13px] text-suaza-ink-muted mb-1.5">별명</Text>
              <TextInput
                value={nickname}
                onChangeText={(v) => {
                  setNickname(v);
                  setSaved(false);
                }}
                placeholder="없음"
                placeholderTextColor="#B0B0B5"
                className="h-11 px-3 rounded-xl bg-suaza-bg border border-suaza-border text-[15px] text-suaza-ink"
              />

              <Text className="text-[13px] text-suaza-ink-muted mb-1.5 mt-4">
                등번호
              </Text>
              <TextInput
                value={jersey}
                onChangeText={(v) => {
                  setJersey(v.replace(/[^0-9]/g, ""));
                  setSaved(false);
                }}
                placeholder="없음"
                placeholderTextColor="#B0B0B5"
                keyboardType="number-pad"
                className="h-11 px-3 rounded-xl bg-suaza-bg border border-suaza-border text-[15px] text-suaza-ink"
              />

              <Text className="text-[13px] text-suaza-ink-muted mb-1.5 mt-4">
                포지션{"  "}
                <Text className="text-[12px] text-suaza-ink-faint">
                  최대 2개 · 먼저 고른 쪽이 주포지션
                </Text>
              </Text>
              <View className="flex-row gap-2">
                {POSITIONS.map((p) => {
                  const idx = positions.indexOf(p);
                  const on = idx >= 0;
                  return (
                    <Pressable
                      key={p}
                      onPress={() => togglePosition(p)}
                      className={
                        "flex-1 h-11 rounded-xl items-center justify-center border " +
                        (on ? "border-transparent" : "bg-white border-suaza-border")
                      }
                      style={on ? { backgroundColor: POSITION_COLOR[p] } : undefined}
                    >
                      <Text
                        className={
                          "text-[13px] font-bold " +
                          (on ? "text-white" : "text-suaza-ink-muted")
                        }
                      >
                        {p}
                        {idx === 0 ? " ●" : ""}
                      </Text>
                      <Text
                        className={
                          "text-[10px] " + (on ? "text-white" : "text-suaza-ink-faint")
                        }
                      >
                        {POSITION_LABEL[p]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text className="text-[13px] text-suaza-ink-muted mb-1.5 mt-4">주발</Text>
              <View className="flex-row gap-2">
                {PREFERRED_FEET.map((f) => (
                  <Pressable
                    key={f}
                    onPress={() => {
                      setFoot(foot === f ? null : f);
                      setSaved(false);
                    }}
                    className={
                      "flex-1 h-11 rounded-xl items-center justify-center border " +
                      (foot === f
                        ? "bg-suaza-button border-suaza-button"
                        : "bg-white border-suaza-border")
                    }
                  >
                    <Text
                      className={
                        "text-[13px] font-bold " +
                        (foot === f ? "text-white" : "text-suaza-ink-muted")
                      }
                    >
                      {FOOT_LABEL[f]}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </Card>

            <Toggle
              label="부상"
              hint="명단에 부상 표시가 붙습니다."
              value={injured}
              onChange={(v) => {
                setInjured(v);
                setSaved(false);
              }}
            />
            <Toggle
              label="휴식"
              hint="당분간 참여가 어려울 때 표시합니다."
              value={onLeave}
              onChange={(v) => {
                setOnLeave(v);
                setSaved(false);
              }}
            />
          </View>

          {/* 운영 — 스태프만 */}
          {isStaff && (
            <View className="gap-2">
              <Text className="text-[13px] text-suaza-ink-muted px-1">운영</Text>

              {isManager && (
                <Card onPress={() => router.push("/admin/join-requests" as never)}>
                  <View className="flex-row items-center justify-between">
                    <Text className="text-[15px] text-suaza-ink">가입 신청 관리</Text>
                    <Text className="text-[20px] leading-[20px] text-suaza-ink-faint">
                      ›
                    </Text>
                  </View>
                </Card>
              )}

              {isManager && (
                <Card onPress={() => router.push("/admin/team" as never)}>
                  <View className="flex-row items-center justify-between">
                    <Text className="text-[15px] text-suaza-ink">팀 설정</Text>
                    <Text className="text-[20px] leading-[20px] text-suaza-ink-faint">
                      ›
                    </Text>
                  </View>
                </Card>
              )}

              <Card onPress={() => router.push("/admin/stats" as never)}>
                <View className="flex-row items-center justify-between">
                  <Text className="text-[15px] text-suaza-ink">기록 항목 관리</Text>
                  <Text className="text-[20px] leading-[20px] text-suaza-ink-faint">
                    ›
                  </Text>
                </View>
              </Card>

              {isPresident && (
                <Card onPress={() => router.push("/admin/signups" as never)}>
                  <View className="flex-row items-center justify-between">
                    <Text className="text-[15px] text-suaza-ink">가입 승인</Text>
                    <Text className="text-[20px] leading-[20px] text-suaza-ink-faint">
                      ›
                    </Text>
                  </View>
                </Card>
              )}

              {/* 플랫폼 관리자만 쓸 수 있다. 서버가 권한을 검사하므로
                  여기서는 항상 보여주고 결과로 알린다. */}
              <Card onPress={() => router.push("/admin/teams" as never)}>
                <View className="flex-row items-center justify-between">
                  <Text className="text-[15px] text-suaza-ink">팀 관리 (플랫폼)</Text>
                  <Text className="text-[20px] leading-[20px] text-suaza-ink-faint">
                    ›
                  </Text>
                </View>
              </Card>
            </View>
          )}

          {/* 팀 */}
          <View className="gap-2">
            <Text className="text-[13px] text-suaza-ink-muted px-1">팀</Text>
            <Card onPress={() => router.push("/join-team" as never)}>
              <View className="flex-row items-center justify-between">
                <Text className="text-[15px] text-suaza-ink">팀 추가 가입</Text>
                <Text className="text-[20px] leading-[20px] text-suaza-ink-faint">
                  ›
                </Text>
              </View>
            </Card>
            <Card onPress={() => router.push("/create-team" as never)}>
              <View className="flex-row items-center justify-between">
                <Text className="text-[15px] text-suaza-ink">팀 만들기</Text>
                <Text className="text-[20px] leading-[20px] text-suaza-ink-faint">
                  ›
                </Text>
              </View>
            </Card>
            <Card onPress={() => router.push("/pending-approval" as never)}>
              <View className="flex-row items-center justify-between">
                <Text className="text-[15px] text-suaza-ink">승인 대기 확인</Text>
                <Text className="text-[20px] leading-[20px] text-suaza-ink-faint">
                  ›
                </Text>
              </View>
            </Card>
          </View>

          {/* 알림 */}
          <View className="gap-2">
            <Text className="text-[13px] text-suaza-ink-muted px-1">알림</Text>
            <Card onPress={() => router.push("/notifications" as never)}>
              <View className="flex-row items-center justify-between">
                <Text className="text-[15px] text-suaza-ink">알림 설정</Text>
                <Text className="text-[20px] leading-[20px] text-suaza-ink-faint">
                  ›
                </Text>
              </View>
            </Card>
          </View>

          {/* 문서 */}
          <View className="gap-2">
            <Text className="text-[13px] text-suaza-ink-muted px-1">문서</Text>
            <Card onPress={() => router.push("/terms" as never)}>
              <View className="flex-row items-center justify-between">
                <Text className="text-[15px] text-suaza-ink">이용약관</Text>
                <Text className="text-[20px] leading-[20px] text-suaza-ink-faint">
                  ›
                </Text>
              </View>
            </Card>
            <Card onPress={() => router.push("/privacy" as never)}>
              <View className="flex-row items-center justify-between">
                <Text className="text-[15px] text-suaza-ink">개인정보 처리방침</Text>
                <Text className="text-[20px] leading-[20px] text-suaza-ink-faint">
                  ›
                </Text>
              </View>
            </Card>
          </View>

          {/* 로그아웃 */}
          <Pressable
            onPress={() => supabase.auth.signOut()}
            className="bg-white rounded-2xl border border-suaza-border p-4 items-center"
          >
            <Text className="text-[15px] text-suaza-accent">로그아웃</Text>
          </Pressable>

          <View className="h-8" />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function Toggle({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <Pressable
      onPress={() => onChange(!value)}
      className="flex-row items-center justify-between bg-white rounded-2xl border border-suaza-border px-4 py-3"
    >
      <View className="flex-1">
        <Text className="text-[15px] text-suaza-ink">{label}</Text>
        <Text className="text-[12px] text-suaza-ink-faint mt-0.5">{hint}</Text>
      </View>
      <View
        className={
          "w-6 h-6 rounded-md items-center justify-center border " +
          (value
            ? "bg-suaza-button border-suaza-button"
            : "bg-white border-suaza-border")
        }
      >
        {value && <Text className="text-white text-[14px]">✓</Text>}
      </View>
    </Pressable>
  );
}
