import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";

import { Card, ErrorBanner, Header, Loading, Screen } from "@/components/screen";
import {
  deleteTeam,
  getAdminTeam,
  removeTeamMember,
  type AdminTeamDetail,
} from "@/lib/api";
import { formatRelative } from "@/lib/posts";
import { TITLE_LABEL } from "@/lib/profiles";

/**
 * 팀 상세 — 플랫폼 관리자 전용.
 * 멤버 제외와 팀 삭제 모두 service_role 이 필요해 서버 API 를 거친다.
 */
export default function AdminTeamDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const [data, setData] = useState<AdminTeamDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    const res = await getAdminTeam(id);
    if (!res.ok) {
      setError(res.error);
      setData(null);
      return;
    }
    setError(null);
    setData(res.data);
  }, [id]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  function confirmRemove(userId: string, name: string) {
    Alert.alert("멤버 제외", name + " 님을 이 팀에서 제외합니다.", [
      { text: "취소", style: "cancel" },
      {
        text: "제외",
        style: "destructive",
        onPress: async () => {
          if (!id || busy) return;
          setBusy(true);
          const res = await removeTeamMember(id, userId);
          setBusy(false);
          if (!res.ok) {
            setError(res.error);
            return;
          }
          await load();
        },
      },
    ]);
  }

  function confirmDelete() {
    if (!data) return;
    Alert.alert(
      "팀 삭제",
      data.team.name + " 팀을 삭제합니다. 되돌릴 수 없습니다.",
      [
        { text: "취소", style: "cancel" },
        {
          text: "삭제",
          style: "destructive",
          onPress: async () => {
            if (!id || busy) return;
            setBusy(true);
            const res = await deleteTeam(id);
            setBusy(false);
            if (!res.ok) {
              setError(res.error);
              return;
            }
            router.back();
          },
        },
      ],
    );
  }

  if (loading) {
    return (
      <Screen>
        <Header title="팀 상세" back />
        <Loading />
      </Screen>
    );
  }

  if (!data) {
    return (
      <Screen>
        <Header title="팀 상세" back />
        <ErrorBanner message={error} />
        <View className="items-center py-20">
          <Text className="text-[15px] text-suaza-ink-faint">
            팀을 찾을 수 없습니다.
          </Text>
        </View>
      </Screen>
    );
  }

  const active = data.members.filter((m) => m.status === "active");
  const pending = data.members.filter((m) => m.status !== "active");

  return (
    <Screen>
      <Header title={data.team.name} subtitle={data.team.slug} back />
      <ErrorBanner message={error} />

      <ScrollView
        contentContainerClassName="p-5 gap-4"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <Card>
          <Row label="상태" value={data.team.status === "pending" ? "승인 대기" : "활성"} />
          <Row label="지역" value={data.team.region ?? "—"} />
          <Row label="초대 코드" value={data.team.invite_code} />
          <Row label="생성" value={formatRelative(data.team.created_at)} />
          {data.team.description && (
            <Text className="text-[13px] text-suaza-ink-faint mt-3">
              {data.team.description}
            </Text>
          )}
        </Card>

        <MemberGroup
          title="멤버"
          rows={active}
          onRemove={confirmRemove}
          busy={busy}
        />

        {pending.length > 0 && (
          <MemberGroup
            title="승인 대기"
            rows={pending}
            onRemove={confirmRemove}
            busy={busy}
          />
        )}

        <Pressable
          onPress={confirmDelete}
          disabled={busy}
          className="bg-white rounded-2xl border border-suaza-accent p-4 items-center"
        >
          <Text className="text-[15px] font-bold text-suaza-accent">팀 삭제</Text>
        </Pressable>

        <View className="h-8" />
      </ScrollView>
    </Screen>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row items-center justify-between py-1.5">
      <Text className="text-[13px] text-suaza-ink-muted">{label}</Text>
      <Text className="text-[14px] text-suaza-ink">{value}</Text>
    </View>
  );
}

function MemberGroup({
  title,
  rows,
  onRemove,
  busy,
}: {
  title: string;
  rows: {
    userId: string;
    name: string;
    jerseyNumber: number | null;
    title: string;
    status: string;
  }[];
  onRemove: (userId: string, name: string) => void;
  busy: boolean;
}) {
  return (
    <View className="gap-2">
      <Text className="text-[13px] text-suaza-ink-muted px-1">
        {title} ({rows.length})
      </Text>
      {rows.length === 0 ? (
        <Card>
          <Text className="text-[13px] text-suaza-ink-faint">없음</Text>
        </Card>
      ) : (
        rows.map((m) => (
          <Card key={m.userId}>
            <View className="flex-row items-center gap-3">
              <View className="w-9 h-9 rounded-full bg-suaza-bg border border-suaza-divider items-center justify-center">
                <Text className="text-[12px] font-bold text-suaza-ink-muted">
                  {m.jerseyNumber != null ? m.jerseyNumber : m.name.slice(0, 1)}
                </Text>
              </View>
              <View className="flex-1">
                <Text className="text-[15px] text-suaza-ink">{m.name}</Text>
                <Text className="text-[12px] text-suaza-ink-faint mt-0.5">
                  {TITLE_LABEL[m.title] ?? m.title}
                </Text>
              </View>
              <Pressable
                onPress={() => onRemove(m.userId, m.name)}
                disabled={busy}
                hitSlop={6}
                className="px-3 py-1.5 rounded-lg border border-suaza-border"
              >
                <Text className="text-[13px] text-suaza-accent">제외</Text>
              </Pressable>
            </View>
          </Card>
        ))
      )}
    </View>
  );
}
