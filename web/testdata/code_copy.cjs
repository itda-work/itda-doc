// 기본 코드 복사 단추(codecopy.js — itda-markdown#160)를 가짜 DOM 에서 확인한다: 셸 명령 고르기(pick)·단추 달기(arm)·쪽 나눔 조각 잇기·
// 누르기(click·Alt+click·길게 누르기)의 클립보드 글자와 알림·실패 알림·누름이 발표 쪽으로 새지 않음.
"use strict";
const fs = require("fs");
const vm = require("vm");
const path = require("path");
// splitPath: pager.js 의 splitPre 함수 원문(Go 가 떼어 준다 — 변이 시험의 overlay 를 따른다). 없으면(node 로 홀로 돌릴 때) codecopy.js 와 같은
// 폴더의 pager.js 에서 같은 자리(「  function splitPre(」 ~ 「  // ---- 문단」)를 뗀다.
const [srcPath, splitArg] = process.argv.slice(2);
function splitSource() {
  if (splitArg) return fs.readFileSync(splitArg, "utf8");
  const src = fs.readFileSync(path.join(path.dirname(srcPath), "pager.js"), "utf8");
  const a = src.indexOf("  function splitPre("), z = src.indexOf("\n  // ---- 문단", a);
  if (a < 0 || z < 0) throw new Error("pager.js 에서 splitPre 를 찾지 못함");
  return src.slice(a, z);
}
let cases = 0, failed = 0;
function ok(name, cond, detail) {
  cases++;
  if (!cond) { failed++; console.log("실패 " + name + " — " + JSON.stringify(detail === undefined ? null : detail)); } else console.log("통과 " + name);
}
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

