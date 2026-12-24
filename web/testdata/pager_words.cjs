// 짧은 낱말을 지키는 표(table[data-words] — mdoc/tablewords.go)의 넘침 확인을 실제 paginate 로 돌린다(pager_words_test.go). 인자: pager.js 경로.
// 레이아웃 대역: 쪽 본문은 너비 W·높이 H, 블록은 위 끝 0 부터 쌓는다(여백 없음). 표는 표시(data-words)가 있는 동안 너비 data-kept·행 높이 data-kh,
// 없으면 너비 W·행 높이 data-h 다. 지키는 동안 자리 때문에 푼 칸(data-word-break="room")이 되살아나 있으면 data-all·data-ah 를, 줄바꿈 금지
// (data-word-nowrap)가 떨어져 있으면 너비 data-free 를 쓴다(값이 있을 때). 본문에 들어 있지 않으면 너비·높이가 0 이다. 실제 글꼴의 너비는 흉내 내지 않는다 — 실제 배치는 브라우저로 본다.
"use strict";
const fs = require("fs");
const vm = require("vm");

const W = 400, H = 200;
class Text {
  constructor(t) { this.nodeType = 3; this.data = t; this.parentNode = null; }
  get textContent() { return this.data; }
  set textContent(t) { this.data = t; }
  cloneNode() { return new Text(this.data); }
}
function parseCompound(s) {
  const c = { tag: "", cls: [], attrs: [] };
  const re = /^([a-zA-Z][\w-]*|\*)|\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]/y;
  let i = 0;
  while (i < s.length) {
    re.lastIndex = i;
    const m = re.exec(s);
    if (!m || m.index !== i) return null; // 모르는 선택자 — 이 대역의 흐름에는 해당 요소가 없다(빈 목록)
    if (m[1]) c.tag = m[1] === "*" ? "" : m[1].toUpperCase();
    else if (m[2]) c.cls.push(m[2]);
    else c.attrs.push([m[3], m[4]]);
    i = re.lastIndex;
  }
  return c;
}
function matchCompound(e, c) {
  if (!e || e.nodeType !== 1 || !c) return false;
  if (c.tag && e.tagName !== c.tag) return false;
  for (const k of c.cls) if (!e.classList.contains(k)) return false;
  for (const [a, v] of c.attrs) { const g = e.getAttribute(a); if (g === null || (v !== undefined && g !== v)) return false; }
  return true;
}
// 선택자: 쉼표 목록, 「A > B」「:scope > B」「A B」 와 단순 선택자 겹침
function matchSel(e, sel, scope) {
  const parts = sel.trim().replace(/\s*>\s*/g, " > ").split(/\s+/);
  const last = parseCompound(parts[parts.length - 1]);
  if (!matchCompound(e, last)) return false;
  if (parts.length === 1) return true;
  const comb = parts[parts.length - 2], up = parts[parts.length - 3];
  if (comb === ">") return up === ":scope" ? e.parentNode === scope : matchCompound(e.parentNode, parseCompound(up));
  const anc = parseCompound(comb);
  for (let n = e.parentNode; n; n = n.parentNode) if (matchCompound(n, anc)) return true;
  return false;
}
class Elem {
  constructor(tag) {
    this.nodeType = 1; this.tagName = tag.toUpperCase(); this.attrs = {}; this.childNodes = []; this.classes = new Set(); this.parentNode = null;
    this.props = new Map(); const self = this;
    this.style = { setProperty: (k, v) => self.props.set(k, String(v)), getPropertyValue: k => self.props.get(k) || "", removeProperty: k => self.props.delete(k) };
    this.dataset = new Proxy({}, { get: (_, k) => self.getAttribute("data-" + String(k)) ?? undefined, set: (_, k, v) => { self.setAttribute("data-" + String(k), v); return true; } });
  }
  get localName() { return this.tagName.toLowerCase(); }
  get className() { return [...this.classes].join(" "); }
  set className(v) { this.classes = new Set(String(v).split(" ").filter(Boolean)); }
  get classList() { const s = this.classes; return { contains: c => s.has(c), add: (...c) => c.forEach(x => s.add(x)), remove: (...c) => c.forEach(x => s.delete(x)) }; }
  get children() { return this.childNodes.filter(c => c.nodeType === 1); }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get lastElementChild() { const c = this.children; return c[c.length - 1] || null; }
  get firstElementChild() { return this.children[0] || null; }
  get parentElement() { return this.parentNode; }
  sib(d) { if (!this.parentNode) return null; const s = this.parentNode.children; return s[s.indexOf(this) + d] || null; }
  get previousElementSibling() { return this.sib(-1); }
  get nextElementSibling() { return this.sib(1); }
  get textContent() { return this.childNodes.map(c => c.textContent).join(""); }
  set textContent(t) { this.childNodes.forEach(c => { c.parentNode = null; }); this.childNodes = []; if (t) this.appendChild(new Text(t)); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  hasAttribute(k) { return k in this.attrs; }
  appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); this.childNodes.push(c); c.parentNode = this; return c; }
  append(...xs) { for (const x of xs) this.appendChild(typeof x === "string" ? new Text(x) : x); }
  removeChild(c) { const i = this.childNodes.indexOf(c); if (i < 0) throw new Error("removeChild: 자식 아님"); this.childNodes.splice(i, 1); c.parentNode = null; return c; }
  insertBefore(n, ref) { if (n.parentNode) n.parentNode.removeChild(n); const i = ref ? this.childNodes.indexOf(ref) : -1; this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, n); n.parentNode = this; return n; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  cloneNode(deep) {
    const c = new Elem(this.tagName); c.attrs = { ...this.attrs }; c.classes = new Set(this.classes); c.props = new Map(this.props);
    if (deep) for (const x of this.childNodes) c.appendChild(x.cloneNode(true));
    return c;
  }
  matches(sel) { return sel.split(",").some(s => matchSel(this, s, null)); }
  closest(sel) { for (let e = this; e && e.nodeType === 1; e = e.parentNode) if (e.matches(sel)) return e; return null; }
  querySelectorAll(sel) {
    const out = [], list = sel.split(",");
    const walk = n => { for (const c of n.children) { if (list.some(s => matchSel(c, s, this))) out.push(c); walk(c); } };
    walk(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  get tBodies() { return this.children.filter(c => c.tagName === "TBODY"); }
  get tHead() { return this.children.find(c => c.tagName === "THEAD") || null; }
  get rows() { return this.children.filter(c => c.tagName === "TR"); }
  get clientHeight() { return this.classes.has("page-body") ? H : heightOf(this); }
  get clientWidth() { return W; }
  get offsetWidth() { return !this.closest(".page-body") ? 0 : this.tagName === "TABLE" && this.hasAttribute("data-words") ? Number(this.getAttribute(keptBy(this))) : W; }
  get offsetHeight() { return this.closest(".page-body") ? heightOf(this) : 0; }
  getBoundingClientRect() { const top = topOf(this), h = heightOf(this); return { top, bottom: top + h, height: h, width: W }; }
}
// keptBy 는 표시가 있는 표의 너비를 고르는 속성이다
function keptBy(t) {
  if (t.hasAttribute("data-all") && !t.querySelector('[data-word-break="room"]')) return "data-all";
  return t.hasAttribute("data-free") && !t.querySelector("[data-word-nowrap]") ? "data-free" : "data-kept";
}
function heightOf(el) {
  if (el.classes.has("page-body")) return H;
  const kept = el.tagName === "TR" && el.closest("table[data-words]");
  if (kept && el.hasAttribute("data-ah") && keptBy(kept) === "data-all") return Number(el.getAttribute("data-ah"));
  if (el.tagName === "TR" && el.closest("table[data-words]") && el.hasAttribute("data-kh")) return Number(el.getAttribute("data-kh"));
  if (el.hasAttribute("data-h")) return Number(el.getAttribute("data-h"));
  return el.children.reduce((a, c) => a + heightOf(c), 0);
}
function topOf(el) {
  const p = el.parentNode;
  if (!p || el.classes.has("page-body")) return 0;
  let t = p.classes.has("page-body") ? 0 : topOf(p);
  for (const s of p.children) { if (s === el) break; t += heightOf(s); }
  return t;
}

const ctx = { console, performance: { now: () => 0 }, CSS: { escape: s => s }, document: { createElement: t => new Elem(t), createTextNode: t => new Text(t) },
  getComputedStyle: () => ({ lineHeight: "20", fontSize: "8", marginTop: "0", marginBottom: "0", paddingLeft: "0", paddingRight: "0", paddingTop: "0", paddingBottom: "0", borderTopWidth: "0", borderBottomWidth: "0", display: "block" }) };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(process.argv[2], "utf8"), ctx);
