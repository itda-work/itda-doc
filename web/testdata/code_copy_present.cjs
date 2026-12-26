// 코드 복사 단추(codecopy.js)를 실제 발표(present.js)와 함께 싣는 시험 — codecopy_test.go TestCodeCopyPresent 가
// 발표 소스 폴더(present.js·ink.js·inkshape.js·ask.js)와 codecopy.js 경로를 넘긴다. 가짜 DOM 은 present_ink.cjs 의 것을 줄여 옮기고
// #id 선택자·isConnected·붙잡기 단계(capture)·노트 HTML 의 pre 한 꼴만 더했다.
// 보는 것: 길게 누른 채 장을 넘기거나(next — 지난 장 DOM 은 남는다) 노트를 접거나(setNotes — DOM 은 남는다) 한눈에 보기·검은 화면이 되면
// 그 단추로는 쓰지 않고 떼기도 막지 않는다. 지금 장·열린 노트의 단추는 쓴다.
"use strict";
const fs = require("fs");
const vm = require("vm");
const path = require("path");
const [webDir, codecopyPath] = process.argv.slice(2);
let cases = 0, failed = 0;
function ok(name, cond, detail) {
  cases++;
  if (!cond) { failed++; console.log("실패 " + name + " — " + JSON.stringify(detail === undefined ? null : detail)); } else console.log("통과 " + name);
}
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

