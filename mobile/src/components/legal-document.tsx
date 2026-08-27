import { ScrollView, Text, View } from "react-native";

import { Header, Screen } from "./screen";

/**
 * 약관 문서 표시.
 *
 * 원문이 마크다운이지만 서식이 단순해서(제목·목록·문단) 파서를 넣지 않고
 * 줄 단위로 렌더링한다. 라이브러리 하나를 더 들이는 것보다 가볍다.
 * 원문에 표나 링크가 들어가면 그때 다시 볼 것.
 */
export function LegalDocument({
  title,
  body,
  version,
  effectiveDate,
}: {
  title: string;
  body: string;
  version: string;
  effectiveDate: string;
}) {
  const lines = body.trim().split("\n");

  return (
    <Screen>
      <Header title={title} back />
      <ScrollView contentContainerClassName="p-5 gap-1 pb-16">
        <Text className="text-[12px] text-suaza-ink-faint mb-3">
          버전 {version} · 시행일 {effectiveDate}
        </Text>

        {lines.map((raw, i) => {
          const line = raw.trimEnd();

          if (line.startsWith("### ")) {
            return (
              <Text key={i} className="text-[15px] font-bold text-suaza-ink mt-4 mb-1">
                {line.slice(4)}
              </Text>
            );
          }
          if (line.startsWith("## ")) {
            return (
              <Text key={i} className="text-[17px] font-bold text-suaza-ink mt-5 mb-1">
                {line.slice(3)}
              </Text>
            );
          }
          if (line.startsWith("# ")) {
            return (
              <Text key={i} className="text-[20px] font-bold text-suaza-ink mb-2">
                {line.slice(2)}
              </Text>
            );
          }
          if (line.startsWith("- ")) {
            return (
              <View key={i} className="flex-row gap-2 pl-1">
                <Text className="text-[14px] text-suaza-ink-muted">·</Text>
                <Text className="text-[14px] leading-6 text-suaza-ink flex-1">
                  {line.slice(2)}
                </Text>
              </View>
            );
          }
          if (line === "") return <View key={i} className="h-2" />;

          return (
            <Text key={i} className="text-[14px] leading-6 text-suaza-ink">
              {line}
            </Text>
          );
        })}
      </ScrollView>
    </Screen>
  );
}
