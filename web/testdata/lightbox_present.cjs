// 크게 보기 기본판(lightbox.js — itda-markdown#174)을 실제 발표(present.js·ink.js·inkshape.js)와 함께 싣는 시험 — lightbox_test.go TestLightboxPresent 가
// 발표 소스 폴더(presentSources — overlay 를 따른다)와 lightbox.js 경로를 넘긴다. 가짜 DOM 은 code_copy_present.cjs 의 것을 옮겼다.
// 보는 것: 그림·표 누르기 → 열림(onState 의 lightbox 참), 열린 동안 누르기·탭 → 닫기만(넘기지 않는다, 뒤따르는 click 은 먹는다), 장 넘김 → 닫힘,
// 가장자리 넘김 띠가 크게 보기보다 먼저, 손가락 탭(호환 mousedown)·레이저 탭(ink.js onUp → inkClick)이 마우스와 같은 대상 판정(zoomTarget),
// 키(Esc·Space·Enter 닫기, 다른 키는 삼킴), 부품이 없는 화면(경로 404)은 누르기가 아무 일도 하지 않음.
"use strict";
const fs = require("fs");
const vm = require("vm");
const path = require("path");
const [webDir, lightboxPath] = process.argv.slice(2);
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
  set innerHTML(v) { this.textContent = ""; this.html = String(v); }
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
  hasAttribute(k) { return k in this.attrs; }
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
function slide(body) { const p = mk("div", "page"); p.dataset.kind = "content"; p.appendChild(mk("div", "page-body", body)); return p; }

const timers = new Map();
let seq = 0;
const runTimers = () => { const t = [...timers.values()]; timers.clear(); t.forEach(f => f()); };

// world 는 발표 화면을 싣는다. noLb 면 크게 보기 부품을 싣지 않는다(share.html 의 /_/lightbox.js 가 404 인 옛 호스트)
function world(noLb) {
  const doc = new El("html"), win = new El("window"), body = new El("body");
  BODY = body;
  doc.body = body;
  win.document = doc;
  doc.createElement = t => new El(t.toLowerCase());
  doc.createElementNS = (ns, t) => new El(t);
  Object.assign(win, { devicePixelRatio: 2, matchMedia: () => ({ matches: false }), requestAnimationFrame: () => 0, cancelAnimationFrame() {}, innerWidth: 1280, innerHeight: 720,
    navigator: { platform: "MacIntel" },
    ItdaSlides: { SIZE: { "16:9": [1280, 720], "4:3": [960, 720] } }, getComputedStyle: () => ({ backgroundColor: "rgb(255, 255, 255)", width: "0px", height: "0px" }) });
  win.Path2D = class { constructor(d) { this.d = d; } };
  const ctx = vm.createContext({ window: win, document: doc, URL, performance: { now: () => 0 }, setTimeout: f => { const id = ++seq; timers.set(id, f); return id; }, clearTimeout: id => timers.delete(id),
    setInterval: () => 0, clearInterval() {}, requestAnimationFrame: win.requestAnimationFrame, console, Math, parseFloat, Number, String, Map, WeakMap, Set, Infinity, Promise });
  // 공유 화면(share.html)의 차례 — 크게 보기 부품은 발표보다 먼저 실린다. 발표는 부품을 start 때 찾는다
  if (!noLb) vm.runInContext(fs.readFileSync(lightboxPath, "utf8"), ctx);
  for (const f of ["inkshape.js", "ink.js", "present.js"]) vm.runInContext(fs.readFileSync(path.join(webDir, f), "utf8"), ctx);
  return { win, doc, body, H: win.ItdaPresent, P: win.ItdaPresent.state };
}
// dispatch 는 붙잡기(창 → 문서 → … → 대상) 뒤 거품(대상 → … → 문서 → 창) 차례로 처리기를 부른다
function dispatch(w, target, type, ev) {
  const e = Object.assign({ type, target, button: 0, buttons: 0, clientX: 640, clientY: 360, pointerId: 1, pointerType: "mouse", altKey: false, defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; } }, ev);
  const up = [];
  for (let n = target; n; n = n.parentNode) up.push(n);
  if (up[up.length - 1] === w.body) up.push(w.doc, w.win);
  for (const n of up.slice().reverse()) {
    for (const f of [...(n.cap[type] || [])]) f(e);
    if (e.stopped) return e;
  }
  for (const n of up) { for (const f of [...(n.on[type] || [])]) f(e); if (e.stopped) return e; }
  return e;
}
// 마우스 누르기 하나(pointerdown·mousedown·pointerup·mouseup·click). 돌려주는 것은 click 이 먹혔는가(preventDefault)다
function mouse(w, t, at) {
  const m = Object.assign({ pointerType: "mouse", pointerId: 1, clientX: 640, clientY: 360 }, at);
  dispatch(w, t, "pointerdown", Object.assign({ buttons: 1 }, m));
  dispatch(w, t, "mousedown", Object.assign({ buttons: 1 }, m));
  dispatch(w, t, "pointerup", m);
  dispatch(w, t, "mouseup", m);
  return dispatch(w, t, "click", m).defaultPrevented;
}
// 손가락 탭(판서 도구 꺼짐): 포인터 사건 뒤 웹뷰의 호환 mousedown·mouseup·click 이 같은 대상으로 온다(touchstart 는 취소되지 않는다 — present.js onZTouch 는
// 두 손가락·확대 중에만 취소한다)
function finger(w, t, at) {
  const m = Object.assign({ pointerType: "touch", pointerId: 7, clientX: 640, clientY: 360 }, at);
  dispatch(w, t, "pointerdown", Object.assign({ buttons: 1 }, m));
  dispatch(w, t, "pointerup", m);
  const c = { clientX: m.clientX, clientY: m.clientY };
  dispatch(w, t, "mousedown", Object.assign({ buttons: 1 }, c));
  dispatch(w, t, "mouseup", c);
  return dispatch(w, t, "click", c).defaultPrevented;
}
function key(w, k) {
  const e = { type: "keydown", key: k, code: "", target: w.body, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false, repeat: false,
    preventDefault() { this.dp = true; }, stopPropagation() { this.sp = true; } };
  for (const f of [...(w.doc.cap.keydown || [])]) f(e);
  for (const f of [...(w.doc.on.keydown || [])]) f(e);
  return e;
}