// ---- 가짜 DOM: 선택자는 tag·#id·.class·[attr] 와 쉼표 목록, 자손 결합자(빈칸)
function matchOne(e, sel) {
  const m = /^([a-z0-9]*)((?:[.#][\w-]+)*)((?:\[[\w-]+\])*)$/i.exec(sel.trim());
  if (!m || !e.classList) return false;
  if (m[1] && e.tag !== m[1].toLowerCase()) return false;
  for (const p of m[2].match(/[.#][\w-]+/g) || []) {
    if (p[0] === "." && !e.classList.contains(p.slice(1))) return false;
    if (p[0] === "#" && e.id !== p.slice(1)) return false;
  }
  for (const a of m[3].replace(/[\[\]]/g, " ").trim().split(/\s+/).filter(Boolean)) if (!(a in e.attrs) && !(a.startsWith("data-") && a.slice(5) in e.dataset)) return false;
  return true;
}
let BODY = null;
class El {
  constructor(tag) {
    this.tag = tag; this.kids = []; this.parentNode = null; this.attrs = {}; this.dataset = {}; this.on = {}; this.cap = {}; this._cls = new Set(); this._text = ""; this.html = "";
    this.id = "";
    this.style = { setProperty(k, v) { this[k] = v; }, getPropertyValue(k) { return this[k] || ""; } };
    const c = this._cls;
    this.classList = { add: (...a) => a.forEach(x => c.add(x)), remove: (...a) => a.forEach(x => c.delete(x)), contains: x => c.has(x), toggle: (x, f) => { const v = f === undefined ? !c.has(x) : !!f; if (v) c.add(x); else c.delete(x); return v; } };
    this.clientWidth = 1280; this.clientHeight = 720; this.offsetWidth = 300; this.offsetHeight = 200; this.clientLeft = 0; this.clientTop = 0; this.title = ""; this.disabled = false;
  }
  get tagName() { return this.tag.toUpperCase(); }
  get nodeType() { return 1; }
  get className() { return [...this._cls].join(" "); }
  set className(v) { this._cls.clear(); for (const x of String(v).split(/\s+/).filter(Boolean)) this._cls.add(x); }
  get children() { return this.kids; }
  get firstElementChild() { return this.kids[0] || null; }
  get parentElement() { return this.parentNode; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === BODY; }
  get textContent() { return this._text + this.kids.map(k => k.textContent).join(""); }
  set textContent(v) { for (const k of this.kids) k.parentNode = null; this.kids = []; this._text = String(v); }
  // 노트 HTML 은 「<pre><code class="…">글</code></pre>」 한 꼴만 요소로 만든다(나머지는 글자 없는 HTML 로 둔다 — 단추 SVG 등)
  set innerHTML(v) {
    this.textContent = "";
    this.html = String(v);
    const m = /^<pre><code class="([^"]*)">([\s\S]*)<\/code><\/pre>$/.exec(this.html);
    if (m) this.appendChild(pre(m[1], m[2]));
  }
  get innerHTML() { return this.html; }
  appendChild(k) { if (k.parentNode) k.remove(); k.parentNode = this; this.kids.push(k); return k; }
  removeChild(k) { k.remove(); return k; }
  remove() { const p = this.parentNode; if (p) { p.kids.splice(p.kids.indexOf(this), 1); this.parentNode = null; } }
  contains(x) { for (let e = x; e; e = e.parentNode) if (e === this) return true; return false; }
  matches(s) {
    return s.split(",").some(x => {
      const parts = x.trim().split(/\s+/);
      if (!matchOne(this, parts.pop())) return false;
      let e = this.parentNode;
      while (parts.length) { while (e && !(e.classList && matchOne(e, parts[parts.length - 1]))) e = e.parentNode; if (!e) return false; parts.pop(); e = e.parentNode; }
      return true;
    });
  }
  closest(s) { for (let e = this; e; e = e.parentNode) if (e.matches && e.matches(s)) return e; return null; }
  querySelectorAll(s) { const out = []; const walk = e => { for (const k of e.kids) { if (k.matches(s)) out.push(k); walk(k); } }; walk(this); return out; }
  querySelector(s) { return this.querySelectorAll(s)[0] || null; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === "class") this.className = v; if (k === "id") this.id = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; if (k === "id") this.id = ""; }
  addEventListener(t, f, o) { const m = o === true || (o && o.capture) ? this.cap : this.on; (m[t] = m[t] || []).push(f); }
  removeEventListener(t, f, o) { const m = o === true || (o && o.capture) ? this.cap : this.on; m[t] = (m[t] || []).filter(x => x !== f); }
  getBoundingClientRect() { return { left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720 }; }
  setPointerCapture() { throw new Error("합성 입력"); }
  releasePointerCapture() { throw new Error("합성 입력"); }
  focus() {}
  blur() {}
  getContext() { return null; }
  cloneNode(deep) {
    const c = new El(this.tag); c.className = this.className; c.attrs = { ...this.attrs }; c.dataset = { ...this.dataset }; c._text = this._text; c.html = this.html; c.id = this.id;
    if (deep) for (const k of this.kids) c.appendChild(k.cloneNode(true));
    return c;
  }
}
function mk(tag, cls, kids, text) { const e = new El(tag); if (cls) e.setAttribute("class", cls); if (text) e._text = text; for (const k of kids || []) e.appendChild(k); return e; }
function pre(lang, text) { return mk("pre", "", [mk("code", lang, [], text)]); }
function slide(body) { const p = mk("div", "page"); p.dataset.kind = "content"; p.appendChild(mk("div", "page-body", body)); return p; }

const timers = new Map();
let seq = 0;
const runTimers = () => { const t = [...timers.values()]; timers.clear(); t.forEach(f => f()); };

function world() {
  const doc = new El("html"), win = new El("window"), body = new El("body");
  BODY = body;
  doc.body = body;
  win.document = doc;
  doc.createElement = t => new El(t.toLowerCase());
  doc.createElementNS = (ns, t) => new El(t);
  const copied = [];
  Object.assign(win, { devicePixelRatio: 2, matchMedia: () => ({ matches: false }), requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    navigator: { platform: "MacIntel", clipboard: { writeText: t => { copied.push(t); return Promise.resolve(); } } },
    ItdaSlides: { SIZE: { "16:9": [1280, 720], "4:3": [960, 720] } }, getComputedStyle: () => ({ backgroundColor: "rgb(255, 255, 255)", width: "0px", height: "0px" }) });
  win.Path2D = class { constructor(d) { this.d = d; } };
  const ctx = vm.createContext({ window: win, document: doc, URL, performance: { now: () => 0 }, setTimeout: f => { const id = ++seq; timers.set(id, f); return id; }, clearTimeout: id => timers.delete(id),
    setInterval: () => 0, clearInterval() {}, requestAnimationFrame: win.requestAnimationFrame, console, Math, parseFloat, Number, String, Map, WeakMap, Set, Infinity, Promise });
  for (const f of ["inkshape.js", "ink.js", "present.js", "ask.js"]) vm.runInContext(fs.readFileSync(path.join(webDir, f), "utf8"), ctx);
  vm.runInContext(fs.readFileSync(codecopyPath, "utf8"), ctx);
  const C = win.ItdaCodeCopy, toasts = [];
  doc.addEventListener("click", C.handler({ toast: m => toasts.push(m) })); // share.js 처럼 문서에 위임 처리기
  return { win, doc, body, C, H: win.ItdaPresent, P: win.ItdaPresent.state, copied, toasts };
}
// dispatch 는 붙잡기(창 → 문서 → … → 대상) 뒤 거품(대상 → … → 문서 → 창) 차례로 처리기를 부른다. 돌려주는 e.docStop 은 문서 붙잡기 단계
// (codecopy.js guard 자리)에서 전파를 막았는가다.
function dispatch(w, target, type, ev) {
  const e = Object.assign({ type, target, button: 0, buttons: 0, clientX: 640, clientY: 360, pointerId: 1, pointerType: "mouse", altKey: false, defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; } }, ev);
  const up = [];
  for (let n = target; n; n = n.parentNode) up.push(n);
  if (up[up.length - 1] === w.body) up.push(w.doc, w.win);
  for (const n of up.slice().reverse()) {
    for (const f of [...(n.cap[type] || [])]) f(e);
    if (n === w.doc) e.docStop = !!e.stopped;
    if (e.stopped) return e;
  }
  for (const n of up) { for (const f of [...(n.on[type] || [])]) f(e); if (e.stopped) return e; }
  return e;
}
const settle = () => new Promise(r => setImmediate(r));
const touch = { pointerType: "touch", pointerId: 7, buttons: 1 };
const NOTE = '<pre><code class="language-console">$ note\n</code></pre>';

// setup(w) 은 쪽에 단추를 달기 전에 부른다(호스트가 스크립트를 싣자마자 거는 setDraft 등)
function open(notes, setup) {
  const w = world();
  if (setup) setup(w);
  const pages = [slide([pre("language-console", "$ A\noutput A\n")]), slide([pre("language-console", "$ B\n")]), slide([])];
  w.pages = pages;
  for (const p of pages) w.C.arm(p); // 문서 화면에서 단 단추가 발표 사본에 따라온다
  w.H.start({ pages, notes: notes || [NOTE, NOTE, ""], index: 0, ratio: "16:9", onExit() {} });
  w.root = w.body.kids.find(k => k.id === "present");
  w.btn = i => w.P.slides[i].querySelector("button.itda-codecopy");
  w.nbtn = () => w.root.querySelector(".pr-notes-body").querySelector("button.itda-codecopy");
  w.status = () => w.root.kids.find(k => k.classList.contains("itda-codecopy-status")) || null;
  return w;
}
function longPress(w, b) { dispatch(w, b, "pointerdown", touch); runTimers(); } // 500ms 를 넘긴다(발표의 다른 타이머도 함께 돈다)

(async () => {
  // ---- 0. 바탕: 발표가 단추를 들고 있고, 지금 장 단추는 쓴다
  {
    const w = open();
    ok("바탕: 발표 덱 장마다 사본 단추·노트 칸 단추(present.js arm)", !!w.btn(0) && !!w.btn(1) && !!w.nbtn() && w.body.classList.contains("presenting"));
    eq("바탕: 첫 장은 지금 장(pr-cur)이고 노트는 닫혀 있다", [w.P.slides[0].classList.contains("pr-cur"), w.root.classList.contains("pr-notes-on")], [true, false]);
    dispatch(w, w.btn(0), "click");
    await settle();
    eq("바탕: 지금 장 단추 click 은 명령만", w.copied, ["A"]);
    ok("바탕: 발표 상태 칸에 알린다", w.status() && w.status().textContent === "복사했습니다");
    w.H.stop();
  }

  // ---- 1. 길게 누른 채 next() — 지난 장 단추는 DOM 에 남지만(pr-cur·pr-out 이 빠진다) 쓰지 않는다
  {
    const w = open();
    const b0 = w.btn(0);
    longPress(w, b0);
    w.H.next();
    runTimers(); // 나가는 장 정리 타이머까지 끝낸다
    ok("장 넘김: 지난 장은 DOM 에 남고 pr-cur·pr-out 이 없다", b0.isConnected && !w.P.slides[0].classList.contains("pr-cur") && !w.P.slides[0].classList.contains("pr-out") && w.P.idx === 1);
    const up = dispatch(w, b0, "pointerup", touch);
    const c = dispatch(w, b0, "click");
    await settle();
    ok("장 넘김 뒤 떼기: 지난 장 코드를 쓰지 않고 알리지도 않는다", w.copied.length === 0 && w.status() === null && w.toasts.length === 0, [w.copied, w.toasts]);
    ok("장 넘김 뒤 떼기: 떼기·click 을 문서 붙잡기 단계에서 막지 않는다(발표로 간다)", !up.docStop && !c.defaultPrevented, [up.docStop, c.defaultPrevented]);
    ok("copyable: 지난 장 단추는 거짓·지금 장 단추는 참", !w.C.copyable(b0) && w.C.copyable(w.btn(1)));
    // 넘김 움직임이 끝나기 전(나가는 장에 pr-out)에 떼어도 같다
    const b1 = w.btn(1);
    longPress(w, b1);
    w.H.prev();
    ok("되넘김 직후: 나가는 장은 pr-out", w.P.slides[1].classList.contains("pr-out"));
    dispatch(w, b1, "pointerup", touch);
    await settle();
    eq("나가는 중(pr-out)인 장의 단추를 떼도 쓰지 않는다", w.copied, []);
    runTimers();
    // 지금 장 단추 길게 누르기는 쓴다(대조)
    longPress(w, w.btn(0));
    const up2 = dispatch(w, w.btn(0), "pointerup", touch);
    const c2 = dispatch(w, w.btn(0), "click");
    await settle();
    eq("지금 장 단추 길게 누르기는 블록 전체 1회(뒤따르는 click 은 먹는다)", w.copied, ["$ A\noutput A\n"]);
    ok("지금 장 길게 누르기: 떼기를 막는다", up2.docStop && c2.defaultPrevented);
    w.H.stop();
  }

  // ---- 2. 노트를 접으면(setNotes(false) — N 키와 같은 함수) 노트 단추는 DOM 에 남지만 쓰지 않는다
  {
    const w = open();
    w.H.setNotes(true);
    const nb = w.nbtn();
    longPress(w, nb);
    w.H.setNotes(false);
    ok("노트 접기: 노트 단추는 DOM 에 남고 pr-notes-on 이 빠진다", nb.isConnected && !w.root.classList.contains("pr-notes-on"));
    const up = dispatch(w, nb, "pointerup", touch);
    dispatch(w, nb, "click");
    await settle();
    ok("노트 접은 뒤 떼기·click: 쓰지 않고 알리지 않으며 막지 않는다", w.copied.length === 0 && w.status() === null && !up.docStop, [w.copied, up.docStop]);
    w.H.setNotes(true);
    dispatch(w, nb, "click");
    await settle();
    eq("노트가 열려 보이면 노트 단추는 쓴다", w.copied, ["note"]);
    w.H.stop();
  }

  // ---- 3. 한눈에 보기·검은 화면 — 덱 단추는 쓰지 않는다. 검은 화면 위 열린 노트 단추는 쓴다
  {
    const w = open();
    w.H.toggleGrid(true);
    runTimers();
    ok("한눈에 보기: #present 에 pr-grid-on", w.root.classList.contains("pr-grid-on"));
    dispatch(w, w.btn(0), "click", { altKey: true });
    const thumbs = w.root.querySelectorAll(".pr-static button.itda-codecopy");
    for (const t of thumbs) dispatch(w, t, "click");
    await settle();
    eq("한눈에 보기: 지금 장 단추·썸네일 사본 단추 모두 쓰지 않는다", w.copied, []);
    w.H.toggleGrid(false);
    runTimers();
    w.H.setBlack(true);
    longPress(w, w.btn(0));
    dispatch(w, w.btn(0), "pointerup", touch);
    dispatch(w, w.btn(0), "click");
    await settle();
    eq("검은 화면: 덱 단추 길게 누르기·click 은 쓰지 않는다", w.copied, []);
    eq("검은 화면: 그 누르기는 발표의 「다음」으로 갔다", w.P.idx, 1);
    w.H.setNotes(true);
    dispatch(w, w.nbtn(), "click");
    await settle();
    eq("검은 화면 위 열린 노트 단추는 쓴다", w.copied, ["note"]);
    w.H.setBlack(false);
    dispatch(w, w.btn(w.P.idx), "click");
    await settle();
    eq("검은 화면을 끄면 지금 장 덱 단추를 다시 쓴다", w.copied, ["note", "B"]);
    w.H.stop();
  }

  // ---- 4. 복사 단추에 닿은 누르기는 복사만 한다(1회차 리뷰 수정 — 둘레 없음). 단추는 오른쪽 위 끝(가장자리 띠 안 x 1240~1272)이다.
  // 길게 누르기(터치·펜)·Alt(마우스) × 도구 꺼짐·레이저·펜만 판서, 노트 단추, 단추 밖 가장자리 대조. 단순화(2026-12-02) 뒤 복사는 단추가 직접
  // 받은 입력으로만 하므로, 호환 사건이 단추 밖으로 간 꼴은 받아들이는 깨지는 입력의 대조로 고정한다. 2회차 리뷰 지적(P1·P2-1·P2-2·P2-3)도 여기서 본다.
  // 복사 내용·횟수와 장 번호를 함께 본다
  {
    const pen = { pointerType: "pen", pointerId: 9, buttons: 1 }, at = { clientX: 1256, clientY: 96 }, edge = { clientX: 1270, clientY: 96 };
    const place = w => { for (const s of w.P.slides) { const b = s.querySelector("button.itda-codecopy"); if (b) b.getBoundingClientRect = () => ({ left: 1240, top: 80, right: 1272, bottom: 112, width: 32, height: 32 }); } };
    const withTool = (w, tool) => { if (tool === "pen") w.H.setPenOnly(true); if (tool) w.H.ink().setTool(tool); };
    const long = (w, t, kind, to) => { // t 에서 길게 누르고 떼어, 호환 mousedown·click 은 to(없으면 t)로 보낸다
      dispatch(w, t, "pointerdown", Object.assign({}, kind, at));
      runTimers();
      dispatch(w, t, "pointerup", Object.assign({}, kind, at, { buttons: 0 }));
      dispatch(w, to || t, "mousedown", Object.assign({ buttons: 1 }, to ? edge : at));
      dispatch(w, to || t, "click", to ? edge : at);
    };
    const mouse = (w, t, more) => { // 마우스 누르기 하나(pointerdown·mousedown·pointerup·click)
      const m = Object.assign({ pointerType: "mouse", pointerId: 1 }, more);
      dispatch(w, t, "pointerdown", Object.assign({ buttons: 1 }, m));
      dispatch(w, t, "mousedown", Object.assign({ buttons: 1 }, m));
      dispatch(w, t, "pointerup", m);
      dispatch(w, t, "click", m);
    };
    const whole = "$ A\noutput A\n";
    for (const [name, tool] of [["도구 꺼짐", ""], ["레이저", "laser"], ["펜만 판서", "pen"]]) {
      let w = open();
      place(w);
      withTool(w, tool);
      long(w, w.btn(0), tool === "pen" ? pen : touch);
      await settle();
      eq(`단추 길게 누르기(${name}): 블록 전체 한 번·같은 장`, [w.copied, w.P.idx], [[whole], 0]);
      w.H.stop();
      w = open();
      place(w);
      withTool(w, tool);
      mouse(w, w.btn(0), Object.assign({ altKey: true }, at));
      await settle();
      eq(`단추 Alt+클릭(${name}): 블록 전체 한 번·같은 장`, [w.copied, w.P.idx], [[whole], 0]);
      w.H.stop();
    }
    {
      const w = open();
      w.H.setNotes(true);
      long(w, w.nbtn(), touch);
      mouse(w, w.nbtn(), at);
      mouse(w, w.nbtn(), Object.assign({ altKey: true }, at));
      await settle();
      eq("노트 단추 길게 누르기·탭·Alt: 노트 코드 세 번(전체·명령·전체)·같은 장", [w.copied, w.P.idx], [["$ note\n", "note", "$ note\n"], 0]);
      w.H.stop();
    }
    for (const [name, tool] of [["도구 꺼짐", ""], ["레이저", "laser"]]) {
      const w = open();
      place(w);
      withTool(w, tool);
      const body = w.P.slides[0].querySelector(".page-body");
      mouse(w, body, { clientX: 1236, clientY: 96 }); // 단추 왼쪽 4px — 둘레 없음
      await settle();
      eq(`대조(${name}): 단추를 빗나간 가장자리 누르기는 다음이고 복사하지 않는다`, [w.copied, w.P.idx], [[], 1]);
      w.H.stop();
    }
    // 받아들이는 깨지는 입력 ②(codecopy.js 머리 주석 「누름」 — 사용자 결정 2026-12-02 「단순화」): 복사는 단추가 직접 받은 입력으로만 한다.
    // 단추에서 시작한 누르기의 호환 mousedown·click 만 단추 밖 가장자리 본문으로 가면 발표가 그것을 받는다 — 길게 누르기는 복사와 넘김이 함께,
    // 짧은 탭은 복사 없이 넘김. 실기에서 관측되면 그 사건 순서를 회귀 시험으로 삼아 다시 넓힌다
    // (판서 도구가 켜져 있으면 호환 mousedown 은 판서·레이저 몫이라 넘기지 않는다 — present.js onMouse ink.takes)
    for (const [name, kind, tool, next] of [["손가락", touch, "", 1], ["펜·펜만 판서", pen, "pen", 0], ["손가락·레이저", touch, "laser", 0]]) {
      const w = open();
      place(w);
      withTool(w, tool);
      const body = w.P.slides[0].querySelector(".page-body");
      long(w, w.btn(0), kind, body);
      await settle();
      eq(`받아들임 ②(길게 ${name}): 호환 사건이 단추 밖 가장자리로 가면 전체 한 번이고 그 대상(발표) 몫은 발표가 정한다(장 ${next})`, [w.copied, w.P.idx], [[whole], next]);
      w.H.stop();
    }
    {
      const w = open();
      place(w);
      const body = w.P.slides[0].querySelector(".page-body");
      dispatch(w, w.btn(0), "pointerdown", Object.assign({}, touch, at));
      dispatch(w, w.btn(0), "pointerup", Object.assign({}, touch, at, { buttons: 0 }));
      dispatch(w, body, "mousedown", Object.assign({ buttons: 1 }, edge));
      dispatch(w, body, "click", edge);
      await settle();
      eq("받아들임 ②(탭): 호환 사건이 단추 밖 가장자리로 가면 복사 없이 다음", [w.copied, w.P.idx], [[], 1]);
      w.H.stop();
    }
    {
      const w = open();
      w.H.setNotes(true);
      const body = w.P.slides[0].querySelector(".page-body");
      long(w, w.nbtn(), touch, body);
      await settle();
      eq("받아들임 ②(노트 단추 길게): 노트 전체 한 번과 다음이 함께", [w.copied, w.P.idx], [["$ note\n"], 1]);
      w.H.stop();
    }
    {
      const w = open(), got = [];
      place(w);
      w.C.setWriter(t => { got.push(t); return true; });
      const body = w.P.slides[0].querySelector(".page-body");
      long(w, w.btn(0), touch, body);
      await settle();
      eq("받아들임 ②(앱 쓰기 길게): 문턱의 한 번과 다음이 함께(중복 쓰기 없음)", [got, w.P.idx], [[whole], 1]);
      w.H.stop();
    }
    {
      // 앱(itda-hyve-ios present-host.js — 창 붙잡기 단계)의 링크 열기를 흉내 낸다: 보이는 링크의 click 이면 앱에 link 를 보낸다
      const w = open(), links = [], mid = { clientX: 640, clientY: 360 };
      place(w);
      const host = e => {
        const a = e.target && e.target.closest ? e.target.closest("a[data-remote-href]") : null;
        if (!a) return;
        e.stopPropagation();
        if (e.type === "click") { e.preventDefault(); links.push(a.getAttribute("data-remote-href")); }
      };
      w.win.addEventListener("mousedown", host, true);
      w.win.addEventListener("click", host, true);
      const a = mk("a", "", [], "링크");
      a.setAttribute("data-remote-href", "https://example.com/");
      w.P.slides[0].querySelector(".page-body").appendChild(a);
      dispatch(w, w.btn(0), "pointerdown", Object.assign({}, touch, at));
      runTimers();
      dispatch(w, w.btn(0), "pointerup", Object.assign({}, touch, at, { buttons: 0 }));
      dispatch(w, a, "mousedown", Object.assign({ buttons: 1 }, mid));
      dispatch(w, a, "click", mid);
      await settle();
      eq("받아들임 ②(길게 — 호환 사건이 앱 링크로): 전체 한 번과 링크 열기가 함께", [w.copied, links, w.P.idx], [[whole], ["https://example.com/"], 0]);
      w.H.stop();
    }
    {
      // 반대 방향: 단추 밖 가장자리에서 시작한 누르기의 click 만 (넘긴 뒤 새 장) 단추로 오면 복사가 더해진다
      const w = open();
      place(w);
      const body = w.P.slides[0].querySelector(".page-body");
      dispatch(w, body, "pointerdown", Object.assign({}, touch, edge));
      dispatch(w, body, "pointerup", Object.assign({}, touch, edge, { buttons: 0 }));
      dispatch(w, body, "mousedown", Object.assign({ buttons: 1 }, edge));
      dispatch(w, w.btn(1), "click", at);
      await settle();
      eq("받아들임 ②(반대 — click 만 새 장 단추로): 다음과 새 장 명령 복사가 함께", [w.copied, w.P.idx], [["B"], 1]);
      w.H.stop();
    }
    // 받아들임(2회차 P1-2): 문턱에서 이미 쓴 뒤의 움직임·장 넘김·노트 접기는 「이미 복사함」 을 되돌리지 않고, 단추 밖으로 간 호환 사건은 발표가 받는다
    for (const [name, mid, want] of [
      ["문턱 뒤 12px 움직여 뗌", (w, b) => { dispatch(w, b, "pointermove", Object.assign({}, touch, { clientX: 1268, clientY: 96 })); }, 1],
      ["문턱 뒤 리모컨 다음", w => { w.H.next(); runTimers(); }, 2],
    ]) {
      const w = open(), got = [];
      place(w);
      w.C.setWriter(t => { got.push(t); return true; });
      const b = w.btn(0);
      dispatch(w, b, "pointerdown", Object.assign({}, touch, at));
      runTimers();
      mid(w, b);
      dispatch(w, b, "pointerup", Object.assign({}, touch, at, { buttons: 0 }));
      const body = w.P.slides[w.P.idx].querySelector(".page-body");
      dispatch(w, body, "mousedown", Object.assign({ buttons: 1 }, edge));
      dispatch(w, body, "click", edge);
      await settle();
      eq(`받아들임 P1-2(${name}): 쓰기 한 번·단추 밖 호환 사건은 발표가 받는다`, [got, w.P.idx], [[whole], want]);
      w.H.stop();
    }
    {
      const w = open(), got = [];
      w.C.setWriter(t => { got.push(t); return true; });
      w.H.setNotes(true);
      const nb = w.nbtn();
      dispatch(w, nb, "pointerdown", Object.assign({}, touch, at));
      runTimers();
      w.H.setNotes(false);
      dispatch(w, nb, "pointerup", Object.assign({}, touch, at, { buttons: 0 }));
      const body = w.P.slides[0].querySelector(".page-body");
      dispatch(w, body, "mousedown", Object.assign({ buttons: 1 }, edge));
      dispatch(w, body, "click", edge);
      await settle();
      eq("받아들임 P1-2(노트 문턱 복사 뒤 노트 접기): 노트 쓰기 한 번과 다음이 함께", [got, w.P.idx], [["$ note\n"], 1]);
      w.H.stop();
    }
    // 2회차 P1: 길게 누르기는 주 포인터 하나만 잰다 — 둘째 손가락(isPrimary false)은 첫 손가락의 기록을 지우거나 바꾸지 못한다
    {
      const w = open(), got = [];
      w.C.setWriter(t => { got.push(t); return true; });
      const b = w.btn(0), body = w.P.slides[0].querySelector(".page-body"), two = { pointerType: "touch", pointerId: 8, isPrimary: false, buttons: 1, clientX: 400, clientY: 400 };
      dispatch(w, b, "pointerdown", Object.assign({}, touch, at));
      runTimers();
      dispatch(w, body, "pointerdown", two);
      dispatch(w, b, "pointerup", Object.assign({}, touch, at, { buttons: 0 }));
      dispatch(w, b, "click", Object.assign({ detail: 1 }, at));
      await settle();
      eq("P1: 문턱 복사 뒤 둘째 손가락이 닿아도 첫 손가락의 click 은 먹는다(A 전체 한 번뿐)", got, [whole]);
      w.H.stop();
    }
    {
      const w = open(), got = [];
      w.C.setWriter(t => { got.push(t); return true; });
      w.H.setNotes(true);
      const b = w.btn(0), two = { pointerType: "touch", pointerId: 8, isPrimary: false, buttons: 1, clientX: 400, clientY: 400 };
      dispatch(w, b, "pointerdown", Object.assign({}, touch, at));
      dispatch(w, w.nbtn(), "pointerdown", two);
      dispatch(w, b, "pointerup", Object.assign({}, touch, at, { buttons: 0 }));
      dispatch(w, b, "click", Object.assign({ detail: 1 }, at));
      runTimers();
      await settle();
      eq("P1: 문턱 전 둘째 손가락이 노트 단추에 닿아도 첫 손가락 탭은 A 명령이고 노트를 길게 복사하지 않는다", got, ["A"]);
      w.H.stop();
    }
    // 주 포인터의 기본 단추 하나만 잰다: 진행 중인 손가락 누르기를 다른 종류의 주 포인터(펜)가 바꾸지 못하고, 둘째 손가락(isPrimary false)·
    // 기본 단추가 아닌 누르기(펜 옆 단추 — button 2)는 길게 누르기를 시작하지 않는다(받아들임 ③). 떼기를 놓친 앞 누르기는 같은 id 의 새 누르기가 끝낸다
    for (const [name, run, want] of [
      ["손가락 누르는 중 펜이 노트 단추에", w => { dispatch(w, w.btn(0), "pointerdown", Object.assign({}, touch, at)); dispatch(w, w.nbtn(), "pointerdown", { pointerType: "pen", pointerId: 9, buttons: 1, clientX: 400, clientY: 400 }); }, [whole]],
      ["첫 손가락은 본문, 둘째 손가락이 단추", w => { dispatch(w, w.P.slides[0].querySelector(".page-body"), "pointerdown", Object.assign({}, touch, { clientX: 400, clientY: 400 })); dispatch(w, w.btn(0), "pointerdown", { pointerType: "touch", pointerId: 8, isPrimary: false, buttons: 1, clientX: 1256, clientY: 96 }); }, []],
      ["펜 옆 단추(button 2)", w => { dispatch(w, w.btn(0), "pointerdown", Object.assign({ button: 2, buttons: 2 }, pen, at)); }, []],
      ["떼기를 놓친 뒤 같은 손가락이 노트 단추", w => { dispatch(w, w.btn(0), "pointerdown", Object.assign({}, touch, at)); dispatch(w, w.nbtn(), "pointerdown", Object.assign({}, touch, at)); }, ["$ note\n"]],
    ]) {
      const w = open(), got = [];
      w.C.setWriter(t => { got.push(t); return true; });
      w.H.setNotes(true);
      run(w);
      runTimers();
      await settle();
      eq(`주 포인터 하나(${name}): 문턱 쓰기`, got, want);
      w.H.stop();
    }
    // 2회차 P2-1: 키보드·접근성 활성화(click.detail 0)는 먹지 않고, 다른 단추의 터치가 그것을 가져가지 않는다
    {
      const w = open(), got = [];
      w.C.setWriter(t => { got.push(t); return true; });
      w.H.setNotes(true);
      dispatch(w, w.btn(0), "pointerdown", Object.assign({}, touch, at));
      dispatch(w, w.nbtn(), "click", { detail: 0, pointerId: -1 });
      dispatch(w, w.btn(0), "pointerup", Object.assign({}, touch, at, { buttons: 0 }));
      await settle();
      eq("P2-1: A 를 터치한 채 노트 단추를 키보드로 누르면 노트 명령만 복사한다", got, ["note"]);
      w.H.stop();
    }
    {
      const w = open(), got = [];
      w.C.setWriter(t => { got.push(t); return true; });
      const b = w.btn(0);
      dispatch(w, b, "pointerdown", Object.assign({}, touch, at));
      runTimers();
      dispatch(w, b, "pointerup", Object.assign({}, touch, at, { buttons: 0 }));
      dispatch(w, b, "click", { detail: 0, pointerId: -1 });
      await settle();
      const kb = got.slice();
      dispatch(w, b, "click", Object.assign({ detail: 1 }, at));
      await settle();
      eq("P2-1: 문턱 복사 뒤 키보드 활성화는 먹지 않고 곧바로 복사하고, 그 뒤 포인터 click 한 번은 먹는다", [kb, got], [[whole, "A"], [whole, "A"]]);
      w.H.stop();
    }
    // 2회차 P2-2: 펜 도구 마우스 누르기의 click 을 놓쳐 발표의 click 먹기 깃발(lbEat)이 남은 뒤 복사 단추 탭의 호환 mousedown 만 본문으로 갔다.
    // 그 mousedown 이 이제 발표에 닿아 남은 깃발을 내린다 — 레이저로 바꾼 뒤면 단추로 온 click 이 복사한다. 펜 도구가 그대로면 그 mousedown 자체가
    // 판서 누르기라 click 을 먹는다(받아들임 ② — 호환 mousedown 이 간 대상의 동작)
    for (const [name, tool, want] of [["레이저로 바꾼 뒤", "laser", ["A"]], ["펜 도구 그대로", "pen", []]]) {
      const w = open();
      place(w);
      w.H.ink().setTool("pen");
      const body = w.P.slides[0].querySelector(".page-body"), m = { pointerType: "mouse", pointerId: 1, buttons: 1, clientX: 600, clientY: 300 };
      dispatch(w, body, "pointerdown", m);
      dispatch(w, body, "mousedown", m);
      dispatch(w, w.root, "pointercancel", m);
      if (tool !== "pen") w.H.ink().setTool(tool);
      dispatch(w, w.btn(0), "pointerdown", Object.assign({}, touch, at));
      dispatch(w, w.btn(0), "pointerup", Object.assign({}, touch, at, { buttons: 0 }));
      dispatch(w, body, "mousedown", Object.assign({ buttons: 1 }, at));
      dispatch(w, w.btn(0), "click", at);
      await settle();
      eq(`P2-2(${name}): 남은 펜 누르기 깃발 뒤 호환 mousedown 은 본문·click 은 단추 — 복사 ${want.length}`, w.copied, want);
      w.H.stop();
    }
    // 2회차 P2-3: 문턱 전에 조작 자격을 잃으면(공개 단계 되돌림·발표가 원문을 가림·창 blur) 예약을 푼다. 문턱 뒤 blur 는 이미 쓴 것을 되돌리지 않는다
    {
      const stepOpen = () => {
        const w = world(), p = pre("language-console", "$ S\n");
        p.dataset.step = "1";
        const pages = [slide([p]), slide([])];
        pages[0].dataset.steps = "1";
        for (const x of pages) w.C.arm(x);
        w.H.start({ pages, notes: ["", ""], index: 0, ratio: "16:9", onExit() {} });
        w.btn = () => w.P.slides[0].querySelector("button.itda-codecopy");
        return w;
      };
      for (const back of [true, false]) {
        const w = stepOpen(), got = [];
        w.C.setWriter(t => { got.push(t); return true; });
        w.H.next();
        runTimers();
        const b = w.btn(), shown = !b.closest(".pr-pending");
        dispatch(w, b, "pointerdown", Object.assign({}, touch, at));
        if (back) w.H.prev();
        runTimers();
        dispatch(w, b, "pointerup", Object.assign({}, touch, at, { buttons: 0 }));
        dispatch(w, b, "click", at);
        await settle();
        if (back) eq("P2-3: 문턱 전에 단계를 되돌려 단추가 숨으면(pr-pending) 쓰지 않는다", [shown, !!b.closest(".pr-pending"), got], [true, true, []]);
        else eq("P2-3 대조: 공개된 단계의 단추는 문턱에서 전체를 쓴다", [shown, got], [true, ["$ S\n"]]);
        w.H.stop();
      }
      {
        // 쓰기 없음(브라우저): 문턱 전에 자격을 잃으면 「눌림 확정」 모양(held)도 달지 않고 예약을 푼다
        const w = stepOpen();
        w.H.next();
        runTimers();
        const b = w.btn();
        dispatch(w, b, "pointerdown", Object.assign({}, touch, at));
        w.H.prev();
        runTimers();
        const heldAt = b.classList.contains(w.C.HELD);
        dispatch(w, b, "pointerup", Object.assign({}, touch, at, { buttons: 0 }));
        await settle();
        eq("P2-3(쓰기 없음): 문턱 전에 단계를 되돌리면 눌림 확정 모양 없이 예약을 풀고 쓰지 않는다", [heldAt, w.copied], [false, []]);
        w.H.stop();
      }
      for (const start of [true, false]) {
        const w = world(), got = [];
        w.C.setWriter(t => { got.push(t); return true; });
        const page = mk("div", "pages", [pre("language-console", "$ D\n")]);
        w.body.appendChild(page);
        w.C.arm(page);
        const b = page.querySelector("button.itda-codecopy");
        dispatch(w, b, "pointerdown", Object.assign({}, touch, at));
        if (start) w.H.start({ pages: [slide([])], notes: [""], index: 0, ratio: "16:9", audience: true, onExit() {} });
        runTimers();
        dispatch(w, b, "pointerup", Object.assign({}, touch, at, { buttons: 0 }));
        dispatch(w, b, "click", at);
        await settle();
        if (start) eq("P2-3: 문턱 전에 청중 화면이 원문을 가리면 원문 단추로 쓰지 않는다", got, []);
        else eq("P2-3 대조: 발표가 없으면 원문 단추는 문턱에서 전체를 쓴다", got, ["$ D\n"]);
        if (start) w.H.stop();
      }
    }
    {
      const w = open(), got = [];
      w.C.setWriter(t => { got.push(t); return true; });
      const b = w.btn(0);
      dispatch(w, b, "pointerdown", Object.assign({}, touch, at));
      dispatch(w, w.win, "blur", {});
      runTimers();
      await settle();
      const before = got.slice();
      dispatch(w, b, "pointerdown", Object.assign({}, touch, at));
      runTimers();
      dispatch(w, w.win, "blur", {});
      dispatch(w, b, "pointerup", Object.assign({}, touch, at, { buttons: 0 }));
      dispatch(w, b, "click", Object.assign({ detail: 1 }, at));
      await settle();
      eq("창 blur: 문턱 전이면 예약을 풀고, 문턱 뒤면 이미 쓴 것을 되돌리지 않고 뒤따르는 click 을 먹는다", [before, got], [[], [whole]]);
      w.H.stop();
    }
  }

  // ---- 5. 발표 중 터치·펜 탭(단추로 오는 click — 가장자리 표시 .pr-edge 는 누르기를 받지 않는다, present.css)은 한 번 복사하고
  // 체크 아이콘·상태 칸이 보이며 넘기지 않는다. 도구 꺼짐·레이저·펜(펜만 판서)에서 본다. 단추가 가장자리 띠 안(x 1240~1272 — 오른쪽 끝)이다
  {
    const pen = { pointerType: "pen", pointerId: 9, buttons: 1 }, at = { clientX: 1256, clientY: 96 };
    for (const [name, kind, tool] of [["손가락", touch, ""], ["펜", pen, ""], ["손가락·레이저", touch, "laser"], ["펜·펜 도구(펜만 판서)", pen, "pen"]]) {
      const w = open();
      for (const s of w.P.slides) { const b = s.querySelector("button.itda-codecopy"); if (b) b.getBoundingClientRect = () => ({ left: 1240, top: 80, right: 1272, bottom: 112, width: 32, height: 32 }); }
      if (tool === "pen") w.H.setPenOnly(true);
      if (tool) w.H.ink().setTool(tool);
      const b = w.btn(0);
      dispatch(w, b, "pointerdown", Object.assign({}, kind, at));
      dispatch(w, b, "pointerup", Object.assign({}, kind, at, { buttons: 0 }));
      dispatch(w, b, "mousedown", Object.assign({ buttons: 1 }, at));
      dispatch(w, b, "click", at);
      await settle();
      const st = w.status();
      ok(`탭 ${name}: 복사 한 번·체크 아이콘·상태 칸·넘김 없음`,
        JSON.stringify(w.copied) === JSON.stringify(["A"]) && b.classList.contains("copied") && !!st && st.textContent === "복사했습니다" && w.P.idx === 0,
        { copied: w.copied, icon: b.classList.contains("copied"), st: st && st.textContent, idx: w.P.idx });
      w.H.stop();
    }
  }

  // ---- 6. 앱 쓰기(setWriter — itda-hyve-ios#91)가 걸린 발표: 길게 누르면 문턱에서 떼기 전에 전체를 앱으로 쓰고 상태 칸 「전체를 복사했습니다」,
  // 뗀 뒤 click 은 먹고 넘기지 않는다. 탭은 앱으로 「복사했습니다」
  for (const [name, kind] of [["손가락", touch], ["펜", { pointerType: "pen", pointerId: 9, buttons: 1 }]]) {
    const w = open(), got = [];
    w.C.setWriter(t => { got.push(t); return true; });
    const b = w.btn(0), at = { clientX: 1256, clientY: 96 };
    dispatch(w, b, "pointerdown", Object.assign({}, kind, at));
    runTimers();
    await settle();
    const st = w.status();
    ok(`앱 쓰기·길게 ${name}: 떼기 전에 전체 한 번·체크 아이콘·상태 칸 「전체를 복사했습니다」·브라우저 클립보드 안 씀`,
      JSON.stringify(got) === JSON.stringify(["$ A\noutput A\n"]) && b.classList.contains("copied") && !!st && st.textContent === "전체를 복사했습니다" && w.copied.length === 0,
      { got, st: st && st.textContent, copied: w.copied });
    dispatch(w, b, "pointerup", Object.assign({}, kind, at, { buttons: 0 }));
    dispatch(w, b, "mousedown", Object.assign({ buttons: 1 }, at));
    dispatch(w, b, "click", at);
    await settle();
    ok(`앱 쓰기·길게 ${name}: 뗀 뒤 떼기·click 은 아무것도 하지 않는다(중복 없음·넘김 없음)`, got.length === 1 && w.P.idx === 0, { got, idx: w.P.idx });
    w.H.stop();
  }
  {
    const w = open(), got = [];
    w.C.setWriter(t => { got.push(t); return true; });
    const b = w.btn(0), at = { clientX: 1256, clientY: 96 };
    dispatch(w, b, "pointerdown", Object.assign({}, touch, at));
    dispatch(w, b, "pointerup", Object.assign({}, touch, at, { buttons: 0 }));
    dispatch(w, b, "mousedown", Object.assign({ buttons: 1 }, at));
    dispatch(w, b, "click", at);
    await settle();
    ok("앱 쓰기·탭: 명령만 앱으로 한 번·상태 칸 「복사했습니다」·넘김 없음", JSON.stringify(got) === JSON.stringify(["A"]) && w.status().textContent === "복사했습니다" && w.P.idx === 0, got);
    w.H.stop();
  }

  // ---- 7. 터미널에 입력(setDraft — itda-markdown#168). 5차(사용자 결정 2026-12-03): 발표 기기의 덱·노트에도 단다 — 덱 사본에는 문서 쪽 단추가
  // 따라오고 노트 칸은 present.js arm 이 단다. 누르기는 장 넘김·판서·가장자리 넘김으로 새지 않고, 결과는 발표 상태 칸에도 보인다.
  // 자격은 복사 단추와 같다(지난 장·검은 화면의 덱은 아니다, 검은 화면 위 노트는 쓴다). 청중 화면에서는 넘기지 않는다. 가려진 원문 단추도 넘기지 않는다
  const dbtn = (w, i) => w.P.slides[i].querySelector("button.itda-codedraft");
  const dnbtn = w => w.root.querySelector(".pr-notes-body").querySelector("button.itda-codedraft");
  const at7 = { clientX: 1256, clientY: 96 };
  const tap = (w, b, kind) => { // 터치·펜 탭 — 가장자리 띠 안(오른쪽 끝)에서 누르고 떼고, 호환 mousedown·click 까지
    b.getBoundingClientRect = () => ({ left: 1196, top: 80, right: 1228, bottom: 112, width: 32, height: 32 });
    dispatch(w, b, "pointerdown", Object.assign({}, kind, at7));
    dispatch(w, b, "pointerup", Object.assign({}, kind, at7, { buttons: 0 }));
    dispatch(w, b, "mousedown", Object.assign({ buttons: 1 }, at7));
    return dispatch(w, b, "click", at7);
  };
  {
    const got = [];
    const w = open(null, w => w.C.setDraft(t => { got.push(t); return true; }));
    ok("초안 발표: 덱 사본(명령 블록 장)·노트 칸에 초안 단추가 있다(복사 단추 옆)",
      !!dbtn(w, 0) && !!dbtn(w, 1) && !!dnbtn(w) && !!w.btn(0) && !!w.nbtn());
    const src = w.pages[0].querySelector("button.itda-codedraft");
    w.body.appendChild(w.pages[0]); // 원문 쪽이 문서에 붙어 있다(가려졌을 뿐)
    dispatch(w, src, "click");
    await settle();
    eq("초안 발표: 발표 중 가려진 원문 단추는 넘기지 않는다", got, []);
    w.H.stop();
  }
  for (const [name, kind, tool] of [["손가락", touch, ""], ["펜", { pointerType: "pen", pointerId: 9, buttons: 1 }, ""], ["손가락·레이저", touch, "laser"], ["펜·펜 도구(펜만 판서)", { pointerType: "pen", pointerId: 9, buttons: 1 }, "pen"]]) {
    const got = [];
    const w = open(null, w => w.C.setDraft(t => { got.push(t); return true; }));
    if (tool === "pen") w.H.setPenOnly(true);
    if (tool) w.H.ink().setTool(tool);
    const b = dbtn(w, 0);
    const c = tap(w, b, kind);
    await settle(); await settle();
    const st = w.status();
    ok(`초안 발표 탭 ${name}: 지금 장 명령 한 번·체크 아이콘·상태 칸 「터미널에 입력했습니다」·넘김 없음·복사 없음`,
      JSON.stringify(got) === JSON.stringify(["A"]) && b.classList.contains("copied") && !!st && st.textContent === "터미널에 입력했습니다" && w.P.idx === 0 && w.copied.length === 0 && c.defaultPrevented,
      { got, st: st && st.textContent, idx: w.P.idx, copied: w.copied });
    w.H.stop();
  }
  {
    const got = [];
    let ret = true;
    const w = open(null, w => w.C.setDraft(t => { got.push(t); return ret; }));
    const b0 = dbtn(w, 0);
    w.H.next();
    runTimers();
    dispatch(w, b0, "click");
    await settle(); await settle();
    eq("초안 발표: 지난 장 단추는 넘기지 않는다(DOM 에 남아 있어도)", got, []);
    dispatch(w, dbtn(w, 1), "click");
    await settle(); await settle();
    eq("초안 발표: 새 지금 장 단추는 그 장 명령", got, ["B"]);
    w.H.setNotes(true);
    ok("초안 발표: 장을 넘겨 다시 만든 노트 칸에도 단다", !!dnbtn(w));
    dispatch(w, dnbtn(w), "click");
    await settle(); await settle();
    eq("초안 발표: 열린 노트 칸 단추는 노트 명령", got, ["B", "note"]);
    w.H.setNotes(false);
    dispatch(w, dnbtn(w), "click");
    await settle(); await settle();
    eq("초안 발표: 접은 노트 칸 단추는 넘기지 않는다", got, ["B", "note"]);
    ret = false;
    dispatch(w, dbtn(w, 1), "click");
    await settle(); await settle();
    ok("초안 발표: 실패는 상태 칸에 실패 글(bad)", w.status().textContent === "터미널에 입력하지 못했습니다 — 앱이 거절했습니다" && w.status().classList.contains("bad"), w.status().textContent);
    w.H.setBlack(true);
    const idx = w.P.idx;
    ret = true;
    got.length = 0;
    dispatch(w, dbtn(w, idx), "pointerdown", { buttons: 1 });
    dispatch(w, dbtn(w, idx), "mousedown", { buttons: 1 });
    dispatch(w, dbtn(w, idx), "pointerup", {});
    dispatch(w, dbtn(w, idx), "click");
    await settle(); await settle();
    eq("초안 발표: 검은 화면의 덱 단추는 넘기지 않는다", got, []);
    w.H.setNotes(true);
    dispatch(w, dnbtn(w), "click");
    await settle(); await settle();
    eq("초안 발표: 검은 화면 위 열린 노트 단추는 넘긴다", got, ["note"]);
    w.H.setBlack(false);
    w.C.setDraft(null);
    ok("초안 발표: setDraft 를 풀면 덱·노트 단추를 뗀다(복사 단추는 남는다)", !dbtn(w, 0) && !dbtn(w, 1) && !dnbtn(w) && !!w.btn(0) && !!w.nbtn());
    w.H.stop();
  }
  {
    // 청중 화면(같은 문서에서 연 따라가기 — 앱의 AudienceSurface 는 setDraft 를 걸지 않는다): 덱 사본에 단추가 따라와도 넘기지 않는다
    const w = world(), got = [];
    w.C.setDraft(t => { got.push(t); return true; });
    const pages = [slide([pre("language-console", "$ A\n")])];
    for (const p of pages) w.C.arm(p);
    w.H.start({ pages, notes: [""], index: 0, ratio: "16:9", audience: true, onExit() {} });
    const root = w.body.kids.find(k => k.id === "present");
    const b = w.P.slides[0].querySelector("button.itda-codedraft");
    ok("초안 청중: 단추가 있어도(present.css 가 숨긴다) 자격이 없다", !!b && w.C.draftable(b) === false);
    dispatch(w, b, "click");
    await settle(); await settle();
    ok("초안 청중: 넘기지도 상태 칸을 만들지도 않는다", got.length === 0 && !root.kids.some(k => k.classList.contains("itda-codecopy-status")), got);
    w.H.stop();
  }

  console.log("R160 CODECOPY PRESENT DONE cases=" + cases + " failed=" + failed);
  process.exit(failed ? 1 : 0);
})().catch(err => { console.log("오류 " + (err && err.stack || err)); process.exit(1); });
