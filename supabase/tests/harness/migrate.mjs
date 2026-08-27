// Supabase 환경을 흉내낸 뒤 마이그레이션을 순서대로 적용한다.
// 목적은 0056/0057/0058 을 실제 Postgres 에서 검증하는 것이다.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import pg from "pg";

const MIG = "../../migrations";

const DB = "suaza_test";

// 매번 새 DB 로 시작한다. 재실행해도 같은 결과가 나오게.
const admin = new pg.Client({
  host: "127.0.0.1", port: 55433, user: "postgres", password: "postgres", database: "postgres",
});
await admin.connect();
await admin.query(`drop database if exists ${DB} with (force)`);
await admin.query(`create database ${DB}`);
await admin.end();

const client = new pg.Client({
  host: "127.0.0.1",
  port: 55433,
  user: "postgres",
  password: "postgres",
  database: DB,
});
await client.connect();

// ── Supabase 스텁 ───────────────────────────────────────────
// 실제 Supabase 가 제공하는 것들 중 마이그레이션이 의존하는 최소한만 만든다.
const STUB = readFileSync("stub.sql", "utf8");

await client.query(STUB);
console.log("스텁 준비 완료");

// ── 마이그레이션 적용 ───────────────────────────────────────
const files = readdirSync(MIG).filter((f) => f.endsWith(".sql")).sort();
console.log(`마이그레이션 ${files.length}개 적용 시작\n`);

let ok = 0;
const failed = [];

for (const f of files) {
  let sql = readFileSync(path.join(MIG, f), "utf8");
  // PostgREST 에게 보내는 신호 — 여기서는 의미 없다.
  sql = sql.replace(/notify\s+pgrst\s*,\s*'[^']*'\s*;/gi, "");
  try {
    await client.query("begin");
    await client.query(sql);
    await client.query("commit");
    // 새로 만들어진 테이블에도 권한을 준다 (Supabase 가 자동으로 하는 일)
    await client.query(
      "grant all on all tables in schema public to anon, authenticated, service_role",
    );
    ok++;
  } catch (e) {
    await client.query("rollback").catch(() => {});
    failed.push({ f, msg: String(e.message).split("\n")[0] });
    console.log(`  ✗ ${f}\n     ${String(e.message).split("\n")[0]}`);
  }
}

console.log(`\n적용 성공 ${ok} / ${files.length}`);
if (failed.length) {
  console.log("\n실패 목록:");
  for (const x of failed) console.log(`  ${x.f}  —  ${x.msg}`);
}

await client.end();