const P = ctx.window.ItdaPager;

let cases = 0, failed = 0;
function ok(name, cond, detail) { cases++; if (!cond) { failed++; console.log("실패 " + name + " — " + JSON.stringify(detail)); } else console.log("통과 " + name); }

// 표 하나: words 는 data-words(빈 값이면 표시 없음), kept 는 표시가 있을 때의 너비, rows 는 본문 행 높이 목록([표시 없음, 표시 있음] 이나 수)
function table(id, words, kept, rows) {
  const t = new Elem("table"); t.setAttribute("data-id", id); t.setAttribute("data-kept", kept);
  if (words) t.setAttribute("data-words", words);
  const row = (h, cell) => { const tr = new Elem("tr"), [a, b] = Array.isArray(h) ? h : [h, h]; tr.setAttribute("data-h", a); tr.setAttribute("data-kh", b); const c = new Elem(cell); c.textContent = id; tr.appendChild(c); return tr; };
  const head = new Elem("thead"), body = new Elem("tbody");
  head.appendChild(row(20, "th")); for (const h of rows) body.appendChild(row(h, "td"));
  t.append(head, body);
  return t;
}
const P0 = (id, h) => { const e = new Elem("p"); e.setAttribute("data-h", h); e.setAttribute("data-id", id); return e; };
const inBox = t => { const d = new Elem("div"); d.setAttribute("data-id", "box"); d.appendChild(t); return d; };
// run 은 쪽마다 [이름표(표면 =표시)] 목록을 돌려준다
function run(...blocks) {
  const flow = new Elem("div"); for (const b of blocks) flow.appendChild(b);
  const target = new Elem("div");
  P.paginate(flow, target, {});
  const name = x => x.getAttribute("data-id") + (x.tagName === "TABLE" ? "=" + (x.getAttribute("data-words") || "") : "");
  return target.children.map(pg => pg.querySelector(".page-body").children.map(x => x.getAttribute("data-id") === "box" ? "box(" + x.children.map(name) + ")" : name(x)));
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

{
  const r = run(P0("가", 20), table("들어감", "m", W, [20]), P0("나", 20), table("넘침", "l", W + 30, [20]), table("표시 없음", "", W, [20]), P0("다", 20));
  ok("넘치는 표만 표시를 떼고 차례는 그대로", same(r, [["가", "들어감=m", "나", "넘침=", "표시 없음=", "다"]]), r);
}
{
  const r = run(table("반올림", "s", W + 0.4, [20]), table("1px", "s", W + 1, [20]));
  ok("0.5px 까지는 봐준다", same(r, [["반올림=s", "1px="]]), r);
}
{
  const r = run(inBox(table("안쪽", "m", W + 30, [20])), inBox(table("안쪽 2", "m", W, [20])));
  ok("상자·다단 안의 표도 잰다", same(r, [["box(안쪽=)", "box(안쪽 2=m)"]]), r);
}
{
  // 머리 20 + 행 190 > 200 — 지키면 한 쪽보다 높은 행이 되는 표는 푼다. 180 은 들어간다
  const r = run(table("높은 행", "l", W, [[100, 190]]));
  ok("지켜서 행이 한 쪽을 넘는 표는 푼다", same(r, [["높은 행="]]), r);
  const f = run(table("딱 한 쪽", "l", W, [[100, 180]]));
  ok("한 쪽에 들어가는 행은 지킨다", same(f, [["딱 한 쪽=l"]]), f);
}
{
  const r = run(table("긴 표", "m", W, [80, 80, 80, 80]));
  ok("쪽을 넘는 표는 조각마다 표시가 남는다", same(r, [["긴 표=m"], ["긴 표=m"]]), r);
}
// words 는 자리 때문에 푼 칸과 줄바꿈 금지 칸이 하나씩 든 표다: all 은 푼 칸까지 지킨 너비(ah 는 그때의 행 높이), kept 는 어림대로, free 는 줄바꿈 금지를 뗀 너비
function words(id, { all, ah, kept, free }) {
  const t = table(id, "l", kept, [40]);
  if (all) {
    t.setAttribute("data-all", all);
    const c = new Elem("td"); c.setAttribute("data-word-break", "room"); t.tBodies[0].rows[0].appendChild(c);
    if (ah) t.tBodies[0].rows[0].setAttribute("data-ah", ah);
  }
  if (free) {
    t.setAttribute("data-free", free);
    const c = new Elem("td"); c.setAttribute("data-word-nowrap", ""); t.tBodies[0].rows[0].appendChild(c);
  }
  const long = new Elem("td"); long.setAttribute("data-word-break", ""); t.tBodies[0].rows[0].appendChild(long);
  return t;
}
// state 는 쪽을 나눈 뒤 표마다 [data-words, 푼 채인 칸이 있나, 줄바꿈 금지가 남았나, 긴 낱말 칸의 표시가 그대로인가] 다
function state(...ts) {
  run(...ts);
  return ts.map(t => [t.getAttribute("data-words"), !!t.querySelector('[data-word-break="room"]'), !!t.querySelector("[data-word-nowrap]"), !!t.querySelector('[data-word-break=""]')]);
}
{
  const r = state(words("자리 있음", { all: W, kept: W, free: W }), words("되살리면 넘침", { all: W + 9, kept: W, free: W }));
  ok("자리 때문에 푼 칸은 자리가 있으면 지키고 넘치면 어림대로", same(r, [["l", false, true, true], ["l", true, true, true]]), r);
}
{
  // 머리 20 을 뺀 180 의 0.4 = 72 — 되살려 행이 그보다 높아지면 글 열이 너무 좁아진 것이라 어림대로 둔다
  const tall = words("어림대로도 높음", { all: W, ah: 160, kept: W });
  tall.tBodies[0].rows[0].setAttribute("data-kh", 150); // 어림대로 둘 때의 행은 한 쪽 안이면 된다
  const r = state(words("72", { all: W, ah: 72, kept: W }), words("73", { all: W, ah: 73, kept: W }), tall);
  ok("되살려 행이 쪽의 0.4 를 넘으면 어림대로", same(r, [["l", false, false, true], ["l", true, false, true], ["l", true, false, true]]), r);
}
{
  const r = state(words("금지를 떼면 들어감", { kept: W + 9, free: W }), words("둘 다", { all: W + 20, kept: W + 9, free: W }), words("그래도 넘침", { all: W + 20, kept: W + 9, free: W + 5 }));
  ok("넘치면 줄바꿈 금지를 떼고, 그래도 넘치면 표시를 뗀다", same(r, [["l", false, false, true], ["l", true, false, true], [null, true, false, true]]), r);
}
console.log("WORDS DONE cases=" + cases + " failed=" + failed);
process.exitCode = failed ? 1 : 0;
