// 0056 / 0057 / 0058 이 실제로 막는지 검증한다.
// postgres(소유자)는 RLS 를 우회하므로, 반드시 authenticated 로 role 을 바꿔 테스트한다.
import pg from "pg";

const c = new pg.Client({
  host: "127.0.0.1",
  port: 55433,
  user: "postgres",
  password: "postgres",
  database: "suaza_test",
});
await c.connect();

const pass = [];
const fail = [];

function record(name, okExpected, err) {
  const denied = !!err;
  const good = okExpected ? !denied : denied;
  (good ? pass : fail).push({ name, expected: okExpected ? "허용" : "거부", got: denied ? "거부" : "허용", err: err?.message?.split("\n")[0] });
  const mark = good ? "✓" : "✗";
  console.log(`  ${mark} ${name.padEnd(46)} 기대:${okExpected ? "허용" : "거부"}  실제:${denied ? "거부" : "허용"}`);
}

/** authenticated 역할 + 특정 사용자로 SQL 을 실행한다. */
async function asUser(uid, sql, params = []) {
  await c.query("begin");
  try {
    await c.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: uid, role: "authenticated" }),
    ]);
    await c.query("set local role authenticated");
    await c.query(sql, params);
    await c.query("reset role");
    await c.query("rollback"); // 테스트는 항상 되돌린다
    return null;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    return e;
  }
}

// ── 픽스처 (postgres 권한으로 미리 만든다) ────────────────────
const ids = {};
await c.query("begin");
const mk = async (sql, params) => (await c.query(sql, params)).rows[0];

const teamRow = await mk(
  "insert into public.teams (name, slug, status) values ('T1','t1','active') returning id",
);
ids.team = teamRow.id;
const otherRow = await mk(
  "insert into public.teams (name, slug, status) values ('T2','t2','active') returning id",
);
ids.other = otherRow.id;

const mkUser = async (name, role, title) => {
  const u = await mk(
    "insert into auth.users (email) values ($1) returning id",
    [name + "@t.local"],
  );
  // auth.users 삽입 시 handle_new_user 트리거가 프로필을 만든다(0001).
  // 그래서 insert 가 아니라 update 다.
  await c.query(
    "update public.profiles set name = $2, role = $3, title = $4 where id = $1",
    [u.id, name, role, title],
  );
  await c.query(
    "insert into public.team_members (team_id, user_id, role, title, status) values ($1,$2,$3,$4,'active')",
    [ids.team, u.id, role, title],
  );
  return u.id;
};

ids.player = await mkUser("player1", "player", "player");
ids.manager = await mkUser("manager1", "manager", "president");

const now = "now()";
const mkMatch = async (label, opts) => {
  const r = await mk(
    `insert into public.matches (team_id, opponent, match_date, status, vote_deadline, vote_closed_at)
     values ($1,$2,${opts.date},$3,${opts.deadline},${opts.closed}) returning id`,
    [opts.team ?? ids.team, label, opts.status ?? "scheduled"],
  );
  return r.id;
};

ids.mOpen = await mkMatch("open", { date: `${now} + interval '7 days'`, deadline: `${now} + interval '5 days'`, closed: "null" });
ids.mPast = await mkMatch("past", { date: `${now} + interval '7 days'`, deadline: `${now} - interval '1 hour'`, closed: "null" });
ids.mClosed = await mkMatch("closed", { date: `${now} + interval '7 days'`, deadline: "null", closed: now });
ids.mStarted = await mkMatch("started", { date: `${now} - interval '1 hour'`, deadline: "null", closed: "null" });
ids.mDone = await mkMatch("done", { date: `${now} - interval '3 days'`, deadline: "null", closed: "null", status: "done" });
ids.mFuture = await mkMatch("future", { date: `${now} + interval '7 days'`, deadline: "null", closed: "null" });
ids.mLive = await mkMatch("live", { date: `${now} - interval '1 hour'`, deadline: "null", closed: "null" });
ids.mForeign = await mkMatch("foreign", { date: `${now} + interval '7 days'`, deadline: `${now} + interval '5 days'`, closed: "null", team: ids.other });

const post = await mk(
  "insert into public.posts (team_id, author_id, title, content, category, is_notice) values ($1,$2,'t','c','free',false) returning id",
  [ids.team, ids.player],
);
ids.post = post.id;

await c.query("commit");
console.log("픽스처 준비 완료\n");

