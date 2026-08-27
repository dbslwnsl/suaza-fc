import * as Notifications from "expo-notifications";
import { useCallback, useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";

import { Card, ErrorBanner, Header, Loading, Screen } from "@/components/screen";
import {
  loadPrefs,
  PREF_SECTIONS,
  savePrefs,
  type Prefs,
} from "@/lib/notification-prefs";
import { registerForPushNotifications } from "@/lib/push";

/**
 * 알림 설정.
 *
 * 두 층으로 나뉜다.
 *   1) 기기 권한 — OS 가 관리한다. 앱에서 끌 수 없고 설정 앱으로 보낸다
 *   2) 종류별 수신 — 기기에 저장하는 우리 설정
 *
 * 주의: 종류별 설정은 아직 **표시와 저장만** 한다. 서버는 이 값을 보지 않고
 * 모든 구독에 발송한다. 필터링은 발송 쪽에 조건을 넣어야 완성된다.
 * 화면에 그 사실을 적어 사용자가 오해하지 않게 했다.
 */
export default function NotificationSettingsScreen() {
  const [granted, setGranted] = useState<boolean | null>(null);
  const [prefs, setPrefs] = useState<Prefs>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [perm, p] = await Promise.all([
      Notifications.getPermissionsAsync(),
      loadPrefs(),
    ]);
    setGranted(perm.status === "granted");
    setPrefs(p);
  }, []);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  async function enablePush() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await registerForPushNotifications();
    setBusy(false);
    if (!res.ok) {
      setError(res.reason);
      return;
    }
    await load();
  }

  async function toggle(key: string) {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    await savePrefs(next);
  }

  if (loading) {
    return (
      <Screen>
        <Header title="알림 설정" back />
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title="알림 설정" back />
      <ErrorBanner message={error} />

      <ScrollView contentContainerClassName="p-5 gap-4">
        {/* 기기 권한 */}
        <View className="gap-2">
          <Text className="text-[13px] text-suaza-ink-muted px-1">기기 알림</Text>
          <Card>
            <View className="flex-row items-center justify-between">
              <View className="flex-1">
                <Text className="text-[15px] text-suaza-ink">
                  {granted ? "허용됨" : "허용되지 않음"}
                </Text>
                <Text className="text-[12px] text-suaza-ink-faint mt-1">
                  {granted
                    ? "알림을 끄려면 기기 설정에서 변경하세요."
                    : "알림을 받으려면 권한이 필요합니다."}
                </Text>
              </View>

              {granted ? (
                <Pressable
                  onPress={() => Linking.openSettings()}
                  className="px-3 py-1.5 rounded-lg border border-suaza-border"
                >
                  <Text className="text-[13px] text-suaza-ink-muted">설정 열기</Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={enablePush}
                  disabled={busy}
                  className={
                    "px-3 py-1.5 rounded-lg " +
                    (busy ? "bg-suaza-border" : "bg-suaza-button")
                  }
                >
                  <Text className="text-[13px] font-bold text-white">허용</Text>
                </Pressable>
              )}
            </View>
          </Card>
        </View>

        {/* 종류별 */}
        {PREF_SECTIONS.map((s) => (
          <View key={s.section} className="gap-2">
            <Text className="text-[13px] text-suaza-ink-muted px-1">{s.section}</Text>
            {s.items.map((it) => {
              const on = !!prefs[it.key];
              const disabled = !!it.comingSoon;
              return (
                <Pressable
                  key={it.key}
                  onPress={() => !disabled && toggle(it.key)}
                  disabled={disabled}
                  className={
                    "bg-white rounded-2xl border border-suaza-border px-4 py-3 flex-row items-center gap-3 " +
                    (disabled ? "opacity-50" : "")
                  }
                >
                  <View
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: it.color }}
                  />
                  <View className="flex-1">
                    <Text className="text-[15px] text-suaza-ink">
                      {it.title}
                      {disabled ? "  (준비 중)" : ""}
                    </Text>
                    <Text className="text-[12px] text-suaza-ink-faint mt-0.5">
                      {it.desc}
                    </Text>
                  </View>
                  <View
                    className={
                      "w-6 h-6 rounded-md items-center justify-center border " +
                      (on && !disabled
                        ? "bg-suaza-button border-suaza-button"
                        : "bg-white border-suaza-border")
                    }
                  >
                    {on && !disabled && (
                      <Text className="text-white text-[14px]">✓</Text>
                    )}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}

        <Text className="text-[12px] text-suaza-ink-faint text-center leading-5">
          종류별 설정은 이 기기에만 저장됩니다.
          {"\n"}현재 서버는 이 설정을 반영하지 않고 모두 발송합니다.
        </Text>

        <View className="h-8" />
      </ScrollView>
    </Screen>
  );
}
