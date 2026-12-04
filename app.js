// UI: take / pick photos, run the model, show the DSS result. Everything runs on the phone.
const $ = (id) => document.getElementById(id);
const pct = (p) => Math.round(p * 100) + "%";
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmt = (v) => (Math.abs(v) < 0.05 ? "0" : v.toFixed(1));
const SHORT = { Sell: "بيع", Discount: "خصم", Process: "تصنيع", Discard: "رمي" };
const SERIES = { Sell: "var(--series-1)", Discount: "var(--series-2)", Process: "var(--series-3)", Discard: "var(--series-4)" };
const KB_COLS = [["price", "سعر البيع"], ["discount_pct", "الخصم %"], ["process_pct", "التصنيع %"], ["penalty", "خسارة البايظ"], ["disposal", "الرمي"]];
const INPUT_NAME = { price: "سعر البيع", penalty: "خسارة بيع البايظ", discount_pct: "الخصم %", process_pct: "قيمة التصنيع %" };

// ---------------- settings (saved on the phone) ----------------
const state = { results: [], sel: 0, override: {} };
function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem("fruit-dss-settings") || "null");
    if (s && s.kb) return s;
  } catch (e) { /* ignore */ }
  return { ...DEFAULTS, kb: JSON.parse(JSON.stringify(DEFAULT_KB)) };
}
let S = loadSettings();
const saveSettings = () => localStorage.setItem("fruit-dss-settings", JSON.stringify(S));

function initSettings() {
  $("t-good").value = S.t_good; $("t-bad").value = S.t_bad; $("t-fruit").value = S.t_fruit;
  const upd = () => {
    const g = +$("t-good").value, b = +$("t-bad").value;
    $("tg-out").textContent = g.toFixed(2); $("tb-out").textContent = b.toFixed(2);
    $("tf-out").textContent = pct(+$("t-fruit").value);
    const ok = g < b;
    $("t-err").hidden = ok;
    if (ok) { S.t_good = g; S.t_bad = b; }
    S.t_fruit = +$("t-fruit").value;
    saveSettings(); redecide();
  };
  for (const id of ["t-good", "t-bad", "t-fruit"]) $(id).addEventListener("input", upd);
  let h = "<tr><th>الفاكهة</th>" + KB_COLS.map(([, n]) => `<th>${n}</th>`).join("") + "</tr>";
  for (const f of FRUITS) {
    h += `<tr><td>${S.kb[f].name}</td>` + KB_COLS.map(([c]) =>
      `<td><input type="number" lang="en" inputmode="decimal" min="0" data-f="${f}" data-c="${c}" value="${S.kb[f][c]}"></td>`).join("") + "</tr>";
  }
  $("kb-table").innerHTML = h;
  $("kb-table").addEventListener("input", (e) => {
    const t = e.target; const v = parseFloat(t.value);
    if (t.dataset.f && isFinite(v) && v >= 0) { S.kb[t.dataset.f][t.dataset.c] = v; saveSettings(); render(); }
  });
  $("reset").addEventListener("click", () => {
    localStorage.removeItem("fruit-dss-settings"); S = loadSettings(); initSettings(); redecide();
  });
  upd();
}

// ---------------- photos ----------------
async function handleFiles(files) {
  files = Array.from(files || []).filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic)$/i.test(f.name));
  if (!files.length) return;
  $("model-status").textContent = "الموديل بيفحص…";
  try { await modelReady; } catch (e) { return; }
  const fresh = [];
  for (const file of files) {
    try {
      const img = await fileToImage(file);
      const { probs, view } = await predict(img);
      const url = URL.createObjectURL(file);
      fresh.push({ name: file.name || "photo.jpg", url, view, probs });
    } catch (e) {
      console.error(e);
      alert("مش قادر أفتح الصورة دي: " + (file.name || "") + "\n(لو آيفون وصيغة HEIC، جرّب تصوّر من الزرار اللي فوق)");
    }
  }
  if (!fresh.length) { $("model-status").textContent = "✅ الموديل جاهز."; return; }
  state.results.push(...fresh);
  state.sel = state.results.length - 1;
  $("model-status").textContent = "✅ الموديل جاهز. صوّر فاكهة تانية أو اختار صور.";
  redecide();
  $("result").scrollIntoView({ behavior: "smooth", block: "start" });
}