// ── 0056: 출석 투표 창 ───────────────────────────────────────
console.log("[0056] 출석 투표 마감 강제");
const ATT = "insert into public.match_attendances (match_id, player_id, status) values ($1,$2,'attending')";
record("열린 경기 — 본인 투표", true, await asUser(ids.player, ATT, [ids.mOpen, ids.player]));
record("마감시각 경과", false, await asUser(ids.player, ATT, [ids.mPast, ids.player]));
record("수동 마감(vote_closed_at)", false, await asUser(ids.player, ATT, [ids.mClosed, ids.player]));
record("경기 시작됨", false, await asUser(ids.player, ATT, [ids.mStarted, ids.player]));
record("다른 팀 경기", false, await asUser(ids.player, ATT, [ids.mForeign, ids.player]));
record("남의 행", false, await asUser(ids.player, ATT, [ids.mOpen, ids.manager]));
record("스태프는 마감 후에도 가능", true, await asUser(ids.manager, ATT, [ids.mClosed, ids.manager]));

// ── 0057: 게시글 쓰기 규칙 ───────────────────────────────────
console.log("\n[0057] 카테고리·홈노출 권한 강제");
const P = "insert into public.posts (team_id, author_id, title, content, category, is_notice) values ($1,$2,'t','c',$3,$4)";
record("일반회원 — free 글", true, await asUser(ids.player, P, [ids.team, ids.player, "free", false]));
record("일반회원 — notice 카테고리", false, await asUser(ids.player, P, [ids.team, ids.player, "notice", false]));
record("일반회원 — is_notice=true", false, await asUser(ids.player, P, [ids.team, ids.player, "free", true]));
record("매니저 — notice 카테고리", true, await asUser(ids.manager, P, [ids.team, ids.manager, "notice", false]));
record("매니저 — is_notice=true", true, await asUser(ids.manager, P, [ids.team, ids.manager, "free", true]));
record("일반회원 — 남의 팀에 글", false, await asUser(ids.player, P, [ids.other, ids.player, "free", false]));
record(
  "일반회원 — 내 글을 나중에 공지로 변경",
  false,
  await asUser(ids.player, "update public.posts set is_notice = true where id = $1", [ids.post]),
);

// ── 0058: 프로필 권한 컬럼 ───────────────────────────────────
console.log("\n[0058] 프로필 권한 컬럼 자기수정 차단");
record(
  "일반회원 — is_platform_admin 자기 승격",
  false,
  await asUser(ids.player, "update public.profiles set is_platform_admin = true where id = $1", [ids.player]),
);
record(
  "일반회원 — 자기 title 을 coach 로",
  false,
  await asUser(ids.player, "update public.profiles set title = 'coach' where id = $1", [ids.player]),
);
record(
  "일반회원 — 별명 수정(정상 경로)",
  true,
  await asUser(ids.player, "update public.profiles set nickname = 'nick' where id = $1", [ids.player]),
);
record(
  "매니저 — 남의 title 변경",
  true,
  await asUser(ids.manager, "update public.profiles set title = 'coach' where id = $1", [ids.player]),
);

// 0059: 경기 수정 창
console.log("\n[0059] 경기 수정 규칙");
const U = (col) => `update public.matches set ${col} where id = $1`;

record("종료 경기 — 상대팀 수정", false,
  await asUser(ids.manager, U("opponent = 'changed'"), [ids.mDone]));
record("종료 경기 — 일시 수정", false,
  await asUser(ids.manager, U("match_date = now()"), [ids.mDone]));
record("종료 경기 — 점수 정정 (정상 흐름)", true,
  await asUser(ids.manager, U("our_score = 3"), [ids.mDone]));
record("종료 경기 — 상태 되돌리기", true,
  await asUser(ids.manager, U("status = 'in_progress'"), [ids.mDone]));
record("시작 전 경기 — 점수 입력", false,
  await asUser(ids.manager, U("our_score = 1"), [ids.mFuture]));
record("시작된 경기 — 점수 입력", true,
  await asUser(ids.manager, U("our_score = 1"), [ids.mLive]));
record("예정 경기 — 상대팀 수정 (정상 흐름)", true,
  await asUser(ids.manager, U("opponent = 'changed'"), [ids.mFuture]));

console.log(`\n결과: 통과 ${pass.length} / 실패 ${fail.length}`);
if (fail.length) {
  console.log("\n실패 상세:");
  for (const f of fail) console.log(`  ✗ ${f.name}\n      기대 ${f.expected} / 실제 ${f.got}${f.err ? "\n      " + f.err : ""}`);
}

await c.end();
process.exit(fail.length ? 1 : 0);
