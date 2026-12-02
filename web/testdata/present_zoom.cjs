// 발표의 집어 확대·돋보기(present.js 머리 주석 「집어 확대·돋보기」 — itda-doc#161) 시험 — present_test.go(TestPresentZoom)가 web/ 폴더를 넘긴다.
// 가짜 DOM 위에서 돈다(present_ink.cjs 와 같은 꼴): 두 손가락 집기 → 배율·옮김, 한도, 원래 크기로(장 넘김·단추·키), 확대 중 누르기·끌기는 넘기지 않음,
// 판서 도구가 켜진 채 집기는 획을 남기지 않음, 돋보기 켜고 끄기·자리·집기로 지름, 청중으로 가는 보기 상태(판서 중계의 z·m 연산)와 청중 화면의 따라가기.
// 실제 터치(touch-action·기본 동작 취소·pointercancel)와 그리기(transform·둥근 자르기)는 호스트 앱의 실기 확인이 본다.
"use strict";
const fs = require("fs");
const vm = require("vm");
const path = require("path");
const [webDir] = process.argv.slice(2);
let cases = 0, failed = 0;
function ok(name, cond, detail) {
  cases++;
  if (!cond) { failed++; console.log("실패 " + name + " — " + JSON.stringify(detail === undefined ? null : detail)); } else console.log("통과 " + name);
}

// ---- 가짜 DOM: 선택자는 tag·.class·[attr] 와 쉼표 목록·자손 결합자만
function matchOne(e, sel) {
  const m = /^([a-z0-9]*)((?:\.[\w-]+)*)((?:\[[\w-]+\])*)$/i.exec(sel.trim());
  if (!m) return false;
  if (m[1] && e.tag !== m[1].toLowerCase()) return false;
  for (const c of m[2].split(".").filter(Boolean)) if (!e.classList.contains(c)) return false;
  for (const a of m[3].replace(/[\[\]]/g, " ").trim().split(/\s+/).filter(Boolean)) if (!(a in e.attrs) && !(a.startsWith("data-") && a.slice(5) in e.dataset)) return false;
  return true;
}
class El {
  constructor(tag) {
    this.tag = tag; this.kids = []; this.parentNode = null; this.attrs = {}; this.dataset = {}; this.on = {}; this.cap = {}; this.nodeType = 1; this._cls = new Set(); this._text = "";
    this.style = { setProperty(k, v) { this[k] = v; }, getPropertyValue(k) { return this[k] || ""; } };
    const c = this._cls;
    this.classList = { add: (...a) => a.forEach(x => c.add(x)), remove: (...a) => a.forEach(x => c.delete(x)), contains: x => c.has(x), toggle: (x, f) => { const v = f === undefined ? !c.has(x) : !!f; if (v) c.add(x); else c.delete(x); return v; } };
    this.clientWidth = 1280; this.clientHeight = 720; this.offsetWidth = 300; this.offsetHeight = 200; this.clientLeft = 0; this.clientTop = 0; this.title = ""; this.disabled = false;
  }
  get tagName() { return this.tag.toUpperCase(); }
  get className() { return [...this._cls].join(" "); }
  set className(v) { this._cls.clear(); for (const x of String(v).split(/\s+/).filter(Boolean)) this._cls.add(x); }
  get children() { return this.kids; }
  get childNodes() { return this.kids; }
  get firstElementChild() { return this.kids[0] || null; }
  get parentElement() { return this.parentNode; }
  get textContent() { return this._text + this.kids.map(k => k.textContent).join(""); }
  set textContent(v) { for (const k of this.kids) k.parentNode = null; this.kids = []; this._text = String(v); }
  set innerHTML(v) { this.textContent = v; }
  appendChild(k) { if (k.parentNode) k.remove(); k.parentNode = this; this.kids.push(k); return k; }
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
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === "class") this.className = v; }
  getAttribute(k) { return this.attrs[k]; }
  removeAttribute(k) { delete this.attrs[k]; }
  // 붙잡기 단계 리스너(셋째 값이 true 이거나 { capture: true })는 cap 에, 그 밖은 on 에 둔다 — fire 가 실제 차례(붙잡기: 위 → 대상, 거품: 대상 → 위)로 부른다
  addEventListener(t, f, o) { const m = o === true || (o && o.capture) ? this.cap : this.on; (m[t] = m[t] || []).push(f); }
  removeEventListener(t, f) { for (const m of [this.cap, this.on]) m[t] = (m[t] || []).filter(x => x !== f); }
  getBoundingClientRect() { return { left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720 }; }
  setPointerCapture() {}
  releasePointerCapture() {}
  blur() {}
  getContext() { if (this.tag !== "canvas") return null; this.ctx = this.ctx || ctx2d(); return this.ctx; }
  cloneNode(deep) {
    const c = new El(this.tag); c.className = this.className; c.attrs = { ...this.attrs }; c.dataset = { ...this.dataset }; c._text = this._text;
    if (deep) for (const k of this.kids) c.appendChild(k.cloneNode(true));
    return c;
  }
}
function ctx2d() {
  const t = { paints: [], lineCap: "", lineJoin: "" };
  const draw = op => p => t.paints.push({ op, d: p && p.d, color: op === "fill" ? t.fillStyle : t.strokeStyle, width: op === "fill" ? null : t.lineWidth });
  return new Proxy(t, { get(o, k) { if (k in o) return o[k]; if (k === "stroke" || k === "fill") return draw(k); if (k === "clearRect") return () => { o.paints = []; }; if (k === "createRadialGradient" || k === "createLinearGradient") return () => ({ addColorStop() {} }); return () => {}; }, set(o, k, v) { o[k] = v; return true; } });
}

function world() {
  const doc = new El("html"), win = new El("window"), body = new El("body");
  doc.body = body;
  win.document = doc;
  doc.createElement = t => new El(t.toLowerCase());
  doc.createElementNS = (ns, t) => new El(t);
  const raf = [];
  Object.assign(win, { devicePixelRatio: 2, navigator: { platform: "MacIntel" }, matchMedia: () => ({ matches: false }), requestAnimationFrame: f => { const g = () => f(); g.id = ++world.seq; raf.push(g); return g.id; }, cancelAnimationFrame: id => { const i = raf.findIndex(g => g.id === id); if (i >= 0) raf.splice(i, 1); },
    ItdaSlides: { SIZE: { "16:9": [1280, 720], "4:3": [960, 720] } }, getComputedStyle: () => ({ backgroundColor: "rgb(255, 255, 255)", width: "0px", height: "0px" }) });
  win.Path2D = class { constructor(d) { this.d = d; } };
  const ctx = vm.createContext({ window: win, document: doc, URL, performance: { now: () => world.clock }, setTimeout: (f, ms) => { const id = ++world.seq; world.timers.set(id, f); return id; }, clearTimeout: id => world.timers.delete(id), setInterval: () => 0, clearInterval() {}, requestAnimationFrame: win.requestAnimationFrame, console, Math, parseFloat, Number, String, Map, WeakMap, Set, Infinity });
  for (const f of ["inkshape.js", "ink.js", "present.js"]) vm.runInContext(fs.readFileSync(path.join(webDir, f), "utf8"), ctx);
  return { win, doc, body, H: win.ItdaPresent, I: win.ItdaInk, P: win.ItdaPresent.state, raf };
}
world.clock = 0;
world.seq = 0;
world.timers = new Map();
const runTimers = () => { const t = [...world.timers.values()]; world.timers.clear(); t.forEach(f => f()); };
const runRaf = w => { const q = w.raf.splice(0); q.forEach(f => f()); };
// pump 는 중계 타이머와 그 뒤의 Promise 를 몇 번 돌린다(묶음 하나가 나가고 답이 돌아오기까지).
async function pump() { for (let i = 0; i < 4; i++) { runTimers(); for (let j = 0; j < 4; j++) await Promise.resolve(); } }

function slide(body, steps) {
  const p = new El("div"); p.className = "page"; p.dataset.kind = "content"; if (steps) p.dataset.steps = String(steps);
  const b = p.appendChild(new El("div")); b.className = "page-body";
  for (const x of body) b.appendChild(x);
  return p;
}
function stepItem(n) { const li = new El("li"); li.dataset.step = String(n); return li; }
const rootOf = w => w.body.kids.find(k => k.classList.contains("present"));
// open 은 슬라이드 셋(둘째는 단계 둘)짜리 발표를 연다. 덱의 화면 사각형은 건 transform 을 읽어 돌려준다(liveRect) — 확대 중 판서 좌표를 본다.
function open(w, o) {
  const pages = [slide([]), slide([stepItem(1), stepItem(2)], 2), slide([])];
  w.H.start(Object.assign({ pages, notes: [], index: 0, ratio: "16:9", onExit() {} }, o));
  const root = rootOf(w), deck = root.querySelector(".pr-deck");
  liveRect(deck);
  return { root, deck, slides: w.P.slides };
}
const TR = /^translate\((-?[\d.]+(?:e-?\d+)?)px,(-?[\d.]+(?:e-?\d+)?)px\) scale\((-?[\d.]+(?:e-?\d+)?)\)$/;
function liveRect(deck) {
  deck.getBoundingClientRect = () => {
    const [tx, ty, s] = TR.exec(deck.style.transform).slice(1).map(Number);
    return { left: tx, top: ty, width: 1280 * s, height: 720 * s, right: tx + 1280 * s, bottom: ty + 720 * s };
  };
}
function fire(target, type, ev) {
  const e = Object.assign({ type, target, button: 0, buttons: 0, clientX: 0, clientY: 0, pointerId: 1, pointerType: "mouse", pressure: 0.5, defaultPrevented: false, cancelable: true,
    preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; } }, ev);
  if (!/^pointer|^lostpointercapture$/.test(type)) { delete e.pointerType; delete e.pointerId; delete e.pressure; }
  // 붙잡기 단계(위 → 대상) 뒤 거품 단계(대상 → 위). stopPropagation 은 그 요소의 남은 리스너까지 부른 뒤 다음 요소로 가지 않는다
  const chain = [];
  for (let n = target; n; n = n.parentNode) chain.push(n);
  for (const n of [...chain].reverse()) { if (e.stopped) break; for (const f of [...(n.cap[type] || [])]) f(e); }
  for (const n of chain) { if (e.stopped) break; for (const f of [...(n.on[type] || [])]) f(e); }
  return e;
}
function clickEaten(w, target) { const e = { type: "click", target, button: 0, preventDefault() { this.dp = true; }, stopPropagation() {} }; for (const f of [...(w.win.cap.click || []), ...(w.win.on.click || [])]) f(e); return !!e.dp; }
function key(w, k, code, mods) {
  const e = Object.assign({ key: k, code: code || "", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false, preventDefault() { this.dp = true; }, stopPropagation() { this.sp = true; } }, mods);
  for (const f of [...(w.doc.cap.keydown || []), ...(w.doc.on.keydown || [])]) f(e);
  return e;
}
// 마우스 누르기·끌기(포인터 + 호환 마우스 이벤트). 돌려주는 값은 뒤따르는 click 이 먹히는가다.
function mouseDrag(w, target, pts) {
  const [x0, y0] = pts[0], [xe, ye] = pts[pts.length - 1];
  fire(target, "pointerdown", { buttons: 1, clientX: x0, clientY: y0 });
  fire(target, "mousedown", { buttons: 1, clientX: x0, clientY: y0 });
  for (const [x, y] of pts.slice(1)) fire(target, "pointermove", { buttons: 1, clientX: x, clientY: y });
  fire(target, "pointerup", { clientX: xe, clientY: ye });
  fire(target, "mouseup", { clientX: xe, clientY: ye });
  return clickEaten(w, target);
}
// 손가락 포인터 하나의 이벤트 값
const F = (id, x, y, more) => Object.assign({ pointerType: "touch", pointerId: id, clientX: x, clientY: y, buttons: 1 }, more);
const A = 11, B = 12; // 두 손가락의 포인터 번호
// down2 는 두 손가락을 댄다, move2 는 둘을 옮긴다, up2 는 둘을 뗀다.
function down2(t, a, b) { fire(t, "pointerdown", F(A, a[0], a[1])); fire(t, "pointerdown", F(B, b[0], b[1])); }
function move2(t, a, b) { fire(t, "pointermove", F(A, a[0], a[1])); fire(t, "pointermove", F(B, b[0], b[1])); }
function up2(t, a, b) { fire(t, "pointerup", F(A, a[0], a[1], { buttons: 0 })); fire(t, "pointerup", F(B, b[0], b[1], { buttons: 0 })); }
// spread 는 가운데 (640, 360) 에서 두 손가락 사이를 d0 → d1 로 벌린다(가로).
function spread(t, d0, d1, hold) {
  down2(t, [640 - d0 / 2, 360], [640 + d0 / 2, 360]);
  move2(t, [640 - d1 / 2, 360], [640 + d1 / 2, 360]);
  if (!hold) up2(t, [640 - d1 / 2, 360], [640 + d1 / 2, 360]);
}
const page = (w, i) => w.I.pageOf(w.H.ink().book, i).list;
const toolOf = w => w.H.ink().tool();
const zoomOf = w => ({ k: w.P.zoom.k, x: w.P.zoom.x, y: w.P.zoom.y });
const loupeOf = root => root.querySelector(".pr-loupe");
const near = (a, b) => Math.abs(a - b) < 1e-6;

// ---- 1. 두 손가락 집기 → 배율·옮김, 한도, 놓을 때 되돌림
{
  const w = world(), { root, deck, slides } = open(w), P = w.P, H = w.H;
  ok("처음: 원래 크기 — 덱 transform 은 맞춤 그대로다", P.zoom.k === 1 && deck.style.transform === "translate(0px,0px) scale(1)" && !root.classList.contains("pr-zoom-on"), deck.style.transform);
  down2(slides[0], [540, 360], [740, 360]);
  ok("집기 중: inkHeld 가 참이다(호스트의 밀기가 넘김으로 치지 않는다)", H.inkHeld() === true);
  move2(slides[0], [440, 360], [840, 360]);
  ok("집기: 두 손가락 사이가 두 배가 되면 배율 2", P.zoom.k === 2, zoomOf(w));
  ok("집기: 두 손가락 가운데 아래의 점이 제자리에 있다(가운데 (640, 360) → 옮김 (−640, −360))", P.zoom.x === -640 && P.zoom.y === -360, zoomOf(w));
  ok("집기: 덱 transform 이 확대를 싣는다", deck.style.transform === "translate(-640px,-360px) scale(2)", deck.style.transform);
  ok("집기: 맞춤 배율(P.scale)은 그대로다", P.scale === 1, P.scale);
  up2(slides[0], [440, 360], [840, 360]);
  ok("집기를 놓아도 확대는 남고 장은 그대로다", P.zoom.k === 2 && P.idx === 0 && H.inkHeld() === false, { z: zoomOf(w), idx: P.idx });
  const btn = root.querySelector(".pr-zoom-reset");
  ok("확대 중: 뿌리에 pr-zoom-on, 「원래 크기」 단추에 배율이 적힌다", root.classList.contains("pr-zoom-on") && btn && btn.textContent === "원래 크기 · 2.0×", btn && btn.textContent);
  // 한 번 더 벌리면 지금 배율에 곱한다. 한도는 4배
  spread(slides[0], 100, 1000);
  ok("한도: 배율은 4배를 넘지 않는다", P.zoom.k === 4, zoomOf(w));
  ok("한도: 옮김은 확대한 덱이 원래 자리를 덮는 범위다", P.zoom.x <= 0 && P.zoom.x >= 1280 * (1 - 4) && P.zoom.y <= 0 && P.zoom.y >= 720 * (1 - 4), zoomOf(w));
  // 오므리면 줄고 1배 아래로는 가지 않는다
  spread(slides[0], 1000, 10);
  ok("오므리기: 1배 아래로 가지 않고 원래 크기가 된다", P.zoom.k === 1 && P.zoom.x === 0 && P.zoom.y === 0 && !root.classList.contains("pr-zoom-on") && deck.style.transform === "translate(0px,0px) scale(1)", zoomOf(w));
  // 놓을 때 1.05 배보다 작으면 원래 크기
  spread(slides[0], 200, 206, true);
  ok("거의 1배(1.03): 놓기 전에는 그 배율이다", near(P.zoom.k, 1.03), P.zoom.k);
  up2(slides[0], [537, 360], [743, 360]);
  ok("거의 1배: 놓으면 원래 크기로 돌아간다", P.zoom.k === 1, P.zoom.k);
  spread(slides[0], 200, 220);
  ok("1.1배: 놓아도 남는다", near(P.zoom.k, 1.1), P.zoom.k);
  H.resetZoom();
  // 너무 가까운 두 손가락은 비율을 재지 않는다
  spread(slides[0], 4, 400);
  ok("두 손가락이 처음부터 붙어 있으면(4px) 비율을 재지 않는다", P.zoom.k === 1, P.zoom.k);
  // 두 손가락 끌기 = 옮기기(가두기 포함)
  spread(slides[0], 200, 400);
  down2(slides[0], [540, 360], [740, 360]);
  move2(slides[0], [640, 410], [840, 410]);
  ok("두 손가락 끌기: 같은 간격으로 끌면 배율은 그대로고 그만큼 옮긴다", P.zoom.k === 2 && P.zoom.x === -540 && P.zoom.y === -310, zoomOf(w));
  move2(slides[0], [2540, 2360], [2740, 2360]);
  ok("두 손가락 끌기: 왼쪽 위 끝에서 멈춘다(옮김 0)", P.zoom.x === 0 && P.zoom.y === 0, zoomOf(w));
  move2(slides[0], [-2540, -2360], [-2340, -2360]);
  ok("두 손가락 끌기: 오른쪽 아래 끝에서 멈춘다(옮김 = 너비·높이 × (1 − 배율))", P.zoom.x === -1280 && P.zoom.y === -720, zoomOf(w));
  up2(slides[0], [-2540, -2360], [-2340, -2360]);
  // 한 손가락을 떼면 집기는 끝난다
  H.setZoom(2, -640, -360);
  down2(slides[0], [540, 360], [740, 360]);
  fire(slides[0], "pointerup", F(B, 740, 360, { buttons: 0 }));
  fire(slides[0], "pointermove", F(A, 300, 360));
  ok("한 손가락을 떼면 집기는 끝난다 — 남은 손가락의 움직임은 배율·옮김을 바꾸지 않는다", P.zoom.k === 2 && P.zoom.x === -640 && H.inkHeld() === false, zoomOf(w));
  fire(slides[0], "pointerup", F(A, 300, 360, { buttons: 0 }));
  // 떼기를 놓친 접촉: 첫 손가락(isPrimary)이 새로 닿으면 버린다
  fire(slides[0], "pointerdown", F(B, 700, 360));
  fire(slides[0], "pointerdown", F(A, 500, 360, { isPrimary: true }));
  fire(slides[0], "pointermove", F(A, 100, 360));
  ok("떼기를 놓친 손가락은 첫 손가락이 새로 닿을 때 버린다 — 한 손가락 끌기가 집기가 되지 않는다(확대 중이라 옮긴다)", P.zoom.k === 2 && P.zoom.x === -1040, zoomOf(w));
  fire(slides[0], "pointerup", F(A, 100, 360, { buttons: 0 }));
  H.stop();
}

