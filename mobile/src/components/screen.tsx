import { useRouter } from "expo-router";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/**
 * 화면 상단 바.
 * back 을 주면 뒤로가기 화살표가 붙는다(스택 하위 화면용).
 */
export function Header({
  title,
  subtitle,
  back,
  right,
}: {
  title: string;
  subtitle?: string;
  back?: boolean;
  right?: React.ReactNode;
}) {
  const router = useRouter();
  return (
    <View className="flex-row items-center gap-3 px-4 py-4 bg-white border-b border-suaza-divider">
      {back && (
        <Pressable onPress={() => router.back()} hitSlop={12} className="px-1">
          <Text className="text-[24px] leading-[24px] text-suaza-ink">‹</Text>
        </Pressable>
      )}
      <View className="flex-1">
        <Text
          className={
            back
              ? "text-[17px] font-bold text-suaza-ink"
              : "text-[20px] font-bold text-suaza-ink"
          }
          numberOfLines={1}
        >
          {title}
        </Text>
        {subtitle && (
          <Text className="text-[13px] text-suaza-ink-muted mt-0.5" numberOfLines={1}>
            {subtitle}
          </Text>
        )}
      </View>
      {right}
    </View>
  );
}

export function Screen({ children }: { children: React.ReactNode }) {
  return <SafeAreaView className="flex-1 bg-suaza-bg" edges={["top"]}>{children}</SafeAreaView>;
}

export function Loading() {
  return (
    <View className="flex-1 items-center justify-center">
      <ActivityIndicator color="#121726" />
    </View>
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <View className="mx-5 mt-4 p-3 rounded-xl bg-suaza-accent/10">
      <Text className="text-[13px] text-suaza-accent">{message}</Text>
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <View className="items-center py-20">
      <Text className="text-[15px] text-suaza-ink-faint">{text}</Text>
    </View>
  );
}

export function Card({
  children,
  onPress,
}: {
  children: React.ReactNode;
  onPress?: () => void;
}) {
  const cls = "bg-white rounded-2xl border border-suaza-border p-4";
  if (onPress) {
    return (
      <Pressable onPress={onPress} className={cls}>
        {children}
      </Pressable>
    );
  }
  return <View className={cls}>{children}</View>;
}
