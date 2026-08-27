import { Tabs } from "expo-router";
import { Text, type ColorValue } from "react-native";

import { TeamProvider } from "@/lib/team-context";
import { usePush } from "@/lib/use-push";

// 웹 src/components/bottom-tabs.tsx 와 같은 순서·라벨.
// 아이콘은 아직 이모지다. 디자인을 옮길 때 SVG 로 교체할 것.
const ACTIVE = "#121726";
const INACTIVE = "#8c94a6";

// tabBarIcon 의 color 는 ColorValue(플랫폼 불투명 색 포함)로 온다.
function Icon({ glyph, color }: { glyph: string; color: ColorValue }) {
  return <Text style={{ fontSize: 20, color }}>{glyph}</Text>;
}

export default function AppLayout() {
  // 로그인 이후 영역에서만 푸시를 등록한다 (등록에 user_id 가 필요).
  usePush();

  return (
    <TeamProvider>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: ACTIVE,
          tabBarInactiveTintColor: INACTIVE,
          tabBarStyle: {
            backgroundColor: "#ffffff",
            borderTopColor: "#e0e3eb",
          },
          tabBarLabelStyle: { fontSize: 11, fontWeight: "500" },
        }}
      >
        <Tabs.Screen
          name="members"
          options={{
            title: "회원&기록",
            tabBarIcon: ({ color }) => <Icon glyph="👥" color={color} />,
          }}
        />
        <Tabs.Screen
          name="matches"
          options={{
            title: "일정&결과",
            tabBarIcon: ({ color }) => <Icon glyph="📅" color={color} />,
          }}
        />
        <Tabs.Screen
          name="index"
          options={{
            title: "홈",
            tabBarIcon: ({ color }) => <Icon glyph="🏠" color={color} />,
          }}
        />
        <Tabs.Screen
          name="board"
          options={{
            title: "게시판",
            tabBarIcon: ({ color }) => <Icon glyph="📋" color={color} />,
          }}
        />
        <Tabs.Screen
          name="news"
          options={{
            title: "새소식",
            tabBarIcon: ({ color }) => <Icon glyph="🔔" color={color} />,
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