// ---- 2. 확대 중 한 손가락·마우스는 옮기기 — 넘기지 않는다. 터치 기본 동작 취소
{
  const w = world(), { root, deck, slides } = open(w), P = w.P, H = w.H;
  const touch = (target, n) => fire(target, "touchstart", { touches: Array.from({ length: n }, () => ({})) });
  ok("확대 전: 한 손가락 touchstart 는 취소하지 않는다(호환 mousedown 이 간다)", touch(slides[0], 1).defaultPrevented === false);
  ok("두 손가락 touchstart·touchmove 는 기본 동작을 취소한다(웹뷰가 굴리기·집어 확대로 가져가지 않게)",
    touch(slides[0], 2).defaultPrevented === true && fire(slides[0], "touchmove", { touches: [{}, {}] }).defaultPrevented === true);
  ok("취소할 수 없는 터치 이벤트(cancelable 거짓)는 건드리지 않는다", fire(slides[0], "touchstart", { touches: [{}, {}], cancelable: false }).defaultPrevented === false);
  ok("노트 칸 위 두 손가락은 취소하지 않는다(칸의 굴리기)", touch(root.querySelector(".pr-notes"), 2).defaultPrevented === false);
  spread(slides[0], 200, 400);
  ok("확대 중: 한 손가락 touchstart 도 취소한다(끌기가 옮기기다)", touch(slides[0], 1).defaultPrevented === true);
  // 한 손가락 끌기 = 옮기기
  fire(slides[0], "pointerdown", F(A, 700, 400));
  ok("확대 중 한 손가락: 누른 동안 inkHeld 가 참이다", H.inkHeld() === true);
  fire(slides[0], "pointermove", F(A, 800, 450));
  ok("확대 중 한 손가락 끌기: 그만큼 옮긴다", P.zoom.k === 2 && P.zoom.x === -540 && P.zoom.y === -310, zoomOf(w));
  fire(slides[0], "pointermove", F(A, 100, 450));
  fire(slides[0], "pointerup", F(A, 100, 450, { buttons: 0 }));
  ok("확대 중 한 손가락 가로 끌기: 장을 넘기지 않는다", P.idx === 0 && P.zoom.x === -1240 && H.inkHeld() === false, { idx: P.idx, z: zoomOf(w) });
  // 마우스: 가장자리 누르기도 넘김이 아니다
  H.setZoom(2, -640, -360);
  const eaten = mouseDrag(w, slides[0], [[1200, 100]]);
  ok("확대 중: 가장자리 누르기는 넘기지 않고 뒤따르는 click 을 먹는다", P.idx === 0 && eaten === true, { idx: P.idx, eaten });
  mouseDrag(w, slides[0], [[600, 300], [500, 250]]);
  ok("확대 중 마우스 끌기: 옮긴다", P.zoom.x === -740 && P.zoom.y === -410 && P.idx === 0, zoomOf(w));
  fire(slides[0], "pointerdown", { button: 2, buttons: 2, clientX: 600, clientY: 300 });
  fire(slides[0], "pointermove", { buttons: 2, clientX: 500, clientY: 300 });
  fire(slides[0], "pointerup", { button: 2, clientX: 500, clientY: 300 });
  ok("확대 중 오른쪽 단추 끌기는 옮기기가 아니다", P.zoom.x === -740, zoomOf(w));
  // 떼기를 놓친 마우스(단추가 놓인 채 움직임)는 옮기지 않는다
  fire(slides[0], "pointerdown", { buttons: 1, clientX: 600, clientY: 300 });
  fire(slides[0], "pointermove", { buttons: 0, clientX: 400, clientY: 300 });
  fire(slides[0], "pointermove", { buttons: 1, clientX: 300, clientY: 300 });
  ok("창 밖에서 놓아 떼기를 놓친 마우스: 단추가 놓인 움직임에서 옮기기를 끝낸다", P.zoom.x === -740 && H.inkHeld() === false, zoomOf(w));
  // 원래 크기에서는 지금처럼 가장자리 누르기 = 다음
  H.resetZoom();
  mouseDrag(w, slides[0], [[1200, 100]]);
  ok("원래 크기: 가장자리 누르기는 지금처럼 다음이다", P.idx === 1, P.idx);
  ok("원래 크기: 한 손가락 누르기는 옮기기가 아니다(inkHeld 거짓)", (fire(slides[1], "pointerdown", F(A, 600, 300)), H.inkHeld()) === false);
  fire(slides[1], "pointerup", F(A, 600, 300, { buttons: 0 }));
  H.stop();
}

// ---- 3. 원래 크기로: 장 넘김·단추·키. 단계만 바뀌면 그대로
{
  const w = world(), { root, deck, slides } = open(w), P = w.P, H = w.H;
  spread(slides[0], 200, 400);
  H.next();
  ok("장 넘김: 다음 장으로 가면 원래 크기다", P.idx === 1 && P.zoom.k === 1 && deck.style.transform === "translate(0px,0px) scale(1)" && !root.classList.contains("pr-zoom-on"), { idx: P.idx, z: zoomOf(w) });
  spread(slides[1], 200, 400);
  H.next();
  ok("단계 넘김: 같은 장의 단계만 바뀌면 확대는 그대로다", P.idx === 1 && P.step === 1 && P.zoom.k === 2, { idx: P.idx, step: P.step, z: zoomOf(w) });
  H.prev();
  H.prev();
  ok("이전 장으로 가도 원래 크기다", P.idx === 0 && P.zoom.k === 1, { idx: P.idx, z: zoomOf(w) });
  spread(slides[0], 200, 400);
  H.jump(2);
  ok("번호 이동(jump)도 원래 크기다", P.idx === 2 && P.zoom.k === 1, { idx: P.idx, z: zoomOf(w) });
  // 단추
  spread(slides[2], 200, 400);
  const btn = root.querySelector(".pr-zoom-reset");
  const d = fire(btn, "pointerdown", F(A, 30, 660));
  fire(btn, "pointerup", F(A, 30, 660, { buttons: 0 }));
  fire(btn, "mousedown", { clientX: 30, clientY: 660 });
  ok("「원래 크기」 단추 누르기는 옮기기·넘김이 아니다", d.stopped === true && H.inkHeld() === false && P.idx === 2 && P.zoom.k === 2, { idx: P.idx });
  fire(btn, "click", {});
  ok("「원래 크기」 단추: 누르면 원래 크기다", P.zoom.k === 1 && P.idx === 2, zoomOf(w));
  // 키
  spread(slides[2], 200, 400);
  key(w, "0", "Digit0");
  ok("0 키: 확대 중이면 원래 크기다(번호 입력으로 가지 않는다)", P.zoom.k === 1 && !root.classList.contains("pr-goto-on"), zoomOf(w));
  key(w, "0", "Digit0");
  ok("0 키: 원래 크기에서는 지금처럼 번호 입력이다", root.classList.contains("pr-goto-on"));
  key(w, "Escape", "Escape");
  spread(slides[2], 200, 400);
  key(w, "Escape", "Escape");
  ok("Esc: 확대 중이면 원래 크기로만 — 발표는 끝나지 않는다", P.zoom.k === 1 && P.on === true, { z: zoomOf(w), on: P.on });
  // 도구가 켜진 채: Esc 는 원래 크기 → 도구 끔 → 발표 끝 차례다
  key(w, "p", "KeyP");
  H.setZoom(2, 0, 0);
  key(w, "Escape", "Escape");
  ok("Esc 차례: 확대가 먼저 풀리고 도구는 켜진 채다", P.zoom.k === 1 && toolOf(w) === "pen" && P.on);
  key(w, "Escape", "Escape");
  ok("Esc 차례: 다음 Esc 는 도구 끔", toolOf(w) === "" && P.on);
  // 키로 넘겨도 원래 크기
  H.setZoom(3, -100, -100);
  key(w, "ArrowLeft", "ArrowLeft");
  ok("화살표 키로 넘기면 원래 크기다", P.idx === 1 && P.zoom.k === 1, { idx: P.idx, z: zoomOf(w) });
  key(w, "Escape", "Escape");
  ok("Esc: 원래 크기·도구 꺼짐이면 지금처럼 발표 끝", P.on === false);
}

// ---- 4. Ctrl+휠·휠·gesture(트랙패드), 받지 않는 자리·때, setZoom
{
  const w = world(), { root, deck, slides } = open(w), P = w.P, H = w.H;
  const plain = fire(slides[0], "wheel", { deltaX: 0, deltaY: 50, clientX: 640, clientY: 360 });
  ok("원래 크기의 휠(Ctrl 없음)은 건드리지 않는다", plain.defaultPrevented === false && P.zoom.k === 1);
  const zw = fire(slides[0], "wheel", { ctrlKey: true, deltaY: -Math.log(2) / 0.01, clientX: 320, clientY: 180 });
  ok("Ctrl+휠: 포인터 자리를 붙든 채 확대한다(브라우저의 페이지 확대는 막는다)", zw.defaultPrevented === true && near(P.zoom.k, 2) && near(P.zoom.x, -320) && near(P.zoom.y, -180), zoomOf(w));
  const pw = fire(slides[0], "wheel", { deltaX: 100, deltaY: 60, clientX: 320, clientY: 180 });
  ok("확대 중 휠: 옮긴다", pw.defaultPrevented === true && near(P.zoom.x, -420) && near(P.zoom.y, -240), zoomOf(w));
  fire(slides[0], "wheel", { ctrlKey: true, deltaY: 1000, clientX: 320, clientY: 180 });
  ok("Ctrl+휠로 줄이면 1배에서 멈춘다", P.zoom.k === 1 && P.zoom.x === 0, zoomOf(w));
  fire(slides[0], "wheel", { ctrlKey: true, deltaY: -1000, clientX: 320, clientY: 180 });
  ok("Ctrl+휠로 키워도 4배에서 멈춘다", P.zoom.k === 4, zoomOf(w));
  H.resetZoom();
  // WebKit gesture 이벤트
  const g0 = fire(slides[0], "gesturestart", { scale: 1, clientX: 640, clientY: 360 });
  fire(slides[0], "gesturechange", { scale: 2.5, clientX: 640, clientY: 360 });
  ok("gesture(트랙패드 집기): 시작 배율 × scale 로 확대하고 웹뷰의 확대는 막는다", g0.defaultPrevented === true && P.zoom.k === 2.5 && P.zoom.x === -960, zoomOf(w));
  fire(slides[0], "gesturechange", { scale: 1.02, clientX: 640, clientY: 360 });
  fire(slides[0], "gestureend", { scale: 1.02, clientX: 640, clientY: 360 });
  ok("gesture: 끝날 때 거의 1배면 원래 크기다", P.zoom.k === 1, zoomOf(w));
  fire(slides[0], "pointerdown", F(A, 500, 360));
  fire(slides[0], "gesturechange", { scale: 3, clientX: 640, clientY: 360 });
  ok("gesture: 손가락이 닿아 있는 동안(터치 집기)은 듣지 않는다 — 두 번 확대하지 않는다", P.zoom.k === 1, zoomOf(w));
  fire(slides[0], "pointerup", F(A, 500, 360, { buttons: 0 }));
  // 받지 않는 자리: 노트 칸·아래 줄
  const notes = root.querySelector(".pr-notes"), hud = root.querySelector(".pr-hud");
  spread(notes, 200, 400);
  ok("노트 칸 위 집기는 확대가 아니다", P.zoom.k === 1, zoomOf(w));
  fire(hud, "wheel", { ctrlKey: true, deltaY: -100, clientX: 640, clientY: 700 });
  ok("아래 줄 위 Ctrl+휠은 확대가 아니다", P.zoom.k === 1, zoomOf(w));
  fire(slides[0], "pointerdown", F(A, 540, 360));
  fire(notes, "pointerdown", F(B, 900, 360));
  fire(slides[0], "pointermove", F(A, 340, 360));
  ok("한 손가락은 슬라이드, 다른 손가락은 노트 칸이면 집기가 아니다", P.zoom.k === 1, zoomOf(w));
  fire(slides[0], "pointerup", F(A, 340, 360, { buttons: 0 }));
  fire(notes, "pointerup", F(B, 900, 360, { buttons: 0 }));
  // 받지 않는 때: 한눈에 보기·검은 화면
  H.toggleGrid(true);
  spread(slides[0], 200, 400);
  ok("한눈에 보기 동안 집기는 확대가 아니다", P.zoom.k === 1, zoomOf(w));
  H.toggleGrid(false);
  H.setBlack(true);
  spread(slides[0], 200, 400);
  ok("검은 화면 동안 집기는 확대가 아니다", P.zoom.k === 1, zoomOf(w));
  H.setBlack(false);
  // 집기 도중 가린 화면으로 들어가면 거둔다
  spread(slides[0], 200, 300, true);
  H.setBlack(true);
  ok("집기 도중 검은 화면: 집기를 거둔다(inkHeld 거짓)", H.inkHeld() === false);
  H.setBlack(false);
  move2(slides[0], [340, 360], [940, 360]);
  ok("거둔 집기의 남은 움직임은 배율을 바꾸지 않는다", near(P.zoom.k, 1.5), zoomOf(w));
  up2(slides[0], [340, 360], [940, 360]);
  // 확대한 채 검은 화면의 누르기 = 다음 → 원래 크기
  H.setBlack(true);
  mouseDrag(w, slides[0], [[640, 360]]);
  ok("확대한 채 검은 화면: 누르기는 지금처럼 다음이고 넘어간 장은 원래 크기다", P.idx === 1 && P.zoom.k === 1, { idx: P.idx, z: zoomOf(w) });
  H.setBlack(false);
  // setZoom: 가두기와 돌려주는 값
  ok("setZoom: 발표자 화면이면 true, 배율은 1~4 로 가둔다", H.setZoom(9, 0, 0) === true && P.zoom.k === 4);
  ok("setZoom: 옮김은 범위로 가둔다", (H.setZoom(2, 500, -5000), P.zoom.x === 0 && P.zoom.y === -720), zoomOf(w));
  ok("setZoom: 배율 1 이면 옮김은 0 이다", (H.setZoom(1, -300, -300), P.zoom.k === 1 && P.zoom.x === 0 && P.zoom.y === 0), zoomOf(w));
  ok("setZoom: 숫자가 아닌 값은 원래 크기로 본다", (H.setZoom(2, 0, 0), H.setZoom("x"), P.zoom.k === 1), zoomOf(w));
  H.setZoom(2, -640, -360);
  H.stop();
  ok("발표 끝: 확대 상태를 비운다", P.zoom.k === 1 && P.zoom.x === 0 && P.loupe === null && H.inkHeld() === false);
  ok("발표 밖: setZoom·resetZoom 은 false 다", H.setZoom(2, 0, 0) === false && H.resetZoom() === false && P.zoom.k === 1);
  ok("발표 끝: 창의 blur 리스너를 남기지 않는다", (w.win.on.blur || []).length === 0, (w.win.on.blur || []).length);
  // 다음 발표는 물려받지 않는다
  const r2 = open(w);
  ok("다음 발표는 원래 크기로 연다", w.P.zoom.k === 1 && r2.deck.style.transform === "translate(0px,0px) scale(1)" && !r2.root.classList.contains("pr-zoom-on"));
  H.stop();
  // 보드 발표에는 없다
  const b = world();
  b.H.startBoard({ page: slide([]), ratio: "16:9", onExit() {} });
  const br = rootOf(b), bp = b.P.slides[0];
  spread(bp, 200, 400);
  ok("보드 발표: 집기는 확대가 아니고 단추도 없다", b.P.zoom.k === 1 && !br.querySelector(".pr-zoom-reset") && b.H.setZoom(2, 0, 0) === false && b.H.inkHeld() === false);
  b.H.stop();
}

