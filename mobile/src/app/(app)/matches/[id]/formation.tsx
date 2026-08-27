import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  LayoutChangeEvent,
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
import { SafeAreaView } from "react-native-safe-area-context";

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

const TOKEN = 44;

/** 워크렛에서 쓰는 clamp. UI 스레드에서 도므로 JS 함수를 부를 수 없다. */
function clamp(v: number, min: number, max: number) {
  "worklet";
  return Math.min(Math.max(v, min), max);
}

export default function FormationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const [shape, setShape] = useState("4-4-2");
  const [positions, setPositions] = useState<FormationPosition[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // 피치 크기 — 워크렛이 읽어야 하므로 shared value 로 둔다.
  const pitchW = useSharedValue(0);
  const pitchH = useSharedValue(0);

  // 드래그 중에는 React state 를 건드리지 않는다. 드롭 시점에만 반영한다.
  const latest = useRef<FormationPosition[]>([]);

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const f = await getFormation(id);
        const nextShape = f?.shape ?? "4-4-2";
        const nextPos =
          f && f.positions.length > 0 ? f.positions : defaultPositions(nextShape);
        setShape(nextShape);
        setPositions(nextPos);
        latest.current = nextPos;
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
  const commit = useCallback((index: number, x: number, y: number) => {
    const next = latest.current.map((p, i) => (i === index ? { ...p, x, y } : p));
    latest.current = next;
    setDirty(true);
    setSaved(false);
  }, []);

  function changeShape(next: string) {
    const pos = defaultPositions(next);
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
      <SafeAreaView className="flex-1 bg-suaza-bg items-center justify-center">
        <ActivityIndicator color="#121726" />
      </SafeAreaView>
    );
  }

  const slots = slotsFor(shape);

  return (
    <SafeAreaView className="flex-1 bg-suaza-bg">
      <View className="flex-row items-center gap-3 px-4 py-4 bg-white border-b border-suaza-divider">
        <Pressable onPress={() => router.back()} hitSlop={12} className="px-1">
          <Text className="text-[24px] leading-[24px] text-suaza-ink">‹</Text>
        </Pressable>
        <Text className="text-[17px] font-bold text-suaza-ink flex-1">
          포메이션
        </Text>
        <Pressable
          onPress={onSave}
          disabled={!dirty || saving}
          className={
            "px-3.5 py-1.5 rounded-lg " +
            (dirty && !saving ? "bg-suaza-button" : "bg-suaza-border")
          }
        >
          <Text className="text-[13px] font-bold text-white">
            {saving ? "저장 중" : saved ? "저장됨" : "저장"}
          </Text>
        </Pressable>
      </View>

      <ScrollView contentContainerClassName="p-4 gap-4">
        {error && (
          <View className="p-3 rounded-xl bg-suaza-accent/10">
            <Text className="text-[13px] text-suaza-accent">{error}</Text>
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
          {positions.map((p, i) => {
            const label = slots[i]?.label ?? p.role;
            return (
              <Token
                key={i}
                index={i}
                initialX={p.x}
                initialY={p.y}
                label={label}
                pitchW={pitchW}
                pitchH={pitchH}
                onCommit={commit}
              />
            );
          })}
        </View>

        <Text className="text-[12px] text-suaza-ink-faint text-center">
          선수를 끌어서 옮기세요. 좌표는 0~1 로 저장되어 기기 해상도와 무관합니다.
        </Text>
      </ScrollView>
    </SafeAreaView>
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
          left: "30%",
          right: "30%",
          top: "50%",
          aspectRatio: 1,
          transform: [{ translateY: -1 }],
          borderWidth: 1,
          borderColor: line,
          borderRadius: 9999,
          marginTop: "-20%",
        }}
      />
      {/* 골 박스 위/아래 */}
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
  pitchW,
  pitchH,
  onCommit,
}: {
  index: number;
  initialX: number;
  initialY: number;
  label: string;
  pitchW: SharedValue<number>;
  pitchH: SharedValue<number>;
  onCommit: (index: number, x: number, y: number) => void;
}) {
  // 정규화 좌표(0~1)를 shared value 로 들고 있는다.
  // 드래그 중 갱신이 전부 UI 스레드에서 일어나므로 JS 스레드가 바빠도 끊기지 않는다.
  const nx = useSharedValue(initialX);
  const ny = useSharedValue(initialY);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const active = useSharedValue(0);

  const pan = Gesture.Pan()
    .onStart(() => {
      startX.value = nx.value;
      startY.value = ny.value;
      active.value = withTiming(1, { duration: 120 });
    })
    .onUpdate((e) => {
      // 픽셀 이동량을 정규화 좌표로 환산. 피치 밖으로는 못 나간다.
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
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[
          {
            position: "absolute",
            left: 0,
            top: 0,
            width: TOKEN,
            height: TOKEN,
            borderRadius: TOKEN / 2,
            backgroundColor: ROLE_COLOR[role],
            alignItems: "center",
            justifyContent: "center",
            borderWidth: 2,
            borderColor: "rgba(255,255,255,0.85)",
            shadowColor: "#000",
            shadowOffset: { width: 0, height: 2 },
            shadowRadius: 4,
            elevation: 4,
          },
          style,
        ]}
      >
        <Text
          style={{ color: "#fff", fontSize: 11, fontWeight: "700" }}
          numberOfLines={1}
        >
          {label}
        </Text>
      </Animated.View>
    </GestureDetector>
  );
}