function redecide() {
  for (const r of state.results) r.dec = decide(r.probs, S.t_good, S.t_bad, S.t_fruit, S.kb);
  render();
}

const label = (c) => { const [f, q] = c.split("_"); return `${S.kb[f].name} ${q === "good" ? "سليم" : "بايظ"}`; };

// ---------------- render ----------------
function render() {
  if (!state.results.length) return;
  renderLot();
  const r = state.results[state.sel], d = r.dec;
  const fruit = state.override[state.sel] || d.fruit;
  const pKey = "p" + state.sel;
  const p = state.override[pKey] != null ? state.override[pKey] : Math.round(d.p_bad * 100) / 100;
  const pay = defaultPayoff(S.kb[fruit]);
  const pa = payoffAnalysis(p, pay);
  const sens = sensitivity(p, S.kb[fruit]);
  const be = breakeven(pay);

  let h = `<div class="card"><h2>النتيجة</h2>
    <div class="photo-row">
      <figure><img src="${r.url}" alt=""><figcaption>صورتك</figcaption></figure>
      <figure id="view-slot"><figcaption>الصورة زي ما الموديل شايفها</figcaption></figure>
    </div>
    <div class="banner ${d.status}">${STATUS_ICON[d.status]} <b>التوصية: ${STATUS_NAME[d.status]}</b><br>${d.message}</div>
    <div class="metrics">
      <div class="metric"><div class="k">الفاكهة</div><div class="v">${S.kb[d.fruit].name}</div><div class="d">متأكد ${pct(d.p_fruit)}</div></div>
      <div class="metric"><div class="k">احتمال إنها بايظة</div><div class="v">${pct(d.p_bad)}</div></div>
      <div class="metric"><div class="k">أعلى تخمين</div><div class="v" style="font-size:1rem">${label(d.top_class)}</div><div class="d">${pct(d.p_top)}</div></div>
    </div>
    ${d.warnings.map((w) => `<div class="warn">⚠️ ${esc(w)}</div>`).join("")}
    <details class="inner"><summary>كل الاحتمالات (الـ 12 نوع)</summary><div class="bars">
      ${Object.entries(r.probs).map(([c, v]) => `<div class="row"><span>${label(c)}</span><div class="track"><div class="fill" style="width:${(v * 100).toFixed(1)}%"></div></div><span class="num">${(v * 100).toFixed(1)}%</span></div>`).join("")}
    </div><p class="hint">دي نسبة تأكد الموديل من كل نوع. خلي بالك: على صور مختلفة عن صور التدريب ممكن يبقى واثق وهو غلطان (في اختبارنا، 6 من 29 إجابة كان متأكد منها 90% أو أكتر طلعوا غلط).</p></details>
  </div>

  <div class="card"><h2>📊 تحليل القرار بالفلوس</h2>
    <p class="hint">هنا بنحسب كل قرار ممكن يكسّبك أو يخسّرك كام جنيه في الكيلو، حسب احتمال إن الفاكهة بايظة.</p>
    <label>نوع الفاكهة (صحّحه لو الموديل غلط)</label>
    <select id="fruit-sel">${FRUITS.map((f) => `<option value="${f}" ${f === fruit ? "selected" : ""}>${S.kb[f].name}</option>`).join("")}</select>
    <label style="display:block;margin-top:10px">احتمال إنها بايظة اللي هنحسب بيه: <b>${p.toFixed(2)}</b> (جاي من الموديل، وتقدر تحركه وتجرّب)</label>
    <input type="range" id="p-sel" min="0" max="1" step="0.01" value="${p}">
    <div class="table-wrap"><table>
      <tr><th>القرار</th><th class="n">لو سليمة</th><th class="n">لو بايظة</th><th class="n">المكسب المتوقع</th><th class="n">أسوأ حالة</th><th class="n">أكبر ندم</th></tr>
      ${pa.table.map((t) => `<tr class="${t.action === pa.EV ? "best" : ""}"><td>${ACTION_NAME[t.action]}</td><td class="n">${fmt(t.good)}</td><td class="n">${fmt(t.bad)}</td><td class="n">${fmt(t.EV)}</td><td class="n">${fmt(t.worst)}</td><td class="n">${fmt(t.max_regret)}</td></tr>`).join("")}
    </table></div>
    <ul class="methods">
      <li><b>المكسب المتوقع (EV):</b> بيحسب متوسط المكسب حسب الاحتمال ← <b>${ACTION_NAME[pa.EV]}</b></li>
      <li><b>المتشائم (Maximin):</b> بيختار القرار اللي أسوأ حاجة فيه هي الأحسن ← <b>${ACTION_NAME[pa.Maximin]}</b></li>
      <li><b>أقل ندم (Minimax regret):</b> بيختار القرار اللي لو طلع غلط هتندم عليه أقل ← <b>${ACTION_NAME[pa.Minimax_regret]}</b></li>
    </ul>
    <p class="hint">الأرقام بالجنيه للكيلو. «لو سليمة» و«لو بايظة» = هتكسب أو تخسر كام لو الفاكهة طلعت فعلاً كده. الأرقام جاية من جدول الأسعار في الإعدادات، وهي افتراضية.</p>
    ${pa.EV !== "Discard" && d.status === "REJECT" ? `<div class="warn">الحساب بالفلوس بيقول ${ACTION_NAME[pa.EV]}، بس قاعدة الأمان هي اللي بتكسب: الفاكهة اللي غالباً بايظة متتباعش ومتتصنّعش من غير ما حد يتأكد بعينه.</div>` : ""}
    <h3>المكسب المتوقع عند كل احتمال (جنيه/كيلو)</h3>
    <div class="chart" id="chart"></div>
    <p class="hint">أحسن قرار حسب الاحتمال: ${be.map(([a, lo, hi]) => `${ACTION_NAME[a]} من ${lo.toFixed(2)} لـ ${hi.toFixed(2)}`).join(" · ")}</p>
  </div>

  <div class="card"><h2>🔄 لو غيّرت الحدود، النتيجة هتبقى إيه؟</h2>
    <div class="table-wrap"><table><tr><th class="n">حد البيع</th><th class="n">حد الرمي</th><th>النتيجة</th></tr>
      ${whatIf(r.probs).map((w) => `<tr><td class="n">${w.t_good.toFixed(2)}</td><td class="n">${w.t_bad.toFixed(2)}</td><td>${STATUS_ICON[w.status]} ${STATUS_NAME[w.status]}</td></tr>`).join("")}
    </table></div>
    <p class="hint">كل سطر بيوريك القرار كان هيبقى إيه لو حطيت حدود مختلفة في الإعدادات.</p>
    <h2 style="margin-top:14px">💱 لو الأسعار اتغيرت 20%، القرار هيتغير؟</h2>
    <div class="table-wrap"><table><tr><th>اللي اتغير</th><th class="n">التغيير</th><th>أحسن قرار</th><th>اتغير؟</th></tr>
      ${sens.map((x) => `<tr><td>${INPUT_NAME[x.input]}</td><td class="n">${x.change}</td><td>${ACTION_NAME[x.EV_choice]}</td><td>${x.changed ? "⚠️ آه" : "لأ"}</td></tr>`).join("")}
    </table></div>
    <p class="hint">${sens.some((x) => x.changed) ? "⚠️ القرار بيتغير لو الأسعار اتغيرت، فخلي بالك من الأسعار اللي انت حاطها." : "✅ القرار ثابت حتى لو الأسعار اتغيرت."}</p>
  </div>`;
  $("result").innerHTML = h;
  $("result").hidden = false;
  const v = r.view; v.style.width = "100%"; v.style.borderRadius = "10px";
  $("view-slot").prepend(v);
  $("fruit-sel").addEventListener("change", (e) => { state.override[state.sel] = e.target.value; render(); });
  $("p-sel").addEventListener("input", (e) => { state.override[pKey] = +e.target.value; render(); });
  drawChart($("chart"), pay, p);
}

