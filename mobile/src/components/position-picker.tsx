import { Pressable, Text, View } from "react-native";

import { POSITION_LABEL, POSITIONS } from "@/lib/profiles";

const MAX = 2;

/**
 * 포지션 선택 — 최대 2개. 먼저 누른 쪽이 주포지션, 두 번째가 부포지션.
 * 배열 순서가 곧 주/부 순서다 (positions[0] = 주, positions[1] = 부).
 *
 * 주/부는 색만으로 구분하지 않고 모서리 배지("주"·"부")로도 표시한다.
 */
export function PositionPicker({
  value,
  onChange,
}: {
  value: string[];
  onChange: (next: string[]) => void;
}) {
  function toggle(p: string) {
    if (value.includes(p)) onChange(value.filter((x) => x !== p));
    // 이미 2개면 부포지션만 바꾼다 — 주포지션은 그대로 둔다.
    else if (value.length >= MAX) onChange([value[0], p]);
    else onChange([...value, p]);
  }

  return (
    <View>
      <View className="flex-row items-baseline justify-between">
        <Text className="text-[14px] font-bold text-suaza-ink">포지션</Text>
        <Text className="text-[12px] text-suaza-ink-muted">
          {value.length} / {MAX} 선택
        </Text>
      </View>
      <Text className="text-[12px] text-suaza-ink-muted mt-1">
        먼저 누른 포지션이 주포지션, 두 번째가 부포지션이에요.
      </Text>

      {/* 배지가 버튼 위로 튀어나오므로 위쪽 여백을 둔다 */}
      <View className="flex-row gap-2 mt-4">
        {POSITIONS.map((p) => {
          const idx = value.indexOf(p);
          const primary = idx === 0;
          const secondary = idx === 1;
          return (
            <Pressable
              key={p}
              onPress={() => toggle(p)}
              accessibilityRole="button"
              accessibilityLabel={
                POSITION_LABEL[p] +
                (primary ? ", 주포지션" : secondary ? ", 부포지션" : "")
              }
              className={
                "flex-1 h-[60px] rounded-xl items-center justify-center " +
                (primary
                  ? "bg-suaza-button border-2 border-suaza-button"
                  : secondary
                    ? "bg-[#E8EEF7] border-2 border-[#2563EB]"
                    : "bg-white border border-suaza-border")
              }
            >
              {(primary || secondary) && (
                <View
                  className={
                    "absolute -top-2.5 right-1.5 px-2 h-5 rounded-full items-center justify-center border " +
                    (primary
                      ? "bg-[#2563EB] border-white"
                      : "bg-white border-suaza-ink")
                  }
                >
                  <Text
                    className={
                      "text-[11px] font-bold " +
                      (primary ? "text-white" : "text-suaza-ink")
                    }
                  >
                    {primary ? "주" : "부"}
                  </Text>
                </View>
              )}
              <Text
                className={
                  "text-[15px] font-bold " +
                  (primary ? "text-white" : "text-suaza-ink")
                }
              >
                {p}
              </Text>
              <Text
                className={
                  "text-[11px] " +
                  (primary ? "text-white" : "text-suaza-ink-muted")
                }
              >
                {POSITION_LABEL[p]}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
