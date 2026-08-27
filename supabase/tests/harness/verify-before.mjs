// 0056/0057/0058 을 적용하지 **않은** DB 에서 같은 시도를 해본다.
// 여기서 통과(=허용)되면 그 구멍이 실재했다는 증거다.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import pg from "pg";

const MIG = "../../migrations";
const DB = "suaza_before";

const admin = new pg.Client({
  host: "127.0.0.1", port: 55433, user: "postgres", password: "postgres", database: "postgres",
});
await admin.connect();
await admin.query(`drop database if exists ${DB}`);
await admin.query(`create database ${DB}`);
await admin.end();

const c = new pg.Client({
  host: "127.0.0.1", port: 55433, user: "postgres", password: "postgres", database: DB,
});
await c.connect();

const STUB = readFileSync("stub.sql", "utf8");
await c.query(STUB);

// 0056 이전까지만 적용한다.
const files = readdirSync(MIG)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .filter((f) => !/^005[678]_/.test(f));

let ok = 0;
for (const f of files) {
  let sql = readFileSync(path.join(MIG, f), "utf8").replace(/notify\s+pgrst\s*,\s*'[^']*'\s*;/gi, "");
  try {
    await c.query("begin");
    await c.query(sql);
    await c.query("commit");
    await c.query("grant all on all tables in schema public to anon, authenticated, service_role");
    ok++;
  } catch {
    await c.query("rollback").catch(() => {});
  }
}
console.log(`0056~0058 제외하고 ${ok}/${files.length} 적용\n`);

// ── 픽스처 ──────────────────────────────────────────────────
const mk = async (sql, params) => (await c.query(sql, params)).rows[0];
await c.query("begin");
const team = (await mk("insert into public.teams (name, slug, status) values ('T1','t1','active') returning id")).id;
const other = (await mk("insert into public.teams (name, slug, status) values ('T2','t2','active') returning id")).id;

const mkUser = async (name, role, title) => {
  const u = await mk("insert into auth.users (email) values ($1) returning id", [name + "@t.local"]);
  await c.query("update public.profiles set name=$2, role=$3, title=$4 where id=$1", [u.id, name, role, title]);
  await c.query(
    "insert into public.team_members (team_id,user_id,role,title,status) values ($1,$2,$3,$4,'active')",
    [team, u.id, role, title],
  );
  return u.id;
};
const player = await mkUser("player1", "player", "player");
await mkUser("manager1", "manager", "president");

const mPast = (await mk(
  `insert into public.matches (team_id, opponent, match_date, status, vote_deadline)
   values ($1,'past', now() + interval '7 days','scheduled', now() - interval '1 hour') returning id`,
  [team],
)).id;
const mForeign = (await mk(
  `insert into public.matches (team_id, opponent, match_date, status, vote_deadline)
   values ($1,'foreign', now() + interval '7 days','scheduled', now() + interval '5 days') returning id`,
  [other],
)).id;
await c.query("commit");

async function asUser(uid, sql, params = []) {
  await c.query("begin");
  try {
    await c.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: uid, role: "authenticated" }),
    ]);
    await c.query("set local role authenticated");
    await c.query(sql, params);
    await c.query("reset role");
    await c.query("rollback");
    return null;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    return e;
  }
}

const holes = [];
async function probe(name, sql, params) {
  const err = await asUser(player, sql, params);
  const allowed = !err;
  console.log(`  ${allowed ? "⚠️ 뚫림" : "  막힘"}  ${name}`);
  if (allowed) holes.push(name);
}

console.log("마이그레이션 적용 전 — 일반회원이 할 수 있는 것:");
await probe(
  "마감된 경기에 출석 투표",
  "insert into public.match_attendances (match_id, player_id, status) values ($1,$2,'attending')",
  [mPast, player],
);
await probe(
  "다른 팀 경기에 내 출석 삽입",
  "insert into public.match_attendances (match_id, player_id, status) values ($1,$2,'attending')",
  [mForeign, player],
);
await probe(
  "'공지' 카테고리로 글쓰기",
  "insert into public.posts (team_id,author_id,title,content,category,is_notice) values ($1,$2,'t','c','notice',false)",
  [team, player],
);
await probe(
  "내 글을 홈 공지로 노출(is_notice=true)",
  "insert into public.posts (team_id,author_id,title,content,category,is_notice) values ($1,$2,'t','c','free',true)",
  [team, player],
);
await probe(
  "자기 title 을 coach 로 변경",
  "update public.profiles set title = 'coach' where id = $1",
  [player],
);
await probe(
  "자기 is_platform_admin 을 true 로 (전체 팀 열람 권한)",
  "update public.profiles set is_platform_admin = true where id = $1",
  [player],
);

console.log(`\n확인된 구멍: ${holes.length}개`);
for (const h of holes) console.log(`  - ${h}`);

await c.end();