function renderLot() {
  const el = $("lot");
  if (state.results.length < 2) { el.hidden = true; return; }
  const L = lotSummary(state.results.map((r) => r.dec));
  el.hidden = false;
  el.innerHTML = `<h2>ملخص الـ ${L.n} صور</h2>
    <div class="metrics" style="grid-template-columns:repeat(3,1fr)">
      <div class="metric"><div class="k">🟢 بيع</div><div class="v">${L.SELL}</div></div>
      <div class="metric"><div class="k">🟡 افحص بإيدك</div><div class="v">${L.CHECK}</div></div>
      <div class="metric"><div class="k">🔴 ارمي</div><div class="v">${L.REJECT}</div></div>
    </div>
    <p>${L.advice}</p>
    <div class="lot-grid">${state.results.map((r, i) => `<button class="thumb ${i === state.sel ? "sel" : ""}" data-i="${i}">
      <img src="${r.url}" alt=""><div>${STATUS_ICON[r.dec.status]} ${S.kb[r.dec.fruit].name}</div></button>`).join("")}</div>
    <p class="hint">دوس على أي صورة عشان تشوف تفاصيلها.</p>
    <button class="btn small" id="csv">⬇️ نزّل النتايج (Excel/CSV)</button>
    <button class="btn small" id="clear">🗑️ امسح الصور</button>`;
  el.querySelectorAll(".thumb").forEach((b) => b.addEventListener("click", () => { state.sel = +b.dataset.i; render(); }));
  $("clear").addEventListener("click", () => {
    state.results.forEach((r) => URL.revokeObjectURL(r.url));
    state.results = []; state.sel = 0; state.override = {};
    el.hidden = true; $("result").hidden = true;
  });
  $("csv").addEventListener("click", downloadCsv);
}

