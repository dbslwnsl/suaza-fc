import { Text, View } from "react-native";

import { Header, Screen } from "@/components/screen";

/**
 * 갤러리.
 *
 * 웹(src/app/gallery/page.tsx)도 아직 제목만 있는 스텁이다.
 * 옮길 구현이 없어 같은 상태로 둔다. 웹에 기능이 생기면 함께 만든다.
 * photos 테이블과 Storage 연동이 선행되어야 한다.
 */
export default function GalleryScreen() {
  return (
    <Screen>
      <Header title="갤러리" back />
      <View className="flex-1 items-center justify-center px-8">
        <Text className="text-[40px] mb-3">📷</Text>
        <Text className="text-[15px] text-suaza-ink-faint text-center">
          아직 준비 중입니다.
        </Text>
      </View>
    </Screen>
  );
}
