// Muse 邀请码共享池 — API（Workers 与 Pages Functions 共用）
// 数据存 D1（binding 名 DB）。无账号系统：邀请码本身公开，领取凭一次性 token 反馈。

const MAX_USES = 30; // 单个邀请码的兑换上限（以 Muse 内显示为准）
const LIMITS = { submit: 5, claim: 20 }; // 每 IP 每日上限
const PRIORITY_CODES = ["CQWMAI"]; // 站长自己的码，优先发放（用满/失效后自动回到轮换）
const REMOVED_CODES = ["HWWSWA"]; // 已下架的码：不再发放，也不能重新提交进池
// 一次性数据订正：站长确认 CQWMAI 的领取次数应为 15（原显示 209）。
// 部署后首次 API 请求执行并写入标记，之后领取照常 +1，不会反复重置。
const CLAIM_CORRECTIONS = [{ id: "2026-12-22-CQWMAI-claims-15", code: "CQWMAI", claims: 15 }];
let claimCorrectionsChecked = false;
const placeholders = (list) => list.map(() => "?").join(", ");

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export function extractCode(input) {
  if (!input || typeof input !== "string") return null;
  const text = input.trim().toUpperCase();
  // 完整邀请链接：优先取查询参数
  try {
    const url = new URL(text);
    for (const key of ["CODE", "INVITE", "REF", "REFERRAL"]) {
      const v = url.searchParams.get(key.toLowerCase()) || url.searchParams.get(key);
      if (v && /^[A-Z0-9]{6}$/.test(v.toUpperCase())) return v.toUpperCase();
    }
  } catch { /* 不是链接，继续 */ }
  if (/^[A-Z0-9]{6}$/.test(text)) return text;
  const candidates = text.match(/(?<![A-Z0-9])[A-Z0-9]{6}(?![A-Z0-9])/g) || [];
  // 优先含字母+数字的候选（邀请码的常见形态）
  return candidates.find((c) => /[A-Z]/.test(c) && /[0-9]/.test(c)) || candidates[0] || null;
}

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function clientIp(request) {
  return request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "unknown";
}

async function rateLimit(db, request, action) {
  const day = new Date().toISOString().slice(0, 10);
  const key = await sha256(`${action}:${day}:${clientIp(request)}`);
  const row = await db.prepare("SELECT count FROM rate_limits WHERE key = ?").bind(key).first();
  if (row && row.count >= LIMITS[action]) return false;
  await db.prepare(
    "INSERT INTO rate_limits (key, count, day) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = count + 1"
  ).bind(key, day).run();
  return true;
}

async function applyClaimCorrections(db) {
  if (claimCorrectionsChecked) return;
  try {
    await db.prepare(
      "CREATE TABLE IF NOT EXISTS claim_corrections (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))"
    ).run();
    let allDone = true;
    for (const correction of CLAIM_CORRECTIONS) {
      const applied = await db.prepare("SELECT id FROM claim_corrections WHERE id = ?").bind(correction.id).first();
      if (applied) continue;
      const existing = await db.prepare("SELECT code FROM codes WHERE code = ?").bind(correction.code).first();
      if (!existing) { allDone = false; continue; } // 码还没进池时不写标记，等它进池后再订正
      await db.batch([
        db.prepare("UPDATE codes SET claims = ? WHERE code = ?").bind(correction.claims, correction.code),
        db.prepare("INSERT OR IGNORE INTO claim_corrections (id) VALUES (?)").bind(correction.id),
      ]);
    }
    claimCorrectionsChecked = allDone;
  } catch (e) {
    // 订正失败不拖垮码池本身，下次请求再重试
    console.error("claim correction failed", e);
  }
}

async function stats(db) {
  const row = await db.prepare(
    `SELECT
       (SELECT COUNT(*) FROM codes WHERE active = 1 AND code NOT IN (${placeholders(REMOVED_CODES)})) AS available,
       (SELECT COUNT(*) FROM codes WHERE code NOT IN (${placeholders(REMOVED_CODES)})) AS total,
       (SELECT COALESCE(SUM(successes), 0) FROM codes) AS successes`
  ).bind(...REMOVED_CODES, ...REMOVED_CODES).first();
  return { available: row.available, total: row.total, successes: row.successes };
}

