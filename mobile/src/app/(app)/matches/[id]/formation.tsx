import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  LayoutChangeEvent,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { ErrorBanner, Header, Loading, Screen } from "@/components/screen";
import {
  defaultPositions,
  getFormation,
  ROLE_COLOR,
  roleOf,
  saveFormation,
  SHAPES,
  slotsFor,
  type FormationPosition,
} from "@/lib/formations";
import { getMatch, type Match } from "@/lib/matches";
import { getAttendees, intraInfoOf, type Attendee, type Side } from "@/lib/team-builder";

const TOKEN = 46;

/** 워크렛에서 쓰는 clamp. UI 스레드에서 도므로 JS 함수를 부를 수 없다. */
function clamp(v: number, min: number, max: number) {
  "worklet";
  return Math.min(Math.max(v, min), max);
}

export default function FormationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const [match, setMatch] = useState<Match | null>(null);
  const [attendees, setAttendees] = useState<Attendee[]>([]);
  const [shape, setShape] = useState("4-4-2");
  const [positions, setPositions] = useState<FormationPosition[]>([]);
  const [side, setSide] = useState<Side>(null);
  const [picking, setPicking] = useState<number | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pitchW = useSharedValue(0);
  const pitchH = useSharedValue(0);

  // 드래그 중에는 React state 를 건드리지 않는다. 드롭 시점에만 반영한다.
  const latest = useRef<FormationPosition[]>([]);

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const [f, m, a] = await Promise.all([
          getFormation(id),
          getMatch(id),
          getAttendees(id),
        ]);
        setMatch(m);
        setAttendees(a);
        const nextShape = f?.shape ?? "4-4-2";
        const nextPos =
          f && f.positions.length > 0 ? f.positions : defaultPositions(nextShape);
        setShape(nextShape);
        setPositions(nextPos);
        latest.current = nextPos;
        // 자체전이면 A팀부터 본다.
        if (m?.opponent === "자체전") setSide("A");
      } catch (e) {
        setError(e instanceof Error ? e.message : "불러오지 못했습니다.");
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  const onPitchLayout = useCallback(
    (e: LayoutChangeEvent) => {
      pitchW.value = e.nativeEvent.layout.width;
      pitchH.value = e.nativeEvent.layout.height;
    },
    [pitchW, pitchH],
  );

  // 드롭 시점에만 호출된다(runOnJS). 드래그 중에는 호출되지 않는다.
  const commitMove = useCallback((index: number, x: number, y: number) => {
    const next = latest.current.map((p, i) => (i === index ? { ...p, x, y } : p));
    latest.current = next;
    setDirty(true);
    setSaved(false);
  }, []);

  const openPicker = useCallback((index: number) => {
    setPicking(index);
  }, []);

  const isIntra = match?.opponent === "자체전";
  const info = match ? intraInfoOf(match) : null;

  /** 이 포메이션에 배치할 수 있는 선수 — 자체전이면 해당 팀만. */
  const candidates = useMemo(() => {
    const assigned = new Set(
      positions.map((p) => p.player_id).filter((v): v is string => !!v),
    );
    return attendees
      .filter((a) => (isIntra && side ? a.team === side : true))
      .filter((a) => !assigned.has(a.player_id));
  }, [attendees, positions, isIntra, side]);

  const nameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of attendees) m.set(a.player_id, a.name);
    return m;
  }, [attendees]);

  function assign(index: number, playerId: string | null) {
    const next = latest.current.map((p, i) =>
      i === index ? { ...p, player_id: playerId } : p,
    );
    latest.current = next;
    setPositions(next);
    setDirty(true);
    setSaved(false);
    setPicking(null);
  }

  function changeShape(next: string) {
    // 배치된 선수는 유지하고 좌표만 새 포메이션으로 옮긴다.
    const slots = slotsFor(next);
    const players = latest.current.map((p) => p.player_id);
    const pos = slots.map((s, i) => ({
      player_id: players[i] ?? null,
      x: s.x,
      y: s.y,
      role: s.label,
    }));
    setShape(next);
    setPositions(pos);
    latest.current = pos;
    setDirty(true);
    setSaved(false);
  }

  async function onSave() {
    if (!id || saving) return;
    setSaving(true);
    setError(null);
    try {
      await saveFormation(id, shape, latest.current);
      setPositions(latest.current);
      setDirty(false);
      setSaved(true);
    } catch (e) {
      // 권한이 없으면 RLS 가 거부한다. 클라이언트가 아니라 DB 가 막는 것이다.
      setError(e instanceof Error ? e.message : "저장하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <Screen>
        <Header title="포메이션" back />
        <Loading />
      </Screen>
    );
  }

  const slots = slotsFor(shape);

  return (
    <Screen>
      <Header
        title="포메이션"
        back
        right={
          <Pressable
            onPress={onSave}
            disabled={!dirty || saving}
            className={
              "px-3.5 py-1.5 rounded-lg " +
              (dirty && !saving ? "bg-suaza-button" : "bg-suaza-border")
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

      <ScrollView contentContainerClassName="p-4 gap-4">
        {/* 자체전이면 팀 선택 */}
        {isIntra && info && (
          <View className="flex-row gap-2">
            {(["A", "B"] as const).map((s) => (
              <Pressable
                key={s}
                onPress={() => setSide(s)}
                className={
                  "flex-1 h-10 rounded-xl items-center justify-center border " +
                  (side === s ? "border-transparent" : "bg-white border-suaza-border")
                }
                style={
                  side === s
                    ? { backgroundColor: s === "A" ? info.teamAColor : info.teamBColor }
                    : undefined
                }
              >
                <Text
                  className={
                    "text-[13px] font-bold " +
                    (side === s ? "text-white" : "text-suaza-ink-muted")
                  }
                >
                  {s === "A" ? info.teamAName : info.teamBName}
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        {/* 포메이션 선택 */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View className="flex-row gap-2">
            {SHAPES.map((s) => (
              <Pressable
                key={s}
                onPress={() => changeShape(s)}
                className={
                  "px-3 py-1.5 rounded-full border " +
                  (s === shape
                    ? "bg-suaza-ink border-suaza-ink"
                    : "bg-white border-suaza-border")
                }
              >
                <Text
                  className={
                    "text-[13px] " +
                    (s === shape ? "text-white font-bold" : "text-suaza-ink-muted")
                  }
                >
                  {s}
                </Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>

        {/* 경기장 */}
        <View
          onLayout={onPitchLayout}
          className="rounded-2xl overflow-hidden"
          style={{ aspectRatio: 68 / 105, backgroundColor: "#2f7d4f" }}
        >
          <PitchLines />
          {positions.map((p, i) => (
            <Token
              key={i}
              index={i}
              initialX={p.x}
              initialY={p.y}
              label={slots[i]?.label ?? p.role}
              playerName={p.player_id ? (nameById.get(p.player_id) ?? "?") : null}
              pitchW={pitchW}
              pitchH={pitchH}
              onCommit={commitMove}
              onTap={openPicker}
            />
          ))}
        </View>

        <Text className="text-[12px] text-suaza-ink-faint text-center leading-5">
          끌어서 위치를 옮기고, 눌러서 선수를 배정합니다.
          {"\n"}좌표는 0~1 로 저장되어 기기 해상도와 무관합니다.
        </Text>

        <View className="h-4" />
      </ScrollView>

      {/* 선수 배정 */}
      <Modal
        visible={picking !== null}
        animationType="slide"
        onRequestClose={() => setPicking(null)}
      >
        <Screen>
          <View className="flex-row items-center gap-3 px-4 py-4 bg-white border-b border-suaza-divider">
            <Pressable onPress={() => setPicking(null)} hitSlop={12} className="px-1">
              <Text className="text-[24px] leading-[24px] text-suaza-ink">✕</Text>
            </Pressable>
            <Text className="text-[17px] font-bold text-suaza-ink flex-1">
              {picking !== null ? (slots[picking]?.label ?? "") : ""} 자리에 배정
            </Text>
          </View>

          <ScrollView contentContainerClassName="p-5 gap-2">
            {picking !== null && positions[picking]?.player_id && (
              <Pressable
                onPress={() => assign(picking, null)}
                className="bg-white rounded-2xl border border-suaza-border px-4 py-3"
              >
                <Text className="text-[15px] text-suaza-accent">비우기</Text>
              </Pressable>
            )}

            {candidates.length === 0 ? (
              <Text className="text-[14px] text-suaza-ink-faint text-center py-10">
                {isIntra
                  ? "이 팀에 배정 가능한 참석자가 없습니다."
                  : "배정 가능한 참석자가 없습니다."}
              </Text>
            ) : (
              candidates.map((a) => (
                <Pressable
                  key={a.player_id}
                  onPress={() => picking !== null && assign(picking, a.player_id)}
                  className="bg-white rounded-2xl border border-suaza-border px-4 py-3 flex-row items-center gap-3"
                >
                  <View className="w-9 h-9 rounded-full bg-suaza-bg border border-suaza-divider items-center justify-center">
                    <Text className="text-[12px] font-bold text-suaza-ink-muted">
                      {a.jersey_number != null ? a.jersey_number : a.name.slice(0, 1)}
                    </Text>
                  </View>
                  <Text className="text-[15px] text-suaza-ink flex-1">{a.name}</Text>
                  {a.positions?.[0] && (
                    <Text className="text-[12px] text-suaza-ink-faint">
                      {a.positions[0]}
                    </Text>
                  )}
                </Pressable>
              ))
            )}
          </ScrollView>
        </Screen>
      </Modal>
    </Screen>
  );
}

/** 경기장 라인 — 순수 표시용이라 제스처와 무관하다. */
function PitchLines() {
  const line = "rgba(255,255,255,0.35)";
  return (
    <>
      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: "50%",
          height: 1,
          backgroundColor: line,
        }}
      />
      <View
        style={{
          position: "absolute",
          left: "22%",
          right: "22%",
          top: 0,
          height: "12%",
          borderWidth: 1,
          borderColor: line,
        }}
      />
      <View
        style={{
          position: "absolute",
          left: "22%",
          right: "22%",
          bottom: 0,
          height: "12%",
          borderWidth: 1,
          borderColor: line,
        }}
      />
    </>
  );
}

function Token({
  index,
  initialX,
  initialY,
  label,
  playerName,
  pitchW,
  pitchH,
  onCommit,
  onTap,
}: {
  index: number;
  initialX: number;
  initialY: number;
  label: string;
  playerName: string | null;
  pitchW: SharedValue<number>;
  pitchH: SharedValue<number>;
  onCommit: (index: number, x: number, y: number) => void;
  onTap: (index: number) => void;
}) {
  // 정규화 좌표(0~1)를 shared value 로 들고 있는다.
  // 드래그 중 갱신이 전부 UI 스레드에서 일어나므로 JS 가 바빠도 끊기지 않는다.
  const nx = useSharedValue(initialX);
  const ny = useSharedValue(initialY);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const active = useSharedValue(0);

  const pan = Gesture.Pan()
    // 손가락이 조금이라도 움직여야 드래그로 본다. 그래야 탭과 안 겹친다.
    .minDistance(4)
    .onStart(() => {
      startX.value = nx.value;
      startY.value = ny.value;
      active.value = withTiming(1, { duration: 120 });
    })
    .onUpdate((e) => {
      const w = pitchW.value || 1;
      const h = pitchH.value || 1;
      nx.value = clamp(startX.value + e.translationX / w, 0, 1);
      ny.value = clamp(startY.value + e.translationY / h, 0, 1);
    })
    .onEnd(() => {
      active.value = withTiming(0, { duration: 120 });
      // React state 는 여기서 딱 한 번만 건드린다.
      runOnJS(onCommit)(index, nx.value, ny.value);
    });

  const tap = Gesture.Tap()
    .maxDistance(4)
    .onEnd(() => {
      runOnJS(onTap)(index);
    });

  // 먼저 인식된 쪽이 이긴다 — 움직이면 드래그, 그대로 떼면 탭.
  const gesture = Gesture.Race(pan, tap);

  const style = useAnimatedStyle(() => ({
    // left/top 대신 transform 을 쓴다. 레이아웃 재계산 없이 합성만 일어난다.
    transform: [
      { translateX: nx.value * pitchW.value - TOKEN / 2 },
      { translateY: ny.value * pitchH.value - TOKEN / 2 },
      { scale: 1 + active.value * 0.18 },
    ],
    shadowOpacity: 0.15 + active.value * 0.35,
    zIndex: active.value > 0 ? 20 : 1,
  }));

  const role = roleOf(label);

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={[
          {
            position: "absolute",
            left: 0,
            top: 0,
            width: TOKEN,
            height: TOKEN,
            borderRadius: TOKEN / 2,
            backgroundColor: playerName ? ROLE_COLOR[role] : "rgba(0,0,0,0.25)",
            alignItems: "center",
            justifyContent: "center",
            borderWidth: 2,
            borderColor: playerName ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.5)",
            shadowColor: "#000",
            shadowOffset: { width: 0, height: 2 },
            shadowRadius: 4,
            elevation: 4,
          },
          style,
        ]}
      >
        <Text
          style={{ color: "#fff", fontSize: playerName ? 10 : 11, fontWeight: "700" }}
          numberOfLines={1}
        >
          {playerName ?? label}
        </Text>
        {playerName && (
          <Text style={{ color: "rgba(255,255,255,0.75)", fontSize: 8 }}>
            {label}
          </Text>
        )}
      </Animated.View>
    </GestureDetector>
  );
}