// ---- 가짜 DOM(필요한 만큼). 선택자는 쉼표 목록의 단순 선택자 — 태그·.클래스·#id·태그.클래스·[속성](있음만)
class Text {
  constructor(t) { this.nodeType = 3; this.data = t; this.parentNode = null; }
  get textContent() { return this.data; }
}
function simple(e, s) {
  s = s.trim();
  const m = /^([a-z]*)((?:[.#][\w-]+)*)((?:\[[\w-]+\])*)$/i.exec(s);
  if (!m) throw new Error("모르는 선택자 " + s);
  if (m[1] && e.tagName !== m[1].toUpperCase()) return false;
  for (const p of m[2].match(/[.#][\w-]+/g) || []) {
    if (p[0] === "." && !e.classList.contains(p.slice(1))) return false;
    if (p[0] === "#" && e.getAttribute("id") !== p.slice(1)) return false;
  }
  for (const a of m[3].match(/[\w-]+/g) || []) if (e.getAttribute(a) === null) return false;
  return true;
}
const matches = (e, sel) => sel.split(",").some(s => simple(e, s));
class ClassList {
  constructor(el) { this.el = el; }
  get list() { return (this.el.getAttribute("class") || "").split(/\s+/).filter(Boolean); }
  contains(c) { return this.list.includes(c); }
  add(...cs) { const l = this.list; for (const c of cs) if (!l.includes(c)) l.push(c); this.el.setAttribute("class", l.join(" ")); }
  remove(...cs) { this.el.setAttribute("class", this.list.filter(c => !cs.includes(c)).join(" ")); }
}
class El {
  constructor(tag, doc) {
    this.nodeType = 1; this.tagName = tag.toUpperCase(); this.attrs = new Map(); this.childNodes = []; this.parentNode = null;
    this.ownerDocument = doc; this.style = {}; this.classList = new ClassList(this); this.blurs = 0; this.html = ""; this.value = "";
  }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
  get children() { return this.childNodes.filter(n => n.nodeType === 1); }
  get type() { return this.attrs.get("type") || ""; }
  set type(v) { this.attrs.set("type", v); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  removeAttribute(k) { this.attrs.delete(k); }
  appendChild(n) { if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; this.childNodes.push(n); return n; }
  removeChild(n) { const i = this.childNodes.indexOf(n); if (i >= 0) this.childNodes.splice(i, 1); n.parentNode = null; return n; }
  set textContent(t) { this.childNodes = []; if (t) this.appendChild(new Text(t)); }
  // 단추 안 SVG 는 글자가 없다(innerHTML 은 문자열로만 둔다 — 글자로 세지 않는다)
  get textContent() { return this.childNodes.map(n => n.textContent).join(""); }
  set innerHTML(h) { this.html = h; }
  get innerHTML() { return this.html; }
  closest(sel) { let e = this; while (e && e.nodeType === 1) { if (matches(e, sel)) return e; e = e.parentNode; } return null; }
  querySelectorAll(sel) {
    const out = [];
    const walk = n => { for (const c of n.childNodes) if (c.nodeType === 1) { if (matches(c, sel)) out.push(c); walk(c); } };
    walk(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  blur() { this.blurs++; if (this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = this.ownerDocument.body; }
  focus() { this.ownerDocument.activeElement = this; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.body; }
  select() {
    const d = this.ownerDocument;
    d.selected = this.value;
    d.selectedEl = this;
    d.taHosts.push(this.parentNode); // 대체 복사 textarea 를 둔 곳
    if (d.sel) Object.assign(d.sel, { ranges: ["textarea"], anchorNode: this, anchorOffset: 0, focusNode: this, focusOffset: this.value.length });
  }
  setSelectionRange(a, b) { this.selRange = [a, b]; }
  cloneNode(deep) {
    const c = new El(this.tagName, this.ownerDocument);
    c.attrs = new Map(this.attrs);
    if (deep) for (const k of this.childNodes) c.appendChild(k.nodeType === 3 ? new Text(k.data) : k.cloneNode(true));
    return c;
  }
}
function h(doc, tag, attrs, ...kids) {
  const e = new El(tag, doc);
  for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
  for (const k of kids) e.appendChild(typeof k === "string" ? new Text(k) : k);
  return e;
}

// rig 는 새 창 하나다 — codecopy.js 를 새로 올린다(모듈 상태가 섞이지 않게). clip: "api"(navigator.clipboard)·"legacy"(없음 → execCommand)·
// "api-fail"(writeText 거절 → execCommand)·"fail"(둘 다 실패)·"deferred"(writeText 응답을 시험이 정한다 — R.pending.resolve/reject, execCommand 는
// doc.execOK 를 따른다)
function rig(clip = "api") {
  const timers = [];
  let now = 0;
  const doc = { listeners: [], copied: [], selected: null, execOK: clip !== "fail", taHosts: [] };
  doc.createElement = tag => new El(tag, doc);
  doc.addEventListener = (type, fn, cap) => doc.listeners.push({ type, fn, cap: !!cap });
  // execCommand("copy") 는 고른 textarea 가 포커스·선택을 받을 수 있을 때만 된다 — 문서에 붙어 있고, 발표 중(body.presenting)이면
  // body 의 직계 자식이 아니어야 한다(present.css 「body.presenting > :not(#present…)」 visibility:hidden 대역)
  doc.execCommand = cmd => {
    if (cmd !== "copy" || !doc.execOK) return false;
    const ta = doc.selectedEl;
    if (ta && (!ta.isConnected || (doc.body.classList.contains("presenting") && ta.parentNode === doc.body))) return false;
    doc.copied.push(doc.selected);
    return true;
  };
  doc.body = new El("body", doc);
  doc.activeElement = doc.body;
  doc.createTextNode = t => new Text(t);
  // 문서 선택 대역 — 범위는 글로 둔다(되돌리기만 본다)
  // anchor·focus(노드·오프셋)는 방향을 본다 — setBaseAndExtent 가 있으면 끝점을 그대로 둔다(범위는 정렬된 글 하나)
  doc.sel = { ranges: [], anchorNode: null, anchorOffset: 0, focusNode: null, focusOffset: 0,
    get rangeCount() { return this.ranges.length; }, getRangeAt(i) { return this.ranges[i]; },
    removeAllRanges() { this.ranges = []; this.anchorNode = this.focusNode = null; }, addRange(r) { this.ranges.push(r); },
    // 끝점 오프셋은 노드 길이 안이어야 한다(글 노드는 글자 수, 요소는 자식 수 — 넘으면 IndexSizeError, W3C Selection API)
    setBaseAndExtent(an, ao, fn, fo) {
      const len = n => n.nodeType === 3 ? n.data.length : n.childNodes.length;
      if (ao > len(an) || fo > len(fn)) { const e = new Error("IndexSizeError"); e.name = "IndexSizeError"; throw e; }
      this.anchorNode = an; this.anchorOffset = ao; this.focusNode = fn; this.focusOffset = fo; this.ranges = ["범위"];
    } };
  doc.getSelection = () => doc.sel;
  const nav = {};
  const R = {};
  if (clip === "api") nav.clipboard = { writeText: t => { doc.copied.push(t); return Promise.resolve(); } };
  if (clip === "api-fail" || clip === "fail") nav.clipboard = { writeText: () => Promise.reject(new Error("거절")) };
  // deferred: R.pending 은 마지막 요청, R.pendings 는 요청 차례대로 전부
  R.pendings = [];
  if (clip === "deferred") nav.clipboard = { writeText: t => new Promise((res, rej) => { R.pending = { resolve: () => { doc.copied.push(t); res(); }, reject: () => rej(new Error("거절")) }; R.pendings.push(R.pending); }) };
  const win = {
    document: doc, navigator: nav,
    setTimeout: (fn, ms) => { const t = { fn, at: now + ms, id: timers.length + 1 }; timers.push(t); return t.id; },
    clearTimeout: id => { const t = timers.find(x => x.id === id); if (t) t.fn = null; },
    Promise,
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(srcPath, "utf8"), ctx);
  const C = win.ItdaCodeCopy;
  const toasts = [];
  const click = C.handler({ toast: m => toasts.push(m) });
  const inner = []; // 문서 아래(발표 덮개 등)에 단 처리기 — 전파가 막히지 않았으면 받는다
  const winCap = []; // 창(window) 붙잡기 단계 처리기 — 문서보다 먼저 받는다
  // dispatch 는 문서 붙잡기 단계 → (막히지 않았으면) 안쪽 처리기 → 문서 거품 단계 차례로 사건을 흘린다
  function dispatch(type, target, extra) {
    const e = Object.assign({ type, target, stopped: false, prevented: false, stopPropagation() { this.stopped = true; }, preventDefault() { this.prevented = true; } }, extra || {});
    for (const l of winCap) if (l.type === type) l.fn(e); // 창 붙잡기 단계(present.js eatClick 꼴)
    if (!e.stopped) for (const l of doc.listeners) if (l.type === type && l.cap) l.fn(e);
    if (!e.stopped) for (const l of inner) if (l.type === type) l.fn(e);
    if (!e.stopped) for (const l of doc.listeners) if (l.type === type && !l.cap) l.fn(e);
    return e;
  }
  doc.listeners.push({ type: "click", fn: click, cap: false }); // share.js 처럼 문서 거품 단계에 단다
  const tick = ms => {
    now += ms;
    for (const t of timers) if (t.fn && t.at <= now) { const f = t.fn; t.fn = null; f(); }
  };
  const settle = () => new Promise(r => setImmediate(r));
  // run 은 codecopy.js 와 같은 실행 환경(realm)에서 식을 돈다 — 그 환경의 Error 처럼 instanceof 가 맞아야 하는 값을 만든다
  const run = src => vm.runInContext(src, ctx);
  return Object.assign(R, { C, doc, win, toasts, dispatch, inner, winCap, tick, settle, run });
}

(async () => {
  // ---- pick 표
  {
    const { C } = rig();
    const P = (lang, text) => C.pick(lang, text);
    eq("pick: $ 한 줄 + 출력 → 명령 한 줄(깨지는 입력)", P("console", "$ uv run python train.py\nrows=1309 accuracy=0.7672\n"),
      { text: "uv run python train.py", lines: 1, commands: true });
    eq("pick: 여러 명령 + 출력 + 빈 줄", P("console", "$ cd app\n\n$ ls\na.txt\nb.txt\n\n$ echo hi\nhi\n"),
      { text: "cd app\nls\necho hi", lines: 3, commands: true });
    eq("pick: # 주석 줄은 빠진다", P("console", "# 준비\n$ make\n# 끝\nok\n"), { text: "make", lines: 1, commands: true });
    eq("pick: \\ 로 끝나면 다음 줄을 잇는다(여러 번)", P("console", "$ docker run \\\n  -p 80:80 \\\n  nginx\n출력\n$ ls\n"),
      { text: "docker run \\\n  -p 80:80 \\\n  nginx\nls", lines: 4, commands: true });
    eq("pick: \\\\ 로 끝나면(짝) 잇지 않는다", P("bash", "$ echo a\\\\\nout\n"), { text: "echo a\\\\", lines: 1, commands: true });
    eq("pick: pwsh 는 ` 로 잇는다", P("pwsh", "$ Get-ChildItem `\n  -Recurse\n결과\n"), { text: "Get-ChildItem `\n  -Recurse", lines: 2, commands: true });
    eq("pick: pwsh 는 \\ 로 잇지 않는다", P("powershell", "$ dir C:\\\nout\n"), { text: "dir C:\\", lines: 1, commands: true });
    eq("pick: bash 는 ` 로 잇지 않는다", P("bash", "$ echo `\nout\n"), { text: "echo `", lines: 1, commands: true });
    eq("pick: 마지막 줄이 \\ 로 끝나도 멈춘다", P("sh", "$ ls \\"), { text: "ls \\", lines: 1, commands: true });
    eq("pick: sh 의 $ ", P("sh", "$ npm install\n$ npm test\n"), { text: "npm install\nnpm test", lines: 2, commands: true });
    eq("pick: zsh·shell-session·bash 도 셸", [P("zsh", "$ a\n").commands, P("shell-session", "$ a\n").commands, P("bash", "$ a\n").commands], [true, true, true]);
    eq("pick: language- 앞붙이·대문자도 같다", P("language-Console", "$ a\nb\n").text, "a");
    eq("pick: 프롬프트 없는 셸 블록 → 전체", P("bash", "npm install\nnpm test\n"), { text: "npm install\nnpm test\n", lines: 2, commands: false });
    eq("pick: powershell $IID = … 는 프롬프트가 아님 → 전체", P("powershell", "$IID = 3\nWrite-Host $IID\n"),
      { text: "$IID = 3\nWrite-Host $IID\n", lines: 2, commands: false });
    eq("pick: $ 만 있는 줄·$x 는 프롬프트가 아님", P("console", "$\n$x\n$PATH\n"), { text: "$\n$x\n$PATH\n", lines: 3, commands: false });
    eq("pick: 빈 프롬프트 + 명령 → 빈 프롬프트는 고르지 않는다", P("console", "$ \n$ ls\n"), { text: "ls", lines: 1, commands: true });
    eq("pick: 빈 프롬프트 + 출력뿐 → 명령 없음이라 전체", P("console", "$ \nout\n"), { text: "$ \nout\n", lines: 2, commands: false });
    eq("pick: 빈 프롬프트만 → 전체", P("console", "$ \n"), { text: "$ \n", lines: 1, commands: false });
    eq("pick: 명령·빈 프롬프트·명령 + 출력 섞임", P("console", "$ ls\n$ \n$ pwd\n/home\n"), { text: "ls\npwd", lines: 2, commands: true });
    eq("pick: 공백뿐인 프롬프트(탭 포함)도 고르지 않는다", P("bash", "$ ls\n$ \t \n"), { text: "ls", lines: 1, commands: true });
    eq("pick: 빈 프롬프트는 이음을 시작하지 않는다", P("console", "$  \nout \\\nnext\n$ pwd\n"), { text: "pwd", lines: 1, commands: true });
    eq("pick: 이음이 공백뿐인 줄로 끝나면 뗀다", P("bash", "$ a \\\n   \n"), { text: "a \\", lines: 1, commands: true });
    eq("pick: 이음 가운데 빈 줄 뒤 명령은 남는다", P("bash", "$ a \\\n\n$ b\n"), { text: "a \\\n\nb", lines: 3, commands: true });
    // itda-hyve#1148 의 대조 입력(itda-markdown#160 마지막 댓글) — 같은 결과
    for (const [lang, src, want] of [
      ["console", "$ echo ok\nok\n$ \n", { text: "echo ok", lines: 1, commands: true }],
      ["sh", "$ echo ok \\\n\noutput\n", { text: "echo ok \\", lines: 1, commands: true }],
      ["console", "$ \n$   \n", { text: "$ \n$   \n", lines: 2, commands: false }],
      ["console", "$ echo first\nfirst\n$ echo second\nsecond\n", { text: "echo first\necho second", lines: 2, commands: true }],
      ["console", "$ uv run python train.py\nrows=1309\n", { text: "uv run python train.py", lines: 1, commands: true }],
    ]) eq("pick: hyve 대조 " + JSON.stringify(src), P(lang, src), want);
    eq("pick: 줄 앞 공백 뒤의 $ 는 프롬프트가 아님", P("console", "  $ ls\n"), { text: "  $ ls\n", lines: 1, commands: false });
    eq("pick: 셸이 아닌 언어(python)는 $ 줄이 있어도 전체", P("python", "$ ls\nprint(1)\n"), { text: "$ ls\nprint(1)\n", lines: 2, commands: false });
    eq("pick: 언어 없음 → 전체", P("", "$ ls\n").commands, false);
    eq("pick: CRLF 원문도 줄을 고르고 LF 로 잇는다", P("console", "$ ls \\\r\n  -la\r\nout\r\n$ pwd\r\n"),
      { text: "ls \\\n  -la\npwd", lines: 3, commands: true });
    eq("pick: CRLF 전체 복사는 원문 그대로", P("python", "a\r\nb\r\n"), { text: "a\r\nb\r\n", lines: 2, commands: false });
    eq("pick: 끝 줄바꿈 없는 원문 → 결과도 끝 줄바꿈 없음", P("console", "$ ls"), { text: "ls", lines: 1, commands: true });
    eq("pick: 끝 줄바꿈 여럿이어도 결과 끝 줄바꿈 없음", P("console", "$ ls\n\n").text, "ls");
    eq("pick: 빈 글", P("console", ""), { text: "", lines: 0, commands: false });
  }

  // ---- arm
  {
    const { C, doc } = rig();
    const pages = h(doc, "div", { class: "pages", id: "pages" },
      h(doc, "div", { class: "page" }, h(doc, "div", { class: "page-body" },
        h(doc, "pre", { "data-line": "3" }, h(doc, "code", { class: "language-console" }, "$ ls\nout\n")),
        h(doc, "pre", { class: "raw-source", "data-line": "9" }, h(doc, "code", {}, "raw\n")),
        h(doc, "pre", {}, "code 없는 pre\n"),
        h(doc, "pre", {}, h(doc, "code", { class: "language-mermaid" }, "graph TD\n")),
        h(doc, "figure", { class: "diagram" }, h(doc, "pre", {}, h(doc, "code", {}, "그림 원문\n"))))));
    doc.body.appendChild(pages);
    const pres = pages.querySelectorAll("pre");
    const before = pres[0].textContent;
    eq("arm: 코드 블록 하나에만 단다(raw-source·code 없음·mermaid·그림 상자 제외)", C.arm(pages), 1);
    const b = pres[0].children.find(c => c.tagName === "BUTTON");
    ok("arm: button.itda-codecopy type=button aria-label 「코드 복사」, 글자 없이 SVG",
      b && b.classList.contains("itda-codecopy") && b.type === "button" && b.getAttribute("aria-label") === "코드 복사" && b.innerHTML.startsWith("<svg") && b.textContent === "",
      b && [...b.attrs]);
    ok("arm: 단추는 code 밖 pre 맨 끝 — pre·code 글자 그대로", pres[0].childNodes[pres[0].childNodes.length - 1] === b && pres[0].textContent === before && pres[0].querySelector("code").textContent === "$ ls\nout\n");
    eq("arm: 멱등 — 다시 불러도 새로 달지 않는다", [C.arm(pages), pres[0].querySelectorAll("button").length], [0, 1]);
    eq("arm: 다른 pre 에는 단추 없음", pres.slice(1).map(p => p.querySelectorAll("button").length), [0, 0, 0, 0]);
    eq("arm: scope 가 없으면 0", C.arm(null), 0);
  }

  // ---- 조각 잇기(본문 둘로 잘린 블록 + 사이에 노트 코드, 노트와 본문 분리) — splitPre 꼴: 뒷조각 class=cont, 조각마다 data-body-line
  function splitDoc(doc) {
    const code = (cls, t) => h(doc, "code", { class: cls }, t);
    const a = h(doc, "pre", { "data-line": "4", "data-body-line": "5" }, code("language-console", "$ make \\\n  all\n"));
    const b = h(doc, "pre", { class: "cont", "data-line": "7", "data-body-line": "7" }, code("language-console", "build ok\n$ make test\n"));
    const lone = h(doc, "pre", { class: "cont", "data-body-line": "30" }, code("language-console", "$ 남의 조각\n")); // 줄이 이어지지 않는다
    const n1 = h(doc, "pre", { "data-body-line": "9" }, code("language-console", "$ note one\n"));
    const n2 = h(doc, "pre", { class: "cont", "data-body-line": "10" }, code("language-console", "$ note two\n"));
    const note = h(doc, "div", { class: "slide-note" }, h(doc, "div", { class: "sn-body" }, n1, n2));
    const pages = h(doc, "div", { class: "pages" },
      h(doc, "div", { class: "page" }, h(doc, "div", { class: "page-body" }, a)),
      note,
      h(doc, "div", { class: "page" }, h(doc, "div", { class: "page-body" }, b, lone)));
    doc.body.appendChild(pages);
    return { pages, a, b, lone, n1, n2 };
  }
  {
    const { C, doc } = rig();
    const d = splitDoc(doc);
    eq("조각: 앞조각에서 모으면 둘(사이 노트 코드는 건너뜀)", C.pieces(d.a, C.scopeOf(d.a)).length, 2);
    eq("조각: 뒷조각에서 모아도 같은 둘", C.pieces(d.b, C.scopeOf(d.b)).map(p => p.getAttribute("data-body-line")), ["5", "7"]);
    eq("조각: 이어지지 않는 cont 는 홀로", C.pieces(d.lone, C.scopeOf(d.lone)).length, 1);
    eq("조각: 노트 pre 는 노트 안에서만 잇는다", C.pieces(d.n1, C.scopeOf(d.n1)).map(p => p.textContent), ["$ note one\n", "$ note two\n"]);
    eq("조각: 이은 블록 글자 → 명령 고르기", C.copyPlan(d.b, false), { text: "make \\\n  all\nmake test", lines: 3, commands: true });
    eq("조각: 전체(whole)는 조각 글자 그대로 이음", C.copyPlan(d.a, true).text, "$ make \\\n  all\nbuild ok\n$ make test\n");
    const rawA = h(doc, "pre", { class: "raw-source", "data-body-line": "1" }, h(doc, "code", {}, "x\n"));
    const rawB = h(doc, "pre", { class: "cont raw-source", "data-body-line": "2" }, h(doc, "code", {}, "y\n"));
    eq("조각: raw-source 는 잇지 않는다", C.sameBlock(rawA, rawB), false);
  }

  // ---- 누르기: click → 명령, Alt+click → 전체, 알림·체크 아이콘·blur·전파 막기
  {
    const R = rig("api");
    const d = splitDoc(R.doc);
    R.C.arm(R.doc.body);
    const btnB = d.b.querySelector("button");
    const ev = R.dispatch("click", btnB);
    await R.settle();
    eq("click: 셸 블록은 명령만 클립보드에", R.doc.copied, ["make \\\n  all\nmake test"]);
    eq("click: 알림 「복사했습니다」(명령만 골라도 줄 수를 말하지 않는다)", R.toasts, ["복사했습니다"]);
    ok("click: 기본 동작·전파를 막고 포커스를 남기지 않는다", ev.prevented && ev.stopped && btnB.blurs >= 1, ev);
    ok("click: 잠깐 체크 아이콘 → 1.5초 뒤 되돌아온다", btnB.innerHTML.includes("M20 6 9 17l-5-5") && (R.tick(1500), btnB.innerHTML === R.C.SVG_COPY));
    R.dispatch("click", btnB, { altKey: true });
    await R.settle();
    eq("Alt+click: 블록 전체", R.doc.copied[1], "$ make \\\n  all\nbuild ok\n$ make test\n");
    eq("Alt+click: 알림 「전체를 복사했습니다」", R.toasts[1], "전체를 복사했습니다");
    const pyPre = h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-python" }, "$ ls\nx = 1\n"));
    R.doc.body.appendChild(pyPre);
    R.C.arm(R.doc.body);
    R.dispatch("click", pyPre.querySelector("button"));
    await R.settle();
    eq("click: 셸이 아닌 블록은 전체 + 「복사했습니다」", [R.doc.copied[2], R.toasts[2]], ["$ ls\nx = 1\n", "복사했습니다"]);
    const svgChild = new El("svg", R.doc);
    btnB.appendChild(svgChild);
    R.dispatch("click", svgChild);
    await R.settle();
    eq("click: 단추 안 아이콘을 눌러도 같은 단추", R.doc.copied.length, 4);
    const other = h(R.doc, "p", {}, "글");
    R.doc.body.appendChild(other);
    const ev2 = R.dispatch("click", other);
    ok("click: 단추가 아닌 곳은 지나친다", !ev2.prevented && !ev2.stopped && R.doc.copied.length === 4);
  }

  // ---- 클립보드 길: navigator.clipboard 없음 → execCommand, 거절 → execCommand, 둘 다 실패 → 알림
  for (const [mode, want, msg] of [["legacy", "ls", "복사했습니다"], ["api-fail", "ls", "복사했습니다"], ["fail", null, "복사하지 못했습니다 — 브라우저가 클립보드 쓰기를 막았습니다"]]) {
    const R = rig(mode);
    const pre = h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, "$ ls\nout\n"));
    R.doc.body.appendChild(pre);
    R.C.arm(R.doc.body);
    const b = pre.querySelector("button");
    R.dispatch("click", b);
    await R.settle();
    eq("클립보드 " + mode + ": 넣은 글", R.doc.copied, want === null ? [] : [want]);
    eq("클립보드 " + mode + ": 알림", R.toasts, [msg]);
    ok("클립보드 " + mode + ": 숨긴 textarea 를 남기지 않는다", R.doc.body.querySelectorAll("textarea").length === 0);
    if (mode === "fail") ok("클립보드 fail: 체크가 아니라 × 아이콘·failed 표지", b.innerHTML === R.C.SVG_FAIL && b.classList.contains("failed") && !b.classList.contains("copied"));
  }
  {
    // 발표 중에는 숨긴 textarea 를 #present 안에 둔다(body 의 다른 자식은 visibility:hidden)
    const R = rig("legacy");
    const present = h(R.doc, "div", { id: "present", class: "pr-notes-on" });
    const pre = h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, "$ ls\n"));
    present.appendChild(h(R.doc, "div", { class: "pr-notes" }, h(R.doc, "div", { class: "pr-notes-body" }, pre)));
    R.doc.body.appendChild(present);
    R.doc.body.classList.add("presenting");
    R.C.arm(present);
    let host = null;
    const orig = present.appendChild.bind(present);
    present.appendChild = n => { if (n.tagName === "TEXTAREA") host = "present"; return orig(n); };
    R.dispatch("click", pre.querySelector("button"));
    await R.settle();
    eq("클립보드: 발표 중 textarea 는 #present 안", [host, R.doc.copied], ["present", ["ls"]]);
  }

  // ---- 누름이 발표·판서·끌기로 새지 않는다(문서 붙잡기 단계에서 전파를 막는다)
  {
    const R = rig();
    const pre = h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, "$ ls\n"));
    R.doc.body.appendChild(pre);
    R.C.arm(R.doc.body);
    const b = pre.querySelector("button");
    const seen = [];
    for (const t of ["pointerdown", "mousedown", "touchstart", "contextmenu", "click"]) R.inner.push({ type: t, fn: () => seen.push(t) });
    R.dispatch("pointerdown", b, { pointerType: "mouse", pointerId: 1, clientX: 0, clientY: 0 });
    R.dispatch("mousedown", b);
    R.dispatch("touchstart", b);
    const cm = R.dispatch("contextmenu", b);
    eq("누름: 단추의 pointerdown·mousedown·touchstart·contextmenu 는 안쪽 처리기로 가지 않는다", seen, []);
    ok("누름: 마우스 오른쪽 클릭의 contextmenu 기본 메뉴는 그대로(전파만 막는다)", !cm.prevented && cm.stopped);
    // 터치 누르기 중의 contextmenu(길게 누르기 메뉴)는 막는다 — 같은 단추일 때만
    const pre2 = h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, "$ pwd\n"));
    R.doc.body.appendChild(pre2);
    R.C.arm(R.doc.body);
    const b2 = pre2.querySelector("button");
    const t = { pointerType: "touch", pointerId: 9, clientX: 0, clientY: 0 };
    R.dispatch("pointerdown", b, t);
    ok("누름: 터치 누르기 중 그 단추의 contextmenu 기본 메뉴를 막는다", R.dispatch("contextmenu", b).prevented);
    ok("누름: 터치 누르기 중이어도 다른 단추의 contextmenu 는 막지 않는다", !R.dispatch("contextmenu", b2).prevented);
    R.tick(520); // 길게 누르기 문턱을 넘긴다
    R.tick(400); // 문턱 뒤에도 더 누르고 있다가 뗀다 — 1초는 뗀 때부터 센다
    R.dispatch("pointerup", b, t);
    await R.settle();
    R.tick(900);
    ok("누름: 길게 누른 뒤 1초 안에 늦게 온 contextmenu 도 막는다", R.dispatch("contextmenu", b).prevented);
    ok("누름: 길게 누른 뒤 1초 안이어도 다른 단추의 contextmenu 는 막지 않는다", !R.dispatch("contextmenu", b2).prevented);
    R.tick(200);
    ok("누름: 길게 누른 뒤 1초가 지나면 contextmenu 를 막지 않는다", !R.dispatch("contextmenu", b).prevented);
    R.dispatch("pointerdown", b, t);
    R.tick(520);
    R.dispatch("pointerup", b, t);
    await R.settle();
    R.dispatch("pointerdown", b, { pointerType: "mouse", pointerId: 1, clientX: 0, clientY: 0 });
    ok("누름: 길게 누른 바로 뒤라도 새 마우스 누르기의 오른쪽 클릭 메뉴는 그대로", !R.dispatch("contextmenu", b).prevented);
    R.tick(2000);
    R.doc.copied.length = 0; R.toasts.length = 0;
    const p = h(R.doc, "p", {}, "본문");
    R.doc.body.appendChild(p);
    R.dispatch("pointerdown", p, { pointerType: "mouse", pointerId: 2 });
    R.dispatch("mousedown", p);
    eq("누름: 단추 밖 누르기는 그대로 간다", seen, ["pointerdown", "mousedown"]);
  }

  // ---- 길게 누르기(터치): 500ms 넘게 누르고 떼면 전체, 뒤따르는 click 은 먹는다. 짧게 누르면 click 이 명령만. 움직이면 취소.
  {
    const R = rig();
    const pre = h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, "$ ls\nout\n"));
    R.doc.body.appendChild(pre);
    R.C.arm(R.doc.body);
    const b = pre.querySelector("button");
    const down = { pointerType: "touch", pointerId: 7, clientX: 10, clientY: 10 };
    R.dispatch("pointerdown", b, down);
    R.tick(520);
    const up = R.dispatch("pointerup", b, down);
    await R.settle();
    eq("길게 누르기: 떼는 순간 블록 전체", R.doc.copied, ["$ ls\nout\n"]);
    eq("길게 누르기: 알림 「전체를 복사했습니다」", R.toasts, ["전체를 복사했습니다"]);
    ok("길게 누르기: pointerup 전파를 막는다", up.stopped);
    const c = R.dispatch("click", b);
    await R.settle();
    ok("길게 누르기: 뒤따르는 click 은 두 번 복사하지 않는다(먹는다)", R.doc.copied.length === 1 && c.prevented && c.stopped, R.doc.copied);
    R.dispatch("click", b);
    await R.settle();
    eq("길게 누르기 뒤 다음 click 은 다시 복사(명령만)", R.doc.copied[1], "ls");
    // 짧게 누르기(탭) — 떼는 때는 복사하지 않고(떼기도 막지 않는다) 뒤따르는 click 이 명령만 복사한다
    R.dispatch("pointerdown", b, down);
    R.tick(200);
    const tapUp = R.dispatch("pointerup", b, down);
    await R.settle();
    ok("짧게 누르기(탭): 떼는 때는 복사하지 않고 pointerup 도 막지 않는다", R.doc.copied.length === 2 && !tapUp.stopped && !tapUp.prevented, R.doc.copied);
    const tapClick = R.dispatch("click", b);
    await R.settle();
    eq("짧게 누르기(탭): 뒤따르는 click 이 명령만 복사(한 번)", [R.doc.copied.length, R.doc.copied[2], tapClick.prevented], [3, "ls", true]);
    // 움직이면 길게 누르기가 아니다 — 떼는 때 복사하지 않고 click 이 명령만 복사
    R.dispatch("pointerdown", b, down);
    R.dispatch("pointermove", b, { pointerId: 7, clientX: 40, clientY: 10 });
    R.tick(600);
    R.dispatch("pointerup", b, down);
    await R.settle();
    eq("길게 누르기: 10px 넘게 움직이면 아니다 — 떼는 때 복사 없음", R.doc.copied.length, 3);
    R.dispatch("click", b);
    await R.settle();
    eq("움직인 누르기의 click 은 명령만", [R.doc.copied.length, R.doc.copied[3]], [4, "ls"]);
    // pointercancel 은 취소
    R.dispatch("pointerdown", b, down);
    R.dispatch("pointercancel", b, { pointerId: 7 });
    R.tick(600);
    R.dispatch("pointerup", b, down);
    await R.settle();
    eq("길게 누르기: pointercancel 이면 복사하지 않는다(탭도 아니다)", R.doc.copied.length, 4);
    // 마우스는 길게 눌러도 길게 누르기가 아니다(Alt 로 전체)
    R.dispatch("pointerdown", b, { pointerType: "mouse", pointerId: 1, clientX: 0, clientY: 0 });
    R.tick(900);
    R.dispatch("pointerup", b, { pointerType: "mouse", pointerId: 1 });
    R.dispatch("click", b);
    await R.settle();
    eq("마우스 오래 누르기는 보통 click(명령만)", [R.doc.copied.length, R.doc.copied[4]], [5, "ls"]);
    const mouseOnly = R.dispatch("pointerup", b, { pointerType: "mouse", pointerId: 1 });
    await R.settle();
    ok("마우스 pointerup 만으로는 복사하지 않는다(click 몫)", R.doc.copied.length === 5 && !mouseOnly.stopped, R.doc.copied);
    // 먹기 표지는 잠시 뒤 풀린다(click 이 오지 않은 경우)
    R.dispatch("pointerdown", b, down);
    R.tick(520);
    R.dispatch("pointerup", b, down);
    await R.settle();
    R.tick(1000);
    R.dispatch("click", b);
    await R.settle();
    eq("길게 누르기 뒤 click 이 늦게 오면(0.8초 넘음) 먹지 않는다", R.doc.copied.slice(5), ["$ ls\nout\n", "ls"]);
  }

  // ---- 터치·펜 탭은 click 경로다 — 떼는 때 복사하지 않고 단추로 온 click 이 복사한다(체크 아이콘). 단추 옆 대상의 click 은 먹지 않는다
  {
    const R = rig();
    const pre = h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, "$ ls\nout\n"));
    const side = h(R.doc, "p", {});
    R.doc.body.appendChild(pre);
    R.doc.body.appendChild(side);
    R.C.arm(R.doc.body);
    const b = pre.querySelector("button");
    let sideClicks = 0;
    R.inner.push({ type: "click", fn: e => { if (e.target === side) sideClicks++; } });
    for (const kind of ["touch", "pen"]) {
      const t = { pointerType: kind, pointerId: kind === "pen" ? 9 : 7, clientX: 116, clientY: 116 };
      R.dispatch("pointerdown", b, t);
      R.tick(100);
      R.dispatch("pointerup", b, t);
      await R.settle();
      const n = R.doc.copied.length;
      R.dispatch("click", b);
      await R.settle();
      eq(kind + " 탭: 단추로 온 click 이 명령만 한 번 복사", R.doc.copied.slice(n), ["ls"]);
    }
    ok("탭: 체크 아이콘으로 바뀐다(copied)", b.classList.contains("copied") && b.innerHTML.includes("M20 6 9 17l-5-5"));
    const sc = R.dispatch("click", side);
    ok("탭 뒤 단추 옆 대상의 click 은 먹지 않는다(옆 대상이 받는다)", !sc.prevented && sideClicks === 1 && R.doc.copied.length === 2, sideClicks);
  }

  // ---- 호스트 쓰기(setWriter — itda-hyve-ios#91)·문구·길게 누르기 문턱(2026-12-02 사용자 결정)
  {
    const R = rig("api");
    const pre = h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, "$ ls\nout\n"));
    R.doc.body.appendChild(pre);
    R.C.arm(R.doc.body);
    const b = pre.querySelector("button");
    const got = [];
    let ret = true;
    const W = t => { got.push(t); return typeof ret === "function" ? ret() : ret; };
    R.C.setWriter(W);
    R.C.setWriter(W); // 같은 함수로 다시 걸어도 된다
    const touch = { pointerType: "touch", pointerId: 7, clientX: 10, clientY: 10 };
    const reset = () => { got.length = 0; R.toasts.length = 0; R.doc.copied.length = 0; R.tick(2000); };
    // 탭(click) — 호스트 쓰기 한 번, 브라우저 길은 쓰지 않는다
    R.dispatch("click", b);
    await R.settle();
    eq("쓰기 연결·탭: writer 한 번(명령만)·브라우저 클립보드 안 씀·「복사했습니다」", [got, R.doc.copied, R.toasts], [["ls"], [], ["복사했습니다"]]);
    ok("쓰기 연결·탭: 체크 아이콘", b.classList.contains("copied"));
    reset();
    R.dispatch("click", b, { altKey: true });
    await R.settle();
    eq("쓰기 연결·Alt: 블록 전체·「전체를 복사했습니다」", [got, R.toasts], [["$ ls\nout\n"], ["전체를 복사했습니다"]]);
    reset();
    // 길게 누르기 — 문턱에서 손을 떼기 전에 바로 복사
    R.dispatch("pointerdown", b, touch);
    R.tick(499);
    await R.settle();
    ok("쓰기 연결·길게: 문턱 전에는 복사하지 않는다", got.length === 0 && !b.classList.contains(R.C.HELD), got);
    R.tick(2);
    await R.settle();
    eq("쓰기 연결·길게: 문턱(500ms)에서 떼기 전에 전체 복사 한 번·「전체를 복사했습니다」", [got, R.toasts], [["$ ls\nout\n"], ["전체를 복사했습니다"]]);
    ok("쓰기 연결·길게: 문턱에서 체크 아이콘(눌림 확정 모양은 아님)", b.classList.contains("copied") && !b.classList.contains(R.C.HELD));
    R.tick(1000); // 오래 누르고 있어도
    const up = R.dispatch("pointerup", b, touch);
    await R.settle();
    ok("쓰기 연결·길게: 떼기는 아무것도 하지 않고 먹는다(중복 없음)", got.length === 1 && up.stopped && up.prevented, got);
    const c = R.dispatch("click", b);
    await R.settle();
    ok("쓰기 연결·길게: 뒤따르는 click 도 먹는다(뗀 때부터 잰다 — 1.5초 누른 뒤에도)", got.length === 1 && c.prevented && c.stopped, got);
    R.dispatch("click", b);
    await R.settle();
    eq("쓰기 연결·길게 뒤 다음 click 은 다시 탭 복사", got, ["$ ls\nout\n", "ls"]);
    reset();
    // 먹기는 뗀 때부터 EAT_MS(0.8초) — 그 뒤 늦게 온 click 은 탭으로 복사한다
    R.dispatch("pointerdown", b, touch);
    R.tick(520);
    R.dispatch("pointerup", b, touch);
    R.tick(900);
    R.dispatch("click", b);
    await R.settle();
    eq("쓰기 연결·길게 뒤 0.8초 넘어 온 click 은 먹지 않는다", got, ["$ ls\nout\n", "ls"]);
    reset();
    // 문턱 전에 뗀 누르기는 탭이다
    R.dispatch("pointerdown", b, touch);
    R.tick(300);
    R.dispatch("pointerup", b, touch);
    R.dispatch("click", b);
    await R.settle();
    eq("쓰기 연결·문턱 전 뗌: click 으로 명령만·「복사했습니다」", [got, R.toasts], [["ls"], ["복사했습니다"]]);
    reset();
    // 문턱에서 복사한 뒤 손가락이 움직여도(누르기 끝) click 은 먹는다
    R.dispatch("pointerdown", b, touch);
    R.tick(520);
    R.dispatch("pointermove", b, { pointerId: 7, clientX: 60, clientY: 10 });
    R.dispatch("click", b);
    await R.settle();
    ok("쓰기 연결·문턱 뒤 움직임: 복사는 한 번, 뒤 click 은 먹는다", got.length === 1, got);
    reset();
    // 실패 — false·Promise false·throw·reject·true 가 아닌 값
    const failMsg = "복사하지 못했습니다 — 앱이 클립보드 쓰기를 거절했습니다";
    for (const [name, r] of [["false", false], ["Promise false", () => Promise.resolve(false)], ["throw", () => { throw new Error("x"); }],
      ["reject", () => Promise.reject(new Error("x"))], ["undefined", () => undefined]]) {
      ret = r;
      R.dispatch("click", b);
      await R.settle(); await R.settle();
      ok("쓰기 연결 실패(" + name + "): 실패 알림·× 아이콘·브라우저 길로 넘어가지 않는다",
        R.toasts.join() === failMsg && b.classList.contains("failed") && got.length === 1 && R.doc.copied.length === 0, [R.toasts, got]);
      reset();
    }
    ret = () => Promise.resolve(true);
    R.dispatch("click", b);
    await R.settle(); await R.settle();
    eq("쓰기 연결·Promise true: 성공", R.toasts, ["복사했습니다"]);
    reset();
    // 푼다 — 브라우저 길로 돌아온다
    R.C.setWriter(null);
    R.dispatch("click", b);
    await R.settle();
    eq("setWriter(null): 브라우저 클립보드로 쓴다", [got, R.doc.copied], [[], ["ls"]]);
    reset();
    R.C.setWriter("아님");
    R.dispatch("click", b);
    await R.settle();
    eq("setWriter(함수 아님): 걸리지 않는다", [got, R.doc.copied], [[], ["ls"]]);
    reset();
    // writer 없음 — 문턱에서 눌림 확정 모양, 뗄 때 복사
    R.dispatch("pointerdown", b, touch);
    R.tick(520);
    await R.settle();
    ok("쓰기 없음·길게: 문턱에서는 복사하지 않고 눌림 확정 모양(held)", R.doc.copied.length === 0 && b.classList.contains(R.C.HELD), R.doc.copied);
    R.dispatch("pointerup", b, touch);
    await R.settle();
    ok("쓰기 없음·길게: 뗄 때 전체 복사·「전체를 복사했습니다」·모양을 거둔다", R.doc.copied.join() === "$ ls\nout\n" && R.toasts.join() === "전체를 복사했습니다" && !b.classList.contains(R.C.HELD),
      [R.doc.copied, R.toasts]);
    reset();
    R.dispatch("pointerdown", b, touch);
    R.tick(520);
    R.dispatch("pointercancel", b, { pointerId: 7 });
    R.dispatch("pointerup", b, touch);
    await R.settle();
    ok("쓰기 없음·길게 뒤 취소: 복사 없음·모양을 거둔다", R.doc.copied.length === 0 && !b.classList.contains(R.C.HELD), R.doc.copied);
  }
  {
    // 코드 글을 읽다 깨지면 「코드 글을 읽지 못했습니다」
    const R = rig("api");
    const pre = h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, "$ ls\n"));
    R.doc.body.appendChild(pre);
    R.C.arm(R.doc.body);
    const b = pre.querySelector("button");
    pre.querySelector("code").getAttribute = () => { throw new Error("깨짐"); };
    R.dispatch("click", b);
    await R.settle();
    eq("실패 까닭: 코드 글을 읽지 못함", R.toasts, ["복사하지 못했습니다 — 코드 글을 읽지 못했습니다"]);
  }

  // ---- 1회차 [1] 줄 번호 없는 중첩 pre(인용 안 — mdoc 은 data-line 을 달지 않는다)를 실제 splitPre 로 나눠도 블록마다 모은다
  {
    const R = rig();
    global.document = R.doc; // splitPre 는 전역 document 로 조각을 만든다
    const stage = new El("div", R.doc);
    const lineCount = el => el.textContent.replace(/\n$/, "").split("\n").length;
    const fits = () => lineCount(stage.childNodes[stage.childNodes.length - 1]) <= 3; // 한 쪽에 3줄(pager_split.cjs 와 같은 대역)
    const shallow = (el, cont) => { const c = el.cloneNode(false); if (cont) { c.removeAttribute("id"); c.classList.add("cont"); } return c; };
    const splitPre = Function("shallow", "fits", "parent", splitSource() + "\nreturn splitPre;")(shallow, fits);
    const split = pre => { const out = []; for (let n = pre; n;) { stage.childNodes = []; const r = splitPre(n, stage); if (!r) { out.push(n); break; } out.push(r.head); n = r.tail; } return out; };
    const A = "$ make \\\n  all\nbuild ok\n$ make test\npass\n$ ls\na.txt\n", B = "$ echo b1\nb1\n$ echo b2\nb2\nx\ny\n$ tail\n";
    const pa = split(h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, A)));
    const pb = split(h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, B)));
    ok("중첩 pre: 둘 다 셋 이상 조각으로 나뉜다", pa.length >= 3 && pb.length >= 3, [pa.length, pb.length]);
    const ida = pa.map(p => p.getAttribute("data-split-of")), idb = pb.map(p => p.getAttribute("data-split-of"));
    ok("중첩 pre: 조각마다 같은 블록 표지, 두 블록은 다른 값", ida.every(v => v && v === ida[0]) && idb.every(v => v && v === idb[0]) && ida[0] !== idb[0], [ida, idb]);
    // 쪽마다 인용의 조각(cont)으로 놓는다 — A 의 끝 조각과 B 의 첫 조각은 같은 쪽 인용 안에 이웃한다
    const bq = (cont, ...kids) => h(R.doc, "blockquote", cont ? { class: "cont" } : {}, ...kids);
    const page = (...kids) => h(R.doc, "div", { class: "page" }, h(R.doc, "div", { class: "page-body" }, ...kids));
    const pagesKids = [page(bq(false, pa[0]))];
    for (let i = 1; i < pa.length - 1; i++) pagesKids.push(page(bq(true, pa[i])));
    pagesKids.push(page(bq(true, pa[pa.length - 1], pb[0])));
    for (let i = 1; i < pb.length; i++) pagesKids.push(page(bq(true, pb[i])));
    const pages = h(R.doc, "div", { class: "pages" }, ...pagesKids);
    R.doc.body.appendChild(pages);
    eq("중첩 pre: A 의 어느 조각에서든 A 의 명령만", pa.map(p => R.C.copyPlan(p, false).text), pa.map(() => "make \\\n  all\nmake test\nls"));
    eq("중첩 pre: A 의 어느 조각에서든 전체는 A 원문", pa.map(p => R.C.copyPlan(p, true).text), pa.map(() => A));
    eq("중첩 pre: B 의 어느 조각에서든 B 의 명령만", pb.map(p => R.C.copyPlan(p, false).text), pb.map(() => "echo b1\necho b2\ntail"));
    eq("중첩 pre: B 의 어느 조각에서든 전체는 B 원문", pb.map(p => R.C.copyPlan(p, true).text), pb.map(() => B));
    eq("중첩 pre: 다른 블록의 뒷조각(cont)은 이웃해도 잇지 않는다", R.C.sameBlock(pa[pa.length - 1], pb[1]), false);
    const one = h(R.doc, "pre", { "data-split-of": "x" }, h(R.doc, "code", {}, "a\n"));
    const plain = h(R.doc, "pre", { class: "cont", "data-body-line": "2" }, h(R.doc, "code", {}, "b\n"));
    one.setAttribute("data-body-line", "1");
    eq("중첩 pre: 한쪽만 블록 표지가 있으면 잇지 않는다(줄 번호가 맞아도)", R.C.sameBlock(one, plain), false);
    const lined = split(h(R.doc, "pre", { "data-line": "10" }, h(R.doc, "code", { class: "language-console" }, A)));
    ok("중첩 pre: 줄 번호가 있는 블록에는 블록 표지를 달지 않는다(줄 번호로 잇는다)", lined.length >= 3 && lined.every(p => p.getAttribute("data-split-of") === null && p.getAttribute("data-body-line")),
      lined.map(p => [p.getAttribute("data-split-of"), p.getAttribute("data-body-line")]));
  }

  // ---- 2회차 [3] 블록 표지는 같은 입력이면 같은 값 — 예비 나눔·전체 재생성·일부 다시 나눔. 글자가 같은 두 블록도 섞이지 않는다
  {
    const R = rig();
    global.document = R.doc;
    const stage = new El("div", R.doc);
    let cap = 3;
    const lineCount = el => el.textContent.replace(/\n$/, "").split("\n").length;
    const fits = () => lineCount(stage.childNodes[stage.childNodes.length - 1]) <= cap;
    const shallow = (el, cont) => { const c = el.cloneNode(false); if (cont) { c.removeAttribute("id"); c.classList.add("cont"); } return c; };
    const splitPre = Function("shallow", "fits", "parent", splitSource() + "\nreturn splitPre;")(shallow, fits);
    const split = pre => { const out = []; for (let n = pre; n;) { stage.childNodes = []; const r = splitPre(n, stage); if (!r) { out.push(n); break; } out.push(r.head); n = r.tail; } return out; };
    const T = Array.from({ length: 12 }, (_, i) => (i % 3 ? "out " : "$ cmd ") + i).join("\n") + "\n";
    const fresh = t => h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, t));
    const marks = ps => ps.map(p => [p.getAttribute("data-split-of"), p.getAttribute("data-split-at")]);
    const first = split(fresh(T));
    split(fresh("$ 다른 블록 하나\nx\ny\nz\nw\n")); // 사이에 다른 블록을 나눠도(예비 나눔 등) 값이 밀리지 않는다
    const again = split(fresh(T));
    eq("표지: 같은 입력을 새 DOM 으로 다시 나누면 같은 값(전체 재생성·예비 나눔)", marks(again), marks(first));
    ok("표지: 상대 줄은 0 부터 조각 줄 수만큼", first.every((p, i) => +p.getAttribute("data-split-at") === first.slice(0, i).reduce((s, q) => s + lineCount(q), 0)), marks(first));
    const other = split(fresh(T.replace("cmd 0", "cmd 0!")));
    ok("표지: 다른 글자의 블록은 다른 지문", other[0].getAttribute("data-split-of") !== first[0].getAttribute("data-split-of"));
    // 일부 다시 나눔: 첫 판의 앞 조각은 그대로 두고, 둘째 조각부터를 다른 쪽 높이(2줄)로 다시 나눈다 — 첫 판 조각과 이어진다
    cap = 2;
    const tailPre = first[1].cloneNode(true); // 둘째 조각(원래 블록의 뒷부분) 사본
    tailPre.textContent = ""; tailPre.appendChild(h(R.doc, "code", { class: "language-console" }, first.slice(1).map(p => p.textContent).join("")));
    const re = split(tailPre);
    ok("표지: 뒷부분을 다시 나눠도 지문 그대로·상대 줄 이어 셈", re.every(p => p.getAttribute("data-split-of") === first[0].getAttribute("data-split-of")) && re[0].getAttribute("data-split-at") === first[1].getAttribute("data-split-at"), marks(re));
    const pg = (...k) => h(R.doc, "div", { class: "page" }, h(R.doc, "div", { class: "page-body" }, h(R.doc, "blockquote", {}, ...k)));
    const mixed = h(R.doc, "div", { class: "pages" }, pg(first[0]), ...re.map(p => pg(p)));
    R.doc.body.appendChild(mixed);
    eq("표지: 첫 판 앞 조각 + 다시 나눈 조각 → 원래 블록 전체", R.C.copyPlan(re[re.length - 1], true).text, T);
    // 글자가 같은 두 블록 A·A' 가 이어 놓여도 각자 자기 블록만
    cap = 3;
    const a1 = split(fresh(T)), a2 = split(fresh(T));
    const twin = h(R.doc, "div", { class: "pages" }, ...a1.concat(a2).map(p => pg(p)));
    R.doc.body.appendChild(twin);
    eq("표지: 글자가 같은 두 블록은 어느 조각에서든 블록 하나만(두 번 잇지 않음)", a1.concat(a2).map(p => R.C.copyPlan(p, true).text === T), a1.concat(a2).map(() => true));
    eq("표지: 상대 줄이 맞지 않으면 지문이 같아도 잇지 않는다", R.C.sameBlock(a1[a1.length - 1], a2[1]), false);
  }

  // ---- 1회차 [3] 길게 누른 뒤 click 이 오지 않고 새로 짧게 누르면 그 click 은 먹지 않는다
  {
    const R = rig();
    const pre = h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, "$ ls\nout\n"));
    R.doc.body.appendChild(pre);
    R.C.arm(R.doc.body);
    const b = pre.querySelector("button");
    R.dispatch("pointerdown", b, { pointerType: "touch", pointerId: 1, clientX: 0, clientY: 0 });
    R.tick(510);
    R.dispatch("pointerup", b, { pointerType: "touch", pointerId: 1 });
    await R.settle();
    R.tick(120); // 호환 click 이 오지 않았다
    R.dispatch("pointerdown", b, { pointerType: "touch", pointerId: 2, clientX: 0, clientY: 0 });
    R.tick(80);
    R.dispatch("pointerup", b, { pointerType: "touch", pointerId: 2 });
    const c = R.dispatch("click", b);
    await R.settle();
    eq("새 탭: 0.8초 안이어도 새 누르기의 click 은 명령을 복사", R.doc.copied, ["$ ls\nout\n", "ls"]);
    ok("새 탭: click 기본 동작·전파는 막는다", c.prevented && c.stopped);
  }

  // ---- 1회차 [4] 발표 중 알림은 #present 안 상태 칸에(성공·실패), 청중 화면에는 없음
  function presentRig(clip, cls) {
    const R = rig(clip);
    const pre = h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, "$ ls\nout\n"));
    const npre = h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, "$ note\n"));
    // present.js 꼴: 지금 장(.pr-slide.pr-cur)·열린 노트(pr-notes-on)·발표 중 body.presenting
    const present = h(R.doc, "div", { id: "present", class: "pr-notes-on " + (cls || "") },
      h(R.doc, "div", { class: "pr-stage" }, h(R.doc, "div", { class: "pr-deck pages" }, h(R.doc, "div", { class: "page pr-slide pr-cur" }, h(R.doc, "div", { class: "page-body" }, pre)))),
      h(R.doc, "div", { class: "pr-notes" }, h(R.doc, "div", { class: "pr-notes-body" }, npre)));
    R.doc.body.appendChild(present);
    R.doc.body.classList.add("presenting");
    R.C.arm(present);
    const status = () => present.children.find(c => c.classList.contains("itda-codecopy-status")) || null;
    return { R, present, b: pre.querySelector("button"), nb: npre.querySelector("button"), status };
  }
  {
    const P = presentRig("api");
    P.R.dispatch("click", P.b);
    await P.R.settle();
    const s = P.status();
    ok("발표 상태 칸: 명령 복사 글이 #present 안에 보인다", s && s.textContent === "복사했습니다" && s.getAttribute("role") === "status" && s.getAttribute("hidden") === null,
      s && [s.textContent, [...s.attrs]]);
    P.R.tick(2000);
    ok("발표 상태 칸: 2초 뒤 숨는다", s.getAttribute("hidden") !== null);
    P.R.dispatch("click", P.nb, { altKey: true });
    await P.R.settle();
    ok("발표 상태 칸: 노트 단추(Alt — 전체)도 같은 칸에 「전체를 복사했습니다」 — 다시 보인다", P.status() === s && s.textContent === "전체를 복사했습니다" && s.getAttribute("hidden") === null);
  }
  {
    const P = presentRig("fail");
    P.R.dispatch("click", P.nb);
    await P.R.settle();
    const s = P.status();
    ok("발표 상태 칸: 실패 글(까닭 포함)이 보인다(bad)", s && s.textContent === "복사하지 못했습니다 — 브라우저가 클립보드 쓰기를 막았습니다" && s.classList.contains("bad"), s && s.textContent);
    ok("실패: 단추에 × 아이콘·failed 표지", P.nb.innerHTML === P.R.C.SVG_FAIL && P.nb.classList.contains("failed"));
    P.R.tick(1500);
    ok("실패: 1.5초 뒤 복사 아이콘으로 되돌아온다", P.nb.innerHTML === P.R.C.SVG_COPY && !P.nb.classList.contains("failed"));
  }
  {
    const P = presentRig("api", "pr-audience");
    P.R.dispatch("click", P.b);
    await P.R.settle();
    ok("청중 화면: 상태 칸을 만들지 않는다", P.status() === null);
    ok("청중 화면: 덱 단추는 쓰지 않는다(자격 없음)", P.R.doc.copied.length === 0, P.R.doc.copied);
  }

  // ---- 1회차 [5] 검은 화면: 덱 안 단추 자리 누르기는 발표로 가고 복사하지 않는다, 노트 단추는 그대로
  {
    const P = presentRig("api", "pr-black-on");
    const seen = [];
    for (const t of ["pointerdown", "mousedown", "click"]) P.R.inner.push({ type: t, fn: () => seen.push(t) });
    P.R.dispatch("pointerdown", P.b, { pointerType: "mouse", pointerId: 1, clientX: 0, clientY: 0 });
    P.R.dispatch("mousedown", P.b);
    const c = P.R.dispatch("click", P.b);
    await P.R.settle();
    eq("검은 화면: 덱 단추 누르기는 발표 처리기로 간다", seen, ["pointerdown", "mousedown", "click"]);
    ok("검은 화면: 클립보드 쓰기 0회·click 을 막지 않는다", P.R.doc.copied.length === 0 && !c.prevented, P.R.doc.copied);
    P.R.dispatch("click", P.nb);
    await P.R.settle();
    eq("검은 화면: 노트 단추는 그대로 복사", P.R.doc.copied, ["note"]);
  }

  // ---- 1회차 [6] 앞 판서 누르기의 click 이 오지 않아 lbEat 가 남아도 복사 click 이 먹히지 않는다
  {
    const P = presentRig("api");
    let lbEat = true; // 앞선 판서 누르기가 세운 표지(click 이 오지 않았다)
    const seen = [];
    // present.js 꼴: root 의 mousedown(onMouse)이 표지를 내리고 .itda-codecopy 는 거른다. 창 붙잡기 click(eatClick)은 표지가 서 있으면 먹는다
    P.R.inner.push({ type: "mousedown", fn: e => { lbEat = false; if (e.target.closest(".itda-codecopy")) return; seen.push("press"); } });
    P.R.inner.push({ type: "pointerdown", fn: () => seen.push("pointerdown") });
    P.R.winCap.push({ type: "click", fn: e => { if (lbEat) { lbEat = false; e.preventDefault(); e.stopPropagation(); } } });
    P.R.dispatch("pointerdown", P.b, { pointerType: "mouse", pointerId: 1, clientX: 0, clientY: 0 });
    P.R.dispatch("mousedown", P.b);
    P.R.dispatch("click", P.b);
    await P.R.settle();
    eq("판서 뒤: 첫 복사 click 이 먹히지 않는다", P.R.doc.copied, ["ls"]);
    eq("판서 뒤: 단추 누르기는 넘김·판서로 가지 않는다(pointerdown 은 막고 mousedown 은 onMouse 가 거른다)", seen, []);
  }

  // ---- 1회차 [7] 숨긴 textarea 로 복사한 뒤 포커스·선택을 되돌린다
  {
    const R = rig("api-fail");
    const pre = h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, "$ ls\n"));
    const input = h(R.doc, "input", {});
    input.selectionStart = 2; input.selectionEnd = 4; input.selectionDirection = "forward";
    R.doc.body.appendChild(pre); R.doc.body.appendChild(input);
    R.C.arm(R.doc.body);
    R.dispatch("click", pre.querySelector("button"));
    input.focus(); // 비동기 쓰기 결과를 기다리는 사이 다른 입력란으로 옮겼다 — 그 뒤 거절되어 대체 복사
    await R.settle();
    eq("포커스 되돌리기: 대체 복사 뒤 입력란 포커스·선택 그대로", [R.doc.copied, R.doc.activeElement === input, input.selRange], [["ls"], true, [2, 4]]);
  }
  {
    const R = rig("legacy");
    const pre = h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, "$ ls\n"));
    R.doc.body.appendChild(pre);
    R.C.arm(R.doc.body);
    const b = pre.querySelector("button");
    R.doc.sel.ranges = ["본문 선택"];
    b.focus();
    R.dispatch("click", b);
    await R.settle();
    eq("선택 되돌리기: 문서 선택 범위 그대로", R.doc.sel.ranges, ["본문 선택"]);
    ok("선택 되돌리기: 복사 단추에는 포커스를 돌려주지 않는다", R.doc.activeElement !== b && R.doc.copied[0] === "ls");
    // legacyCopy 자체의 약속(copy 의 blur 와 따로): 포커스가 복사 단추(near)에 있었으면 그 단추로 되돌리지 않는다
    b.focus();
    const done = R.C.legacyCopy(R.doc, "x", null, b);
    ok("legacyCopy: near(복사 단추)에는 포커스를 되돌리지 않는다", done && R.doc.activeElement !== b);
  }

  // ---- 2회차 [1] 길게 누르는 도중 검은 화면이 되면 쓰지 않는다(쓰기 직전 자격 검사) — 노트 단추는 쓴다
  {
    const P = presentRig("api");
    const t = { pointerType: "touch", pointerId: 3, clientX: 5, clientY: 5 };
    P.R.dispatch("pointerdown", P.b, t);
    P.R.tick(510);
    P.present.classList.add("pr-black-on"); // B 키·리모컨
    const up = P.R.dispatch("pointerup", h(P.R.doc, "div", { class: "pr-black" }), t);
    const c = P.R.dispatch("click", P.b);
    await P.R.settle();
    ok("누르는 사이 검은 화면: 덱 단추 쓰기 0회·알림 없음", P.R.doc.copied.length === 0 && P.status() === null && P.R.toasts.length === 0, [P.R.doc.copied, P.R.toasts]);
    ok("누르는 사이 검은 화면: 떼기·click 을 막지 않는다(발표로 간다)", !up.stopped && !c.prevented && !c.stopped);
    P.R.dispatch("pointerdown", P.nb, t);
    P.R.tick(510);
    P.R.dispatch("pointerup", P.nb, t);
    await P.R.settle();
    eq("검은 화면 위 노트 단추 길게 누르기는 쓰기 1회", P.R.doc.copied, ["$ note\n"]);
  }
  {
    // click 길도 같은 자격 검사를 거친다 — 덱 단추가 떨어진 뒤(장 교체) click 이 와도 쓰지 않는다
    const P = presentRig("api");
    const b = P.b;
    b.closest("pre").parentNode.removeChild(b.closest("pre"));
    const c = P.R.dispatch("click", b);
    await P.R.settle();
    ok("떨어진 단추의 click 은 쓰지 않고 막지도 않는다", P.R.doc.copied.length === 0 && !c.prevented);
    eq("copy: 자격이 없으면 null(쓰기 없음)", P.R.C.copy(P.R.C.context(b), false, {}), null);
  }

  // ---- 2회차 [2] 쓰기 응답을 기다리는 사이 노트가 바뀌어도 대체 복사·알림은 잡아 둔 발표 root 안에. 발표가 끝났으면 새 발표에 뜨지 않는다
  for (const execOK of [true, false]) {
    const P = presentRig("deferred");
    P.R.doc.execOK = execOK;
    P.R.dispatch("click", P.nb);
    const notes = P.nb.closest(".pr-notes-body");
    notes.removeChild(P.nb.closest("pre")); // present.js 가 장·단계를 넘겨 노트 본문을 갈았다 — 옛 단추를 실제로 떼어 낸다
    notes.appendChild(h(P.R.doc, "p", {}, "다음 노트"));
    ok("노트 교체 중(" + (execOK ? "대체 성공" : "대체 실패") + "): 옛 단추는 떨어졌고 단추에서 발표 root 를 찾을 수 없다", !P.nb.isConnected && P.nb.closest("#present") === null);
    P.R.pending.reject();
    await P.R.settle(); await P.R.settle();
    const s = P.status();
    ok("노트 교체 중(" + (execOK ? "대체 성공" : "대체 실패") + "): textarea 는 잡아 둔 #present 안", P.R.doc.taHosts.length === 1 && P.R.doc.taHosts[0] === P.present, P.R.doc.taHosts.map(x => x && x.tagName));
    ok("노트 교체 중(" + (execOK ? "대체 성공" : "대체 실패") + "): 알림이 그 발표 상태 칸에", s && s.textContent === (execOK ? "복사했습니다" : "복사하지 못했습니다 — 브라우저가 클립보드 쓰기를 막았습니다"), s && s.textContent);
  }
  // ---- 3회차 [3] 대체 textarea 자리(지금 포커스 받을 수 있는 곳)와 알릴 발표(잡아 둔 root 가 살아 있을 때만)는 따로 정한다
  {
    // 발표를 끝내 문서로 돌아옴(present.js stop — #present 를 떼고 body.presenting 을 내린다)
    const P = presentRig("deferred");
    P.R.dispatch("click", P.nb);
    P.R.doc.body.removeChild(P.present);
    P.R.doc.body.classList.remove("presenting");
    P.R.pending.reject();
    await P.R.settle(); await P.R.settle();
    ok("문서로 돌아온 뒤 거절: textarea 는 body·복사됨·옛 발표에 상태 칸 없음", P.R.doc.taHosts[0] === P.R.doc.body && P.R.doc.copied.join() === "note" && P.status() === null, [P.R.doc.taHosts.map(x => x && x.tagName), P.R.doc.copied]);
    eq("문서로 돌아온 뒤 거절: 토스트(문서에서 보인다)로 알린다", P.R.toasts, ["복사했습니다"]);
  }
  {
    // 곧바로 다른 발표를 엶 — body.presenting 은 그대로이고 새 #present 가 붙는다(body 직계 자식 textarea 는 가려져 고를 수 없다)
    const P = presentRig("deferred");
    P.R.dispatch("click", P.nb);
    P.R.doc.body.removeChild(P.present);
    const next = h(P.R.doc, "div", { id: "present" });
    P.R.doc.body.appendChild(next);
    eq("focusHost: 발표 중이면 지금 문서의 #present(새 발표)", P.R.C.focusHost() === next, true);
    P.R.pending.reject();
    await P.R.settle(); await P.R.settle();
    ok("새 발표가 열린 뒤 거절: textarea 는 새 #present 안이라 고를 수 있다 — 복사됨", P.R.doc.taHosts[0] === next && P.R.doc.copied.join() === "note", [P.R.doc.taHosts.map(x => x && x.getAttribute("id")), P.R.doc.copied]);
    ok("새 발표가 열린 뒤 거절: 새 발표·옛 root 모두 상태 칸 없음(textarea 도 치웠다)", next.children.length === 0 && P.status() === null, next.children.map(x => x.tagName));
  }
  {
    // 발표 밖 문서(body.presenting 아님)에 다른 화면의 #present 가 없으면 body
    const R = rig("legacy");
    eq("focusHost: 발표 중이 아니면 body", R.C.focusHost() === R.doc.body, true);
  }

  // ---- 3회차 [2] 요청 번호 — 앞 요청의 늦은 거절·완료는 대체 쓰기·알림(아이콘·상태 칸·토스트)을 하지 않는다
  {
    // 같은 단추에서 Alt+click(전체) 뒤 click(명령만) — 둘째가 먼저 되고 첫째가 늦게 거절
    const P = presentRig("deferred");
    P.R.dispatch("click", P.b, { altKey: true });
    P.R.dispatch("click", P.b);
    P.R.pendings[1].resolve();
    await P.R.settle(); await P.R.settle();
    P.R.pendings[0].reject();
    await P.R.settle(); await P.R.settle();
    eq("겹친 요청: 쓰기는 마지막 요청의 명령만(앞 요청의 대체 쓰기 없음)", P.R.doc.copied, ["ls"]);
    eq("겹친 요청: textarea 를 만들지 않았다", P.R.doc.taHosts.length, 0);
    ok("겹친 요청: 상태 칸·토스트·아이콘은 마지막 요청 결과 그대로", P.status().textContent === "복사했습니다" && P.R.toasts.join("|") === "복사했습니다" && P.b.classList.contains("copied") && !P.b.classList.contains("failed"),
      [P.status().textContent, P.R.toasts, P.b.getAttribute("class")]);
  }
  {
    // 앞 요청이 먼저 거절돼도 뒤 요청이 이미 시작했으면 대체 쓰기를 하지 않는다 / 앞 요청이 늦게 되어도 알림을 바꾸지 않는다
    const P = presentRig("deferred");
    P.R.dispatch("click", P.b, { altKey: true });
    P.R.dispatch("click", P.nb);
    P.R.pendings[0].reject();
    await P.R.settle(); await P.R.settle();
    ok("앞 요청 거절(뒤 요청 대기 중): 대체 쓰기·알림 없음", P.R.doc.copied.length === 0 && P.R.doc.taHosts.length === 0 && P.R.toasts.length === 0 && P.status() === null && !P.b.classList.contains("failed"));
    P.R.pendings[1].reject();
    await P.R.settle(); await P.R.settle();
    eq("뒤 요청 거절: 그 요청만 대체 쓰기", P.R.doc.copied, ["note"]);
    const R2 = presentRig("deferred");
    R2.R.dispatch("click", R2.b);
    R2.R.dispatch("click", R2.nb, { altKey: true });
    R2.R.pendings[1].resolve();
    await R2.R.settle();
    R2.R.pendings[0].resolve();
    await R2.R.settle();
    eq("앞 요청이 늦게 되어도 알림은 마지막 요청(Alt — 전체) 것 하나", R2.R.toasts, ["전체를 복사했습니다"]);
    ok("앞 요청이 늦게 되어도 앞 단추 아이콘은 바꾸지 않는다", !R2.b.classList.contains("copied"));
    // 자격 없는 복사는 번호를 올리지 않는다 — 앞 요청이 그대로 최신. click 길은 btnOf 가 먼저 거르므로 copy 까지 닿는 길(길게 누르는 사이
    // 노트를 접어 떼는 순간 copy 가 거절)로 본다
    const R3 = presentRig("deferred");
    R3.R.dispatch("click", R3.b);
    const t3 = { pointerType: "touch", pointerId: 9, clientX: 5, clientY: 5 };
    R3.R.dispatch("pointerdown", R3.nb, t3);
    R3.R.tick(510);
    R3.present.classList.remove("pr-notes-on"); // N — 노트 접기
    R3.R.dispatch("pointerup", R3.nb, t3);
    R3.R.pendings[0].resolve();
    await R3.R.settle();
    ok("자격 없는 복사(접힌 노트 떼기)는 번호를 올리지 않는다(앞 요청 알림 그대로)", R3.R.pendings.length === 1 && R3.R.toasts.join() === "복사했습니다", [R3.R.pendings.length, R3.R.toasts]);
  }

  // ---- 3회차 [1] copyable — 발표 안이면 지금 조작할 수 있는 단추만(실제 present.js 시험은 code_copy_present.cjs)
  {
    const P = presentRig("api");
    const slide = P.b.closest(".pr-slide");
    const cases3 = [];
    const check = (name, fn, undo, want) => { fn(); cases3.push([name, P.R.C.copyable(P.b), P.R.C.copyable(P.nb)]); undo(); return want; };
    const want = [
      check("지금 장", () => {}, () => {}, [true, true]),
      check("지난 장(pr-cur 없음)", () => slide.classList.remove("pr-cur"), () => slide.classList.add("pr-cur"), [false, true]),
      check("나가는 장(pr-out)", () => slide.classList.add("pr-out"), () => slide.classList.remove("pr-out"), [false, true]),
      check("한눈에 보기", () => P.present.classList.add("pr-grid-on"), () => P.present.classList.remove("pr-grid-on"), [false, true]),
      check("검은 화면", () => P.present.classList.add("pr-black-on"), () => P.present.classList.remove("pr-black-on"), [false, true]),
      check("노트 접힘", () => P.present.classList.remove("pr-notes-on"), () => P.present.classList.add("pr-notes-on"), [true, false]),
    ];
    eq("copyable: 장·노트·한눈에 보기·검은 화면 표", cases3, cases3.map((c, i) => [c[0], ...want[i]]));
    const thumb = h(P.R.doc, "div", { class: "pr-grid" }, h(P.R.doc, "div", { class: "page pr-slide pr-cur pr-static" }, h(P.R.doc, "pre", {}, h(P.R.doc, "code", {}, "x\n"), h(P.R.doc, "button", { class: "itda-codecopy" }))));
    P.present.appendChild(thumb);
    eq("copyable: 발표 안 덱·노트 밖(썸네일 사본) 단추는 거짓", P.R.C.copyable(thumb.querySelector("button")), false);
  }

  // ---- 2회차 [4]·3회차 [5] 거꾸로 고른 문서 선택은 anchor·focus 그대로 되돌린다(성공·실패) — 끝점은 글 노드·글자 오프셋
  for (const mode of ["legacy", "fail"]) {
    const R = rig(mode);
    const pre = h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, "$ ls\n"));
    const para = h(R.doc, "p", {}, "본문 글자");
    const tn = para.childNodes[0];
    R.doc.body.appendChild(pre); R.doc.body.appendChild(para);
    R.C.arm(R.doc.body);
    let bad = null;
    try { R.doc.sel.setBaseAndExtent(para, 4, para, 1); } catch (e) { bad = e.name; }
    eq("선택 대역: 요소 오프셋이 자식 수를 넘으면 IndexSizeError(실제 DOM 과 같다)", bad, "IndexSizeError");
    R.doc.sel.setBaseAndExtent(tn, 4, tn, 1); // 글 노드에서 뒤에서 앞으로(「글자」 앞까지)
    R.dispatch("click", pre.querySelector("button"));
    await R.settle();
    const s = R.doc.sel;
    eq("거꾸로 고른 선택(" + mode + "): 글 노드 anchor 4 → focus 1 그대로", [s.anchorNode === tn, s.anchorOffset, s.focusNode === tn, s.focusOffset], [true, 4, true, 1]);
  }

  // ---- 단순화(2회차 리뷰 P2-4·P3) Promise 호스트 쓰기는 요청마다 곧바로 차례대로 부르고(호스트가 그 차례로 확정한다 — 머리 주석 계약)
  // 알림은 최신 요청의 결과만. 호스트가 동결한 Error 를 던지거나 거절해도 실패 까닭은 「앱이 거절」 이다
  {
    const R = rig("api");
    const pre = h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, "$ ls\nout\n"));
    R.doc.body.appendChild(pre);
    R.C.arm(R.doc.body);
    const b = pre.querySelector("button");
    const calls = [], done = [];
    R.C.setWriter(t => { calls.push(t); return new Promise(res => done.push(res)); });
    R.dispatch("click", b);
    R.dispatch("click", b, { altKey: true });
    eq("Promise 쓰기: 앞 요청을 기다리지 않고 요청 차례대로 부른다", calls, ["ls", "$ ls\nout\n"]);
    done[1](true);
    await R.settle(); await R.settle();
    done[0](true);
    await R.settle(); await R.settle();
    eq("Promise 쓰기: 뒤 요청이 먼저 끝나고 앞 요청이 늦게 끝나도 알림은 최신 요청(Alt — 전체) 하나", R.toasts, ["전체를 복사했습니다"]);
    const R2 = rig("api");
    const pre2 = h(R2.doc, "pre", {}, h(R2.doc, "code", { class: "language-console" }, "$ ls\n"));
    R2.doc.body.appendChild(pre2);
    R2.C.arm(R2.doc.body);
    const b2 = pre2.querySelector("button");
    const app = "복사하지 못했습니다 — 앱이 클립보드 쓰기를 거절했습니다";
    // 같은 JS 실행 환경의 Error(앱 쓰기와 같은 창) — 다른 환경의 Error 는 instanceof 가 거짓이라 이 길을 지나지 않는다
    const frozen = () => R2.run('Object.freeze(new Error("write denied"))');
    R2.C.setWriter(() => { throw frozen(); });
    R2.dispatch("click", b2);
    await R2.settle(); await R2.settle();
    eq("동결된 Error 를 던진 쓰기: 「앱이 거절」", R2.toasts, [app]);
    R2.tick(2000);
    R2.toasts.length = 0;
    R2.C.setWriter(() => Promise.reject(frozen()));
    R2.dispatch("click", b2);
    await R2.settle(); await R2.settle();
    eq("동결된 Error 로 거절한 쓰기: 「앱이 거절」", R2.toasts, [app]);
  }

  // ---- 터미널에 입력(setDraft — itda-markdown#168, 3차에서 「터미널 초안에 담기」 를 바꿈): 건 호스트만, 명령을 고른 블록에만, 걸기·풀기 즉시, 끝 줄바꿈 없는 고른 명령,
  // true·Promise true 만 성공, 최신 요청만 알림, 발표 중 없음, 누르기가 복사·넘김으로 새지 않음, 쪽 나눔 조각
  {
    const R = rig("api");
    const D = pre => pre.children.find(c => c.tagName === "BUTTON" && c.classList.contains("itda-codedraft")) || null;
    const mk = (cls, t) => { const p = h(R.doc, "pre", {}, h(R.doc, "code", { class: cls }, t)); R.doc.body.appendChild(p); return p; };
    const cmd = mk("language-console", "$ ls\nout\n");
    const cont = mk("language-bash", "$ docker run \\\n  -p 80:80 \\\n  nginx\n$ ls\n");
    const bare = mk("language-bash", "npm install\nnpm test\n"); // 프롬프트 없는 여러 줄 셸 블록
    const py = mk("language-python", "$ ls\nprint(1)\n");     // 셸이 아닌 블록
    const empty = mk("language-console", "$ \nout\n");         // 빈 프롬프트뿐
    R.C.arm(R.doc.body);
    ok("초안: setDraft 없으면 단추가 없다", [cmd, cont, bare, py, empty].every(p => !D(p)));
    const got = [];
    let ret = true;
    const F = t => { got.push(t); return typeof ret === "function" ? ret() : ret; };
    R.C.setDraft(F);
    eq("초안: 걸면 이미 그린 블록 가운데 명령을 고른 블록에만 곧바로 단다(프롬프트 없는 여러 줄·셸 아님·빈 프롬프트 없음)",
      [cmd, cont, bare, py, empty].map(p => !!D(p)), [true, true, false, false, false]);
    const db = D(cmd);
    ok("초안: button.itda-codedraft type=button aria-label·title 「터미널에 입력」, 글자 없이 터미널 SVG",
      db.type === "button" && db.getAttribute("aria-label") === "터미널에 입력" && db.title === "터미널에 입력" && db.innerHTML === R.C.SVG_TERM && db.textContent === "");
    ok("초안: 복사 단추는 그대로 하나", cmd.children.filter(c => c.tagName === "BUTTON" && c.classList.contains("itda-codecopy")).length === 1);
    eq("초안: code 글자는 더럽히지 않는다", cmd.querySelector("code").textContent, "$ ls\nout\n");
    R.C.arm(R.doc.body);
    R.C.setDraft(F);
    eq("초안: 다시 arm·같은 함수로 다시 걸어도 단추는 하나(멱등)", cmd.children.filter(c => c.classList.contains("itda-codedraft")).length, 1);
    const later = mk("language-console", "$ pwd\n");
    R.C.arm(R.doc.body);
    ok("초안: 걸린 뒤 새로 arm 한 블록에도 단다", !!D(later));
    R.C.setDraft(null);
    ok("초안: setDraft(null) 이면 곧바로 모두 뗀다", [cmd, cont, later].every(p => !D(p)));
    R.C.setDraft("아님");
    ok("초안: 함수가 아니면 걸리지 않는다", !D(cmd));
    R.C.setDraft(F);
    const reset = () => { got.length = 0; R.toasts.length = 0; R.doc.copied.length = 0; R.tick(2000); };
    // 넘기는 글
    let ev = R.dispatch("click", D(cmd));
    await R.settle();
    eq("초안 click: 끝 줄바꿈 없는 고른 명령 한 번·「터미널에 입력했습니다」·클립보드는 건드리지 않는다",
      [got, R.toasts, R.doc.copied], [["ls"], ["터미널에 입력했습니다"], []]);
    ok("초안 click: 기본 동작·전파를 막고 포커스를 남기지 않는다", ev.prevented && ev.stopped && D(cmd).blurs >= 1);
    ok("초안 click: 잠깐 체크 아이콘 → 1.5초 뒤 터미널 아이콘", D(cmd).innerHTML === R.C.SVG_CHECK && D(cmd).classList.contains("copied") &&
      (R.tick(1500), D(cmd).innerHTML === R.C.SVG_TERM && !D(cmd).classList.contains("copied")));
    eq("초안: 넘긴 글이 copyPlan(pre, false) 고른 명령과 같다", got[0], R.C.copyPlan(cmd, false).text);
    reset();
    R.dispatch("click", D(cont));
    await R.settle();
    eq("초안 click: 이음·여러 명령은 줄바꿈이 든 글 그대로", got, ["docker run \\\n  -p 80:80 \\\n  nginx\nls"]);
    reset();
    R.dispatch("click", D(cmd), { altKey: true });
    await R.settle();
    eq("초안 Alt+click: 뜻이 없다 — 같은 고른 명령", [got, R.toasts], [["ls"], ["터미널에 입력했습니다"]]);
    reset();
    // 길게 누르기는 뜻이 없다 — 문턱이 지나도 넘기지 않고 복사도 하지 않는다
    const t7 = { pointerType: "touch", pointerId: 7, clientX: 0, clientY: 0 };
    R.dispatch("pointerdown", D(cmd), t7);
    R.tick(800);
    R.dispatch("pointerup", D(cmd), t7);
    await R.settle();
    eq("초안 길게 누르기: 문턱에서도 뗄 때도 넘기거나 복사하지 않는다", [got, R.doc.copied, R.toasts], [[], [], []]);
    reset();
    // 성공·실패
    const fail = "터미널에 입력하지 못했습니다 — 앱이 거절했습니다";
    for (const [name, r, good] of [["true", true, true], ["Promise true", () => Promise.resolve(true), true], ["false", false, false],
      ["Promise false", () => Promise.resolve(false), false], ["throw", () => { throw new Error("x"); }, false],
      ["reject", () => Promise.reject(new Error("x")), false], ["undefined", () => undefined, false], ["1(참 같은 값)", 1, false]]) {
      ret = r;
      R.dispatch("click", D(cmd));
      await R.settle(); await R.settle();
      ok("초안 결과(" + name + "): " + (good ? "성공 문구·체크" : "실패 문구·× 아이콘"),
        R.toasts.join() === (good ? "터미널에 입력했습니다" : fail) && D(cmd).classList.contains(good ? "copied" : "failed") &&
        D(cmd).innerHTML === (good ? R.C.SVG_CHECK : R.C.SVG_FAIL) && got.length === 1 && R.doc.copied.length === 0, [R.toasts, got]);
      reset();
    }
    // 3차(사용자 결정 2026-12-03 — 앱 확인 대화상자): 정확히 "cancel" 이면 알림 없이 단추를 원래대로. 비슷한 글은 실패다
    for (const [name, r] of [["cancel", "cancel"], ["Promise cancel", () => Promise.resolve("cancel")]]) {
      ret = r;
      R.dispatch("click", D(cmd));
      await R.settle(); await R.settle();
      ok("초안 결과(" + name + "): 알림 없음·터미널 아이콘 그대로·체크도 × 도 아님",
        R.toasts.length === 0 && D(cmd).innerHTML === R.C.SVG_TERM && !D(cmd).classList.contains("copied") && !D(cmd).classList.contains("failed") && got.length === 1, [R.toasts, got]);
      reset();
    }
    for (const [name, r] of [["CANCEL", "CANCEL"], ["cancelled", "cancelled"], ["{ cancel }", { cancel: true }]]) {
      ret = r;
      R.dispatch("click", D(cmd));
      await R.settle(); await R.settle();
      ok("초안 결과(" + name + "): 정확히 \"cancel\" 이 아니면 실패", R.toasts.join() === fail && D(cmd).classList.contains("failed"), R.toasts);
      reset();
    }
    // 실패 × 표시가 남은 단추를 다시 눌러 취소하면 × 를 거두고 원래대로(1.5초를 기다리지 않는다)
    ret = false;
    R.dispatch("click", D(cmd));
    await R.settle(); await R.settle();
    ret = "cancel";
    R.dispatch("click", D(cmd));
    await R.settle(); await R.settle();
    ok("초안 취소: 앞 실패의 × 를 곧바로 거둔다(실패 알림은 앞 요청의 것 하나)",
      R.toasts.join("|") === fail && D(cmd).innerHTML === R.C.SVG_TERM && !D(cmd).classList.contains("failed"), [R.toasts, D(cmd).innerHTML]);
    R.tick(1500);
    ok("초안 취소: 앞 실패의 되돌림 타이머가 남아 단추를 건드리지 않는다", D(cmd).innerHTML === R.C.SVG_TERM && !D(cmd).classList.contains("failed"));
    reset();
    {
      // 최신만: 앞 요청이 늦게 성공해도 더 새 요청이 취소였으면 아무것도 알리지 않는다. 앞 요청이 늦게 취소해도 최신 성공의 체크는 그대로
      const dq = [];
      ret = () => new Promise(res => dq.push(res));
      R.dispatch("click", D(cmd));
      R.dispatch("click", D(cmd));
      dq[1]("cancel");
      await R.settle(); await R.settle();
      dq[0](true);
      await R.settle(); await R.settle();
      ok("초안 취소 최신: 새 요청 취소 뒤 앞 요청의 늦은 성공은 알리지 않는다", R.toasts.length === 0 && D(cmd).innerHTML === R.C.SVG_TERM, R.toasts);
      reset();
      dq.length = 0;
      R.dispatch("click", D(cmd));
      R.dispatch("click", D(cmd));
      dq[1](true);
      await R.settle(); await R.settle();
      dq[0]("cancel");
      await R.settle(); await R.settle();
      ok("초안 취소 최신: 앞 요청의 늦은 취소는 최신 성공의 체크를 거두지 않는다",
        R.toasts.join() === "터미널에 입력했습니다" && D(cmd).innerHTML === R.C.SVG_CHECK && D(cmd).classList.contains("copied"), R.toasts);
      reset();
    }
    // 연타·늦은 응답 — 요청마다 곧바로 부르고, 알림은 최신 요청 하나
    const done = [];
    ret = () => new Promise(res => done.push(res));
    R.dispatch("click", D(cmd));
    R.dispatch("click", D(cont));
    eq("초안 연타: 앞 요청을 기다리지 않고 차례대로 부른다", got, ["ls", "docker run \\\n  -p 80:80 \\\n  nginx\nls"]);
    done[1](true);
    await R.settle(); await R.settle();
    done[0](false);
    await R.settle(); await R.settle();
    ok("초안 늦은 응답: 앞 요청의 늦은 실패는 알리지 않는다(최신 성공 하나·앞 단추 아이콘 그대로)",
      R.toasts.join("|") === "터미널에 입력했습니다" && D(cont).classList.contains("copied") && !D(cmd).classList.contains("failed"), R.toasts);
    reset();
    done.length = 0;
    R.dispatch("click", D(cmd));
    R.dispatch("click", D(cont));
    done[1](false);
    await R.settle(); await R.settle();
    done[0](true);
    await R.settle(); await R.settle();
    ok("초안 늦은 응답: 앞 요청의 늦은 성공도 알리지 않는다(최신 실패 하나)",
      R.toasts.join("|") === "터미널에 입력하지 못했습니다 — 앱이 거절했습니다" && !D(cmd).classList.contains("copied"), R.toasts);
    reset();
    // 초안 요청 번호는 복사 요청 번호와 따로 — 초안을 눌러도 앞서 누른 복사의 알림은 남는다
    ret = true;
    R.dispatch("click", cmd.querySelector("button.itda-codecopy"));
    R.dispatch("click", D(cmd));
    await R.settle(); await R.settle();
    eq("초안·복사 따로: 둘 다 알린다", R.toasts.slice().sort(), ["복사했습니다", "터미널에 입력했습니다"].sort());
    reset();
    // 누르기가 복사·넘김·판서로 새지 않는다
    const seen = [];
    // click 은 복사 단추처럼 문서 거품 단계의 위임 처리기가 받는다(발표의 click 은 present.js NOT_STAGE 가 거른다 — code_copy_present.cjs)
    for (const t of ["pointerdown", "mousedown", "touchstart", "contextmenu"]) R.inner.push({ type: t, fn: () => seen.push(t) });
    R.dispatch("pointerdown", D(cmd), { pointerType: "mouse", pointerId: 1, clientX: 0, clientY: 0 });
    R.dispatch("mousedown", D(cmd));
    R.dispatch("touchstart", D(cmd));
    const cm = R.dispatch("contextmenu", D(cmd));
    const ck = R.dispatch("click", D(cmd));
    await R.settle();
    eq("초안 누름: pointerdown·mousedown·touchstart·contextmenu 는 안쪽(발표·판서)으로 가지 않고, click 은 초안만(복사 없음)",
      [seen, R.doc.copied, got, ck.stopped && ck.prevented], [[], [], ["ls"], true]);
    ok("초안 누름: contextmenu 기본 메뉴는 막지 않는다(전파만)", cm.stopped && !cm.prevented);
    R.inner.length = 0;
    reset();
    // 발표 중(body.presenting): 가려진 원문 단추는 눌러도 넘기지 않는다(복사 단추의 copyable 과 같다)
    R.doc.body.classList.add("presenting");
    ev = R.dispatch("click", D(cmd));
    await R.settle();
    eq("초안 발표 중: 가려진 원문 단추는 넘기지도 알리지도 않는다", [got, R.toasts], [[], []]);
    // 5차(사용자 결정 2026-12-03): 발표 기기의 덱·노트(#present)에도 단다 — 복사 단추와 같은 자리·자격
    const present = h(R.doc, "div", { id: "present", class: "pr-notes-on" });
    const deckPre = h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, "$ ls deck\n"));
    const notePre = h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, "$ ls note\n"));
    const oldPre = h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-console" }, "$ ls old\n"));
    present.appendChild(h(R.doc, "div", { class: "pr-stage" }, h(R.doc, "div", { class: "pr-deck pages" },
      h(R.doc, "div", { class: "page pr-slide pr-cur" }, deckPre), h(R.doc, "div", { class: "page pr-slide" }, oldPre))));
    present.appendChild(h(R.doc, "div", { class: "pr-notes" }, h(R.doc, "div", { class: "pr-notes-body" }, notePre)));
    R.doc.body.appendChild(present);
    R.C.arm(present);
    ok("초안 발표: #present 안 덱·노트에도 복사 단추 옆에 단다(arm)", !!D(deckPre) && !!D(notePre) && !!deckPre.querySelector("button.itda-codecopy") && !!notePre.querySelector("button.itda-codecopy"));
    const pstatus = () => present.children.find(c => c.classList.contains("itda-codecopy-status")) || null;
    R.dispatch("click", D(deckPre));
    await R.settle(); await R.settle();
    const ps = pstatus();
    ok("초안 발표: 지금 장 덱 단추는 넘기고 토스트·발표 상태 칸에 「터미널에 입력했습니다」",
      JSON.stringify(got) === JSON.stringify(["ls deck"]) && R.toasts.join() === "터미널에 입력했습니다" && !!ps && ps.textContent === "터미널에 입력했습니다" && D(deckPre).classList.contains("copied"),
      [got, R.toasts, ps && ps.textContent]);
    reset();
    R.dispatch("click", D(notePre));
    await R.settle(); await R.settle();
    eq("초안 발표: 열린 노트 칸 단추도 넘긴다", got, ["ls note"]);
    reset();
    ret = false;
    R.dispatch("click", D(deckPre));
    await R.settle(); await R.settle();
    ok("초안 발표: 실패는 상태 칸에 실패 글(bad)", pstatus().textContent === "터미널에 입력하지 못했습니다 — 앱이 거절했습니다" && pstatus().classList.contains("bad"), pstatus().textContent);
    reset();
    ret = "cancel";
    pstatus().textContent = "";
    R.dispatch("click", D(deckPre));
    await R.settle(); await R.settle();
    ok("초안 발표: 취소는 상태 칸·토스트에 알리지 않는다", pstatus().textContent === "" && R.toasts.length === 0, [pstatus().textContent, R.toasts]);
    reset();
    ret = true;
    // 자격은 복사 단추와 같다: 지난 장·닫힌 노트·검은 화면의 덱·한눈에 보기·청중 화면이면 넘기지 않고, 누르기를 막지도 않는다(발표로 간다)
    const cases5 = [
      ["지난 장", D(oldPre), null],
      ["닫힌 노트", D(notePre), "-pr-notes-on"],
      ["검은 화면의 덱", D(deckPre), "pr-black-on"],
      ["한눈에 보기의 덱", D(deckPre), "pr-grid-on"],
      ["청중 화면의 덱", D(deckPre), "pr-audience"],
    ];
    for (const [name, b, cls] of cases5) {
      if (cls && cls[0] === "-") present.classList.remove(cls.slice(1)); else if (cls) present.classList.add(cls);
      const pd = R.dispatch("pointerdown", b, { pointerType: "mouse", pointerId: 1, clientX: 0, clientY: 0 });
      const ck = R.dispatch("click", b);
      await R.settle(); await R.settle();
      ok("초안 발표(" + name + "): 넘기지 않고 누르기·click 을 막지 않는다", got.length === 0 && R.toasts.length === 0 && !pd.stopped && !ck.prevented, [got, R.toasts, pd.stopped, ck.prevented]);
      if (cls && cls[0] === "-") present.classList.add(cls.slice(1)); else if (cls) present.classList.remove(cls);
      reset();
    }
    present.classList.add("pr-black-on");
    R.dispatch("click", D(notePre));
    await R.settle(); await R.settle();
    eq("초안 발표: 검은 화면 중 노트 칸 단추", got, ["ls note"]);
    present.classList.remove("pr-black-on");
    reset();
    // 발표 안 mousedown 은 발표 root 까지 보낸다(복사 단추와 같다 — eats 내리기). 다른 누르기는 문서 붙잡기 단계에서 막는다
    const md = R.dispatch("mousedown", D(deckPre));
    const pd2 = R.dispatch("pointerdown", D(deckPre), { pointerType: "mouse", pointerId: 1, clientX: 0, clientY: 0 });
    ok("초안 발표: 덱 단추 mousedown 은 막지 않고 pointerdown 은 막는다", !md.stopped && pd2.stopped, [md.stopped, pd2.stopped]);
    // 걸지 않은 호스트에는 없다
    R.C.setDraft(null);
    ok("초안 발표: setDraft 를 풀면 덱·노트 단추도 뗀다", !D(deckPre) && !D(notePre) && !!deckPre.querySelector("button.itda-codecopy"));
    R.C.setDraft(F);
    ok("초안 발표: 다시 걸면 덱·노트에 다시 단다", !!D(deckPre) && !!D(notePre));
    R.doc.body.removeChild(present);
    R.doc.body.classList.remove("presenting");
    R.dispatch("click", D(cmd));
    await R.settle();
    eq("초안: 발표가 끝나면 다시 넘긴다", got, ["ls"]);
    reset();
  }
  {
    // 쪽 나눔 조각 — 조각마다 단추가 있고 어느 조각에서 눌러도 모은 블록의 고른 명령. 노트 칸(문서 보기 .slide-note)도 같다
    const R = rig("api");
    const d = splitDoc(R.doc);
    R.C.arm(R.doc.body);
    const got = [];
    R.C.setDraft(t => { got.push(t); return true; });
    const D = pre => pre.children.find(c => c.classList.contains("itda-codedraft")) || null;
    ok("초안 조각: 앞·뒷조각·노트 조각 모두 단추", !!(D(d.a) && D(d.b) && D(d.lone) && D(d.n1) && D(d.n2)));
    R.dispatch("click", D(d.b));
    R.dispatch("click", D(d.a));
    R.dispatch("click", D(d.n2));
    await R.settle();
    eq("초안 조각: 뒷조각·앞조각 모두 이은 블록의 명령, 노트는 노트 안에서", got, ["make \\\n  all\nmake test", "make \\\n  all\nmake test", "note one\nnote two"]);
    // 조각이 출력뿐인 뒷조각이어도 모은 블록에 명령이 있으면 단다
    const R2 = rig("api");
    const code = (t) => h(R2.doc, "code", { class: "language-console" }, t);
    const a2 = h(R2.doc, "pre", { "data-body-line": "1" }, code("$ make\n"));
    const b2 = h(R2.doc, "pre", { class: "cont", "data-body-line": "2" }, code("out only\n"));
    R2.doc.body.appendChild(h(R2.doc, "div", { class: "pages" }, a2, b2));
    R2.C.setDraft(() => true); // 걸고 나서 arm 해도 단다
    R2.C.arm(R2.doc.body);
    ok("초안 조각: 출력뿐인 뒷조각도 모은 블록에 명령이 있으면 단다", !!b2.children.find(c => c.classList.contains("itda-codedraft")));
  }
  {
    // 2차(itda-markdown#168 — 사용자 결정 2026-12-03): 프롬프트 없는 한 줄 셸 블록에도 단다. 넘기는 글은 그 한 줄(앞뒤 공백 뗌)
    const R = rig("api");
    const got = [];
    R.C.setDraft(t => { got.push(t); return true; });
    const D = pre => pre.children.find(c => c.tagName === "BUTTON" && c.classList.contains("itda-codedraft")) || null;
    const mk = (lang, t) => { const p = h(R.doc, "pre", {}, h(R.doc, "code", { class: "language-" + lang }, t)); R.doc.body.appendChild(p); return p; };
    for (const [name, lang, src, want] of [
      ["한 줄 bash(깨지는 입력)", "bash", "ls -la\n", "ls -la"],
      ["앞뒤 빈 줄·공백", "bash", "\n  \n  npm install  \n\n", "npm install"],
      ["끝 줄바꿈 없음", "bash", "make", "make"],
      ["CRLF", "bash", "\r\nls\r\n", "ls"],
      ["console", "console", "uv run train.py\n", "uv run train.py"],
      ["shell-session", "shell-session", "git status\n", "git status"],
      ["sh", "sh", "echo hi\n", "echo hi"],
      ["zsh", "zsh", "brew install jq\n", "brew install jq"],
      ["pwsh 의 \\ 끝은 이음이 아님", "pwsh", "dir C:\\\n", "dir C:\\"],
      ["\\\\(짝) 끝은 이음이 아님", "bash", "echo a\\\\\n", "echo a\\\\"],
      ["$x 로 시작하는 한 줄", "bash", "$HOME/bin/run\n", "$HOME/bin/run"],
      ["두 줄", "bash", "npm install\nnpm test\n", null],
      ["빈 줄 낀 두 줄", "bash", "a\n\nb\n", null],
      ["주석 + 명령", "bash", "# 설치\nnpm install\n", null],
      ["주석 한 줄", "bash", "# 설치\n", null],
      ["\\ 이음", "bash", "docker run \\\n  nginx\n", null],
      ["\\ 로 끝나는 한 줄", "bash", "ls \\\n", null],
      ["pwsh ` 이음 한 줄", "pwsh", "Get-ChildItem `\n", null],
      ["빈 프롬프트만", "console", "$ \n", null],
      ["빈 블록", "bash", "\n\n", null],
      ["셸 아닌 한 줄(python)", "python", "print(1)\n", null],
      ["언어 이름 shell 은 셸 판정 밖(SHELLS 그대로)", "shell", "ls\n", null],
    ]) {
      const p = mk(lang, src);
      R.C.arm(R.doc.body);
      got.length = 0;
      if (D(p)) { R.dispatch("click", D(p)); await R.settle(); }
      eq("초안 한 줄: " + name, [!!D(p), got[0] === undefined ? null : got[0]], [want !== null, want]);
    }
    eq("초안 한 줄: oneLine 순수 함수", [R.C.oneLine("bash", " ls \n"), R.C.oneLine("python", "ls\n"), R.C.oneLine("bash", "a\nb")], ["ls", null, null]);
    // $ 프롬프트가 있는 블록은 지금 그대로 — 고른 명령(여러 줄이면 그대로)
    const pr = mk("console", "$ ls\n$ pwd\nout\n");
    R.C.arm(R.doc.body);
    got.length = 0;
    R.dispatch("click", D(pr));
    await R.settle();
    eq("초안 한 줄: $ 프롬프트 블록은 고른 명령 그대로(여러 줄)", got, ["ls\npwd"]);
    // 쪽 나눔 조각 — 모은 블록 기준: 한 줄 블록은 잘리지 않지만, 두 조각을 모으면 두 줄이라 어느 조각에도 달지 않는다
    const a = h(R.doc, "pre", { "data-body-line": "1" }, h(R.doc, "code", { class: "language-bash" }, "npm install\n"));
    const b = h(R.doc, "pre", { class: "cont", "data-body-line": "2" }, h(R.doc, "code", { class: "language-bash" }, "npm test\n"));
    R.doc.body.appendChild(h(R.doc, "div", { class: "pages" }, a, b));
    R.C.arm(R.doc.body);
    ok("초안 한 줄 조각: 모은 블록이 두 줄이면 앞·뒷조각 모두 없다", !D(a) && !D(b));
    const a2 = h(R.doc, "pre", { "data-body-line": "1" }, h(R.doc, "code", { class: "language-bash" }, "ls\n"));
    const b2 = h(R.doc, "pre", { class: "cont", "data-body-line": "2" }, h(R.doc, "code", { class: "language-bash" }, "\n"));
    R.doc.body.appendChild(h(R.doc, "div", { class: "pages" }, a2, b2));
    R.C.arm(R.doc.body);
    got.length = 0;
    if (D(b2)) { R.dispatch("click", D(b2)); await R.settle(); }
    ok("초안 한 줄 조각: 뒤 빈 줄뿐인 뒷조각을 모아도 한 줄 — 두 조각 모두 달고 뒷조각에서도 그 줄", !!D(a2) && !!D(b2) && got.join() === "ls", got);
  }

  console.log("R160 CODECOPY DONE cases=" + cases + " failed=" + failed);
  process.exit(failed ? 1 : 0);
})().catch(err => { console.log("오류 " + (err && err.stack || err)); process.exit(1); });