function open(noLb, o) {
  const w = world(noLb);
  const states = [];
  const cap = mk("caption", "", [], "표 제목");
  const tbl = mk("table", "", [cap, mk("tbody", "", [mk("tr", "", [mk("td", "", [], "칸")])])]);
  const pages = [slide([mk("p", "", [], "글"), mk("img", "pic")]), slide([tbl]), slide([mk("p", "", [], "끝")])];
  w.H.start(Object.assign({ pages, notes: [], index: 0, ratio: "16:9", onExit() {}, onState: s => states.push(s) }, o));
  runTimers();
  w.root = w.body.kids.find(k => k.id === "present");
  w.states = states;
  w.last = () => states[states.length - 1];
  w.lbEl = () => w.root.querySelector(".lb");
  w.img = () => w.P.slides[0].querySelector("img");
  w.tbl = () => w.P.slides[1].querySelector("table");
  return w;
}

// ---- 0. 바탕: 기본판이 실리면 발표 root 에 .lb.pr-lightbox 하나(닫힌 상태)
{
  const w = open();
  const el = w.lbEl();
  ok("바탕: 발표 root 직계에 .lb(pr-lightbox 표지) 하나 — 판서 BLOCKED·호스트 YouTube 가 그 이름을 본다", !!el && el.parentNode === w.root && el.classList.contains("pr-lightbox") && w.root.querySelectorAll(".lb").length === 1);
  ok("바탕: 닫혀 있다(lb-on 없음·P.lightbox 빈 글)", !w.root.classList.contains("lb-on") && w.P.lightbox === "" && w.last() && w.last().lightbox === false, w.last());
  w.H.stop();
}

// ---- 1. 마우스: 그림 누르기 → 열림, 열린 동안 누르기 → 닫기만, 뒤따르는 click 은 먹는다
{
  const w = open();
  const n0 = w.states.length;
  const eaten = mouse(w, w.img());
  ok("그림 누르기: 크게 보기가 열린다(P.lightbox img·root lb-on)", w.P.lightbox === "img" && w.root.classList.contains("lb-on"), w.P.lightbox);
  ok("그림 누르기: 복제본(.lb-img) 하나가 창 90%(1152×648) 안", w.lbEl().kids.length === 1 && w.lbEl().kids[0].className === "lb-img" && w.lbEl().kids[0].style.width === "1152px" && w.lbEl().kids[0].style.height === "648px", w.lbEl().kids[0] && w.lbEl().kids[0].style);
  ok("그림 누르기: onState 에 lightbox 참을 한 번(장은 그대로)", w.states.length === n0 + 1 && w.last().lightbox === true && w.last().i === 0, w.states.slice(n0));
  ok("그림 누르기: 뒤따르는 click 은 먹는다", eaten);
  const n1 = w.states.length;
  const eaten2 = mouse(w, w.lbEl());
  ok("열린 동안 누르기: 닫기만 한다(장 그대로)", w.P.lightbox === "" && !w.root.classList.contains("lb-on") && w.P.idx === 0, { lb: w.P.lightbox, idx: w.P.idx });
  ok("열린 동안 누르기: onState 에 lightbox 거짓을 한 번", w.states.length === n1 + 1 && w.last().lightbox === false && w.last().i === 0, w.states.slice(n1));
  ok("열린 동안 누르기: 뒤따르는 click 은 먹는다", eaten2);
  mouse(w, w.lbEl()); // 닫히는 페이드 중(아직 보이고 누르기를 받는다) 다시 누르기
  ok("닫히는 페이드 중 라이트박스 누르기: 다음으로 새지 않는다", w.P.idx === 0 && w.P.lightbox === "", w.P.idx);
  runTimers();
  ok("페이드 뒤 내용을 비운다", w.lbEl().kids.length === 0);
  mouse(w, w.P.slides[0].querySelector("p"));
  ok("가운데 빈 곳(글) 누르기: 넘기지도 크게 보지도 않는다", w.P.idx === 0 && w.P.lightbox === "");
  mouse(w, w.img(), { button: 2 });
  ok("오른쪽 단추는 그림 위에서도 이전(첫 장이라 그대로) — 크게 보지 않는다", w.P.idx === 0 && w.P.lightbox === "");
  w.H.stop();
}

