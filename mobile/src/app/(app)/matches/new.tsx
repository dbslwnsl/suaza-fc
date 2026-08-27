import DateTimePicker from "@react-native-community/datetimepicker";
import { useRouter } from "expo-router";
import { useState } from "react";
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

import { Card, ErrorBanner, Header, Screen } from "@/components/screen";
import { notifyNewMatch } from "@/lib/api";
import { createMatch, DEFAULT_MATCH_DURATION_HOURS } from "@/lib/matches";
import { useTeam } from "@/lib/team-context";

/** 경기 시간 선택지 — 웹과 같이 0.5시간 단위. */
const DURATIONS = [1, 1.5, 2, 2.5, 3];

function fmt(d: Date) {
  const w = ["일", "월", "화", "수", "목", "금", "토"][d.getDay()];
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return (
    d.getFullYear() +
    "년 " +
    (d.getMonth() + 1) +
    "월 " +
    d.getDate() +
    "일 (" +
    w +
    ") " +
    hh +
    ":" +
    mm
  );
}

export default function NewMatchScreen() {
  const router = useRouter();
  const { team } = useTeam();

  const [opponent, setOpponent] = useState("");
  const [matchDate, setMatchDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    d.setHours(6, 0, 0, 0);
    return d;
  });
  const [location, setLocation] = useState("");
  const [useDeadline, setUseDeadline] = useState(true);
  const [deadline, setDeadline] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 6);
    d.setHours(12, 0, 0, 0);
    return d;
  });
  const [duration, setDuration] = useState(DEFAULT_MATCH_DURATION_HOURS);
  const [notes, setNotes] = useState("");
  const [teamA, setTeamA] = useState("");
  const [teamB, setTeamB] = useState("");

  const [picker, setPicker] = useState<null | {
    target: "match" | "deadline";
    mode: "date" | "time";
  }>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isIntra = opponent.trim() === "자체전";
  const canSubmit = opponent.trim().length > 0 && !!team && !submitting;

  function onPicked(event: unknown, picked?: Date) {
    const target = picker?.target;
    const mode = picker?.mode;
    setPicker(null);
    if (!picked || !target) return;

    const base = target === "match" ? matchDate : deadline;
    const next = new Date(base);
    if (mode === "date") {
      next.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
    } else {
      next.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
    }
    if (target === "match") setMatchDate(next);
    else setDeadline(next);
  }

  async function onSubmit() {
    if (!canSubmit || !team) return;
    setSubmitting(true);
    setError(null);
    try {
      const id = await createMatch({
        teamId: team.id,
        opponent,
        matchDate,
        location: location || null,
        voteDeadline: useDeadline ? deadline : null,
        durationHours: duration,
        notes: notes || null,
        teamAName: teamA,
        teamBName: teamB,
      });
      // 알림은 service_role 이 필요해 서버가 보낸다. 실패해도 경기는 이미 저장됐으므로
      // 등록 흐름을 막지 않는다 — 서버가 스태프 여부를 다시 확인하고 중복도 걸러낸다.
      const notified = await notifyNewMatch(id);
      if (!notified.ok) {
        console.log("[match] 알림 발송 실패:", notified.error);
      }

      router.replace(("/matches/" + id) as never);
    } catch (e) {
      // 스태프가 아니면 RLS(matches_write_staff)가 거부한다.
      setError(e instanceof Error ? e.message : "저장하지 못했습니다.");
      setSubmitting(false);
    }
  }

  return (
    <Screen>
      <Header
        title="경기 등록"
        back
        right={
          <Pressable
            onPress={onSubmit}
            disabled={!canSubmit}
            className={
              "px-3.5 py-1.5 rounded-lg " +
              (canSubmit ? "bg-suaza-button" : "bg-suaza-border")
            }
          >
            {submitting ? (
              <ActivityIndicator color="#ffffff" size="small" />
            ) : (
              <Text className="text-[13px] font-bold text-white">등록</Text>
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
          <Card>
            <Text className="text-[13px] text-suaza-ink-muted mb-1.5">상대팀</Text>
            <TextInput
              value={opponent}
              onChangeText={setOpponent}
              placeholder="상대팀 이름 또는 자체전"
              placeholderTextColor="#B0B0B5"
              className="h-11 px-3 rounded-xl bg-suaza-bg border border-suaza-border text-[15px] text-suaza-ink"
            />
            <View className="flex-row gap-2 mt-2">
              {["자체전", "친선경기"].map((q) => (
                <Pressable
                  key={q}
                  onPress={() => setOpponent(q)}
                  className="px-3 py-1.5 rounded-full bg-white border border-suaza-border"
                >
                  <Text className="text-[12px] text-suaza-ink-muted">{q}</Text>
                </Pressable>
              ))}
            </View>

            {isIntra && (
              <View className="mt-4 gap-2">
                <Text className="text-[13px] text-suaza-ink-muted">
                  자체전 팀 이름
                </Text>
                <View className="flex-row gap-2">
                  <TextInput
                    value={teamA}
                    onChangeText={setTeamA}
                    placeholder="A팀"
                    placeholderTextColor="#B0B0B5"
                    className="flex-1 h-11 px-3 rounded-xl bg-suaza-bg border border-suaza-border text-[15px] text-suaza-ink"
                  />
                  <TextInput
                    value={teamB}
                    onChangeText={setTeamB}
                    placeholder="B팀"
                    placeholderTextColor="#B0B0B5"
                    className="flex-1 h-11 px-3 rounded-xl bg-suaza-bg border border-suaza-border text-[15px] text-suaza-ink"
                  />
                </View>
              </View>
            )}
          </Card>

          <Card>
            <Text className="text-[13px] text-suaza-ink-muted mb-1.5">경기 일시</Text>
            <View className="flex-row gap-2">
              <Pressable
                onPress={() => setPicker({ target: "match", mode: "date" })}
                className="flex-1 h-11 px-3 rounded-xl bg-suaza-bg border border-suaza-border justify-center"
              >
                <Text className="text-[15px] text-suaza-ink">{fmt(matchDate)}</Text>
              </Pressable>
              <Pressable
                onPress={() => setPicker({ target: "match", mode: "time" })}
                className="h-11 px-4 rounded-xl bg-white border border-suaza-border justify-center"
              >
                <Text className="text-[13px] text-suaza-ink-muted">시각</Text>
              </Pressable>
            </View>

            <Text className="text-[13px] text-suaza-ink-muted mb-1.5 mt-4">장소</Text>
            <TextInput
              value={location}
              onChangeText={setLocation}
              placeholder="경기장"
              placeholderTextColor="#B0B0B5"
              className="h-11 px-3 rounded-xl bg-suaza-bg border border-suaza-border text-[15px] text-suaza-ink"
            />

            <Text className="text-[13px] text-suaza-ink-muted mb-1.5 mt-4">
              경기 시간
            </Text>
            <View className="flex-row gap-2">
              {DURATIONS.map((h) => (
                <Pressable
                  key={h}
                  onPress={() => setDuration(h)}
                  className={
                    "flex-1 h-10 rounded-xl items-center justify-center border " +
                    (duration === h
                      ? "bg-suaza-button border-suaza-button"
                      : "bg-white border-suaza-border")
                  }
                >
                  <Text
                    className={
                      "text-[13px] font-bold " +
                      (duration === h ? "text-white" : "text-suaza-ink-muted")
                    }
                  >
                    {h}시간
                  </Text>
                </Pressable>
              ))}
            </View>
          </Card>

          <Card>
            <Pressable
              onPress={() => setUseDeadline((v) => !v)}
              className="flex-row items-center justify-between"
            >
              <View className="flex-1">
                <Text className="text-[15px] text-suaza-ink">투표 마감 설정</Text>
                <Text className="text-[12px] text-suaza-ink-faint mt-0.5">
                  이 시각이 지나면 출석 투표가 잠깁니다.
                </Text>
              </View>
              <View
                className={
                  "w-6 h-6 rounded-md items-center justify-center border " +
                  (useDeadline
                    ? "bg-suaza-button border-suaza-button"
                    : "bg-white border-suaza-border")
                }
              >
                {useDeadline && <Text className="text-white text-[14px]">✓</Text>}
              </View>
            </Pressable>

            {useDeadline && (
              <View className="flex-row gap-2 mt-3">
                <Pressable
                  onPress={() => setPicker({ target: "deadline", mode: "date" })}
                  className="flex-1 h-11 px-3 rounded-xl bg-suaza-bg border border-suaza-border justify-center"
                >
                  <Text className="text-[15px] text-suaza-ink">{fmt(deadline)}</Text>
                </Pressable>
                <Pressable
                  onPress={() => setPicker({ target: "deadline", mode: "time" })}
                  className="h-11 px-4 rounded-xl bg-white border border-suaza-border justify-center"
                >
                  <Text className="text-[13px] text-suaza-ink-muted">시각</Text>
                </Pressable>
              </View>
            )}
          </Card>

          <Card>
            <Text className="text-[13px] text-suaza-ink-muted mb-1.5">메모</Text>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="선택 사항"
              placeholderTextColor="#B0B0B5"
              multiline
              textAlignVertical="top"
              className="min-h-[90px] p-3 rounded-xl bg-suaza-bg border border-suaza-border text-[15px] text-suaza-ink"
            />
          </Card>

          <Text className="text-[12px] text-suaza-ink-faint text-center">
            등록하면 팀 전원에게 알림이 갑니다.
          </Text>

          <View className="h-8" />
        </ScrollView>
      </KeyboardAvoidingView>

      {picker && (
        <DateTimePicker
          value={picker.target === "match" ? matchDate : deadline}
          mode={picker.mode}
          is24Hour
          onChange={onPicked}
        />
      )}
    </Screen>
  );
}
