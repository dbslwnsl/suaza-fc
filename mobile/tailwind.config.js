/** @type {import('tailwindcss').Config} */
// NativeWind 4 는 Tailwind 3 기반이다. 웹(src/app/globals.css)은 Tailwind 4 의
// @theme inline 문법을 쓰므로 문법은 다르지만, 클래스명은 동일하게 맞춘다.
// 웹 UI 를 포팅할 때 className 을 그대로 옮길 수 있게 하는 것이 목적.
module.exports = {
  content: ["./src/**/*.{js,jsx,ts,tsx}"],
  // Tailwind 기본값인 'media' 로 두면 NativeWind 웹 런타임이 부팅 중 예외를 던진다.
  // react-native-css-interop 의 color-scheme.js 가 스타일시트 주입을 MutationObserver 로
  // 기다렸다가 colorScheme.set() 을 무조건 호출하는데, 그 setter 가 'media' 일 때 throw 한다.
  // 'class' 로 두면 이 경로가 정상 동작한다.
  //
  // 표시에는 영향이 없다 — 앱에는 아직 dark: 클래스가 없고 app.json 도 userInterfaceStyle: "light" 다.
  // 나중에 다크 테마를 넣을 때는 시스템 설정 자동 추종이 아니라 직접 전환하는 방식이 된다.
  darkMode: "class",
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        // 웹 globals.css 의 SUAZA design tokens 과 1:1 대응
        "suaza-bg": "#fafafa",
        "suaza-ink": "#121726",
        "suaza-ink-muted": "#737a8c",
        "suaza-ink-faint": "#8c94a6",
        "suaza-button": "#1d2e3e",
        "suaza-accent": "#ef3e3e",
        "suaza-border": "#d9d9d9",
        "suaza-divider": "#e0e3eb",
        "suaza-placeholder": "#b3b3b3",
      },
    },
  },
  plugins: [],
};