// ---- 5. 판서와 함께: 도구가 켜진 채 두 손가락 집기는 확대고 획이 남지 않는다
{
  const w = world(), { root, deck, slides } = open(w, { inkKey: "zoom-ink" }), P = w.P, H = w.H;
  key(w, "p", "KeyP");
  spread(slides[0], 200, 400, true);
  ok("펜 켜짐: 두 손가락 집기는 확대다", P.zoom.k === 2, zoomOf(w));
  ok("펜 켜짐: 첫 손가락이 시작한 획은 남지 않는다(진행 중인 획도 없다)", page(w, 0).length === 0 && !H.ink().drawing() && H.ink().held() === false, page(w, 0).length);
  // 집기 중 셋째 손가락은 획을 시작하지 않는다
  fire(slides[0], "pointerdown", F(13, 300, 500));
  fire(slides[0], "pointermove", F(13, 400, 500));
  fire(slides[0], "pointerup", F(13, 400, 500, { buttons: 0 }));
  ok("집기 중 셋째 손가락은 획을 만들지 않는다", page(w, 0).length === 0 && !H.ink().drawing());
  up2(slides[0], [440, 360], [840, 360]);
  ok("집기를 놓은 뒤에도 획은 없다", page(w, 0).length === 0 && P.zoom.k === 2, page(w, 0).length);
  // 확대 중 그린 획은 슬라이드 좌표로 남는다 — 화면 (640, 360) 은 확대(2배, 옮김 −640, −360) 아래 설계 (640, 360) 이다
  fire(slides[0], "pointerdown", F(A, 640, 360));
  fire(slides[0], "pointermove", F(A, 840, 360));
  fire(slides[0], "pointermove", F(A, 1040, 560));
  fire(slides[0], "pointerup", F(A, 1040, 560, { buttons: 0 }));
  const s = page(w, 0)[0];
  ok("확대 중 한 손가락(펜 도구)은 그리기다 — 옮기지 않는다", page(w, 0).length === 1 && P.zoom.x === -640 && P.zoom.y === -360, { n: page(w, 0).length, z: zoomOf(w) });
  ok("확대 중 그린 획의 좌표는 슬라이드 좌표(설계 px)다", s && s.pts[0] === 640 && s.pts[1] === 360 && s.pts[s.pts.length - 2] > 640 && s.pts[s.pts.length - 2] <= 840 && s.pts[s.pts.length - 1] <= 460, s && s.pts);
  // 그리는 중인 canvas 의 뒷버퍼는 확대를 곱하지 않는다
  const live = slides[0].querySelector(".ink-live");
  ok("확대 중 그리는 canvas 뒷버퍼는 맞춤 배율 × dpr 그대로다(확대를 곱하지 않는다)", live && live.width === 1280 * 2 && live.height === 720 * 2, live && [live.width, live.height]);
  // 오래 그리던 손가락 획에 닿은 둘째 손가락(손바닥)은 집기가 아니다
  H.resetZoom();
  fire(slides[0], "pointerdown", F(A, 200, 200));
  fire(slides[0], "pointermove", F(A, 260, 200));
  world.clock += 400;
  fire(slides[0], "pointerdown", F(B, 700, 500));
  fire(slides[0], "pointermove", F(B, 900, 600));
  fire(slides[0], "pointermove", F(A, 320, 200));
  fire(slides[0], "pointerup", F(B, 900, 600, { buttons: 0 }));
  fire(slides[0], "pointerup", F(A, 320, 200, { buttons: 0 }));
  ok("그리던 지 0.3초가 지난 손가락 획에 닿은 둘째 손가락은 집기가 아니다 — 확대하지 않고 획은 끊기지 않고 남는다", P.zoom.k === 1 && page(w, 0).length === 2 && page(w, 0)[1].pts.length === 6, { z: zoomOf(w), n: page(w, 0).length });
  // 지우개: 집기가 시작되면 지우기 전으로 되돌린다
  key(w, "e", "KeyE");
  fire(slides[0], "pointerdown", F(A, 260, 200));
  fire(slides[0], "pointerdown", F(B, 460, 200));
  fire(slides[0], "pointermove", F(B, 660, 200));
  up2(slides[0], [260, 200], [660, 200]);
  ok("지우개 켜짐: 집기는 확대고, 첫 손가락이 지운 획은 되돌아온다", P.zoom.k > 1 && page(w, 0).length === 2, { z: zoomOf(w), n: page(w, 0).length });
  H.resetZoom();
  // 레이저: 누르기는 클릭이 되지 않고, click 을 먹을 깃발도 남기지 않는다
  key(w, "l", "KeyL");
  fire(slides[0], "pointerdown", F(A, 1200, 100));
  fire(slides[0], "pointerdown", F(B, 1000, 100));
  fire(slides[0], "pointermove", F(B, 800, 100));
  up2(slides[0], [1200, 100], [800, 100]);
  ok("레이저 켜짐: 집기는 확대고 가장자리에 댄 첫 손가락은 넘김이 되지 않는다", P.zoom.k === 2 && P.idx === 0, { z: zoomOf(w), idx: P.idx });
  ok("레이저 켜짐: 거둔 누르기가 다음 별개 click 을 먹지 않는다", clickEaten(w, root.querySelector(".pr-ink-bar")) === false);
  mouseDrag(w, slides[0], [[1200, 100]]);
  ok("레이저 켜짐·확대 중: 가장자리의 레이저 클릭도 넘기지 않는다", P.idx === 0 && P.zoom.k === 2, { idx: P.idx, z: zoomOf(w) });
  H.resetZoom();
  mouseDrag(w, slides[0], [[1200, 100]]);
  ok("레이저 켜짐·원래 크기: 가장자리의 레이저 클릭은 지금처럼 다음이다", P.idx === 1, P.idx);
  H.stop();
}

// ---- 6. 펜만 판서: 손가락 집기·옮기기는 그대로, 펜 획 중의 두 손가락은 집기가 아니다
{
  const w = world(), { root, deck, slides } = open(w, { penOnly: true }), P = w.P, H = w.H;
  const pen = (x, y, more) => Object.assign({ pointerType: "pen", pointerId: 7, clientX: x, clientY: y, buttons: 1 }, more);
  key(w, "p", "KeyP");
  spread(slides[0], 200, 400);
  ok("펜만 판서·펜 켜짐: 손가락 집기는 확대다", P.zoom.k === 2 && page(w, 0).length === 0, zoomOf(w));
  fire(slides[0], "pointerdown", F(A, 700, 400));
  fire(slides[0], "pointermove", F(A, 800, 400));
  fire(slides[0], "pointerup", F(A, 800, 400, { buttons: 0 }));
  ok("펜만 판서·확대 중: 손가락 끌기는 옮기기다(획이 아니다)", P.zoom.x === -540 && page(w, 0).length === 0, zoomOf(w));
  // 펜 획 중 두 손가락(손바닥)
  fire(slides[0], "pointerdown", pen(300, 300));
  fire(slides[0], "pointermove", pen(340, 300));
  down2(slides[0], [600, 500], [800, 500]);
  move2(slides[0], [500, 500], [900, 500]);
  ok("펜 획 중 닿은 두 손가락은 집기가 아니다 — 배율이 바뀌지 않고 펜 획은 이어진다", P.zoom.k === 2 && H.ink().drawing() === true, zoomOf(w));
  up2(slides[0], [500, 500], [900, 500]);
  fire(slides[0], "pointermove", pen(380, 300));
  fire(slides[0], "pointerup", pen(380, 300, { buttons: 0 }));
  ok("그 펜 획은 한 획으로 확정된다(점 셋)", page(w, 0).length === 1 && page(w, 0)[0].pts.length === 6, page(w, 0).map(x => x.pts.length));
  // 옮기는 중에는 펜도 새 획을 시작하지 않는다
  fire(slides[0], "pointerdown", F(A, 700, 400));
  fire(slides[0], "pointerdown", pen(300, 500));
  fire(slides[0], "pointermove", pen(360, 500));
  fire(slides[0], "pointerup", pen(360, 500, { buttons: 0 }));
  fire(slides[0], "pointerup", F(A, 700, 400, { buttons: 0 }));
  ok("손가락으로 옮기는 중에는 새 판서를 시작하지 않는다", page(w, 0).length === 1, page(w, 0).length);
  H.stop();
}

// ---- 7. 돋보기: 켜고 끄기·자리·사본·집기로 지름
{
  const w = world(), { root, deck, slides } = open(w, { inkKey: "loupe" }), P = w.P, H = w.H;
  const bar = root.querySelector(".pr-ink-bar"), lb = bar.querySelector(".pr-ink-loupe-btn");
  ok("도구 막대에 「돋보기」 단추가 있다", !!lb && lb.textContent === "돋보기");
  key(w, "m", "KeyM");
  ok("M: 돋보기 도구를 켠다(뿌리에 pr-ink-on·pr-ink-loupe, 단추 켜짐)", toolOf(w) === "loupe" && root.classList.contains("pr-ink-on") && root.classList.contains("pr-ink-loupe") && lb.classList.contains("on"), toolOf(w));
  key(w, "m", "KeyM");
  ok("M: 다시 누르면 끈다", toolOf(w) === "" && !root.classList.contains("pr-ink-loupe"));
  fire(lb, "click", {});
  ok("단추: 누르면 켠다", toolOf(w) === "loupe");
  ok("켜기만 해서는 돋보기 창이 없다", !loupeOf(root) && P.loupe === null);
  // 끝난 판서 획과 단계 숨김이 사본에 그대로 있는가를 보려고 둘째 장에서 본다
  H.jump(1);
  key(w, "p", "KeyP");
  mouseDrag(w, slides[1], [[100, 600], [140, 600], [180, 600]]);
  key(w, "m", "KeyM");
  fire(slides[1], "pointerdown", { buttons: 1, clientX: 400, clientY: 300 });
  fire(slides[1], "mousedown", { buttons: 1, clientX: 400, clientY: 300 });
  const lens = loupeOf(root), inner = lens && lens.querySelector(".pr-loupe-deck");
  ok("누르면 돋보기 창이 뜬다(P.loupe 는 누른 자리의 설계 좌표)", !!lens && lens.parentNode === root && P.loupe && P.loupe.x === 400 && P.loupe.y === 300, P.loupe);
  ok("창 지름은 기본 220px, 창 가운데가 누른 자리보다 반지름 × 0.3(33px) 위다 — 누른 자리는 창 안 가운데 조금 아래", lens && lens.style.width === "220px" && lens.style.height === "220px" && lens.style.left === "290px" && lens.style.top === "157px", lens && lens.style);
  ok("창 안 덱: 누른 점이 창 가운데에 오게 2배로 놓는다", inner && inner.style.transform === "translate(-690px,-490px) scale(2)", inner && inner.style.transform);
  ok("창 안 덱은 덱과 같은 쪽 크기·그림·표 번호 시작값을 건다", inner && inner.style["--page-w"] === "1280px" && inner.style["--page-h"] === "720px" && inner.style["counter-reset"] === "fig 0 tbl 0" && inner.classList.contains("pages") && inner.classList.contains("r169"), inner && inner.style);
  const copy = inner && inner.kids[0];
  ok("사본은 지금 장이다 — 끝난 판서 획은 함께 있고 그리는 중 canvas 는 뗀다", copy && copy !== slides[1] && copy.classList.contains("page") && copy.classList.contains("pr-cur") && copy.querySelectorAll(".ink-pen path").length === 1 && !copy.querySelector(".ink-live"),
    copy && copy.kids.map(k => k.className));
  ok("사본은 지금 보이는 모습이다 — 아직 숨은 단계의 표지가 남는다", copy && copy.querySelectorAll(".pr-pending").length === 2);
  ok("돋보기 누르기 동안 inkHeld 가 참이다", H.inkHeld() === true);
  fire(slides[1], "pointermove", { buttons: 1, clientX: 700, clientY: 50 });
  ok("움직이면 따라간다 — 위 끝에서는 창만 화면 안으로 당기고(위 0) 창 가운데의 내용은 그대로 누른 자리다", P.loupe.x === 700 && P.loupe.y === 50 && lens.style.left === "590px" && lens.style.top === "0px" && inner.style.transform === "translate(-1290px,10px) scale(2)", [lens.style.left, lens.style.top, inner.style.transform]);
  ok("움직여도 사본은 다시 만들지 않는다", inner.kids[0] === copy);
  fire(slides[1], "pointermove", { buttons: 1, clientX: 20, clientY: 400 });
  ok("왼쪽 끝에서는 창을 화면 안에 가둔다(초점은 그대로)", lens.style.left === "0px" && inner.style.transform === "translate(70px,-690px) scale(2)", [lens.style.left, inner.style.transform]);
  // 단계가 바뀌면 사본을 새 모습으로 바꾼다
  H.next();
  ok("누른 채 단계가 바뀌면 사본을 새 모습으로 바꾼다", P.step === 1 && inner.kids[0] !== copy && inner.kids[0].querySelectorAll(".pr-pending").length === 1 && loupeOf(root) === lens);
  fire(slides[1], "pointerup", { clientX: 20, clientY: 400 });
  fire(slides[1], "mouseup", { clientX: 20, clientY: 400 });
  ok("떼면 사라진다", !loupeOf(root) && P.loupe === null && H.inkHeld() === false);
  ok("돋보기 누르기는 넘김이 아니고 뒤따르는 click 을 먹는다", clickEaten(w, slides[1]) === true && P.idx === 1);
  // 장이 바뀌면 거둔다
  fire(slides[1], "pointerdown", { buttons: 1, clientX: 400, clientY: 300 });
  H.next(); H.next();
  ok("누른 채 장이 바뀌면 돋보기를 거둔다", P.idx === 2 && !loupeOf(root) && P.loupe === null);
  fire(slides[2], "pointerup", { clientX: 400, clientY: 300 });
  // 집기 = 지름 바꾸기(확대는 아니다)
  down2(slides[2], [540, 360], [740, 360]);
  ok("돋보기 켜짐: 두 손가락을 대면 가운데에 창이 뜬다(지름을 보면서 바꾼다)", !!loupeOf(root) && P.loupe.x === 640 && P.loupe.y === 360 && loupeOf(root).style.width === "220px");
  move2(slides[2], [490, 360], [790, 360]);
  ok("돋보기 켜짐: 집기는 창 지름을 바꾼다(1.5배 → 330px) — 확대는 아니다", P.loupeD === 330 && loupeOf(root).style.width === "330px" && P.zoom.k === 1, { d: P.loupeD, z: zoomOf(w) });
  move2(slides[2], [140, 360], [1140, 360]);
  ok("지름 한도: 480px 를 넘지 않는다", P.loupeD === 480, P.loupeD);
  move2(slides[2], [630, 360], [650, 360]);
  ok("지름 한도: 120px 아래로 가지 않는다", P.loupeD === 120, P.loupeD);
  move2(slides[2], [540, 360], [740, 360]);
  up2(slides[2], [540, 360], [740, 360]);
  ok("집기를 놓으면 창은 사라지고 지름은 남는다", !loupeOf(root) && P.loupeD === 220 && toolOf(w) === "loupe");
  fire(slides[2], "wheel", { ctrlKey: true, deltaY: -Math.log(1.5) / 0.01, clientX: 640, clientY: 360 });
  ok("돋보기 켜짐: Ctrl+휠도 창 지름을 바꾼다", P.loupeD === 330 && P.zoom.k === 1, P.loupeD);
  // 확대한 화면 위의 돋보기: 반지름·자리는 보이는 배율을 따른다
  key(w, "m", "KeyM");
  H.setZoom(2, -640, -360);
  key(w, "m", "KeyM");
  fire(slides[2], "pointerdown", { buttons: 1, clientX: 640, clientY: 400 });
  const l2 = loupeOf(root), i2 = l2 && l2.querySelector(".pr-loupe-deck");
  ok("확대 중 돋보기: 초점은 슬라이드 좌표, 창 안은 보이는 배율의 2배다", P.loupe.x === 640 && P.loupe.y === 380 && l2.style.width === "330px" && i2.style.transform === "translate(-2395px,-1355px) scale(4)", [P.loupe, l2 && l2.style.width, i2 && i2.style.transform]);
  ok("확대 중 돋보기: 창 가운데는 화면의 누른 자리(640, 400)보다 반지름(165) × 0.3 위다", l2.style.left === "475px" && l2.style.top === "185.5px", [l2.style.left, l2.style.top]);
  fire(slides[2], "pointerup", { clientX: 640, clientY: 400 });
  H.stop();
  ok("발표 끝: 돋보기 지름은 다음 발표가 물려받지 않는다", P.loupeD === 220);
}

// ---- 8. 돋보기와 펜만 판서: 손가락도 돋보기를 쓴다
{
  const w = world(), { root, slides } = open(w, { penOnly: true }), P = w.P, H = w.H;
  key(w, "m", "KeyM");
  fire(slides[0], "pointerdown", F(A, 400, 300));
  ok("펜만 판서여도 손가락으로 돋보기를 쓴다", !!loupeOf(root) && P.loupe.x === 400 && H.inkHeld() === true);
  world.clock += 600; // 천천히(600ms) 옆으로 옮겨 읽는다
  fire(slides[0], "pointermove", F(A, 900, 300));
  fire(slides[0], "pointerup", F(A, 900, 300, { buttons: 0 }));
  ok("손가락으로 천천히 가로로 옮기고 떼면 장은 그대로고 창은 사라진다", P.idx === 0 && !loupeOf(root));
  key(w, "p", "KeyP");
  fire(slides[0], "pointerdown", F(A, 400, 300));
  fire(slides[0], "pointermove", F(A, 500, 300));
  fire(slides[0], "pointerup", F(A, 500, 300, { buttons: 0 }));
  ok("펜 도구로 바꾸면 손가락은 다시 그리지 않는다(펜만 판서 그대로)", page(w, 0).length === 0 && !loupeOf(root));
  H.stop();
}