// ---- 2. 장 넘김·키
{
  const w = open();
  mouse(w, w.img());
  const n = w.states.length;
  w.H.next();
  ok("열린 채 넘기면 닫히고 장이 바뀐다", w.P.lightbox === "" && !w.root.classList.contains("lb-on") && w.P.idx === 1, { lb: w.P.lightbox, idx: w.P.idx });
  ok("닫힘·장 바뀜을 onState 한 번에 보낸다", w.states.length === n + 1 && w.last().lightbox === false && w.last().i === 1, w.states.slice(n));
  // 표: 카드 복제본 + zoom(쪽에서 보이던 크기 이상 3배 이하)
  mouse(w, w.tbl());
  const card = w.lbEl().kids[0];
  const s = w.P.scale || 1, want = Math.max(s, Math.min(1152 / 300, 648 / 200, s * 3));
  ok("표 누르기: 종류 table, 지금 장 카드 복제본(lb-page, pr-cur 없음)", w.P.lightbox === "table" && card && card.classList.contains("lb-page") && !card.classList.contains("pr-cur") && card.querySelector("table") !== null, card && card.className);
  ok("표 누르기: 배율 = 쪽 크기 이상·창 90%·3배 상한 중(P.lbZoom)", Math.abs(w.P.lbZoom - want) < 1e-9 && card.style.zoom === String(Math.round(want * 1000) / 1000), { z: w.P.lbZoom, want, s });
  ok("표 번호: 덱에서 센다(tbl 0)", card.style["counter-reset"] === "tbl 0", card.style);
  const k1 = key(w, "ArrowRight");
  ok("열린 동안 다른 키(→)는 삼킨다 — 넘기지 않는다", w.P.lightbox === "table" && w.P.idx === 1, { lb: w.P.lightbox, idx: w.P.idx, dp: k1.dp });
  for (const k of ["Escape", " ", "Enter"]) {
    if (!w.P.lightbox) mouse(w, w.tbl());
    key(w, k);
    ok(`열린 동안 ${JSON.stringify(k)} 는 닫기만(발표는 이어진다·장 그대로)`, w.P.lightbox === "" && w.P.on && w.P.idx === 1, { lb: w.P.lightbox, on: w.P.on, idx: w.P.idx });
  }
  w.H.stop();
}

// ---- 3. 가장자리 넘김 띠(무대 너비의 7%·48~96px — 1280 이면 89.6px)가 크게 보기보다 먼저
{
  const w = open();
  mouse(w, w.img(), { clientX: 1270 });
  ok("오른쪽 띠 안 그림 누르기: 다음(크게 보지 않는다)", w.P.idx === 1 && w.P.lightbox === "", { idx: w.P.idx, lb: w.P.lightbox });
  mouse(w, w.tbl(), { clientX: 10 });
  ok("왼쪽 띠 안 표 누르기: 이전(크게 보지 않는다)", w.P.idx === 0 && w.P.lightbox === "", { idx: w.P.idx, lb: w.P.lightbox });
  mouse(w, w.img(), { clientX: 100 });
  ok("띠 바로 밖(100px) 그림 누르기: 크게 보기", w.P.lightbox === "img" && w.P.idx === 0);
  mouse(w, w.lbEl(), { clientX: 1270 });
  ok("열린 동안 띠 자리 누르기: 닫기만(넘기지 않는다)", w.P.lightbox === "" && w.P.idx === 0, { idx: w.P.idx, lb: w.P.lightbox });
  w.H.stop();
}

