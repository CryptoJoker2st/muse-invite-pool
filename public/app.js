const $ = (id) => document.getElementById(id);
let claimToken = null;

async function api(path, options) {
  const res = await fetch(path, {
    headers: { "content-type": "application/json" },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "出错了，稍后再试");
  return data;
}

async function loadStats() {
  try {
    const s = await api("/api/stats");
    $("stat-available").textContent = s.available;
    $("stat-successes").textContent = s.successes;
  } catch { /* 统计加载失败不挡主流程 */ }
}

function setMsg(id, text, ok) {
  const el = $(id);
  el.textContent = text;
  el.className = "msg " + (ok ? "ok" : "err");
}

$("claim-btn").addEventListener("click", async () => {
  const btn = $("claim-btn");
  btn.disabled = true;
  try {
    const data = await api("/api/claim", { method: "POST", body: "{}" });
    claimToken = data.token;
    $("claimed-code").textContent = data.code;
    $("claim-hint").textContent =
      `这个码已被领取 ${data.claims} 次，成功反馈 ${data.successes} 次，约还能用 ${data.estimatedRemaining} 次（估算）。记得在注册后 48 小时内兑换。`;
    $("claim-result").hidden = false;
    $("fb-success").disabled = $("fb-invalid").disabled = false;
    setMsg("claim-msg", "", true);
    copyCode();
  } catch (e) {
    setMsg("claim-msg", e.message, false);
  } finally {
    btn.disabled = false;
  }
});

async function copyCode() {
  const code = $("claimed-code").textContent;
  try {
    await navigator.clipboard.writeText(code);
    $("copy-btn").textContent = "已复制";
    setTimeout(() => ($("copy-btn").textContent = "复制"), 1600);
  } catch { /* 剪贴板不可用时用户可手动选中 */ }
}
$("copy-btn").addEventListener("click", copyCode);

async function sendFeedback(result) {
  if (!claimToken) return;
  $("fb-success").disabled = $("fb-invalid").disabled = true;
  try {
    const data = await api("/api/feedback", {
      method: "POST",
      body: JSON.stringify({ token: claimToken, result }),
    });
    setMsg("claim-msg", data.message, true);
    loadStats();
  } catch (e) {
    setMsg("claim-msg", e.message, false);
    $("fb-success").disabled = $("fb-invalid").disabled = false;
  }
}
$("fb-success").addEventListener("click", () => sendFeedback("success"));
$("fb-invalid").addEventListener("click", () => sendFeedback("invalid"));

$("submit-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $("submit-input").value.trim();
  if (!input) return;
  try {
    const data = await api("/api/codes", {
      method: "POST",
      body: JSON.stringify({ code: input, website: $("submit-honeypot").value }),
    });
    setMsg("submit-msg", data.message, true);
    $("submit-input").value = "";
    loadStats();
  } catch (err) {
    setMsg("submit-msg", err.message, false);
  }
});

loadStats();
