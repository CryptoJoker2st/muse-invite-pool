// 本地自检：用 node:sqlite 模拟 D1，跑通提交→领取→反馈全流程
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { onRequest, extractCode } from "../functions/api/[[path]].js";

const sqlite = new DatabaseSync(":memory:");
sqlite.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));

const db = {
  prepare(sql) {
    return {
      _args: [],
      bind(...args) { this._args = args; return this; },
      async first() { return sqlite.prepare(sql).get(...this._args) ?? null; },
      async run() { sqlite.prepare(sql).run(...this._args); return { success: true }; },
    };
  },
  async batch(stmts) { for (const s of stmts) await s.run(); },
};

async function call(method, route, body) {
  const request = new Request(`https://example.com/api/${route}`, {
    method,
    headers: { "content-type": "application/json", "cf-connecting-ip": "1.2.3.4" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const res = await onRequest({ request, env: { DB: db }, params: { path: route.split("/") } });
  return { status: res.status, data: await res.json() };
}

let pass = 0;
function check(name, cond) {
  if (!cond) { console.error("FAIL:", name); process.exit(1); }
  console.log("ok:", name); pass++;
}

check("extract plain code", extractCode("k4m2qp") === "K4M2QP");
check("extract from link", extractCode("https://muse.ai/join?code=AB12CD") === "AB12CD");
check("extract from text", extractCode("我的码是 XY98ZT 拿去用") === "XY98ZT");
check("reject garbage", extractCode("你好") === null);

let r = await call("POST", "codes", { code: "K4M2QP" });
check("submit code", r.status === 200 && r.data.ok);
r = await call("POST", "codes", { code: "https://muse.ai/join?ref=AB12CD" });
check("submit via link", r.status === 200 && r.data.code === "AB12CD");
r = await call("POST", "codes", { code: "K4M2QP" });
check("duplicate submit friendly", r.status === 200 && /已经在池子/.test(r.data.message));

r = await call("GET", "stats");
check("stats", r.data.available === 2 && r.data.successes === 0);

const c1 = await call("POST", "claim", {});
check("claim returns code+token", c1.status === 200 && c1.data.code && c1.data.token);
const c2 = await call("POST", "claim", {});
check("claim rotates to least-claimed", c2.data.code !== c1.data.code);

r = await call("POST", "feedback", { token: c1.data.token, result: "success" });
check("feedback success", r.status === 200);
r = await call("POST", "feedback", { token: c1.data.token, result: "success" });
check("feedback one-time only", r.status === 409);
r = await call("GET", "stats");
check("stats after success", r.data.successes === 1);

// 失效 3 次移出码池
for (let i = 0; i < 10; i++) {
  const c = await call("POST", "claim", {});
  if (c.data.code === "AB12CD") await call("POST", "feedback", { token: c.data.token, result: "invalid" });
}
r = await call("GET", "stats");
check("invalid code removed after 3 reports", r.data.available === 1);

// 站长码优先发放；领取次数一次性订正为 15 后照常递增，不反复重置
await call("POST", "codes", { code: "CQWMAI" });
sqlite.prepare("UPDATE codes SET claims = 209 WHERE code = 'CQWMAI'").run();
const pc1 = await call("POST", "claim", {});
check("priority code claimed first", pc1.data.code === "CQWMAI");
check("claim count corrected to 15 then incremented", pc1.data.claims === 16);
const pc2 = await call("POST", "claim", {});
check("priority code stays first", pc2.data.code === "CQWMAI");
check("claim correction runs only once", pc2.data.claims === 17);
// 已下架的码：不能重新提交，池子里已有的也不再发放、不计入可用数
r = await call("POST", "codes", { code: "HWWSWA" });
check("removed code cannot be resubmitted", r.status === 400 && r.data.errorCode === "code_removed");
sqlite.prepare("INSERT INTO codes (code) VALUES ('HWWSWA')").run();
const pc3 = await call("POST", "claim", {});
check("removed code never claimed", pc3.data.code === "CQWMAI");
r = await call("GET", "stats");
check("removed code excluded from stats", r.data.available === 2 && r.data.total === 3);

console.log(`\n全部 ${pass} 项自检通过`);
