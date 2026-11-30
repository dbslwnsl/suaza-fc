# 브라우저로 앱 확인하기

실기기·EAS·Apple/Google 개발자 계정 **없이** 브라우저에서 앱 화면을 보는 절차.
레이아웃과 데이터 흐름을 빠르게 확인하는 용도이며 **배포 대상이 아니다**
(react-native-web 은 네이티브와 렌더링이 다르다).

오랜만에 다시 켤 때는 이 문서만 따라가면 된다.

---

## 1. 처음 한 번 (또는 새 PC / 새로 클론했을 때)

```powershell
cd C:\Users\CEO\suaza-fc\mobile
npm install
```

`node_modules` 는 gitignore 라 클론 직후에는 반드시 필요하다. 2~5분 걸린다.

설치 중 나오는 경고는 정상이다:

- `npm warn deprecated uuid@7.0.3` — `expo-splash-screen → @expo/config-plugins → xcode` 경유.
  iOS 프로젝트 생성용 **빌드 타임** 도구라 앱에 들어가지 않는다.
- `15 vulnerabilities` — 실체는 3개(`js-yaml`, `uuid`, `decode-uri-component`)이고
  대부분 빌드 도구 체인이다.

> ⚠️ **`npm audit fix --force` 는 절대 돌리지 말 것.** Expo 가 핀해둔 SDK 버전을 깨서 앱이 안 뜬다.
> Expo 에서 버전 갱신은 `npx expo install --check` 로 한다.

---

## 2. `mobile/.env.local` 만들기

Expo 는 `EXPO_PUBLIC_` 접두사가 붙은 값만 번들에 넣는다. 웹의 `.env.local` 과 **같은 값**을
접두사만 바꿔서 쓴다. PowerShell 한 줄:

```powershell
(Get-Content ..\.env.local) |
  ForEach-Object { $_ -replace '^NEXT_PUBLIC_SUPABASE_', 'EXPO_PUBLIC_SUPABASE_' } |
  Where-Object { $_ -match '^EXPO_PUBLIC_SUPABASE_(URL|ANON_KEY)=' } |
  Set-Content -Encoding utf8 .env.local
```

결과는 두 줄이어야 한다:

```
EXPO_PUBLIC_SUPABASE_URL=...
EXPO_PUBLIC_SUPABASE_ANON_KEY=...
```

- 저장소 루트의 `.env.local` 이 없으면 먼저 루트에서 `npm run env:pull` (= `vercel env pull`).
- **`SUPABASE_SERVICE_ROLE_KEY` 는 절대 넣지 않는다.** 위 명령의 `Where-Object` 가 걸러낸다.
  앱 바이너리는 누구나 뜯어볼 수 있다.
- `mobile/.gitignore` 의 `.env*.local` 로 이미 제외되어 있다.

---

## 3. 실행

```powershell
npm run web        # = expo start --web
```

- 터미널에 `http://localhost:8081` 이 뜬다. 브라우저가 자동으로 안 열리면 터미널에서 **`w`**.
- 첫 번들링은 30초~1분.
- 웹과 **같은 Supabase** 를 보므로 기존 계정으로 그대로 로그인된다.
- 종료는 `Ctrl+C`.

### 설정이나 라우트를 바꿨으면 캐시를 비운다

```powershell
npx expo start --web --clear
```

`tailwind.config.js` · `app.json` · `metro.config.js` · `babel.config.js` 를 고쳤거나,
`src/app/` 아래 라우트 파일을 추가·이동한 뒤에는 이걸 쓴다. 그냥 재시작하면 예전 설정이 남는다.

---

## 4. 푸시 관련 로그가 없는 게 정상

웹에서는 푸시 관련 로그가 **아무것도 찍히지 않는다**. [use-push.ts](src/lib/use-push.ts) 의
`Platform.OS === "web"` 가드가 등록 시도 자체를 막기 때문이다. 콘솔이 조용한 게 맞다.

반대로 `ExpoNotifications ... is not available on web` 같은 에러가 보이면 그 가드가
빠진 것이니 아래 5번 표를 볼 것.

## 브라우저에서 확인할 수 없는 것

| 항목 | 이유 |
| --- | --- |
| 푸시 알림 | 원격 푸시 토큰은 실기기 + 개발 빌드에서만 발급된다 |
| 세션 저장 | SecureStore 가 없어 `localStorage` 로 대체된다 ([src/lib/secure-storage.ts](src/lib/secure-storage.ts)) |
| 네이티브 렌더링·제스처 | react-native-web 은 픽셀과 애니메이션이 다르다. 최종 확인은 실기기에서 |

---

## 5. 이미 밟은 함정 — 되돌리지 말 것

| 증상 | 원인과 조치 |
| --- | --- |
| `Cannot manually set color scheme, as dark mode is type 'media'` | NativeWind 웹 런타임이 스타일시트 주입 후 `colorScheme.set()` 을 무조건 호출하는데, `darkMode` 가 Tailwind 기본값 `'media'` 면 그 setter 가 예외를 던진다. [tailwind.config.js](tailwind.config.js) 의 `darkMode: "class"` 를 빼지 말 것 |
| `ExpoNotifications.getLastNotificationResponse is not available on web` | 웹에는 expo-notifications 네이티브 모듈이 없다. `expo-device` 의 `isDevice` 는 웹에서 **항상 true** 라 그 검사로는 안 걸러진다 → `Platform.OS === "web"` 가드가 [use-push.ts](src/lib/use-push.ts) 와 [push.ts](src/lib/push.ts) 에 있다 |
| 안드로이드에서 탭 아이콘이 빈칸 | expo-image 의 안드로이드 구현은 `data:` URI 를 무조건 base64 로 디코드한다. percent-encoding 은 조용히 실패한다 → [src/lib/icons.ts](src/lib/icons.ts) 는 base64 로 굽는다 |
| 브라우저에서 탭 라벨이 아이콘 **옆**에 붙음 | 기본 탭바는 폭 768 이상이면 가로 라벨을 쓴다 → `tabBarLabelPosition: "below-icon"` 고정 |
| expo-image 에 `className` 이 안 먹음 | NativeWind 에 등록된 컴포넌트가 아니다. 타입은 통과하면서 조용히 무시되므로 `style` 로 줄 것 |

---

## 6. 실기기로 넘어갈 때

푸시를 확인하려면 개발 빌드가 필요하다.

```powershell
npm i -g eas-cli
eas login                                  # Expo 계정 (무료)
npm run build:dev                          # 안드로이드 개발 빌드 (APK)
npx expo start --dev-client --tunnel       # 빌드 설치 후 개발 서버 연결
```

`eas init` 은 이미 실행되어 `app.json` 의 `extra.eas.projectId` 에 기록돼 있다 — 다시 할 필요 없다.
자세한 내용은 [README.md](README.md) 의 **빌드 (EAS)** 절.