// ---- 8b. 돋보기 중 빠른 좌·우 밀기 = 창을 거두고 이전·다음 장(ink.js flicked — 가로 80px 이상·세로 ≤ 가로 × 0.5·250ms 이내, 펜·손가락만)
{
  const w = world(), { root, slides } = open(w, { penOnly: true, inkKey: "flick" }), P = w.P, H = w.H;
  key(w, "m", "KeyM");
  H.jump(1);
  // swipe 는 (x0, y) 에서 눌러 ms 동안 (x1, y + dy) 로 옮겨 뗀다
  const swipe = (kind, x0, x1, ms, dy, id) => {
    const ev = (x, y, more) => Object.assign({ pointerType: kind, pointerId: id || 21, clientX: x, clientY: y, buttons: 1 }, more);
    fire(slides[P.idx], "pointerdown", ev(x0, 300));
    world.clock += ms / 2;
    fire(slides[P.idx], "pointermove", ev((x0 + x1) / 2, 300 + (dy || 0) / 2));
    world.clock += ms / 2;
    fire(slides[P.idx], "pointerup", ev(x1, 300 + (dy || 0), { buttons: 0 }));
  };
  ok("바탕: 둘째 장 0단계", P.idx === 1 && P.step === 0, [P.idx, P.step]);
  swipe("touch", 700, 640, 120);
  ok("짧은 가로 이동(60px)은 밀기가 아니다", P.idx === 1 && P.step === 0 && !loupeOf(root), [P.idx, P.step]);
  swipe("touch", 700, 200, 400);
  ok("느린 가로 이동(500px·400ms)은 밀기가 아니다 — 창이 따라가다 떼면 사라진다", P.idx === 1 && P.step === 0 && !loupeOf(root), [P.idx, P.step]);
  swipe("touch", 700, 500, 120, 120);
  ok("비스듬한 이동(세로가 가로의 0.5 배 넘음)은 밀기가 아니다", P.idx === 1 && P.step === 0, [P.idx, P.step]);
  swipe("mouse", 700, 300, 100, 0, 1);
  ok("마우스는 빠르게 끌어도 밀기가 아니다", P.idx === 1 && P.step === 0, [P.idx, P.step]);
  // 밀기 동안 뜬 창은 청중에도 간다 — 떼어 밀기가 되면 청중에도 돋보기 없음이다(판서 책의 보기 상태 — 중계가 싣는 값)
  fire(slides[1], "pointerdown", F(21, 700, 300));
  const midLoupe = w.I.bookFor("flick").loupe;
  world.clock += 100;
  fire(slides[1], "pointermove", F(21, 600, 300));
  world.clock += 150;
  fire(slides[1], "pointerup", F(21, 500, 300, { buttons: 0 }));
  ok("손가락을 왼쪽으로 빠르게(200px·250ms) 밀면 다음(둘째 장의 1단계)이고 창은 사라진다", P.idx === 1 && P.step === 1 && !loupeOf(root) && P.loupe === null && H.inkHeld() === false, [P.idx, P.step]);
  ok("밀기 동안의 창은 청중 보기 상태에 실렸다가, 밀기가 되면 돋보기 없음이 된다", !!midLoupe && w.I.bookFor("flick").loupe === null, midLoupe);
  swipe("pen", 300, 700, 150);
  ok("펜을 오른쪽으로 빠르게 밀면 이전", P.idx === 1 && P.step === 0 && !loupeOf(root), [P.idx, P.step]);
  swipe("touch", 700, 500, 251);
  ok("251ms 는 밀기가 아니다(시간 상한 250ms)", P.idx === 1 && P.step === 0, [P.idx, P.step]);
  swipe("touch", 700, 621, 100);
  ok("가로 79px 는 밀기가 아니다(하한 80px)", P.idx === 1 && P.step === 0, [P.idx, P.step]);
  swipe("touch", 700, 620, 100, 40);
  ok("가로 80px·세로 40px(0.5 배)는 밀기다", P.idx === 1 && P.step === 1, [P.idx, P.step]);
  // 두 손가락 집기(지름 조절)로 바뀐 누르기는 떼어도 밀기가 아니다
  fire(slides[1], "pointerdown", F(A, 700, 300));
  fire(slides[1], "pointerdown", F(B, 800, 300));
  fire(slides[1], "pointermove", F(A, 400, 300));
  fire(slides[1], "pointerup", F(A, 400, 300, { buttons: 0 }));
  fire(slides[1], "pointerup", F(B, 800, 300, { buttons: 0 }));
  ok("집기로 바뀐 누르기는 빠르게 옆으로 떼어도 넘기지 않는다", P.idx === 1 && P.step === 1 && !loupeOf(root), [P.idx, P.step]);
  // 시간은 입력 시각(event.timeStamp)의 차다 — 처리기가 도는 시각(performance.now)과 따로 준다(리뷰 P2-3: 바쁜 주 스레드가 down·up 을 늦게 연달아 배달)
  const swipeAt = (x0, x1, t0, t1, wait) => {
    fire(slides[1], "pointerdown", F(21, x0, 300, { timeStamp: t0 }));
    world.clock += wait;
    fire(slides[1], "pointerup", F(21, x1, 300, { buttons: 0, timeStamp: t1 }));
  };
  swipeAt(700, 600, 1000, 1500, 0);
  ok("입력 시각이 500ms 떨어진 100px 이동은 같은 처리 시각에 배달돼도 밀기가 아니다", P.idx === 1 && P.step === 1 && !loupeOf(root), [P.idx, P.step]);
  swipeAt(700, 600, 2000, 2100, 600);
  ok("입력 시각이 100ms 떨어졌으면 처리가 600ms 늦어도 밀기다(다음 — 둘째 장 2단계)", P.idx === 1 && P.step === 2 && !loupeOf(root), [P.idx, P.step]);
  swipeAt(400, 500, 3000, 3250, 0);
  ok("입력 시각 250ms 차는 밀기다(이전 — 1단계)", P.idx === 1 && P.step === 1, [P.idx, P.step]);
  swipeAt(400, 500, 4000, 4251, 0);
  ok("입력 시각 251ms 차는 처리 시각이 같아도 밀기가 아니다", P.idx === 1 && P.step === 1, [P.idx, P.step]);
  // 2회차 리뷰 P3: 유한한 timeStamp 는 0 도 입력 시각이다. 차가 음수이거나 한쪽만 timeStamp 면(비교할 수 없다) 밀기가 아니다
  world.clock += 850;
  swipeAt(700, 600, 0, 500, 1);
  ok("down 입력 시각 0·up 500 은 처리 시각이 850·851 이어도 밀기가 아니다(0 을 빠진 값으로 보지 않는다)", P.idx === 1 && P.step === 1 && !loupeOf(root), [P.idx, P.step]);
  swipeAt(700, 600, 0, 100, 0);
  ok("down 입력 시각 0·up 100 은 밀기다(다음 — 2단계)", P.idx === 1 && P.step === 2 && !loupeOf(root), [P.idx, P.step]);
  swipeAt(400, 500, 5000, 4900, 0);
  ok("up 입력 시각이 down 보다 앞서면(음수 차) 밀기가 아니다", P.idx === 1 && P.step === 2, [P.idx, P.step]);
  fire(slides[1], "pointerdown", F(21, 400, 300, { timeStamp: world.clock - 100 })); // 처리 시각과 견주면 100ms 지만 출처가 다르다
  fire(slides[1], "pointerup", F(21, 500, 300, { buttons: 0 }));
  ok("down 만 timeStamp 가 있으면(비교할 수 없는 시각) 밀기가 아니다", P.idx === 1 && P.step === 2 && !loupeOf(root), [P.idx, P.step]);
  swipeAt(400, 500, 6000, 6100, 0);
  ok("둘 다 timeStamp 인 100ms 차는 밀기다(이전 — 1단계, 대조)", P.idx === 1 && P.step === 1, [P.idx, P.step]);
  // 돋보기 도구가 아니면(펜만 판서의 펜 도구) 이 판정은 없다 — 손가락 밀기는 호스트 몫이다
  key(w, "p", "KeyP");
  swipe("touch", 700, 300, 100);
  ok("돋보기 도구가 아니면 발표는 손가락 밀기를 넘김으로 치지 않는다(호스트 몫)", P.idx === 1 && P.step === 1, [P.idx, P.step]);
  H.stop();
}

