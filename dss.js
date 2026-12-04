// Decision-support logic: a JavaScript copy of app/dss.py (same rules, same numbers).
const FRUITS = ["apple", "banana", "guava", "lime", "orange", "pomegranate"];
const ACTIONS = ["Sell", "Discount", "Process", "Discard"];
const DEFAULTS = { t_good: 0.20, t_bad: 0.60, t_fruit: 0.60 };
const DISCOUNT_BAD_SHARE = 0.5;  // assumption: a rotten fruit sold at a discount costs half the full penalty
const PROCESS_BAD_SHARE = 0.25;  // assumption: the processing line sorts out most rotten fruit

// Prices: EGP per kg, EXAMPLE ASSUMPTIONS (editable in the settings). Known issues come from the external test.
const DEFAULT_KB = {
  apple: { name: "تفاح", price: 80, discount_pct: 40, process_pct: 35, penalty: 120, disposal: 1,
    issue: "التفاح البايظ على خلفيات غريبة ساعات بيتقال عليه ليمون بايظ (2 من 6 في الاختبار الخارجي)." },
  banana: { name: "موز", price: 30, discount_pct: 50, process_pct: 40, penalty: 45, disposal: 1,
    issue: "الموز اللي فيه بقع بني ساعات بيتقال عليه سليم (2 من 6 في الاختبار الخارجي). بص على القشرة واتأكد إنه مش طري." },
  guava: { name: "جوافة", price: 30, discount_pct: 40, process_pct: 45, penalty: 45, disposal: 1,
    issue: "الجوافة الخضرا بتتلخبط مع الليمون كتير (4 من 6 اتقال عليها ليمون). اتأكد من النوع بنفسك." },
  lime: { name: "ليمون", price: 40, discount_pct: 40, process_pct: 50, penalty: 60, disposal: 1,
    issue: "الليمون المعفن اتقال عليه سليم (الاتنين اللي في الاختبار الخارجي)، فدوّر على العفن بعينك. وكمان ساعات تفاح أو جوافة أو برتقال بايظ بيتقال عليه ليمون بايظ، فاتأكد من النوع." },
  orange: { name: "برتقال", price: 25, discount_pct: 40, process_pct: 45, penalty: 40, disposal: 1,
    issue: "البرتقال المعفن هو أضعف نوع (الموديل بيكتشف حوالي 73% بس منه). دوّر على بقع العفن بإيدك." },
  pomegranate: { name: "رمان", price: 40, discount_pct: 40, process_pct: 45, penalty: 60, disposal: 1,
    issue: "صور الرمان في الاختبار الخارجي قليلة (6 بس)، فدقته الحقيقية مش مؤكدة." },
};

const STATUS_TEXT = {
  SELL: "شكلها سليمة. الاقتراح: بيعها بالسعر الكامل. بص عليها بصة سريعة برضه، الموديل مش ضمان 100%.",
  CHECK: "الموديل مش متأكد. افحصها بإيدك: لو فيها عيوب بسيطة بس ← بيعها بخصم أو استخدمها في التصنيع (عصير). لو فيها عفن أو طراوة أو بوظان ← ارميها.",
  REJECT: "شكلها بايظة. الاقتراح: شيلها من البيع وارميها. متبيعش ومتعصرش فاكهة معفنة. لازم حد يتأكد بعينه.",
};
const STATUS_NAME = { SELL: "بيع", CHECK: "افحص بإيدك", REJECT: "ارمي" };
const STATUS_ICON = { SELL: "🟢", CHECK: "🟡", REJECT: "🔴" };
const ACTION_NAME = { Sell: "بيع بالسعر الكامل", Discount: "بيع بخصم", Process: "تصنيع (عصير/مربى)", Discard: "رمي" };

function summarize(probs) {
  const s = Object.values(probs).reduce((a, b) => a + b, 0);
  if (s < 0.98 || s > 1.02) throw new Error("probabilities must sum to 1");
  const fruitP = {};
  for (const f of FRUITS) fruitP[f] = (probs[f + "_good"] || 0) + (probs[f + "_bad"] || 0);
  const fruit = FRUITS.reduce((a, b) => (fruitP[b] > fruitP[a] ? b : a));
  const top = Object.keys(probs).reduce((a, b) => (probs[b] > probs[a] ? b : a));
  const pBad = Object.entries(probs).filter(([c]) => c.endsWith("_bad")).reduce((a, [, p]) => a + p, 0);
  return { fruit, p_fruit: fruitP[fruit], fruit_probs: fruitP, p_bad: pBad, top_class: top, p_top: probs[top] };
}

