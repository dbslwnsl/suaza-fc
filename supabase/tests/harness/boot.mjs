// 임베디드 Postgres 를 띄워 마이그레이션을 검증한다.
// Docker 없이 실제 Postgres 바이너리를 내려받아 실행한다.
import EmbeddedPostgres from "embedded-postgres";

const pg = new EmbeddedPostgres({
  databaseDir: "./pgdata",
  user: "postgres",
  password: "postgres",
  port: 55433,
  persistent: false,
});

console.log("initialising...");
await pg.initialise();
console.log("starting...");
await pg.start();
console.log("started on 55433");
await pg.createDatabase("suaza_test");
console.log("database created");

// 프로세스를 살려둔다 — 종료하면 서버도 내려간다.
process.on("SIGINT", async () => {
  await pg.stop();
  process.exit(0);
});
setInterval(() => {}, 1 << 30);