// ---- 8c. 코드 복사 단추에 닿은 누르기는 넘김·크게 보기가 아니고 단추가 click 을 받는다(present.js NOT_STAGE·ink.js BLOCKED — 1회차 리뷰 수정:
// 둘레 없음). 단추는 오른쪽 위 끝(가장자리 띠 안)이다. 복사 자체(codecopy.js)는 이 시험에 싣지 않는다 — 단추가 받은 click 을 적어
// 「복사가 받을 click 의 수·Alt」로 본다(복사 내용·횟수는 code_copy_present.cjs 구간 4). 단추 밖 가장자리 누르기는 넘김이다(대조).
{
  const w = world(), P = w.P, H = w.H;
  const codePage = (step) => { const pre = new El("pre"); if (step) pre.dataset.step = "1"; pre.appendChild(new El("code")); const b = pre.appendChild(new El("button")); b.className = "itda-codecopy"; return slide([pre], step ? 1 : 0); };
  H.start({ pages: [codePage(), codePage(), slide([]), codePage(true), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {} });
  const root = rootOf(w);
  liveRect(root.querySelector(".pr-deck"));
  // 오른쪽 위 끝의 단추(1240~1272, 80~112) — 가장자리 띠(x > 1190.4) 안이다
  const RECT = () => ({ left: 1240, top: 80, right: 1272, bottom: 112, width: 32, height: 32 });
  for (const s of P.slides) { const b = s.querySelector(".itda-codecopy"); if (b) b.getBoundingClientRect = RECT; }
  const body = i => P.slides[i].querySelector(".page-body"), btn = i => P.slides[i].querySelector(".itda-codecopy");
  // 단추가 받은 click(복사가 받는다 — 문서 위임 처리기 자리): 「장 번호」 또는 Alt 면 「장 번호*」
  const got = [];
  root.addEventListener("click", e => { const b = e.target.closest && e.target.closest(".itda-codecopy"); if (b) got.push((b.closest(".pr-notes") ? "노트" : String(P.slides.indexOf(b.closest(".page")))) + (e.altKey ? "*" : "")); });
  const at = { clientX: 1256, clientY: 96 };
  // press 는 누르기 하나다 — 포인터(kind) down·up, 호환 mousedown, 창 붙잡기 단계(eatClick)가 먹지 않으면 click. hold 면 사이에 0.6초
  const press = (t, kind, more, hold) => {
    const ev = Object.assign({ pointerId: 31 }, kind, at, more);
    fire(t, "pointerdown", Object.assign({ buttons: 1 }, ev));
    if (hold) world.clock += 600;
    fire(t, "pointerup", Object.assign({ buttons: 0 }, ev));
    fire(t, "mousedown", Object.assign({ buttons: 1, clientX: ev.clientX, clientY: ev.clientY, altKey: !!ev.altKey }));
    if (!clickEaten(w, t)) fire(t, "click", { clientX: ev.clientX, clientY: ev.clientY, altKey: !!ev.altKey });
  };
  const mouse = { pointerType: "mouse" }, finger = { pointerType: "touch" }, pen = { pointerType: "pen" };
  for (const [name, tool] of [["도구 꺼짐", ""], ["레이저", "laser"], ["펜만 판서", "pen"]]) {
    H.jump(0);
    got.length = 0;
    H.setPenOnly(tool === "pen");
    H.ink().setTool(tool);
    press(btn(0), mouse);
    press(btn(0), tool === "pen" ? pen : finger, {}, true);
    press(btn(0), mouse, { altKey: true });
    ok(`단추 탭·길게·Alt(${name}): 같은 장·단추가 click 세 번을 받는다`, P.idx === 0 && JSON.stringify(got) === JSON.stringify(["0", "0", "0*"]), [P.idx, got]);
    H.ink().setTool("");
    H.setPenOnly(false);
  }
  // 노트 단추(노트 칸 — 판서·넘김 밖)
  H.setNotes(true);
  const nb = root.querySelector(".pr-notes-body").appendChild(new El("button"));
  nb.className = "itda-codecopy";
  got.length = 0;
  press(nb, mouse);
  press(nb, finger, {}, true);
  press(nb, mouse, { altKey: true });
  ok("노트 단추 탭·길게·Alt: 같은 장·단추가 click 세 번을 받는다", P.idx === 0 && JSON.stringify(got) === JSON.stringify(["노트", "노트", "노트*"]), [P.idx, got]);
  nb.remove();
  H.setNotes(false);
  // 대조: 단추를 4px 빗나간 가장자리 누르기는 다음이다(둘레 없음 — 깨지는 입력으로 받아들였다)
  got.length = 0;
  press(body(0), mouse, { clientX: 1236 });
  ok("대조: 단추를 빗나간(4px) 오른쪽 가장자리 누르기는 다음이고 단추는 click 을 받지 않는다", P.idx === 1 && got.length === 0, [P.idx, got]);
  H.ink().setTool("laser");
  press(body(1), finger, { clientX: 1236 });
  ok("대조(레이저): 단추를 빗나간 가장자리 클릭은 다음이다", P.idx === 2 && got.length === 0, [P.idx, got]);
  H.ink().setTool("");
  // 검은 화면은 단추가 숨어(present.css) 어디든 다음이다
  H.jump(1);
  H.setBlack(true);
  press(body(1), mouse, { clientX: 1236 });
  ok("검은 화면: 단추 자리 곁 누르기도 다음이다(지금처럼)", P.idx === 2, [P.idx, P.black]);
  H.setBlack(false);
  // 아직 공개하지 않은 단계(pre[data-step].pr-pending — visibility: hidden 이라 사각형은 있다) 안 단추는 넘김을 가로막지 않는다(리뷰 P2-2)
  H.jump(3);
  const pend = P.slides[3].querySelector("pre");
  ok("바탕: 넷째 장 단추 블록은 미공개 단계(pr-pending)이고 단추 사각형이 있다", pend.classList.contains("pr-pending") && btn(3).getBoundingClientRect().width === 32, pend.className);
  got.length = 0;
  press(body(3), mouse);
  ok("미공개 단계 단추 자리(가려져 대상은 본문)의 가장자리 누르기는 다음 단계를 공개한다", P.idx === 3 && P.step === 1 && !pend.classList.contains("pr-pending") && got.length === 0, [P.idx, P.step, got]);
  press(btn(3), mouse);
  press(body(3), mouse, { clientX: 1236 });
  ok("공개 뒤: 단추 누르기는 복사(넘김 없음), 빗나간 가장자리 누르기는 다음 장", JSON.stringify(got) === JSON.stringify(["3"]) && P.idx === 4, [P.idx, got]);
  H.stop();
}

// ---- 9. 청중: 보기 상태(z·m)가 판서 중계로 가고 청중 화면이 따라간다
async function audienceCases() {
  const pw = world(), { root, deck, slides } = open(pw, { inkKey: "aud" }), P = pw.P, H = pw.H;
  const aw = world();
  aw.H.start({ pages: [slide([]), slide([stepItem(1), stepItem(2)], 2), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {}, audience: true });
  const ar = rootOf(aw), adeck = ar.querySelector(".pr-deck"), av = aw.H.inkView();
  const sent = [], held = [];
  let live = true; // 거짓이면 청중에 넘기지 않고 쥔다(늦게 온 것을 흉내 낸다)
  pw.I.relay("aud", { ink: j => { sent.push(j); if (live) av.apply(j); else held.push(j); return ""; }, laser() {} });
  await pump();
  const opsOf = from => sent.slice(from).flatMap(j => JSON.parse(j).ops);
  ok("청중: 처음 reset 에는 보기 상태 연산이 없다(원래 크기)", JSON.parse(sent[0]).k === "reset" && !opsOf(0).some(op => op[0] === "z" || op[0] === "m"), sent[0]);
  let n = sent.length;
  spread(slides[0], 200, 300, true);
  move2(slides[0], [440, 360], [840, 360]);
  up2(slides[0], [440, 360], [840, 360]);
  await pump();
  const zs = opsOf(n).filter(op => op[0] === "z");
  ok("청중 전송: 집기 한 번의 여러 값은 보낼 줄에서 마지막 값 하나로 합친다", zs.length === 1 && JSON.stringify(zs[0]) === JSON.stringify(["z", 0, 2, -640, -360]), zs);
  ok("청중 전송: 확대는 판서 묶음(k \"\")으로 간다 — 새 길이 없다", sent.slice(n).every(j => JSON.parse(j).k === ""), sent.slice(n));
  ok("청중 화면: 같은 확대를 그린다", aw.P.zoom.k === 2 && aw.P.zoom.x === -640 && aw.P.zoom.y === -360 && adeck.style.transform === "translate(-640px,-360px) scale(2)" && ar.classList.contains("pr-zoom-on"), adeck.style.transform);
  ok("청중 화면: 「원래 크기」 단추·입력은 없다", !ar.querySelector(".pr-zoom-reset") && aw.H.setZoom(1, 0, 0) === false && aw.P.zoom.k === 2);
  spread(adeck.kids[0], 200, 400);
  ok("청중 화면: 손가락 집기를 받지 않는다", aw.P.zoom.k === 2, aw.P.zoom);
  // 돋보기
  n = sent.length;
  key(pw, "m", "KeyM");
  fire(slides[0], "pointerdown", { buttons: 1, clientX: 640, clientY: 400 });
  await pump();
  const m1 = opsOf(n).filter(op => op[0] === "m");
  ok("청중 전송: 돋보기는 [m, 장, 초점 x, y, 반지름(설계 px), 배율] 이다", m1.length === 1 && JSON.stringify(m1[0]) === JSON.stringify(["m", 0, 640, 380, 55, 2]), m1);
  const pl = loupeOf(root), al = loupeOf(ar);
  ok("청중 화면: 같은 자리·같은 크기의 돋보기를 그린다", !!al && al.style.width === pl.style.width && al.style.left === pl.style.left && al.style.top === pl.style.top
    && al.querySelector(".pr-loupe-deck").style.transform === pl.querySelector(".pr-loupe-deck").style.transform, al && [al.style.width, al.style.left, al.style.top]);
  aw.H.show({ black: true });
  ok("청중 화면: 검은 화면이면 돋보기를 숨긴다", !loupeOf(ar));
  aw.H.show({ black: false });
  ok("청중 화면: 검은 화면을 걷으면 다시 보인다", !!loupeOf(ar));
  n = sent.length;
  fire(slides[0], "pointerup", { clientX: 640, clientY: 400 });
  await pump();
  ok("청중 전송: 떼면 돋보기 없음([m])이 가고 청중 화면에서도 사라진다", JSON.stringify(opsOf(n)) === JSON.stringify([["m"]]) && !loupeOf(ar), opsOf(n));
  key(pw, "m", "KeyM");
  // 늦게 붙은 청중: reset 하나에 지금 확대가 실린다
  const lw = world();
  lw.H.start({ pages: [slide([]), slide([]), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {}, audience: true });
  const late = [];
  const lr = pw.I.relay("aud", { ink: j => { late.push(j); lw.H.inkView().apply(j); return ""; }, laser() {} });
  await pump();
  ok("늦게 붙은 청중: reset 묶음에 지금 확대가 실려 같은 화면이 된다", late.length === 1 && JSON.parse(late[0]).k === "reset" && lw.P.zoom.k === 2 && lw.P.zoom.x === -640, { n: late.length, z: lw.P.zoom });
  lr.close();
  lw.H.stop();
  // 다시 원래 청중으로 잇는다(reset 이 한 번 더 간다)
  pw.I.relay("aud", { ink: j => { sent.push(j); if (live) av.apply(j); else held.push(j); return ""; }, laser() {} });
  await pump();
  // 장 넘김: 발표자가 넘기면 [z] 가 간다. 청중은 장(show)과 보기 상태가 어느 차례로 와도 같다
  n = sent.length;
  H.next();
  await pump();
  ok("청중 전송: 장을 넘기면 원래 크기([z])가 간다", JSON.stringify(opsOf(n).filter(op => op[0] === "z")) === JSON.stringify([["z"]]), opsOf(n));
  aw.H.show({ i: 1 });
  ok("청중 화면: 넘어간 장은 원래 크기다", aw.P.idx === 1 && aw.P.zoom.k === 1 && !ar.classList.contains("pr-zoom-on"), aw.P.zoom);
  // 보기 상태가 장보다 먼저 온다: 발표자가 다음 장으로 넘기고 곧 확대(둘째 장에는 단계가 있어 jump 로 넘긴다)
  H.jump(2);
  spread(slides[2], 200, 400);
  await pump();
  ok("청중 화면: 아직 넘어오지 않은 장의 확대는 지금 장에 그리지 않는다", aw.P.idx === 1 && aw.P.zoom.k === 1 && av.zoom().i === 2, { idx: aw.P.idx, z: aw.P.zoom });
  aw.H.show({ i: 2 });
  ok("청중 화면: 그 장으로 넘어오면 받아 둔 확대를 그린다", aw.P.idx === 2 && aw.P.zoom.k === 2 && aw.P.zoom.x === -640, aw.P.zoom);
  // 장이 보기 상태보다 먼저 온다: 청중이 먼저 넘어가고 [z] 는 늦게 온다
  live = false;
  H.prev();
  await pump();
  aw.H.show({ i: 1, step: 2 });
  ok("청중 화면: 장이 먼저 넘어오면 옛 장의 확대는 그리지 않는다(원래 크기)", aw.P.idx === 1 && aw.P.zoom.k === 1, aw.P.zoom);
  for (const j of held.splice(0)) av.apply(j);
  live = true;
  ok("청중 화면: 늦게 온 [z] 뒤에도 원래 크기다", aw.P.zoom.k === 1 && av.zoom() === null);
  // 단계만 바뀌면 청중의 확대도 그대로다
  spread(slides[1], 200, 400);
  await pump();
  aw.H.show({ i: 1, step: 1 });
  ok("청중 화면: 같은 장의 단계만 바뀌면 확대는 그대로다", aw.P.step === 1 && aw.P.zoom.k === 2, aw.P.zoom);
  // 청중 canvas 뒷버퍼는 확대를 곱하지 않는다
  av.apply({ k: "", ops: [["b", 1, 900, "pen", 0, 1, 0], ["a", 900, [10, 10, 20, 20]]] });
  runRaf(aw);
  const alive = aw.P.slides[1].querySelector(".ink-live");
  ok("청중 화면: 그리는 canvas 뒷버퍼는 확대를 곱하지 않는다", alive && alive.width === 1280 * 2, alive && alive.width);
  // 발표가 끝나면 원래 크기가 간다
  n = sent.length;
  H.stop();
  await pump();
  ok("청중 전송: 발표가 끝나면 원래 크기([z])가 간다", opsOf(n).some(op => op.length === 1 && op[0] === "z") && aw.P.zoom.k === 1 && av.zoom() === null, opsOf(n));
  ok("발표 끝: 판서 책에 보기 상태가 남지 않는다(다음 발표의 reset 에 실리지 않는다)", pw.I.bookFor("aud").zoom === null && pw.I.bookFor("aud").loupe === null);

  // ---- 받는 쪽(view) 단독: 받는 범위·모르는 연산·reset·붙이기 전에 받은 값
  const v = pw.I.view();
  const z = ops => { v.apply({ k: "", ops }); return v.zoom(); };
  ok("view: [z, 장, 배율, x, y] 를 받아 둔다(붙이기 전에도)", JSON.stringify(z([["z", 3, 2, -100, -50]])) === JSON.stringify({ i: 3, k: 2, x: -100, y: -50 }), v.zoom());
  const bad = [["z", 3, 0.5, 0, 0], ["z", 3, 9, 0, 0], ["z", 3, 2, 10, 0], ["z", 3, 2, 0, "0"], ["z", -1, 2, 0, 0], ["z", 3, 2], ["z", 3, NaN, 0, 0]];
  ok("view: 범위 밖·모양이 틀린 z 는 그 연산만 버린다(앞 값 그대로)", bad.every(op => { const r = z([op]); return r && r.i === 3 && r.k === 2 && r.x === -100; }), v.zoom());
  ok("view: 배율 1 의 z 는 원래 크기다", z([["z", 3, 1, 0, 0]]) === null);
  z([["z", 3, 2, -100, -50]]);
  ok("view: 돋보기 [m, …] 을 받아 둔다", (v.apply({ k: "", ops: [["m", 3, 10, 20, 55, 2]] }), JSON.stringify(v.loupe()) === JSON.stringify({ i: 3, x: 10, y: 20, r: 55, k: 2 })), v.loupe());
  const badM = [["m", 3, -1, 20, 55, 2], ["m", 3, 10, 20, 0, 2], ["m", 3, 10, 20, 55, 0.5], ["m", 3, 10, 20, 55], ["m", "3", 10, 20, 55, 2]];
  ok("view: 범위 밖·모양이 틀린 m 은 버린다", badM.every(op => { v.apply({ k: "", ops: [op] }); const r = v.loupe(); return r && r.x === 10 && r.r === 55; }), v.loupe());
  ok("view: 모르는 연산은 지금처럼 버린다(true)", v.apply({ k: "", ops: [["??", 1, 2]] }) === true && v.zoom().k === 2);
  ok("view: reset 묶음은 보기 상태도 비운다(묶음에 실린 것만 남는다)", (v.apply({ k: "reset", ops: [] }), v.zoom() === null && v.loupe() === null));
  z([["z", 0, 3, -10, -10], ["m", 0, 5, 5, 40, 2]]);
  // 붙이기 전에 받은 값: 청중을 열면 그린다
  const w2 = world();
  const v2 = w2.H.inkView();
  v2.apply({ k: "", ops: [["z", 0, 3, -10, -10], ["m", 0, 100, 400, 40, 2]] });
  w2.H.start({ pages: [slide([]), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {}, audience: true });
  const r2 = rootOf(w2);
  ok("청중: 열기 전에 받은 확대·돋보기를 열자마자 그린다", w2.P.zoom.k === 3 && w2.P.zoom.x === -10 && !!loupeOf(r2), w2.P.zoom);
  ok("청중: 받은 배율은 4배로 가둔다", (v2.apply({ k: "", ops: [["z", 0, 8, 0, 0]] }), w2.P.zoom.k === 4), w2.P.zoom);
  v2.reset();
  ok("view.reset(): 확대·돋보기를 비우고 청중 화면도 원래대로다", w2.P.zoom.k === 1 && !loupeOf(r2) && v2.zoom() === null && v2.loupe() === null, w2.P.zoom);
  w2.H.stop();
  aw.H.stop();
}

// ---- 10. 리뷰 1회차: 펜 획 중 손바닥, 진행 중인 집기 끝내기, 무대 밖 손가락, 휠 전파, 돋보기 자리·미디어
const penAt = (x, y, more) => Object.assign({ pointerType: "pen", pointerId: 7, clientX: x, clientY: y, buttons: 1 }, more);
{
  // 같은 펜 경로를 손바닥 없이·손바닥과 함께 그려 덱 자리와 저장된 좌표열을 견준다
  const run = palm => {
    const w = world(), { slides } = open(w, { penOnly: true }), s = slides[0];
    key(w, "p", "KeyP");
    w.H.setZoom(2, -640, -360);
    fire(s, "pointerdown", penAt(300, 300));
    fire(s, "pointermove", penAt(340, 310));
    if (palm) { fire(s, "pointerdown", F(A, 900, 500, { isPrimary: true })); fire(s, "pointermove", F(A, 800, 500)); }
    const mid = zoomOf(w), held = w.H.inkHeld();
    fire(s, "pointermove", penAt(380, 320));
    fire(s, "pointermove", penAt(420, 300));
    if (palm) { fire(s, "pointermove", F(A, 700, 450)); fire(s, "pointerup", F(A, 700, 450, { buttons: 0 })); }
    fire(s, "pointermove", penAt(460, 300));
    fire(s, "pointerup", penAt(460, 300, { buttons: 0 }));
    const out = { mid, held, end: zoomOf(w), n: page(w, 0).length, pts: page(w, 0).map(x => x.pts) };
    w.H.stop();
    return out;
  };
  const clean = run(false), palm = run(true);
  ok("펜 획 중 손바닥: 확대한 덱이 움직이지 않는다(획 도중·끝 모두 손바닥 없을 때와 같은 자리)", JSON.stringify(palm.mid) === JSON.stringify(clean.mid) && JSON.stringify(palm.end) === JSON.stringify(clean.end) && palm.end.x === -640 && palm.end.y === -360, palm);
  ok("펜 획 중 손바닥: 저장된 획의 좌표열 전체가 손바닥 없을 때와 같다", palm.n === 1 && clean.n === 1 && clean.pts[0].length >= 8 && JSON.stringify(palm.pts) === JSON.stringify(clean.pts), { palm: palm.pts, clean: clean.pts });
}
{
  const w = world(), { root, deck, slides } = open(w), P = w.P, H = w.H, s = slides[0];
  // 진행 중인 집기: 원래 크기로 돌아가면 끝난다 — 닿아 있던 손가락의 다음 움직임·떼기 뒤에도 그대로다
  spread(s, 200, 400, true);
  key(w, "0", "Digit0");
  const at0 = zoomOf(w);
  move2(s, [430, 360], [850, 360]);
  const moved = zoomOf(w);
  up2(s, [430, 360], [850, 360]);
  ok("집기 중 0: 원래 크기가 되고, 닿아 있던 손가락을 더 움직이고 떼도 원래 크기 그대로다", at0.k === 1 && moved.k === 1 && moved.x === 0 && P.zoom.k === 1 && H.inkHeld() === false, { at0, moved, end: zoomOf(w) });
  spread(s, 200, 400, true);
  fire(root.querySelector(".pr-zoom-reset"), "click", {});
  move2(s, [340, 360], [940, 360]);
  ok("집기 중 「원래 크기」 단추: 다음 움직임이 다시 확대하지 않는다", P.zoom.k === 1, zoomOf(w));
  up2(s, [340, 360], [940, 360]);
  spread(s, 200, 400, true);
  H.setZoom(3, -100, -100);
  move2(s, [340, 360], [940, 360]);
  up2(s, [340, 360], [940, 360]);
  ok("집기 중 호스트의 setZoom: 그 값이 남는다(진행 중인 집기가 덮지 않는다)", P.zoom.k === 3 && P.zoom.x === -100 && P.zoom.y === -100, zoomOf(w));
  H.resetZoom();
  spread(s, 200, 400);
  ok("끝낸 뒤 새로 누른 집기는 지금처럼 확대한다", P.zoom.k === 2 && P.zoom.x === -640, zoomOf(w));
  // 확대 중 옮기기 도중 원래 크기로
  fire(s, "pointerdown", F(A, 700, 400));
  key(w, "Escape", "Escape");
  fire(s, "pointermove", F(A, 600, 400));
  ok("옮기기 중 Esc: 원래 크기가 되고 옮기기도 끝난다", P.zoom.k === 1 && H.inkHeld() === false && P.on, zoomOf(w));
  fire(s, "pointerup", F(A, 600, 400, { buttons: 0 }));
  // gesture 도중 원래 크기로
  fire(s, "gesturestart", { scale: 1, clientX: 640, clientY: 360 });
  fire(s, "gesturechange", { scale: 2, clientX: 640, clientY: 360 });
  key(w, "0", "Digit0");
  fire(s, "gesturechange", { scale: 2.2, clientX: 640, clientY: 360 });
  ok("gesture 중 0: 원래 크기가 되고 같은 gesture 의 다음 값이 다시 확대하지 않는다", P.zoom.k === 1, zoomOf(w));
  fire(s, "gestureend", { scale: 2.2, clientX: 640, clientY: 360 });
  fire(s, "gesturechange", { scale: 3, clientX: 640, clientY: 360 });
  ok("gesturestart 없이 온 gesturechange 는 듣지 않는다", P.zoom.k === 1, zoomOf(w));
  fire(s, "gesturestart", { scale: 1, clientX: 640, clientY: 360 });
  fire(s, "gesturechange", { scale: 2, clientX: 640, clientY: 360 });
  ok("새 gesturestart 부터는 다시 듣는다", P.zoom.k === 2, zoomOf(w));
  fire(s, "gestureend", { scale: 2, clientX: 640, clientY: 360 });
  H.resetZoom();
  // 돋보기 지름을 바꾸는 집기 도중 도구를 끈다
  key(w, "m", "KeyM");
  down2(s, [540, 360], [740, 360]);
  move2(s, [490, 360], [790, 360]);
  key(w, "m", "KeyM");
  const offNow = { lens: !!loupeOf(root), d: P.loupeD, tool: toolOf(w) };
  move2(s, [440, 360], [840, 360]);
  ok("돋보기 집기 중 M(끔): 창이 사라지고, 다음 움직임에 창이 다시 뜨거나 지름·배율이 바뀌지 않는다", offNow.lens === false && offNow.tool === "" && offNow.d === 330 && !loupeOf(root) && P.loupeD === 330 && P.zoom.k === 1 && P.loupe === null, { offNow, d: P.loupeD, z: zoomOf(w) });
  up2(s, [440, 360], [840, 360]);
  // 확대 집기 도중 돋보기를 켠다
  spread(s, 200, 300, true);
  key(w, "m", "KeyM");
  move2(s, [340, 360], [940, 360]);
  ok("확대 집기 중 M(켬): 그 집기는 끝난다 — 배율도 지름도 더 바뀌지 않는다", near(P.zoom.k, 1.5) && P.loupeD === 330 && !loupeOf(root), { z: zoomOf(w), d: P.loupeD });
  up2(s, [340, 360], [940, 360]);
  key(w, "m", "KeyM");
  H.resetZoom();

  // 무대 밖(호스트가 뿌리에 붙인 단추 줄 — 거품만 멈춘다)에서 시작한 손가락은 세지 않는다
  const bar = root.appendChild(new El("div")); bar.className = "ih-bar";
  const bbtn = bar.appendChild(new El("button"));
  bar.addEventListener("pointerdown", ev => ev.stopPropagation());
  fire(s, "pointerdown", F(A, 540, 360));
  const bd = fire(bbtn, "pointerdown", F(B, 1100, 660));
  fire(s, "pointermove", F(A, 140, 360));
  ok("슬라이드에 한 손가락, 호스트 단추 줄에 한 손가락: 집기가 아니다(확대하지 않는다)", bd.stopped === true && P.zoom.k === 1 && H.inkHeld() === false, zoomOf(w));
  fire(s, "pointerup", F(A, 140, 360, { buttons: 0 }));
  fire(bbtn, "pointerup", F(B, 1100, 660, { buttons: 0 }));
  H.setZoom(2, -640, -360);
  fire(bbtn, "pointerdown", F(B, 1100, 660));
  const barHeld = H.inkHeld();
  fire(bbtn, "pointermove", F(B, 1000, 660));
  ok("확대 중 호스트 단추 줄 누르기는 옮기기가 아니다", barHeld === false && P.zoom.x === -640, { barHeld, z: zoomOf(w) });
  fire(bbtn, "pointerup", F(B, 1000, 660, { buttons: 0 }));
  ok("호스트 단추 줄 위 두 손가락 터치는 취소하지 않는다", fire(bbtn, "touchstart", { touches: [{}, {}] }).defaultPrevented === false);
  H.resetZoom();

  // 처리한 휠·gesture 는 창까지 올라가지 않는다(창에서 Ctrl+휠을 듣는 호스트가 뒤 문서를 함께 확대하지 않게)
  let up = 0;
  w.body.addEventListener("wheel", () => { up++; });
  w.body.addEventListener("gesturechange", () => { up++; });
  fire(s, "wheel", { deltaX: 0, deltaY: 40, clientX: 640, clientY: 360 });
  ok("원래 크기의 보통 휠은 지금처럼 위로 올라간다", up === 1, up);
  const cw = fire(s, "wheel", { ctrlKey: true, deltaY: -100, clientX: 640, clientY: 360 });
  ok("Ctrl+휠: 처리한 휠은 위로 올려 보내지 않는다", up === 1 && cw.stopped === true && cw.defaultPrevented === true && P.zoom.k > 1, { up, z: zoomOf(w) });
  const pwh = fire(s, "wheel", { deltaX: 30, deltaY: 30, clientX: 640, clientY: 360 });
  ok("확대 중 휠(옮기기)도 위로 올려 보내지 않는다", up === 1 && pwh.stopped === true, up);
  fire(s, "gesturestart", { scale: 1, clientX: 640, clientY: 360 });
  fire(s, "gesturechange", { scale: 1.5, clientX: 640, clientY: 360 });
  ok("gesture 도 위로 올려 보내지 않는다", up === 1, up);
  fire(s, "gestureend", { scale: 1.5, clientX: 640, clientY: 360 });
  fire(root.querySelector(".pr-notes"), "wheel", { ctrlKey: true, deltaY: -100, clientX: 1000, clientY: 100 });
  ok("노트 칸 위 Ctrl+휠은 발표가 처리하지 않는다(위로 올라간다)", up === 2, up);
  H.resetZoom();

  // 큰 돋보기: 위에도 아래에도 다 들어가지 않으면 화면 안으로 당긴다
  key(w, "m", "KeyM");
  fire(s, "wheel", { ctrlKey: true, deltaY: -1000, clientX: 640, clientY: 360 });
  const inScreen = l => { const t = parseFloat(l.style.top), le = parseFloat(l.style.left), d = parseFloat(l.style.width); return t >= 0 && le >= 0 && t + d <= root.clientHeight && le + d <= root.clientWidth; };
  fire(s, "pointerdown", { buttons: 1, clientX: 640, clientY: 490 });
  let l = loupeOf(root);
  ok("지름 480·높이 720 에서 y 490: 창 가운데가 누른 자리보다 72px(240 × 0.3) 위 — 화면 안에 다 들어온다", P.loupeD === 480 && l.style.width === "480px" && l.style.top === "178px" && inScreen(l), [l.style.top, l.style.width]);
  ok("창 가운데에는 누른 점이 온다", l.querySelector(".pr-loupe-deck").style.transform === "translate(-1040px,-740px) scale(2)", l.querySelector(".pr-loupe-deck").style.transform);
  fire(s, "pointermove", { buttons: 1, clientX: 640, clientY: 100 });
  ok("위 끝: 창을 화면 안으로 당겨 내린다(위 0) — 창 가운데의 내용은 그대로 누른 점이다", l.style.top === "0px" && inScreen(l) && l.querySelector(".pr-loupe-deck").style.transform === "translate(-1040px,40px) scale(2)", [l.style.top, l.querySelector(".pr-loupe-deck").style.transform]);
  fire(s, "pointermove", { buttons: 1, clientX: 640, clientY: 700 });
  ok("아래 끝: 창을 화면 안으로 당겨 올린다(아래 720) — 창 가운데의 내용은 그대로 누른 점이다", l.style.top === "240px" && inScreen(l) && l.querySelector(".pr-loupe-deck").style.transform === "translate(-1040px,-1160px) scale(2)", [l.style.top, l.querySelector(".pr-loupe-deck").style.transform]);
  // 창이 화면보다 크면 보이는 지름을 줄인다
  root.clientHeight = 400;
  fire(s, "pointermove", { buttons: 1, clientX: 640, clientY: 200 });
  ok("화면 높이(400)보다 큰 창은 보이는 지름을 화면에 맞춘다", l.style.width === "400px" && l.style.height === "400px" && l.style.top === "0px" && inScreen(l) && l.querySelector(".pr-loupe-deck").style.transform === "translate(-1080px,-200px) scale(2)", [l.style.width, l.style.top, l.querySelector(".pr-loupe-deck").style.transform]);
  root.clientHeight = 720;
  fire(s, "pointerup", { clientX: 640, clientY: 200 });
  H.stop();
}
{
  // 미디어가 있는 장의 돋보기 사본: 플레이어·틀·video·audio·script 를 만들지 않는다
  const w = world();
  const mk = (tag, cls) => { const e = new El(tag); if (cls) e.className = cls; return e; };
  const yt = mk("a", "yt"); yt.setAttribute("hidden", ""); yt.hidden = true; yt.dataset.ytId = "abcdefghijk"; yt.appendChild(mk("img"));
  const box = mk("span", "yt-play"), frame = box.appendChild(mk("iframe")); frame.setAttribute("src", "https://example.invalid/embed");
  const video = mk("video"); video.setAttribute("poster", "poster.png"); video.offsetWidth = 640; video.offsetHeight = 360;
  const audio = mk("audio"), script = mk("script"), bare = mk("iframe"), text = mk("p");
  let cloned = 0;
  for (const m of [box, frame, video, audio, script, bare]) { const c0 = m.cloneNode.bind(m); m.cloneNode = d => { cloned++; return c0(d); }; }
  w.H.start({ pages: [slide([text, yt, box, video, audio, script, bare]), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {} });
  const root = rootOf(w), cur = w.P.slides[0], H = w.H;
  liveRect(root.querySelector(".pr-deck"));
  // 덱 사본(발표 시작의 복제)에서 미디어 요소의 복제 횟수를 센다 — 원본과 같은 차례로 다시 건다
  let made = 0;
  for (const m of cur.querySelectorAll(".yt-play, iframe, video, audio, script")) { const c0 = m.cloneNode.bind(m); m.cloneNode = d => { made++; return c0(d); }; }
  for (const m of cur.querySelectorAll("video")) { m.offsetWidth = 640; m.offsetHeight = 360; }
  key(w, "m", "KeyM");
  const press = () => { fire(cur, "pointerdown", { buttons: 1, clientX: 400, clientY: 300 }); const c = loupeOf(root).querySelector(".pr-loupe-deck").kids[0]; return c; };
  const copy = press();
  ok("돋보기 사본에 플레이어·틀·video·audio·script 가 없다", copy.querySelectorAll(".yt-play, iframe, video, audio, script").length === 0 && copy.querySelectorAll("p").length === 1, copy.querySelector(".page-body").kids.map(k => k.tag + "." + k.className));
  const cyt = copy.querySelector("a.yt");
  ok("재생 중이던 YouTube 블록은 사본에서 대표 그림으로 되살린다(숨김을 푼다)", cyt && !("hidden" in cyt.attrs) && cyt.hidden === false && cyt.querySelectorAll("img").length === 1, cyt && cyt.attrs);
  const still = copy.querySelectorAll(".pr-loupe-media");
  ok("video 는 포스터 그림, 그 밖의 미디어는 같은 크기의 빈 자리표시자다", still.length === 3 && still[0].tag === "img" && still[0].attrs.src === "poster.png" && still[0].style.width === "640px" && still[0].style.height === "360px" && still[1].tag === "span" && still[2].tag === "span", still.map(x => [x.tag, x.attrs.src, x.style.width]));
  fire(cur, "pointerup", { clientX: 400, clientY: 300 });
  press(); fire(cur, "pointerup", { clientX: 400, clientY: 300 });
  press(); fire(cur, "pointerup", { clientX: 400, clientY: 300 });
  ok("여러 번 눌러도 미디어 요소는 한 번도 복제하지 않는다(문서의 플레이어는 원본 하나)", made === 0 && cur.querySelectorAll("iframe").length === 2 && root.querySelectorAll("iframe").length === 2, { made, n: root.querySelectorAll("iframe").length });
  ok("원본 장은 그대로다(대표 그림은 숨은 채, 플레이어는 제자리)", "hidden" in cur.querySelector("a.yt").attrs && cur.querySelectorAll(".yt-play").length === 1);
  H.stop();
}

// ---- 12. 리뷰 2회차: 단계 대상인 미디어, 단추 위 Ctrl+휠, 그림 끌기, 끝까지 오므리기, 돋보기·판서 중 원래 크기로
{
  // 미디어 자신이 차례로 나타낼 대상이면 돋보기 사본의 포스터·자리표시자도 그 단계 표지를 갖는다
  const w = world();
  const mk = (tag, cls) => { const e = new El(tag); if (cls) e.className = cls; return e; };
  const video = mk("video"); video.setAttribute("poster", "next.png"); video.dataset.step = "1";
  const frame = mk("iframe"); frame.dataset.step = "2";
  const gone = mk("audio"); gone.setAttribute("hidden", "");
  w.H.start({ pages: [slide([mk("p"), video, frame, gone], 2), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {} });
  const root = rootOf(w), cur = w.P.slides[0], P = w.P, H = w.H;
  liveRect(root.querySelector(".pr-deck"));
  const PEND = ".pr-pending[data-step]"; // present.css 의 [data-step].pr-pending 과 같은 뜻(가짜 DOM 선택자는 클래스가 먼저다)
  // 본문과 사본에서 아직 숨은 것(단계 숨김 규칙의 선택자에 맞는 것)의 차례·단계를 견준다
  const hiddenIn = pg => pg.querySelector(".page-body").kids.map(k => (k.matches(PEND) ? "숨김" + k.dataset.step : "보임"));
  key(w, "m", "KeyM");
  fire(cur, "pointerdown", { buttons: 1, clientX: 400, clientY: 300 });
  const copyOf = () => loupeOf(root).querySelector(".pr-loupe-deck").kids[0];
  const c0 = copyOf(), p0 = c0.querySelector("img.pr-loupe-media");
  ok("0단계: 본문에서 숨은 단계 미디어는 사본의 포스터·자리표시자도 숨은 단계다(같은 차례·같은 단계)", P.step === 0 && JSON.stringify(hiddenIn(c0)) === JSON.stringify(hiddenIn(cur)) && JSON.stringify(hiddenIn(cur)) === JSON.stringify(["보임", "숨김1", "숨김2", "보임"]), { body: hiddenIn(cur), copy: hiddenIn(c0) });
  ok("포스터 그림에 원본의 단계 번호와 숨김 표지가 있다", p0 && p0.attrs.src === "next.png" && p0.dataset.step === "1" && p0.classList.contains("pr-pending"), p0 && [p0.dataset, p0.className]);
  ok("숨은(hidden) 미디어의 자리표시자도 숨는다", (() => { const s = c0.querySelectorAll("span.pr-loupe-media"); return s.length === 2 && s[1].attrs.hidden === "" && s[1].hidden === true && !("hidden" in s[0].attrs); })());
  H.next();
  const c1 = copyOf();
  ok("누른 채 1단계로: 본문과 사본 모두 포스터가 나타나고 둘째 단계 미디어는 아직 숨은 채다", P.step === 1 && c1 !== c0 && JSON.stringify(hiddenIn(c1)) === JSON.stringify(hiddenIn(cur)) && JSON.stringify(hiddenIn(cur)) === JSON.stringify(["보임", "보임", "숨김2", "보임"]) && c1.querySelector("img.pr-loupe-media").classList.contains("pr-shown"), { body: hiddenIn(cur), copy: hiddenIn(c1) });
  fire(cur, "pointerup", { clientX: 400, clientY: 300 });
  H.stop();
}
{
  const w = world(), P = w.P, H = w.H;
  const btn = new El("button"); btn.className = "itda-codecopy";
  const pic = new El("img");
  w.H.start({ pages: [slide([btn, pic]), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {} });
  const root = rootOf(w), cur = P.slides[0], cb = cur.querySelector(".itda-codecopy"), im = cur.querySelector("img");
  liveRect(root.querySelector(".pr-deck"));
  // 덱 안 단추 위의 Ctrl+휠도 발표가 받는다 — 위로 올라가지 않는다
  let up = 0;
  w.body.addEventListener("wheel", () => { up++; });
  const bw = fire(cb, "wheel", { ctrlKey: true, deltaY: -60, clientX: 640, clientY: 360 });
  ok("코드 복사 단추 위 Ctrl+휠: 본문 위와 같이 확대하고 위로 올려 보내지 않는다", up === 0 && bw.stopped === true && bw.defaultPrevented === true && near(P.zoom.k, Math.exp(0.6)), { up, z: zoomOf(w) });
  const bp = fire(cb, "wheel", { deltaX: 0, deltaY: 30, clientX: 640, clientY: 360 });
  ok("확대 중 단추 위 휠도 옮기기다(위로 올라가지 않는다)", up === 0 && bp.stopped === true, up);
  H.setZoom(2, -640, -360);
  fire(cb, "pointerdown", { buttons: 1, clientX: 640, clientY: 360 });
  fire(cb, "mousedown", { buttons: 1, clientX: 640, clientY: 360 });
  const held = H.inkHeld();
  fire(cb, "pointermove", { buttons: 1, clientX: 600, clientY: 360 });
  fire(cb, "pointerup", { clientX: 600, clientY: 360 });
  ok("확대 중에도 단추의 누르기는 단추 몫이다 — 옮기기가 아니고 뒤따르는 click 을 먹지 않는다", held === false && P.zoom.x === -640 && clickEaten(w, cb) === false, { held, z: zoomOf(w) });
  ok("확대 중 단추 위 한 손가락 터치는 취소하지 않는다(누르기가 간다)", fire(cb, "touchstart", { touches: [{}] }).defaultPrevented === false);
  fire(root.querySelector(".pr-notes"), "wheel", { deltaX: 0, deltaY: 30, clientX: 1000, clientY: 100 });
  ok("노트 칸의 보통 휠은 발표가 건드리지 않는다(칸이 굴린다)", up === 1, up);
  // 그림에서 시작한 끌기: 브라우저의 그림 끌기를 취소해 글자에서 시작한 끌기와 같은 거리를 옮긴다
  const dragFrom = t => {
    H.setZoom(2, -640, -360);
    fire(t, "pointerdown", { buttons: 1, clientX: 700, clientY: 400 });
    fire(t, "mousedown", { buttons: 1, clientX: 700, clientY: 400 });
    fire(t, "pointermove", { buttons: 1, clientX: 693, clientY: 400 });
    const d = fire(t, "dragstart", { clientX: 693, clientY: 400 });
    // 브라우저는 그림 끌기가 시작되면 포인터를 거둔다(pointercancel) — 취소했으면 움직임이 이어진다
    if (!d.defaultPrevented) fire(t, "pointercancel", { clientX: 693, clientY: 400 });
    fire(t, "pointermove", { buttons: 1, clientX: 630, clientY: 400 });
    fire(t, "pointerup", { clientX: 630, clientY: 400 });
    return { x: P.zoom.x, y: P.zoom.y, prevented: d.defaultPrevented };
  };
  const fromText = dragFrom(cur.querySelector(".page-body")), fromImg = dragFrom(im);
  ok("확대 중 그림에서 시작한 끌기: 브라우저의 그림 끌기를 취소하고 글자에서 시작한 끌기와 같은 자리까지 옮긴다", fromImg.prevented === true && fromImg.x === -710 && JSON.stringify(fromImg) === JSON.stringify(fromText), { fromText, fromImg });
  H.resetZoom();
  ok("원래 크기에서는 그림 끌기를 건드리지 않는다", fire(im, "dragstart", {}).defaultPrevented === false);

  // 끝까지 오므리기: 10px 아래로 내려가도 시작 배율로 튀지 않는다
  H.setZoom(2, -640, -360);
  const seq = [];
  const gap = d => { move2(cur, [640 - d / 2, 360], [640 + d / 2, 360]); seq.push(P.zoom.k); };
  down2(cur, [540, 360], [740, 360]);
  for (const d of [60, 12, 8]) gap(d);
  ok("2배에서 200 → 60 → 12 → 8px 로 오므리면 배율은 1 · 1 · 1 이다(8px 에서 2배로 튀지 않는다)", JSON.stringify(seq) === JSON.stringify([1, 1, 1]), seq);
  up2(cur, [636, 360], [644, 360]);
  ok("8px 에서 놓으면 원래 크기다", P.zoom.k === 1 && P.zoom.x === 0 && !root.classList.contains("pr-zoom-on"), zoomOf(w));
  H.setZoom(2, -640, -360);
  seq.length = 0;
  down2(cur, [540, 360], [740, 360]);
  for (const d of [8, 4, 12, 100, 200, 300]) gap(d);
  ok("10px 를 양쪽으로 지나도 배율은 거리 비율을 그대로 따른다(1 · 1 · 1 · 1 · 2 · 3)", JSON.stringify(seq) === JSON.stringify([1, 1, 1, 1, 2, 3]), seq);
  up2(cur, [490, 360], [790, 360]);
  H.resetZoom();
  key(w, "m", "KeyM");
  down2(cur, [540, 360], [740, 360]);
  move2(cur, [637, 360], [643, 360]);
  ok("돋보기 지름 집기도 끝까지 오므리면 최소 지름(120)에 머문다", P.loupeD === 120, P.loupeD);
  up2(cur, [637, 360], [643, 360]);
  key(w, "m", "KeyM");
  H.stop();
}
async function heldResetCases() {
  // 돋보기를 누른 채 원래 크기로: 그 누르기를 끝낸다 — 창이 옛 배율의 크기로 남거나 다음 움직임에 되살아나지 않는다
  const w = world(), { root, slides } = open(w, { inkKey: "held-reset" }), P = w.P, H = w.H, s = slides[0];
  const sent = [];
  w.I.relay("held-reset", { ink: j => { sent.push(j); return ""; }, laser() {} });
  await pump();
  H.setZoom(4, -1920, -1080);
  key(w, "m", "KeyM");
  fire(s, "pointerdown", { buttons: 1, clientX: 640, clientY: 400 });
  fire(s, "mousedown", { buttons: 1, clientX: 640, clientY: 400 });
  ok("4배에서 돋보기: 창 지름은 화면 220px 이다", loupeOf(root) && loupeOf(root).style.width === "220px" && H.inkHeld() === true, loupeOf(root) && loupeOf(root).style.width);
  await pump();
  const n = sent.length;
  key(w, "0", "Digit0");
  ok("돋보기를 누른 채 0: 원래 크기가 되고 돋보기는 거둔다(옛 배율로 잰 작은 창이 남지 않는다)", P.zoom.k === 1 && !loupeOf(root) && P.loupe === null && H.inkHeld() === false && toolOf(w) === "loupe", { z: zoomOf(w), lens: !!loupeOf(root) });
  fire(s, "pointermove", { buttons: 1, clientX: 641, clientY: 400 });
  ok("그 포인터의 다음 움직임이 창을 되살리지 않는다", !loupeOf(root) && P.loupe === null);
  fire(s, "pointerup", { clientX: 641, clientY: 400 });
  await pump();
  const ops = sent.slice(n).flatMap(j => JSON.parse(j).ops);
  ok("청중에도 돋보기 없음([m])과 원래 크기([z])가 간다", JSON.stringify(ops) === JSON.stringify([["m"], ["z"]]), ops);
  fire(s, "pointerdown", { buttons: 1, clientX: 640, clientY: 400 });
  ok("새로 누르면 지금 배율로 잰 창이 뜬다(220px)", loupeOf(root) && loupeOf(root).style.width === "220px" && P.loupe.x === 640 && P.loupe.y === 400, loupeOf(root) && loupeOf(root).style.width);
  // 맞춤이 바뀌지 않는 다시 맞춤(같은 크기의 resize)은 누르기를 끝내지 않는다
  (w.win.on.resize || []).forEach(f => f());
  ok("맞춤이 그대로인 다시 맞춤은 돋보기 누르기를 끝내지 않는다", !!loupeOf(root) && H.inkHeld() === true);
  // 창 크기가 바뀌어 맞춤 배율이 달라지면(슬라이드가 화면에서 옮겨지고 작아진다) 그 누르기를 끝낸다 — 옛 맞춤으로 잰 초점이 포인터에서 벗어난 채 남지 않는다
  const st = root.querySelector(".pr-stage");
  st.clientWidth = 640; st.clientHeight = 360;
  await pump();
  const n2 = sent.length;
  (w.win.on.resize || []).forEach(f => f());
  await pump();
  ok("누른 채 맞춤이 바뀌면: 돋보기를 거두고(inkHeld 거짓) 청중에도 돋보기 없음([m])이 간다", P.scale === 0.5 && !loupeOf(root) && P.loupe === null && H.inkHeld() === false && JSON.stringify(sent.slice(n2).flatMap(j => JSON.parse(j).ops)) === JSON.stringify([["m"]]), { scale: P.scale, ops: sent.slice(n2) });
  fire(s, "pointermove", { buttons: 1, clientX: 641, clientY: 400 });
  ok("포인터를 더 움직여도 끝낸 돋보기는 되살아나지 않는다", !loupeOf(root) && P.loupe === null);
  fire(s, "pointerup", { clientX: 641, clientY: 400 });
  fire(s, "pointerdown", { buttons: 1, clientX: 300, clientY: 200 });
  await pump();
  const rs = sent.flatMap(j => JSON.parse(j).ops).filter(op => op[0] === "m").pop();
  ok("새로 누르면 새 맞춤으로 잰다 — 초점은 포인터 아래의 점(설계 600, 400), 창은 화면 220px, 청중에 가는 반지름(설계 px)은 두 배", P.loupe && P.loupe.x === 600 && P.loupe.y === 400 && loupeOf(root).style.width === "220px" && loupeOf(root).style.left === "190px" && JSON.stringify(rs) === JSON.stringify(["m", 0, 600, 400, 220, 2]), { loupe: P.loupe, rs });
  fire(s, "pointerup", { clientX: 300, clientY: 200 });
  st.clientWidth = 1280; st.clientHeight = 720;
  (w.win.on.resize || []).forEach(f => f());
  key(w, "m", "KeyM");

  // 판서 중의 0: 원래 크기로 돌아가고(번호 입력이 아니다) 그리던 획은 거기까지 확정한다
  key(w, "p", "KeyP");
  H.setZoom(2, -640, -360);
  fire(s, "pointerdown", { buttons: 1, clientX: 300, clientY: 300 });
  fire(s, "mousedown", { buttons: 1, clientX: 300, clientY: 300 });
  fire(s, "pointermove", { buttons: 1, clientX: 340, clientY: 300 });
  fire(s, "pointermove", { buttons: 1, clientX: 380, clientY: 300 });
  key(w, "0", "Digit0");
  const pts = page(w, 0).map(x => x.pts.slice());
  ok("펜으로 그리는 중 0: 원래 크기가 되고 번호 입력은 켜지지 않는다", P.zoom.k === 1 && !root.classList.contains("pr-goto-on") && P.idx === 0, { z: zoomOf(w), goto: root.classList.contains("pr-goto-on") });
  ok("그리던 획은 거기까지 한 획으로 확정된다(확대한 화면에서 잰 슬라이드 좌표 그대로)", pts.length === 1 && !H.ink().drawing() && H.inkHeld() === false && pts[0][0] === 470 && pts[0][1] === 330 && pts[0][pts[0].length - 2] <= 510, pts);
  fire(s, "pointermove", { buttons: 1, clientX: 900, clientY: 600 });
  fire(s, "pointerup", { clientX: 900, clientY: 600 });
  ok("같은 포인터의 남은 움직임은 그 획에 이어지지 않고 새 획도 만들지 않는다", JSON.stringify(page(w, 0).map(x => x.pts)) === JSON.stringify(pts), page(w, 0).map(x => x.pts));
  key(w, "Enter", "Enter");
  ok("뒤따르는 Enter 가 장 이동이 되지 않는다(번호가 없다 — 지금처럼 다음 장)", P.idx === 1, P.idx);
  H.prev();
  // Esc 는 지금처럼 그리던 획 취소가 먼저다
  H.setZoom(2, -640, -360);
  fire(s, "pointerdown", { buttons: 1, clientX: 300, clientY: 500 });
  fire(s, "pointermove", { buttons: 1, clientX: 340, clientY: 500 });
  key(w, "Escape", "Escape");
  ok("펜으로 그리는 중 Esc: 지금처럼 그 획의 취소가 먼저고 확대는 그대로다", P.zoom.k === 2 && page(w, 0).length === 1 && !H.ink().drawing(), { z: zoomOf(w), n: page(w, 0).length });
  fire(s, "pointerup", { clientX: 340, clientY: 500 });
  // 원래 크기에서 그리는 중의 0 은 지금 그대로다(번호 입력) — 확대가 없으면 획을 건드리지 않는다
  H.resetZoom();
  fire(s, "pointerdown", { buttons: 1, clientX: 300, clientY: 650 });
  fire(s, "pointermove", { buttons: 1, clientX: 340, clientY: 650 });
  key(w, "0", "Digit0");
  ok("원래 크기에서 그리는 중의 0: 획은 이어지고 지금처럼 번호 입력이다", H.ink().drawing() === true && root.classList.contains("pr-goto-on"));
  key(w, "Escape", "Escape");
  fire(s, "pointerup", { clientX: 340, clientY: 650 });
  H.stop();
}

// ---- 13. 리뷰 3회차: 진행 중인 입력(획·지우개·레이저·돋보기·옮기기·집기)이 있는 동안의 상태 바뀜
// 규칙 둘 — ① 판서가 포인터를 쥔 동안 이어지는 입력(휠·Ctrl+휠·gesture)은 덱을 움직이지 못한다(이벤트는 먹는다)
//          ② 화면 상태를 바꾸는 진입점(원래 크기로·호스트 setZoom·맞춤 바뀜·보드·한눈에 보기·검은 화면)은 진행 중인 입력을 먼저 끝낸다
async function inputStateCases() {
  // ① 획을 긋는 도중의 휠·Ctrl+휠·gesture: 같은 마우스 경로를 끼어든 입력 없이·있이 그려 좌표열을 견준다
  const strokeWith = between => {
    const w = world(), { slides } = open(w), s = slides[0];
    key(w, "p", "KeyP");
    w.H.setZoom(2, -640, -360);
    fire(s, "pointerdown", { buttons: 1, clientX: 300, clientY: 300 });
    fire(s, "mousedown", { buttons: 1, clientX: 300, clientY: 300 });
    fire(s, "pointermove", { buttons: 1, clientX: 340, clientY: 300 });
    const evs = between ? between(s) : [];
    const mid = zoomOf(w);
    fire(s, "pointermove", { buttons: 1, clientX: 380, clientY: 300 });
    fire(s, "pointermove", { buttons: 1, clientX: 420, clientY: 300 });
    fire(s, "pointerup", { clientX: 420, clientY: 300 });
    const out = { mid, end: zoomOf(w), pts: page(w, 0).map(x => x.pts), eaten: evs.every(e => e.defaultPrevented && e.stopped) };
    // 획을 뗀 뒤에는 휠이 지금처럼 옮긴다
    fire(s, "wheel", { deltaX: 0, deltaY: 80, clientX: 640, clientY: 360 });
    out.after = zoomOf(w);
    w.H.stop();
    return out;
  };
  const plain = strokeWith(null);
  const ys = plain.pts[0].filter((_, i) => i % 2 === 1);
  ok("기준: 끼어든 입력 없는 수평 획은 y 가 모두 같다(확대 2배에서 잰 슬라이드 좌표 330)", plain.pts.length === 1 && ys.length >= 3 && ys.every(y => y === 330), plain.pts);
  const cases = [
    ["세로 휠 80px", s => [fire(s, "wheel", { deltaX: 0, deltaY: 80, clientX: 640, clientY: 360 })]],
    ["가로·세로 휠 여러 번", s => [fire(s, "wheel", { deltaX: 40, deltaY: 30, clientX: 640, clientY: 360 }), fire(s, "wheel", { deltaX: -10, deltaY: 60, clientX: 640, clientY: 360 })]],
    ["Ctrl+휠", s => [fire(s, "wheel", { ctrlKey: true, deltaY: -60, clientX: 500, clientY: 200 })]],
    ["gesture", s => [fire(s, "gesturestart", { scale: 1, clientX: 500, clientY: 200 }), fire(s, "gesturechange", { scale: 1.6, clientX: 500, clientY: 200 })]],
  ];
  for (const [name, f] of cases) {
    const r = strokeWith(f);
    ok("획을 긋는 도중 " + name + ": 덱이 움직이지 않고(도중·끝 모두) 저장된 좌표열 전체가 끼어든 입력이 없을 때와 같다", JSON.stringify(r.mid) === JSON.stringify(plain.mid) && JSON.stringify(r.end) === JSON.stringify(plain.end) && r.end.k === 2 && r.end.x === -640 && r.end.y === -360 && JSON.stringify(r.pts) === JSON.stringify(plain.pts), { mid: r.mid, pts: r.pts });
    ok("획을 긋는 도중 " + name + ": 그 이벤트는 발표가 먹는다(기본 동작·위로 올라감 없음)", r.eaten === true);
  }
  ok("획을 뗀 뒤의 휠은 지금처럼 옮긴다", plain.after.y === -440 && plain.after.k === 2, plain.after);
  {
    // 지우개·돋보기를 누른 동안도 같다
    const w = world(), { root, slides } = open(w), s = slides[0], P = w.P;
    key(w, "p", "KeyP");
    mouseDrag(w, s, [[300, 300], [340, 300], [380, 300]]);
    w.H.setZoom(2, -640, -360);
    key(w, "e", "KeyE");
    fire(s, "pointerdown", { buttons: 1, clientX: 900, clientY: 600 });
    fire(s, "wheel", { deltaX: 0, deltaY: 80, clientX: 640, clientY: 360 });
    ok("지우개를 누른 동안의 휠도 덱을 움직이지 않는다", P.zoom.y === -360 && w.H.ink().drawing() === true, zoomOf(w));
    fire(s, "pointerup", { clientX: 900, clientY: 600 });
    key(w, "m", "KeyM");
    fire(s, "pointerdown", { buttons: 1, clientX: 640, clientY: 400 });
    const before = [loupeOf(root).style.left, loupeOf(root).style.top, loupeOf(root).querySelector(".pr-loupe-deck").style.transform];
    const focus = { ...P.loupe };
    fire(s, "wheel", { deltaX: 50, deltaY: 80, clientX: 640, clientY: 360 });
    const after = [loupeOf(root).style.left, loupeOf(root).style.top, loupeOf(root).querySelector(".pr-loupe-deck").style.transform];
    ok("돋보기를 누른 동안의 휠은 덱도 돋보기도 움직이지 않는다(초점이 포인터에서 벗어나지 않는다)", P.zoom.k === 2 && P.zoom.x === -640 && P.zoom.y === -360 && JSON.stringify(after) === JSON.stringify(before) && P.loupeD === 220, { z: zoomOf(w), before, after });
    fire(s, "gesturestart", { scale: 1, clientX: 640, clientY: 360 });
    fire(s, "gesturechange", { scale: 2, clientX: 640, clientY: 360 });
    ok("돋보기를 누른 동안의 gesture 는 창 지름만 바꾼다 — 덱과 초점은 그대로다", P.zoom.k === 2 && P.zoom.x === -640 && P.zoom.y === -360 && P.loupeD === 440 && JSON.stringify(P.loupe) === JSON.stringify(focus) && loupeOf(root).style.width === "440px", { z: zoomOf(w), d: P.loupeD, loupe: P.loupe });
    fire(s, "gestureend", { scale: 2, clientX: 640, clientY: 360 });
    fire(s, "pointerup", { clientX: 640, clientY: 400 });
    w.H.stop();
  }

  // ② 레이저를 누른 채 0: 발표자 화면에도 받는 쪽에도 점이 남지 않는다
  {
    const w = world(), { root, slides } = open(w, { inkKey: "laser-0" }), s = slides[0], P = w.P, H = w.H;
    const lasers = [];
    w.I.relay("laser-0", { ink: () => "", laser: (...a) => lasers.push(a) });
    // 레이저 끝 빛은 방사 그라디언트 채우기 하나다(itda-doc#158 — 전에는 진한 원 두 겹이라 2 였다)
    const dots = () => root.querySelector(".ink-laser").ctx.paints.filter(p => p.op === "fill").length;
    H.setZoom(2, -640, -360);
    key(w, "l", "KeyL");
    fire(s, "pointermove", { clientX: 440, clientY: 400 });
    fire(s, "pointerdown", { buttons: 1, clientX: 440, clientY: 400 });
    fire(s, "mousedown", { buttons: 1, clientX: 440, clientY: 400 });
    runRaf(w);
    await pump();
    ok("기준: 확대 2배에서 레이저 점이 보이고 받는 쪽에 그 슬라이드 좌표가 간다", dots() === 1 && JSON.stringify(lasers[lasers.length - 1]) === JSON.stringify([0, 540, 380, false]) && H.inkHeld() === true, { dots: dots(), last: lasers[lasers.length - 1] });
    key(w, "0", "Digit0");
    runRaf(w);
    await pump();
    ok("레이저를 누른 채 0: 원래 크기가 되고, 포인터를 움직이지 않아도 발표자 화면의 점이 사라진다", P.zoom.k === 1 && dots() === 0 && H.inkHeld() === false && toolOf(w) === "laser", { z: zoomOf(w), dots: dots() });
    ok("받는 쪽에도 레이저 끔이 간다", JSON.stringify(lasers[lasers.length - 1]) === JSON.stringify([-1, 0, 0, false]), lasers[lasers.length - 1]);
    world.clock += 5000;
    runRaf(w); runRaf(w);
    ok("5초 뒤에도(자취가 끝난 뒤) 옛 자리에 점이 다시 그려지지 않는다", dots() === 0, dots());
    fire(s, "pointermove", { buttons: 1, clientX: 500, clientY: 400 });
    runRaf(w);
    await pump();
    ok("다음 포인터 움직임부터는 새 화면의 자리에 점이 다시 보이고 그 좌표가 간다", dots() === 1 && JSON.stringify(lasers[lasers.length - 1]) === JSON.stringify([0, 500, 400, false]), { dots: dots(), last: lasers[lasers.length - 1] });
    fire(s, "pointerup", { clientX: 500, clientY: 400 });
    ok("거둔 레이저 누르기의 떼기는 넘김이 아니고 뒤따르는 click 은 먹는다", P.idx === 0 && clickEaten(w, s) === true, P.idx);
    // 호스트의 setZoom 도 같은 진입점이다
    fire(s, "pointerdown", { buttons: 1, clientX: 440, clientY: 400 });
    fire(s, "pointermove", { buttons: 1, clientX: 441, clientY: 400 });
    runRaf(w);
    H.setZoom(3, -100, -100);
    runRaf(w);
    await pump();
    ok("레이저를 누른 채 호스트의 setZoom: 그 값이 적용되고 점은 양쪽에서 사라진다", P.zoom.k === 3 && P.zoom.x === -100 && dots() === 0 && H.inkHeld() === false && JSON.stringify(lasers[lasers.length - 1]) === JSON.stringify([-1, 0, 0, false]), { z: zoomOf(w), dots: dots() });
    fire(s, "pointerup", { clientX: 441, clientY: 400 });
    // 누르지 않고 떠 있는 레이저 점도 같다: 슬라이드가 화면에서 움직이면 멈춘 포인터에서 벗어나므로 지운다
    H.resetZoom();
    fire(s, "pointermove", { clientX: 500, clientY: 400 });
    runRaf(w);
    await pump();
    ok("기준: 누르지 않은 레이저 점이 포인터 자리에 보인다", dots() === 1 && JSON.stringify(lasers[lasers.length - 1]) === JSON.stringify([0, 500, 400, false]) && H.inkHeld() === false, dots());
    fire(s, "wheel", { ctrlKey: true, deltaY: -60, clientX: 300, clientY: 200 });
    runRaf(w);
    await pump();
    ok("떠 있는 레이저 점: Ctrl+휠로 확대하면(누르지 않았으니 확대된다) 점을 지우고 받는 쪽에도 끔이 간다", P.zoom.k > 1 && dots() === 0 && JSON.stringify(lasers[lasers.length - 1]) === JSON.stringify([-1, 0, 0, false]), { z: zoomOf(w), dots: dots() });
    fire(s, "pointermove", { clientX: 501, clientY: 400 });
    runRaf(w);
    ok("포인터를 움직이면 점이 다시 보인다", dots() === 1, dots());
    fire(s, "wheel", { deltaX: 0, deltaY: 40, clientX: 300, clientY: 200 });
    runRaf(w);
    ok("떠 있는 레이저 점: 확대 중 휠로 옮겨도 지운다", dots() === 0, dots());
    fire(s, "pointermove", { clientX: 502, clientY: 400 });
    runRaf(w);
    const st = root.querySelector(".pr-stage");
    st.clientWidth = 640; st.clientHeight = 360;
    (w.win.on.resize || []).forEach(f => f());
    runRaf(w);
    await pump();
    ok("떠 있는 레이저 점: 맞춤이 바뀌어도 지우고 받는 쪽에 끔이 간다", dots() === 0 && JSON.stringify(lasers[lasers.length - 1]) === JSON.stringify([-1, 0, 0, false]), dots());
    fire(s, "pointermove", { clientX: 300, clientY: 200 });
    runRaf(w);
    (w.win.on.resize || []).forEach(f => f());
    runRaf(w);
    ok("맞춤이 그대로인 다시 맞춤은 레이저 점을 지우지 않는다", dots() === 1, dots());
    st.clientWidth = 1280; st.clientHeight = 720;
    (w.win.on.resize || []).forEach(f => f());
    // 원래 크기에서의 resetZoom 은 바꾸는 것이 없다 — 그리던 획을 끝내지 않는다
    H.resetZoom();
    key(w, "p", "KeyP");
    fire(s, "pointerdown", { buttons: 1, clientX: 300, clientY: 300 });
    fire(s, "pointermove", { buttons: 1, clientX: 340, clientY: 300 });
    const r0 = H.resetZoom();
    fire(s, "pointermove", { buttons: 1, clientX: 380, clientY: 300 });
    fire(s, "pointerup", { clientX: 380, clientY: 300 });
    ok("원래 크기에서 부른 resetZoom 은 그리던 획을 끊지 않는다(한 획, 점 셋)", r0 === true && page(w, 0).length === 1 && page(w, 0)[0].pts.length === 6, page(w, 0).map(x => x.pts));
    H.stop();
  }

  // ② 돋보기·획을 누른 채 노트를 붙여 맞춤이 바뀐다
  {
    const w = world(), { root, slides } = open(w, { inkKey: "notes" }), s = slides[0], P = w.P, H = w.H, st = root.querySelector(".pr-stage");
    const sent = [];
    w.I.relay("notes", { ink: j => { sent.push(j); return ""; }, laser() {} });
    await pump();
    H.setDock(true);
    H.setZoom(2, -640, -360);
    key(w, "m", "KeyM");
    fire(s, "pointerdown", { buttons: 1, clientX: 405, clientY: 308 });
    ok("기준: 돋보기 초점은 포인터 아래의 점이다", P.loupe && P.loupe.x === 522.5 && P.loupe.y === 334 && !!loupeOf(root), P.loupe);
    await pump();
    const n = sent.length;
    st.clientWidth = 845; // 노트를 오른쪽에 붙여 무대가 좁아진다(가짜 DOM 은 배치를 하지 않아 크기를 손으로 준다)
    H.setNotes(true);
    await pump();
    ok("돋보기를 누른 채 노트를 열어 맞춤이 바뀌면: 그 누르기를 끝낸다 — 옛 초점으로 그린 창이 포인터에서 벗어난 채 남지 않는다", P.scale < 1 && !loupeOf(root) && P.loupe === null && H.inkHeld() === false && P.zoom.k === 2, { scale: P.scale, lens: !!loupeOf(root) });
    ok("청중에도 돋보기 없음([m])이 간다(벗어난 초점을 보내지 않는다)", JSON.stringify(sent.slice(n).flatMap(j => JSON.parse(j).ops).filter(op => op[0] === "m")) === JSON.stringify([["m"]]), sent.slice(n));
    fire(s, "pointermove", { buttons: 1, clientX: 406, clientY: 308 });
    ok("포인터를 움직여도 끝낸 누르기는 되살아나지 않는다", !loupeOf(root));
    fire(s, "pointerup", { clientX: 406, clientY: 308 });
    fire(s, "pointerdown", { buttons: 1, clientX: 405, clientY: 308 });
    const z = P.zoom, sc = P.scale, want = { x: ((405 - P.fitX) / sc - z.x) / z.k, y: ((308 - P.fitY) / sc - z.y) / z.k };
    ok("새로 누르면 초점은 새 맞춤에서 포인터 아래의 점이다", P.loupe && near(P.loupe.x, want.x) && near(P.loupe.y, want.y) && want.x !== 522.5, { loupe: P.loupe, want });
    fire(s, "pointerup", { clientX: 405, clientY: 308 });
    // 획을 긋는 중 맞춤이 바뀐다
    key(w, "p", "KeyP");
    fire(s, "pointerdown", { buttons: 1, clientX: 300, clientY: 300 });
    fire(s, "pointermove", { buttons: 1, clientX: 340, clientY: 300 });
    st.clientWidth = 1280;
    H.setNotes(false);
    const pts = page(w, 0).map(x => x.pts.slice());
    fire(s, "pointermove", { buttons: 1, clientX: 600, clientY: 500 });
    fire(s, "pointerup", { clientX: 600, clientY: 500 });
    ok("획을 긋는 중 맞춤이 바뀌면: 획은 거기까지 확정하고 같은 포인터로 이어지지 않는다", pts.length === 1 && JSON.stringify(page(w, 0).map(x => x.pts)) === JSON.stringify(pts) && H.inkHeld() === false, page(w, 0).map(x => x.pts));
    H.stop();
  }

  // 펜 획 중 닿은 손바닥은 옮기기를 시작하지 않는다 — 펜을 먼저 떼도, 남은 손바닥의 움직임이 덱을 끌지 않는다
  {
    const w = world(), { slides } = open(w, { penOnly: true }), s = slides[0], P = w.P, H = w.H;
    key(w, "p", "KeyP");
    H.setZoom(2, -640, -360);
    fire(s, "pointerdown", penAt(300, 300));
    fire(s, "pointermove", penAt(340, 300));
    fire(s, "pointerdown", F(A, 900, 500, { isPrimary: true }));
    fire(s, "pointerup", penAt(340, 300, { buttons: 0 }));
    const heldAfterPen = H.inkHeld();
    fire(s, "pointermove", F(A, 800, 450));
    ok("펜 획 중 닿은 손바닥: 펜을 먼저 뗀 뒤 손바닥이 움직여도 덱을 끌지 않는다(옮기기를 시작한 적이 없다)", heldAfterPen === false && P.zoom.x === -640 && P.zoom.y === -360 && page(w, 0).length === 1, { heldAfterPen, z: zoomOf(w) });
    fire(s, "pointerup", F(A, 800, 450, { buttons: 0 }));
    H.stop();
  }

  // ② 화면을 끌던 중·집던 중 화이트보드를 연다: 열린 동안 포인터는 표면이 받아 발표에 떼기가 오지 않는다
  {
    const w = world();
    let boardOn = false;
    w.win.ItdaWhiteboard = { open() { boardOn = true; return Promise.resolve(); }, isOpen: () => boardOn };
    w.win.ItdaWhiteboardHost = { store: {} };
    const { slides } = open(w), s = slides[0], P = w.P, H = w.H;
    H.setZoom(2, -640, -360);
    fire(s, "pointerdown", { buttons: 1, clientX: 700, clientY: 400 });
    fire(s, "mousedown", { buttons: 1, clientX: 700, clientY: 400 });
    fire(s, "pointermove", { buttons: 1, clientX: 690, clientY: 400 });
    ok("기준: 확대 중 끌기는 옮기기다(inkHeld 참)", P.zoom.x === -650 && H.inkHeld() === true, zoomOf(w));
    key(w, "w", "KeyW");
    ok("끌던 중 보드를 열면: 옮기기를 끝낸다(inkHeld 거짓) — 확대와 덱 자리는 그대로다", boardOn === true && H.inkHeld() === false && P.zoom.k === 2 && P.zoom.x === -650 && P.zoom.y === -360, { boardOn, held: H.inkHeld(), z: zoomOf(w) });
    // 보드 위에서 140px 움직이고 놓는다 — 발표에는 오지 않는다. 닫는다
    boardOn = false;
    ok("보드를 닫은 뒤에도 inkHeld 는 거짓이다", H.inkHeld() === false);
    fire(s, "pointerdown", { buttons: 1, clientX: 560, clientY: 400 });
    fire(s, "pointermove", { buttons: 1, clientX: 555, clientY: 400 });
    ok("다시 잡아 5px 끌면 정확히 5px 옮긴다(보드 위에서 움직인 140px 이 더해지지 않는다)", P.zoom.x === -655 && P.zoom.y === -360, zoomOf(w));
    fire(s, "pointerup", { clientX: 555, clientY: 400 });
    // 집던 중
    down2(s, [540, 360], [740, 360]);
    move2(s, [530, 360], [750, 360]);
    const zk = P.zoom.k;
    ok("집던 중 보드를 열면: 집기를 끝내고 배율은 그대로다", H.whiteboard() === true && H.inkHeld() === false && P.zoom.k === zk, { held: H.inkHeld(), k: P.zoom.k });
    boardOn = false;
    move2(s, [440, 360], [840, 360]);
    ok("닫은 뒤 닿아 있던 손가락의 움직임이 옛 집기를 이어 가지 않는다", P.zoom.k === zk, P.zoom.k);
    up2(s, [440, 360], [840, 360]);
    // 그리던 중(지금처럼 거기까지 확정)
    key(w, "p", "KeyP");
    fire(s, "pointerdown", { buttons: 1, clientX: 300, clientY: 300 });
    fire(s, "pointermove", { buttons: 1, clientX: 340, clientY: 300 });
    H.whiteboard();
    ok("그리던 중 보드를 열면 지금처럼 획을 거기까지 확정한다", page(w, 0).length === 1 && H.inkHeld() === false);
    boardOn = false;
    H.stop();
  }
}

// ---- 11. 리뷰 1회차: 청중 돋보기의 사본은 판서를 그린 뒤의 장이다
async function lateLoupeCases() {
  const pw = world(), { root, slides } = open(pw, { inkKey: "late" }), H = pw.H;
  const paths = pg => pg.querySelectorAll(".ink-pen path").map(p => p.attrs.d);
  key(pw, "p", "KeyP");
  mouseDrag(pw, slides[0], [[100, 600], [140, 600], [180, 600]]);
  key(pw, "m", "KeyM");
  fire(slides[0], "pointerdown", { buttons: 1, clientX: 150, clientY: 600 });
  // 돋보기가 열린 뒤 붙는 청중: 획 하나와 돋보기가 reset 묶음 하나로 온다
  const lw = world();
  lw.H.start({ pages: [slide([]), slide([]), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {}, audience: true });
  const lr = rootOf(lw), lv = lw.H.inkView(), got = [];
  pw.I.relay("late", { ink: j => { got.push(j); lv.apply(j); return ""; }, laser() {} });
  await pump();
  const early = loupeOf(lr) && loupeOf(lr).querySelector(".pr-loupe-deck").kids[0];
  ok("늦게 붙은 청중: 묶음을 받은 그 자리에서(다음 프레임 전) 돋보기 사본에 판서가 있다 — 판서 없는 사본이 한 프레임도 보이지 않는다", !!early && paths(early).length === 1 && paths(lw.P.slides[0]).length === 1, early && paths(early));
  runRaf(lw);
  const body = paths(lw.P.slides[0]), lens = loupeOf(lr), copy = lens && lens.querySelector(".pr-loupe-deck").kids[0];
  ok("늦게 붙은 청중: 획과 돋보기가 reset 묶음 하나로 온다", got.length === 1 && JSON.parse(got[0]).k === "reset" && JSON.parse(got[0]).ops.map(op => op[0]).join() === "s,m", got);
  ok("늦게 붙은 청중: 장 본문과 돋보기 사본의 판서 경로가 같다(획 하나)", !!copy && body.length === 1 && JSON.stringify(paths(copy)) === JSON.stringify(body) && JSON.stringify(body) === JSON.stringify(paths(slides[0])), { body, copy: copy && paths(copy) });
  // 돋보기가 떠 있는 동안 그 장에 온 획·지우기도 사본에 든다
  lv.apply({ k: "", ops: [["b", 0, 9001, "pen", 0, 1, 0], ["a", 9001, [10, 10, 60, 60]], ["e", 9001]] });
  runRaf(lw);
  const c2 = loupeOf(lr).querySelector(".pr-loupe-deck").kids[0];
  ok("돋보기가 떠 있는 동안 온 획: 다음 그리기 뒤 사본에도 있다", paths(lw.P.slides[0]).length === 2 && JSON.stringify(paths(c2)) === JSON.stringify(paths(lw.P.slides[0])), paths(c2));
  lv.apply({ k: "", ops: [["c", 0]] });
  runRaf(lw);
  const c3 = loupeOf(lr).querySelector(".pr-loupe-deck").kids[0];
  ok("돋보기가 떠 있는 동안 온 전부 지우기: 사본에서도 사라진다", paths(lw.P.slides[0]).length === 0 && paths(c3).length === 0, paths(c3));
  lv.apply({ k: "", ops: [["b", 1, 9002, "pen", 0, 1, 0], ["a", 9002, [10, 10, 60, 60]], ["e", 9002]] });
  runRaf(lw);
  ok("다른 장에 온 획은 돋보기 사본을 다시 만들지 않는다", loupeOf(lr).querySelector(".pr-loupe-deck").kids[0] === c3);
  // 높이가 다른 청중 화면에서도 돋보기는 화면 안이다
  lr.clientHeight = 300;
  lv.apply({ k: "", ops: [["m", 0, 640, 500, 240, 2]] });
  const sl = loupeOf(lr);
  ok("높이가 다른 청중 화면: 돋보기는 그 화면 안에 다 들어온다", sl.style.width === "300px" && parseFloat(sl.style.top) === 0 && parseFloat(sl.style.left) >= 0 && parseFloat(sl.style.left) + 300 <= 1280, [sl.style.width, sl.style.top, sl.style.left]);
  fire(slides[0], "pointerup", { clientX: 150, clientY: 600 });
  H.stop();
  lw.H.stop();
}

audienceCases().then(lateLoupeCases).then(heldResetCases).then(inputStateCases).then(() => console.log("PRESENT ZOOM DONE cases=" + cases + " failed=" + failed), e => { console.log("실패 청중 시험 예외 — " + (e && e.stack)); process.exit(1); });