// ---- 4. 손가락 탭(도구 꺼짐) — 호환 mousedown 이 마우스와 같은 길(onMouse → pressAt → zoomTarget)
{
  const w = open();
  const eaten = finger(w, w.img());
  ok("손가락 탭(그림): 크게 보기가 열린다·뒤따르는 click 은 먹는다", w.P.lightbox === "img" && w.P.idx === 0 && eaten, { lb: w.P.lightbox, idx: w.P.idx });
  ok("손가락 탭: onState lightbox 참", w.last().lightbox === true);
  finger(w, w.lbEl());
  ok("열린 동안 손가락 탭: 닫기만(장 그대로)", w.P.lightbox === "" && w.P.idx === 0, { lb: w.P.lightbox, idx: w.P.idx });
  finger(w, w.lbEl(), { clientX: 1270 });
  ok("닫히는 페이드 중 띠 자리 탭: 넘기지 않는다", w.P.idx === 0 && w.P.lightbox === "");
  runTimers();
  finger(w, w.img(), { clientX: 1270 });
  ok("띠 안 그림 탭: 다음(크게 보지 않는다)", w.P.idx === 1 && w.P.lightbox === "");
  finger(w, w.tbl());
  ok("손가락 탭(표): 크게 보기", w.P.lightbox === "table" && w.P.idx === 1);
  w.H.next();
  ok("손가락으로 연 채 넘기면 닫힌다", w.P.lightbox === "" && w.P.idx === 2);
  w.H.stop();
}

// ---- 5. 레이저 도구의 탭 — ink.js 가 떼는 때 inkClick 으로 같은 판정(가장자리 → 링크 → 크게 보기)을 부른다
{
  const w = open();
  w.H.ink().setTool("laser");
  const t = { pointerType: "touch", pointerId: 7, clientX: 640, clientY: 360 };
  dispatch(w, w.img(), "pointerdown", Object.assign({ buttons: 1 }, t));
  dispatch(w, w.img(), "pointerup", t);
  ok("레이저 탭(그림): 크게 보기가 열린다", w.P.lightbox === "img" && w.P.idx === 0, { lb: w.P.lightbox, idx: w.P.idx });
  dispatch(w, w.lbEl(), "mousedown", { buttons: 1 });
  ok("레이저 켠 채 열린 동안 누르기(.pr-lightbox 는 판서 제외 자리): 닫기만", w.P.lightbox === "" && w.P.idx === 0, { lb: w.P.lightbox, idx: w.P.idx });
  runTimers();
  dispatch(w, w.img(), "pointerdown", Object.assign({ buttons: 1 }, t, { clientX: 1270 }));
  dispatch(w, w.img(), "pointerup", Object.assign({}, t, { clientX: 1270 }));
  ok("레이저 탭(띠 안 그림): 다음", w.P.idx === 1 && w.P.lightbox === "", { lb: w.P.lightbox, idx: w.P.idx });
  w.H.stop();
}

// ---- 6. 펜만 판서(penOnly)에서 도구를 켠 동안 손가락의 호환 mousedown 은 판서 몫(ink.takes "draw")이라 크게 보지 않는다 — 지금 동작을 고정한다
// (대상 판정이 다른 것이 아니라 판정 전에 판서가 가져간다. 도구가 꺼져 있으면 4 와 같다)
{
  const w = open(false, { penOnly: true });
  w.H.ink().setTool("pen");
  finger(w, w.img());
  ok("펜만 판서 + 펜 도구: 손가락 탭은 크게 보지 않는다(장 그대로)", w.P.lightbox === "" && w.P.idx === 0, { lb: w.P.lightbox, idx: w.P.idx });
  w.H.ink().setTool("");
  finger(w, w.img());
  ok("펜만 판서 + 도구 끔: 손가락 탭은 크게 보기", w.P.lightbox === "img", w.P.lightbox);
  w.H.stop();
}

// ---- 7. 부품이 없는 화면(옛 호스트 — /_/lightbox.js 404): 발표는 서고, 그림 누르기·탭은 아무 일도 하지 않는다
{
  const w = open(true);
  ok("부품 없음: 발표가 선다·.lb 없음", w.P.on && !w.lbEl() && w.P.slides.length === 3);
  mouse(w, w.img());
  finger(w, w.tbl());
  ok("부품 없음: 그림 누르기·탭은 넘기지도 크게 보지도 않는다", w.P.idx === 0 && w.P.lightbox === "" && w.last().lightbox === false, { idx: w.P.idx, lb: w.P.lightbox });
  mouse(w, w.img(), { clientX: 1270 });
  ok("부품 없음: 가장자리 넘김은 그대로", w.P.idx === 1);
  w.H.stop();
}

console.log(`R174 LIGHTBOX PRESENT DONE cases=${cases} failed=${failed}`);