function decide(probs, t_good = DEFAULTS.t_good, t_bad = DEFAULTS.t_bad, t_fruit = DEFAULTS.t_fruit, kb = null) {
  if (!(0 <= t_good && t_good < t_bad && t_bad <= 1)) throw new Error("need 0 <= t_good < t_bad <= 1");
  const s = summarize(probs);
  const status = s.p_bad >= t_bad ? "REJECT" : s.p_bad <= t_good ? "SELL" : "CHECK";
  const warnings = [];
  if (s.p_fruit < t_fruit)
    warnings.push(`البرنامج مش متأكد من نوع الفاكهة (متأكد ${Math.round(s.p_fruit * 100)}% بس). اتأكد من النوع بنفسك قبل ما تعتمد على الأسعار.`);
  if (s.p_top < 0.5)
    warnings.push("الموديل مش واثق خالص. اتأكد إن الصورة فيها فاكهة واحدة من الـ 6 أنواع (تفاح، موز، جوافة، ليمون، برتقال، رمان)، قريبة وفي نور كويس.");
  if (kb && kb[s.fruit] && kb[s.fruit].issue) warnings.push("نقطة ضعف معروفة: " + kb[s.fruit].issue);
  return { ...s, status, message: STATUS_TEXT[status], warnings };
}

function whatIf(probs, pairs = [[0.1, 0.5], [0.2, 0.6], [0.3, 0.7], [0.1, 0.9], [0.4, 0.5]]) {
  return pairs.map(([a, b]) => ({ t_good: a, t_bad: b, status: decide(probs, a, b).status }));
}

function defaultPayoff(r) {
  return {
    Sell: { good: r.price, bad: -r.penalty },
    Discount: { good: r.price * (1 - r.discount_pct / 100), bad: -r.penalty * DISCOUNT_BAD_SHARE },
    Process: { good: r.price * r.process_pct / 100, bad: -r.penalty * PROCESS_BAD_SHARE },
    Discard: { good: -r.disposal, bad: -r.disposal },
  };
}

const round2 = (v) => Math.round(v * 100) / 100;  // same as round(x, 2) in dss.py

function payoffAnalysis(pBad, pay) {
  if (!(pBad >= 0 && pBad <= 1)) throw new Error("p_bad must be in [0, 1]");
  const acts = Object.keys(pay);
  const best = { good: Math.max(...acts.map(a => pay[a].good)), bad: Math.max(...acts.map(a => pay[a].bad)) };
  const table = acts.map(a => ({
    action: a, good: pay[a].good, bad: pay[a].bad,
    EV: round2((1 - pBad) * pay[a].good + pBad * pay[a].bad),
    worst: Math.min(pay[a].good, pay[a].bad),
    max_regret: round2(Math.max(best.good - pay[a].good, best.bad - pay[a].bad)),
  }));
  const argmax = (k) => table.reduce((a, b) => (b[k] > a[k] ? b : a)).action;
  const argmin = (k) => table.reduce((a, b) => (b[k] < a[k] ? b : a)).action;
  return { table, EV: argmax("EV"), Maximin: argmax("worst"), Minimax_regret: argmin("max_regret") };
}

function evCurve(pay, steps = 101) {
  const out = [];
  for (let i = 0; i < steps; i++) {
    const p = i / (steps - 1), row = { p_bad: p };
    for (const a of Object.keys(pay)) row[a] = (1 - p) * pay[a].good + p * pay[a].bad;
    out.push(row);
  }
  return out;
}

function breakeven(pay, steps = 1001) {
  const seg = [];
  for (const row of evCurve(pay, steps)) {
    const a = Object.keys(pay).reduce((x, y) => (row[y] > row[x] ? y : x));
    if (seg.length && seg[seg.length - 1][0] === a) seg[seg.length - 1][2] = row.p_bad;
    else seg.push([a, row.p_bad, row.p_bad]);
  }
  return seg;
}

function sensitivity(pBad, row, delta = 0.2) {
  const base = payoffAnalysis(pBad, defaultPayoff(row)).EV;
  const out = [];
  for (const c of ["price", "penalty", "discount_pct", "process_pct"]) {
    for (const sign of [-1, 1]) {
      const r = { ...row, [c]: row[c] * (1 + sign * delta) };
      const best = payoffAnalysis(pBad, defaultPayoff(r)).EV;
      out.push({ input: c, change: (sign > 0 ? "+" : "−") + Math.round(delta * 100) + "%", EV_choice: best, changed: best !== base });
    }
  }
  return out;
}

function lotSummary(results) {
  const n = results.length;
  if (!n) return { n: 0 };
  const cnt = { SELL: 0, CHECK: 0, REJECT: 0 };
  for (const r of results) cnt[r.status]++;
  let advice;
  if (cnt.REJECT / n > 0.3) advice = "فاكهة كتير شكلها بايظ: افرز الدفعة كلها بإيدك قبل ما تبيع أي حاجة.";
  else if (cnt.REJECT || cnt.CHECK) advice = "شيل اللي مكتوب عليه \"ارمي\"، وافحص بإيدك اللي مكتوب عليه \"افحص\"، وبيع الباقي.";
  else advice = "مفيش مشاكل في الصور دي. بص بصة سريعة بإيدك برضه، لأن الصورة بتوري وش واحد بس من الفاكهة.";
  return { n, ...cnt, advice };
}