function downloadCsv() {
  const rows = [["photo", "fruit", "fruit_conf", "p_rotten", "top_class", "recommendation"]];
  for (const r of state.results) rows.push([r.name, r.dec.fruit, r.dec.p_fruit.toFixed(3), r.dec.p_bad.toFixed(3), r.dec.top_class, r.dec.status]);
  const csv = "﻿" + rows.map((x) => x.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = "fruit_results.csv";
  a.click();
}

// ---------------- EV chart (SVG line chart, 4 series, crosshair tooltip) ----------------
function drawChart(el, pay, pNow) {
  const W = 340, H = 210, m = { l: 34, r: 52, t: 10, b: 30 };
  const curve = evCurve(pay, 101);
  const acts = Object.keys(pay);
  const vals = curve.flatMap((row) => acts.map((a) => row[a]));
  let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
  const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
  const x = (p) => m.l + p * (W - m.l - m.r);
  const y = (v) => m.t + (hi - v) / (hi - lo) * (H - m.t - m.b);
  const step = niceStep((hi - lo) / 4);
  let g = "";
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
    g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)" stroke-width="1"/>
      <text x="${m.l - 4}" y="${y(v) + 3}" font-size="9" text-anchor="end" fill="var(--text-secondary)">${Math.round(v)}</text>`;
  }
  g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(0)}" y2="${y(0)}" stroke="var(--text-secondary)" stroke-width="1"/>`;
  for (const t of [0, 0.25, 0.5, 0.75, 1])
    g += `<text x="${x(t)}" y="${H - m.b + 13}" font-size="9" text-anchor="middle" fill="var(--text-secondary)">${t}</text>`;
  g += `<text x="${(m.l + W - m.r) / 2}" y="${H - 3}" font-size="10" text-anchor="middle" fill="var(--text-secondary)">احتمال إنها بايظة</text>`;
  // lines
  for (const a of acts) {
    const d = curve.map((row, i) => `${i ? "L" : "M"}${x(row.p_bad).toFixed(1)},${y(row[a]).toFixed(1)}`).join("");
    g += `<path d="${d}" fill="none" stroke="${SERIES[a]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  }
  // direct labels at the right end, nudged apart so they never overlap
  const ends = acts.map((a) => ({ a, y: y(curve[curve.length - 1][a]) })).sort((p, q) => p.y - q.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 12) ends[i].y = ends[i - 1].y + 12;
  for (const e of ends)
    g += `<text x="${W - m.r + 6}" y="${e.y + 3}" font-size="10" fill="var(--text-primary)" text-anchor="start">${SHORT[e.a]}</text>`;
  // current p marker
  g += `<line x1="${x(pNow)}" x2="${x(pNow)}" y1="${m.t}" y2="${H - m.b}" stroke="var(--text-primary)" stroke-width="1" stroke-dasharray="3 3"/>
    <text x="${x(pNow)}" y="${m.t + 8}" font-size="9" text-anchor="${pNow > 0.7 ? "end" : "start"}" dx="${pNow > 0.7 ? -3 : 3}" fill="var(--text-primary)">صورتك</text>`;
  g += `<g id="hover" visibility="hidden"><line id="hx" y1="${m.t}" y2="${H - m.b}" stroke="var(--text-secondary)" stroke-width="1"/>
    ${acts.map((a) => `<circle id="hc-${a}" r="4" fill="${SERIES[a]}" stroke="var(--surface-1)" stroke-width="2"/>`).join("")}</g>
    <rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" fill="transparent" id="hit"/>`;
  el.innerHTML = `<div class="legend">${acts.map((a) => `<span><i style="background:${SERIES[a]}"></i>${ACTION_NAME[a]}</span>`).join("")}</div>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="المكسب المتوقع لكل قرار حسب احتمال إن الفاكهة بايظة">${g}</svg><div class="tip" hidden></div>`;
  const svg = el.querySelector("svg"), tip = el.querySelector(".tip"), hov = svg.querySelector("#hover");
  const move = (ev) => {
    const r = svg.getBoundingClientRect();
    const sx = (ev.clientX - r.left) / r.width * W;
    const p = Math.min(1, Math.max(0, (sx - m.l) / (W - m.l - m.r)));
    const row = curve[Math.round(p * 100)];
    hov.setAttribute("visibility", "visible");
    svg.querySelector("#hx").setAttribute("x1", x(row.p_bad)); svg.querySelector("#hx").setAttribute("x2", x(row.p_bad));
    for (const a of acts) { const c = svg.querySelector("#hc-" + a); c.setAttribute("cx", x(row.p_bad)); c.setAttribute("cy", y(row[a])); }
    tip.hidden = false;
    tip.innerHTML = `<b>احتمال البوظان ${row.p_bad.toFixed(2)}</b><br>` +
      acts.slice().sort((p, q) => row[q] - row[p]).map((a) => `<i style="background:${SERIES[a]}"></i>${ACTION_NAME[a]}: <span class="num">${fmt(row[a])}</span>`).join("<br>");
    const px = x(row.p_bad) / W * r.width;
    tip.style.top = "30px";
    tip.style.left = (px > r.width / 2 ? px - tip.offsetWidth - 10 : px + 10) + "px";
  };
  const leave = () => { hov.setAttribute("visibility", "hidden"); tip.hidden = true; };
  const hit = svg.querySelector("#hit");
  hit.addEventListener("pointermove", move);
  hit.addEventListener("pointerdown", move);
  hit.addEventListener("pointerleave", leave);
}

function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / p;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p;
}

// ---------------- start ----------------
initSettings();
$("cam").addEventListener("change", (e) => { handleFiles(e.target.files); e.target.value = ""; });
$("gallery").addEventListener("change", (e) => { handleFiles(e.target.files); e.target.value = ""; });
const modelReady = loadModel((f) => { $("model-bar").style.width = (f * 100).toFixed(0) + "%"; })
  .then(() => { $("model-status").textContent = "✅ الموديل جاهز. صوّر فاكهة أو اختار صور."; $("model-bar").parentElement.hidden = true; })
  .catch((e) => {
    console.error(e);
    $("model-status").innerHTML = "❌ الموديل محمّلش. اتأكد إن النت شغال وافتح الصفحة تاني.";
    throw e;
  });