async function submitCode(db, request) {
  let body;
  try { body = await request.json(); } catch { return json({ error: "请求格式不对", errorCode: "bad_format" }, 400); }
  if (body.website) return json({ error: "提交失败", errorCode: "bad_format" }, 400); // 蜜罐
  const code = extractCode(body.code);
  if (!code) return json({ error: "没找到 6 位邀请码，检查一下再提交", errorCode: "bad_format" }, 400);
  if (REMOVED_CODES.includes(code)) return json({ error: "这个码已下架，不再收进码池", errorCode: "code_removed" }, 400);
  if (!(await rateLimit(db, request, "submit"))) return json({ error: "今天提交的次数够多了，明天再来", errorCode: "rate_submit" }, 429);
  const existing = await db.prepare("SELECT code, active FROM codes WHERE code = ?").bind(code).first();
  if (existing) {
    if (!existing.active) {
      await db.prepare("UPDATE codes SET active = 1, invalids = 0 WHERE code = ?").bind(code).run();
      return json({ ok: true, code, message: "这个码之前被标记失效，已重新放回码池", messageCode: "submit_restored" });
    }
    return json({ ok: true, code, message: "这个码已经在池子里了，谢谢你", messageCode: "submit_exists" });
  }
  await db.prepare("INSERT INTO codes (code) VALUES (?)").bind(code).run();
  return json({ ok: true, code, message: "收到了，谢谢你把码留给下一位", messageCode: "submit_new" });
}

async function claimCode(db, request) {
  if (!(await rateLimit(db, request, "claim"))) return json({ error: "今天领取的次数够多了", errorCode: "rate_claim" }, 429);
  const row = await db.prepare(
    `SELECT code, claims, successes FROM codes
     WHERE active = 1 AND successes < ? AND code NOT IN (${placeholders(REMOVED_CODES)})
     ORDER BY (code IN (${placeholders(PRIORITY_CODES)})) DESC, claims ASC, invalids ASC, created_at ASC LIMIT 1`
  ).bind(MAX_USES, ...REMOVED_CODES, ...PRIORITY_CODES).first();
  if (!row) return json({ error: "码池暂时空了，过一会儿再来，或者把你的码留下来", errorCode: "empty_pool" }, 404);
  const token = [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  await db.batch([
    db.prepare("UPDATE codes SET claims = claims + 1, last_claimed_at = datetime('now') WHERE code = ?").bind(row.code),
    db.prepare("INSERT INTO claims (token_hash, code) VALUES (?, ?)").bind(await sha256(token), row.code),
  ]);
  return json({
    ok: true,
    code: row.code,
    token,
    claims: row.claims + 1,
    successes: row.successes,
    estimatedRemaining: Math.max(0, MAX_USES - row.successes),
  });
}

async function feedback(db, request) {
  let body;
  try { body = await request.json(); } catch { return json({ error: "请求格式不对", errorCode: "bad_format" }, 400); }
  const { token, result } = body;
  if (!token || !["success", "invalid"].includes(result)) return json({ error: "反馈格式不对", errorCode: "bad_format" }, 400);
  const claim = await db.prepare("SELECT code, feedback FROM claims WHERE token_hash = ?")
    .bind(await sha256(token)).first();
  if (!claim) return json({ error: "这次领取记录找不到", errorCode: "feedback_not_found" }, 404);
  if (claim.feedback) return json({ error: "已经反馈过了，谢谢", errorCode: "feedback_done" }, 409);
  const stmts = [
    db.prepare("UPDATE claims SET feedback = ? WHERE token_hash = ?").bind(result, await sha256(token)),
  ];
  if (result === "success") {
    stmts.push(db.prepare(
      "UPDATE codes SET successes = successes + 1, active = CASE WHEN successes + 1 >= ? THEN 0 ELSE active END WHERE code = ?"
    ).bind(MAX_USES, claim.code));
  } else {
    // 无成功记录且被报失效 3 次的码，移出码池
    stmts.push(db.prepare(
      "UPDATE codes SET invalids = invalids + 1, active = CASE WHEN successes = 0 AND invalids + 1 >= 3 THEN 0 ELSE active END WHERE code = ?"
    ).bind(claim.code));
  }
  await db.batch(stmts);
  return json({ ok: true, message: result === "success" ? "太好了，谢谢回报" : "收到，这个码会被少发或移出", messageCode: result === "success" ? "fb_success" : "fb_invalid" });
}

export async function handleApi(request, env, route) {
  const db = env.DB;
  if (!db) return json({ error: "码池还没接好数据库" }, 503);
  await applyClaimCorrections(db);
  try {
    if (request.method === "GET" && route === "stats") return json(await stats(db));
    if (request.method === "POST" && route === "codes") return submitCode(db, request);
    if (request.method === "POST" && route === "claim") return claimCode(db, request);
    if (request.method === "POST" && route === "feedback") return feedback(db, request);
    return json({ error: "not found" }, 404);
  } catch (e) {
    return json({ error: "服务器开小差了，稍后再试" }, 500);
  }
}
