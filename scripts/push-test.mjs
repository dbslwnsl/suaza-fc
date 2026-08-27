// ============================================================
// 지정한 한 명에게만 푸시를 보내는 테스트 도구
//
// 왜 필요한가: 웹에서 경기/공지를 만들면 notifyNewMatch 등이 팀 전원에게 발송한다.
// 프로덕션 DB 에 붙은 채로 푸시를 확인하려면 실제 회원들에게 알림이 가버린다.
// 이 스크립트는 대상을 반드시 명시해야 하며, 전체 발송 경로가 아예 없다.
//
// 실행:
//   node --env-file=.env.local scripts/push-test.mjs --to me@example.com
//   node --env-file=.env.local scripts/push-test.mjs --to 홍길동 --title "제목" --body "본문"
//
// 옵션:
//   --to     대상 (이메일 또는 profiles.name). 필수
//   --title  알림 제목 (기본: "푸시 테스트")
//   --body   알림 본문 (기본: 현재 시각)
//   --url    탭했을 때 이동할 경로 (기본: "/")
//   --list   대상의 구독 목록만 출력하고 발송하지 않음
//
// Windows 주의: Git Bash 에서는 "/matches" 같은 인자를 경로로 오인해
// C:/Program Files/Git/matches 로 바꿔버린다(MSYS 경로 변환).
// --url 을 쓸 때는 PowerShell 을 쓰거나 MSYS_NO_PATHCONV=1 을 앞에 붙일 것.
// ============================================================

import webpush from "web-push";
import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const has = (name) => args.includes(`--${name}`);

const to = flag("to");
if (!to) {
  console.error(
    "\n대상을 지정해야 합니다. 이 스크립트는 전체 발송을 지원하지 않습니다.\n" +
      "  node --env-file=.env.local scripts/push-test.mjs --to me@example.com\n",
  );
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error("환경변수 누락: NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

console.log("대상 Supabase:", url);

// ── 1. 대상 회원 찾기 ─────────────────────────────────────
async function resolveUser(needle) {
  if (needle.includes("@")) {
    // auth.users 는 REST 로 못 읽는다. admin API 로 조회.
    const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
    if (error) throw new Error(`계정 조회 실패: ${error.message}`);
    const user = data.users.find(
      (u) => u.email?.toLowerCase() === needle.toLowerCase(),
    );
    if (!user) throw new Error(`이메일 "${needle}" 계정을 찾지 못했습니다.`);
    const { data: p } = await admin
      .from("profiles")
      .select("name")
      .eq("id", user.id)
      .maybeSingle();
    return { id: user.id, label: `${p?.name ?? "?"} <${user.email}>` };
  }

  const { data, error } = await admin
    .from("profiles")
    .select("id, name")
    .eq("name", needle)
    .is("deleted_at", null);
  if (error) throw new Error(`프로필 조회 실패: ${error.message}`);
  if (!data?.length) throw new Error(`이름 "${needle}" 회원을 찾지 못했습니다.`);
  if (data.length > 1) {
    throw new Error(
      `이름 "${needle}" 이 ${data.length}명입니다. 이메일로 지정하세요.`,
    );
  }
  return { id: data[0].id, label: data[0].name };
}

const target = await resolveUser(to);
console.log("대상 회원:", target.label);

// ── 2. 구독 조회 ──────────────────────────────────────────
const { data: subs, error: subErr } = await admin
  .from("push_subscriptions")
  .select("id, platform, endpoint, p256dh, auth, expo_push_token, device_name")
  .eq("user_id", target.id);

if (subErr) {
  if (subErr.code === "42703") {
    console.error(
      "\n마이그레이션 0055_push_platform.sql 이 적용되지 않았습니다.\n" +
        "Supabase 대시보드 > SQL Editor 에서 먼저 실행하세요.\n",
    );
    process.exit(1);
  }
  console.error("구독 조회 실패:", subErr.message);
  process.exit(1);
}

if (!subs?.length) {
  console.log("\n등록된 푸시 구독이 없습니다.");
  console.log("  웹  — 설정 > 알림 에서 켜기");
  console.log("  앱  — 로그인 후 알림 권한 허용");
  process.exit(0);
}

console.log(`\n구독 ${subs.length}건:`);
for (const s of subs) {
  const t = s.platform === "web" ? s.endpoint?.slice(0, 50) : s.expo_push_token;
  console.log(`  [${s.platform}] ${s.device_name ?? ""} ${t}`);
}

if (has("list")) process.exit(0);

// ── 3. 발송 ───────────────────────────────────────────────
const payload = {
  title: flag("title") ?? "푸시 테스트",
  body: flag("body") ?? `발송 시각 ${new Date().toLocaleString("ko-KR")}`,
  url: flag("url") ?? "/",
};
console.log(`\n발송: "${payload.title}" / "${payload.body}"`);

const webRows = subs.filter((s) => s.platform === "web");
const nativeRows = subs.filter((s) => s.platform !== "web");

// 웹 — web-push (VAPID)
if (webRows.length) {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) {
    console.log("  [web] VAPID 키가 없어 건너뜀");
  } else {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT || "mailto:senceyh@gmail.com",
      pub,
      priv,
    );
    const body = JSON.stringify({ ...payload, icon: "/icon-192.png" });
    for (const row of webRows) {
      try {
        await webpush.sendNotification(
          { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
          body,
        );
        console.log("  [web] ✓ 발송됨");
      } catch (e) {
        console.log(`  [web] ✗ ${e.statusCode ?? ""} ${e.message ?? e}`);
      }
    }
  }
}

// 네이티브 — Expo Push Service (서버 코드와 같은 경로)
if (nativeRows.length) {
  const messages = nativeRows.map((r) => ({
    to: r.expo_push_token,
    title: payload.title,
    body: payload.body,
    data: { url: payload.url },
    sound: "default",
    channelId: "default",
  }));

  const res = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(process.env.EXPO_ACCESS_TOKEN
        ? { Authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` }
        : {}),
    },
    body: JSON.stringify(messages),
  });

  if (!res.ok) {
    console.log(`  [native] ✗ HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  } else {
    const { data } = await res.json();
    (data ?? []).forEach((ticket, i) => {
      const dev = nativeRows[i].device_name ?? nativeRows[i].platform;
      if (ticket.status === "ok") {
        console.log(`  [${nativeRows[i].platform}] ✓ Expo 접수됨 (${dev})`);
      } else {
        console.log(
          `  [${nativeRows[i].platform}] ✗ ${ticket.details?.error ?? ""} ${ticket.message}`,
        );
      }
    });
  }
}

console.log("");
