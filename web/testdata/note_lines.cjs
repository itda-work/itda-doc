// 장마다의 노트 줄(slides.js build 의 noteLines)과 노트 칸의 발표자 노트 구역(placeNotes 의 speaker)을 본다(note_lines_test.go). 가짜 DOM 위에서 실제
// slides.js·pager.js·incr.js 를 돌린다 — 쪽 나눔도 실제 paginate 다. 레이아웃 대역: 요소 높이는 data-h(없으면 자식 높이의 합), 보이지 않는 .notes 는 0,
// 쪽 본문 높이는 H(100)이고 자식을 위에서부터 쌓는다. 여백·글자 나눔은 흉내 내지 않는다(문단 글은 한 글자라 나뉘지 않는다). 실제 배치는 브라우저로 본다.
// 인자: slides.js·pager.js·incr.js 경로.
"use strict";
const fs = require("fs");
const vm = require("vm");
const [slidesPath, pagerPath, incrPath] = process.argv.slice(2);
let cases = 0, failed = 0;
const eq = (name, got, want) => {
  cases++;
  if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.log("실패 " + name + "\n  나온 값 " + JSON.stringify(got) + "\n  바란 값 " + JSON.stringify(want)); }
};

// ---- 가짜 DOM. 선택자: 쉼표 목록, 조합자(공백·>), :scope, 겹친 단순 선택자(tag·#id·.class·[attr]·[attr="v"]·[attr^="v"]·:not(단순))
const H = 100;
class Text {
  constructor(t) { this.nodeType = 3; this.data = t; this.parentNode = null; }
  get textContent() { return this.data; }
  get outerHTML() { return this.data.replace(/&/g, "&amp;").replace(/</g, "&lt;"); }
  cloneNode() { return new Text(this.data); }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
}
function parseCompound(s) {
  const c = { tag: "", id: "", cls: [], attrs: [], not: [] };
  const re = /^([a-zA-Z][\w-]*|\*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:(\^?)=["']([^"']*)["'])?\]|:not\(([^)]*)\)/y;
  let i = 0;
  while (i < s.length) {
    re.lastIndex = i;
    const m = re.exec(s);
    if (!m) throw new Error("선택자 모름: " + s);
    if (m[1]) c.tag = m[1] === "*" ? "" : m[1].toUpperCase();
    else if (m[2]) c.id = m[2];
    else if (m[3]) c.cls.push(m[3]);
    else if (m[4]) c.attrs.push([m[4], m[5], m[6]]);
    else if (m[7] !== undefined) c.not.push(parseCompound(m[7].trim()));
    i = re.lastIndex;
  }
  return c;
}
function matchCompound(e, c) {
  if (!e || e.nodeType !== 1 || (c.tag && e.tagName !== c.tag) || (c.id && e.id !== c.id)) return false;
  for (const k of c.cls) if (!e.classList.contains(k)) return false;
  for (const [a, op, v] of c.attrs) { const g = e.getAttribute(a); if (g === null || (v !== undefined && (op ? !g.startsWith(v) : g !== v))) return false; }
  return !c.not.some(n => matchCompound(e, n));
}
function parseComplex(s) {
  const out = [];
  let comb = " ";
  for (const t of s.trim().replace(/\s*>\s*/g, " > ").split(/\s+/)) {
    if (t === ">") { comb = ">"; continue; }
    out.push({ c: t === ":scope" ? null : parseCompound(t), comb });
    comb = " ";
  }
  return out;
}
function matchComplex(e, parts, scope, i = parts.length - 1) {
  if (parts[i].c ? !matchCompound(e, parts[i].c) : e !== scope) return false;
  if (!i) return true;
  if (parts[i].comb === ">") return !!e.parentNode && matchComplex(e.parentNode, parts, scope, i - 1);
  for (let n = e.parentNode; n; n = n.parentNode) if (matchComplex(n, parts, scope, i - 1)) return true;
  return false;
}
const lists = s => s.split(",").map(parseComplex);
const kebab = k => "data-" + k.replace(/[A-Z]/g, m => "-" + m.toLowerCase());
const VOID = new Set(["br", "hr", "img", "input"]);
class El {
  constructor(tag) {
    this.nodeType = 1; this.tagName = tag.toUpperCase(); this.childNodes = []; this.parentNode = null; this.attrs = {}; this.hidden = false;
    const cls = () => (this.attrs.class || "").split(/\s+/).filter(Boolean), put = c => { this.attrs.class = c.join(" "); };
    this.classList = { contains: x => cls().includes(x), add: (...a) => put([...new Set([...cls(), ...a])]), remove: (...a) => put(cls().filter(x => !a.includes(x))) };
    this.dataset = new Proxy({}, { get: (_, k) => this.getAttribute(kebab(k)) ?? undefined, set: (_, k, v) => { this.setAttribute(kebab(k), v); return true; } });
    const st = {};
    Object.defineProperties(st, { setProperty: { value: (k, v) => { st[k] = String(v); } }, getPropertyValue: { value: k => st[k] || "" }, removeProperty: { value: k => { delete st[k]; } } });
    this.style = st;
  }
  get localName() { return this.tagName.toLowerCase(); }
  get id() { return this.attrs.id || ""; }
  set id(v) { this.attrs.id = v; }
  get className() { return this.attrs.class || ""; }
  set className(v) { this.attrs.class = v; }
  get children() { return this.childNodes.filter(k => k.nodeType === 1); }
  get parentElement() { return this.parentNode; }
  get offsetParent() { return this.parentNode; }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get lastElementChild() { return this.children.pop() || null; }
  sib(d) { const l = this.parentNode ? this.parentNode.children : []; return l[l.indexOf(this) + d] || null; }
  get previousElementSibling() { return this.sib(-1); }
  get nextElementSibling() { return this.sib(1); }
  get textContent() { return this.childNodes.map(k => k.textContent).join(""); }
  set textContent(t) { this.replaceChildren(...(t === "" ? [] : [String(t)])); }
  get outerHTML() {
    const t = this.localName, a = Object.entries(this.attrs).map(([k, v]) => " " + k + '="' + String(v).replace(/"/g, "&quot;") + '"').join("");
    return "<" + t + a + ">" + (VOID.has(t) ? "" : this.innerHTML + "</" + t + ">");
  }
  get innerHTML() { return this.childNodes.map(k => k.outerHTML).join(""); }
  set innerHTML(html) {
    this.replaceChildren();
    const re = /<\/[a-zA-Z][\w-]*\s*>|<([a-zA-Z][\w-]*)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*>|([^<]+)/g, stack = [this];
    for (let m; (m = re.exec(html));) {
      const top = stack[stack.length - 1];
      if (m[3]) { if (m[3].trim()) top.append(m[3]); continue; }
      if (!m[1]) { stack.pop(); continue; }
      const e = top.appendChild(new El(m[1]));
      for (const a of m[2].matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) e.setAttribute(a[1], a[2] || "");
      if (!VOID.has(m[1])) stack.push(e);
    }
    if (stack.length !== 1) throw new Error("닫히지 않은 HTML: " + html);
  }
  getAttribute(k) { return k in this.attrs ? String(this.attrs[k]) : null; }
  hasAttribute(k) { return k in this.attrs; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  appendChild(k) { return this.insertBefore(k, null); }
  append(...ks) { for (const k of ks) this.appendChild(typeof k === "string" ? new Text(k) : k); }
  replaceChildren(...ks) { for (const k of this.childNodes) k.parentNode = null; this.childNodes = []; this.append(...ks); }
  insertBefore(k, ref) { k.remove(); this.childNodes.splice(ref ? this.childNodes.indexOf(ref) : this.childNodes.length, 0, k); k.parentNode = this; return k; }
  removeChild(k) { const i = this.childNodes.indexOf(k); if (i < 0) throw new Error("removeChild: 자식 아님"); this.childNodes.splice(i, 1); k.parentNode = null; return k; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  after(k) { this.parentNode.insertBefore(k, this.sib(1)); }
  cloneNode(deep) { const c = new El(this.tagName); c.attrs = { ...this.attrs }; Object.assign(c.style, this.style); if (deep) for (const k of this.childNodes) c.appendChild(k.cloneNode(true)); return c; }
  matches(s) { return lists(s).some(p => matchComplex(this, p, null)); }
  closest(s) { for (let e = this; e; e = e.parentNode) if (e.matches(s)) return e; return null; }
  querySelectorAll(s) {
    const ps = lists(s), out = [];
    const walk = e => { for (const k of e.children) { if (ps.some(p => matchComplex(k, p, this))) out.push(k); walk(k); } };
    walk(this);
    return out;
  }
  querySelector(s) { return this.querySelectorAll(s)[0] || null; }
  get clientHeight() { return heightOf(this); }
  get offsetHeight() { return heightOf(this); }
  getBoundingClientRect() { const top = topOf(this), height = heightOf(this); return { left: 0, right: 100, width: 100, top, bottom: top + height, height }; }
}
const isBody = e => e.classList.contains("page-body");
function heightOf(e) {
  if (isBody(e)) return H;
  if (e.classList.contains("notes")) return 0; // base.css .page-body .notes { display: none }
  return e.hasAttribute("data-h") ? Number(e.getAttribute("data-h")) : e.children.reduce((a, c) => a + heightOf(c), 0);
}
function topOf(e) {
  const p = e.parentNode;
  if (!p || isBody(e)) return 0;
  const l = p.children;
  return l.slice(0, l.indexOf(e)).reduce((a, c) => a + heightOf(c), isBody(p) ? 0 : topOf(p));
}
const document = { documentElement: { lang: "ko" }, createElement: t => new El(t), createTextNode: t => new Text(t) };
const css = { lineHeight: "10", fontSize: "8", getPropertyValue: () => "" };
const ctx = { console, document, performance: { now: () => 0 }, getComputedStyle: () => css };
ctx.window = ctx;
vm.createContext(ctx);
for (const p of [pagerPath, incrPath, slidesPath]) vm.runInContext(fs.readFileSync(p, "utf8"), ctx);
const S = ctx.window.ItdaSlides;

// ---- 흐름 만들기. 줄 번호는 at 만큼 민다 — 이어 만들기가 앞에서 줄이 늘고 준 문서를 받는 꼴.
const h2 = (line, t) => ({ at: `<h2 id="h${line}" data-line="${line}">${t || "ㅎ"}</h2>` });
const p = (line, hh, t) => ({ at: `<p data-line="${line}" data-h="${hh || 10}">${t || "ㄱ"}</p>` });
const note = (line, inner = "") => ({ at: `<div class="notes" data-line="${line}">${inner}</div>` });
const raw = s => ({ at: s });
const move = (list, d) => list.map(x => ({ at: x.at.replace(/ data-line="(\d+)"/g, (_, v) => ` data-line="${Number(v) + d}"`) }));
function build(list, memo) {
  const flow = new El("div");
  flow.innerHTML = list.map(x => x.at).join("");
  const r = S.build(flow, new El("div"), { level: 2, memo });
  if (r.noteLines.length !== r.slides || r.notes.length !== r.slides) throw new Error("장 수와 다르다: " + JSON.stringify([r.slides, r.notes.length, r.noteLines.length]));
  return r;
}
const linesOf = list => build(list).noteLines;
const isCont = pg => !!pg.querySelector(".slide-head .slide-cont");

// 1. 맨 위 노트: 빈 자리도 넣고, 노트 없는 장은 빈 목록. notes(글)는 빈 자리를 치지 않는다
{
  const r = build([h2(1), p(3), note(5, "<p>글</p>"), note(8), h2(11), p(13), h2(15), note(17)]);
  eq("빈 자리도 넣는다", r.noteLines, [[5, 8], [], [17]]);
  eq("notes 는 글 있는 노트만", r.notes, ["<p>글</p>", "", ""]);
}
// 1-1. 안에 빈 노트 자리(발표자 노트의 자리)만 든 슬라이드 노트는 빈 노트다 — 줄은 그대로 넣는다. 다른 것이 있으면 노트 글을 그대로 낸다
{
  const slot = l => `<div class="notes" data-line="${l}"> </div>`;
  const only = [slot(5), slot(5) + slot(8), `<ul><li>${slot(6)}</li><li>${slot(9)}</li></ul>`, `<blockquote><div class="box">${slot(7)}</div></blockquote>`, `<div class="notes" data-line="5">${slot(6)}</div>`];
  eq("빈 노트 자리만 든 노트", only.map(x => build([h2(1), p(2), note(4, x)]).notes), only.map(() => [""]));
  eq("빈 노트 자리만 든 노트: 줄", linesOf([h2(1), p(2), note(4, only[1])]), [[4, 5, 8]]);
  const more = ["<p>글</p>" + slot(6), slot(5) + '<img src="a.png">', `<ul><li>${slot(6)}</li><li>글</li></ul>`, `<div class="notes" data-line="5"><p>글</p>${slot(7)}</div>`];
  eq("다른 것도 든 노트는 그대로", more.map(x => build([h2(1), p(2), note(4, x)]).notes), more.map(x => { const e = new El("div"); e.innerHTML = x; return [e.innerHTML]; }));
  eq("빈 것은 잇지 않는다", build([h2(1), p(2), note(4, "<p>가</p>"), note(6, slot(7)), note(9, "<p>나</p>")]).notes, ["<p>가</p>\n<p>나</p>"]);
}
// 2. 「(계속)」 장: 노트 바로 앞 내용이 그려진 장에 — 이어진 장도 제 노트만
{
  const r = build([h2(1), note(2), p(3, 60), note(5), p(7, 60), note(9), note(10), p(12, 60)]);
  eq("(계속): 장마다 제 노트 줄", r.noteLines, [[2, 5], [9, 10], []]);
  eq("(계속): 이어진 장 표지", r.pages.map(isCont), [false, true, true]);
}
// 3. 목록 안 노트: 나뉜 목록에서 그 항목이 놓인 장에. 맨 위 노트와 섞여도 줄 차례다
{
  const li = (hh, line) => `<li><p data-h="${hh}">ㄱ</p>${line ? `<div class="notes" data-line="${line}"></div>` : ""}</li>`;
  const r = build([h2(1), note(2), raw(`<ul data-line="3">${li(40, 5)}${li(40, 9)}${li(40, 13)}${li(10)}</ul>`), note(18)]);
  eq("목록 안: 항목이 놓인 장", r.noteLines, [[2, 5, 9], [13, 18]]);
  eq("목록 안: 둘째 장은 이어진 장", r.pages.map(isCont), [false, true]);
  // 항목 하나가 두 장에 걸치면 노트가 남은 조각의 장
  const wide = `<li><p data-h="60">ㄱ</p><div class="notes" data-line="6"></div><p data-h="60">ㄴ</p><div class="notes" data-line="10"></div></li>`;
  eq("목록 안: 나뉜 항목", linesOf([h2(1), raw(`<ul data-line="3">${wide}</ul>`)]), [[6], [10]]);
}
// 4. 인용·다단·겹친 컨테이너 안
{
  eq("인용 안", linesOf([h2(1), raw(`<blockquote data-line="3"><p data-h="10">ㄱ</p><div class="notes" data-line="5"></div></blockquote>`)]), [[5]]);
  const cols = `<div class="columns" data-line="3"><div class="column"><p data-h="70">ㄱ</p><div class="notes" data-line="6"></div></div>` +
    `<div class="column"><ul><li><p data-h="5">ㄴ</p><div class="notes" data-line="13"></div></li></ul></div></div>`;
  eq("다단 안(목록 속까지)", linesOf([h2(1), note(2), raw(cols), h2(18), p(19)]), [[2, 6, 13], []]);
  eq("다단이 다음 장으로 넘어가면 노트도 그 장", linesOf([h2(1), p(2, 40), raw(cols), note(18)]), [[], [6, 13, 18]]);
}
// 5. 노트 안에 든 노트 자리: 바깥 노트의 장에
eq("노트 안의 노트 자리", linesOf([h2(1), p(2, 60), p(3, 60), note(5, `<p>글</p><div class="notes" data-line="7"></div>`)]), [[], [5, 7]]);
// 6. 머리표(제목 앞 .eyebrow)는 넘친 장의 머리마다 사본이 그려진다 — 안의 노트는 첫 장에 한 번
{
  const r = build([h2(1), p(2), raw(`<div class="eyebrow" data-line="4"><p>ㅁ</p><div class="notes" data-line="6"></div></div>`), h2(9), p(11, 60), p(13, 60)]);
  eq("머리표 안: 첫 장에 한 번", r.noteLines, [[], [6], []]);
  eq("머리표 사본은 장마다 있다", r.pages.map(pg => pg.querySelectorAll(".slide-head .eyebrow .notes").length), [0, 1, 1]);
}
// 7. 표지·걸러지는 묶음·각주
{
  const title = raw(`<header class="title-block" data-line="1"><div class="title">ㅈ</div></header>`);
  eq("제목 슬라이드 바로 뒤", linesOf([title, note(4), h2(7), p(9)]), [[4], []]);
  eq("가로줄 뒤 노트만 있는 묶음은 앞 장", linesOf([h2(1), p(3), raw("<hr>"), note(7), h2(9), p(11), note(13)]), [[7], [13]]);
  const fn = `<div class="footnotes" data-line="20"><ol><li><p data-h="10">ㄱ</p><div class="notes" data-line="22"></div></li></ol></div>`;
  eq("각주 정의 안: 주석 장", linesOf([h2(1), p(3), note(5), raw(fn)]), [[5], [22]]);
}
// 8. data-line 이 없는 노트 자리는 넣지 않는다
eq("data-line 없음", linesOf([h2(1), raw(`<ul data-line="3"><li><p data-h="10">ㄱ</p><div class="notes"></div></li></ul>`), note(6)]), [[6]]);

// 9. 이어 만들기(memo): 앞에서 줄이 늘고 줄어도 그대로 쓴 장의 noteLines 는 지금 줄이다 — 기억 없이 만든 것과 같다
{
  const list = [p(20, 60), note(22, "<p>글</p>"), raw(`<ul data-line="24"><li><p data-h="50">ㄱ</p><div class="notes" data-line="26"></div></li><li><p data-h="50">ㄴ</p><div class="notes" data-line="30"></div></li></ul>`), note(33)];
  const rest = d => move([h2(18), ...list, h2(40), p(42), note(44)], d);
  const memo = {};
  const first = build([h2(1), p(3), note(5), ...rest(0)], memo);
  eq("이어 만들기: 처음", [first.reused, first.noteLines], [0, [[5], [22], [26, 30, 33], [44]]]);
  for (const [d, head] of [[4, [h2(1), p(3), p(5), note(9)]], [-2, [h2(1), note(3)]], [0, [h2(1), p(3), note(5)]], [7, [h2(1), p(3), note(5), h2(8, "ㅅ"), p(10), note(12)]]]) {
    const r = build([...head, ...rest(d)], memo), fresh = build([...head, ...rest(d)]);
    eq(`이어 만들기: ${d}줄 밀림 — 뒤 장은 그대로 씀`, r.reused >= 3 && r.pages.slice(-3).every((pg, i) => pg === first.pages[first.pages.length - 3 + i]), true);
    eq(`이어 만들기: ${d}줄 밀림`, r.noteLines.slice(-3), [[22 + d], [26 + d, 30 + d, 33 + d], [44 + d]]);
    eq(`이어 만들기: ${d}줄 밀림 — 새로 만든 것과 같다`, [r.noteLines, r.notes], [fresh.noteLines, fresh.notes]);
  }
  // 밀린 뒤 노트만 고친 묶음은 다시 만들고, 남은 묶음은 그대로 쓴다
  const edited = [h2(1), p(3), note(5), ...rest(7).filter(x => !x.at.includes('data-line="51"')), note(53)];
  const r = build(edited, memo);
  eq("이어 만들기: 고친 묶음", [r.noteLines, r.reused > 0, r.made > 0], [build(edited).noteLines, true, true]);

  // 장 안에 남은 노트 자리(보이지 않는다)에는 data-line 이 없다 — 원문 줄로 장 안의 요소를 찾으면(호스트 앱의 커서 따라가기: 그 줄 이하에서 가장 뒤의
  // [data-line]) 노트 뒤의 줄에서도 노트가 든 목록이 나온다. 이어 만들기로 민 장도 같다
  const at = (r, line) => {
    let best = null, top = -1;
    for (const e of r.pages.flatMap(pg => pg.querySelectorAll("[data-line]"))) { const l = Number(e.getAttribute("data-line")); if (l <= line && l > top) { best = e; top = l; } }
    return best.localName + top;
  };
  const doc = d => move([h2(1), raw(`<ul data-line="3"><li><p data-h="10">ㄱ</p><div class="notes" data-line="5"></div></li><li><p data-h="10">ㄴ</p></li></ul>`), p(12)], d);
  const memo2 = {};
  for (const d of [0, 6]) {
    const r = build(doc(d), memo2);
    eq(`장 안의 노트 자리: ${d}줄 밀림`, [r.noteLines, r.reused, r.pages[0].querySelectorAll(".notes").length], [[[5 + d]], d ? 1 : 0, 1]);
    eq(`줄로 찾은 요소: ${d}줄 밀림`, [3, 5, 9, 11, 12].map(l => at(r, l + d)), [...Array(4).fill("ul" + (3 + d)), "p" + (12 + d)]);
  }
}

// 10. 노트 칸(placeNotes): speaker 가 있으면 이름표를 단 구역을 슬라이드 노트 위에
{
  const run = (n, o) => {
    const pages = new El("div"), into = new El("div");
    for (let i = 0; i < n; i++) pages.append(new El("section"));
    pages.children.forEach(pg => { pg.className = "page"; });
    S.placeNotes(pages, Object.assign({ on: true, into }, o));
    return { pages, into, html: into.children.map(x => x.outerHTML) };
  };
  const NOTE = '<p id="a">슬</p>', SPK = '<h3 id="b">발</h3>';
  const slideOnly = '<aside class="slide-note" data-slide="1"><div class="sn-body"><p>슬</p></div></aside>';
  const speaker = '<div class="sn-speaker"><div class="sn-speaker-label">발표자 노트</div><div class="sn-body"><h3>발</h3></div></div>';
  const none = i => `<aside class="slide-note sn-empty" data-slide="${i}"><p class="sn-none">노트 없음</p></aside>`;
  eq("칸: speaker 를 안 주면 슬라이드 노트뿐", run(2, { notes: [NOTE, ""] }).html, [slideOnly, none(2)]);
  eq("칸: speaker 가 빈 장도 같은 모양", run(2, { notes: [NOTE, ""], speaker: ["", ""] }).html, [slideOnly, none(2)]);
  eq("칸: speaker 목록이 짧아도 같은 모양", run(2, { notes: [NOTE, ""], speaker: [] }).html, [slideOnly, none(2)]);
  const both = run(3, { notes: [NOTE, "", ""], speaker: [SPK, SPK, ""] });
  eq("칸: 발표자 노트가 위, 없으면 구역만", both.html, [
    `<aside class="slide-note" data-slide="1">${speaker}<div class="sn-body"><p>슬</p></div></aside>`,
    `<aside class="slide-note" data-slide="2">${speaker}</aside>`, none(3)]);
  const grip = run(1, { notes: [""], speaker: [SPK], grip: true }).into.children[0];
  eq("칸: 손잡이는 맨 앞", grip.children.map(x => x.className), ["sn-grip", "sn-speaker"]);
  S.placeNotes(both.pages, { notes: [], speaker: [SPK], on: false, into: both.into });
  eq("칸: 끄면 지운다", both.into.children.length, 0);

  // 오른쪽 배치의 이어진 장 흡수: 발표자 노트만 있는 칸도 노트 있는 칸이고, 발표자 노트가 있는 이어진 장은 흡수되지 않는다
  const wrap = new El("div"), s = run(4, { notes: ["", "", "", ""], speaker: [SPK, "", SPK, ""] });
  wrap.append(s.pages, s.into);
  s.pages.children.forEach((pg, i) => { pg.innerHTML = '<div class="slide-head">' + (i ? '<span class="slide-cont">ㄱ</span>' : "") + "</div>"; });
  S.layoutNotes(s.pages, s.into, { layout: "right", zoom: 1, noteW: 320, gap: 20 });
  eq("칸: 오른쪽 배치의 흡수", s.into.children.map(x => x.hidden), [false, true, false, true]);
  S.layoutNotes(s.pages, s.into, { layout: "below", zoom: 1, noteW: 320, gap: 20 });
  eq("칸: 아래 배치는 빈 칸만 접는다", s.into.children.map(x => x.hidden), [false, true, false, true]);
}
console.log("NOTELINES DONE cases=" + cases + " failed=" + failed);
