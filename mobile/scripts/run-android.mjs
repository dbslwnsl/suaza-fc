// ============================================================
// 로컬 안드로이드 빌드 + 설치 (expo run:android 래퍼)
//
//   npm run android:local
//
// 왜 래퍼가 필요한가:
//   RN 0.86 / AGP 8.x 는 JDK 17 이상을 요구하는데, 시스템 JDK 가 그보다
//   낮은 경우가 흔하다. Android Studio 가 번들한 JDK(JBR)를 이 프로세스에서만
//   JAVA_HOME 으로 지정한다. 시스템 JAVA_HOME 은 건드리지 않는다 —
//   다른 프로젝트가 쓰는 JDK 를 바꿔버리면 안 된다.
//
// 언제 쓰나:
//   네이티브가 바뀔 때만. 즉 네이티브 패키지를 추가했거나 app.json 의
//   플러그인/권한을 바꿨을 때다. JS/TSX 수정은 Metro 가 즉시 반영하므로
//   재빌드가 필요 없다.
// ============================================================

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

const CANDIDATES = {
  win32: [
    // Windows 에서도 Node 는 슬래시 경로를 받는다. 백슬래시 이스케이프 문제를 피한다.
    "C:/Program Files/Android/Android Studio/jbr",
    "C:/Program Files/Android/Android Studio Preview/jbr",
    path.join(process.env.LOCALAPPDATA ?? "", "Programs", "Android Studio", "jbr"),
  ],
  darwin: [
    "/Applications/Android Studio.app/Contents/jbr/Contents/Home",
  ],
  linux: [
    "/opt/android-studio/jbr",
    path.join(process.env.HOME ?? "", "android-studio", "jbr"),
  ],
};

function javaMajor(javaHome) {
  const bin = path.join(javaHome, "bin", process.platform === "win32" ? "java.exe" : "java");
  if (!existsSync(bin)) return null;
  // java -version 은 정상 종료하면서 stdout 이 아니라 stderr 로 출력한다.
  // execFileSync 는 stdout 만 돌려주므로 빈 문자열을 파싱하게 된다. 양쪽을 모두 본다.
  const res = spawnSync(bin, ["-version"], { encoding: "utf8" });
  if (res.error) return null;
  return parseMajor((res.stdout || "") + (res.stderr || ""));
}

function parseMajor(text) {
  const m = text.match(/version "(\d+)(?:\.(\d+))?/);
  if (!m) return null;
  const major = Number(m[1]);
  // 1.8.x 형식의 옛 표기
  return major === 1 ? Number(m[2] ?? 0) : major;
}

function resolveJdk() {
  // 이미 쓸 만한 JAVA_HOME 이 잡혀 있으면 그대로 쓴다.
  if (process.env.JAVA_HOME) {
    const v = javaMajor(process.env.JAVA_HOME);
    if (v && v >= 17) return { home: process.env.JAVA_HOME, version: v, source: "JAVA_HOME" };
  }
  for (const home of CANDIDATES[process.platform] ?? []) {
    if (!home || !existsSync(home)) continue;
    const v = javaMajor(home);
    if (v && v >= 17) return { home, version: v, source: "Android Studio 번들 JDK" };
  }
  return null;
}

const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
if (!sdk || !existsSync(sdk)) {
  console.error(
    "\nAndroid SDK 를 찾지 못했습니다.\n" +
      "  ANDROID_HOME 을 설정하세요 (보통 %LOCALAPPDATA%\Android\Sdk).\n",
  );
  process.exit(1);
}

const jdk = resolveJdk();
if (!jdk) {
  console.error(
    "\nJDK 17 이상을 찾지 못했습니다.\n" +
      "  Android Studio 를 설치했다면 번들 JDK(jbr)가 함께 옵니다.\n" +
      "  또는 JAVA_HOME 을 JDK 17+ 로 직접 지정하세요.\n",
  );
  process.exit(1);
}

console.log(`Android SDK : ${sdk}`);
console.log(`JDK         : ${jdk.home} (Java ${jdk.version}, ${jdk.source})`);
console.log("");

// --check: 환경만 확인하고 빌드는 실행하지 않는다.
if (process.argv.includes("--check")) {
  console.log("환경 확인 완료. 실제 빌드는 --check 없이 실행하세요.");
  process.exit(0);
}

// npx 는 Windows 에서 npx.cmd 다. shell:true 로 넘기면 인자가 이스케이프 없이
// 이어붙어 Node 가 보안 경고를 낸다. 실행 파일을 직접 지정해 shell 없이 띄운다.
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const args = ["expo", "run:android", ...process.argv.slice(2)];
const child = spawn(npx, args, {
  stdio: "inherit",
  env: { ...process.env, JAVA_HOME: jdk.home, ANDROID_HOME: sdk },
});
child.on("exit", (code) => process.exit(code ?? 0));
