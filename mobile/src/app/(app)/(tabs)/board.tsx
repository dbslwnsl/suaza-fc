import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function BoardScreen() {
  return (
    <SafeAreaView className="flex-1 bg-suaza-bg" edges={["top"]}>
      <View className="px-5 py-4 bg-white border-b border-suaza-divider">
        <Text className="text-[20px] font-bold text-suaza-ink">게시판</Text>
      </View>
      <View className="items-center py-20">
        <Text className="text-[15px] text-suaza-ink-faint">준비 중입니다.</Text>
      </View>
    </SafeAreaView>
  );
}
