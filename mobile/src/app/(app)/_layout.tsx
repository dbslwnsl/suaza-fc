import { Image } from "expo-image";
// expo-router 배럴의 Tabs 는 SDK 57 에서 deprecated 다 (exports.d.ts 참고).
import { Tabs } from "expo-router/js-tabs";

import { TAB_ICONS, type IconPair } from "@/lib/icons";
import { TeamProvider } from "@/lib/team-context";
import { usePush } from "@/lib/use-push";

// 뒤로가기의 기준 탭. 탭 나열 순서와 무관하게 홈이 앵커다.
export const unstable_settings = { anchor: "index" };

// 웹 src/components/bottom-tabs.tsx 와 같은 순서·라벨·아이콘.
function TabIcon({ icon, focused }: { icon: IconPair; focused: boolean }) {
  return (
    <Image
      source={{ uri: focused ? icon.active : icon.inactive }}
      style={{ width: 20, height: 20 }}
      contentFit="contain"
      transition={0}
    />
  );
}

export default function AppLayout() {
  // 로그인 이후 영역에서만 푸시를 등록한다 (등록에 user_id 가 필요).
  usePush();

  return (
    <TeamProvider>
      <Tabs
        screenOptions={{
          headerShown: false,
          // 브라우저(expo start --web)처럼 폭이 768 이상이면 기본값이 라벨을 아이콘 옆에
          // 붙인다. 웹 디자인은 아이콘 위/라벨 아래라 고정한다.
          tabBarLabelPosition: "below-icon",
          tabBarActiveTintColor: "#1d2e3e", // suaza-button
          tabBarInactiveTintColor: "#737a8c", // suaza-ink-muted
          tabBarLabelStyle: { fontSize: 11, fontWeight: "500" },
          // height 를 숫자로 주면 기본 탭바가 하단 inset 을 더하지 않는다. 홈 인디케이터를
          // 침범하므로 지정하지 않고 기본 높이 + inset 을 그대로 쓴다.
          tabBarStyle: {
            backgroundColor: "#ffffff",
            borderTopWidth: 1,
            borderTopColor: "#d9d9d9", // suaza-border
          },
          tabBarHideOnKeyboard: true,
        }}
      >
        <Tabs.Screen
          name="members"
          options={{
            title: "회원&기록",
            tabBarIcon: ({ focused }) => <TabIcon icon={TAB_ICONS.members} focused={focused} />,
          }}
        />
        <Tabs.Screen
          name="matches"
          options={{
            title: "일정&결과",
            tabBarIcon: ({ focused }) => <TabIcon icon={TAB_ICONS.matches} focused={focused} />,
          }}
        />
        <Tabs.Screen
          name="index"
          options={{
            title: "홈",
            tabBarIcon: ({ focused }) => <TabIcon icon={TAB_ICONS.home} focused={focused} />,
          }}
        />
        <Tabs.Screen
          name="board"
          options={{
            title: "게시판",
            tabBarIcon: ({ focused }) => <TabIcon icon={TAB_ICONS.board} focused={focused} />,
          }}
        />
        <Tabs.Screen
          name="news"
          options={{
            title: "새소식",
            tabBarIcon: ({ focused }) => <TabIcon icon={TAB_ICONS.news} focused={focused} />,
          }}
        />
        {/* 탭 바에는 띄우지 않는다. 홈 헤더에서 진입한다. */}
        <Tabs.Screen name="settings" options={{ href: null }} />
        <Tabs.Screen name="join-team" options={{ href: null }} />
        <Tabs.Screen name="admin" options={{ href: null }} />
        <Tabs.Screen name="notifications" options={{ href: null }} />
        <Tabs.Screen name="create-team" options={{ href: null }} />
        <Tabs.Screen name="pending-approval" options={{ href: null }} />
        <Tabs.Screen name="gallery" options={{ href: null }} />
      </Tabs>
    </TeamProvider>
  );
}
