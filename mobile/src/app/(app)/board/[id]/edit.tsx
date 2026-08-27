import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import { ErrorBanner, Header, Loading, Screen } from "@/components/screen";
import {
  canHomeExpose,
  canUseCategory,
  CATEGORY_LABEL,
  getPost,
  POST_CATEGORIES,
  updatePost,
} from "@/lib/posts";
import { useTeam } from "@/lib/team-context";

/**
 * 글 수정.
 *
 * 권한은 RLS 가 판정한다 — 본인 글은 posts_update_self_or_president,
 * 타인 글은 회장만. 카테고리·홈노출은 0057 의 restrictive 정책이 검사한다.
 * 화면에서 옵션을 숨기는 것은 편의일 뿐이다.
 */
export default function EditPostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { team } = useTeam();

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [category, setCategory] = useState("free");
  const [isNotice, setIsNotice] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const p = await getPost(id);
        if (!p) throw new Error("글을 찾을 수 없습니다.");
        setTitle(p.title);
        setContent(p.content);
        setCategory(p.category);
        setIsNotice(p.is_notice);
      } catch (e) {
        setError(e instanceof Error ? e.message : "불러오지 못했습니다.");
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  const exposeAllowed = canHomeExpose(team?.role, team?.title, category);
  const canSave = title.trim().length > 0 && content.trim().length > 0 && !saving;

  function pickCategory(next: string) {
    setCategory(next);
    if (!canHomeExpose(team?.role, team?.title, next)) setIsNotice(false);
  }

  async function onSave() {
    if (!id || !canSave) return;
    setSaving(true);
    setError(null);
    try {
      await updatePost(id, { title, content, category, isNotice });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장하지 못했습니다.");
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <Screen>
        <Header title="글 수정" back />
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header
        title="글 수정"
        back
        right={
          <Pressable
            onPress={onSave}
            disabled={!canSave}
            className={
              "px-3.5 py-1.5 rounded-lg " +
              (canSave ? "bg-suaza-button" : "bg-suaza-border")
            }
          >
            {saving ? (
              <ActivityIndicator color="#ffffff" size="small" />
            ) : (
              <Text className="text-[13px] font-bold text-white">저장</Text>
            )}
          </Pressable>
        }
      />
      <ErrorBanner message={error} />

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerClassName="p-5 gap-4" keyboardShouldPersistTaps="handled">
          <View className="gap-2">
            <Text className="text-[13px] text-suaza-ink-muted">분류</Text>
            <View className="flex-row flex-wrap gap-2">
              {POST_CATEGORIES.filter((c) => canUseCategory(c, team?.title)).map((c) => (
                <Pressable
                  key={c}
                  onPress={() => pickCategory(c)}
                  className={
                    "px-3 py-1.5 rounded-full border " +
                    (c === category
                      ? "bg-suaza-ink border-suaza-ink"
                      : "bg-white border-suaza-border")
                  }
                >
                  <Text
                    className={
                      "text-[13px] " +
                      (c === category ? "text-white font-bold" : "text-suaza-ink-muted")
                    }
                  >
                    {CATEGORY_LABEL[c]}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          {exposeAllowed && (
            <Pressable
              onPress={() => setIsNotice((v) => !v)}
              className="flex-row items-center justify-between bg-white rounded-2xl border border-suaza-border px-4 py-3"
            >
              <Text className="text-[15px] text-suaza-ink flex-1">홈 화면에 노출</Text>
              <View
                className={
                  "w-6 h-6 rounded-md items-center justify-center border " +
                  (isNotice
                    ? "bg-suaza-button border-suaza-button"
                    : "bg-white border-suaza-border")
                }
              >
                {isNotice && <Text className="text-white text-[14px]">✓</Text>}
              </View>
            </Pressable>
          )}

          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="제목"
            placeholderTextColor="#B0B0B5"
            className="h-[52px] px-4 rounded-xl bg-white border border-suaza-border text-[16px] text-suaza-ink"
          />

          <TextInput
            value={content}
            onChangeText={setContent}
            placeholder="내용을 입력하세요"
            placeholderTextColor="#B0B0B5"
            multiline
            textAlignVertical="top"
            className="min-h-[220px] p-4 rounded-xl bg-white border border-suaza-border text-[15px] leading-6 text-suaza-ink"
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
