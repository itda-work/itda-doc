// 발표(present.js)·판서(ink.js·inkshape.js) 시험 — present_test.go 가 web/ 폴더를 넘긴다. 가짜 DOM 위에서 돈다.
// 판서 모형(획 추가·되돌리기·상한·탭 수명)·기하·바탕 밝기, 발표의 넘김·차례로 나타내기, 호스트 훅 계약(present.js 머리 주석)을 본다.
// 실제 창 안 동작(CSS·층·혼합·전체 화면)은 호스트 앱의 시험이 본다.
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

// ---- 가짜 DOM: 선택자는 tag·.class·[attr] 와 쉼표 목록만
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
    this.tag = tag; this.kids = []; this.parentNode = null; this.attrs = {}; this.dataset = {}; this.on = {}; this._cls = new Set(); this._text = "";
    this.style = { setProperty(k, v) { this[k] = v; }, getPropertyValue(k) { return this[k] || ""; } };
    const c = this._cls;
    this.classList = { add: (...a) => a.forEach(x => c.add(x)), remove: (...a) => a.forEach(x => c.delete(x)), contains: x => c.has(x), toggle: (x, f) => { const v = f === undefined ? !c.has(x) : !!f; if (v) c.add(x); else c.delete(x); return v; } };
    this.clientWidth = 1280; this.clientHeight = 720; this.offsetWidth = 300; this.offsetHeight = 200; this.clientLeft = 0; this.clientTop = 0; this.title = ""; this.disabled = false;
  }
  get tagName() { return this.tag.toUpperCase(); }
  get className() { return [...this._cls].join(" "); }
  set className(v) { this._cls.clear(); for (const x of String(v).split(/\s+/).filter(Boolean)) this._cls.add(x); }
  get children() { return this.kids; }
  get firstElementChild() { return this.kids[0] || null; }
  get parentElement() { return this.parentNode; }
  get textContent() { return this._text + this.kids.map(k => k.textContent).join(""); }
  set textContent(v) { for (const k of this.kids) k.parentNode = null; this.kids = []; this._text = String(v); }
  set innerHTML(v) { this.textContent = v; }
  appendChild(k) { if (k.parentNode) k.remove(); k.parentNode = this; this.kids.push(k); return k; }
  remove() { const p = this.parentNode; if (p) { p.kids.splice(p.kids.indexOf(this), 1); this.parentNode = null; } }
  contains(x) { for (let e = x; e; e = e.parentNode) if (e === this) return true; return false; }
  // 자손 결합자(빈칸)도 받는다 — 마지막 조각은 이 요소, 앞 조각들은 조상에서 차례로 찾는다(present.js NEXT_COUNTERS 의 ".page-body figcaption")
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
  // 등록 옵션은 opt[t] 에 on[t] 와 같은 차례로 적는다({capture, passive}). 해제는 브라우저처럼 함수와 capture 가 함께 맞는 것만 뗀다(passive 는 보지 않는다)
  addEventListener(t, f, o) {
    const cap = typeof o === "boolean" ? o : !!(o && o.capture), list = this.on[t] = this.on[t] || [], opt = (this.opt = this.opt || {})[t] = this.opt[t] || [];
    if (list.some((x, i) => x === f && opt[i].capture === cap)) return;
    list.push(f); opt.push({ capture: cap, passive: typeof o === "object" && o ? o.passive : undefined });
  }
  removeEventListener(t, f, o) {
    const cap = typeof o === "boolean" ? o : !!(o && o.capture), list = this.on[t] || [], opt = (this.opt && this.opt[t]) || [];
    const keep = list.map((x, i) => !(x === f && opt[i].capture === cap));
    this.on[t] = list.filter((x, i) => keep[i]);
    if (this.opt) this.opt[t] = opt.filter((x, i) => keep[i]);
  }
  getBoundingClientRect() { return { left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720 }; }
  setPointerCapture(id) { if (!El.capture) throw new Error("합성 입력"); El.capture.add(id); }
  releasePointerCapture(id) { if (!El.capture) throw new Error("합성 입력"); El.capture.delete(id); }
  blur() {}
  getContext() { if (this.tag !== "canvas") return null; this.ctx = this.ctx || ctx2d(); return this.ctx; }
  cloneNode(deep) {
    const c = new El(this.tag); c.className = this.className; c.attrs = { ...this.attrs }; c.dataset = { ...this.dataset }; c._text = this._text;
    if (deep) for (const k of this.kids) c.appendChild(k.cloneNode(true));
    return c;
  }
}
// ctx2d 는 그리기 명령을 적는다 — paints 는 지운 뒤 그린 경로들이다({op, d, color, width, cap, join, path}). path 는 beginPath 뒤 쌓은
// 경로 명령([이름, 인자…])이고, 방사 그라디언트는 {radial, stops} 로 적는다.
function ctx2d() {
  const t = { paints: [], lineCap: "", lineJoin: "", path: [] };
  const draw = op => p => t.paints.push({ op, d: p && p.d, color: op === "fill" ? t.fillStyle : t.strokeStyle, width: op === "fill" ? null : t.lineWidth, cap: t.lineCap, join: t.lineJoin, path: t.path.slice() });
  const cmd = k => (...a) => { t.path.push([k, ...a]); };
  return new Proxy(t, { get(o, k) {
    if (k in o) return o[k];
    if (k === "stroke" || k === "fill") return draw(k);
    if (k === "clearRect") return () => { o.paints = []; };
    if (k === "beginPath") return () => { o.path = []; };
    if (k === "moveTo" || k === "lineTo" || k === "quadraticCurveTo" || k === "arc") return cmd(k);
    if (k === "createRadialGradient") return (...radial) => { const g = { radial, stops: [], addColorStop(at, c) { g.stops.push([at, c]); } }; return g; };
    return () => {};
  }, set(o, k, v) { o[k] = v; return true; } });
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
  // ask.js 는 묻기 단추의 위임 처리기(handler)를 청중 덱에서 시험하려고 싣는다(8절) — 켜기(set) 전에는 아무것도 하지 않는다
  for (const f of ["inkshape.js", "ink.js", "present.js", "ask.js"]) vm.runInContext(fs.readFileSync(path.join(webDir, f), "utf8"), ctx);
  return { win, doc, body, H: win.ItdaPresent, I: win.ItdaInk, P: win.ItdaPresent.state, raf };
}
world.clock = 0;
world.seq = 0;
world.timers = new Map();
const runTimers = () => { const t = [...world.timers.values()]; world.timers.clear(); t.forEach(f => f()); };

function slide(body, steps) {
  const p = new El("div"); p.className = "page"; p.dataset.kind = "content"; if (steps) p.dataset.steps = String(steps);
  const b = p.appendChild(new El("div")); b.className = "page-body";
  for (const x of body) b.appendChild(x);
  return p;
}
function img() { const i = new El("img"); return i; }
const rootOf = w => w.body.kids.find(k => k.classList.contains("present"));
// open 은 슬라이드 셋(둘째는 이미지)짜리 발표를 연다.
function open(w, o) {
  const pages = [slide([]), slide([img()]), slide([])];
  w.H.start(Object.assign({ pages, notes: [], index: 0, ratio: "16:9", onExit() {} }, o));
  const root = rootOf(w);
  return { root, deck: root.querySelector(".pr-deck"), slides: w.P.slides };
}
// pointer 꼴이 아닌 이벤트(mousedown 등 — 실제 MouseEvent)에는 pointerType·pointerId·pressure 가 없다: 넘겨도 뺀다.
function fire(target, type, ev) {
  const e = Object.assign({ type, target, button: 0, buttons: 0, clientX: 0, clientY: 0, pointerId: 1, pointerType: "mouse", pressure: 0.5, defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; } }, ev);
  if (!/^pointer|^lostpointercapture$/.test(type)) { delete e.pointerType; delete e.pointerId; delete e.pressure; }
  for (let n = target; n && !e.stopped; n = n.parentNode) for (const f of [...(n.on[type] || [])]) f(e);
  return e;
}
// click 은 뒤따르는 click 이 창 붙잡기 단계에서 먹히는가를 돌려준다(먹히면 문서의 링크 처리까지 가지 않는다).
function clickEaten(w, target) { const e = { type: "click", target, button: 0, preventDefault() { this.dp = true; }, stopPropagation() {} }; for (const f of [...(w.win.on.click || [])]) f(e); return !!e.dp; }
// 기본 자리는 무대 오른쪽 가장자리(x 1200 — 무대 1280px 의 7% = 89.6px 안)다: 보통 누르기는 다음(present.js edgeAt). 가운데 대상을 누를 때는 clientX 를 준다
function tap(w, target, ev) {
  const a = Object.assign({ clientX: 1200, clientY: 100, button: 0 }, ev);
  fire(target, "pointerdown", { ...a, buttons: 1 });
  fire(target, "mousedown", { ...a, buttons: 1 });
  fire(target, "pointerup", a);
  fire(target, "mouseup", a);
  return clickEaten(w, target);
}
function drag(w, target, pts, ev) {
  const a = Object.assign({ button: 0 }, ev), [x0, y0] = pts[0];
  fire(target, "pointerdown", { ...a, buttons: 1, clientX: x0, clientY: y0 });
  fire(target, "mousedown", { ...a, buttons: 1, clientX: x0, clientY: y0 });
  for (const [x, y] of pts.slice(1)) fire(target, "pointermove", { ...a, buttons: 1, clientX: x, clientY: y });
  const [xe, ye] = pts[pts.length - 1];
  fire(target, "pointerup", { ...a, clientX: xe, clientY: ye });
  fire(target, "mouseup", { ...a, clientX: xe, clientY: ye });
  return clickEaten(w, target);
}
// key 는 키 하나를 document 붙잡기 단계에 보낸다. 돌려주는 e 의 dp·sp 는 preventDefault·stopPropagation 을 불렀는가다.
function key(w, k, code, mods) {
  const e = Object.assign({ key: k, code: code || "", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false, preventDefault() { this.dp = true; }, stopPropagation() { this.sp = true; } }, mods);
  for (const f of [...(w.doc.on.keydown || [])]) f(e);
  return e;
}
const line = (x0, y0, n) => Array.from({ length: n }, (_, i) => [x0 + i * 10, y0]);
const page = (w, i) => w.I.pageOf(w.H.ink().book, i).list;
const toolOf = w => w.H.ink().tool();

// ---- 1. 판서 모형
{
  const w = world(), I = w.I, b = I.newBook();
  const st = (n, tool) => ({ tool: tool || "pen", color: 0, width: 1, pts: Array.from({ length: n * 2 }, (_, i) => i), press: null, box: [0, 0, n, n] });
  const a = st(10), c = st(20);
  I.commit(b, 0, [a]);
  I.commit(b, 0, [a, c]);
  ok("모델: 추가하면 획·점 합계가 는다", b.strokes === 2 && b.points === 30, [b.strokes, b.points]);
  ok("모델: 되돌리기 → 앞 목록, 합계도", I.undo(b, 0) === "ok" && I.pageOf(b, 0).list.length === 1 && b.points === 10, b.points);
  ok("모델: 다시 실행", I.redo(b, 0) === "ok" && b.strokes === 2, b.strokes);
  I.commit(b, 0, []);
  ok("모델: 전부 지우기를 되돌리면 전부 돌아온다", b.strokes === 0 && I.undo(b, 0) === "ok" && b.strokes === 2, b.strokes);
  ok("모델: 슬라이드마다 따로 — 다른 장의 되돌리기는 이 장을 건드리지 않는다", I.undo(b, 5) === "" && b.strokes === 2);
  I.commit(b, 1, [st(1)]);
  ok("모델: 새 획은 다시 실행을 비운다", (I.undo(b, 1), I.commit(b, 1, [st(1)]), I.redo(b, 1) === ""));
  const lim = I.newBook();
  ok("모델: 상한 점", I.room(lim, 1, I.LIMIT.points) && !I.room(lim, 1, I.LIMIT.points + 1));
  ok("모델: 상한 획", I.room(lim, I.LIMIT.strokes, 0) && !I.room(lim, I.LIMIT.strokes + 1, 0));
  I.commit(lim, 0, [st(I.LIMIT.points)]);
  I.commit(lim, 0, []);
  I.commit(lim, 1, [st(I.LIMIT.points)]);
  ok("모델: 되돌려도 상한을 넘지 않는다", I.undo(lim, 0) === "limit" && lim.points === I.LIMIT.points, lim.points);
  const k1 = I.bookFor("t1"), k2 = I.bookFor("t2");
  ok("모델: 탭마다 판서가 따로이고 같은 탭이면 같다", k1 !== k2 && I.bookFor("t1") === k1);
  I.drop("t1");
  ok("모델: 닫힌 탭의 판서는 놓고 다른 탭은 그대로다", I.bookFor("t1") !== k1 && I.bookFor("t2") === k2);
  ok("모델: 키가 없으면 그 발표만의 판서다", I.bookFor(undefined) !== I.bookFor(undefined));
}
{
  const { I } = world();
  const s = { tool: "pen", color: 0, width: 0, pts: [0, 0, 10, 0, 20, 10], press: null, box: [0, 0, 20, 10] };
  ok("기하: 경로는 점 사이 가운데를 잇는다", I.pathOf(s) === "M0 0Q10 0 15 5L20 10", I.pathOf(s));
  ok("기하: 점 하나는 채운 원이다", I.filled({ ...s, pts: [3, 4] }) && /Z$/.test(I.pathOf({ ...s, pts: [3, 4] })) && !I.filled(s), I.pathOf({ ...s, pts: [3, 4] }));
  ok("기하: 지우개는 굵기까지 닿는다", I.hits(s, 10, 3, 1) && !I.hits(s, 10, 30, 1) && !I.hits(s, 10, 3, 0.1));
  const p = I.pathOf({ ...s, press: [0.2, 0.5, 0.9] });
  ok("기하: 필압 획은 채운 조각이고 굵기가 필압을 따른다", /^M/.test(p) && (p.match(/Z/g) || []).length === 5, p);
  const thin = { ...s, press: [0.1, 0.1, 0.1] }, fat = { ...s, press: [1, 1, 1] };
  ok("기하: 필압이 크면 더 굵다", I.pathOf(fat).length && I.pathOf(fat) !== I.pathOf(thin));
}
{
  const { I } = world();
  const dark = (bg, deco) => { const pg = { querySelector: () => (deco ? {} : null) }; const w = world(); w.win.getComputedStyle = (e, part) => part ? (part === "::before" ? deco : { backgroundColor: "rgba(0, 0, 0, 0)", width: "0px", height: "0px" }) : { backgroundColor: bg }; return w.I.slideDark(pg, 1280, 720); };
  ok("바탕: 흰 쪽은 밝다", !dark("rgb(255, 255, 255)"));
  ok("바탕: 어두운 쪽 배경", dark("rgb(5, 20, 31)"));
  ok("바탕: 전체를 덮는 장식 면이 쪽 배경을 이긴다(kia 제목 장)", dark("rgb(255, 255, 255)", { backgroundColor: "rgb(5, 20, 31)", width: "1280px", height: "720px" }));
  ok("바탕: 작은 장식 띠는 바탕이 아니다", !dark("rgb(255, 255, 255)", { backgroundColor: "rgb(5, 20, 31)", width: "61px", height: "7px" }));
  ok("바탕: 어두운 쪽 위의 밝은 전체 면", !dark("rgb(5, 20, 31)", { backgroundColor: "rgb(250, 250, 250)", width: "1280px", height: "720px" }));
  ok("바탕: color() 표기", dark("color(srgb 0.02 0.08 0.12)"));
  ok("바탕: 읽지 못하면 밝은 쪽(곱하기)", !dark("oklch(0 0 0)"));
  ok("바탕: 색 읽기", I.parseColor("rgba(10, 20, 30, 0.5)").a === 0.5 && I.parseColor("transparent") === null);
}


// ---- 2. 발표: 넘김·차례로 나타내기
const stepped = n => { const e = new El("p"); e.dataset.step = String(n); return e; };
const shown = P => P.slides[1].querySelectorAll("[data-step]").map(e => (e.classList.contains("pr-pending") ? "0" : "1")).join("");
{
  const w = world(), { P, H } = w, calls = [];
  w.win.ItdaPresentHost = { fullscreen: on => calls.push(on) };
  H.start({ pages: [slide([]), slide([stepped(1), stepped(2)], 2), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {} });
  ok("열기: 첫 슬라이드에서 시작하고 호스트에 전체 화면을 청한다", P.on && P.idx === 0 && P.step === 0 && calls.join() === "true" && P.fsCalls === 1, { calls, fs: P.fsCalls });
  ok("열기: 덮개는 body 의 자식이고 body 에 presenting 이 붙는다", !!rootOf(w) && w.body.classList.contains("presenting"));
  key(w, "ArrowRight", "ArrowRight");
  ok("넘김: 다음 슬라이드는 단계 0 — 차례 항목이 모두 숨어 있다", P.idx === 1 && P.step === 0 && shown(P) === "00", { idx: P.idx, step: P.step, s: shown(P) });
  key(w, "ArrowRight", "ArrowRight");
  ok("차례: 다음은 슬라이드가 아니라 첫 항목", P.idx === 1 && P.step === 1 && shown(P) === "10", shown(P));
  key(w, " ", "Space");
  ok("차례: Space 도 다음 항목", P.idx === 1 && P.step === 2 && shown(P) === "11", shown(P));
  key(w, "ArrowRight", "ArrowRight");
  ok("넘김: 항목을 다 보인 뒤에야 다음 슬라이드", P.idx === 2 && P.step === 0);
  key(w, "ArrowLeft", "ArrowLeft");
  ok("이전: 앞 슬라이드는 다 나타난 모습", P.idx === 1 && P.step === 2 && shown(P) === "11", { idx: P.idx, step: P.step, s: shown(P) });
  key(w, "ArrowLeft", "ArrowLeft");
  ok("이전: 같은 슬라이드 안에서는 항목 하나씩 거둔다", P.idx === 1 && P.step === 1 && shown(P) === "10", shown(P));
  H.prev(); H.prev();
  ok("이전: 단계 0 을 지나 앞 슬라이드로", P.idx === 0 && P.step === 0);
  H.prev();
  ok("이전: 첫 슬라이드에서는 그대로", P.idx === 0);
  key(w, "End", "End");
  ok("End: 마지막 슬라이드", P.idx === 2);
  H.next();
  ok("다음: 마지막 슬라이드에서는 그대로", P.idx === 2 && P.on);
  key(w, "Home", "Home");
  ok("Home: 첫 슬라이드", P.idx === 0);
  H.jump(1);
  ok("jump: 뒤로 가면 단계 0 부터", P.idx === 1 && P.step === 0 && shown(P) === "00");
  H.jump(2); H.jump(1);
  ok("jump: 앞으로 돌아오면 다 나타난 모습", P.idx === 1 && P.step === 2 && shown(P) === "11");
  key(w, "Escape", "Escape");
  ok("끝: Esc 로 닫고 호스트에 전체 화면 끄기를 청한다", !P.on && calls.join() === "true,false" && !rootOf(w) && !w.body.classList.contains("presenting"), calls);
}

// ---- 3. 호스트 훅 계약
{
  const w = world(), { P, H } = w;
  open(w);
  ok("훅 없음: 전체 화면 없이 열리고 부른 횟수는 센다", P.on && P.fsCalls === 1);
  key(w, "ArrowRight", "ArrowRight");
  tap(w, P.slides[1].querySelector("img"), { clientX: 640 });
  ok("크게 보기 부품 없음: 가운데 그림 클릭은 아무것도 하지 않는다(넘기지 않는다)", P.idx === 1 && !P.lightbox, { idx: P.idx, lb: P.lightbox });
  key(w, "Escape", "Escape");
  ok("훅 없음: 닫힌다", !P.on);
}
{
  const w = world(), { P } = w;
  w.win.ItdaPresentHost = { fullscreen() { throw new Error("창 없음"); } };
  open(w);
  ok("훅 예외: 삼키고 발표는 열린다", P.on && P.idx === 0);
  key(w, "Escape", "Escape");
  ok("훅 예외: 닫을 때도 삼킨다", !P.on);
}
{
  const w = world(), { P, H } = w, opened = [];
  w.win.ItdaPresentHost = { ownLink: h => h.startsWith("#own:") };
  const own = new El("a"); own.setAttribute("href", "#own:topic");
  const ext = new El("a"); ext.setAttribute("href", "https://example.com/x");
  const s0 = slide([own]), s1 = slide([ext]);
  H.start({ pages: [s0, s1, slide([])], notes: [], index: 0, ratio: "16:9", onExit() {}, onLink: h => opened.push(h) });
  tap(w, P.slides[0].querySelector("a"), { clientX: 640 });
  ok("ownLink: 호스트 전용 앵커는 링크로 다루지 않는다 — 가운데 누르기는 빈 곳과 같다(넘기지 않는다)", P.idx === 0 && opened.length === 0, { idx: P.idx, opened });
  H.next();
  const eaten = tap(w, P.slides[1].querySelector("a"), { clientX: 640 });
  ok("링크: 외부 링크 클릭은 onLink 로 열고 넘기지 않는다(크게 보기 부품이 없어도 click 을 먹는다)", P.idx === 1 && opened.join() === "https://example.com/x" && eaten, { idx: P.idx, opened, eaten });
  H.stop();
}
{
  const w = world(), { P, H } = w, armed = [];
  w.win.ItdaCodeCopy = { arm: el => armed.push(el) };
  H.start({ pages: [slide([]), slide([])], notes: ["<p>노트</p>", ""], index: 0, ratio: "16:9", onExit() {} });
  H.next();
  ok("ItdaCodeCopy: 있으면 슬라이드마다 노트 칸에 붙인다", armed.length === 2 && armed[0] === armed[1], armed.length);
  H.stop();
}

// ---- 4. 호스트 계약: 키 양보(ownsKey)·겹침 층([data-pr-overlay])
// 크게 보기 부품 흉내 — 열고 닫을 때 present.js 의 onOpen·onClose 를 부른다(가림 클래스 전이를 보려고)
function fakeLightbox(w) {
  w.win.ItdaLightbox = { SEL: "img", create(root, o) {
    const el = root.appendChild(new El("div")); el.className = "pr-lightbox";
    let open = false;
    return { el, open() { open = true; o.onOpen("img", 1); }, close() { if (open) { open = false; o.onClose(); } }, onScrollbar: () => false, relayout() {} };
  } };
}
const overlayOf = w => { const o = w.body.appendChild(new El("div")); o.dataset.prOverlay = ""; o.attrs["data-pr-overlay"] = ""; return o; };
const hidden = w => w.body.classList.contains("pr-overlay-hidden");
{
  const w = world(), { P, H } = w;
  let owns = true;
  w.win.ItdaPresentHost = { ownsKey: () => owns };
  const ov = overlayOf(w);
  open(w);
  let e = key(w, "ArrowRight", "ArrowRight");
  ok("ownsKey 참: 넘기지 않고 preventDefault·stopPropagation 도 하지 않는다", P.idx === 0 && !e.dp && !e.sp, { idx: P.idx, dp: e.dp, sp: e.sp });
  key(w, "l", "KeyL");
  ok("ownsKey 참: 판서 키(L 레이저)도 발표가 받지 않는다", !toolOf(w), toolOf(w));
  key(w, "Escape", "Escape");
  ok("ownsKey 참: Esc 로도 끝나지 않는다", P.on);
  owns = false;
  e = key(w, "ArrowRight", "ArrowRight");
  ok("ownsKey 거짓: 지금처럼 넘기고 키를 삼킨다", P.idx === 1 && e.dp && e.sp, { idx: P.idx, dp: e.dp, sp: e.sp });
  key(w, "l", "KeyL");
  ok("ownsKey 거짓: 판서 키는 지금처럼", toolOf(w) === "laser", toolOf(w));
  key(w, "l", "KeyL");
  // 겹침 층의 click 은 지난 누르기의 깃발(lbEat)로 먹지 않는다 — 펜으로 그리고 click 없이 놓은 뒤(밖으로 끌어 놓음)
  key(w, "p", "KeyP");
  const s1 = P.slides[1];
  fire(s1, "pointerdown", { clientX: 100, clientY: 100, buttons: 1 });
  fire(s1, "mousedown", { clientX: 100, clientY: 100, buttons: 1 });
  fire(s1, "pointerup", { clientX: 130, clientY: 100 });
  ok("겹침 층: 그 안의 click 은 발표가 먹지 않는다(지난 누르기의 깃발이 서 있어도)", !clickEaten(w, ov));
  ok("겹침 층: 깃발은 층 밖 다음 click 의 몫으로 남는다", clickEaten(w, s1));
  // #present 안에 놓인 층도 누르기·판서 자리가 아니다
  const inner = rootOf(w).appendChild(new El("div")); inner.attrs["data-pr-overlay"] = "";
  const before = page(w, 1).length;
  drag(w, inner, line(100, 100, 5));
  ok("겹침 층(#present 안): 펜이 켜져도 그리지 않는다(ink BLOCKED)", page(w, 1).length === before, page(w, 1).length);
  key(w, "p", "KeyP");
  const at = P.idx;
  tap(w, inner);
  ok("겹침 층(#present 안): 누르기는 넘김이 아니다(onMouse)", P.idx === at, P.idx);
  ok("겹침 층(#present 안): 누르기는 커서 숨김 타이머를 다시 걸지 않는다", (rootOf(w).classList.add("pr-idle"), tap(w, inner), rootOf(w).classList.contains("pr-idle")));
  inner.remove();
  // 가림 전이: 검은 화면·한눈에 보기·크게 보기
  ok("가림: 평소에는 가림 클래스가 없다", !hidden(w));
  owns = true; // 가린 동안에도 ownsKey 를 먼저 묻는다 — 양보할지는 호스트 몫이다
  H.setBlack(true);
  ok("가림: 검은 화면 동안 겹침 층을 가린다", hidden(w));
  e = key(w, "b", "KeyB");
  const d = key(w, "5", "Digit5");
  ok("가림 + ownsKey 참: 발표는 아무것도 하지 않는다 — 검은 화면 그대로, dp·sp 없음, 번호 입력 없음",
    P.black && hidden(w) && !e.dp && !e.sp && !d.dp && !rootOf(w).classList.contains("pr-goto-on"), { black: P.black, dp: e.dp, sp: e.sp, goto: rootOf(w).classList.contains("pr-goto-on") });
  owns = false;
  e = key(w, "b", "KeyB");
  ok("가림 + ownsKey 거짓: 지금처럼 B 로 검은 화면이 걷히고 층이 돌아온다", !P.black && !hidden(w) && e.dp && e.sp, { black: P.black, hidden: hidden(w) });
  H.toggleGrid(true);
  ok("가림: 한눈에 보기 동안 가린다", hidden(w));
  owns = true;
  e = key(w, "Escape", "Escape");
  ok("가림 + ownsKey 참: 한눈에 보기도 Esc 를 받지 않는다", P.grid && hidden(w) && !e.dp, { grid: P.grid });
  owns = false;
  key(w, "Escape", "Escape");
  ok("가림 + ownsKey 거짓: 한눈에 보기를 Esc 로 닫으면 되돌린다", !P.grid && !hidden(w) && P.on, { grid: P.grid, on: P.on });
  // 권하는 호스트: 훅 안에서 가림 클래스를 읽어 가린 동안은 양보하지 않는다
  w.win.ItdaPresentHost = { ownsKey: () => !w.body.classList.contains("pr-overlay-hidden") };
  H.setBlack(true);
  key(w, "b", "KeyB");
  ok("가림 클래스를 읽는 호스트: 가린 동안의 B 는 발표가 받아 검은 화면을 걷는다", !P.black && !hidden(w));
  e = key(w, "ArrowRight", "ArrowRight");
  ok("가림 클래스를 읽는 호스트: 평소 키는 호스트가 가져간다", !e.dp && !e.sp);
  H.setBlack(true);
  H.stop();
  ok("끝: 겹침 층 요소는 남고 가림·presenting 클래스는 떨어진다", w.body.kids.includes(ov) && !hidden(w) && !w.body.classList.contains("presenting"));
}
{
  const w = world(), { P, H } = w;
  fakeLightbox(w);
  let owns = true;
  w.win.ItdaPresentHost = { ownsKey: () => owns };
  open(w, { index: 1 });
  tap(w, P.slides[1].querySelector("img"), { clientX: 640 });
  ok("가림: 크게 보기 동안 가린다", P.lightbox === "img" && hidden(w), P.lightbox);
  let e = key(w, "Escape", "Escape");
  ok("가림 + ownsKey 참: 크게 보기도 Esc 를 받지 않는다", P.lightbox === "img" && hidden(w) && !e.dp && !e.sp, P.lightbox);
  owns = false;
  key(w, "Escape", "Escape");
  ok("가림 + ownsKey 거짓: 크게 보기를 Esc 로 닫으면 되돌린다", !P.lightbox && !hidden(w) && P.on, { lb: P.lightbox, on: P.on });
  H.stop();
}
{
  // 보드 발표: 넘김·판서·한눈에 보기가 없다 — 키 양보·검은 화면·크게 보기 가림·끝 뒤 층 유지를 본다
  const w = world(), { P, H } = w;
  fakeLightbox(w);
  let owns = true;
  w.win.ItdaPresentHost = { ownsKey: () => owns };
  const ov = overlayOf(w);
  const board = new El("div"); board.className = "page"; const bb = board.appendChild(new El("div")); bb.className = "page-body"; bb.appendChild(img());
  H.startBoard({ page: board, ratio: "16:9", onExit() {} });
  let e = key(w, "Escape", "Escape");
  ok("보드 ownsKey 참: Esc 로 끝나지 않고 키를 삼키지 않는다", P.on && P.board && !e.dp && !e.sp, { on: P.on, dp: e.dp });
  key(w, "b", "KeyB");
  ok("보드 ownsKey 참: B 도 발표가 받지 않는다", !P.black && !hidden(w));
  owns = false;
  key(w, "b", "KeyB");
  ok("보드 가림: 검은 화면 동안 가린다", P.black && hidden(w));
  owns = true;
  e = key(w, "b", "KeyB");
  ok("보드 가림 + ownsKey 참: 검은 화면 그대로, dp·sp 없음", P.black && hidden(w) && !e.dp && !e.sp);
  owns = false;
  key(w, "b", "KeyB");
  ok("보드 가림 + ownsKey 거짓: B 로 되돌린다", !P.black && !hidden(w));
  tap(w, P.slides[0].querySelector("img"));
  ok("보드 가림: 크게 보기 동안 가린다", P.lightbox === "img" && hidden(w), P.lightbox);
  ok("보드 겹침 층: 그 안의 click 은 먹지 않는다(크게 보기를 연 누르기의 깃발이 서 있어도)", !clickEaten(w, ov));
  owns = true;
  e = key(w, "Escape", "Escape");
  ok("보드 가림 + ownsKey 참: 크게 보기도 Esc 를 받지 않는다", P.lightbox === "img" && hidden(w) && !e.dp);
  owns = false;
  key(w, "Escape", "Escape");
  ok("보드 가림: 크게 보기를 닫으면 되돌린다", !P.lightbox && !hidden(w) && P.on);
  H.setBlack(true);
  H.stop();
  ok("보드 끝: 검은 화면에서 끝내도 겹침 층 요소는 남고 가림 클래스는 떨어진다", !P.on && w.body.kids.includes(ov) && !hidden(w));
}

// ---- 7. 두 화면 발표(itda-doc#95 — present.js 머리 주석 「두 화면 발표」): onState·audience 열기·show 덮어쓰기
const chartFig = n => { const f = new El("figure"); f.className = "chart"; if (n) f.dataset.step = String(n); return f; };
// snap 은 덮개 아래 모든 요소의 클래스·데이터를 한 글로 적는다 — 같은 show 를 두 번 불러 DOM 이 바뀌지 않았는지 본다.
const snap = r => { const out = []; const walk = e => { out.push(e.tag + "." + e.className + JSON.stringify(e.dataset) + e._text); e.kids.forEach(walk); }; walk(r); return out.join("|"); };
const playing = s => s.querySelectorAll("figure.chart").filter(f => f.classList.contains("chart-play")).length;
{
  const w = world(), { P, H } = w, states = [], slides = [];
  fakeLightbox(w);
  H.start({ pages: [slide([]), slide([stepped(1), stepped(2), img()], 2), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {},
    onSlide: (i, n) => slides.push(i), onState: s => states.push(s) });
  const last = () => states[states.length - 1];
  ok("onState: 열 때 첫 상태를 한 번 보낸다", states.length === 1 && JSON.stringify(last()) === JSON.stringify({ i: 0, step: 0, steps: 0, total: 3, next: 1, black: false, grid: false, lightbox: false, on: true }), states);
  H.next();
  ok("onState: 장이 바뀌면 한 번(steps 는 그 장의 단계 수)", states.length === 2 && last().i === 1 && last().step === 0 && last().steps === 2, states.length);
  H.next();
  ok("onState: 단계만 바뀌어도 한 번 — onSlide 는 지금처럼 부르지 않는다", states.length === 3 && last().step === 1 && slides.join() === "0,1", { n: states.length, slides });
  H.setBlack(true);
  ok("onState: 검은 화면 켜기에 한 번", states.length === 4 && last().black === true, states.length);
  H.setBlack(true);
  ok("onState: 같은 값이면 부르지 않는다(검은 화면 다시 켜기)", states.length === 4, states.length);
  H.setBlack(false);
  H.toggleGrid(true);
  ok("onState: 한눈에 보기 켜기에 한 번", states.length === 6 && last().grid === true && last().black === false, states.length);
  H.toggleGrid(false);
  ok("onState: 한눈에 보기 끄기에 한 번", states.length === 7 && last().grid === false, states.length);
  H.next(); // 단계 2 — 그림이 보인다
  tap(w, P.slides[1].querySelector("img"), { clientX: 640 });
  ok("onState: 크게 보기 열기에 한 번(lightbox 참)", states.length === 9 && last().lightbox === true && P.idx === 1, { n: states.length, s: last() });
  H.next();
  ok("onState: 크게 보기가 열린 채 넘기면 닫힘·장 바뀜을 한 번에 보낸다", states.length === 10 && last().lightbox === false && last().i === 2, { n: states.length, s: last() });
  H.jump(2); H.show({ i: 2, step: 0, black: false });
  ok("onState: 바뀐 것 없는 jump·show 는 부르지 않는다", states.length === 10, states.length);
  H.stop();
  ok("onState: 끝낼 때 on:false 를 한 번", states.length === 11 && JSON.stringify(last()) === JSON.stringify({ i: 2, step: 0, steps: 0, total: 3, next: -1, black: false, grid: false, lightbox: false, on: false }), last());
  open(w); H.next(); H.stop();
  ok("onState: 다음 발표(onState 없음)는 지난 onState 를 부르지 않는다", states.length === 11, states.length);
}
{
  const w = world(), { P, H } = w, calls = [], states = [];
  fakeLightbox(w);
  w.win.ItdaPresentHost = { fullscreen: on => calls.push(on) };
  const a = new El("a"); a.setAttribute("href", "https://example.com/x");
  H.start({ pages: [slide([img()]), slide([a]), slide([])], notes: ["<p>노트</p>", "", ""], index: 0, ratio: "16:9", onExit() {}, audience: true, onState: s => states.push(s) });
  const root = rootOf(w);
  const parts = [".pr-notes", ".pr-notes-grip", ".pr-toc", ".pr-toc-grip", ".pr-hud", ".pr-goto", ".pr-grid", ".pr-lightbox", ".pr-ink-bar"].filter(s => root.querySelector(s));
  ok("audience: 덱·검은 화면 층만 — 노트·목차·아래 줄·한눈에·크게 보기·판서 도구가 없다", parts.length === 0 && !!root.querySelector(".pr-deck") && !!root.querySelector(".pr-black") && H.ink() === null && root.classList.contains("pr-audience"), parts);
  ok("audience: 호스트 전체 화면 훅은 그대로 부르고 첫 상태를 보낸다", calls.join() === "true" && P.fsCalls === 1 && states.length === 1 && states[0].i === 0, { calls, n: states.length });
  const e = key(w, "ArrowRight", "ArrowRight");
  key(w, "g", "KeyG"); key(w, "n", "KeyN"); key(w, "l", "KeyL"); key(w, "Escape", "Escape");
  ok("audience: 키로 넘기지·끝내지 않고 키를 삼키지도 않는다", P.on && P.idx === 0 && !P.grid && !P.showNotes && !e.dp && !e.sp && !(w.doc.on.keydown || []).length, { idx: P.idx, dp: e.dp });
  tap(w, P.slides[0].querySelector("img"));
  fire(P.slides[0], "mousedown", { button: 2 });
  ok("audience: 마우스로 넘기거나 크게 보지 않고 커서 깨우기도 없다", P.idx === 0 && !P.lightbox && !(root.on.mousedown || []).length && !(root.on.mousemove || []).length && !root.classList.contains("pr-idle"), { idx: P.idx, lb: P.lightbox });
  H.toggleGrid(true);
  ok("audience: 한눈에 보기는 켜지지 않는다", !P.grid && states.length === 1, P.grid);
  H.show({ i: 1 });
  ok("audience: show 로만 넘어가고 onState 를 보낸다", P.idx === 1 && states.length === 2 && states[1].i === 1, { idx: P.idx, n: states.length });
  ok("audience: 덱 안 링크 click 은 먹어 창이 이동하지 않는다", clickEaten(w, P.slides[1].querySelector("a")));
  H.stop();
  ok("audience: 끝낼 때 전체 화면 끄기·on:false", !P.on && calls.join() === "true,false" && states.length === 3 && states[2].on === false, { calls, n: states.length });
  open(w);
  ok("audience: 다음 보통 발표는 노트·아래 줄을 다시 만든다", !!rootOf(w).querySelector(".pr-notes") && !!rootOf(w).querySelector(".pr-hud") && !rootOf(w).classList.contains("pr-audience"));
  H.stop();
}
{
  const w = world(), { P, H } = w, states = [];
  H.start({ pages: [slide([]), slide([stepped(1), chartFig(2)], 2), slide([chartFig()])], notes: [], index: 0, ratio: "16:9", onExit() {}, audience: true, onState: s => states.push(s) });
  const root = rootOf(w);
  H.show({ i: 2, step: 0 });
  ok("show: 앞으로 간 장은 차트가 움직인다(go 규칙)", P.idx === 2 && P.step === 0 && playing(P.slides[2]) === 1, playing(P.slides[2]));
  for (const f of root.querySelectorAll("figure.chart")) f.classList.remove("chart-play");
  let before = snap(root), n0 = states.length;
  H.show({ i: 2, step: 0 });
  ok("show 멱등: 같은 값 두 번이면 DOM·차트 재생·onState 변화 없음", snap(root) === before && playing(P.slides[2]) === 0 && states.length === n0, { same: snap(root) === before, n: states.length - n0 });
  H.show({ i: 1, step: 1 });
  ok("show: 뒤로 간 장은 그 단계까지 보이고 차트는 움직이지 않는다", P.idx === 1 && P.step === 1 && shown(P) === "10" && playing(P.slides[1]) === 0 && states.length === n0 + 1, { step: P.step, s: shown(P) });
  before = snap(root);
  H.show({ i: 1, step: 1, black: false });
  ok("show 멱등: 뒤로 간 장에서도 두 번째는 변화 없음", snap(root) === before && states.length === n0 + 1);
  H.show({ step: 2 });
  ok("show: 같은 장의 단계 앞으로 — 새로 보인 차트만 움직인다(next 와 같다)", P.idx === 1 && P.step === 2 && shown(P) === "11" && playing(P.slides[1]) === 1, { s: shown(P), p: playing(P.slides[1]) });
  H.show({ i: 99, step: -5 });
  ok("show: 범위 밖 장·단계는 잘라낸다(위)", P.idx === 2 && P.step === 0, { idx: P.idx, step: P.step });
  H.show({ i: -3 });
  H.show({ i: 1, step: 99 });
  ok("show: 범위 밖 단계는 그 장의 단계 수로", P.idx === 1 && P.step === 2, { idx: P.idx, step: P.step });
  H.show({ i: "x", step: null });
  ok("show: 숫자가 아닌 값은 그대로 둔다", P.idx === 1 && P.step === 2);
  const n1 = states.length;
  H.show({ i: 0, black: true });
  ok("show: 장·검은 화면을 함께 바꿔도 onState 는 한 번", P.idx === 0 && P.black && root.classList.contains("pr-black-on") && states.length === n1 + 1 && states[n1].black && states[n1].i === 0, states.length - n1);
  H.show({ black: false });
  ok("show: 검은 화면 끄기(setBlack 과 같은 길)", !P.black && !root.classList.contains("pr-black-on") && states.length === n1 + 2);
  H.stop();
  H.show({ i: 1 });
  ok("show: 발표 밖에서는 아무것도 하지 않는다", !P.on && states.length === n1 + 3);
}

// ---- 8. 끝 콜백 안에서 새 발표 열기(리뷰 [1]): 옛 발표는 끝 on:false 를 받고, 새 발표는 옛 끝 알림을 받지 않으며 이후 알림·audience 표식이 이어진다
for (const via of ["onExit", "onSlide"]) {
  const w = world(), { P, H } = w, recA = [], recB = [];
  const three = () => [slide([]), slide([]), slide([])];
  const openB = () => H.start({ pages: three(), notes: [], index: 0, ratio: "16:9", onExit() {}, audience: true, onState: s => recB.push(s) });
  H.start({ pages: three(), notes: [], index: 0, ratio: "16:9", onState: s => recA.push(s),
    onExit: () => { if (via === "onExit") openB(); }, onSlide: i => { if (via === "onSlide" && i === -1) openB(); } });
  H.next();
  H.stop();
  ok(via + " 안에서 새 발표: 옛 발표는 끝 on:false 를 받는다", recA.length === 3 && recA[2].on === false && recA[2].i === 1, recA);
  ok(via + " 안에서 새 발표: 새 발표는 첫 상태만 받고 옛 끝 알림은 받지 않는다", recB.length === 1 && recB[0].on === true && recB[0].i === 0, recB);
  H.show({ i: 1 });
  ok(via + " 안에서 새 발표: 새 발표의 알림이 이어지고 audience 표식이 남는다", P.on && P.audience && rootOf(w).classList.contains("pr-audience") && !rootOf(w).querySelector(".pr-hud") && recB.length === 2 && recB[1].i === 1, { on: P.on, aud: P.audience, n: recB.length });
  H.stop();
  ok(via + " 안에서 새 발표: 새 발표를 끝내면 그 발표에 on:false, 옛 발표에는 더 없다", recB.length === 3 && recB[2].on === false && recA.length === 3, { a: recA.length, b: recB.length });
}

// ---- 9. 청중 덱의 입력 부품(리뷰 [2]): 덱 사본의 묻기 단추·링크는 포커스 차례에서 빠지고, 누르기·키보드 활성화의 click 이 문서의 위임 처리기
// (ask.js handler)까지 가지 않는다. 실제 WebKit 의 inert·Tab 순서는 미검증(가짜 DOM 은 inert 속성을 다는지만 본다).
{
  const w = world(), { P, H } = w, A = w.win.ItdaAsk, opened = [];
  A.set({ services: ["claude"], mcp: "https://docs.example/mcp", doc_id: "01" });
  w.doc.addEventListener("click", A.handler({ open: u => opened.push(u) })); // 호스트가 문서에 한 번 거는 위임 처리기(거품 단계)
  const asked = () => {
    const p = slide([]), title = p.appendChild(new El("h2"));
    title.id = "intro";
    A.armSections(p);
    p.appendChild(new El("a")).setAttribute("href", "https://example.com/");
    return p;
  };
  // dispatch 는 click 하나를 창 붙잡기 단계 → 문서 거품 단계 차례로 보낸다(앞에서 stopPropagation 하면 멈춘다). detail 0 은 키보드 활성화(Enter·Space)다.
  const dispatch = (t, detail) => { const e = { type: "click", target: t, button: 0, detail, dp: false, sp: false, preventDefault() { this.dp = true; }, stopPropagation() { this.sp = true; } };
    for (const f of [...(w.win.on.click || [])]) { f(e); if (e.sp) return e; }
    for (const f of [...(w.doc.on.click || [])]) { f(e); if (e.sp) return e; }
    return e; };
  const src = [asked(), asked()];
  H.start({ pages: src, notes: [], index: 0, ratio: "16:9", onExit() {} });
  dispatch(P.slides[0].querySelector("button.itda-section-ask"), 1);
  ok("묻기 위임(대조): 발표 사본에서는 새 대화를 열지 않는다", opened.length === 0, opened.length);
  H.stop();
  H.start({ pages: src, notes: [], index: 0, ratio: "16:9", onExit() {}, audience: true });
  const deck = rootOf(w).querySelector(".pr-deck"), btn = P.slides[0].querySelector("button.itda-section-ask"), link = P.slides[0].querySelector("a");
  ok("audience: 덱에 inert 를 단다", "inert" in deck.attrs && deck.inert === true, deck.attrs);
  ok("audience: 덱 사본의 단추·링크는 포커스 차례에서 빠지고 원본은 그대로다", btn.getAttribute("tabindex") === "-1" && link.getAttribute("tabindex") === "-1" && src[0].querySelector("button.itda-section-ask").getAttribute("tabindex") === undefined);
  let e = dispatch(btn, 1);
  ok("audience: 복제 묻기 단추의 위임 클릭은 ask 로 가지 않는다(붙잡기 단계에서 먹는다)", opened.length === 0 && e.dp && e.sp, { n: opened.length, dp: e.dp });
  e = dispatch(btn, 0);
  ok("audience: 키보드 활성화(detail 0 click)도 ask 로 가지 않는다", opened.length === 0 && e.dp && e.sp && P.idx === 0, opened.length);
  e = dispatch(P.slides[0], 1);
  ok("audience: 덱의 여느 누르기도 넘김이 아니고 먹는다", P.idx === 0 && e.dp, P.idx);
  H.stop();
  dispatch(src[0].querySelector("button.itda-section-ask"), 1);
  ok("audience 끝: 발표 밖(원본 단추)의 위임 클릭은 지금처럼 ask 로 간다", opened.length === 1, opened.length);
}

// ---- 10. 펜만 판서(itda-doc#100 — present.js 머리 주석 「펜만 판서」): penOnly 면 판서는 pointerType "pen" 만 받는다. 판서 도구가 켜진 동안 펜이 아닌
// 누르기(손가락·마우스, 그 호환 mousedown·click)는 장을 넘기지 않고 먹고, 도구를 끄면 누르기 = 다음이다. 손가락 밀기는 호스트 몫이라 발표가 판정하지 않고,
// 호스트는 inkHeld() 로 펜 입력 진행을 묻는다. 옵션이 없으면 지금 그대로다. mousedown 은 실제 MouseEvent 꼴(pointerType 없음 — fire)이다.
// swipeBy 는 손가락 하나의 밀기다 — 실제 웹뷰처럼 밀기 뒤에는 mousedown 을 보내지 않는다.
function swipeBy(target, x0, x1, ev) {
  const a = Object.assign({ pointerType: "touch", pointerId: 2, button: 0 }, ev);
  fire(target, "pointerdown", { ...a, buttons: 1, clientX: x0, clientY: 300 });
  for (let k = 1; k <= 4; k++) fire(target, "pointermove", { ...a, buttons: 1, clientX: x0 + (x1 - x0) * k / 4, clientY: 300 });
  fire(target, "pointerup", { ...a, clientX: x1, clientY: 300 });
}
{
  const w = world(), { P, H, I } = w;
  // 대조: 옵션이 없으면 손가락도 그린다
  ok("inkHeld: 발표 밖에서는 거짓", H.inkHeld() === false);
  open(w);
  key(w, "p", "KeyP");
  drag(w, P.slides[0], line(100, 300, 6), { pointerType: "touch", pointerId: 2 });
  ok("penOnly 없음: 손가락 끌기는 지금처럼 획이다", page(w, 0).length === 1 && P.idx === 0 && !rootOf(w).classList.contains("pr-pen-only"), { n: page(w, 0).length, idx: P.idx });
  H.stop();
  // penOnly: 손가락·마우스는 판서가 아니다
  const lasers = [];
  I.relay("pen-only", { ink: () => "", laser: (...a) => lasers.push(a) });
  open(w, { penOnly: true, inkKey: "pen-only" });
  const root = rootOf(w), s0 = () => P.slides[P.idx];
  ok("penOnly: 덮개에 pr-pen-only 가 붙는다", root.classList.contains("pr-pen-only"));
  key(w, "p", "KeyP");
  const touchDraw = drag(w, s0(), line(100, 300, 6), { pointerType: "touch", pointerId: 2 });
  ok("penOnly + 펜 도구: 손가락 끌기는 획을 만들지 않는다", page(w, 0).length === 0 && !w.H.ink().held(), page(w, 0).length);
  ok("penOnly + 펜 도구: 손가락 끌기의 mousedown 은 넘기지 않고 click 을 먹는다", P.idx === 0 && touchDraw, { idx: P.idx, eaten: touchDraw });
  let eaten = tap(w, s0(), { pointerType: "touch", pointerId: 2 });
  ok("penOnly + 펜 도구: 손가락 누르기는 장을 넘기지 않고 click 을 먹는다", P.idx === 0 && eaten && page(w, 0).length === 0, { idx: P.idx, eaten });
  eaten = tap(w, s0(), { pointerType: "mouse" });
  ok("penOnly + 펜 도구: 마우스 누르기도 획이 아니고 넘기지도 않는다", P.idx === 0 && eaten && page(w, 0).length === 0, { idx: P.idx, n: page(w, 0).length });
  eaten = tap(w, s0(), { pointerType: "mouse", button: 2 });
  ok("penOnly + 펜 도구: 오른쪽 누르기도 이전으로 가지 않는다", P.idx === 0, P.idx);
  swipeBy(s0(), 600, 200);
  ok("penOnly: 손가락 밀기는 획이 아니고, 발표가 넘기지도 않는다(밀기는 호스트 몫)", P.idx === 0 && page(w, 0).length === 0 && !H.inkHeld(), { idx: P.idx, n: page(w, 0).length });
  // 도구를 끄면 보통 누르기다 — 오른쪽 가장자리 = 다음
  key(w, "p", "KeyP");
  eaten = tap(w, s0(), { pointerType: "touch", pointerId: 2, clientX: 1200 });
  ok("penOnly + 도구 끔: 손가락 누르기(오른쪽 가장자리)는 다음이다", P.idx === 1 && !eaten, { idx: P.idx, eaten });
  tap(w, s0(), { pointerType: "mouse", clientX: 1200 });
  ok("penOnly + 도구 끔: 마우스 누르기(오른쪽 가장자리)도 다음이다", P.idx === 2, P.idx);
  key(w, "p", "KeyP");
  H.jump(0);
  // 지우개: 손가락은 지우지 않는다
  drag(w, s0(), line(100, 100, 6), { pointerType: "pen", pointerId: 1 });
  ok("penOnly + 펜 도구: 펜 끌기는 획이다", page(w, 0).length === 1, page(w, 0).length);
  key(w, "e", "KeyE");
  fire(s0(), "pointerdown", { pointerType: "touch", pointerId: 2, buttons: 1, clientX: 120, clientY: 100 });
  fire(s0(), "pointermove", { pointerType: "touch", pointerId: 2, buttons: 1, clientX: 140, clientY: 100 });
  fire(s0(), "pointerup", { pointerType: "touch", pointerId: 2, clientX: 140, clientY: 100 });
  ok("penOnly + 지우개: 손가락은 지우지 않는다", page(w, 0).length === 1 && !w.H.ink().drawing(), page(w, 0).length);
  // 레이저: 손가락은 레이저를 움직이지 않는다, 펜은 움직인다
  key(w, "l", "KeyL");
  runTimers(); lasers.length = 0;
  fire(s0(), "pointerdown", { pointerType: "touch", pointerId: 2, buttons: 1, clientX: 300, clientY: 300 });
  fire(s0(), "pointermove", { pointerType: "touch", pointerId: 2, buttons: 1, clientX: 340, clientY: 300 });
  runTimers();
  ok("penOnly + 레이저: 손가락은 레이저 누르기·자리를 만들지 않는다", lasers.length === 0 && !w.H.ink().held(), lasers);
  fire(s0(), "pointerup", { pointerType: "touch", pointerId: 2, clientX: 340, clientY: 300 });
  fire(s0(), "pointermove", { pointerType: "pen", pointerId: 1, buttons: 0, clientX: 300, clientY: 300 });
  runTimers();
  ok("penOnly + 레이저: 펜은 레이저를 움직인다", lasers.length === 1 && lasers[0][0] === 0 && lasers[0][1] === 300, lasers);
  eaten = tap(w, s0(), { pointerType: "mouse" });
  ok("penOnly + 레이저: 마우스 누르기는 넘기지 않는다(레이저가 켜진 동안)", P.idx === 0 && eaten, P.idx);
  eaten = tap(w, s0(), { pointerType: "pen", pointerId: 1, clientX: 1200 });
  ok("penOnly + 레이저: 펜 누르기(오른쪽 가장자리)는 지금처럼 레이저 클릭 — 한 번만 넘긴다", P.idx === 1, P.idx);
  H.jump(0);
  // 펜 필압은 지금처럼 담는다
  key(w, "p", "KeyP");
  drag(w, s0(), line(100, 500, 6), { pointerType: "pen", pointerId: 1, pressure: 0.8 });
  const last = page(w, 0)[page(w, 0).length - 1];
  ok("penOnly: 펜 획은 필압을 담는다", !!last.press && last.press.length === last.pts.length / 2 && last.press.every(v => v === 0.8), last.press);
  // 펜 획 진행 중 손가락: 획이 끊기지 않고 장이 넘어가지 않는다
  const n0 = page(w, 0).length, pen = { pointerType: "pen", pointerId: 1 }, fin = { pointerType: "touch", pointerId: 2 };
  fire(s0(), "pointerdown", { ...pen, buttons: 1, clientX: 100, clientY: 600 });
  fire(s0(), "pointermove", { ...pen, buttons: 1, clientX: 130, clientY: 600 });
  // 실제 순서: 손가락 down → up → (뗀 뒤) 호환 mousedown — pointerType 이 없는 MouseEvent 다 → click
  fire(s0(), "pointerdown", { ...fin, buttons: 1, clientX: 700, clientY: 300 });
  fire(s0(), "pointerup", { ...fin, clientX: 700, clientY: 300 });
  fire(s0(), "mousedown", { buttons: 1, clientX: 700, clientY: 300 });
  const finEaten = clickEaten(w, s0());
  ok("penOnly: 펜 획 중 손가락 누르기는 넘기지 않는다(뒤따르는 click 도 먹는다)", P.idx === 0 && finEaten && w.H.ink().drawing(), { idx: P.idx, eaten: finEaten });
  ok("inkHeld: 펜 획 진행 중에는 참 — 호스트가 이때의 손가락 밀기를 버린다", H.inkHeld() === true);
  fire(s0(), "pointermove", { ...pen, buttons: 1, clientX: 160, clientY: 600 });
  fire(s0(), "pointerup", { ...pen, clientX: 160, clientY: 600 });
  const one = page(w, 0)[page(w, 0).length - 1];
  // 흔들림 보정(SMOOTH)으로 셋째 점은 160 이 아니라 둘째 점과 160 사이다
  ok("penOnly: 펜 획 중 손가락이 닿아도 획은 하나로 이어진다", page(w, 0).length === n0 + 1 && one.pts.length === 6 && one.pts[4] > one.pts[2], { n: page(w, 0).length, pts: one.pts });
  ok("inkHeld: 펜을 떼면 거짓", H.inkHeld() === false);
  // 리뷰 1회차 [1] 순서: 펜 down(+ 호환 mousedown) → 손가락 down → 펜 up → 손가락 up → 손가락 호환 mousedown → click — 장 유지·click 먹음
  fire(s0(), "pointerdown", { ...pen, buttons: 1, clientX: 100, clientY: 650 });
  fire(s0(), "mousedown", { buttons: 1, clientX: 100, clientY: 650 });
  fire(s0(), "pointermove", { ...pen, buttons: 1, clientX: 140, clientY: 650 });
  fire(s0(), "pointerdown", { ...fin, buttons: 1, clientX: 500, clientY: 300 });
  fire(s0(), "pointerup", { ...pen, clientX: 140, clientY: 650 });
  fire(s0(), "pointerup", { ...fin, clientX: 500, clientY: 300 });
  fire(s0(), "mousedown", { buttons: 1, clientX: 500, clientY: 300 });
  eaten = clickEaten(w, s0());
  ok("리뷰 1회차 순서: 펜을 먼저 떼도 겹친 손가락의 호환 mousedown 은 넘기지 않고 click 도 먹는다", P.idx === 0 && eaten, { idx: P.idx, eaten });
  // 리뷰 2회차 [1] 순서: … 손가락 A up 뒤 A 의 호환 mousedown 앞에 다른 손가락 B 가 닿는다 → A 의 호환 mousedown·click — 장 유지·click 먹음
  fire(s0(), "pointerdown", { pointerType: "pen", pointerId: 11, buttons: 1, clientX: 100, clientY: 100 });
  fire(s0(), "mousedown", { buttons: 1, clientX: 100, clientY: 100 });
  fire(s0(), "pointerdown", { pointerType: "touch", pointerId: 22, buttons: 1, clientX: 700, clientY: 300 });
  fire(s0(), "pointerup", { pointerType: "pen", pointerId: 11, clientX: 100, clientY: 100 });
  fire(s0(), "pointerup", { pointerType: "touch", pointerId: 22, clientX: 700, clientY: 300 });
  world.clock += 50;
  fire(s0(), "pointerdown", { pointerType: "touch", pointerId: 33, buttons: 1, clientX: 900, clientY: 400 });
  fire(s0(), "mousedown", { buttons: 1, clientX: 700, clientY: 300 });
  eaten = clickEaten(w, s0());
  ok("리뷰 2회차 순서: 다른 손가락이 끼어도 겹친 손가락의 늦은 호환 mousedown 은 넘기지 않고 click 도 먹는다", P.idx === 0 && eaten, { idx: P.idx, eaten });
  fire(s0(), "pointerup", { pointerType: "touch", pointerId: 33, clientX: 900, clientY: 400 });
  // 시각·자리를 짐작하지 않는다: 오래 지나 다른 자리에 온 mousedown 도 도구가 켜져 있으면 먹는다
  world.clock += 5000;
  const n1 = page(w, 0).length;
  eaten = tap(w, s0(), { pointerType: "touch", pointerId: 4, clientX: 1000, clientY: 50 });
  ok("penOnly + 도구 켜짐: 펜과 겹치지 않은 새 손가락 누르기도 넘기지 않는다(획도 없다)", P.idx === 0 && eaten && page(w, 0).length === n1, { idx: P.idx, eaten });
  // 도구를 끈 직후 누르기는 다음 — 겹친 접촉의 흔적이 남지 않는다
  fire(s0(), "pointerdown", { ...pen, buttons: 1, clientX: 100, clientY: 690 });
  fire(s0(), "pointerdown", { ...fin, buttons: 1, clientX: 500, clientY: 300 });
  fire(s0(), "pointerup", { ...pen, clientX: 100, clientY: 690 });
  fire(s0(), "pointerup", { ...fin, clientX: 500, clientY: 300 });
  key(w, "p", "KeyP");
  fire(s0(), "mousedown", { buttons: 1, clientX: 1200, clientY: 300 });
  eaten = clickEaten(w, s0());
  ok("penOnly + 도구 끈 직후: 누르기(오른쪽 가장자리)는 다음이다", P.idx === 1 && !eaten && !toolOf(w), { idx: P.idx, eaten });
  H.stop();
  ok("inkHeld: 발표가 끝나면 거짓(판서가 떨어진다)", H.inkHeld() === false);
  // 청중 열기에는 판서가 없다 — penOnly 를 받지 않는다
  open(w, { penOnly: true, audience: true });
  ok("penOnly + audience: 받지 않는다(pr-pen-only 없음)", !rootOf(w).classList.contains("pr-pen-only") && !P.penOnly);
  ok("setPenOnly: 청중 열기에는 듣지 않는다(false)", H.setPenOnly(true) === false && !P.penOnly && !rootOf(w).classList.contains("pr-pen-only"));
  H.stop();
}

// ---- 10-2. 발표 중 펜만 판서 바꾸기(present.js 머리 주석 「펜만 판서」 setPenOnly): 발표를 다시 열지 않고 판정·클래스가 바뀌고, 장·판서·도구는 그대로다.
// 진행 중인 획은 바뀌기 전 판정으로 끝까지 가고, 바뀐 판정은 다음 누르기부터다.
{
  const w = world(), { P, H } = w;
  ok("setPenOnly: 발표 밖에서는 듣지 않는다(false)", H.setPenOnly(true) === false && !P.penOnly);
  open(w, { penOnly: true, inkKey: "live-pen" });
  const root = rootOf(w), s0 = () => P.slides[P.idx], fin = { pointerType: "touch", pointerId: 2 }, pen = { pointerType: "pen", pointerId: 1 };
  H.jump(2);
  key(w, "p", "KeyP");
  drag(w, s0(), line(100, 100, 6), fin);
  ok("setPenOnly 앞: 펜만이면 손가락 끌기는 획이 아니다", page(w, 2).length === 0, page(w, 2).length);
  ok("setPenOnly(false): 적용하면 true, 클래스·P.penOnly·판서 판정이 함께 바뀐다",
    H.setPenOnly(false) === true && !P.penOnly && !root.classList.contains("pr-pen-only") && w.H.ink().penOnly() === false && rootOf(w) === root);
  ok("setPenOnly: 장·도구는 그대로다(발표를 다시 열지 않는다)", P.idx === 2 && toolOf(w) === "pen" && P.on);
  const eaten = drag(w, s0(), line(100, 200, 6), fin);
  ok("손가락 모드: 손가락 끌기는 획이고 장이 넘어가지 않는다", page(w, 2).length === 1 && P.idx === 2 && eaten, { n: page(w, 2).length, idx: P.idx });
  // 두 손가락: 첫 손가락이 쥔 동안 둘째 포인터는 획을 만들지 않는다. 그리던 획에 뒤늦게 닿은 둘째 손가락(손바닥 — 획을 시작한 지 PINCH_JOIN_MS 뒤)은
  // 집기가 아니라 첫 획을 끊지도 버리지도 않는다(itda-doc#161 — 함께 닿은 두 손가락의 집기는 present_zoom.cjs 가 본다)
  fire(s0(), "pointerdown", { ...fin, buttons: 1, clientX: 100, clientY: 300 });
  world.clock += 400;
  fire(s0(), "pointerdown", { pointerType: "touch", pointerId: 3, buttons: 1, clientX: 600, clientY: 300 });
  fire(s0(), "pointermove", { pointerType: "touch", pointerId: 3, buttons: 1, clientX: 650, clientY: 300 });
  fire(s0(), "pointermove", { ...fin, buttons: 1, clientX: 140, clientY: 300 });
  fire(s0(), "pointerup", { pointerType: "touch", pointerId: 3, clientX: 650, clientY: 300 });
  fire(s0(), "pointerup", { ...fin, clientX: 140, clientY: 300 });
  ok("손가락 모드: 둘째 손가락은 획을 더 만들지 않는다", page(w, 2).length === 2, page(w, 2).length);
  // 손가락 획 도중 펜만으로 바꿔도 그 획은 떼기까지 이어진다
  fire(s0(), "pointerdown", { ...fin, buttons: 1, clientX: 100, clientY: 400 });
  fire(s0(), "pointermove", { ...fin, buttons: 1, clientX: 140, clientY: 400 });
  H.setPenOnly(true);
  fire(s0(), "pointermove", { ...fin, buttons: 1, clientX: 180, clientY: 400 });
  ok("획 도중 펜만으로: 쥔 손가락 획은 이어진다(inkHeld 참)", H.inkHeld() === true && w.H.ink().drawing());
  fire(s0(), "pointerup", { ...fin, clientX: 180, clientY: 400 });
  const mid = page(w, 2)[page(w, 2).length - 1];
  ok("획 도중 펜만으로: 떼면 한 획으로 확정된다(점 셋)", page(w, 2).length === 3 && mid.pts.length === 6 && H.inkHeld() === false, { n: page(w, 2).length, pts: mid && mid.pts });
  drag(w, s0(), line(100, 500, 6), fin);
  ok("바뀐 뒤 다음 누르기부터 펜만: 손가락 끌기는 획이 아니다", page(w, 2).length === 3, page(w, 2).length);
  // 리뷰 1회차 [1]: 손가락 획 도중 펜만으로 바꾼 뒤 그 떼기를 놓치고 같은 id 로 새 손가락이 닿는다 — 앞 획만 확정하고 새 접촉은 거부한다
  H.setPenOnly(false);
  fire(s0(), "pointerdown", { ...fin, buttons: 1, clientX: 100, clientY: 450 });
  fire(s0(), "pointermove", { ...fin, buttons: 1, clientX: 140, clientY: 450 });
  H.setPenOnly(true);
  fire(s0(), "pointerdown", { ...fin, buttons: 1, clientX: 300, clientY: 450 }); // 떼기(up·cancel·lostpointercapture)를 놓쳤다
  ok("떼기 놓친 같은 id 의 새 손가락 down: 앞 획은 확정되고 새 접촉은 쥐지 않는다", page(w, 2).length === 4 && !H.inkHeld() && !w.H.ink().drawing(), { n: page(w, 2).length, held: H.inkHeld() });
  fire(s0(), "pointermove", { ...fin, buttons: 1, clientX: 340, clientY: 450 });
  fire(s0(), "pointerup", { ...fin, clientX: 340, clientY: 450 });
  ok("떼기 놓친 같은 id 의 새 손가락: 펜만이라 획이 늘지 않는다", page(w, 2).length === 4, page(w, 2).length);
  // 지우개·레이저도 같은 onDown 경계 — 손가락 지우개 도중 펜만으로, 떼기를 놓친 같은 id 의 새 down 은 지우지 않는다
  H.setPenOnly(false);
  key(w, "e", "KeyE");
  fire(s0(), "pointerdown", { ...fin, buttons: 1, clientX: 900, clientY: 900 }); // 획이 없는 자리 — 지우개 누르기만 쥔다
  ok("손가락 지우개 누르기를 쥔다(시험 전제)", H.inkHeld() && w.H.ink().drawing());
  H.setPenOnly(true);
  const nE = page(w, 2).length;
  fire(s0(), "pointerdown", { ...fin, buttons: 1, clientX: 120, clientY: 450 }); // 떼기를 놓친 채 위 획(y 450) 위에 닿는다
  ok("떼기 놓친 같은 id 의 새 손가락 지우개 down: 앞 입력만 정리되고 새 누르기는 쥐지 않는다", !H.inkHeld() && !w.H.ink().drawing(), { held: H.inkHeld() });
  fire(s0(), "pointermove", { ...fin, buttons: 1, clientX: 140, clientY: 450 });
  fire(s0(), "pointerup", { ...fin, clientX: 140, clientY: 450 });
  ok("떼기 놓친 같은 id 의 새 손가락 지우개: 펜만이라 지우지 않는다", page(w, 2).length === nE && nE === 4, { n: page(w, 2).length, nE });
  H.setPenOnly(false);
  key(w, "l", "KeyL");
  fire(s0(), "pointerdown", { ...fin, buttons: 1, clientX: 300, clientY: 300 });
  ok("손가락 레이저 누르기를 쥔다(시험 전제)", H.inkHeld());
  H.setPenOnly(true);
  fire(s0(), "pointerdown", { ...fin, buttons: 1, clientX: 320, clientY: 300 });
  ok("떼기 놓친 같은 id 의 새 손가락 레이저 down: 앞 누르기는 거두고 새 누르기는 쥐지 않는다", !H.inkHeld() && P.idx === 2, { held: H.inkHeld(), idx: P.idx });
  fire(s0(), "pointerup", { ...fin, clientX: 320, clientY: 300 });
  ok("레이저: 그 떼기도 클릭(넘김)이 되지 않는다", P.idx === 2, P.idx);
  key(w, "p", "KeyP");
  ok("펜 도구로 돌아온다(시험 전제)", toolOf(w) === "pen");
  // 다른 id 의 거부된 손가락은 진행 중인 펜 획을 정리하지 않는다(이미 위 「펜 획 중 손가락」 이 보지만, 같은 id 회수 뒤에도 그대로인지)
  fire(s0(), "pointerdown", { ...pen, buttons: 1, clientX: 100, clientY: 650 });
  fire(s0(), "pointermove", { ...pen, buttons: 1, clientX: 140, clientY: 650 });
  fire(s0(), "pointerdown", { ...fin, buttons: 1, clientX: 600, clientY: 650 });
  ok("펜만: 다른 id 의 손가락 down 은 진행 중인 펜 획을 끊지 않는다", H.inkHeld() && w.H.ink().drawing() && page(w, 2).length === 4);
  fire(s0(), "pointerup", { ...fin, clientX: 600, clientY: 650 });
  fire(s0(), "pointermove", { ...pen, buttons: 1, clientX: 180, clientY: 650 });
  fire(s0(), "pointerup", { ...pen, clientX: 180, clientY: 650 });
  const penOne = page(w, 2)[page(w, 2).length - 1];
  ok("펜만: 그 펜 획은 하나로 확정된다", page(w, 2).length === 5 && penOne.pts.length === 6, { n: page(w, 2).length, pts: penOne && penOne.pts });
  // 펜 획 도중 손가락 모드로 바꿔도 그 펜 획은 이어지고, 겹친 손가락은 끼어들지 않는다
  fire(s0(), "pointerdown", { ...pen, buttons: 1, clientX: 100, clientY: 600 });
  fire(s0(), "pointermove", { ...pen, buttons: 1, clientX: 140, clientY: 600 });
  H.setPenOnly(false);
  fire(s0(), "pointerdown", { ...fin, buttons: 1, clientX: 700, clientY: 300 });
  fire(s0(), "pointermove", { ...fin, buttons: 1, clientX: 720, clientY: 300 });
  fire(s0(), "pointerup", { ...fin, clientX: 720, clientY: 300 });
  fire(s0(), "pointermove", { ...pen, buttons: 1, clientX: 180, clientY: 600 });
  fire(s0(), "pointerup", { ...pen, clientX: 180, clientY: 600 });
  const penLine = page(w, 2)[page(w, 2).length - 1];
  ok("펜 획 도중 손가락 모드로: 펜 획은 하나로 이어지고 손가락은 끼어들지 않는다", page(w, 2).length === 6 && penLine.pts.length === 6, { n: page(w, 2).length, pts: penLine && penLine.pts });
  ok("바꾸기를 오가도 장·판서가 남는다", P.idx === 2 && page(w, 2).length === 6);
  H.stop();
  open(w, { inkKey: "live-pen" });
  ok("다음 발표는 setPenOnly 를 물려받지 않는다(start 의 o.penOnly)", !P.penOnly && w.H.ink().penOnly() === false && page(w, 2).length === 6);
  H.stop();
  open(w, { penOnly: true, inkKey: "live-pen" });
  ok("다음 발표가 penOnly 로 열면 펜만이다", P.penOnly && w.H.ink().penOnly() === true);
  H.stop();
  // 보드 발표에는 판서가 없다
  H.startBoard({ page: slide([]), ratio: "16:9", onExit() {} });
  ok("setPenOnly: 보드 발표에는 듣지 않는다(false)", H.setPenOnly(true) === false && !P.penOnly);
  H.stop();
}

// ---- 10-3. 판서 입력의 터치 기본 동작 취소(itda-doc#157 — ink.js onTouchStart): 도구가 켜졌고 쉬는 화면이 아니며 덱 안·BLOCKED 밖에서 시작한 접촉의
// touchstart 를 취소한다. 펜(stylus)은 늘, 손가락은 penOnly 가 거짓일 때만. touchmove 는 시작에서 취소한 접촉만. 리스너는 창(붙잡기 단계)에 있고 stop 에서 뗀다.
// touchEv 는 창의 리스너에 터치 이벤트를 준다(가짜 DOM 은 붙잡기·거품을 가르지 않는다 — 창 리스너만 부른다). 돌려주는 값은 기본 동작이 취소되었는가다.
function touchEv(w, type, changed, ev) {
  const e = Object.assign({ type, cancelable: true, changedTouches: changed, touches: changed, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } }, ev);
  for (const f of [...(w.win.on[type] || [])]) f(e);
  return e.defaultPrevented;
}
// x·y 는 접촉의 clientX·clientY 다 — 레이저 누르기는 같은 접촉의 pointerdown 과 이 좌표·종류로 짝짓는다(ink.js pairTouch).
// pointer 이벤트와 함께 주는 실제 접촉에는 두 이벤트의 좌표를 다 준다. 주지 않으면(undefined) 유한수가 아니라 짝짓지 않는다 — 그 길은 10-5 가 따로 본다
const stylusAt = (target, id, x, y) => ({ target, identifier: id, touchType: "stylus", clientX: x, clientY: y });
const fingerAt = (target, id, x, y) => ({ target, identifier: id, touchType: "direct", clientX: x, clientY: y });
{
  const w = world(), { P, H } = w;
  const TT = ["touchstart", "touchmove", "touchend", "touchcancel"];
  const before = Object.fromEntries(TT.map(t => [t, (w.win.on[t] || []).length]));
  // 가짜 DOM 의 해제가 브라우저처럼 capture 를 보는지(시험 전제) — 다른 capture 로 떼면 남는다
  { const g = new El("div"), f = () => {}; g.addEventListener("touchstart", f, { capture: true, passive: false }); g.removeEventListener("touchstart", f);
    const kept = g.on.touchstart.length === 1; g.removeEventListener("touchstart", f, true);
    ok("터치 취소: 가짜 DOM 은 함수와 capture 가 함께 맞을 때만 뗀다(시험 전제)", kept && g.on.touchstart.length === 0); }
  open(w, { penOnly: true, inkKey: "touch-cancel" });
  const root = rootOf(w), deck = root.querySelector(".pr-deck"), s0 = () => P.slides[P.idx];
  ok("터치 취소: 슬라이드는 덱 안이다(시험 전제)", deck.contains(s0()));
  // 첫 입력 전에 창에 걸린 터치 리스너의 등록 옵션 — 붙잡기 단계, touchstart·touchmove 는 passive 거짓(preventDefault 가 듣는다)
  const added = t => (w.win.on[t] || []).slice(before[t]).map((f, i) => w.win.opt[t][before[t] + i]);
  ok("터치 취소: 첫 입력 전 창에 터치 리스너가 하나씩 걸려 있다", TT.every(t => added(t).length === 1), Object.fromEntries(TT.map(t => [t, added(t).length])));
  ok("터치 취소: touchstart·touchmove 는 capture 참·passive 거짓으로 건다", ["touchstart", "touchmove"].every(t => added(t).every(o => o.capture === true && o.passive === false)), { s: added("touchstart"), m: added("touchmove") });
  ok("터치 취소: touchend·touchcancel 도 capture 참으로 건다", ["touchend", "touchcancel"].every(t => added(t).every(o => o.capture === true)));
  ok("터치 취소: 도구가 꺼져 있으면 펜 touchstart 도 취소하지 않는다", !touchEv(w, "touchstart", [stylusAt(s0(), 1)]));
  touchEv(w, "touchend", [stylusAt(s0(), 1)], { touches: [] });
  key(w, "p", "KeyP");
  // 펜(stylus): 시작·움직임을 취소한다. 떼면 그 접촉의 움직임은 더 취소하지 않는다
  ok("터치 취소: 펜 도구 + 펜 touchstart(덱 위)는 취소한다", touchEv(w, "touchstart", [stylusAt(s0(), 5)]));
  ok("터치 취소: 시작에서 취소한 접촉의 touchmove 는 취소한다", touchEv(w, "touchmove", [stylusAt(s0(), 5)]));
  // penOnly 의 손가락: 펜이 닿아 있는 동안에도 손가락 시작·움직임은 취소하지 않는다(호스트 밀기)
  ok("터치 취소: penOnly 면 손가락 touchstart 는 취소하지 않는다", !touchEv(w, "touchstart", [fingerAt(s0(), 6)], { touches: [stylusAt(s0(), 5), fingerAt(s0(), 6)] }));
  ok("터치 취소: 시작에서 취소하지 않은 접촉(penOnly 손가락)의 touchmove 는 취소하지 않는다", !touchEv(w, "touchmove", [fingerAt(s0(), 6)], { touches: [stylusAt(s0(), 5), fingerAt(s0(), 6)] }));
  ok("터치 취소: 손가락이 끼어든 뒤에도 펜 접촉의 touchmove 는 취소한다", touchEv(w, "touchmove", [stylusAt(s0(), 5)], { touches: [stylusAt(s0(), 5), fingerAt(s0(), 6)] }));
  touchEv(w, "touchend", [fingerAt(s0(), 6)], { touches: [stylusAt(s0(), 5)] });
  touchEv(w, "touchend", [stylusAt(s0(), 5)], { touches: [] });
  ok("터치 취소: 뗀 접촉의 touchmove 는 취소하지 않는다", !touchEv(w, "touchmove", [stylusAt(s0(), 5)]));
  // 취소한 접촉에는 호환 mousedown 이 오지 않는다 — pointer 만으로 획이 된다
  touchEv(w, "touchstart", [stylusAt(s0(), 7, 100, 300)]);
  const pen = { pointerType: "pen", pointerId: 1 };
  fire(s0(), "pointerdown", { ...pen, buttons: 1, clientX: 100, clientY: 300 });
  for (const [x, y] of line(110, 300, 5)) fire(s0(), "pointermove", { ...pen, buttons: 1, clientX: x, clientY: y });
  fire(s0(), "pointerup", { ...pen, clientX: 150, clientY: 300 });
  touchEv(w, "touchend", [stylusAt(s0(), 7, 150, 300)], { touches: [] });
  ok("터치 취소: 취소한 펜 접촉도 pointer 로 획이 된다(mousedown 없이)", page(w, 0).length === 1 && P.idx === 0, { n: page(w, 0).length, idx: P.idx });
  // BLOCKED·덱 밖은 취소하지 않는다
  const copy = s0().appendChild(new El("button")); copy.className = "itda-codecopy";
  // 단추는 실제 크기로 둔다(가짜 DOM 의 기본 사각형은 화면 전체다)
  copy.getBoundingClientRect = () => ({ left: 600, top: 300, right: 632, bottom: 332, width: 32, height: 32 });
  ok("터치 취소: BLOCKED(코드 복사 단추) 위 펜 touchstart 는 취소하지 않는다", !touchEv(w, "touchstart", [stylusAt(copy, 8)]));
  const ov = s0().appendChild(new El("div")); ov.attrs["data-pr-overlay"] = "";
  ok("터치 취소: 겹침 층([data-pr-overlay]) 위 펜 touchstart 는 취소하지 않는다", !touchEv(w, "touchstart", [stylusAt(ov, 9)]));
  ok("터치 취소: 덱 밖 여백(덮개) 위 펜 touchstart 는 취소하지 않는다", !touchEv(w, "touchstart", [stylusAt(root, 10)]));
  const hud = root.querySelector(".pr-hud");
  ok("터치 취소: 아래 줄(HUD) 위 펜 touchstart 는 취소하지 않는다", !!hud && !touchEv(w, "touchstart", [stylusAt(hud, 11)]));
  touchEv(w, "touchend", [stylusAt(copy, 8), stylusAt(ov, 9), stylusAt(root, 10), stylusAt(hud, 11)], { touches: [] });
  // cancelable 거짓이면 아무것도 하지 않는다 — 그 접촉의 움직임도 취소하지 않는다
  ok("터치 취소: cancelable 거짓인 touchstart 는 취소하지 않는다", !touchEv(w, "touchstart", [stylusAt(s0(), 12)], { cancelable: false }));
  ok("터치 취소: cancelable 거짓으로 시작한 접촉의 touchmove 는 취소하지 않는다", !touchEv(w, "touchmove", [stylusAt(s0(), 12)]));
  touchEv(w, "touchend", [stylusAt(s0(), 12)], { touches: [] });
  // 쉬는 화면(검은 화면)에서는 취소하지 않는다
  H.setBlack(true);
  ok("터치 취소: 검은 화면(쉬는 화면)에서는 펜 touchstart 를 취소하지 않는다", !touchEv(w, "touchstart", [stylusAt(s0(), 13)]));
  touchEv(w, "touchend", [stylusAt(s0(), 13)], { touches: [] });
  H.setBlack(false);
  // 손가락 판서(penOnly 거짓)면 손가락도 취소한다
  ok("터치 취소: setPenOnly(false) 뒤 손가락 touchstart 는 취소한다", H.setPenOnly(false) && touchEv(w, "touchstart", [fingerAt(s0(), 14)]));
  ok("터치 취소: 손가락 판서의 손가락 touchmove 도 취소한다", touchEv(w, "touchmove", [fingerAt(s0(), 14)]));
  touchEv(w, "touchend", [fingerAt(s0(), 14)], { touches: [] });
  H.setPenOnly(true);
  // 떼기를 놓친 접촉은 다음 touchstart 의 touches 에 없으면 버린다 — 같은 번호의 손가락 움직임을 취소하지 않는다
  touchEv(w, "touchstart", [stylusAt(s0(), 15)]);
  touchEv(w, "touchstart", [fingerAt(s0(), 16)], { touches: [fingerAt(s0(), 16)] });
  ok("터치 취소: 떼기를 놓친 펜 접촉 번호는 다음 touchstart 에서 버린다", !touchEv(w, "touchmove", [fingerAt(s0(), 15)], { touches: [fingerAt(s0(), 15), fingerAt(s0(), 16)] }));
  touchEv(w, "touchend", [fingerAt(s0(), 16)], { touches: [] });
  // 리뷰 1회차 P2: 떼기를 놓친 펜 번호를 손가락이 곧 다시 쓴다 — 새 시작은 앞 판정을 지우고 다시 판정한다(touches 에 같은 번호가 남아 있어도)
  ok("터치 취소: 펜 20 시작은 취소한다(떼기를 놓친다)", touchEv(w, "touchstart", [stylusAt(s0(), 20)]));
  ok("터치 취소: 같은 번호 20 으로 시작한 penOnly 손가락은 취소하지 않는다", !touchEv(w, "touchstart", [fingerAt(s0(), 20)], { touches: [fingerAt(s0(), 20)] }));
  ok("터치 취소: 번호를 다시 쓴 손가락의 touchmove 는 취소하지 않는다", !touchEv(w, "touchmove", [fingerAt(s0(), 20)], { touches: [fingerAt(s0(), 20)] }));
  touchEv(w, "touchend", [fingerAt(s0(), 20)], { touches: [] });
  // 조기 반환 경로도 같다 — cancelable 거짓인 새 시작, 도구가 꺼진 새 시작은 앞 판정을 남기지 않는다
  touchEv(w, "touchstart", [stylusAt(s0(), 21)]);
  touchEv(w, "touchstart", [stylusAt(s0(), 21)], { cancelable: false });
  ok("터치 취소: cancelable 거짓으로 다시 시작한 같은 번호의 touchmove 는 취소하지 않는다", !touchEv(w, "touchmove", [stylusAt(s0(), 21)]));
  touchEv(w, "touchend", [stylusAt(s0(), 21)], { touches: [] });
  touchEv(w, "touchstart", [stylusAt(s0(), 22)]);
  key(w, "p", "KeyP");
  touchEv(w, "touchstart", [stylusAt(s0(), 22)]);
  ok("터치 취소: 도구를 끈 뒤 다시 시작한 같은 번호의 touchmove 는 취소하지 않는다", !touchEv(w, "touchmove", [stylusAt(s0(), 22)]) && !toolOf(w));
  touchEv(w, "touchend", [stylusAt(s0(), 22)], { touches: [] });
  key(w, "p", "KeyP");
  // 레이저: 취소한 펜 누르기에는 mousedown·click 이 없다 — 떼는 pointerup 의 클릭(ink.js onUp → inkClick)이 가장자리 넘김을 한다
  key(w, "l", "KeyL");
  ok("터치 취소: 레이저 도구의 펜 touchstart 도 취소한다", touchEv(w, "touchstart", [stylusAt(s0(), 17, 1200, 100)]));
  fire(s0(), "pointerdown", { ...pen, buttons: 1, clientX: 1200, clientY: 100 });
  fire(s0(), "pointerup", { ...pen, clientX: 1200, clientY: 100 });
  touchEv(w, "touchend", [stylusAt(s0(), 17, 1200, 100)], { touches: [] });
  ok("터치 취소: 레이저 펜 누르기(오른쪽 가장자리)는 mousedown 없이 다음으로 넘긴다", P.idx === 1, P.idx);
  ok("터치 취소: 짝지은 레이저 펜 누르기(가장자리 넘김) 뒤 root 의 mousedown 없는 click 은 간다(깃발을 세우지 않았다)", !clickEaten(w, root));
  // stop 에서 리스너를 뗀다
  H.stop();
  ok("터치 취소: stop 뒤 창의 터치 리스너는 발표 전과 같다(같은 함수·capture 로 뗀다)", TT.every(t => (w.win.on[t] || []).length === before[t]), Object.fromEntries(TT.map(t => [t, (w.win.on[t] || []).length])));
  const gone = new El("div"); deck.appendChild(gone);
  ok("터치 취소: stop 뒤 펜 touchstart 는 취소하지 않는다", !touchEv(w, "touchstart", [stylusAt(gone, 18)]));
  // 손가락 판서로 연 발표(penOnly 없음)는 처음부터 손가락도 취소한다
  open(w, { inkKey: "touch-cancel-2" });
  key(w, "p", "KeyP");
  ok("터치 취소: penOnly 없이 연 발표의 펜 도구는 손가락 touchstart 를 취소한다", touchEv(w, "touchstart", [fingerAt(P.slides[0], 19)]));
  touchEv(w, "touchend", [fingerAt(P.slides[0], 19)], { touches: [] });
  H.stop();
}

// ---- 10-4. 레이저 누르기의 클릭 억제는 그 누르기 자신의 접촉에만 묶인다(itda-doc#157 리뷰 2회차 — ink.js pairTouch·press.quiet).
// 같은 접촉의 pointerdown 과 touchstart 는 종류(pen ↔ stylus, touch ↔ direct)와 시작 좌표로 짝짓는다. 다른 접촉의 취소는 진행 중인 누르기의 억제를
// 바꾸지 않고, 짝을 못 지은 누르기는 지금처럼 뒤따르는 click 을 먹는다. 가짜 DOM 은 실기의 이벤트 순서를 모사하지 않는다 — 두 순서를 다 준다.
{
  const w = world(), { P, H } = w;
  open(w, { inkKey: "touch-mixed" }); // penOnly 없음 — 손가락 판서 허용
  const root = rootOf(w), s0 = () => P.slides[P.idx];
  const barBtn = root.querySelector(".pr-ink-bar").querySelector("button");
  key(w, "l", "KeyL");
  ok("혼합 접촉: 레이저 도구다(시험 전제)", toolOf(w) === "laser");
  const fp = { pointerType: "touch", pointerId: 3, button: 0 }, pp = { pointerType: "pen", pointerId: 7, button: 0 };
  // 펜 한 번 대고 떼기(덱 위 640,300). first: "touch"(touchstart 먼저)·"pointer"(pointerdown 먼저). 돌려주는 값은 touchstart 를 취소했는가다
  const penTap = (first, others) => {
    const t = stylusAt(s0(), 51, 640, 300), all = [...others, t];
    let c = false;
    if (first === "touch") c = touchEv(w, "touchstart", [t], { touches: all });
    fire(s0(), "pointerdown", { ...pp, buttons: 1, clientX: 640, clientY: 300 });
    if (first !== "touch") c = touchEv(w, "touchstart", [t], { touches: all });
    fire(s0(), "pointerup", { ...pp, clientX: 640, clientY: 300 });
    touchEv(w, "touchend", [t], { touches: others });
    return c;
  };
  // 손가락 레이저 누르기를 덱 밖 무대 여백(root — 취소하지 않는다)에서 20,300 으로 시작해, pen 이면 누른 채 펜을 댔다 떼고, 20px 끌어 뗀다.
  // 손가락의 호환 mousedown 은 pointerup 전에 준다(리뷰 r2 의 순서). 돌려주는 값은 뒤따르는 root click 이 먹혔는가다
  const fingerDrag = pen => {
    const f0 = fingerAt(root, 50, 20, 300), f1 = fingerAt(root, 50, 40, 300);
    const cancelledStart = touchEv(w, "touchstart", [f0]);
    fire(root, "pointerdown", { ...fp, buttons: 1, clientX: 20, clientY: 300 });
    const penCancelled = pen ? penTap(pen, [f0]) : null;
    fire(root, "mousedown", { button: 0, buttons: 1, clientX: 20, clientY: 300 });
    fire(root, "pointermove", { ...fp, buttons: 1, clientX: 40, clientY: 300 });
    touchEv(w, "touchmove", [f1]);
    fire(root, "pointerup", { ...fp, clientX: 40, clientY: 300 });
    touchEv(w, "touchend", [f1], { touches: [] });
    fire(root, "mouseup", { button: 0, clientX: 40, clientY: 300 });
    return { eaten: clickEaten(w, root), cancelledStart, penCancelled };
  };
  const ctl = fingerDrag(null);
  ok("혼합 접촉 대조군: 덱 밖에서 시작한 손가락 레이저 끌기 — 시작은 취소하지 않고 뒤따르는 click 은 먹는다", !ctl.cancelledStart && ctl.eaten && P.idx === 0, { ...ctl, idx: P.idx });
  ok("혼합 접촉 대조군 뒤: 막대 단추의 다음 click 은 간다", !clickEaten(w, barBtn));
  for (const first of ["touch", "pointer"]) {
    const r = fingerDrag(first);
    ok(`혼합 접촉(펜 ${first} 먼저): 손가락 누르기 중 덱 위 펜 접촉은 취소한다`, r.penCancelled === true && !r.cancelledStart, r);
    ok(`혼합 접촉(펜 ${first} 먼저): 다른 접촉(펜)의 취소는 손가락 누르기의 억제를 바꾸지 않는다 — 뒤따르는 click 은 먹는다`, r.eaten && P.idx === 0, { ...r, idx: P.idx });
    ok(`혼합 접촉(펜 ${first} 먼저) 뒤: 막대 단추의 다음 click 은 간다`, !clickEaten(w, barBtn));
  }
  // 거꾸로: 취소한 펜 레이저 누르기 중 덱 밖 여백에 손가락을 댔다 떼도 펜 누르기는 자기 접촉의 판정(quiet) 그대로다
  for (const first of ["touch", "pointer"]) {
    const t = stylusAt(s0(), 52, 400, 300), f = fingerAt(root, 53, 20, 500);
    if (first === "touch") touchEv(w, "touchstart", [t]);
    fire(s0(), "pointerdown", { ...pp, buttons: 1, clientX: 400, clientY: 300 });
    if (first !== "touch") touchEv(w, "touchstart", [t]);
    const fc = touchEv(w, "touchstart", [f], { touches: [t, f] });
    fire(root, "pointerdown", { ...fp, pointerId: 4, buttons: 1, clientX: 20, clientY: 500 });
    fire(root, "pointerup", { ...fp, pointerId: 4, clientX: 20, clientY: 500 });
    touchEv(w, "touchend", [f], { touches: [t] });
    for (const x of [420, 440]) fire(s0(), "pointermove", { ...pp, buttons: 1, clientX: x, clientY: 300 });
    fire(s0(), "pointerup", { ...pp, clientX: 440, clientY: 300 });
    touchEv(w, "touchend", [t], { touches: [] });
    const c1 = clickEaten(w, barBtn);
    ok(`혼합 접촉(펜 레이저 끌기 ${first} 먼저 + 여백 손가락): 막대 단추의 mousedown 없는 click 은 첫 번부터 간다`, !fc && !c1 && P.idx === 0, { fc, c1, idx: P.idx });
  }
  // 손가락 판서의 손가락 레이저(덱 위 — 취소한다)도 자기 접촉과 짝지어 뒤따르는 click 의 깃발을 세우지 않는다
  for (const first of ["touch", "pointer"]) {
    const t = fingerAt(s0(), 54, 400, 300);
    let c = false;
    if (first === "touch") c = touchEv(w, "touchstart", [t]);
    fire(s0(), "pointerdown", { ...fp, buttons: 1, clientX: 400, clientY: 300 });
    if (first !== "touch") c = touchEv(w, "touchstart", [t]);
    for (const x of [420, 440]) fire(s0(), "pointermove", { ...fp, buttons: 1, clientX: x, clientY: 300 });
    fire(s0(), "pointerup", { ...fp, clientX: 440, clientY: 300 });
    touchEv(w, "touchend", [t], { touches: [] });
    const c1 = clickEaten(w, barBtn);
    ok(`손가락 레이저 끌기(덱 위·${first} 먼저): 시작을 취소하고, 막대 단추의 mousedown 없는 click 은 첫 번부터 간다`, c && !c1 && P.idx === 0, { c, c1 });
  }
  // 짝을 못 지으면(좌표가 다르다) 보수적으로 지금처럼 먹는다 — 그 click 하나를 먹은 뒤 다음 click 은 간다
  {
    const t = stylusAt(s0(), 55, 100, 100);
    touchEv(w, "touchstart", [t]);
    fire(s0(), "pointerdown", { ...pp, buttons: 1, clientX: 400, clientY: 300 });
    for (const x of [420, 440]) fire(s0(), "pointermove", { ...pp, buttons: 1, clientX: x, clientY: 300 });
    fire(s0(), "pointerup", { ...pp, clientX: 440, clientY: 300 });
    touchEv(w, "touchend", [t], { touches: [] });
    const c1 = clickEaten(w, barBtn), c2 = clickEaten(w, barBtn);
    ok("짝을 못 지은 펜 레이저 끌기(좌표가 다른 접촉): 뒤따르는 click 하나는 먹고 다음은 간다", c1 && !c2, { c1, c2 });
  }
  // 종류가 다르면 같은 자리여도 짝짓지 않는다(펜 pointerdown ↔ 손가락 접촉)
  {
    const t = fingerAt(s0(), 56, 400, 300);
    touchEv(w, "touchstart", [t]);
    fire(s0(), "pointerdown", { ...pp, buttons: 1, clientX: 400, clientY: 300 });
    for (const x of [420, 440]) fire(s0(), "pointermove", { ...pp, buttons: 1, clientX: x, clientY: 300 });
    fire(s0(), "pointerup", { ...pp, clientX: 440, clientY: 300 });
    touchEv(w, "touchend", [t], { touches: [] });
    const c1 = clickEaten(w, barBtn);
    ok("종류가 다른 접촉(손가락)과는 짝짓지 않는다: 펜 레이저 끌기의 뒤따르는 click 은 먹는다", c1);
    clickEaten(w, barBtn);
  }
  // 마우스 레이저 끌기는 터치와 짝짓지 않는다 — 같은 자리의 취소한 접촉이 있어도 뒤따르는 click 은 먹는다
  {
    const t = stylusAt(s0(), 57, 400, 300);
    touchEv(w, "touchstart", [t]);
    const eaten = drag(w, s0(), line(400, 300, 6));
    touchEv(w, "touchend", [t], { touches: [] });
    ok("마우스 레이저 끌기: 같은 자리의 취소한 펜 접촉이 있어도 뒤따르는 click 은 먹는다", eaten && !clickEaten(w, barBtn) && P.idx === 0, P.idx);
  }
  H.stop();
}

// ---- 10-5. 누르기의 판정은 한 번 정하면 그대로고, 클릭 억제 깃발은 세운 누르기의 것이다(itda-doc#157 리뷰 3회차 — ink.js press.state·present.js eats).
{
  const w = world(), { P, H } = w;
  open(w, { inkKey: "touch-owner" }); // penOnly 없음 — 손가락 판서 허용
  const root = rootOf(w), s0 = () => P.slides[P.idx];
  const barBtn = root.querySelector(".pr-ink-bar").querySelector("button");
  key(w, "l", "KeyL");
  ok("판정 확정: 레이저 도구다(시험 전제)", toolOf(w) === "laser");
  const fA = { pointerType: "touch", pointerId: 3, button: 0 }, fB = { pointerType: "touch", pointerId: 4, button: 0 };
  // r3 P2-1: 손가락 A 를 (400,100)에서 눌러 (440,100)까지 끌어 쥔 채, 손가락 B 를 (400,102)에 댔다 뗀 뒤 A 를 뗀다. 돌려주는 값은 A 의 뒤따르는 root click 이 먹혔는가다.
  // aAt: A 를 누르는 자리(root — 덱 위쪽 여백, 또는 덱 안 슬라이드). first: A 의 "touch"(touchstart 먼저)·"pointer"(pointerdown 먼저). aOpt: A 의 touchstart 덧붙임
  const fingerHold = (aAt, first, withB, aOpt) => {
    const a0 = fingerAt(aAt, 60, 400, 100), a1 = fingerAt(aAt, 60, 440, 100), b = fingerAt(s0(), 61, 400, 102);
    let aCancelled = false, bCancelled = null;
    if (first === "touch") aCancelled = touchEv(w, "touchstart", [a0], aOpt);
    fire(aAt, "pointerdown", { ...fA, buttons: 1, clientX: 400, clientY: 100 });
    if (first !== "touch") aCancelled = touchEv(w, "touchstart", [a0], aOpt);
    fire(aAt, "pointermove", { ...fA, buttons: 1, clientX: 440, clientY: 100 });
    touchEv(w, "touchmove", [a1]);
    if (withB) {
      bCancelled = touchEv(w, "touchstart", [b], { touches: [a1, b] });
      fire(s0(), "pointerdown", { ...fB, buttons: 1, clientX: 400, clientY: 102 });
      fire(s0(), "pointerup", { ...fB, clientX: 400, clientY: 102 });
      touchEv(w, "touchend", [b], { touches: [a1] });
    }
    fire(aAt, "pointerup", { ...fA, clientX: 440, clientY: 100 });
    touchEv(w, "touchend", [a1], { touches: [] });
    return { eaten: clickEaten(w, root), aCancelled, bCancelled, idx: P.idx };
  };
  for (const first of ["touch", "pointer"]) {
    const ctl = fingerHold(root, first, false);
    ok(`r3 P2-1 대조군(A 만·${first} 먼저): 덱 위쪽 여백 손가락 A 끌기는 취소하지 않고 뒤따르는 click 은 먹는다`, !ctl.aCancelled && ctl.eaten && ctl.idx === 0, ctl);
    ok(`r3 P2-1 대조군(${first} 먼저) 뒤: 막대 단추의 다음 click 은 간다`, !clickEaten(w, barBtn));
    const r = fingerHold(root, first, true);
    ok(`r3 P2-1(${first} 먼저): 덱 안 같은 자리 손가락 B 는 취소한다`, !r.aCancelled && r.bCancelled === true, r);
    ok(`r3 P2-1(${first} 먼저): B 의 취소는 A 의 판정을 바꾸지 않는다 — A 의 뒤따르는 click 은 먹는다`, r.eaten && r.idx === 0, r);
    ok(`r3 P2-1(${first} 먼저) 뒤: 막대 단추의 다음 click 은 간다`, !clickEaten(w, barBtn));
  }
  // 덱 안에서 시작했지만 자기 touchstart 가 취소되지 않은(cancelable 거짓) A — 짝지어 "loud" 로 정한 뒤 같은 자리의 B 취소가 덮지 못한다
  for (const first of ["touch", "pointer"]) {
    const r = fingerHold(s0(), first, true, { cancelable: false });
    ok(`판정 확정(덱 안·자기 touchstart 비취소·${first} 먼저): 같은 자리 B 의 취소가 덮지 못한다 — A 의 click 은 먹는다`, !r.aCancelled && r.bCancelled === true && r.eaten, r);
    ok(`판정 확정(${first} 먼저) 뒤: 막대 단추의 다음 click 은 간다`, !clickEaten(w, barBtn));
  }
  // 덱 밖에서 시작한 A 는 자기 touchstart 와 짝을 못 지어도(좌표가 2px 넘게 다르다) 시작 때 "loud" 다 — 같은 자리 B 의 취소와 짝짓지 않는다
  for (const first of ["touch", "pointer"]) {
    const a0 = fingerAt(root, 65, 400, 105), b = fingerAt(s0(), 66, 400, 101);
    if (first === "touch") touchEv(w, "touchstart", [a0]);
    fire(root, "pointerdown", { ...fA, buttons: 1, clientX: 400, clientY: 100 });
    if (first !== "touch") touchEv(w, "touchstart", [a0]);
    fire(root, "pointermove", { ...fA, buttons: 1, clientX: 440, clientY: 100 });
    const bc = touchEv(w, "touchstart", [b], { touches: [a0, b] });
    touchEv(w, "touchend", [b], { touches: [a0] });
    fire(root, "pointerup", { ...fA, clientX: 440, clientY: 100 });
    touchEv(w, "touchend", [a0], { touches: [] });
    const eaten = clickEaten(w, root);
    ok(`판정 확정(덱 밖·자기 짝 없음·${first} 먼저): 시작 때 loud 라 같은 자리 B 의 취소와 짝짓지 않는다 — A 의 click 은 먹는다`, bc && eaten, { bc, eaten });
    ok(`판정 확정(덱 밖·${first} 먼저) 뒤: 막대 단추의 다음 click 은 간다`, !clickEaten(w, barBtn));
  }
  // r3 P2-2: 마우스로 레이저 선을 끌며 단추를 쥔 채 다음 장으로 넘기고(H.jump), 새 장 가운데 빈 곳을 펜으로 한 번 누른 뒤 마우스를 뗀다.
  // 마우스의 root click 은 한 번 먹히고, 그 뒤 독립 단추 click 은 간다. 펜 탭을 생략한 대조군도 같다
  const mouseHeldJump = penTap => {
    H.jump(0);
    const m = { button: 0 };
    fire(s0(), "pointerdown", { ...m, buttons: 1, clientX: 400, clientY: 300 });
    fire(s0(), "mousedown", { ...m, buttons: 1, clientX: 400, clientY: 300 });
    for (const [x, y] of line(410, 300, 5)) fire(s0(), "pointermove", { ...m, buttons: 1, clientX: x, clientY: y });
    H.jump(1);
    let penCancelled = null, pages = 0;
    if (penTap) {
      const t = stylusAt(s0(), 62, 640, 360), pp = { pointerType: "pen", pointerId: 7, button: 0 };
      penCancelled = touchEv(w, "touchstart", [t]);
      fire(s0(), "pointerdown", { ...pp, buttons: 1, clientX: 640, clientY: 360 });
      fire(s0(), "pointerup", { ...pp, clientX: 640, clientY: 360 });
      touchEv(w, "touchend", [t], { touches: [] });
      pages = P.idx;
    }
    fire(s0(), "pointerup", { ...m, clientX: 450, clientY: 300 });
    fire(s0(), "mouseup", { ...m, clientX: 450, clientY: 300 });
    const c1 = clickEaten(w, root), c2 = clickEaten(w, barBtn);
    return { c1, c2, penCancelled, pages, idx: P.idx };
  };
  const ctl2 = mouseHeldJump(false);
  ok("r3 P2-2 대조군(펜 탭 없음): 마우스의 root click 은 먹고 다음 단추 click 은 간다", ctl2.c1 && !ctl2.c2 && ctl2.idx === 1, ctl2);
  const r2 = mouseHeldJump(true);
  ok("r3 P2-2: 새 장 가운데 펜 탭은 취소하고 장을 넘기지 않는다", r2.penCancelled === true && r2.pages === 1, r2);
  ok("r3 P2-2: 펜 탭(깃발을 세우지 않음)은 마우스가 세운 깃발을 내리지 않는다 — 마우스의 root click 은 먹는다", r2.c1 && r2.idx === 1, r2);
  ok("r3 P2-2: 그 click 하나를 먹은 뒤 독립 단추 click 은 간다", !r2.c2, r2);
  // 누른 채 거둔 마우스 누르기의 깃발은 떼기 전에는 남의 click 에 쓰이지 않는다 — 떼기 전 독립 단추 click 은 가고, 뗀 뒤 그 누르기의 click 은 먹는다
  {
    H.jump(0);
    fire(s0(), "pointerdown", { button: 0, buttons: 1, clientX: 400, clientY: 300 });
    fire(s0(), "mousedown", { button: 0, buttons: 1, clientX: 400, clientY: 300 });
    for (const [x, y] of line(410, 300, 5)) fire(s0(), "pointermove", { button: 0, buttons: 1, clientX: x, clientY: y });
    H.jump(1);
    const before = clickEaten(w, barBtn);
    fire(s0(), "pointerup", { button: 0, clientX: 450, clientY: 300 });
    fire(s0(), "mouseup", { button: 0, clientX: 450, clientY: 300 });
    const own = clickEaten(w, root), after = clickEaten(w, barBtn);
    ok("깃발 주인: 쥔 채 거둔 마우스 누르기의 깃발은 떼기 전 독립 click 에 쓰이지 않고, 뗀 뒤 그 click 하나만 먹는다", !before && own && !after, { before, own, after });
  }
  // 쥔 채 거둔 마우스 누르기 중 다른 접촉(막대 단추 위 손가락 탭 — 취소하지 않는다)의 호환 mousedown 은 떼지 않은 마우스의 깃발을 내리지 못한다
  {
    H.jump(0);
    fire(s0(), "pointerdown", { button: 0, buttons: 1, clientX: 400, clientY: 300 });
    fire(s0(), "mousedown", { button: 0, buttons: 1, clientX: 400, clientY: 300 });
    for (const [x, y] of line(410, 300, 5)) fire(s0(), "pointermove", { button: 0, buttons: 1, clientX: x, clientY: y });
    H.jump(1);
    const t = fingerAt(barBtn, 67, 10, 10);
    const tc = touchEv(w, "touchstart", [t]);
    fire(barBtn, "pointerdown", { ...fB, buttons: 1, clientX: 10, clientY: 10 });
    fire(barBtn, "pointerup", { ...fB, clientX: 10, clientY: 10 });
    touchEv(w, "touchend", [t], { touches: [] });
    fire(barBtn, "mousedown", { button: 0, buttons: 1, clientX: 10, clientY: 10 });
    fire(barBtn, "mouseup", { button: 0, clientX: 10, clientY: 10 });
    const tap = clickEaten(w, barBtn);
    fire(s0(), "pointerup", { button: 0, clientX: 450, clientY: 300 });
    fire(s0(), "mouseup", { button: 0, clientX: 450, clientY: 300 });
    const own = clickEaten(w, root), after = clickEaten(w, barBtn);
    ok("깃발 주인: 쥔 마우스 중 막대 단추 손가락 탭 — 탭은 취소하지 않고 그 click 은 가며, 마우스의 깃발은 남아 마우스 click 하나만 먹는다", !tc && !tap && own && !after, { tc, tap, own, after });
  }
  // 뗀 누르기의 깃발은 다음 mousedown 이 내린다(click 이 오지 않은 지난 누르기) — 그 누르기의 click 을 잘못 먹지 않는다
  {
    H.jump(0);
    const t = fingerAt(root, 63, 20, 300);
    touchEv(w, "touchstart", [t]);
    fire(root, "pointerdown", { ...fA, buttons: 1, clientX: 20, clientY: 300 });
    for (const x of [40, 60]) fire(root, "pointermove", { ...fA, buttons: 1, clientX: x, clientY: 300 });
    fire(root, "pointerup", { ...fA, clientX: 60, clientY: 300 });
    touchEv(w, "touchend", [t], { touches: [] });
    fire(barBtn, "mousedown", { button: 0, buttons: 1, clientX: 10, clientY: 10 });
    fire(barBtn, "mouseup", { button: 0, clientX: 10, clientY: 10 });
    ok("깃발 주인: click 이 오지 않은 손가락 레이저 끌기의 깃발은 다음 mousedown 이 내린다 — 막대 단추 click 은 간다", !clickEaten(w, barBtn) && P.idx === 0, P.idx);
  }
  // r3 P3-1: 좌표가 유한수가 아니면 짝짓지 않는다 — (500,300)의 펜 레이저 끌기에 같은 종류의 touchstart 를 좌표 없이 주면 짝을 못 지어
  // 뒤따르는 click 을 먹고(보수적), 좌표를 주면 짝지어 먹지 않는다. 한 축만 빠져도 짝짓지 않는다
  const penDrag = (tx, ty) => {
    const t = stylusAt(s0(), 64, tx, ty), pp = { pointerType: "pen", pointerId: 8, button: 0 };
    const c = touchEv(w, "touchstart", [t]);
    fire(s0(), "pointerdown", { ...pp, buttons: 1, clientX: 500, clientY: 300 });
    for (const x of [520, 540]) fire(s0(), "pointermove", { ...pp, buttons: 1, clientX: x, clientY: 300 });
    fire(s0(), "pointerup", { ...pp, clientX: 540, clientY: 300 });
    touchEv(w, "touchend", [t], { touches: [] });
    const c1 = clickEaten(w, root), c2 = clickEaten(w, barBtn);
    return { c, c1, c2 };
  };
  const noXY = penDrag(undefined, undefined), noY = penDrag(500, undefined), nan = penDrag(NaN, NaN), withXY = penDrag(500, 300);
  ok("r3 P3-1: 좌표 없는 펜 접촉은 취소하지만 짝짓지 않는다 — 뒤따르는 click 하나는 먹고 다음은 간다", noXY.c && noXY.c1 && !noXY.c2, noXY);
  ok("r3 P3-1: 한 축(y)만 빠져도 짝짓지 않는다", noY.c && noY.c1 && !noY.c2, noY);
  ok("r3 P3-1: NaN 좌표도 짝짓지 않는다", nan.c && nan.c1 && !nan.c2, nan);
  ok("r3 P3-1 대조군: 같은 좌표(500,300)를 주면 짝지어 뒤따르는 click 의 깃발을 세우지 않는다", withXY.c && !withXY.c1 && !withXY.c2, withXY);
  H.stop();
}

// ---- 11. 장 넘김 전환(itda-doc#99 — present.css .t-*·present.js TRANSITIONS·OUT_MS): 가짜 DOM 은 CSS 를 그리지 않으므로 보이는 장을
// 클래스로 본다(present.css: pr-cur·pr-out 이면 보인다). 어느 전환이든 넘긴 직후에는 지금 장(pr-cur 하나) + 바로 앞 장(pr-out) 둘 이하,
// 정리 타이머 뒤에는 지금 장 하나다 — 겹쳐 남은 장·빈 화면이 없다. 움직임 길이(지연 포함 ≤ OUT_MS)는 present_test.go 가 CSS 글로 본다.
{
  const vis = P => P.slides.map((s, i) => (s.classList.contains("pr-cur") || s.classList.contains("pr-out") ? i : -1)).filter(i => i >= 0).join(",");
  const cls = (P, i) => ["pr-cur", "pr-in", "pr-out", "pr-back"].filter(c => P.slides[i].classList.contains(c)).join(" ");
  const curOk = P => P.slides.filter(s => s.classList.contains("pr-cur")).length === 1 && P.slides[P.idx].classList.contains("pr-cur") && !P.slides[P.idx].classList.contains("pr-out");
  const pages = () => [slide([]), slide([stepped(1), stepped(2)], 2), slide([]), slide([])];
  for (const t of ["fade", "slide", "zoom", "push", "cover"]) {
    const w = world(), { P, H } = w;
    runTimers();
    H.start({ pages: pages(), notes: [], index: 0, ratio: "16:9", onExit() {}, transition: t });
    const root = rootOf(w);
    ok(t + ": 덮개에 t-" + t + " 이 붙는다", root.classList.contains("t-" + t) && P.transition === t, root.className);
    // 앞으로
    H.next();
    ok(t + " 앞으로: 새 장 pr-cur pr-in, 옛 장 pr-out(pr-back 없음)", cls(P, 1) === "pr-cur pr-in" && cls(P, 0) === "pr-out" && vis(P) === "0,1" && curOk(P), { a: cls(P, 0), b: cls(P, 1) });
    runTimers();
    ok(t + " 앞으로: 정리 뒤 지금 장만 보인다", vis(P) === "1" && curOk(P), vis(P));
    // 단계 넘김: 같은 장 안에서는 다른 장을 건드리지 않는다
    H.next(); H.next();
    ok(t + " 단계: 같은 장의 단계 넘김은 나가는 장을 만들지 않는다", P.idx === 1 && P.step === 2 && vis(P) === "1" && cls(P, 1) === "pr-cur pr-in", { v: vis(P), c: cls(P, 1) });
    H.prev();
    ok(t + " 단계: 같은 장의 단계 거두기도", P.idx === 1 && P.step === 1 && vis(P) === "1", vis(P));
    // 뒤로: 단계를 다 거두고 앞 장으로
    H.prev(); H.prev();
    ok(t + " 뒤로: 새 장 pr-cur pr-in pr-back, 옛 장 pr-out pr-back", P.idx === 0 && cls(P, 0) === "pr-cur pr-in pr-back" && cls(P, 1) === "pr-out pr-back" && vis(P) === "0,1" && curOk(P), { a: cls(P, 0), b: cls(P, 1) });
    runTimers();
    ok(t + " 뒤로: 정리 뒤 지금 장만", vis(P) === "0" && curOk(P), vis(P));
    // 빠른 연달아 넘김: 정리 타이머가 돌기 전에 세 번 넘기고 한 번 돌아온다
    H.jump(1); H.jump(2); H.jump(3);
    ok(t + " 연달아 앞으로: 보이는 장은 지금·바로 앞 둘뿐", vis(P) === "2,3" && cls(P, 3) === "pr-cur pr-in" && cls(P, 2) === "pr-out" && curOk(P), { v: vis(P) });
    H.prev();
    ok(t + " 연달아 되돌아옴: 나가던 장이 다시 지금 장(pr-out 이 떨어진다)", P.idx === 2 && vis(P) === "2,3" && cls(P, 2) === "pr-cur pr-in pr-back" && cls(P, 3) === "pr-out pr-back" && curOk(P), { c2: cls(P, 2), c3: cls(P, 3) });
    runTimers();
    ok(t + " 연달아: 앞 넘김의 정리 타이머가 지금 장을 숨기지 않는다", vis(P) === "2" && curOk(P), vis(P));
    // 장마다 정리 타이머 하나: A→B 뒤 B→A→B 로 다시 나가는 A 의 움직임을 첫 넘김의 타이머가 끊지 않는다
    H.jump(0); runTimers();
    H.jump(1);
    const first = [...world.timers.keys()];
    H.jump(0); H.jump(1);
    for (const id of first) { const f = world.timers.get(id); if (f) { world.timers.delete(id); f(); } }
    ok(t + " 다시 나가는 장: 지난 넘김의 정리 타이머는 지워져 지금 나가는 움직임을 끊지 않는다", cls(P, 0) === "pr-out" && vis(P) === "0,1", { c0: cls(P, 0) });
    runTimers();
    ok(t + " 다시 나가는 장: 새 타이머 뒤에는 숨는다", vis(P) === "1" && curOk(P), vis(P));
    // 검은 화면 동안 넘기고 걷기
    H.setBlack(true);
    H.next(); H.next(); H.next();
    ok(t + " 검은 화면 동안 넘김: 보이는 장은 둘 이하", P.black && vis(P).split(",").length <= 2 && curOk(P), vis(P));
    H.setBlack(false);
    runTimers();
    ok(t + " 검은 화면 걷기: 지금 장 하나만", !P.black && vis(P) === String(P.idx) && curOk(P), { v: vis(P), idx: P.idx });
    H.stop();
    // 청중 열기의 show 덮어쓰기: 같은 전환 클래스, 같은 정리 길
    const a = world();
    runTimers();
    a.H.start({ pages: pages(), notes: [], index: 0, ratio: "16:9", onExit() {}, transition: t, audience: true, onState() {} });
    ok(t + " 청중: 같은 전환 클래스", rootOf(a).classList.contains("t-" + t));
    a.H.show({ i: 3 }); a.H.show({ i: 1, step: 2 }); a.H.show({ i: 2 });
    ok(t + " 청중 show 연달아: 보이는 장은 둘 이하, 지금 장 하나", a.P.idx === 2 && vis(a.P) === "1,2" && curOk(a.P), vis(a.P));
    a.H.show({ i: 2, black: true }); a.H.show({ black: false });
    runTimers();
    ok(t + " 청중 검은 화면 들고 남: 지금 장 하나만", vis(a.P) === "2" && curOk(a.P), vis(a.P));
    a.H.stop();
  }
  // 동작 줄이기·모르는 값·없는 값은 none
  {
    const w = world(), { P, H } = w;
    w.win.matchMedia = q => ({ matches: /prefers-reduced-motion: reduce/.test(q) });
    open(w, { transition: "push" });
    ok("동작 줄이기: push 를 넘겨도 t-none", P.transition === "none" && rootOf(w).classList.contains("t-none") && !rootOf(w).classList.contains("t-push"), rootOf(w).className);
    H.stop();
    w.win.matchMedia = () => ({ matches: false });
    // 발표 중에 동작 줄이기를 켠 뒤 넘김(리뷰 1회차 [1]): present.js 는 시작 때만 읽어 루트의 t-* 와 나가는 장(pr-out)이 남는다.
    // 화면은 present.css 동작 줄이기 규칙(pr-out 숨김 — present_test.go 가 글로 본다)을 얹어 본다: 보이는 장 = pr-cur 이고 pr-out 아닌 것.
    // 그 화면이 none 과 같게 지금 장 하나여야 한다 — cover 뒤로·push 앞으로·청중 show 를 포함해 다섯 전환 모두
    const visReduce = P => P.slides.map((s, i) => (s.classList.contains("pr-cur") && !s.classList.contains("pr-out") ? i : -1)).filter(i => i >= 0).join(",");
    for (const t of ["fade", "slide", "zoom", "push", "cover"]) {
      for (const aud of [false, true]) {
        w.win.matchMedia = () => ({ matches: false });
        runTimers();
        H.start({ pages: [slide([]), slide([]), slide([])], notes: [], index: 1, ratio: "16:9", onExit() {}, transition: t, audience: aud, onState() {} });
        const c = rootOf(w).classList.contains("t-" + t);
        w.win.matchMedia = q => ({ matches: /prefers-reduced-motion: reduce/.test(q) });
        if (aud) H.show({ i: 0 }); else H.prev();
        const back = visReduce(P), backOut = P.slides[1].classList.contains("pr-out") && P.slides[1].classList.contains("pr-back");
        if (aud) H.show({ i: 1 }); else H.next();
        const fwd = visReduce(P);
        ok(t + (aud ? " 청중 show" : "") + ": 발표 중 동작 줄이기 뒤 뒤로·앞으로 넘김도 지금 장 하나만(나가는 장은 CSS 가 숨긴다)",
          c && backOut && back === "0" && fwd === "1" && P.idx === 1, { c, backOut, back, fwd });
        H.stop();
      }
    }
    w.win.matchMedia = () => ({ matches: false });
    for (const v of ["flip", "zoom pr-dock", "", undefined, 3]) {
      open(w, { transition: v });
      const c = rootOf(w).className;
      ok("모르는 전환 " + JSON.stringify(v) + ": t-none 이고 다른 클래스가 새지 않는다", P.transition === "none" && rootOf(w).classList.contains("t-none") && !rootOf(w).classList.contains("pr-dock") && !/t-(?!none)/.test(c), c);
      H.stop();
    }
  }
}

// ---- 11. 전환 중 판서 입력(itda-doc#105 — present.js settleTransition): 펜·형광펜·지우개·레이저 누름이 오면 진행 중인 전환을 곧바로 끝낸 뒤
// 좌표를 잰다. 가짜 DOM 의 getBoundingClientRect 는 고정값이라, 덱 상자를 재는 순간에 아직 움직이는 장(pr-in·pr-out)이 있었는가를 적어 본다.
// 실제 WebKit 의 화면 좌표 비교는 저장소 밖 탐침이 했다(시험에 넣지 않는다 — 외부 런타임).
{
  const w = world(), { P, H } = w;
  const moving = () => P.slides.filter(s => ["pr-in", "pr-out", "pr-back"].some(c => s.classList.contains(c))).length;
  const visible = () => P.slides.map((s, i) => (s.classList.contains("pr-cur") || s.classList.contains("pr-out") ? i : -1)).filter(i => i >= 0).join(",");
  // spy 는 덱 상자를 잴 때(toDesign) 움직이는 장의 수를 적는다
  function spy(deck) { const seen = []; deck.getBoundingClientRect = () => { seen.push(moving()); return { left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720 }; }; return seen; }
  // outIds 는 넘김(go) 동안 새로 걸린 타이머다 — 나가는 장 정리 타이머가 들어 있다
  function step(fn) { const before = new Set(world.timers.keys()); fn(); return [...world.timers.keys()].filter(k => !before.has(k)); }
  const pen = { pointerType: "pen", pointerId: 1 };
  for (const t of ["push", "cover", "zoom", "slide", "fade"]) {
    for (const [tk, tool] of [["p", "펜"], ["h", "형광펜"], ["e", "지우개"], ["l", "레이저"]]) {
      for (const dir of [1, -1]) {
        runTimers();
        const { deck } = open(w, { transition: t, index: dir > 0 ? 0 : 1, inkKey: "tr-" + t });
        key(w, tk, tk === "p" ? "KeyP" : tk === "h" ? "KeyH" : tk === "e" ? "KeyE" : "KeyL");
        const outIds = step(() => { if (dir > 0) H.next(); else H.prev(); });
        const was = moving(), out = P.slides[dir > 0 ? 0 : 1], cur = P.slides[P.idx];
        const seen = spy(deck);
        // cover 뒤로는 나가는 장이 위 층이다 — 그 장 위를 눌러도 같다
        const target = t === "cover" && dir < 0 ? out : cur;
        fire(target, "pointerdown", { ...pen, buttons: 1, clientX: 320, clientY: 300 });
        fire(target, "pointermove", { ...pen, buttons: 1, clientX: 360, clientY: 300 });
        const name = t + (dir > 0 ? " 앞으로" : " 뒤로") + " + " + tool + ": 전환 중 펜 누름";
        ok(name + " — 움직이는 장 클래스가 정리되고 지금 장 하나만 보인다", was === 2 && moving() === 0 && visible() === String(P.idx) && cur.classList.contains("pr-cur"), { was, now: moving(), vis: visible() });
        ok(name + " — 덱 상자를 재기 전에 전환이 끝났다", (tk === "l" || seen.length > 0) && seen.every(n => n === 0), seen);
        ok(name + " — 나가는 장 정리 타이머가 지워졌다", outIds.length > 0 && outIds.some(id => !world.timers.has(id)), { outIds, left: outIds.filter(id => world.timers.has(id)) });
        fire(target, "pointerup", { ...pen, clientX: 360, clientY: 300 });
        if (tk === "p") {
          const s = page(w, P.idx)[0];
          ok(name + " — 획 첫 점은 덱 기준 좌표다", !!s && s.pts[0] === Math.round(320 / P.scale * 10) / 10, s && s.pts);
        }
        // 뒤늦은 타이머가 돌아도 장을 건드리지 않는다
        const snap = P.slides.map(s => s.className).join("|");
        runTimers();
        ok(name + " — 뒤늦은 타이머가 장을 건드리지 않는다", P.slides.map(s => s.className).join("|") === snap && visible() === String(P.idx), { snap, now: P.slides.map(s => s.className) });
        H.stop();
      }
    }
  }
  // penOnly 의 펜 아닌 입력·도구 끔은 판서가 아니다 — 전환을 끊지 않는다
  for (const [label, o, tk, ev] of [["penOnly + 펜 도구: 손가락 누름", { penOnly: true }, "p", { pointerType: "touch", pointerId: 2 }],
    ["도구 끔: 펜 누름", {}, "", pen]]) {
    runTimers();
    open(w, Object.assign({ transition: "push", inkKey: "tr-none" }, o));
    if (tk) key(w, tk, "KeyP");
    H.next();
    fire(P.slides[1], "pointerdown", { ...ev, buttons: 1, clientX: 320, clientY: 300 });
    ok(label + "은 전환을 끊지 않는다", P.slides[1].classList.contains("pr-in") && P.slides[0].classList.contains("pr-out"), P.slides.map(s => s.className));
    fire(P.slides[1], "pointerup", { ...ev, clientX: 320, clientY: 300 });
    H.stop();
  }
  // 청중 열기에는 판서가 없다 — 전환은 그대로다
  runTimers();
  H.start({ pages: [slide([]), slide([]), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {}, transition: "push", audience: true, onState() {} });
  H.show({ i: 1 });
  fire(P.slides[1], "pointerdown", { ...pen, buttons: 1, clientX: 320, clientY: 300 });
  ok("청중 열기: 판서가 없고 펜 누름이 전환을 끊지 않는다", H.ink() === null && P.slides[1].classList.contains("pr-in") && P.slides[0].classList.contains("pr-out"), P.slides.map(s => s.className));
  H.stop();
}

// ---- 12. 판서 받아 그리기(itda-doc#108 — ink.js view·present.js 머리 주석 「판서 받기」): relay 묶음·레이저를 받아 다른 표면의 장 위에
// 발표자와 같은 층·경로로 그린다. 그리기는 rAF 에 모아 한 번이다. 가짜 DOM 은 그리지 않으므로 층·경로 속성·canvas 명령을 본다(실제 그림은 저장소 밖 탐침).
const runRaf = w => { const r = w.raf.splice(0); r.forEach(g => g()); return r.length; };
// tipAlpha 는 그려진 끝 빛(방사 그라디언트 채우기)의 알파 배율이다 — 가운데 색 알파 / 0.95(inkshape LASER_TIP). 끝 빛이 없으면 0.
const tipAlpha = ps => { const f = ps.find(p => p.op === "fill" && p.color && p.color.radial); return f ? +(+/([\d.]+)\)$/.exec(f.color.stops[0][1])[1] / 0.95).toFixed(4) : 0; };
const layerKids = (pg, cls) => { const l = pg.kids.find(k => k.classList.contains(cls)); return l ? l.kids : []; };
// inkOf 는 장의 끝난 획 SVG 를 [층, d, fill, stroke, 굵기] 로 적는다 — 두 표면의 모양을 견준다.
const inkOf = pg => ["ink-hl", "ink-pen"].flatMap(c => layerKids(pg, c).map(p => [c, p.attrs.d, p.attrs.fill, p.attrs.stroke || "", p.attrs["stroke-width"] || ""].join(" ")));
const liveOf = pg => pg.kids.find(k => k.classList.contains("ink-live"));
const spotOf = pg => pg.kids.find(k => k.classList.contains("ink-laser-page"));
const B = (k, ops) => JSON.stringify({ k, ops });
const inkKids = pg => pg.kids.filter(k => /(^| )ink-/.test(k.className)).length;
{
  const w = world(), { I } = w, pages = [slide([]), slide([]), slide([])];
  let cur = 0, black = false;
  const v = I.view();
  const at = { slides: () => pages, size: [1280, 720], scale: () => 2, idx: () => cur, paused: () => black };
  // 붙이기 전에 온 연산은 모델에 남는다
  v.apply(B("reset", [["s", 0, 1, "pen", 0, 1, [10, 10, 50, 10, 90, 30], 0, 1]]));
  ok("view: 붙이기 전에는 층을 만들지 않고 모델에 남긴다", inkKids(pages[0]) === 0 && v.ids(0).join() === "1" && w.raf.length === 0, inkKids(pages[0]));
  v.mount(at);
  runRaf(w);
  const s1 = { tool: "pen", color: 0, width: 1, pts: [10, 10, 50, 10, 90, 30], press: null };
  ok("view: 붙이면 받아 둔 획을 그 장 .ink-pen 에 발표자와 같은 경로로 그린다", inkOf(pages[0]).join() === "ink-pen " + I.pathOf(s1) + " none #e5342b 5", inkOf(pages[0]));
  // 진행 중인 획: 묶음 여러 개 → 프레임 한 번
  v.apply(B("", [["b", 0, 2, "pen", 4, 0, 0], ["a", 2, [100, 100, 110, 100]]]));
  v.apply(B("", [["a", 2, [120, 104]]]));
  v.apply(B("", [["a", 2, [130, 110]]]));
  ok("view: 묶음이 여럿 와도 프레임 요청은 하나다", w.raf.length === 1, w.raf.length);
  const live0 = liveOf(pages[0]);
  ok("view: 프레임 전에는 진행 중 획을 그리지 않는다", !live0, !!live0);
  runRaf(w);
  const live = liveOf(pages[0]), s2 = { tool: "pen", color: 4, width: 0, pts: [100, 100, 110, 100, 120, 104, 130, 110], press: null };
  ok("view: 진행 중 획은 그 장의 .ink-live canvas 에 발표자 pathOf 경로로 그린다", live && live.ctx.paints.length === 1 && live.ctx.paints[0].d === I.pathOf(s2) && live.ctx.paints[0].color === "#1f6fe0" && live.ctx.paints[0].width === 2.5, live && live.ctx.paints);
  ok("view: canvas 뒷버퍼는 설계×배율×dpr 이다", live.width === 1280 * 2 * 2 && live.height === 720 * 2 * 2, [live.width, live.height]);
  ok("view: 진행 중 획은 SVG 에 아직 없다", inkOf(pages[0]).length === 1, inkOf(pages[0]).length);
  // 같은 id 의 b 가 다시 와도 획을 새로 만들지 않는다(a 는 순서·한 번 전달을 전제한다 — 다시 온 a 는 겹친다, 머리 주석 「전달 계약」)
  ok("view: 같은 b 가 다시 와도 획이 늘지 않는다", v.apply(B("", [["b", 0, 2, "pen", 4, 0, 0]])) === true && v.ids(0).join() === "1,2", v.ids(0));
  runRaf(w);
  ok("view: 다시 온 b 는 진행 중 획을 비우지 않는다", live.ctx.paints.length === 1 && live.ctx.paints[0].d === I.pathOf(s2), live.ctx.paints);
  v.apply(B("", [["e", 2]]));
  ok("view: 끝(e)도 프레임에 그린다", inkOf(pages[0]).length === 1);
  runRaf(w);
  ok("view: 끝난 획은 같은 프레임에 SVG 로 옮기고 canvas 를 지운다", inkOf(pages[0]).length === 2 && inkOf(pages[0])[1] === "ink-pen " + I.pathOf(s2) + " none #1f6fe0 2.5" && live.ctx.paints.length === 0, { svg: inkOf(pages[0]), live: live.ctx.paints });
  v.apply(B("", [["e", 2], ["b", 0, 1, "hl", 2, 0, 0]]));
  runRaf(w);
  ok("view: 끝난 획의 e·b 가 다시 와도 겹쳐 그리지 않는다", inkOf(pages[0]).length === 2 && v.ids(0).join() === "1,2", { svg: inkOf(pages[0]), ids: v.ids(0) });
  // 형광펜: 층·혼합 클래스, 어두운 바탕
  w.win.getComputedStyle = e => ({ backgroundColor: e === pages[1] ? "rgb(5, 20, 31)" : "rgb(255, 255, 255)", width: "0px", height: "0px" });
  v.apply(B("", [["b", 1, 3, "hl", 2, 1, 0], ["a", 3, [200, 200, 260, 200]]]));
  runRaf(w);
  const live1 = liveOf(pages[1]);
  ok("view: 진행 중 형광펜은 canvas 가 그 장으로 옮겨 ink-live-hl·어두운 바탕 ink-dark 를 단다", live1 === live && live.className === "ink-live ink-live-hl ink-dark" && !liveOf(pages[0]), live.className);
  v.apply(B("", [["a", 3, [300, 210]], ["e", 3]]));
  runRaf(w);
  const hl1 = pages[1].kids.find(k => k.classList.contains("ink-hl"));
  ok("view: 끝난 형광펜은 .ink-hl 층(어두운 바탕이면 ink-dark)이다", hl1 && hl1.className === "ink-hl ink-dark" && inkOf(pages[1]).length === 1 && inkOf(pages[1])[0].startsWith("ink-hl "), { cls: hl1 && hl1.className, svg: inkOf(pages[1]) });
  ok("view: 밝은 바탕의 형광펜 층은 ink-dark 가 없다", pages[0].kids.find(k => k.classList.contains("ink-hl")).className === "ink-hl");
  // 필압 획
  v.apply(B("", [["b", 0, 4, "pen", 6, 1, 1], ["a", 4, [400, 400, 420, 410], [0.3, 0.8]], ["e", 4]]));
  runRaf(w);
  const s4 = { tool: "pen", color: 6, width: 1, pts: [400, 400, 420, 410], press: [0.3, 0.8] };
  ok("view: 필압 획은 채운 조각 경로다(발표자와 같다)", inkOf(pages[0])[2] === "ink-pen " + I.pathOf(s4) + " #111111 none ", inkOf(pages[0])[2]);
  // 삭제·복구·장 지우기
  v.apply(B("", [["d", 0, [2]]]));
  runRaf(w);
  ok("view: d 는 그 장 목록에서 뺀다", v.ids(0).join() === "1,4" && inkOf(pages[0]).length === 2, v.ids(0));
  v.apply(B("", [["r", 0, [1, 2, 4]]]));
  runRaf(w);
  ok("view: r 은 지운 획을 id 로 되살려 그 차례로 그린다", v.ids(0).join() === "1,2,4" && inkOf(pages[0])[1] === "ink-pen " + I.pathOf(s2) + " none #1f6fe0 2.5", inkOf(pages[0]));
  ok("view: r 은 겹친 id·다른 장의 id 를 뺀다(신호 없음)", v.apply(B("", [["r", 0, [1, 2, 4, 4, 3]]])) === true && v.ids(0).join() === "1,2,4", v.ids(0));
  v.apply(B("clear", [["c", 0]]));
  v.apply(B("clear", [["c", 0]]));
  runRaf(w);
  ok("view: c 는 그 장만 비운다(두 번 와도 같다)", v.ids(0).length === 0 && inkOf(pages[0]).length === 0 && inkOf(pages[1]).length === 1);
  v.apply(B("", [["r", 0, [1, 2, 4]]]));
  runRaf(w);
  ok("view: 전부 지우기 뒤 r(되돌리기)로 다시 보인다", inkOf(pages[0]).length === 3);
  // 그리다 취소(진행 중 획의 d)는 버린다 — 뒤의 a 는 버린다
  v.apply(B("", [["b", 0, 5, "pen", 0, 0, 0], ["a", 5, [1, 1, 30, 30]]]));
  runRaf(w);
  ok("view: 진행 중 획의 d(취소)는 신호 없이 받는다", v.apply(B("", [["d", 0, [5]]])) === true);
  runRaf(w);
  ok("view: 진행 중 획의 d(취소)는 canvas 에서 지우고 모델에서 버린다", v.ids(0).join() === "1,2,4" && live.ctx.paints.length === 0 && inkOf(pages[0]).length === 3 && v.held().live === 0, { ids: v.ids(0), live: live.ctx.paints });
  // 틀린 연산·묶음
  ok("view: 읽지 못하는 묶음은 거짓", v.apply("{") === false && v.apply({ k: "" }) === false && v.apply(B("", [])) === true);
  v.apply(B("", [["b", 0, 6, "pen", "red", 0, 0], ["b", 0, 7, "pen", 0, 9, 0], ["b", -1, 8, "pen", 0, 0, 0], ["b", 0, 9, "brush", 0, 0, 0], ["s", 0, 10, "pen", 0, 0, [-5, 1], 0, 1],
    ["s", 0, 11, "pen", 0, 0, [1, 2, 3], 0, 1], ["s", 0, 12, "pen", 0, 0, [1, 2, 3, 4], [0.5], 1], ["x", 0], "b", null]));
  ok("view: 틀린 색·굵기·장·도구·좌표·필압의 연산은 버린다", v.ids(0).join() === "1,2,4", v.ids(0));
  // 없는 장: 모델에만 남고 그 장이 생기면 그린다
  v.apply(B("", [["s", 5, 20, "pen", 0, 0, [5, 5, 9, 9], 0, 1]]));
  runRaf(w);
  ok("view: 덱에 없는 장의 판서는 모델에만 남는다", v.ids(5).join() === "20" && !pages[0].kids.some(k => k.attrs.d), v.ids(5));
  // 레이저
  v.laser(0, 300, 200, false);
  runRaf(w);
  const sp = spotOf(pages[0]);
  // itda-doc#158: 끝은 진한 원 두 겹이 아니라 방사 그라디언트 빛 하나(반지름 12 화면 px 를 배율로 나눈 값)다
  const tipOk = p => p.op === "fill" && p.color && p.color.radial && p.color.radial[5] === 6 && p.color.stops.length === 4 && p.color.stops[3][1].endsWith(", 0)");
  ok("view: 레이저는 지금 장의 .ink-laser-page canvas 에 끝 빛(방사 그라디언트 채우기 하나)을 그린다", sp && sp.ctx.paints.length === 1 && tipOk(sp.ctx.paints[0]), sp && sp.ctx.paints);
  const LAYERS = w.win.ItdaInkShape.LASER_LAYERS, tailOf = ps => ps.filter(p => p.op === "stroke");
  // 선 거짓(누르지 않은 움직임)은 자취를 남기지 않는다 — 끝 빛만 옮긴다
  v.laser(0, 310, 205, false);
  runRaf(w);
  ok("view: 선 거짓 점은 꼬리로 쌓지 않고 끝 빛만 그린다", v.held().trail === 0 && sp.ctx.paints.length === 1 && tipOk(sp.ctx.paints[0]) && sp.ctx.paints[0].color.radial[0] === 310, sp.ctx.paints);
  v.laser(0, 320, 210, true);
  v.laser(0, 330, 212, true);
  runRaf(w);
  // 꼬리는 층(바깥 빛·몸·심) 마다 stroke 하나 — 굵기는 화면 px 를 배율(2)로 나눈 값이다. 앞 선 거짓 점(310)과 잇지 않고 선 점부터 새 획이다
  ok("view: 선 참 점이 이어지면 꼬리를 층마다 한 번씩(굵기 = 화면 px / 배율) 그린다", tailOf(sp.ctx.paints).every(p => p.path[0][1] === 320) && tailOf(sp.ctx.paints).map(p => p.width).join() === LAYERS.map(l => l[0] / 2).join() && tailOf(sp.ctx.paints).every(p => p.cap === "round"), sp.ctx.paints);
  cur = 1; v.wake(); runRaf(w);
  ok("view: 청중 화면이 다른 장이면 레이저를 지운다", sp.ctx.paints.length === 0, sp.ctx.paints);
  cur = 0; black = true; v.wake(); runRaf(w);
  ok("view: 쉬는 화면(검은 화면)이면 레이저를 지운다", sp.ctx.paints.length === 0);
  // itda-doc#158 5차: 레이저 없음(i = -1)을 받으면 끝 빛은 곧바로 지우지 않고 그 자리에서 LASER_TIP_FADE(300ms) 동안 옅어진다
  const c0 = world.clock;
  black = false; v.laser(-1, 0, 0, false); runRaf(w);
  ok("view: 레이저 없음을 받은 순간 끝 빛은 그대로 그 자리에 있다(옅어지기 시작)", tipAlpha(sp.ctx.paints) === 1 && sp.ctx.paints.find(p => p.op === "fill").color.radial[0] === 330, sp.ctx.paints);
  world.clock += 150; runRaf(w);
  ok("view: 받은 뒤 150ms 면 끝 빛 알파가 절반이다", Math.abs(tipAlpha(sp.ctx.paints) - 0.5) < 1e-3, sp.ctx.paints);
  world.clock += 160; runRaf(w);
  ok("view: 꺼진 레이저(i = -1)는 LASER_TIP_FADE 뒤 점을 그리지 않는다", !sp.ctx.paints.some(p => p.op === "fill"), sp.ctx.paints);
  v.laser(0, 50, 50, false); runRaf(w);
  ok("view: 꺼진 뒤 다시 오면 끝 빛이 곧바로 다 보인다", tipAlpha(sp.ctx.paints) === 1, sp.ctx.paints);
  v.laser(-1, 0, 0, false); world.clock += 400; runRaf(w);
  world.clock = c0;
  // reset: 전체를 바꿔 그린다 — 진행 중 획도 이어 받는다
  v.apply(B("reset", [["s", 2, 30, "pen", 1, 2, [10, 10, 20, 20], 0, 1], ["s", 0, 31, "hl", 3, 0, [5, 5, 15, 5], 0, 0]]));
  runRaf(w);
  ok("view: reset 은 앞의 판서를 모두 버리고 새 상태로 그린다", v.ids(0).join() === "31" && v.ids(1).length === 0 && v.ids(5).length === 0 && inkOf(pages[0]).length === 0 && inkOf(pages[1]).length === 0 && inkOf(pages[2]).length === 1, { a: inkOf(pages[0]), b: inkOf(pages[1]), c: inkOf(pages[2]) });
  ok("view: reset 의 진행 중 획(끝남 0)은 canvas 로 그린다", liveOf(pages[0]) === live && live.ctx.paints.length === 1 && live.className === "ink-live ink-live-hl", { cls: live.className, p: live.ctx.paints });
  v.apply(B("", [["a", 31, [25, 5]], ["e", 31]]));
  runRaf(w);
  ok("view: reset 뒤 이어 온 a·e 로 그 획을 마친다", inkOf(pages[0]).length === 1 && inkOf(pages[0])[0] === "ink-hl " + I.pathOf({ tool: "hl", color: 3, width: 0, pts: [5, 5, 15, 5, 25, 5], press: null }) + " none #2fa84f 14", inkOf(pages[0]));
  // 끝난 획이 그 장 목록의 맨 끝이 아니면(reset 이 진행 중 획 뒤에 끝난 획을 실었다) 그 장을 다시 맞춰 차례를 지킨다
  v.apply(B("reset", [["s", 0, 50, "pen", 0, 0, [1, 1, 9, 9], 0, 0], ["s", 0, 51, "pen", 1, 0, [2, 2, 8, 8], 0, 1]]));
  runRaf(w);
  v.apply(B("", [["e", 50]]));
  runRaf(w);
  ok("view: 맨 끝이 아닌 획이 끝나면 목록 차례로 다시 그린다", inkOf(pages[0]).map(x => x.match(/#\w+/)[0]).join() === "#e5342b,#f28c1e", inkOf(pages[0]));
  // 배율이 바뀌면(resize) canvas 뒷버퍼를 맞춘다
  let k2 = 2;
  v.mount(Object.assign({}, at, { scale: () => k2 }));
  v.apply(B("", [["b", 0, 52, "pen", 0, 0, 0], ["a", 52, [3, 3, 30, 3]]]));
  runRaf(w);
  k2 = 3; v.resize();
  ok("view: resize 는 진행 중 canvas 를 새 배율로 다시 맞춘다", live.width === 1280 * 3 * 2 && live.ctx.paints.length === 1, [live.width, live.ctx.paints.length]);
  v.apply(B("", [["e", 52]]));
  runRaf(w);
  // 떼기·다시 붙이기
  v.unmount();
  ok("view: 떼면 층·canvas 를 장에서 뗀다", pages.every(p => inkKids(p) === 0), pages.map(inkKids));
  v.apply(B("", [["s", 1, 40, "pen", 0, 0, [1, 1, 2, 2], 0, 1]]));
  ok("view: 뗀 동안에는 프레임을 요청하지 않는다", w.raf.length === 0, w.raf.length);
  v.mount(at);
  runRaf(w);
  ok("view: 다시 붙이면 모든 장을 다시 그린다", inkOf(pages[0]).length === 3 && inkOf(pages[1]).length === 1 && inkOf(pages[2]).length === 0, pages.map(p => inkOf(p).length));
  v.reset();
  runRaf(w);
  ok("view: reset() 은 모두 비운다", pages.every(p => inkOf(p).length === 0) && v.ids(0).length === 0);
}
// itda-doc#158 레이저 빛줄기(inkshape.js paintLaser — 발표자 drawLaser·청중 drawSpot 이 함께 쓴다): 이음매 점·각진 선 없이 한 경로의 곡선으로 잇는다
{
  const w = world(), S = w.win.ItdaInkShape, LAYERS = S.LASER_LAYERS.length, LINE = S.LASER_LINE, HOLD = S.LASER_HOLD;
  // paint 는 발표자·청중처럼 laserKeep 을 거친 점을 그린다
  const paint = (pts, tip, now, unit) => { const c = ctx2d(); S.paintLaser(c, S.laserKeep(pts, now), tip, now, unit === undefined ? 1 : unit); return c.paints; };
  const strokes = ps => ps.filter(p => p.op === "stroke");
  const qs = p => p.path.filter(c => c[0] === "quadraticCurveTo").length;
  const alpha = p => +/([\d.]+)\)$/.exec(p.color)[1];
  const layerA = (f, k) => +(S.LASER_LAYERS[k][2] * f).toFixed(4);
  // 빠르게 원을 그린 끈 선 한 획: 점 200 개(간격 수십 px), 5ms 마다 — 첫 점과 끝 점의 나이 차가 1 초 가까이 된다
  const circle = [];
  for (let j = 0; j < 200; j++) circle.push({ x: 640 + 300 * Math.cos(j / 5), y: 360 + 300 * Math.sin(j / 5), t: j * 5, brk: j === 0 });
  const end = 995, ps = strokes(paint(circle, null, end + 500));
  ok("레이저 빛줄기: 한 획은 점 200 개여도 층마다 stroke 하나다", ps.length === LAYERS && ps.every(p => p.path.filter(c => c[0] === "moveTo").length === 1), ps.length);
  ok("레이저 빛줄기: 점 사이를 중점 이차 곡선(quadraticCurveTo)으로 잇는다", ps.every(p => qs(p) === 198), ps.map(p => p.path.length));
  ok("레이저 빛줄기: 끝·꺾임은 둥글게(획마다 경로 하나라 겹쳐도 알파가 쌓이지 않는다)", ps.every(p => p.cap === "round" && p.join === "round"));
  // 첫 점은 수명(1.5초)보다 오래됐어도 획이 살아 있으면 빠지지 않는다 — 꼬리 끝에서 깎지 않는다
  ok("레이저 빛줄기: 획 안 점은 나이로 빠지지 않는다", S.laserKeep(circle, end + 500).length === 200 && ps.every(p => p.path[0].slice(1).join() === circle[0].x + "," + circle[0].y), ps[0] && ps[0].path[0]);
  // hold(끈 선 1초) 동안은 층 알파 그대로, 그 뒤 fade(0.5초) 동안 획 전체가 같은 알파로 줄어든다
  const at = d => strokes(paint(circle, null, end + d));
  const holdOk = [0, 500, HOLD - 1].every(d => at(d).every((p, k) => alpha(p) === layerA(1, k)));
  const mid = at(HOLD + (LINE - HOLD) / 2);
  ok("레이저 빛줄기: hold 동안 알파가 일정하다(층 알파 그대로)", holdOk, at(HOLD - 1).map(alpha));
  ok("레이저 빛줄기: fade 동안 획 전체가 같은 알파로 줄어든다(모양은 그대로)", mid.length === LAYERS && mid.every((p, k) => alpha(p) === layerA(0.5, k) && qs(p) === 198), mid.map(alpha));
  ok("레이저 빛줄기: fade 가 끝나면 그 획은 그리지 않고 점을 버린다", at(LINE).length === 0 && S.laserKeep(circle, end + LINE).length === 0);
  // 두 획(누르기 둘): 앞 획(끝 0ms)과 뒤 획(brk, 끝 600ms)은 각자 나이로 옅어진다
  const two = [[0, 0, 0, true], [10, 0, 0], [20, 0, 0], [100, 100, 600, true], [110, 100, 600], [120, 100, 600]].map(([x, y, t, brk]) => ({ x, y, t, brk: !!brk }));
  const t1 = strokes(paint(two, null, 1200)), t2 = strokes(paint(two, null, 1700));
  const fadeAt = age => age < HOLD ? 1 : 1 - (age - HOLD) / (LINE - HOLD);
  ok("레이저 빛줄기: 두 획은 각자 나이로 옅어진다", t1.length === 2 * LAYERS && t1.slice(0, LAYERS).every((p, k) => alpha(p) === layerA(fadeAt(1200), k)) && t1.slice(LAYERS).every((p, k) => alpha(p) === layerA(1, k))
    && t2.length === LAYERS && t2.every((p, k) => alpha(p) === layerA(fadeAt(1100), k) && p.path[0][1] === 100), { t1: t1.map(alpha), t2: t2.map(alpha) });
  ok("레이저 빛줄기: 끊김(brk) 앞뒤는 잇지 않는다", t1[0].path.every(c => c[c.length - 2] <= 20) && t1[LAYERS].path[0].slice(1).join() === "100,100", [t1[0].path, t1[LAYERS].path]);
  // 쉬지 않고 그어도 획은 끝없이 길어지지 않는다 — 마지막 점보다 LASER_SPAN 넘게 오래된 점만 버린다
  const long = [];
  for (let j = 0; j < 2000; j++) long.push({ x: j % 500, y: 10, t: j * 5, brk: j === 0 });
  const kept = S.laserKeep(long, 9995);
  ok("레이저 빛줄기: 한 획의 점은 마지막 점보다 8초 넘게 오래된 것만 버린다", kept.length === (S.LASER_SPAN / 5) + 1 && kept[0].t === 9995 - S.LASER_SPAN && kept[0].brk === true, kept.length);
  // 끝은 부드러운 빛 하나, 굵기·반지름은 unit(화면 px 의 canvas 길이)을 따른다
  const half = paint(circle.slice(-3), { x: 5, y: 5 }, end, 0.5);
  ok("레이저 빛줄기: unit 을 굵기·끝 빛 반지름에 곱한다", strokes(half).map(p => p.width).join() === S.LASER_LAYERS.map(l => l[0] * 0.5).join() && half[half.length - 1].op === "fill" && half[half.length - 1].color.radial[5] === 6, half);
  w.raf.length = 0;
}
// present.js 청중 열기: inkView 를 덱에 붙이고, 장 넘김·검은 화면·닫기·다시 열기를 따른다
{
  const w = world(), { P, H } = w;
  const v = H.inkView();
  ok("청중: inkView 는 하나다(발표 밖에서도 받는다)", v && H.inkView() === v && v.mounted() === false);
  v.apply(B("reset", [["s", 0, 1, "pen", 0, 1, [10, 10, 50, 50], 0, 1], ["s", 1, 2, "hl", 2, 1, [10, 10, 90, 10], 0, 1]]));
  H.start({ pages: [slide([]), slide([]), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {}, audience: true, onState() {} });
  runRaf(w);
  ok("청중: 열기 전에 받은 판서를 덱의 장에 그린다", v.mounted() && inkOf(P.slides[0]).length === 1 && inkOf(P.slides[1]).length === 1 && H.ink() === null, [inkOf(P.slides[0]), inkOf(P.slides[1])]);
  v.laser(1, 100, 100, false);
  runRaf(w);
  ok("청중: 레이저의 장이 지금 장이 아니면 그리지 않는다", !spotOf(P.slides[1]) && !spotOf(P.slides[0]));
  H.show({ i: 1 });
  runRaf(w);
  ok("청중: 그 장으로 넘기면(show) 레이저가 보인다", spotOf(P.slides[1]) && spotOf(P.slides[1]).ctx.paints.filter(p => p.op === "fill").length === 1);
  ok("청중: 넘긴 장의 판서는 그 장에 남는다", inkOf(P.slides[0]).length === 1 && inkOf(P.slides[1]).length === 1);
  H.show({ black: true });
  runRaf(w);
  ok("청중: 검은 화면이면 레이저를 지운다", spotOf(P.slides[1]).ctx.paints.length === 0);
  H.show({ black: false, i: 0 });
  v.apply(B("", [["b", 0, 3, "pen", 0, 0, 0], ["a", 3, [200, 200, 210, 220]]]));
  runRaf(w);
  ok("청중: 진행 중 획을 그 장 canvas 에 그린다", liveOf(P.slides[0]) && liveOf(P.slides[0]).ctx.paints.length === 1);
  const stage = rootOf(w).querySelector(".pr-stage");
  stage.clientWidth = 2560; stage.clientHeight = 1440;
  for (const f of w.win.on.resize || []) f();
  ok("청중: 창 크기가 바뀌면(fit) canvas 뒷버퍼를 새 배율에 맞춘다", P.scale === 2 && liveOf(P.slides[0]).width === 1280 * 2 * 2, [P.scale, liveOf(P.slides[0]).width]);
  const old = P.slides.slice();
  H.stop();
  ok("청중: 닫으면 층을 떼고 모델은 남긴다", !v.mounted() && old.every(s => !s.kids.some(k => /ink-/.test(k.className))) && v.ids(0).join() === "1,3");
  v.apply(B("", [["e", 3]]));
  H.start({ pages: [slide([]), slide([]), slide([])], notes: [], index: 1, ratio: "16:9", onExit() {}, audience: true, onState() {} });
  runRaf(w);
  ok("청중: 다시 열면 닫은 동안 끝난 획까지 그린다", inkOf(P.slides[0]).length === 2 && inkOf(P.slides[1]).length === 1, inkOf(P.slides[0]));
  H.stop();
  open(w);
  runRaf(w);
  ok("청중: 발표자 열기에는 inkView 를 붙이지 않는다(받은 판서를 발표자 장에 그리지 않는다)", !v.mounted() && P.slides.every(s => inkOf(s).length === 0));
  H.stop();
}
// 받는 경계(itda-doc#108 1회차 리뷰 [1]·[2]·[4]·[5]): 큰 묶음·상한·지운 획 예산·레이저 꼬리. 상한에 닿으면 조용히 버리지 않고 apply 가 "reset" 을 돌려준다.
{
  const w = world(), { I } = w;
  const pts = n => { const a = new Array(n * 2); for (let j = 0; j < n; j++) { a[2 * j] = j % 1000; a[2 * j + 1] = Math.floor(j / 1000) % 700; } return a; };
  const mountOn = (v, pg) => { v.mount({ slides: () => [pg], size: [1280, 720], scale: () => 1, idx: () => 0, paused: () => false }); v.flush(); };
  // [1] 상한 안의 큰 a(20만 점)·필압 a 는 예외 없이 받는다
  {
    const v = I.view(), pg = slide([]);
    let r, err = null;
    try { r = v.apply({ k: "", ops: [["b", 0, 1, "pen", 0, 0, 0], ["a", 1, pts(I.LIMIT.points)], ["e", 1]] }); } catch (e) { err = String(e); }
    mountOn(v, pg);
    ok("경계[1]: 20만 점 a 는 예외 없이 받고 뒤의 e·그리기까지 간다", err === null && r === true && v.held().points === I.LIMIT.points && inkOf(pg).length === 1, { err, r, held: v.held() });
    const press = new Array(1000).fill(0.5);
    let r2;
    err = null;
    try { r2 = v.apply({ k: "", ops: [["b", 0, 2, "pen", 0, 0, 1], ["a", 2, pts(1000), press], ["e", 2]] }); } catch (e) { err = String(e); }
    ok("경계[1]: 필압 a 도 펼치기 없이 붙인다", err === null && r2 === true && v.ids(0).join() === "1,2" && v.held().points === I.LIMIT.points + 1000, { err, r2, ids: v.ids(0) });
  }
  {
    const v = I.view();
    v.apply(B("", [["s", 0, 1, "pen", 0, 0, [1, 1], 0, 1]]));
    // 입력 예산(2회차 리뷰 [2]): 연산 수 + 연산 안 배열 원소 수 합계 하나(LIMIT.points×4 = 80만)
    const r = v.apply({ k: "", ops: [["s", 0, 2, "pen", 0, 0, [2, 2], 0, 1], ["b", 0, 3, "pen", 0, 0, 0], ["a", 3, pts(I.LIMIT.points * 2)]] });
    ok("예산: 원소 합계가 예산을 넘으면 그 묶음을 하나도 적용하지 않고 \"reset\"", r === "reset" && v.ids(0).join() === "1" && v.needsReset(), { r, ids: v.ids(0) });
    ok("예산: 다시 맞춤 전까지는 다음 묶음도 \"reset\"", v.apply(B("", [["c", 0]])) === "reset");
    ok("예산: reset 묶음을 받으면 신호가 풀린다", v.apply(B("reset", [["s", 0, 9, "pen", 0, 0, [3, 3], 0, 1]])) === true && !v.needsReset() && v.ids(0).join() === "9");
    const many = Array.from({ length: 270000 }, () => ["c", 0]);
    ok("예산: 작은 연산도 연산 수가 예산에 들어간다", v.apply({ k: "", ops: many }) === "reset" && v.ids(0).join() === "9");
    v.apply(B("reset", [["s", 0, 1, "pen", 0, 0, [1, 1], 0, 1]]));
    const ids1M = new Array(1000000).fill(1);
    ok("예산: 100만 id 의 r 은 모델을 바꾸기 전에 \"reset\"", v.apply({ k: "", ops: [["c", 0], ["r", 0, ids1M]] }) === "reset" && v.ids(0).join() === "1", v.ids(0));
    v.apply(B("reset", [["s", 0, 1, "pen", 0, 0, [1, 1], 0, 1]]));
    ok("예산: 100만 id 의 d 도 같다(서로 다른 id)", v.apply({ k: "", ops: [["d", 0, Array.from({ length: 1000000 }, (_, i) => i)]] }) === "reset" && v.ids(0).join() === "1");
    v.apply(B("reset", [["s", 0, 1, "pen", 0, 0, [1, 1], 0, 1]]));
    ok("예산: 칸이 아주 많은 연산도 같다", v.apply({ k: "", ops: [new Array(900000).fill(0)] }) === "reset");
    v.apply(B("reset", [["s", 0, 1, "pen", 0, 0, [1, 1], 0, 1]]));
    const huge = JSON.stringify({ k: "", ops: [["c", 0]] }) + " ".repeat(8 << 20);
    ok("예산: 글자 수 상한(8Mi)을 넘는 문자열은 읽기 전에 \"reset\"", v.apply(huge) === "reset" && v.ids(0).join() === "1");
    // 발표자 상태 전체(2천 획·20만 점·필압)를 담은 reset 은 예산 안이다
    const full = [];
    for (let i = 0; i < I.LIMIT.strokes; i++) full.push(["s", 0, i + 1, "pen", 0, 0, pts(100), new Array(100).fill(0.5), 1]);
    const fullJ = JSON.stringify({ k: "reset", ops: full });
    ok("예산: 발표자 상한 꽉 찬 reset(필압 포함)은 받는다", fullJ.length <= 8 << 20 && v.apply(fullJ) === true && v.ids(0).length === I.LIMIT.strokes && v.held().points === I.LIMIT.points, { len: fullJ.length, held: v.held() });
  }
  // [2] 점 없는 b·빈 획·보관 획 수 상한
  {
    const v = I.view();
    const r = v.apply({ k: "", ops: Array.from({ length: 20000 }, (_, i) => ["b", 0, i, "pen", 0, 0, 0]) });
    ok("경계[2]: 진행 중 획은 상한(4)까지만 받고 넘으면 \"reset\"", r === "reset" && v.held().live === 4 && v.ids(0).length === 4, { r, held: v.held() });
    v.apply(B("reset", []));
    let all = true;
    for (let i = 0; i < 3000; i++) all = v.apply(B("", [["b", 0, 100 + i, "pen", 0, 0, 0], ["e", 100 + i]])) === true && all;
    ok("경계[2]: 점 없이 끝난 획(b·e)은 e 에서 버려 쌓이지 않는다", all && v.held().strokes === 0 && v.ids(0).length === 0, v.held());
    const sOps = from => Array.from({ length: 2001 }, (_, i) => ["s", 0, from + i, "pen", 0, 0, [1, 1], 0, 1]);
    const r1 = v.apply({ k: "", ops: sOps(10000) }), r2 = v.apply({ k: "", ops: sOps(20000) });
    ok("경계[2]: 보관 획 수는 상한(4천)을 넘지 않고, 넘치면 \"reset\"", r1 === true && r2 === "reset" && v.held().strokes === I.LIMIT.strokes * 2, { r1, r2, held: v.held() });
    v.apply(B("reset", []));
    const rs = v.apply({ k: "reset", ops: Array.from({ length: 5 }, (_, i) => ["s", 0, i, "pen", 0, 0, [1, 1], 0, 0]) });
    ok("경계[2]: s 의 진행 중 획도 같은 상한이다", rs === "reset" && v.held().live === 4, { rs, held: v.held() });
  }
  // [4] 그리기·지우기를 되풀이해도 새 획이 보인다 — 지운 획을 오래된 것부터 버려 자리를 만든다. 버린 획을 r 이 가리키면 "reset"
  {
    const v = I.view(), pg = slide([]), rets = [];
    for (let i = 1; i <= 4; i++) {
      rets.push(v.apply(B("", [["b", 0, i, "pen", 0, 0, 0]])));
      for (let j = 0; j < 20; j++) rets.push(v.apply({ k: "", ops: [["a", i, pts(10000)]] }));
      rets.push(v.apply(B("clear", [["e", i], ["c", 0]])));
    }
    const r = v.apply(B("", [["b", 0, 5, "pen", 0, 0, 0], ["a", 5, [10, 10, 20, 20]], ["e", 5]]));
    mountOn(v, pg);
    ok("경계[4]: 20만 점 그리기·지우기 네 번 뒤에도 새 획을 받고 보인다", rets.every(x => x === true) && r === true && v.ids(0).join() === "5" && inkOf(pg).length === 1 && v.held().points <= I.LIMIT.points * 2, { bad: rets.filter(x => x !== true).length, r, held: v.held(), svg: inkOf(pg).length });
    ok("경계[4]: 남은 지운 획은 r 로 되살아난다", v.apply(B("", [["r", 0, [4, 5]]])) === true && v.ids(0).join() === "4,5");
    ok("경계[4]: 버린 지운 획을 r 이 가리키면 \"reset\"(남는 획만 그린다)", v.apply(B("", [["r", 0, [1, 4, 5]]])) === "reset" && v.ids(0).join() === "4,5", v.ids(0));
    ok("경계[4]: 모르는 id 의 a·e 도 \"reset\"", (v.apply(B("reset", [])), v.apply(B("", [["a", 77, [1, 1]]])) === "reset") && (v.apply(B("reset", [])), v.apply(B("", [["e", 77]])) === "reset"));
    v.apply(B("reset", []));
    // 지운 획이 없는데 보관 점이 모자라면(목록에 남은 획만으로 넘친다) 그 a 를 버리고 "reset"
    v.apply(B("", [["s", 0, 1, "pen", 0, 0, pts(150000), 0, 1]]));
    v.apply(B("", [["s", 0, 2, "pen", 0, 0, pts(150000), 0, 1]]));
    const rr = v.apply(B("", [["b", 0, 3, "pen", 0, 0, 0], ["a", 3, pts(150000)]]));
    ok("경계[4]: 지울 획이 없어 모자라면 그 a 를 버리고 \"reset\"", rr === "reset" && v.held().points === 300000, { rr, held: v.held() });
  }
  // [5] 레이저 꼬리: 받을 때 만료·개수 상한, 붙지 않은 동안은 마지막 위치만, reset·떼기가 꼬리를 비운다
  {
    const v = I.view(), pg = slide([]);
    for (let i = 0; i < 1000; i++) { world.clock += 10; v.laser(0, i % 500, 10, true); }
    ok("경계[5]: 붙지 않은 동안은 꼬리를 쌓지 않는다", v.held().trail === 0, v.held());
    v.mount({ slides: () => [pg], size: [1280, 720], scale: () => 1, idx: () => 0, paused: () => false });
    for (let i = 0; i < 10; i++) { world.clock += 10; v.laser(0, i, 10, true); }
    v.laser(-1, 0, 0, false);
    world.clock += 1600;
    v.laser(0, 300, 10, true);
    ok("경계[5]: 붙은 동안도 받을 때 다 사라진 획을 뺀다(획 1.5초 — itda-doc#158 laserKeep)", v.held().trail === 1, v.held());
    v.laser(-1, 0, 0, false);
    world.clock += 2000;
    for (let i = 0; i < 200; i++) { world.clock += 10; v.laser(0, i, 20, true); }
    ok("경계[5]: 이어지는 획(2초)은 수명(1.5초)보다 오래된 점도 빼지 않는다", v.held().trail === 200, v.held());
    for (let i = 0; i < 50; i++) v.laser(0, 400 + i, 30, false);
    ok("경계[5]: 선 거짓 점(누르지 않은 움직임)은 꼬리로 쌓지 않는다(itda-doc#158)", v.held().trail === 200, v.held());
    for (let i = 0; i < 1000; i++) { world.clock += 10; v.laser(0, i % 500, 10, true); }
    ok("경계[5]: 쉬지 않고 오는 한 획도 개수 상한(240)을 넘지 않는다", v.held().trail === 240, v.held());
    for (let i = 0; i < 1000; i++) v.laser(0, i % 500, 10, true);
    ok("경계[5]: 같은 순간에 많이 와도 개수 상한(240)을 넘지 않는다", v.held().trail === 240, v.held());
    v.reset();
    ok("경계[5]: reset() 은 꼬리를 비운다", v.held().trail === 0);
    v.laser(0, 1, 1, true);
    v.unmount();
    ok("경계[5]: 떼면 꼬리를 비운다", v.held().trail === 0);
    world.clock = 0;
    w.raf.length = 0;
  }
}
// ---- 13. 발표자 보조(itda-hyve-ios#24 — present.js 머리 주석 「발표자 보조」): 다음 장 미리보기(nextPreview·setNextPreview)·현재 시각(clock·setClock)·
// onState 의 next. 기본 꺼짐, 다음 장이 바뀔 때만 사본을 바꾸고(연달아 넘김에도 곧바로), 사본은 판서 층·입력 부품·id·움직임을 떼며, 청중·보드에는 없다.
const marked = (n, kids, steps) => { const p = slide(kids || [], steps); p.dataset.n = String(n); return p; };
const nextBoxOf = w => rootOf(w).querySelector(".pr-next-box");
const nextShown = w => { const b = nextBoxOf(w), c = b && b.firstElementChild; return !c ? "비었음" : c.classList.contains("page") ? "장" + c.dataset.n : c.textContent; };
{
  const w = world(), { P, H } = w;
  H.start({ pages: [marked(0), marked(1), marked(2)], notes: [], index: 0, ratio: "16:9", onExit() {} });
  const root = rootOf(w);
  ok("보조: 기본은 미리보기·시각 꺼짐(칸은 있으나 비고 클래스가 없다)", !P.nextPreview && !P.clock && !root.classList.contains("pr-next-on") && !root.classList.contains("pr-clock-on")
    && nextShown(w) === "비었음" && root.querySelector(".pr-clock").textContent === "", { n: nextShown(w) });
  H.next();
  ok("보조: 꺼진 동안 넘겨도 사본을 만들지 않는다", nextShown(w) === "비었음", nextShown(w));
  ok("보조: setNextPreview(true) 는 발표 중 켜고 지금의 다음 장을 담는다", H.setNextPreview(true) === true && root.classList.contains("pr-next-on") && nextShown(w) === "장2", nextShown(w));
  ok("보조: setClock(true) 는 HH:mm 을 곧바로 적는다", H.setClock(true) === true && root.classList.contains("pr-clock-on") && /^\d\d:\d\d$/.test(root.querySelector(".pr-clock").textContent), root.querySelector(".pr-clock").textContent);
  H.setNextPreview(false); H.setClock(false);
  ok("보조: 끄면 클래스를 떼고 사본·시각 글을 비운다", !root.classList.contains("pr-next-on") && !root.classList.contains("pr-clock-on") && nextShown(w) === "비었음" && root.querySelector(".pr-clock").textContent === "", nextShown(w));
  H.stop();
  ok("보조: 발표 밖에서는 setNextPreview·setClock 이 false", H.setNextPreview(true) === false && H.setClock(true) === false && !P.nextPreview && !P.clock);
}
{
  const w = world(), { P, H } = w, states = [];
  H.start({ pages: [marked(0), marked(1, [stepped(1), stepped(2)], 2), marked(2), marked(3)], notes: [], index: 0, ratio: "16:9", onExit() {},
    nextPreview: true, clock: true, onState: s => states.push(s) });
  const root = rootOf(w), last = () => states[states.length - 1];
  ok("보조: start 옵션으로 켜면 첫 장의 다음 장(1)을 담고 시각을 적는다", P.nextPreview && P.clock && root.classList.contains("pr-next-on") && root.classList.contains("pr-clock-on")
    && nextShown(w) === "장1" && /^\d\d:\d\d$/.test(root.querySelector(".pr-clock").textContent), { n: nextShown(w), c: root.querySelector(".pr-clock").textContent });
  ok("보조: 미리보기 칸은 노트 칸 안 머리 다음·노트 위이고 aria-hidden·inert 다", (() => { const n = root.querySelector(".pr-notes"), k = n.kids.map(x => x.className); const e = root.querySelector(".pr-next");
    return k.indexOf("pr-next") === 1 && k.indexOf("pr-notes-body") === 2 && e.attrs["aria-hidden"] === "true" && "inert" in e.attrs && e.inert === true; })(), root.querySelector(".pr-notes").kids.map(x => x.className));
  ok("onState next: 첫 상태의 next 는 1", last().next === 1, last());
  H.next();
  const c1 = nextBoxOf(w).firstElementChild;
  ok("보조: 단계가 있는 장(1)으로 가면 다음 장(2)", nextShown(w) === "장2" && last().i === 1 && last().next === 2, { n: nextShown(w), s: last() });
  H.next(); H.next();
  ok("보조: 장 안 단계를 넘겨도 「다음 단계」 가 아니라 다음 장이고 사본을 다시 만들지 않는다", P.idx === 1 && P.step === 2 && nextShown(w) === "장2" && nextBoxOf(w).firstElementChild === c1 && last().next === 2, { idx: P.idx, step: P.step, same: nextBoxOf(w).firstElementChild === c1 });
  H.jump(3);
  ok("보조: 마지막 장이면 「끝」, onState next 는 -1", nextShown(w) === "끝" && nextBoxOf(w).classList.contains("pr-next-end") && last().next === -1, { n: nextShown(w), s: last() });
  // 빠른 연달아 넘김: 넘김마다 곧바로(동기) 맞는다 — 늦게 따라와 앞 장의 다음 장을 보이지 않는다
  const seen = [];
  for (const f of [() => H.jump(0), () => H.next(), () => H.next(), () => H.next(), () => H.next(), () => H.prev(), () => H.jump(2), () => H.prev()]) { f(); seen.push(P.idx + ">" + nextShown(w)); }
  ok("보조: 연달아 넘겨도 넘김마다 그 장의 다음 장(타이머·프레임을 기다리지 않는다)", seen.every(x => { const [i, n] = x.split(">"); return Number(i) === 3 ? n === "끝" : n === "장" + (Number(i) + 1); }), seen);
  ok("보조: 사본은 하나뿐", nextBoxOf(w).kids.length === 1, nextBoxOf(w).kids.length);
  H.stop();
  ok("보조: 끝내면 깃발을 내리고 다음 발표는 물려받지 않는다", !P.nextPreview && !P.clock);
  open(w);
  ok("보조: 다음 발표(옵션 없음)는 꺼진 채", !P.nextPreview && !P.clock && !rootOf(w).classList.contains("pr-next-on") && nextShown(w) === "비었음", nextShown(w));
  H.stop();
}
{
  // 사본 정리: 덱 장(P.slides)에 발표 중 붙은 판서 층·섹션 묻기 단추·코드 복사 단추·id·차트 재생·단계 표식이 사본에 남지 않고, 덱 장은 그대로다
  const w = world(), { P, H } = w;
  const btn = new El("button"), a = new El("a"); a.setAttribute("href", "https://example.com/");
  H.start({ pages: [marked(0), marked(1, [stepped(1), chartFig(), btn, a], 1), marked(2)], notes: [], index: 2, ratio: "16:9", onExit() {}, nextPreview: true });
  const s1 = P.slides[1];
  const layer = c => { const e = new El("svg"); e.className = c; return e; };
  for (const c of ["ink-hl", "ink-pen", "ink-live", "ink-laser-page", "itda-section-ask", "itda-codecopy"]) s1.appendChild(layer(c));
  const body = s1.querySelector(".page-body"), tagged = body.appendChild(new El("div")); tagged.setAttribute("id", "dup");
  body.querySelector("figure").classList.add("chart-play");
  body.querySelector("p").classList.add("pr-pending");
  H.jump(0);
  const c = nextBoxOf(w).firstElementChild;
  const left = [".ink-hl", ".ink-pen", ".ink-live", ".ink-laser-page", ".itda-section-ask", ".itda-codecopy", "[id]", ".chart-play", ".pr-pending", ".pr-shown"].filter(s => c.querySelector(s));
  ok("보조 사본: 판서 층·입력 부품·id·차트 재생·단계 표식이 없다(다 나타난 모습)", nextShown(w) === "장1" && left.length === 0 && c.classList.contains("pr-static") && !c.classList.contains("pr-cur"), left);
  ok("보조 사본: 단추·링크는 포커스 차례에서 빠진다", c.querySelector("button").attrs.tabindex === "-1" && c.querySelector("a").attrs.tabindex === "-1");
  ok("보조 사본: 덱의 장은 건드리지 않는다", !!s1.querySelector(".ink-pen") && !!s1.querySelector("[id]") && !s1.querySelector("button").attrs.tabindex, Object.keys(s1.querySelector("button").attrs));
  // 크기: 노트 칸이 숨어 있으면 맞추지 않고, 보이면 칸 너비에 맞춰 줄인다(가짜 DOM 의 clientWidth 를 칸 너비로 쓴다)
  ok("보조 크기: 노트를 접은 동안은 배율을 걸지 않는다", !c.style.transform, c.style.transform);
  nextBoxOf(w).clientWidth = 320;
  H.setNotes(true);
  ok("보조 크기: 노트를 펴면 칸 너비에 맞춘다(320/1280 — 높이 180px·scale(0.25))", nextBoxOf(w).style.height === "180px" && c.style.transform === "scale(0.25)", { h: nextBoxOf(w).style.height, t: c.style.transform });
  nextBoxOf(w).clientWidth = 640;
  H.setDock(true);
  ok("보조 크기: 칸 너비가 바뀌면(relayout) 다시 맞춘다", nextBoxOf(w).style.height === "360px" && c.style.transform === "scale(0.5)", { h: nextBoxOf(w).style.height, t: c.style.transform });
  H.next(); // 장 1 — 다음 장 2 의 새 사본도 지금 칸 너비로 곧바로 맞춘다
  ok("보조 크기: 새 사본도 곧바로 맞춘다", nextShown(w) === "장2" && nextBoxOf(w).firstElementChild.style.transform === "scale(0.5)", nextBoxOf(w).firstElementChild.style.transform);
  H.stop();
}
{
  // 그림·표 번호(1회차 리뷰 [1]): 미리보기 상자는 독립 카운터 범위이고, 덱에서 다음 장 앞까지의 캡션 수로 시작한다(base.css 의 증가 선택자와 같은 것만 센다).
  // 가짜 DOM 은 CSS 카운터를 계산하지 않는다 — 상자의 counter-reset 글을 본다(실제 번호는 앱 WebKit E2E 몫)
  const w = world(), { P, H } = w;
  const cap = (tag, inner) => { const f = new El(tag); f.appendChild(new El(inner)); return f; };
  const fig = () => cap("figure", "figcaption"), tbl = () => cap("table", "caption");
  const s0 = marked(0, [fig(), fig(), tbl()]);
  const stray = s0.appendChild(new El("div")); stray.appendChild(new El("figcaption")); // 장 본문(.page-body) 밖 — base.css 규칙이 세지 않는다
  const hidden = fig(); hidden.dataset.step = "1"; // 아직 나타나지 않은 단계(visibility hidden)도 카운터는 오른다
  H.start({ pages: [s0, marked(1, [hidden], 1), marked(2, [tbl()]), marked(3, [tbl(), fig()])], notes: [], index: 0, ratio: "16:9", onExit() {}, nextPreview: true });
  const cr = () => nextBoxOf(w).style["counter-reset"];
  ok("보조 번호: 첫 장 → 다음 장(1) 앞 캡션 수(본문 밖 figcaption 은 빼고)", nextShown(w) === "장1" && cr() === "fig 2 tbl 1", cr());
  H.next();
  ok("보조 번호: 장 1 → 다음 장(2) 앞 — 단계 장의 아직 숨은 캡션도 센다", P.idx === 1 && P.step === 0 && cr() === "fig 3 tbl 1", cr());
  H.next();
  ok("보조 번호: 단계만 넘기면 그대로", P.step === 1 && cr() === "fig 3 tbl 1", cr());
  H.next();
  ok("보조 번호: 장 2 → 다음 장(3) 앞", P.idx === 2 && cr() === "fig 3 tbl 2", cr());
  H.jump(0);
  ok("보조 번호: 되돌아가면 다시 맞춘다", cr() === "fig 2 tbl 1", cr());
  ok("보조 번호: 덱·장의 카운터는 건드리지 않는다", P.slides.every(s => !s.style["counter-reset"]) && !rootOf(w).querySelector(".pr-deck").style["counter-reset"]);
  H.stop();
}
{
  // 2회차 리뷰 [1]: 배치되지 않은 캡션(display: none — 예: 결재란 캡션)은 카운터를 올리지 않으므로 세지 않는다. 판정은 브라우저의 getClientRects 다
  // (가짜 DOM 에서는 그 함수를 단 요소만 판정한다 — 없으면 센다). 장별 수는 발표 동안 한 번만 잰다(같은 장을 다시 재지 않는다)
  const w = world(), { H } = w;
  // data-boxes 를 단 요소에만 getClientRects 를 준다(복제에도 따라간다 — 덱은 사본이다). 다른 시험의 요소는 지금처럼 그 함수가 없다
  let asked = 0;
  Object.defineProperty(El.prototype, "getClientRects", { configurable: true, get() { return "boxes" in this.dataset ? () => { asked++; return new Array(Number(this.dataset.boxes)); } : undefined; } });
  const cap = (tag, inner, boxes) => { const f = new El(tag), c = f.appendChild(new El(inner)); c.dataset.boxes = String(boxes); return f; };
  const s0 = marked(0, [cap("table", "caption", 0), cap("table", "caption", 1), cap("figure", "figcaption", 0)]);
  H.start({ pages: [s0, marked(1, [cap("table", "caption", 1)]), marked(2), marked(3)], notes: [], index: 0, ratio: "16:9", onExit() {}, nextPreview: true });
  const cr = () => nextBoxOf(w).style["counter-reset"];
  ok("보조 번호: 상자가 없는 캡션(display: none)은 세지 않고 상자가 있는 것만 센다", cr() === "fig 0 tbl 1", cr());
  H.next(); H.next();
  ok("보조 번호: 장 2 앞까지 — 앞 장들의 배치된 캡션만", cr() === "fig 0 tbl 2", cr());
  const n0 = asked;
  H.jump(0); H.jump(2);
  ok("보조 번호: 이미 잰 장은 다시 재지 않는다(장별 캐시)", asked === n0 && cr() === "fig 0 tbl 2", { asked, n0 });
  H.stop();
  H.start({ pages: [s0, marked(1), marked(2)], notes: [], index: 0, ratio: "16:9", onExit() {}, nextPreview: true });
  ok("보조 번호: 새 발표는 캐시를 버리고 다시 잰다", asked > n0 && cr() === "fig 0 tbl 1", { asked, n0 });
  H.stop();
}
{
  // 청중 열기·보드 발표에는 없다
  const w = world(), { P, H } = w;
  H.start({ pages: [marked(0), marked(1)], notes: [], index: 0, ratio: "16:9", onExit() {}, audience: true, nextPreview: true, clock: true });
  const root = rootOf(w);
  ok("보조: 청중 열기는 옵션을 줘도 미리보기·시각이 없고 set* 은 false", !P.nextPreview && !P.clock && !root.querySelector(".pr-next") && !root.querySelector(".pr-clock")
    && !root.classList.contains("pr-next-on") && H.setNextPreview(true) === false && H.setClock(true) === false);
  H.show({ i: 1 });
  ok("보조: 청중 넘김에도 미리보기가 생기지 않는다", !root.querySelector(".pr-next-box"));
  H.stop();
  const pg = new El("div"); pg.className = "page";
  w.H.startBoard({ page: pg, ratio: "16:9", onExit() {} });
  ok("보조: 보드 발표에는 없고 set* 은 false", !rootOf(w).querySelector(".pr-next") && !rootOf(w).querySelector(".pr-clock") && H.setNextPreview(true) === false && H.setClock(true) === false && !P.nextPreview);
  H.stop();
}
// ---- 14. 표지 id(itda-hyve#979): slides.js titleSlide 는 원본 표지 id 를 쪽의 자손 div.slide-cover 에, dashboard.js 는 header.board-head 에 단다
// (cover_id.cjs 가 실제 build 로 본다). 그 꼴의 장을 실제 발표에 넘겨 덱 사본·다음 장 미리보기·한눈에 보기 썸네일·보드 사본에 그 id 가 남지 않고
// 원본 장에는 남는지 본다. 장은 그 꼴을 손으로 만든다 — 이 가짜 DOM 은 cover_id.cjs 의 것과 달라 slides.js 출력을 그대로 넘기지 않는다.
{
  const hasCoverID = n => [n, ...n.querySelectorAll("[id]")].some(e => e.attrs.id === "hyve-cover");
  const coverPage = () => {
    const p = slide([]); p.classList.add("k-title"); p.dataset.n = "1";
    const box = p.querySelector(".page-body").appendChild(new El("div")); box.className = "slide-cover"; box.setAttribute("id", "hyve-cover");
    return p;
  };
  const w = world(), { P, H } = w;
  const pages = [marked(0), coverPage(), marked(2)];
  H.start({ pages, notes: [], index: 0, ratio: "16:9", onExit() {}, nextPreview: true });
  const root = rootOf(w);
  ok("표지 id: 다음 장 미리보기가 표지 장을 담는다", nextShown(w) === "장1", nextShown(w));
  ok("표지 id: 덱 사본·미리보기에 원본 표지 id 가 남지 않는다", !hasCoverID(root), P.slides.map(hasCoverID));
  H.toggleGrid(true);
  ok("표지 id: 한눈에 보기 썸네일에도 남지 않는다", root.querySelectorAll(".pr-thumb").filter(t => !t.classList.contains("pr-next-box")).length === 3 && !hasCoverID(root));
  H.toggleGrid(false);
  ok("표지 id: 원본 장(보기 화면)에는 그대로", hasCoverID(pages[1]));
  H.stop();
  const board = new El("div"); board.className = "page board";
  const bh = board.appendChild(new El("header")); bh.className = "board-head"; bh.setAttribute("id", "hyve-cover");
  board.appendChild(new El("div")).className = "page-body board-grid";
  H.startBoard({ page: board, ratio: "16:9", onExit() {} });
  ok("표지 id: 보드 발표 사본에 머리 id 가 남지 않고 원본 보드에는 그대로", !!rootOf(w).querySelector(".board-head") && !hasCoverID(rootOf(w)) && hasCoverID(board));
  H.stop();
}
// ---- 15. 용어사전 밑줄(itda-hyve#1084, glossary.js termSpan 꼴): 일반 발표·청중 발표의 덱 사본·미리보기·썸네일·보드 사본에서 단추 의미(role·tabindex·aria·data-term)와
// .itda-term 을 벗기고 글자는 그대로, 원본 장에는 그대로 남는지 본다.
{
  const ATTRS = ["role", "tabindex", "aria-haspopup", "aria-expanded", "data-term"];
  const term = () => { const s = new El("span"); s.setAttribute("class", "itda-term"); s.setAttribute("data-term", "0"); s.setAttribute("role", "button"); s.setAttribute("tabindex", "0"); s.setAttribute("aria-haspopup", "dialog"); s.setAttribute("aria-expanded", "false"); s.textContent = "스킬"; return s; };
  const termPage = () => slide([term()]);
  const leftover = n => [n, ...n.querySelectorAll("span")].filter(e => e.classList.contains("itda-term") || ATTRS.some(a => a in e.attrs));
  const words = n => n.querySelectorAll("span").map(e => e.textContent).join("|");
  for (const audience of [false, true]) {
    const name = audience ? "용어(청중)" : "용어(일반)";
    const w = world(), { P, H } = w;
    const pages = [termPage(), termPage(), termPage()];
    H.start({ pages, notes: [], index: 0, ratio: "16:9", onExit() {}, nextPreview: true, audience });
    const root = rootOf(w);
    ok(name + ": 덱 사본에 단추 의미·용어 class 가 남지 않는다", P.slides.every(sl => leftover(sl).length === 0), P.slides.map(sl => leftover(sl).map(e => e.attrs)));
    ok(name + ": 사본의 글자는 그대로", P.slides.every(sl => words(sl) === "스킬"), P.slides.map(words));
    if (!audience) {
      ok(name + ": 다음 장 미리보기에도 남지 않는다", leftover(root).length === 0);
      H.toggleGrid(true);
      ok(name + ": 한눈에 보기 썸네일에도 남지 않는다", leftover(root).length === 0);
      H.toggleGrid(false);
    }
    ok(name + ": 원본 장(보기 화면)의 밑줄은 그대로", pages.every(pg => leftover(pg).length === 1 && pg.querySelector(".itda-term").attrs.role === "button"));
    H.stop();
  }
  const w = world(), { H } = w;
  const board = new El("div"); board.className = "page board";
  board.appendChild(new El("div")).className = "page-body board-grid";
  board.kids[0].appendChild(term());
  H.startBoard({ page: board, ratio: "16:9", onExit() {} });
  ok("용어: 보드 발표 사본에도 남지 않고 원본 보드는 그대로", leftover(rootOf(w)).length === 0 && words(rootOf(w).querySelector(".pr-deck")) === "스킬" && leftover(board).length === 1);
  H.stop();
}
// 발표자 화면과 청중 화면의 끝난 획 SVG 경로가 같다 — 같은 relay 연산에서 같은 path d(펜·형광펜·필압·지우개·되돌리기·다시 실행·전부 지우기).
// relay 는 앞 묶음의 Promise 가 풀린 뒤 다음을 보내므로 마이크로태스크를 돌린다(pump).
async function mirrorCases() {
  const tick = () => new Promise(r => setImmediate(r));
  const pump = async () => { for (let k = 0; k < 8; k++) { runTimers(); await tick(); } };
  const pw = world(), { P } = pw, sent = [], lasers = [];
  open(pw, { inkKey: "mirror" });
  pw.I.relay("mirror", { ink: j => { sent.push(j); return ""; }, laser: (...a) => lasers.push(a) });
  await pump();
  const aw = world(), av = aw.H;
  av.start({ pages: [slide([]), slide([]), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {}, audience: true, onState() {} });
  const feed = () => { for (const j of sent.splice(0)) av.inkView().apply(j); runRaf(aw); };
  const same = (name) => {
    feed();
    const a = P.slides.map(inkOf), b = aw.P.slides.map(inkOf);
    ok("거울: " + name + " — 끝난 획 SVG 가 같다", JSON.stringify(a) === JSON.stringify(b) && a.flat().length > 0, { presenter: a, audience: b });
  };
  key(pw, "p", "KeyP");
  drag(pw, P.slides[0], line(100, 300, 8));
  await pump();
  same("펜");
  key(pw, "h", "KeyH");
  drag(pw, P.slides[0], line(100, 340, 6));
  await pump();
  same("형광펜");
  key(pw, "p", "KeyP");
  drag(pw, P.slides[0], [[400, 100], [420, 130], [450, 170], [470, 220]], { pointerType: "pen", pressure: 0.8 });
  await pump();
  same("필압 펜");
  // 그리는 중(끝나기 전)의 점 스트림: 청중 canvas 가 발표자와 같은 경로를 그린다
  fire(P.slides[0], "pointerdown", { buttons: 1, clientX: 600, clientY: 500 });
  fire(P.slides[0], "pointermove", { buttons: 1, clientX: 640, clientY: 520 });
  fire(P.slides[0], "pointermove", { buttons: 1, clientX: 690, clientY: 530 });
  await pump();
  feed();
  const pl = liveOf(P.slides[0]), al = liveOf(aw.P.slides[0]);
  runRaf(pw);
  ok("거울: 그리는 중인 획의 canvas 경로가 같다", pl && al && pl.ctx.paints.length === 1 && JSON.stringify(pl.ctx.paints) === JSON.stringify(al.ctx.paints), { p: pl && pl.ctx.paints, a: al && al.ctx.paints });
  fire(P.slides[0], "pointerup", { clientX: 690, clientY: 530 });
  await pump();
  same("그리던 획 끝");
  key(pw, "z", "KeyZ", { metaKey: true });
  await pump();
  same("되돌리기");
  key(pw, "z", "KeyZ", { metaKey: true, shiftKey: true });
  await pump();
  same("다시 실행");
  key(pw, "e", "KeyE");
  drag(pw, P.slides[0], [[100, 300], [130, 300], [160, 300]]);
  await pump();
  same("지우개");
  key(pw, "p", "KeyP");
  pw.H.next();
  drag(pw, P.slides[1], line(200, 200, 5));
  await pump();
  same("다음 장에 그리기");
  pw.H.prev();
  key(pw, "x", "KeyX");
  await pump();
  feed();
  ok("거울: 전부 지우기 — 두 쪽 모두 그 장이 빈다", inkOf(P.slides[0]).length === 0 && inkOf(aw.P.slides[0]).length === 0 && inkOf(aw.P.slides[1]).length === 1);
  key(pw, "z", "KeyZ", { metaKey: true });
  await pump();
  same("전부 지우기 되돌리기");
  // 늦게 붙은 청중: relay 를 다시 이으면 reset 하나로 같은 상태가 된다
  const lw = world();
  lw.H.start({ pages: [slide([]), slide([]), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {}, audience: true, onState() {} });
  const late = [];
  pw.I.relay("mirror", { ink: j => { late.push(j); return ""; }, laser: (...a) => lasers.push(a) });
  await pump();
  for (const j of late) lw.H.inkView().apply(j);
  runRaf(lw);
  ok("거울: 늦게 붙은 청중은 reset 하나로 같은 상태를 받는다", late.length === 1 && JSON.parse(late[0]).k === "reset" && JSON.stringify(P.slides.map(inkOf)) === JSON.stringify(lw.P.slides.map(inkOf)), { n: late.length });
  // 레이저 값이 그대로 넘어온다
  key(pw, "l", "KeyL");
  fire(P.slides[0], "pointermove", { clientX: 300, clientY: 200 });
  await pump();
  const lv = lasers[lasers.length - 1];
  ok("거울: 레이저는 (장, x, y, 선) 으로 넘어온다", lv && lv[0] === 0 && lv[1] === 300 && lv[2] === 200 && lv[3] === false, lasers);
  av.inkView().laser(...lv);
  runRaf(aw);
  ok("거울: 넘어온 레이저를 청중 화면 지금 장에 그린다", spotOf(aw.P.slides[0]) && spotOf(aw.P.slides[0]).ctx.paints.some(p => p.op === "fill"));
  pw.H.stop();
  av.stop();
  lw.H.stop();
  await repeatCases(pump);
  await laserTurnCases(pump);
  await laserTipCases(pump);
  await keepRelayCases(pump);
  await watchCases();
}
// 17-3. 바뀜 알림(ink.js watch): 보이는 목록이 바뀐 뒤 한 번 — 획 확정(떼기·포인터 캡처를 잃음)·되돌리기·다시 실행·load. 진행 중인 획·도구 바꾸기는 알리지 않는다.
async function watchCases() {
  const w = world(), { I, P } = w, tick = () => new Promise(ok => setTimeout(ok, 0));
  let n = 0;
  open(w, { inkKey: "keep-w" });
  const h = I.watch("keep-w", () => n++);
  I.watch("keep-w", () => { throw new Error("호스트 오류"); }); // 예외는 다른 함수·판서를 멈추지 않는다
  key(w, "p", "KeyP");
  await tick();
  ok("바뀜 알림: 도구를 켜기만 하면 알리지 않는다", n === 0, n);
  fire(P.slides[0], "pointerdown", { buttons: 1, clientX: 100, clientY: 100 });
  fire(P.slides[0], "pointermove", { buttons: 1, clientX: 140, clientY: 120 });
  await tick();
  ok("바뀜 알림: 진행 중인 획은 알리지 않는다", n === 0, n);
  fire(P.slides[0], "lostpointercapture", { clientX: 140, clientY: 120 });
  await tick();
  ok("바뀜 알림: 포인터 캡처를 잃어 확정한 획도 알린다(떼기 없음)", n === 1 && JSON.parse(I.dump("keep-w")).pages.length === 1, { n, d: I.dump("keep-w") });
  drag(w, P.slides[0], line(100, 300, 4));
  drag(w, P.slides[0], line(100, 400, 4));
  ok("바뀜 알림: 알림은 다음 마이크로태스크다(그 자리에서 부르지 않는다)", n === 1, n);
  await tick();
  ok("바뀜 알림: 같은 차례의 바뀜 둘은 한 번으로 합친다", n === 2, n);
  key(w, "z", "KeyZ", { metaKey: true });
  await tick();
  key(w, "z", "KeyZ", { metaKey: true, shiftKey: true });
  await tick();
  ok("바뀜 알림: 되돌리기·다시 실행도 알린다", n === 4, n);
  ok("바뀜 알림: load 도 알린다", I.load("keep-w", JSON.stringify({ v: 1, pages: [] })) === true && (await tick(), n === 5), n);
  h.close();
  drag(w, P.slides[0], line(100, 500, 4));
  await tick();
  ok("바뀜 알림: close 뒤에는 알리지 않는다", n === 5 && JSON.parse(I.dump("keep-w")).pages.length === 1, n);
  ok("바뀜 알림: 키가 없으면 아무것도 하지 않는다", typeof I.watch("", () => n++).close === "function" && typeof I.watch("keep-w", null).close === "function");
  w.H.stop();
}
// 17-2. 꺼내기·되살리기와 중계(ink.js 「꺼내기·되살리기」): 청중이 붙은 동안 load 하면 다음 묶음이 reset 이고, 청중 화면이 발표자와 같아진다.
async function keepRelayCases(pump) {
  const src = world();
  open(src, { inkKey: "keep-src" });
  key(src, "p", "KeyP");
  src.H.next();
  drag(src, src.P.slides[1], line(100, 300, 6));
  src.H.next();
  drag(src, src.P.slides[2], line(200, 200, 4));
  const saved = src.I.dump("keep-src");
  src.H.stop();
  const pw = world(), aw = world(), sent = [];
  open(pw, { inkKey: "keep-relay" });
  aw.H.start({ pages: [slide([]), slide([]), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {}, audience: true, onState() {} });
  key(pw, "p", "KeyP");
  drag(pw, pw.P.slides[0], line(100, 500, 5)); // 되살리기 전에 그은 획 — 갈아 끼우면 사라진다
  pw.I.relay("keep-relay", { ink: j => { sent.push(j); aw.H.inkView().apply(j); return ""; }, laser() {} });
  await pump();
  sent.length = 0;
  ok("보관·중계: load 가 참이다", pw.I.load("keep-relay", saved) === true);
  await pump();
  runRaf(aw);
  ok("보관·중계: load 뒤 다음 묶음은 reset 이다", sent.length >= 1 && JSON.parse(sent[0]).k === "reset", sent.map(j => JSON.parse(j).k));
  ok("보관·중계: 청중 화면이 발표자와 같다(모든 장)", JSON.stringify(pw.P.slides.map(inkOf)) === JSON.stringify(aw.P.slides.map(inkOf)) && inkOf(aw.P.slides[0]).length === 0 && inkOf(aw.P.slides[1]).length === 1 && inkOf(aw.P.slides[2]).length === 1,
    { p: pw.P.slides.map(inkOf), a: aw.P.slides.map(inkOf) });
  // 되살린 뒤 그은 획도 이어서 넘어간다(id 가 겹치지 않는다)
  drag(pw, pw.P.slides[0], line(300, 400, 4));
  await pump();
  runRaf(aw);
  ok("보관·중계: 되살린 뒤 그은 획도 청중에 같게 간다", JSON.stringify(pw.P.slides.map(inkOf)) === JSON.stringify(aw.P.slides.map(inkOf)) && inkOf(aw.P.slides[0]).length === 1);
  // 깨진 입력은 아무것도 보내지 않는다
  sent.length = 0;
  ok("보관·중계: 깨진 입력은 false 이고 묶음을 보내지 않는다", pw.I.load("keep-relay", "{") === false && (await pump(), sent.length === 0), sent);
  pw.H.stop();
  aw.H.stop();
}
// 2회차 리뷰 [1]: 레이저가 꺼짐(-1)을 거쳐 장을 넘긴 뒤 새 장의 첫 점에, 앞 장의 꼬리를 잇지 않는다 — 실제 attach → relay → view.
async function laserTurnCases(pump) {
  const pw = world(), aw = world();
  open(pw, { inkKey: "laser-turn" });
  aw.H.start({ pages: [slide([]), slide([]), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {}, audience: true, onState() {} });
  const v = aw.H.inkView(), sent = [];
  pw.I.relay("laser-turn", { ink: j => { v.apply(j); return ""; }, laser: (...a) => { sent.push(a); v.laser(...a); } });
  await pump();
  key(pw, "l", "KeyL");
  const LAYERS = pw.win.ItdaInkShape.LASER_LAYERS.length, lp = () => rootOf(pw).querySelector(".ink-laser").ctx.paints, strokesOf = ps => ps.filter(p => p.op === "stroke");
  // itda-doc#158: 누르지 않고 움직이면(호버) 자취 없이 끝 빛만 — 발표자도 청중도
  fire(pw.P.slides[0], "pointermove", { clientX: 60, clientY: 60 });
  await pump();
  fire(pw.P.slides[0], "pointermove", { clientX: 80, clientY: 70 });
  await pump();
  runRaf(pw); runRaf(aw);
  ok("레이저 호버: 누르지 않은 움직임은 자취 없이 끝 빛만 그린다(발표자·청중)", strokesOf(lp()).length === 0 && lp().length === 1 && spotOf(aw.P.slides[0]).ctx.paints.length === 1 && v.held().trail === 0, { presenter: lp(), audience: spotOf(aw.P.slides[0]).ctx.paints });
  // 누른 채 끌면 획 — 누른 자리(100,100)와 끌기 전(6px 안) 점(103,100)도 획 앞부분이다. 청중은 선 참으로 온 점부터다
  fire(pw.P.slides[0], "pointerdown", { clientX: 100, clientY: 100, buttons: 1 });
  fire(pw.P.slides[0], "pointermove", { clientX: 103, clientY: 100, buttons: 1 });
  await pump();
  fire(pw.P.slides[0], "pointermove", { clientX: 120, clientY: 120, buttons: 1 });
  await pump();
  fire(pw.P.slides[0], "pointermove", { clientX: 140, clientY: 130, buttons: 1 });
  await pump();
  fire(pw.P.slides[0], "pointerup", { clientX: 140, clientY: 130 });
  await pump();
  runRaf(aw);
  runRaf(pw);
  const before = strokesOf(spotOf(aw.P.slides[0]).ctx.paints).length, pst = strokesOf(lp());
  ok("레이저 끌기: 발표자 획은 누른 자리부터 끌기 전 점까지 이어 그리고, 떼어도 그 자리에 남는다", pst.length === LAYERS && pst.every(p => p.path.filter(c => c[0] === "quadraticCurveTo").length === 2 && p.path[0][1] === p.path[0][2]), pst.map(p => p.path));
  ok("레이저 끌기: 청중 획은 선 참 점부터다(끌기 전 앞부분은 선 거짓으로 왔다)", before === LAYERS && strokesOf(spotOf(aw.P.slides[0]).ctx.paints).every(p => p.path.length === 2), spotOf(aw.P.slides[0]).ctx.paints);
  // 클릭(6px 를 넘지 못하고 뗀 누르기)은 획을 남기지 않는다 — 앞 획은 그대로다
  fire(pw.P.slides[0], "pointerdown", { clientX: 600, clientY: 400, buttons: 1 });
  fire(pw.P.slides[0], "pointermove", { clientX: 603, clientY: 401, buttons: 1 });
  fire(pw.P.slides[0], "pointerup", { clientX: 603, clientY: 401 });
  runRaf(pw);
  ok("레이저 클릭: 끌기가 되지 못한 누르기는 획을 남기지 않는다(앞 획은 그대로)", strokesOf(lp()).length === LAYERS && strokesOf(lp()).every(p => p.path.every(c => c[1] < 600)), strokesOf(lp()).map(p => p.path));
  pw.H.next();
  aw.H.show({ i: 1 });
  await pump();
  runRaf(aw);
  fire(pw.P.slides[1], "pointermove", { clientX: 300, clientY: 300 });
  await pump();
  runRaf(pw);
  runRaf(aw);
  const turn = sent.map(a => a[0]).join(), ap = spotOf(aw.P.slides[1]).ctx.paints, pp = rootOf(pw).querySelector(".ink-laser").ctx.paints;
  ok("레이저 넘김: 전달이 앞 장 → 꺼짐 → 새 장이다(시험 전제)", /^(0,)+-1,1$/.test(turn) && before === LAYERS, { sent, before });
  ok("레이저 넘김: 새 장에는 앞 장의 꼬리를 잇지 않고 끝 빛만 그린다(발표자와 같다)", !ap.some(p => p.op === "stroke") && ap.filter(p => p.op === "fill").length === 1 && !pp.some(p => p.op === "stroke") && pp.filter(p => p.op === "fill").length === 1, { audience: ap, presenter: pp });
  // 발표자 laserMove 는 누른 동안 펜처럼 getCoalescedEvents 의 점을 모두 꼬리에 넣고, 전송은 마지막 점 하나다
  {
    fire(pw.P.slides[1], "pointerdown", { clientX: 300, clientY: 300, buttons: 1 });
    const n = sent.length, evs = [[320, 300], [340, 310], [360, 330], [380, 360]].map(([x, y]) => ({ clientX: x, clientY: y }));
    fire(pw.P.slides[1], "pointermove", { clientX: 380, clientY: 360, buttons: 1, getCoalescedEvents: () => evs });
    await pump();
    runRaf(pw);
    const tail = rootOf(pw).querySelector(".ink-laser").ctx.paints.filter(p => p.op === "stroke"), cmds = tail.length ? tail[0].path : [];
    ok("레이저 촘촘히: 발표자 꼬리는 합쳐진 이벤트의 점을 모두 곡선으로 잇는다", cmds.filter(c => c[0] === "quadraticCurveTo").length === 3, cmds);
    ok("레이저 촘촘히: 전송은 지금처럼 마지막 점 하나다", sent.length === n + 1 && sent[n][0] === 1, sent.slice(n));
  }
  pw.H.stop();
  aw.H.stop();
  // 그릴 때도 점마다 장을 본다: 꼬리에 다른 장의 점이 섞여 있어도 지금 장의 점만 잇는다
  const w = world(), vv = w.I.view(), pages = [slide([]), slide([])];
  let cur = 0;
  vv.mount({ slides: () => pages, size: [1280, 720], scale: () => 1, idx: () => cur, paused: () => false });
  vv.laser(0, 10, 10, true); vv.laser(0, 20, 20, true); vv.laser(-1, 0, 0, false);
  cur = 1; vv.wake(); runRaf(w);
  ok("레이저 넘김: 꺼진 뒤 다른 장으로 넘기면 앞 장 꼬리 때문에 새 장에 레이저 층을 만들지 않는다", !spotOf(pages[1]), pages[1].kids.map(k => k.className));
  vv.laser(1, 300, 300, true);
  ok("레이저 넘김: 꺼짐 뒤 다른 장의 첫 점은 앞 장 꼬리를 비운다(꼬리 = 새 점 하나)", vv.held().trail === 1, vv.held());
  w.raf.length = 0;
  // itda-doc#158: 발표자와 청중은 같은 laserKeep·paintLaser 로 그린다 — 같은 점(발표자는 누른 자리부터 끈 점, 청중은 그 점들을 선 참으로 받음)이면
  // 명령의 차례·색·끝 모양·경로 명령 이름이 같고, 굵기와 좌표는 같은 비율(두 화면의 배율 차)이다
  {
    const qw = world();
    open(qw, {});
    key(qw, "l", "KeyL");
    const drag = [[100, 100], [120, 120], [140, 130], [170, 135]];
    fire(qw.P.slides[0], "pointerdown", { clientX: drag[0][0], clientY: drag[0][1], buttons: 1 });
    for (const [x, y] of drag.slice(1)) fire(qw.P.slides[0], "pointermove", { clientX: x, clientY: y, buttons: 1 });
    runRaf(qw);
    const aw2 = world(), av = aw2.I.view(), pg = slide([]);
    av.mount({ slides: () => [pg], size: [1280, 720], scale: () => 1, idx: () => 0, paused: () => false });
    for (const [x, y] of drag) av.laser(0, x, y, true);
    runRaf(aw2);
    const ap0 = spotOf(pg).ctx.paints, pp0 = rootOf(qw).querySelector(".ink-laser").ctx.paints;
    const shape = ps => JSON.stringify(ps.map(p => [p.op, typeof p.color === "string" ? p.color : p.color.stops, p.cap, p.join, p.path.map(c => c[0])]));
    const nums = p => p.path.flatMap(c => c[0] === "arc" ? c.slice(1, 4) : c.slice(1)).concat(p.op === "stroke" ? [p.width] : p.color.radial);
    const ratio = pp0.length && ap0.length ? nums(pp0[0])[0] / nums(ap0[0])[0] : NaN;
    const same = ap0.length === pp0.length && pp0.every((p, j) => { const a = nums(ap0[j]), b = nums(p); return a.length === b.length && a.every((x, q) => x === 0 ? b[q] === 0 : Math.abs(b[q] / x - ratio) < 1e-9); });
    ok("레이저 모양: 발표자와 청중이 같은 명령열(층·끝 빛)로 그린다", ap0.length === LAYERS + 1 && shape(ap0) === shape(pp0) && same, { ratio, audience: ap0, presenter: pp0 });
    qw.H.stop();
    aw2.raf.length = 0;
  }
}
// itda-doc#158 5차: 끝 빛은 레이저를 쓸 때만 보인다 — 누르는 동안은 그대로, 떼면 LASER_TIP_FADE(300ms) 동안 옅어지고, 누르지 않은 움직임은
// LASER_TIP_IDLE(1000ms) 가만 있으면 옅어진다. 다 사라지면 레이저 없음(-1)을 보내고 청중도 그 자리에서 옅어진다. 떠남·취소·blur 는 곧바로 숨긴다.
async function laserTipCases(pump) {
  world.clock = 10000;
  const pw = world(), aw = world();
  open(pw, { inkKey: "laser-tip" });
  aw.H.start({ pages: [slide([]), slide([]), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {}, audience: true, onState() {} });
  const v = aw.H.inkView(), sent = [];
  pw.I.relay("laser-tip", { ink: j => { v.apply(j); return ""; }, laser: (...a) => { sent.push(a); v.laser(...a); } });
  await pump();
  key(pw, "l", "KeyL");
  const root = rootOf(pw), pg = pw.P.slides[0], lp = () => root.querySelector(".ink-laser").ctx.paints, ap = () => spotOf(aw.P.slides[0]).ctx.paints;
  const strokesOf = ps => ps.filter(p => p.op === "stroke"), LAYERS = pw.win.ItdaInkShape.LASER_LAYERS, last = () => sent[sent.length - 1] || [];
  const bodyAlpha = ps => { const s = strokesOf(ps)[0]; return s ? +/([\d.]+)\)$/.exec(s.color)[1] : 0; };
  // 누르는 동안: 움직이기 전에도 누른 자리에 끝 빛이 보이고, 가만 있어도(2초) 옅어지지 않는다
  fire(pg, "pointerdown", { clientX: 100, clientY: 100, buttons: 1 });
  await pump();
  runRaf(pw); runRaf(aw);
  ok("끝 빛 누름: 움직이기 전에도 누른 자리에 보이고 청중에게도 (선 거짓으로) 간다", tipAlpha(lp()) === 1 && last()[0] === 0 && last()[3] === false && tipAlpha(ap()) === 1, { p: lp(), sent });
  world.clock += 2000;
  runRaf(pw);
  ok("끝 빛 누름: 누른 채 가만 있어도(2초) 옅어지지 않고 레이저 없음을 보내지 않는다", tipAlpha(lp()) === 1 && !sent.some(a => a[0] === -1), { p: lp(), sent });
  fire(pg, "pointermove", { clientX: 130, clientY: 120, buttons: 1 });
  await pump();
  fire(pg, "pointermove", { clientX: 160, clientY: 130, buttons: 1 });
  await pump();
  fire(pg, "pointerup", { clientX: 160, clientY: 130 });
  await pump();
  const up = world.clock;
  runRaf(pw);
  ok("끝 빛 뗌: 뗀 순간 끝 빛은 그대로, 획은 층마다 그대로다", tipAlpha(lp()) === 1 && strokesOf(lp()).length === LAYERS.length && bodyAlpha(lp()) === LAYERS[0][2], lp());
  world.clock = up + 150;
  runRaf(pw);
  ok("끝 빛 뗌: 뗀 뒤 150ms 면 끝 빛 알파가 절반이고 획 알파는 그대로다", Math.abs(tipAlpha(lp()) - 0.5) < 1e-3 && bodyAlpha(lp()) === LAYERS[0][2], lp());
  world.clock = up + 310;
  runRaf(pw);
  await pump();
  runRaf(aw);
  ok("끝 빛 뗌: 300ms 뒤 끝 빛은 없고 레이저 없음(-1)을 보낸다 — 획은 hold(1000ms) 동안 그대로다", tipAlpha(lp()) === 0 && last()[0] === -1 && strokesOf(lp()).length === LAYERS.length && bodyAlpha(lp()) === LAYERS[0][2], { p: lp(), sent: sent.slice(-2) });
  ok("끝 빛 청중: 레이저 없음을 받은 순간 청중 끝 빛은 그 자리에서 옅어지기 시작한다", tipAlpha(ap()) === 1, ap());
  world.clock = up + 310 + 310;
  runRaf(aw);
  ok("끝 빛 청중: 받은 뒤 300ms 면 청중 끝 빛도 없다(획은 남아 있다)", tipAlpha(ap()) === 0 && strokesOf(ap()).length === LAYERS.length, ap());
  world.clock = up + 1250;
  runRaf(pw);
  ok("끝 빛 뗌: 획은 지금처럼 hold 1000 + fade 500 으로 옅어진다(1250ms 에 절반)", Math.abs(bodyAlpha(lp()) - LAYERS[0][2] / 2) < 1e-4 && tipAlpha(lp()) === 0, lp());
  world.clock = up + 1510;
  runRaf(pw);
  ok("끝 빛 뗌: 획도 끝 빛도 다 사라지면 그리지 않고 프레임도 더 청하지 않는다", lp().length === 0 && pw.raf.length === 0, { p: lp(), raf: pw.raf.length });
  // 누르지 않은 움직임(호버): 곧바로 보이고, 1000ms 가만 있으면 300ms 동안 옅어져 사라진다
  fire(pg, "pointermove", { clientX: 300, clientY: 300 });
  await pump();
  const hov = world.clock;
  runRaf(pw);
  ok("끝 빛 호버: 움직이면 곧바로 보이고 선 거짓으로 보낸다", tipAlpha(lp()) === 1 && last()[0] === 0 && last()[3] === false, { p: lp(), last: last() });
  world.clock = hov + 900;
  runRaf(pw);
  ok("끝 빛 호버: 가만 있어도 1000ms 까지는 그대로다", tipAlpha(lp()) === 1 && last()[0] === 0, lp());
  world.clock = hov + 1150;
  runRaf(pw);
  ok("끝 빛 호버: 1000ms 뒤 300ms 동안 옅어진다(1150ms 에 절반)", Math.abs(tipAlpha(lp()) - 0.5) < 1e-3, lp());
  world.clock = hov + 1310;
  runRaf(pw);
  await pump();
  ok("끝 빛 호버: 1300ms 뒤 끝 빛은 없고 레이저 없음(-1)을 보내며 프레임도 더 청하지 않는다", tipAlpha(lp()) === 0 && last()[0] === -1 && pw.raf.length === 0, { p: lp(), last: last(), raf: pw.raf.length });
  fire(pg, "pointermove", { clientX: 320, clientY: 300 });
  await pump();
  runRaf(pw);
  ok("끝 빛 호버: 사라진 뒤 다시 움직이면 곧바로 다 보이고 다시 보낸다", tipAlpha(lp()) === 1 && last()[0] === 0, { p: lp(), last: last() });
  // 떠남·취소·blur 는 곧바로 숨긴다
  for (const [name, go] of [["pointerleave", () => fire(root, "pointerleave", {})], ["pointercancel", () => fire(root, "pointercancel", {})], ["창 blur", () => fire(pw.win, "blur", {})]]) {
    fire(pg, "pointermove", { clientX: 330, clientY: 300 });
    await pump();
    runRaf(pw);
    go();
    await pump();
    runRaf(pw);
    ok("끝 빛 숨김: " + name + " 이면 곧바로 숨기고 레이저 없음(-1)을 보낸다", tipAlpha(lp()) === 0 && last()[0] === -1, { p: lp(), last: last() });
  }
  // 터치·펜은 떼자마자 창을 떠난다(pointerleave) — 뗀 뒤 옅어지는 중이면 끊지 않는다
  fire(pg, "pointerdown", { clientX: 400, clientY: 300, buttons: 1 });
  fire(pg, "pointerup", { clientX: 400, clientY: 300 });
  fire(root, "pointerleave", {});
  const up2 = world.clock;
  world.clock = up2 + 150;
  runRaf(pw);
  ok("끝 빛 뗌: 뗀 뒤 옅어지는 중에는 pointerleave 가 끊지 않는다", Math.abs(tipAlpha(lp()) - 0.5) < 1e-3, lp());
  pw.H.stop();
  aw.H.stop();
  world.clock = 0;
  pw.raf.length = 0;
  aw.raf.length = 0;
}
// 1회차 리뷰 [3]: 되돌아와 같은 좌표를 다시 지나는 정상 입력(두 묶음의 a 가 같은 점들)을 청중이 버리지 않는다. 같은 묶음을 다시 넘기는 것은 계약 밖이고,
// 그때는 relay 를 다시 불러 reset 으로 맞춘다.
async function repeatCases(pump) {
  const pw = world(), aw = world(), P = pw.P;
  open(pw, { inkKey: "repeat" });
  aw.H.start({ pages: [slide([]), slide([]), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {}, audience: true, onState() {} });
  const av = aw.H.inkView(), batches = [], rets = [];
  pw.I.relay("repeat", { ink: j => { batches.push(j); rets.push(av.apply(j)); return ""; }, laser() {} });
  await pump();
  key(pw, "p", "KeyP");
  const pg = P.slides[0];
  fire(pg, "pointerdown", { buttons: 1, clientX: 100, clientY: 100 });
  fire(pg, "pointermove", { buttons: 1, clientX: 120, clientY: 100 });
  fire(pg, "pointermove", { buttons: 1, clientX: 110, clientY: 120 });
  await pump();
  fire(pg, "pointermove", { buttons: 1, clientX: 90, clientY: 90 });
  fire(pg, "pointermove", { buttons: 1, clientX: 120, clientY: 100 });
  fire(pg, "pointermove", { buttons: 1, clientX: 110, clientY: 120 });
  await pump();
  fire(pg, "pointerup", { clientX: 120, clientY: 100 });
  await pump();
  av.flush();
  const as = batches.map(j => JSON.parse(j).ops.filter(o => o[0] === "a").map(o => JSON.stringify(o[2]))).flat();
  ok("되풀이: 두 묶음의 a 가 같은 점들이다(시험 전제)", as.length >= 2 && as[0] === as[1], as);
  ok("되풀이: 같은 점을 다시 지나는 정상 입력도 청중 경로가 발표자와 같다", inkOf(pg).length === 1 && JSON.stringify(inkOf(pg)) === JSON.stringify(inkOf(aw.P.slides[0])) && rets.every(r => r === true), { p: inkOf(pg), a: inkOf(aw.P.slides[0]), rets });
  // 계약 밖: 같은 a 묶음을 다시 넘기면 점이 겹친다 — relay 를 다시 부르면 reset 으로 맞는다
  key(pw, "p", "KeyP"); key(pw, "p", "KeyP");
  fire(pg, "pointerdown", { buttons: 1, clientX: 300, clientY: 300 });
  fire(pg, "pointermove", { buttons: 1, clientX: 340, clientY: 300 });
  await pump();
  av.apply(batches[batches.length - 1]); // 호스트가 잘못 다시 넘겼다
  fire(pg, "pointerup", { clientX: 340, clientY: 300 });
  await pump();
  av.flush();
  const differ = JSON.stringify(inkOf(pg)) !== JSON.stringify(inkOf(aw.P.slides[0]));
  pw.I.relay("repeat", { ink: j => { av.apply(j); return ""; }, laser() {} });
  await pump();
  av.flush();
  ok("되풀이: 다시 넘긴 묶음은 겹치고(계약 밖), relay 를 다시 부르면 reset 으로 같아진다", differ && JSON.stringify(inkOf(pg)) === JSON.stringify(inkOf(aw.P.slides[0])), { differ, p: inkOf(pg), a: inkOf(aw.P.slides[0]) });
  pw.H.stop();
  aw.H.stop();
}

// ---- 15. 누르기 규칙(present.js 머리 주석 「조작」 누르기·edgeAt·sideAt·zoomTarget): 무대 가장자리 = 이전·다음(크게 보기보다 먼저 — 열 링크 위만 빼고, 15b), 가운데는 링크·크게 보기
// (본문 그림·분할 그림·배경 그림)·빈 곳 = 아무것도 아님, 오른쪽 단추 = 이전, 검은 화면 = 어디든 다음, 레이저 클릭도 같은 규칙, 보드 발표는 그대로
{
  const w = world(), { P, H } = w, hits = [], opened = [];
  w.win.ItdaLightbox = { SEL: "img, table", create(root, o) {
    const el = root.appendChild(new El("div")); el.className = "pr-lightbox";
    let on = false;
    return { el, open(h) { on = true; hits.push(h); o.onOpen("img", 1); }, close() { if (on) { on = false; o.onClose(); } }, onScrollbar: () => false, relayout() {} };
  } };
  const mk = (tag, cls, kids) => { const e = new El(tag); if (cls) e.className = cls; for (const k of kids || []) e.appendChild(k); return e; };
  const a = href => { const x = new El("a"); x.setAttribute("href", href); return x; };
  // slot 은 slides.js slotBox 꼴 — 쪽의 직접 자식 .slide-panel·.slide-bg 안 블록(figure > img, 또는 링크로 감싼 그림)
  const slotted = (cls, block, body) => { const pg = slide(body); pg.kids.unshift(mk("div", cls, [block])); pg.kids[0].parentNode = pg; return pg; };
  const pages = [
    slide([mk("p")]),                                                        // 0 보통 장(그림 없음)
    slotted("slide-panel", mk("figure", "", [img()]), [mk("p")]),            // 1 분할 그림
    slotted("slide-bg", mk("figure", "", [img()]), [mk("p"), a("https://example.com/bg"), a("notes.pdf")]), // 2 배경 그림(본문에 글·링크·파일 링크)
    slotted("slide-bg", mk("p", "", [mk("a", "", [img()])]), [mk("p")]),     // 3 링크로 감싼 배경 그림
    slide([mk("p")]),
  ];
  pages[3].kids[0].kids[0].kids[0].setAttribute("href", "https://example.com/wrap");
  const bgLogo = pages[2].appendChild(mk("div", "slide-foot", [mk("img", "sf-logo")])); // 배경 장 바닥 로고
  H.start({ pages, notes: [], index: 0, ratio: "16:9", onExit() {}, onLink: h => opened.push(h) });
  const root = rootOf(w), stage = root.querySelector(".pr-stage"), cur = () => P.slides[P.idx];
  const C = { clientX: 640 };
  ok("가장자리: 무대에 ‹ › 표시 상자 둘(aria-hidden)", stage.querySelectorAll(".pr-edge").length === 2 && !!stage.querySelector(".pr-edge-prev") && !!stage.querySelector(".pr-edge-next")
    && stage.querySelectorAll(".pr-edge").every(x => x.getAttribute("aria-hidden") === "true"));
  // 표시는 누르기를 받지 않아(present.css pointer-events: none) :hover 가 없다 — 마우스 자리(edgeAt)로 root 클래스를 건다(edgeHover)
  const edgeCls = () => [root.classList.contains("pr-edge-at-prev"), root.classList.contains("pr-edge-at-next")];
  fire(cur().querySelector("p"), "mousemove", { clientX: 1200, clientY: 100 });
  ok("가장자리 진해짐: 오른쪽 띠 위 마우스(대상은 본문)면 pr-edge-at-next", JSON.stringify(edgeCls()) === "[false,true]", edgeCls());
  fire(cur().querySelector("p"), "mousemove", { clientX: 40, clientY: 100 });
  ok("가장자리 진해짐: 왼쪽 띠면 pr-edge-at-prev 만", JSON.stringify(edgeCls()) === "[true,false]", edgeCls());
  fire(cur().querySelector("p"), "mousemove", C);
  ok("가장자리 진해짐: 가운데면 둘 다 없다", JSON.stringify(edgeCls()) === "[false,false]", edgeCls());
  fire(cur().querySelector("p"), "mousemove", { clientX: 1200, clientY: 100 });
  fire(root, "mouseleave", {});
  ok("가장자리 진해짐: 창 밖으로 나가면 내린다", JSON.stringify(edgeCls()) === "[false,false]", edgeCls());
  fire(root.querySelector(".pr-hud"), "mousemove", { clientX: 1200, clientY: 700 });
  ok("가장자리 진해짐: 부품(아래 줄) 위면 띠 자리여도 없다", JSON.stringify(edgeCls()) === "[false,false]", edgeCls());
  H.setBlack(true);
  fire(cur().querySelector("p"), "mousemove", { clientX: 1200, clientY: 100 });
  ok("가장자리 진해짐: 검은 화면이면 없다", JSON.stringify(edgeCls()) === "[false,false]", edgeCls());
  H.setBlack(false);
  tap(w, cur().querySelector("p"), C);
  ok("가운데 빈 곳(보통 장): 넘기지 않고 크게 보지도 않는다", P.idx === 0 && !P.lightbox && hits.length === 0, { idx: P.idx, lb: P.lightbox });
  tap(w, cur().querySelector("p"), { clientX: 1200 });
  ok("오른쪽 가장자리: 다음", P.idx === 1, P.idx);
  tap(w, cur().querySelector(".page-body p"), { clientX: 40 });
  ok("왼쪽 가장자리: 이전", P.idx === 0, P.idx);
  tap(w, cur().querySelector("p"), { clientX: 1200 });
  // 1 분할 그림
  const pimg = cur().querySelector(".slide-panel img");
  tap(w, pimg, C);
  ok("분할 그림: 가운데 누르기는 크게 보기(대상은 패널 img)", P.lightbox === "img" && hits[hits.length - 1] === pimg && P.idx === 1, { lb: P.lightbox, n: hits.length });
  key(w, "Escape", "Escape");
  ok("분할 그림: Esc 는 크게 보기만 닫는다", !P.lightbox && P.on && P.idx === 1);
  const n1 = hits.length;
  tap(w, pimg, { clientX: 1200 });
  ok("가장자리가 먼저: 가장자리 안 분할 그림 누르기는 다음(크게 보지 않는다)", P.idx === 2 && hits.length === n1 && !P.lightbox, { idx: P.idx, n: hits.length });
  // 2 배경 그림
  const bimg = cur().querySelector(".slide-bg img");
  tap(w, cur().querySelector(".page-body p"), C);
  ok("배경 그림: 본문 글자 위 가운데 누르기는 배경 그림 크게 보기", P.lightbox === "img" && hits[hits.length - 1] === bimg && P.idx === 2, { lb: P.lightbox });
  key(w, "Escape", "Escape");
  tap(w, bimg, C);
  ok("배경 그림: 그림 자체 누르기도 크게 보기", P.lightbox === "img" && hits[hits.length - 1] === bimg);
  key(w, "Escape", "Escape");
  const n2 = hits.length;
  const eaten = tap(w, cur().querySelector(".page-body a"), C);
  ok("배경 그림 위 링크: 링크 동작(크게 보지 않는다)", opened.join() === "https://example.com/bg" && eaten && hits.length === n2 && !P.lightbox && P.idx === 2, { opened, n: hits.length });
  tap(w, cur().querySelector(".sf-logo"), C);
  ok("배경 그림 장의 로고: 가운데 누르기는 아무것도 하지 않는다(배경을 열지 않는다)", hits.length === n2 && !P.lightbox && P.idx === 2, { n: hits.length, idx: P.idx });
  tap(w, cur().querySelector('.page-body a[href="notes.pdf"]'), C);
  ok("배경 그림 장의 파일 링크: 가운데 누르기는 아무것도 하지 않는다(링크도 배경도 아니다)", hits.length === n2 && !P.lightbox && P.idx === 2 && opened.length === 1, { n: hits.length, idx: P.idx, opened });
  const eatenEdge = tap(w, cur().querySelector(".page-body a"), { clientX: 40 });
  ok("열 링크가 먼저(itda-hyve#877): 가장자리 안 링크 누르기는 링크를 열고 넘기지 않는다", P.idx === 2 && opened.length === 2 && opened[1] === "https://example.com/bg" && eatenEdge, { idx: P.idx, opened });
  H.jump(3);
  // 3 링크로 감싼 배경 그림 — 그 밖의 곳은 크게 보지 않는다
  const n3 = hits.length;
  tap(w, cur().querySelector(".page-body p"), C);
  ok("링크로 감싼 배경 그림: 본문 위 가운데 누르기는 크게 보지 않고 넘기지도 않는다", hits.length === n3 && !P.lightbox && P.idx === 3, { n: hits.length, idx: P.idx });
  // 오른쪽 단추·검은 화면
  tap(w, cur().querySelector(".page-body p"), { clientX: 640, button: 2 });
  ok("오른쪽 단추: 가운데에서도 이전", P.idx === 2, P.idx);
  H.setBlack(true);
  tap(w, cur().querySelector(".page-body p"), C);
  ok("검은 화면: 가운데 누르기도 다음(크게 보지 않는다)", P.idx === 3 && !P.lightbox, { idx: P.idx, lb: P.lightbox });
  H.setBlack(true);
  tap(w, cur().querySelector(".page-body p"), { clientX: 40 });
  ok("검은 화면: 왼쪽 가장자리 누르기도 다음", P.idx === 4, P.idx);
  H.setBlack(false);
  // 레이저 클릭(ink.js onUp → inkClick)도 같은 규칙
  key(w, "l", "KeyL");
  tap(w, cur().querySelector("p"), C);
  ok("레이저: 가운데 빈 곳 클릭은 넘기지 않는다", P.idx === 4 && toolOf(w) === "laser", P.idx);
  tap(w, cur().querySelector("p"), { clientX: 40 });
  ok("레이저: 왼쪽 가장자리 클릭은 이전", P.idx === 3, P.idx);
  H.jump(1);
  const n4 = hits.length;
  tap(w, cur().querySelector(".slide-panel img"), C);
  ok("레이저: 가운데 분할 그림 클릭은 크게 보기", hits.length === n4 + 1 && P.lightbox === "img", hits.length);
  key(w, "Escape", "Escape");
  tap(w, cur().querySelector(".slide-panel img"), { clientX: 1200 });
  ok("레이저: 가장자리 안 분할 그림 클릭은 다음", P.idx === 2 && hits.length === n4 + 1, { idx: P.idx, n: hits.length });
  H.jump(2);
  tap(w, cur().querySelector(".page-body a"), C);
  ok("레이저: 가운데 링크 클릭은 링크", opened.length === 3 && P.idx === 2, opened);
  // 리뷰 1회차 P2(itda-doc#157): 클릭 억제(lbEat)는 그 누르기에서 파생된 click 에만 든다.
  // 마우스 레이저 끌기 뒤 따르는 click 은 먹는다 — 취소한 터치(펜) 레이저 누르기 뒤 별개 단추의 mousedown 없는 click 은 첫 번부터 간다
  const barBtn = root.querySelector(".pr-ink-bar").querySelector("button");
  ok("레이저 끌기(마우스): 뒤따르는 click 은 먹는다", drag(w, cur().querySelector("p"), line(400, 300, 6)) && P.idx === 2, P.idx);
  ok("레이저 끌기(마우스) 뒤: 그 click 을 먹은 뒤 단추의 다음 click 은 간다", !clickEaten(w, barBtn));
  const penLaser = (target, pts, first) => { // first: "touch"(touchstart 가 먼저) · "pointer"(pointerdown 이 먼저)
    const pp = { pointerType: "pen", pointerId: 7, button: 0 }, [x0, y0] = pts[0], [xe, ye] = pts[pts.length - 1];
    if (first === "touch") touchEv(w, "touchstart", [stylusAt(target, 40, x0, y0)]);
    fire(target, "pointerdown", { ...pp, buttons: 1, clientX: x0, clientY: y0 });
    if (first !== "touch") touchEv(w, "touchstart", [stylusAt(target, 40, x0, y0)]);
    for (const [x, y] of pts.slice(1)) { fire(target, "pointermove", { ...pp, buttons: 1, clientX: x, clientY: y }); touchEv(w, "touchmove", [stylusAt(target, 40, x, y)]); }
    fire(target, "pointerup", { ...pp, clientX: xe, clientY: ye });
    touchEv(w, "touchend", [stylusAt(target, 40, xe, ye)], { touches: [] });
  };
  for (const first of ["touch", "pointer"]) {
    penLaser(cur().querySelector("p"), line(400, 300, 6), first);
    const c1 = clickEaten(w, barBtn), c2 = clickEaten(w, barBtn);
    ok(`레이저 끌기(취소한 펜 — ${first} 먼저) 뒤: 막대 단추의 mousedown 없는 click 은 첫 번부터 간다`, !c1 && !c2 && P.idx === 2, { c1, c2, idx: P.idx });
  }
  penLaser(cur().querySelector(".page-body a"), [[640, 300]], "touch");
  const c3 = clickEaten(w, barBtn);
  ok("레이저 링크 누르기(취소한 펜): 링크를 열고, 막대 단추의 mousedown 없는 click 은 간다", opened.length === 4 && !c3 && P.idx === 2, { opened, c3 });
  H.jump(1);
  const nPen = hits.length;
  penLaser(cur().querySelector(".slide-panel img"), [[640, 300]], "pointer");
  ok("레이저 크게 보기(취소한 펜): 크게 보기를 연다", hits.length === nPen + 1 && P.lightbox === "img", hits.length);
  key(w, "Escape", "Escape");
  const c4 = clickEaten(w, barBtn);
  ok("레이저 크게 보기(취소한 펜) 뒤: 막대 단추의 mousedown 없는 click 은 간다", !P.lightbox && !c4, { c4 });
  ok("레이저 끌기(마우스): 취소한 펜 누르기 뒤에도 뒤따르는 click 은 먹는다", drag(w, cur().querySelector(".page-body p"), line(400, 300, 6)) && P.idx === 1, P.idx);
  H.jump(2);
  key(w, "l", "KeyL");
  // 가장자리 폭 — 무대 너비의 7% 를 48~96px 로 묶는다. 무대(붙인 칸을 뺀 자리)의 왼쪽을 기준으로 잰다
  H.jump(0);
  const p0 = () => cur().querySelector("p");
  stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 720, right: 400, bottom: 720 });
  tap(w, p0(), { clientX: 50 });
  ok("가장자리 폭 하한 48px: 좁은 무대(400px — 7% 는 28px)의 x 50 은 가운데", P.idx === 0, P.idx);
  tap(w, p0(), { clientX: 360 });
  ok("가장자리 폭 하한 48px: x 360(오른쪽에서 40) 은 다음", P.idx === 1, P.idx);
  H.jump(0);
  stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 2000, height: 1000, right: 2000, bottom: 1000 });
  tap(w, p0(), { clientX: 1880 });
  ok("가장자리 폭 상한 96px: 넓은 무대(2000px — 7% 는 140px)의 x 1880(오른쪽에서 120) 은 가운데", P.idx === 0, P.idx);
  tap(w, p0(), { clientX: 1920 });
  ok("가장자리 폭 상한 96px: x 1920(오른쪽에서 80) 은 다음", P.idx === 1, P.idx);
  stage.getBoundingClientRect = () => ({ left: 300, top: 0, width: 980, height: 720, right: 1280, bottom: 720 });
  tap(w, p0(), { clientX: 350 });
  ok("무대 기준: 왼쪽 칸을 붙여 무대가 x 300 부터면 x 350 이 왼쪽 가장자리(이전)", P.idx === 0, P.idx);
  tap(w, p0(), { clientX: 100 });
  ok("무대 기준: 무대 밖 x 100 은 가장자리가 아니다", P.idx === 0, P.idx);
  H.stop();
  // 청중 열기·보드 발표에는 가장자리가 없다. 보드 발표 누르기는 그대로(그림 = 크게 보기, 그 밖 = 아무것도 아님)
  open(w, { audience: true });
  ok("청중 열기: 가장자리 표시가 없다", rootOf(w).querySelectorAll(".pr-edge").length === 0);
  H.stop();
  const bp = slide([mk("p"), img()]); bp.classList.add("board");
  H.startBoard({ page: bp, ratio: "16:9", onExit() {} });
  const broot = rootOf(w), bpg = P.slides[0];
  ok("보드 발표: 가장자리 표시가 없다", broot.querySelectorAll(".pr-edge").length === 0);
  const n5 = hits.length;
  tap(w, bpg.querySelector("p"), { clientX: 1200 });
  ok("보드 발표: 오른쪽 끝 누르기도 아무것도 하지 않는다", P.on && P.board && !P.lightbox && hits.length === n5);
  tap(w, bpg.querySelector("img"), { clientX: 1200 });
  ok("보드 발표: 그림 누르기는 자리와 상관없이 크게 보기(그대로)", P.lightbox === "img" && hits.length === n5 + 1);
  H.stop();
}

// ---- 15b. 띠 위 링크(itda-hyve#877 — present.js 머리 주석 「조작」 누르기·sideAt): 누른 자리가 가장자리 띠 안이어도 열 링크(linkAt) 위면
// 넘기지 않고 링크를 연다 — 왼쪽 단추 누르기(onMouse)·레이저 클릭(inkClick)·표시(edgeHover)가 같은 판정이다. 그림(링크 아님)·상대 파일 링크·
// 숨은 단계 링크는 띠에서 넘김, 검은 화면은 어디든 다음, 오른쪽 단추는 어디서나 이전, 펜은 링크 위에서도 그리기다
{
  const w = world(), { P, H } = w, hits = [], opened = [];
  w.win.ItdaLightbox = { SEL: "img, table", create(root, o) {
    const el = root.appendChild(new El("div")); el.className = "pr-lightbox";
    let on = false;
    return { el, open(h) { on = true; hits.push(h); o.onOpen("img", 1); }, close() { if (on) { on = false; o.onClose(); } }, onScrollbar: () => false, relayout() {} };
  } };
  const mk = (tag, cls, kids) => { const e = new El(tag); if (cls) e.className = cls; for (const k of kids || []) e.appendChild(k); return e; };
  const a = (href, kids) => { const x = mk("a", "", kids); x.setAttribute("href", href); return x; };
  const hid = stepped(1); hid.appendChild(a("https://example.com/later"));
  const pages = [
    slide([mk("p")]),
    slide([
      mk("table", "", [mk("tr", "", [mk("td", "", [a("https://example.com/cell")])])]), // 표 안 링크(본문 왼쪽 끝 — 띠에 걸친다)
      mk("p", "", [a("https://example.com/fig", [img()])]),                                  // 그림 링크
      mk("figure", "", [img()]),                                                             // 그림(링크 아님)
      mk("p", "", [a("notes.pdf")]),                                                         // 상대 파일 링크(열지 않는 링크)
      hid,                                                                                   // 숨은 단계 안 링크
    ], 1),
    slide([mk("p")]),
  ];
  H.start({ pages, notes: [], index: 1, ratio: "16:9", onExit() {}, onLink: h => opened.push(h) });
  const root = rootOf(w), cur = () => P.slides[P.idx];
  const byHref = h => cur().querySelectorAll("a").find(x => x.getAttribute("href") === h); // 가짜 DOM 선택자는 [attr] 만 — href 값은 여기서 가른다
  const cell = () => byHref("https://example.com/cell");
  const figLink = () => cur().querySelector(".page-body p").querySelector("img");
  const plainImg = () => cur().querySelector("figure").querySelector("img");
  const fileLink = () => byHref("notes.pdf");
  const laterLink = () => byHref("https://example.com/later");
  const back = () => { H.jump(0); H.jump(1); }; // 링크 장 단계 0 으로(같은 장 jump 는 단계를 되돌리지 않는다)
  const L = { clientX: 40 }, R = { clientX: 1200 };
  ok("띠 위 링크: 시작 상태 — 숨은 단계 링크는 .pr-pending 안이다", P.idx === 1 && P.step === 0 && !!laterLink().closest(".pr-pending") && cell().getAttribute("href") === "https://example.com/cell");
  // 표시(edgeHover)
  const edgeCls = () => [root.classList.contains("pr-edge-at-prev"), root.classList.contains("pr-edge-at-next")];
  fire(cell(), "mousemove", { clientX: 40, clientY: 100 });
  ok("띠 위 링크 표시: 왼쪽 띠의 표 안 링크 위면 가장자리를 진하게 하지 않는다(링크 제 커서)", JSON.stringify(edgeCls()) === "[false,false]", edgeCls());
  fire(figLink(), "mousemove", { clientX: 1200, clientY: 100 });
  ok("띠 위 링크 표시: 오른쪽 띠의 그림 링크 위도 없다", JSON.stringify(edgeCls()) === "[false,false]", edgeCls());
  fire(plainImg(), "mousemove", { clientX: 40, clientY: 100 });
  ok("띠 위 링크 표시: 띠 위 그림(링크 아님)은 진하게 한다", JSON.stringify(edgeCls()) === "[true,false]", edgeCls());
  fire(fileLink(), "mousemove", { clientX: 40, clientY: 100 });
  ok("띠 위 링크 표시: 띠 위 상대 파일 링크는 진하게 한다(열지 않는 링크)", JSON.stringify(edgeCls()) === "[true,false]", edgeCls());
  fire(laterLink(), "mousemove", { clientX: 1200, clientY: 100 });
  ok("띠 위 링크 표시: 띠 위 숨은 단계 링크는 진하게 한다", JSON.stringify(edgeCls()) === "[false,true]", edgeCls());
  fire(cell(), "mousemove", { clientX: 40, clientY: 100 });
  ok("띠 위 링크 표시: 띠 안에서 링크로 옮기면 내린다", JSON.stringify(edgeCls()) === "[false,false]", edgeCls());
  // 누르기마다 링크 장 단계 0 에서 시작하고, 그 누르기가 연 링크(got)만 본다 — 한 누르기의 실패가 다음 누르기로 번지지 않게
  const press = (target, ev) => { back(); const n0 = opened.length, eaten = tap(w, target(), ev); return { eaten, got: opened.slice(n0).join() }; };
  // 왼쪽 단추 누르기(onMouse → 뒤따르는 click 이 연다)
  let r = press(cell, L);
  ok("띠 위 링크 누르기: 왼쪽 띠의 표 안 링크는 연다(넘기지 않는다)", r.got === "https://example.com/cell" && r.eaten && P.idx === 1 && P.step === 0, { r, idx: P.idx, step: P.step });
  r = press(figLink, R);
  ok("띠 위 그림 링크 누르기: 오른쪽 띠의 그림 링크는 연다(넘기지도 크게 보지도 않는다)", r.got === "https://example.com/fig" && r.eaten && P.idx === 1 && P.step === 0 && !P.lightbox && hits.length === 0, { r, idx: P.idx, n: hits.length });
  r = press(plainImg, L);
  ok("띠 위 그림(링크 아님) 누르기: 이전(크게 보지 않는다 — 가장자리가 먼저)", P.idx === 0 && !P.lightbox && hits.length === 0 && r.got === "", { r, idx: P.idx, n: hits.length });
  r = press(fileLink, L);
  ok("띠 위 상대 파일 링크 누르기: 이전(열지 않는 링크는 넘김)", P.idx === 0 && r.got === "", { r, idx: P.idx });
  r = press(laterLink, R);
  ok("띠 위 숨은 단계 링크 누르기: 다음 단계(넘김) — 나타난 링크는 뒤따르는 click 으로 열리지 않는다(linkDown)", P.idx === 1 && P.step === 1 && r.got === "" && r.eaten && !laterLink().closest(".pr-pending"), { r, idx: P.idx, step: P.step });
  back();
  H.setBlack(true);
  r = press(cell, L);
  ok("검은 화면: 띠 위 링크 누르기도 다음(열지 않는다)", P.idx === 1 && P.step === 1 && r.got === "", { r, idx: P.idx, step: P.step });
  H.setBlack(false);
  r = press(cell, { clientX: 40, button: 2 });
  ok("오른쪽 단추: 띠 위 링크에서도 이전(열지 않는다)", P.idx === 0 && r.got === "", { r, idx: P.idx });
  // 레이저 클릭(ink.js onUp → inkClick)도 같은 판정
  key(w, "l", "KeyL");
  r = press(cell, L);
  ok("레이저: 왼쪽 띠의 표 안 링크 클릭은 연다(넘기지 않는다)", toolOf(w) === "laser" && r.got === "https://example.com/cell" && P.idx === 1 && P.step === 0, { r, idx: P.idx });
  r = press(figLink, R);
  ok("레이저: 오른쪽 띠의 그림 링크 클릭은 연다(크게 보지 않는다)", r.got === "https://example.com/fig" && P.idx === 1 && P.step === 0 && !P.lightbox && hits.length === 0, { r, idx: P.idx });
  r = press(plainImg, L);
  ok("레이저: 띠 위 그림(링크 아님) 클릭은 이전", P.idx === 0 && hits.length === 0 && r.got === "", { r, idx: P.idx, n: hits.length });
  r = press(fileLink, L);
  ok("레이저: 띠 위 상대 파일 링크 클릭은 이전", P.idx === 0 && r.got === "", { r, idx: P.idx });
  r = press(laterLink, R);
  ok("레이저: 띠 위 숨은 단계 링크 클릭은 다음 단계(열지 않는다)", P.idx === 1 && P.step === 1 && r.got === "", { r, idx: P.idx, step: P.step });
  r = press(cell, { clientX: 40, button: 2 });
  ok("레이저: 오른쪽 단추는 띠 위 링크에서도 이전", P.idx === 0 && r.got === "", { r, idx: P.idx });
  key(w, "l", "KeyL");
  // 펜은 링크 위에서도 그리기다(띠 안이어도 넘기지도 열지도 않는다)
  key(w, "p", "KeyP");
  back();
  const before = page(w, 1).length;
  r = press(cell, L);
  ok("펜: 띠 위 링크 누르기는 그리기 — 열지도 넘기지도 않고 뒤따르는 click 은 먹는다", toolOf(w) === "pen" && P.idx === 1 && r.got === "" && r.eaten && page(w, 1).length === before + 1, { r, idx: P.idx, n: page(w, 1).length });
  key(w, "p", "KeyP");
  H.stop();
}

// ---- 15c. 넘긴 뒤 표시를 다시 잰다(itda-hyve#877 1회차 리뷰 — present.js rehover): 판정(sideAt)이 자리 아래 대상을 따르므로, 마우스를 그대로 둔 채
// 장·단계가 바뀌면 마지막 마우스 자리 아래 대상(document.elementFromPoint)으로 표시를 다시 잰다 — 띠 위에 열 링크가 나타나면 내리고, 사라지면 건다.
// 창 밖(mouseleave)이면 다시 재지 않고, elementFromPoint 가 없는 곳에서는 그대로 둔다(오류 없이)
{
  const w = world(), { P, H } = w, opened = [], calls = [];
  const mk = (tag, cls, kids) => { const e = new El(tag); if (cls) e.className = cls; for (const k of kids || []) e.appendChild(k); return e; };
  const a = (href, kids) => { const x = mk("a", "", kids); x.setAttribute("href", href); return x; };
  const hid = stepped(1); hid.appendChild(a("https://example.com/later"));
  const pages = [slide([mk("p")]), slide([mk("p"), hid], 1), slide([mk("p")])];
  H.start({ pages, notes: [], index: 1, ratio: "16:9", onExit() {}, onLink: h => opened.push(h) });
  const root = rootOf(w), cur = () => P.slides[P.idx];
  const later = () => P.slides[1].querySelectorAll("a").find(x => x.getAttribute("href") === "https://example.com/later");
  // 오른쪽 띠의 한 자리(x 1200, y 100) 아래 대상 — 링크 장이면 그 링크(숨은 단계여도 그 자리에 있다), 다른 장이면 그 장의 문단
  w.doc.elementFromPoint = (x, y) => { calls.push([x, y]); return P.idx === 1 ? later() : cur().querySelector("p"); };
  const next = () => root.classList.contains("pr-edge-at-next");
  fire(later(), "mousemove", { clientX: 1200, clientY: 100 });
  ok("넘긴 뒤 표시: 숨은 단계 링크 위 띠는 진하다(시작)", P.step === 0 && next(), { step: P.step, next: next() });
  let e = tap(w, later(), { clientX: 1200, clientY: 100 });
  const at = calls[calls.length - 1];
  ok("넘긴 뒤 표시: 단계가 나타나 커서 아래 열 링크가 오면 내린다(마지막 마우스 자리로 다시 잰다)", P.step === 1 && e && !next() && at && at[0] === 1200 && at[1] === 100 && opened.length === 0, { step: P.step, next: next(), at, opened });
  e = tap(w, later(), { clientX: 1200, clientY: 100 });
  ok("넘긴 뒤 표시: 그 자리 누르기는 표시대로 링크를 연다(넘기지 않는다)", P.idx === 1 && P.step === 1 && opened.join() === "https://example.com/later", { idx: P.idx, step: P.step, opened });
  key(w, "ArrowLeft", "ArrowLeft");
  ok("넘긴 뒤 표시: 거꾸로 단계로 링크가 다시 숨으면 건다", P.idx === 1 && P.step === 0 && next(), { idx: P.idx, step: P.step, next: next() });
  key(w, "ArrowRight", "ArrowRight");
  ok("넘긴 뒤 표시: 키로 단계가 나타나도 내린다", P.step === 1 && !next(), { step: P.step, next: next() });
  key(w, "ArrowRight", "ArrowRight");
  ok("넘긴 뒤 표시: 장이 바뀌어 링크가 사라지면 건다", P.idx === 2 && next(), { idx: P.idx, next: next() });
  key(w, "ArrowLeft", "ArrowLeft"); // 링크 장 마지막 단계로 — 링크가 나타나 있어 내린다
  ok("넘긴 뒤 표시: 링크 장으로 돌아오면 내린다", P.idx === 1 && P.step === 1 && !next(), { idx: P.idx, step: P.step, next: next() });
  runTimers(); // 나가는 장 정리(OUT_MS)에서 한 번 더 잰다 — 같은 값
  ok("넘긴 뒤 표시: 나가는 장 정리 뒤에도 판정과 같다", !next(), next());
  fire(root, "mouseleave", {});
  const n0 = calls.length;
  key(w, "ArrowLeft", "ArrowLeft");
  ok("넘긴 뒤 표시: 창 밖(mouseleave)이면 다시 재지 않는다", P.step === 0 && !next() && calls.length === n0, { step: P.step, next: next(), calls: calls.length - n0 });
  fire(later(), "mousemove", { clientX: 1200, clientY: 100 });
  delete w.doc.elementFromPoint;
  key(w, "ArrowRight", "ArrowRight");
  ok("넘긴 뒤 표시: elementFromPoint 가 없으면 그대로 둔다(오류 없이)", P.step === 1 && next(), { step: P.step, next: next() });
  H.stop();
}

// ---- 16. 노트 표지 점(itda-doc#126 — present.js 머리 주석 「노트 표지 점」·paintHint): 지금 장에 노트가 있고 노트 칸이 닫혀 있을 때만 .on 이다.
// 노트 없는 장·노트 열림·한눈에 보기·검은 화면·크게 보기에서는 숨고, 장 넘김(next·prev·jump·show·거꾸로 단계)을 따라간다. 점 누르기·Enter·Space 는
// 노트를 열고(P.showNotes) 장을 넘기지 않으며 판서 획이 되지 않는다. 청중 열기·보드 발표에는 점이 없고, stop 뒤 남지 않는다.
// 판정은 클래스(.on)·aria-hidden·tabindex·P.showNotes·P.idx 다(CSS 모양·움직임은 TestPresentNoteHintCSS 가 규칙 글로 본다).
{
  const w = world(), { P, H } = w;
  w.win.ItdaLightbox = { SEL: "img", create(root, o) {
    const el = root.appendChild(new El("div")); el.className = "pr-lightbox";
    let on = false;
    return { el, open() { on = true; o.onOpen("img", 1); }, close() { if (on) { on = false; o.onClose(); } }, onScrollbar: () => false, relayout() {} };
  } };
  // 0 노트(단계 1) · 1 노트 없음 · 2 노트(그림 — 크게 보기) · 3 노트 없음(빈 글)
  const pages = [slide([], 1), slide([]), slide([img()]), slide([])];
  H.start({ pages, notes: ["<p>영</p>", "", "<p>이</p>", ""], index: 0, ratio: "16:9", onExit() {} });
  const root = rootOf(w), hint = root.querySelector(".pr-note-hint");
  const lit = () => !!hint && hint.classList.contains("on");
  const hidden = () => !!hint && !hint.classList.contains("on") && hint.getAttribute("aria-hidden") === "true" && hint.getAttribute("tabindex") === "-1";
  const shown = () => lit() && hint.getAttribute("aria-hidden") === undefined && hint.getAttribute("tabindex") === undefined;
  ok("표지 점: 발표자 화면에 단추 하나(type button·aria-label·title 「노트 보기 (N)」)", root.querySelectorAll(".pr-note-hint").length === 1 && hint.tag === "button" && hint.type === "button"
    && hint.getAttribute("aria-label") === "노트 보기 (N)" && hint.title === "노트 보기 (N)", hint && [hint.tag, hint.type, hint.title]);
  ok("표지 점: 노트 있는 첫 장에서 켜져 있다(aria-hidden·tabindex 없음)", shown(), hint && hint.className);
  H.next();
  ok("표지 점: 같은 장 단계 넘김에도 켜진 채", P.idx === 0 && P.step === 1 && shown(), [P.idx, P.step]);
  H.next();
  ok("표지 점: 노트 없는 장으로 넘기면 숨는다(aria-hidden·tabindex -1)", P.idx === 1 && hidden(), hint.className);
  H.next();
  ok("표지 점: 다음 노트 있는 장에서 다시 켜진다", P.idx === 2 && shown());
  H.next();
  ok("표지 점: 노트가 빈 글인 장은 노트 없음이다", P.idx === 3 && hidden());
  H.prev(); H.prev();
  ok("표지 점: 이전으로 노트 없는 장", P.idx === 1 && hidden());
  H.prev();
  ok("표지 점: 거꾸로 넘겨 앞 장의 마지막 단계로 와도 켜진다", P.idx === 0 && P.step === 1 && shown(), [P.idx, P.step]);
  H.jump(3);
  ok("표지 점: jump 로 노트 없는 장", P.idx === 3 && hidden());
  H.jump(2);
  ok("표지 점: jump 로 노트 있는 장", P.idx === 2 && shown());
  H.show({ i: 1 });
  ok("표지 점: show 로 노트 없는 장", P.idx === 1 && hidden());
  H.show({ i: 0 });
  ok("표지 점: show 로 노트 있는 장", P.idx === 0 && shown());
  // 노트 칸 열기·닫기(N 키·setNotes)
  key(w, "n", "KeyN");
  ok("표지 점: N 으로 노트를 열면 숨는다", P.showNotes && hidden());
  H.jump(2);
  ok("표지 점: 노트를 연 채 노트 있는 장으로 가도 숨은 채", P.idx === 2 && P.showNotes && hidden(), P.idx);
  key(w, "n", "KeyN");
  ok("표지 점: N 으로 노트를 닫으면 다시 켜진다", !P.showNotes && shown());
  H.setNotes(true);
  ok("표지 점: setNotes(true) 면 숨는다", hidden());
  H.setNotes(false);
  ok("표지 점: setNotes(false) 면 켜진다", shown());
  H.setDock(true);
  ok("표지 점: 붙인 칸(도킹)으로 바꿔도 노트가 닫혀 있으면 켜진 채", P.noteDock && !P.showNotes && shown());
  H.setDock(false);
  // 한눈에 보기·검은 화면·크게 보기
  key(w, "g", "KeyG");
  ok("표지 점: 한눈에 보기(G) 동안 숨는다", P.grid && hidden());
  key(w, "Escape", "Escape");
  ok("표지 점: 한눈에 보기를 닫으면 다시 켜진다", !P.grid && P.on && shown());
  key(w, "b", "KeyB");
  ok("표지 점: 검은 화면(B) 동안 숨는다", P.black && hidden());
  key(w, "b", "KeyB");
  ok("표지 점: 검은 화면을 걷으면 다시 켜진다", !P.black && shown());
  H.setBlack(true);
  ok("표지 점: setBlack(true) 도 숨긴다", hidden());
  H.setBlack(false);
  H.jump(2);
  tap(w, P.slides[2].querySelector("img"), { clientX: 640 });
  ok("표지 점: 크게 보기 동안 숨는다", P.lightbox === "img" && hidden(), P.lightbox);
  H.closeLightbox();
  ok("표지 점: 크게 보기를 닫으면 다시 켜진다", !P.lightbox && shown());
  tap(w, P.slides[2].querySelector("img"), { clientX: 640 });
  H.jump(0); H.jump(2);
  ok("표지 점: 크게 보기 중 장이 바뀌면 크게 보기는 닫히고 점은 새 장을 따른다", P.idx === 2 && !P.lightbox && shown(), P.lightbox);
  // 점 누르기: 노트가 열리고, 넘기지 않으며(오른쪽 가장자리 x 에서도), 뒤따르는 click 을 창이 먹지 않는다
  const at = P.idx;
  const eaten = tap(w, hint, { clientX: 1260, clientY: 20 });
  fire(hint, "click", { clientX: 1260, clientY: 20 });
  ok("표지 점 누르기: 노트가 열리고 점이 숨는다", P.showNotes && hidden());
  ok("표지 점 누르기: 다음 장으로 넘기지 않는다(오른쪽 가장자리 자리여도)", P.idx === at && P.step === 0, [P.idx, P.step]);
  ok("표지 점 누르기: 뒤따르는 click 을 창 붙잡기 단계가 먹지 않는다", !eaten);
  H.setNotes(false);
  const r = fire(hint, "mousedown", { button: 2, buttons: 2, clientX: 1260, clientY: 20 });
  ok("표지 점 위 오른쪽 단추: 이전으로 넘기지 않는다", P.idx === at && r, P.idx);
  // 판서 펜이 켜진 동안: 점 위 끌기는 획이 아니고 누르면 노트가 열린다(비교 — 슬라이드 위 끌기는 획이다)
  key(w, "p", "KeyP");
  const n0 = page(w, at).length;
  drag(w, hint, line(1250, 20, 4));
  fire(hint, "click", { clientX: 1280, clientY: 20 });
  ok("표지 점 + 펜: 점 위 끌기는 획을 남기지 않고 노트를 연다", page(w, at).length === n0 && P.showNotes && P.idx === at, [page(w, at).length, n0, P.idx]);
  H.setNotes(false);
  drag(w, P.slides[at], line(300, 300, 4));
  ok("표지 점 + 펜(비교): 슬라이드 위 끌기는 획이다", page(w, at).length === n0 + 1, page(w, at).length);
  key(w, "p", "KeyP");
  // 키보드: 점에 포커스가 있을 때 Enter·Space 는 노트 열기(넘기지 않는다), 점이 숨었으면 보통 키(다음)
  for (const [name, k] of [["Enter", "Enter"], ["Space", " "]]) {
    H.setNotes(false);
    const e = key(w, k, k === " " ? "Space" : "Enter", { target: hint });
    ok("표지 점 키보드: " + name + " 은 노트를 열고 넘기지 않는다", P.showNotes && P.idx === at && P.step === 0 && hidden() && e.dp, [P.showNotes, P.idx]);
  }
  H.setNotes(false);
  H.jump(3);
  key(w, "Enter", "Enter", { target: hint });
  ok("표지 점 키보드: 점이 숨은 장(노트 없음)에서 Enter 는 보통 키 — 노트를 열지 않는다", !P.showNotes, P.showNotes);
  H.jump(2);
  // 리뷰 [1]: 점 누르기는 포커스를 받지 않는다 — mousedown 만 하고 click 없이(밖으로 끌어 놓기) 끝나도 Space 는 넘김이다.
  // 가짜 DOM 은 포커스를 옮기지 않으므로 브라우저 규칙(mousedown 기본 동작을 막지 않으면 단추가 포커스를 받는다)을 여기서 흉내 낸다
  w.doc.activeElement = w.body;
  const md = fire(hint, "mousedown", { button: 0, buttons: 1, clientX: 1260, clientY: 20 });
  if (!md.defaultPrevented) w.doc.activeElement = hint;
  ok("표지 점 mousedown: 기본 동작(포커스 받기)을 막는다", md.defaultPrevented && w.doc.activeElement !== hint);
  const at2 = P.idx;
  key(w, " ", "Space", { target: w.doc.activeElement });
  ok("표지 점 mousedown 뒤 click 없이 Space: 노트를 열지 않고 넘긴다", P.idx === at2 + 1 && !P.showNotes, [P.idx, P.showNotes]);
  // 점이 숨을 때 포커스가 점에 있으면 푼다(리뷰 [1] 나안 일부)
  H.jump(2);
  let blurs = 0;
  hint.blur = () => { blurs++; if (w.doc.activeElement === hint) w.doc.activeElement = w.body; };
  w.doc.activeElement = hint;
  H.jump(3);
  ok("표지 점: 숨을 때 포커스가 점에 있으면 푼다", blurs === 1 && w.doc.activeElement === w.body && hidden(), blurs);
  H.jump(2);
  ok("표지 점: 포커스가 점에 없으면 숨어도 blur 를 부르지 않는다", (H.jump(3), blurs === 1), blurs);
  H.jump(2);
  // 리뷰 [4]: 레이저를 켠 채 점 위로 움직이면 레이저 커서를 그리지 않는다(ink.js BLOCKED). 비교 — 슬라이드 위에서는 커서(끝 빛 채우기 하나 — itda-doc#158)를 그린다
  key(w, "l", "KeyL");
  const lc = () => rootOf(w).querySelector(".ink-laser").ctx.paints.filter(p => p.op === "fill").length;
  fire(P.slides[2], "pointermove", { clientX: 300, clientY: 300 });
  runRaf(w);
  ok("표지 점 + 레이저(비교): 슬라이드 위에서는 레이저 커서를 그린다", lc() === 1, lc());
  fire(hint, "pointermove", { clientX: 1260, clientY: 20 });
  runRaf(w);
  ok("표지 점 + 레이저: 점 위에서는 레이저 커서를 그리지 않는다", lc() === 0, lc());
  key(w, "l", "KeyL");
  // stop 뒤 남지 않는다
  H.stop();
  ok("표지 점: stop 뒤 화면에 남지 않는다", !w.body.querySelector(".pr-note-hint") && !rootOf(w));
  ok("표지 점: stop 뒤 떨어진 점 click 은 아무것도 하지 않는다(던지지 않고 P.showNotes 그대로)", (() => { try { fire(hint, "click", {}); return true; } catch (e) { return false; } })() && !P.showNotes, P.showNotes);
  // 노트가 하나도 없는 문서: 단추는 있어도 켜지지 않는다
  H.start({ pages: [slide([]), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {} });
  const h2 = rootOf(w).querySelector(".pr-note-hint");
  ok("표지 점: 노트 없는 문서에서는 켜지지 않는다", !!h2 && !h2.classList.contains("on"));
  H.next();
  ok("표지 점: 노트 없는 문서에서 넘겨도 켜지지 않는다", !h2.classList.contains("on"));
  H.stop();
  // 다시 열면 새 점이고 첫 장 노트를 따른다(지난 발표의 노트 열림을 물려받지 않는다)
  H.start({ pages: [slide([]), slide([])], notes: ["", "<p>일</p>"], index: 1, ratio: "16:9", onExit() {} });
  const h3 = rootOf(w).querySelector(".pr-note-hint");
  ok("표지 점: 다시 열면 시작 장(노트 있음)에서 켜진다", h3 !== hint && h3.classList.contains("on") && !P.showNotes);
  H.stop();
  // 청중 열기·보드 발표에는 점이 없다
  H.start({ pages: [slide([]), slide([])], notes: ["<p>영</p>", "<p>일</p>"], index: 0, ratio: "16:9", onExit() {}, audience: true, onState() {} });
  ok("표지 점: 청중 열기에는 없다", !rootOf(w).querySelector(".pr-note-hint"));
  H.show({ i: 1 });
  ok("표지 점: 청중 열기에서 넘겨도 생기지 않는다", !rootOf(w).querySelector(".pr-note-hint"));
  H.stop();
  H.startBoard({ page: slide([]), ratio: "16:9", onExit() {} });
  ok("표지 점: 보드 발표에는 없다", !rootOf(w).querySelector(".pr-note-hint"));
  H.setBlack(true); H.setBlack(false);
  ok("표지 점: 보드 발표의 검은 화면 켜고 끄기에도 생기지 않는다", !rootOf(w).querySelector(".pr-note-hint"));
  H.stop();
}

// ---- 16b. 노트·목차 닫기 단추(itda-doc#159 — present.js 머리 주석 「닫기 단추」·closeBtn): 머리 끝의 × 는 setNotes(false)·setToc(false) 와 같다.
// 누르기는 넘김(오른쪽 가장자리 자리여도)·판서 획·머리 끌기가 아니고, 포커스를 받지 않고 남기지도 않는다. 닫은 뒤 N·T 로 다시 연다.
// 청중 열기·보드 발표에는 노트·목차가 없어 단추도 없다. 판정은 P.showNotes·P.showToc·뿌리 클래스·P.idx·획 수·끌기 리스너다.
{
  const w = world(), { P, H } = w;
  const pages = [slide([]), slide([]), slide([])];
  H.start({ pages, notes: ["<p>영</p>", "<p>일</p>", ""], index: 0, ratio: "16:9", onExit() {} });
  const root = rootOf(w);
  const nClose = root.querySelector(".pr-notes-head .pr-close"), tClose = root.querySelector(".pr-toc-head .pr-close");
  ok("닫기 단추: 노트·목차 머리에 하나씩(button·type button)", root.querySelectorAll(".pr-close").length === 2 && !!nClose && !!tClose
    && nClose.tag === "button" && nClose.type === "button" && tClose.tag === "button" && tClose.type === "button", root.querySelectorAll(".pr-close").length);
  ok("닫기 단추: 접근성 이름 「노트 닫기」·「목차 닫기」, title 에 단축키(N·T)", nClose.getAttribute("aria-label") === "노트 닫기" && nClose.title === "노트 닫기 (N)"
    && tClose.getAttribute("aria-label") === "목차 닫기" && tClose.title === "목차 닫기 (T)", [nClose.title, tClose.title]);
  ok("닫기 단추: 머리의 마지막 자식(오른쪽 끝)", nClose.parentNode.kids[nClose.parentNode.kids.length - 1] === nClose && tClose.parentNode.kids[tClose.parentNode.kids.length - 1] === tClose);
  let blurs = 0;
  for (const b of [nClose, tClose]) b.blur = () => { blurs++; if (w.doc.activeElement === b) w.doc.activeElement = w.body; };
  const moves = () => (w.doc.on.mousemove || []).length;
  // 노트: N 으로 열고 × 를 오른쪽 가장자리 자리에서 누른다
  key(w, "n", "KeyN");
  ok("닫기 단추(노트): N 으로 연다", P.showNotes && root.classList.contains("pr-notes-on"));
  const at = P.idx, card = JSON.stringify(P.card), m0 = moves();
  w.doc.activeElement = w.body;
  const md = fire(nClose, "mousedown", { button: 0, buttons: 1, clientX: 1260, clientY: 20 });
  if (!md.defaultPrevented) w.doc.activeElement = nClose; // 브라우저 규칙 흉내 — 막지 않으면 단추가 포커스를 받는다
  ok("닫기 단추(노트) mousedown: 포커스 받기를 막고 머리 끌기를 시작하지 않는다", md.defaultPrevented && w.doc.activeElement !== nClose && moves() === m0 && !root.classList.contains("pr-moving"),
    { dp: md.defaultPrevented, moves: moves() - m0 });
  fire(nClose, "mouseup", { button: 0, clientX: 1260, clientY: 20 });
  const eaten = tap(w, nClose, { clientX: 1260, clientY: 20 });
  fire(nClose, "click", { clientX: 1260, clientY: 20 });
  ok("닫기 단추(노트) 누르기: 노트가 닫힌다(P.showNotes 거짓·pr-notes-on 없음)", !P.showNotes && !root.classList.contains("pr-notes-on"), P.showNotes);
  ok("닫기 단추(노트) 누르기: 넘기지 않는다(오른쪽 가장자리 자리여도)", P.idx === at && P.step === 0, [P.idx, P.step]);
  ok("닫기 단추(노트) 누르기: 뒤따르는 click 을 창 붙잡기 단계가 먹지 않는다", !eaten);
  ok("닫기 단추(노트) 누르기: 카드가 옮겨지지 않고 끌기 리스너가 남지 않는다", JSON.stringify(P.card) === card && moves() === m0 && !root.classList.contains("pr-moving"));
  ok("닫기 단추(노트) 누르기: 누른 뒤 blur 한다", blurs === 1, blurs);
  ok("닫기 단추(노트): 닫은 장에 노트가 있으면 표지 점이 다시 켜진다", root.querySelector(".pr-note-hint").classList.contains("on"));
  key(w, "n", "KeyN");
  ok("닫기 단추(노트): 닫은 뒤 N 으로 다시 연다", P.showNotes && root.classList.contains("pr-notes-on"));
  // 오른쪽 단추 누르기는 이전이 아니다
  H.jump(1);
  fire(nClose, "mousedown", { button: 2, buttons: 2, clientX: 1260, clientY: 20 });
  ok("닫기 단추(노트) 위 오른쪽 단추: 이전으로 넘기지 않는다", P.idx === 1 && P.showNotes, P.idx);
  // 붙인 칸(도킹)에서도 같다
  H.setDock(true);
  fire(nClose, "click", {});
  ok("닫기 단추(노트): 붙인 칸에서도 닫는다", !P.showNotes && P.noteDock);
  H.setDock(false);
  // 판서 펜이 켜진 동안: 단추 위 끌기는 획이 아니고 누르면 닫힌다(비교 — 슬라이드 위 끌기는 획이다)
  H.setNotes(true);
  key(w, "p", "KeyP");
  const n0 = page(w, P.idx).length;
  drag(w, nClose, line(1250, 20, 4));
  fire(nClose, "click", { clientX: 1280, clientY: 20 });
  ok("닫기 단추(노트) + 펜: 단추 위 끌기는 획을 남기지 않고 노트를 닫는다", page(w, P.idx).length === n0 && !P.showNotes && P.idx === 1, [page(w, P.idx).length, n0, P.idx]);
  drag(w, P.slides[P.idx], line(300, 300, 4));
  ok("닫기 단추(노트) + 펜(비교): 슬라이드 위 끌기는 획이다", page(w, P.idx).length === n0 + 1, page(w, P.idx).length);
  key(w, "p", "KeyP");
  // 목차: T 로 열고 × 로 닫는다
  key(w, "t", "KeyT");
  ok("닫기 단추(목차): T 로 연다", P.showToc && root.classList.contains("pr-toc-on"));
  const at2 = P.idx, tcard = JSON.stringify(P.tocCard), m1 = moves(), b0 = blurs;
  const tmd = fire(tClose, "mousedown", { button: 0, buttons: 1, clientX: 1260, clientY: 20 });
  ok("닫기 단추(목차) mousedown: 포커스 받기를 막고 머리 끌기를 시작하지 않는다", tmd.defaultPrevented && moves() === m1 && !root.classList.contains("pr-moving"), moves() - m1);
  fire(tClose, "mouseup", { button: 0, clientX: 1260, clientY: 20 });
  const teaten = tap(w, tClose, { clientX: 1260, clientY: 20 });
  fire(tClose, "click", { clientX: 1260, clientY: 20 });
  ok("닫기 단추(목차) 누르기: 목차가 닫힌다(P.showToc 거짓·pr-toc-on 없음)", !P.showToc && !root.classList.contains("pr-toc-on"), P.showToc);
  ok("닫기 단추(목차) 누르기: 넘기지 않고 click 을 먹지 않으며 카드가 옮겨지지 않는다", P.idx === at2 && P.step === 0 && !teaten && JSON.stringify(P.tocCard) === tcard && moves() === m1,
    [P.idx, teaten]);
  ok("닫기 단추(목차) 누르기: 누른 뒤 blur 한다", blurs === b0 + 1, blurs - b0);
  key(w, "t", "KeyT");
  ok("닫기 단추(목차): 닫은 뒤 T 로 다시 연다", P.showToc && root.classList.contains("pr-toc-on"));
  H.setTocDock(true);
  fire(tClose, "click", {});
  ok("닫기 단추(목차): 붙인 칸에서도 닫는다", !P.showToc && P.tocDock);
  H.setTocDock(false);
  // 펜이 켜진 동안 목차 단추 위 끌기도 획이 아니다
  H.setToc(true);
  key(w, "p", "KeyP");
  const n1 = page(w, P.idx).length;
  drag(w, tClose, line(40, 20, 4));
  fire(tClose, "click", {});
  ok("닫기 단추(목차) + 펜: 단추 위 끌기는 획을 남기지 않고 목차를 닫는다", page(w, P.idx).length === n1 && !P.showToc, page(w, P.idx).length);
  key(w, "p", "KeyP");
  // 노트·목차를 함께 연 채 하나만 닫으면 다른 하나는 그대로다
  H.setNotes(true); H.setToc(true);
  fire(nClose, "click", {});
  ok("닫기 단추: 노트를 닫아도 목차는 그대로", !P.showNotes && P.showToc);
  H.setNotes(true);
  fire(tClose, "click", {});
  ok("닫기 단추: 목차를 닫아도 노트는 그대로", P.showNotes && !P.showToc);
  H.stop();
  ok("닫기 단추: stop 뒤 떨어진 단추 click 은 던지지 않는다", (() => { try { fire(nClose, "click", {}); fire(tClose, "click", {}); return true; } catch (e) { return false; } })());
  // 청중 열기·보드 발표에는 노트·목차가 없어 닫기 단추도 없다
  H.start({ pages: [slide([]), slide([])], notes: ["<p>영</p>", "<p>일</p>"], index: 0, ratio: "16:9", onExit() {}, audience: true, onState() {} });
  ok("닫기 단추: 청중 열기에는 노트·목차·닫기 단추가 없다", !rootOf(w).querySelector(".pr-close") && !rootOf(w).querySelector(".pr-notes") && !rootOf(w).querySelector(".pr-toc"));
  H.stop();
  H.startBoard({ page: slide([]), ratio: "16:9", onExit() {} });
  ok("닫기 단추: 보드 발표에는 노트·목차·닫기 단추가 없다", !rootOf(w).querySelector(".pr-close") && !rootOf(w).querySelector(".pr-notes") && !rootOf(w).querySelector(".pr-toc"));
  H.stop();
}

// ---- 17. 꺼내기·되살리기(ink.js 「꺼내기·되살리기」): dump 는 장별 지금 획(판 번호 v)을 JSON 글로, load 는 모두 맞을 때만 그 키의 판서를 갈아 끼운다.
{
  const w = world(), { H, I, P } = w;
  ok("보관: 판서가 없는 키는 빈 pages 다(책을 만들지 않는다)", I.dump("keep-none") === JSON.stringify({ v: 1, pages: [] }));
  open(w, { inkKey: "keep-a" });
  key(w, "p", "KeyP");
  drag(w, P.slides[0], line(100, 300, 8));
  drag(w, P.slides[0], [[400, 100], [420, 130], [450, 170]], { pointerType: "pen", pressure: 0.8 });
  key(w, "h", "KeyH");
  H.next();
  drag(w, P.slides[1], line(100, 340, 6));
  key(w, "z", "KeyZ", { metaKey: true }); // 되돌리기 — 형광펜이 빠진다
  key(w, "z", "KeyZ", { metaKey: true, shiftKey: true }); // 다시 실행 — 돌아온다
  const before = P.slides.map(inkOf);
  const j = I.dump("keep-a"), d = JSON.parse(j);
  ok("보관: 판 번호 1·장 번호 차례·획 있는 장만", d.v === 1 && d.pages.map(p => p.at).join() === "0,1" && d.pages[0].strokes.length === 2 && d.pages[1].strokes.length === 1, d.pages.map(p => [p.at, p.strokes.length]));
  ok("보관: 획은 도구·색·굵기·점·필압만 담는다(id·상자·되돌리기 칸 없음)", d.pages[0].strokes.every(s => Object.keys(s).join() === "tool,color,width,pts,press") && d.pages[0].strokes[0].press === null
    && Array.isArray(d.pages[0].strokes[1].press) && !("undo" in d.pages[0]), d.pages[0].strokes.map(s => Object.keys(s)));
  H.stop();
  // 다른 표면(새 world — 새로 띄운 앱)에서 되살리기: 발표 전에 load → 시작하면 같은 층이 그려진다
  const w2 = world();
  ok("보관: 새 표면에서 load 는 참이다", w2.I.load("keep-a", j) === true);
  ok("보관: 되살린 판서를 다시 꺼내면 같은 글이다(왕복)", w2.I.dump("keep-a") === j);
  open(w2, { inkKey: "keep-a" });
  ok("보관: 다시 발표하면 같은 장에 같은 경로로 그린다", JSON.stringify(w2.P.slides.map(inkOf)) === JSON.stringify(before) && before[0].length === 2, { a: before, b: w2.P.slides.map(inkOf) });
  ok("보관: 되살린 판서는 되돌리기가 빈 채로 시작한다", w2.I.pageOf(w2.H.ink().book, 0).undo.length === 0);
  // 되살린 뒤 그은 획은 이어지고 되돌리기도 그 획만 걷는다
  key(w2, "p", "KeyP");
  drag(w2, w2.P.slides[0], line(100, 600, 4));
  key(w2, "z", "KeyZ", { metaKey: true });
  ok("보관: 되살린 뒤의 되돌리기는 새 획만 걷는다", page(w2, 0).length === 2);
  // 발표 중에 load — 진행 중인 획을 확정한 뒤 갈아 끼우고 층을 다시 그린다
  fire(w2.P.slides[0], "pointerdown", { buttons: 1, clientX: 600, clientY: 500 });
  fire(w2.P.slides[0], "pointermove", { buttons: 1, clientX: 640, clientY: 520 });
  ok("보관: 발표 중 load(빈 판서)는 참이고 층을 비운다", w2.I.load("keep-a", JSON.stringify({ v: 1, pages: [] })) === true && w2.P.slides.every(pg => inkOf(pg).length === 0) && !w2.H.ink().drawing(),
    w2.P.slides.map(inkOf));
  ok("보관: 발표 중 load 뒤 막대의 되돌리기·전부 지우기가 꺼진다", (() => { const bar = rootOf(w2).querySelector(".pr-ink-bar"); return bar.querySelectorAll(".pr-ink-act").slice(0, 3).every(b => b.disabled); })());
  ok("보관: 발표 중 load 로 다시 채운다", w2.I.load("keep-a", j) === true && JSON.stringify(w2.P.slides.map(inkOf)) === JSON.stringify(before));
  // 깨진 입력·모르는 판·틀린 모양은 아무것도 바꾸지 않는다
  const bad = {
    "빈 글": "", "깨진 JSON": "{\"v\":1,", "배열": "[]", "판 없음": JSON.stringify({ pages: [] }), "모르는 판 2": JSON.stringify({ v: 2, pages: [] }), "판이 글": JSON.stringify({ v: "1", pages: [] }),
    "pages 아님": JSON.stringify({ v: 1, pages: {} }), "장 번호 음수": JSON.stringify({ v: 1, pages: [{ at: -1, strokes: [] }] }),
    "겹친 장": JSON.stringify({ v: 1, pages: [{ at: 0, strokes: [] }, { at: 0, strokes: [] }] }),
    "모르는 도구": JSON.stringify({ v: 1, pages: [{ at: 0, strokes: [{ tool: "marker", color: 0, width: 1, pts: [1, 2], press: null }] }] }),
    "색 범위 밖": JSON.stringify({ v: 1, pages: [{ at: 0, strokes: [{ tool: "pen", color: 99, width: 1, pts: [1, 2], press: null }] }] }),
    "홀수 좌표": JSON.stringify({ v: 1, pages: [{ at: 0, strokes: [{ tool: "pen", color: 0, width: 1, pts: [1, 2, 3], press: null }] }] }),
    "점 없음": JSON.stringify({ v: 1, pages: [{ at: 0, strokes: [{ tool: "pen", color: 0, width: 1, pts: [], press: null }] }] }),
    "필압 수 다름": JSON.stringify({ v: 1, pages: [{ at: 0, strokes: [{ tool: "pen", color: 0, width: 1, pts: [1, 2, 3, 4], press: [0.5] }] }] }),
    "글 색": JSON.stringify({ v: 1, pages: [{ at: 0, strokes: [{ tool: "pen", color: "red", width: 1, pts: [1, 2], press: null }] }] }),
  };
  for (const [name, s] of Object.entries(bad)) ok("보관: " + name + " — false 이고 판서는 그대로", w2.I.load("keep-a", s) === false && w2.I.dump("keep-a") === j, name);
  ok("보관: 글이 아닌 입력·키 없음은 false", w2.I.load("keep-a", { v: 1, pages: [] }) === false && w2.I.load("", j) === false && w2.I.dump("keep-a") === j);
  // 상한: 문서 합계가 LIMIT 를 넘는 판서는 받지 않는다(앞 장까지 맞아도 하나도 바꾸지 않는다)
  const big = n => ({ tool: "pen", color: 0, width: 1, pts: Array.from({ length: n * 2 }, (_, i) => i % 1000), press: null });
  const over = JSON.stringify({ v: 1, pages: [{ at: 0, strokes: [big(1)] }, { at: 1, strokes: [big(I.LIMIT.points)] }] });
  ok("보관: 점 상한을 넘으면 false 이고 그대로", w2.I.load("keep-a", over) === false && w2.I.dump("keep-a") === j);
  const many = JSON.stringify({ v: 1, pages: [{ at: 0, strokes: Array.from({ length: I.LIMIT.strokes + 1 }, () => big(1)) }] });
  ok("보관: 획 상한을 넘으면 false", w2.I.load("keep-a", many) === false && w2.I.dump("keep-a") === j);
  const full = JSON.stringify({ v: 1, pages: [{ at: 3, strokes: [big(I.LIMIT.points)] }] });
  ok("보관: 상한 그대로는 받고, 없는 장(문서가 줄었다)의 판서는 모델에만 남는다", w2.I.load("keep-a", full) === true && w2.P.slides.every(pg => inkOf(pg).length === 0) && w2.I.dump("keep-a") === full);
  w2.H.stop();
  // 미리보기 층이 붙은 키를 load 하면 그 층을 뗀다
  const w3 = world(), pv = [slide([]), slide([])];
  w3.I.load("keep-p", JSON.stringify({ v: 1, pages: [{ at: 0, strokes: [big(3)] }] }));
  ok("보관: 미리보기가 되살린 판서를 그린다", w3.I.preview("keep-p", pv, [1280, 720]) === 1);
  w3.I.load("keep-p", JSON.stringify({ v: 1, pages: [] }));
  ok("보관: load 하면 그 키의 미리보기 층을 뗀다", pv.every(pg => !pg.kids.some(k => k.classList.contains("ink-preview"))));
}

// ---- 18. 모든 장 지우기(itda-doc#162 — ink.js 「모든 장 지우기」): 「전부 지우기」 짧은 탭·X 는 이 장, 길게 누르기(터치·펜)·⇧X 는 막대 안 확인 뒤 모든 장.
// 취소·4초 만료·Esc·도구 바꿈은 아무것도 지우지 않는다. 판서가 없으면 확인을 띄우지 않는다. 되돌리기·다시 실행은 한 번에 모든 장. 중계는 장마다 ["c", 장] 한 묶음(k clear)이고
// 청중(view)도 같은 결과다. 길게 누른 뒤의 click 은 먹는다. 판서 도구와 섞이지 않는다
async function clearAllCases() {
  const tick = () => new Promise(r => setImmediate(r));
  const pump = async () => { for (let k = 0; k < 8; k++) { runTimers(); await tick(); } };
  const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want });
  const touchAt = { pointerType: "touch", pointerId: 31, clientX: 900, clientY: 30 };
  const pw = world(), { P } = pw, sent = [];
  open(pw, { inkKey: "all" });
  pw.I.relay("all", { ink: j => { sent.push(j); return ""; }, laser() {} });
  await pump();
  const aw = world();
  aw.H.start({ pages: [slide([]), slide([]), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {}, audience: true, onState() {} });
  const feed = () => { for (const j of sent.splice(0)) aw.H.inkView().apply(j); runRaf(aw); };
  const bar = () => rootOf(pw).querySelector(".pr-ink-bar");
  const clearBtn = () => bar().querySelectorAll(".pr-ink-act")[2];
  const counts = () => [0, 1, 2].map(i => page(pw, i).length);
  const shown = w => w.P.slides.map(pg => inkOf(pg).length);
  const asking = () => bar().classList.contains("asking");
  // 판서가 없으면: ⇧X·길게 누르기 모두 확인을 띄우지 않고 단추는 꺼져 있다
  key(pw, "p", "KeyP");
  key(pw, "X", "KeyX", { shiftKey: true });
  fire(clearBtn(), "pointerdown", touchAt);
  runTimers();
  fire(clearBtn(), "pointerup", touchAt);
  ok("모든 장: 판서가 없으면 ⇧X·길게 누르기가 확인을 띄우지 않고 단추는 꺼져 있다", !asking() && clearBtn().disabled && pw.H.ink().askAll() === false);
  // 장 0·1 에 그리고 장 0 으로 돌아온다
  drag(pw, P.slides[0], line(100, 300, 6));
  drag(pw, P.slides[0], line(100, 400, 6));
  pw.H.next();
  runTimers();
  drag(pw, P.slides[1], line(200, 300, 6));
  pw.H.prev();
  runTimers();
  await pump();
  feed();
  eq("모든 장: 바탕 — 장 0 에 둘·장 1 에 하나, 청중도 같다", [counts(), shown(aw)], [[2, 1, 0], [2, 1, 0]]);
  // 짧은 탭(터치 down·up 뒤 click)은 이 장만
  fire(clearBtn(), "pointerdown", touchAt);
  fire(clearBtn(), "pointerup", touchAt);
  fire(clearBtn(), "click", {});
  eq("모든 장: 「전부 지우기」 짧은 탭은 이 장만 지운다", counts(), [0, 1, 0]);
  key(pw, "z", "KeyZ", { metaKey: true });
  eq("모든 장: 이 장 지우기는 되돌리기로 이 장만 돌아온다(대조)", counts(), [2, 1, 0]);
  ok("모든 장: 이 장이 비어도 다른 장에 판서가 있으면 단추가 켜진다", (() => { pw.H.next(); runTimers(); pw.H.next(); runTimers(); const on = !clearBtn().disabled; pw.H.prev(); runTimers(); pw.H.prev(); runTimers(); return on; })());
  // 취소 세 길 — 「취소」·4초 만료·Esc. 아무것도 지우지 않고 도구는 그대로
  key(pw, "X", "KeyX", { shiftKey: true });
  ok("모든 장: ⇧X 는 확인을 띄우고 아직 지우지 않는다", asking() && JSON.stringify(counts()) === "[2,1,0]");
  fire(bar().querySelector(".pr-ink-ask-no"), "click", {});
  ok("모든 장: 「취소」 는 확인을 닫고 지우지 않는다", !asking() && JSON.stringify(counts()) === "[2,1,0]");
  key(pw, "X", "KeyX", { shiftKey: true });
  runTimers();
  ok("모든 장: 4초 안에 고르지 않으면 닫히고 지우지 않는다", !asking() && JSON.stringify(counts()) === "[2,1,0]");
  key(pw, "X", "KeyX", { shiftKey: true });
  key(pw, "Escape", "Escape");
  ok("모든 장: Esc 는 확인만 닫는다(지우지 않고 도구는 켜진 채)", !asking() && JSON.stringify(counts()) === "[2,1,0]" && pw.H.ink().tool() === "pen");
  key(pw, "X", "KeyX", { shiftKey: true });
  key(pw, "h", "KeyH");
  ok("모든 장: 확인이 떠 있는 동안 도구를 바꾸면 취소다", !asking() && JSON.stringify(counts()) === "[2,1,0]" && pw.H.ink().tool() === "hl");
  key(pw, "p", "KeyP");
  // ⇧X → 지우기: 모든 장이 빈다. 중계는 한 묶음(k clear, 장마다 c), 청중도 빈다
  await pump();
  feed();
  key(pw, "X", "KeyX", { shiftKey: true });
  fire(bar().querySelector(".pr-ink-ask-yes"), "click", {});
  ok("모든 장: 「지우기」 는 모든 장을 지우고 확인을 닫는다", !asking() && JSON.stringify(counts()) === "[0,0,0]" && shown(pw).every(n => n === 0));
  await pump();
  eq("모든 장: 중계는 한 묶음 — k clear·장마다 [\"c\", 장]", sent.map(j => JSON.parse(j)), [{ k: "clear", ops: [["c", 0], ["c", 1]] }]);
  feed();
  eq("모든 장: 청중 화면도 모든 장이 빈다", shown(aw), [0, 0, 0]);
  // 되돌리기 한 번에 모두, 다시 실행 한 번에 모두 — 청중도 같다
  key(pw, "z", "KeyZ", { metaKey: true });
  await pump();
  feed();
  eq("모든 장: 되돌리기 한 번으로 모든 장이 돌아온다(청중도)", [counts(), shown(pw), shown(aw)], [[2, 1, 0], [2, 1, 0], [2, 1, 0]]);
  key(pw, "z", "KeyZ", { metaKey: true, shiftKey: true });
  await pump();
  feed();
  eq("모든 장: 다시 실행 한 번으로 모든 장이 다시 빈다(청중도)", [counts(), shown(aw)], [[0, 0, 0], [0, 0, 0]]);
  key(pw, "z", "KeyZ", { metaKey: true });
  await pump();
  feed();
  // 묶음 뒤에 한 장을 따로 고치면: 그 장의 되돌리기는 새 획부터, 그다음이 묶음이다(묶음이 맨 위인 장만 함께 돈다)
  key(pw, "X", "KeyX", { shiftKey: true });
  fire(bar().querySelector(".pr-ink-ask-yes"), "click", {});
  drag(pw, P.slides[0], line(300, 500, 6));
  key(pw, "z", "KeyZ", { metaKey: true });
  ok("모든 장: 지운 뒤 그은 획의 되돌리기는 그 획만", JSON.stringify(counts()) === "[0,0,0]");
  key(pw, "z", "KeyZ", { metaKey: true });
  ok("모든 장: 그다음 되돌리기가 묶음 — 모든 장이 돌아온다", JSON.stringify(counts()) === "[2,1,0]");
  // 길게 누르기(터치): 문턱에서 확인, 뒤따르는 click 은 먹는다(이 장을 지우지 않는다), 기본 메뉴는 막는다. 누르는 동안 펜 획은 생기지 않는다
  fire(clearBtn(), "pointerdown", touchAt);
  runTimers();
  const menu = fire(clearBtn(), "contextmenu", {});
  fire(clearBtn(), "pointerup", touchAt);
  fire(clearBtn(), "click", {});
  ok("모든 장: 길게 누르기는 확인을 띄우고 뒤따르는 click 은 먹는다·기본 메뉴를 막는다", asking() && JSON.stringify(counts()) === "[2,1,0]" && menu.defaultPrevented);
  fire(bar().querySelector(".pr-ink-ask-yes"), "click", {});
  ok("모든 장: 길게 누르기 뒤 「지우기」 는 모든 장을 지우고 도구(펜)는 그대로·새 획 없음", JSON.stringify(counts()) === "[0,0,0]" && pw.H.ink().tool() === "pen");
  key(pw, "z", "KeyZ", { metaKey: true });
  // 다음 짧은 탭의 click 은 먹지 않는다(이 장 지우기)
  fire(clearBtn(), "pointerdown", touchAt);
  fire(clearBtn(), "pointerup", touchAt);
  fire(clearBtn(), "click", {});
  eq("모든 장: 길게 누르기 다음의 짧은 탭은 이 장을 지운다", counts(), [0, 1, 0]);
  key(pw, "z", "KeyZ", { metaKey: true });
  // 문턱 전 10px 넘게 움직임·마우스 누르기·둘째 손가락은 길게 누르기가 아니다
  fire(clearBtn(), "pointerdown", touchAt);
  fire(clearBtn(), "pointermove", Object.assign({}, touchAt, { clientX: 915 }));
  runTimers();
  fire(clearBtn(), "pointerup", touchAt);
  ok("모든 장: 문턱 전에 10px 넘게 움직이면 확인을 띄우지 않는다", !asking());
  fire(clearBtn(), "pointerdown", { pointerType: "mouse", pointerId: 1, clientX: 900, clientY: 30 });
  runTimers();
  fire(clearBtn(), "pointerup", { pointerType: "mouse", pointerId: 1 });
  ok("모든 장: 마우스 길게 누르기는 확인을 띄우지 않는다(⇧X)", !asking());
  fire(clearBtn(), "pointerdown", Object.assign({}, touchAt, { pointerId: 32, isPrimary: false }));
  runTimers();
  ok("모든 장: 둘째 손가락(isPrimary false)은 길게 누르기가 아니다", !asking());
  fire(clearBtn(), "pointerup", Object.assign({}, touchAt, { pointerId: 32 }));
  // 지우개 도구에서도 같은 길이고, 확인 중 펜 획을 그어도 그 획까지 지운다(지우기 때의 모든 장)
  key(pw, "e", "KeyE");
  key(pw, "X", "KeyX", { shiftKey: true });
  ok("모든 장: 지우개 도구에서도 ⇧X 확인", asking() && pw.H.ink().tool() === "erase");
  fire(bar().querySelector(".pr-ink-ask-no"), "click", {});
  ok("모든 장: 레이저 도구에서도 ⇧X 확인(X 와 같이 도구가 켜진 동안)", (() => { key(pw, "l", "KeyL"); key(pw, "X", "KeyX", { shiftKey: true }); const a = asking(); key(pw, "Escape", "Escape"); return a; })());
  key(pw, "l", "KeyL");
  key(pw, "X", "KeyX", { shiftKey: true });
  ok("모든 장: 도구가 꺼져 있으면 ⇧X 는 판서 키가 아니다", !asking());
  pw.H.stop();
}

// ---- 19. 호스트 입력(itda-doc#182 — ink.js 머리 주석 「호스트 입력」 feed): 호스트가 다른 입력 장치의 획을 시작·점 추가·끝·지우기로 넣는다.
// 모델만(붙기 전·뗀 뒤) · 틀린 값 · 상한 · 되돌리기·다시 실행과 erase 의 범위 · watch · dump·load·drop · 붙은 발표의 따로 그리는 canvas(포인터 획과 동시 진행) ·
// 지우개 중 · 쉬는 화면·보이지 않는 장 · relay 연산 차례와 view 가 같은 그림을 만드는가.
async function feedCases() {
  const tick = () => new Promise(r => setImmediate(r));
  const pump = async () => { for (let k = 0; k < 8; k++) { runTimers(); await tick(); } };
  const feedOf = pg => pg.kids.find(k => k.classList.contains("ink-feed"));
  const ptrLive = pg => pg.kids.find(k => k.classList.contains("ink-live") && !k.classList.contains("ink-feed"));
  const ids = (I, b, i) => I.pageOf(b, i).list.map(s => s.id).join();
  const json = v => JSON.stringify(v);
  // A. 모델만(발표가 붙지 않았다)
  {
    const w = world(), { I } = w, book = I.bookFor("fd-a"), f = I.feed("fd-a");
    ok("feed: 키가 없으면 닫힌 입력이다(다 0·거짓)", I.feed("").begin(0, "pen", 0, 1) === 0 && I.feed(undefined).add(1, [1, 1], [1]) === false && I.feed("").end(1) === false && I.feed("").erase(0, [1]) === 0);
    const bad = [[-1, "pen", 0, 1], [1.5, "pen", 0, 1], [65537, "pen", 0, 1], ["0", "pen", 0, 1], [0, "laser", 0, 1], [0, "pen", 8, 1], [0, "pen", -1, 1],
      [0, "pen", 0.5, 1], [0, "pen", 0, 3], [0, "hl", 0, 3], [0, "hl", 6, 1], [0, "hl", 7, 1], [0, "pen", "0", 1]];
    ok("feed: 틀린 장·도구·색·굵기, 형광펜의 빠진 색(HL_SKIP)이면 begin 은 0 이고 아무것도 바꾸지 않는다", bad.every(a => f.begin(...a) === 0) && !book.feedLive && book.nextId === 1, bad.map(a => f.begin(...a)));
    const id = f.begin(1, "pen", 4, 2);
    ok("feed: begin 은 획 번호(>0)를 준다 — 진행 중인 획은 목록·합계에 없다", id > 0 && book.feedLive.id === id && I.pageOf(book, 1).list.length === 0 && book.strokes === 0);
    const badAdds = [[id + 1, [1, 1], [0.5]], [id, [1, 1, 2], [0.5, 0.5]], [id, [], []], [id, [1, NaN], [0.5]], [id, [1, Infinity], [0.5]], [id, ["1", 1], [0.5]],
      [id, [1, 1], []], [id, [1, 1], [0.5, 0.5]], [id, [1, 1], [1.1]], [id, [1, 1], [-0.1]], [id, [1, 1], [NaN]], [id, null, [0.5]], [id, [1, 1], null], [id, [1, 2, 3, 4], [0.5, "x"]], [String(id), [1, 1], [0.5]],
      // 구멍 난 배열(every 는 구멍을 건너뛴다 — 리뷰 1회차 P1-1)
      [id, new Array(2), [0.5]], [id, [1, , 2, 3], [0.5, 0.5]], [id, [1, 1], new Array(1)], [id, [1, 2, 3, 4], [0.5, , ]]];
    ok("feed: 틀린 add 는 거짓이고 그 add 의 점을 하나도 받지 않는다", badAdds.every(a => f.add(...a) === false) && book.feedLive.pts.length === 0 && book.feedLive.press.length === 0, badAdds.map(a => f.add(...a)));
    ok("feed: 붙지 않았으면 점을 0~V_COORD(16384)로만 자르고 r1·필압 0.01 단위로 받는다", f.add(id, [-5, 20000, 10.04, 20.06], [0.123, 1]) === true && json(book.feedLive.pts) === "[0,16384,10,20.1]" && json(book.feedLive.press) === "[0.12,1]", book.feedLive);
    ok("feed: 흔들림 보정·최소 간격은 걸지 않는다(같은 점도 받는다)", f.add(id, [10, 20.1], [1]) === true && book.feedLive.pts.length === 6);
    ok("feed: end 는 참이고 그 장 목록·되돌리기 한 칸이 된다", f.end(id) === true && ids(I, book, 1) === String(id) && I.pageOf(book, 1).undo.length === 1 && book.strokes === 1 && book.points === 3 && !book.feedLive);
    const s = I.pageOf(book, 1).list[0];
    ok("feed: 끝난 획은 포인터 획과 같은 꼴(box·필압, 장 번호 칸 없음)", s.tool === "pen" && s.color === 4 && s.width === 2 && json(s.box) === "[0,20.1,10,16384]" && !("at" in s) && s.press.length === 3, s);
    ok("feed: 끝난 획에는 add·end 가 거짓", f.add(id, [1, 1], [1]) === false && f.end(id) === false);
    const e = f.begin(1, "hl", 2, 0);
    ok("feed: 점 없는 획은 end 에서 버린다(목록·되돌리기에 넣지 않는다)", e > id && f.end(e) === true && ids(I, book, 1) === String(id) && I.pageOf(book, 1).undo.length === 1);
    const a1 = f.begin(0, "pen", 0, 1);
    f.add(a1, [10, 10, 20, 20], [0.5, 0.5]);
    const a2 = f.begin(0, "hl", 1, 1);
    ok("feed: 끝나지 않았는데 begin 이 오면 앞 획을 먼저 끝낸다", a2 > a1 && ids(I, book, 0) === String(a1) && book.feedLive.id === a2);
    ok("feed: 틀린 begin 은 앞 획을 끝내지 않는다", f.begin(0, "hl", 6, 1) === 0 && book.feedLive.id === a2);
    f.add(a2, [30, 30], [1]);
    f.end(a2);
    // erase 의 범위: 다른 입력(포인터 꼴로 commit 한 획)·없는 번호·다른 장의 번호는 세지 않는다
    const other = { id: book.nextId++, tool: "pen", color: 0, width: 1, pts: [5, 5], press: null, box: [5, 5, 5, 5] };
    I.commit(book, 0, I.pageOf(book, 0).list.concat([other]));
    const u0 = I.pageOf(book, 0).undo.length;
    ok("feed: erase 는 이 입력이 넣은 획만 — 다른 획·없는 번호·다른 장 번호는 0 이고 칸을 쌓지 않는다", f.erase(0, [other.id, 9999, id]) === 0 && I.pageOf(book, 0).list.length === 3 && I.pageOf(book, 0).undo.length === u0);
    ok("feed: erase 는 지운 수를 주고 한 번이 되돌리기 한 칸이다", f.erase(0, [a1, a2, other.id]) === 2 && ids(I, book, 0) === String(other.id) && I.pageOf(book, 0).undo.length === u0 + 1);
    ok("feed: erase 를 되돌리면 한 번에 둘 다 돌아온다", I.undo(book, 0) === "ok" && ids(I, book, 0) === [a1, a2, other.id].join());
    I.undo(book, 0); // other
    I.undo(book, 0); // a2
    ok("feed: 발표자가 되돌리기로 뺀 획은 erase 가 세지 않는다(다시 실행 칸도 그대로)", f.erase(0, [a2]) === 0 && I.pageOf(book, 0).redo.length === 3);
    ok("feed: 다시 실행으로 돌아온 획은 다시 센다", I.redo(book, 0) === "ok" && f.erase(0, [a2]) === 1 && ids(I, book, 0) === String(a1));
    const c = f.begin(2, "pen", 0, 0);
    f.add(c, [1, 1], [1]);
    ok("feed: 다른 장 번호로는 진행 중인 획을 취소하지 않는다", f.erase(0, [c]) === 0 && book.feedLive.id === c);
    ok("feed: 진행 중인 획의 번호면 취소한다 — 지운 수 1, 목록·되돌리기 그대로, 그 뒤 add 거짓", f.erase(2, [c]) === 1 && !book.feedLive && I.pageOf(book, 2).list.length === 0 && I.pageOf(book, 2).undo.length === 0 && f.add(c, [1, 1], [1]) === false);
    ok("feed: 틀린 erase 는 0", f.erase(-1, [a1]) === 0 && f.erase(0, null) === 0 && f.erase(0, a1) === 0 && f.erase("0", [a1]) === 0 && ids(I, book, 0) === String(a1));
    // watch
    let told = 0;
    I.watch("fd-a", () => told++);
    const wv = f.begin(3, "pen", 0, 0);
    f.add(wv, [1, 1], [1]);
    await tick();
    ok("feed: begin·add 는 watch 를 부르지 않는다(보이는 목록이 그대로다)", told === 0, told);
    f.end(wv);
    await tick();
    ok("feed: 끝난 획은 watch 를 부른다", told === 1, told);
    f.erase(3, [wv]);
    await tick();
    ok("feed: erase 도 watch 를 부른다", told === 2, told);
    // 같은 key 로 다시 부르기·close
    const g = f.begin(3, "pen", 0, 0);
    f.add(g, [2, 2], [1]);
    const f2 = I.feed("fd-a");
    ok("feed: 같은 key 로 다시 부르면 앞 입력은 닫힌다 — 진행 중인 획은 끝내고 그 뒤 0·거짓", ids(I, book, 3) === String(g) && f.begin(3, "pen", 0, 0) === 0 && f.erase(3, [g]) === 0 && f.end(g) === false);
    ok("feed: 새 입력은 앞 입력의 획을 지우지 않는다", f2.erase(3, [g]) === 0);
    const h2 = f2.begin(3, "pen", 0, 0);
    f2.add(h2, [3, 3], [1]);
    f2.close();
    ok("feed: close 는 진행 중인 획을 끝내고 더 받지 않는다", ids(I, book, 3) === [g, h2].join() && f2.begin(3, "pen", 0, 0) === 0 && f2.end(h2) === false && book.feed === null);
    // dump·load
    const f3 = I.feed("fd-a"), d1 = f3.begin(4, "pen", 1, 1);
    f3.add(d1, [7, 7, 8, 8], [0.5, 0.25]);
    ok("feed: dump 는 진행 중인 획을 담지 않는다", !JSON.parse(I.dump("fd-a")).pages.some(p => p.at === 4));
    ok("feed: load 는 진행 중인 획을 거기까지 확정한 뒤 갈아 끼운다 — 그 번호의 add·end 는 거짓", I.load("fd-a", json({ v: 1, pages: [] })) === true && !book.feedLive && f3.add(d1, [1, 1], [1]) === false && f3.end(d1) === false && book.strokes === 0);
    const d2 = f3.begin(4, "pen", 1, 1);
    f3.add(d2, [7, 7], [1]);
    f3.end(d2);
    ok("feed: load 뒤에도 입력은 이어지고 dump 가 끝난 획을 담는다", json(JSON.parse(I.dump("fd-a")).pages) === json([{ at: 4, strokes: [{ tool: "pen", color: 1, width: 1, pts: [7, 7], press: [1] }] }]), I.dump("fd-a"));
    ok("feed: 꺼낸 판서는 다시 load 된다(범위 안의 값)", I.load("fd-a2", I.dump("fd-a")) === true);
    // drop
    const dr = f3.begin(5, "pen", 0, 0);
    f3.add(dr, [1, 1], [1]);
    I.drop("fd-a");
    ok("feed: drop 뒤 그 입력은 닫힌다", f3.begin(0, "pen", 0, 0) === 0 && f3.add(dr, [1, 1], [1]) === false && f3.erase(4, [d2]) === 0 && I.bookFor("fd-a") !== book && I.bookFor("fd-a").strokes === 0);
  }
  // A-1b. 구멍·getter(리뷰 1회차 P1-1): add 는 한 번 복사한 사본만 검사하고 읽는다 — 구멍 난 배열은 거짓이고, 읽을 때마다 다른 값을 주는 배열도
  // 검사한 값으로 받아 모델·dump 가 깨끗하다(그 판서가 다시 load 된다). erase 의 구멍 난 ids 는 0 이다.
  {
    const w = world(), { I } = w, book = I.bookFor("fd-hole"), f = I.feed("fd-hole");
    const id = f.begin(0, "pen", 0, 1);
    ok("feed 구멍: 구멍 난 pts·press 의 add 는 거짓이고 점을 받지 않는다", f.add(id, new Array(2), [0.5]) === false && f.add(id, [1, 1], new Array(1)) === false && f.add(id, [1, , 2, 3], [0.5, 0.5]) === false && book.feedLive.pts.length === 0);
    let reads = 0;
    const flaky = new Proxy([5, 5], { get(t, k, r) { if (k === "0" || k === "1") return reads++ < 2 ? 5 : NaN; return Reflect.get(t, k, r); } });
    ok("feed 구멍: 읽을 때마다 값이 바뀌는 배열은 한 번 읽은 값으로 받는다", f.add(id, flaky, [0.5]) === true && json(book.feedLive.pts) === "[5,5]" && reads === 2, { pts: book.feedLive.pts, reads });
    f.end(id);
    ok("feed 구멍: 그 판서의 dump 가 다시 load 된다", I.load("fd-hole2", I.dump("fd-hole")) === true);
    ok("feed 구멍: 구멍 난 ids 의 erase 는 0", f.erase(0, new Array(3)) === 0 && I.pageOf(book, 0).list.length === 1);
  }
  // A-2. 상한 — 포인터와 같은 LIMIT 를 함께 쓴다
  {
    const w = world(), { I } = w, book = I.bookFor("fd-lim"), f = I.feed("fd-lim");
    const big = (n, x) => ({ id: book.nextId++, tool: "pen", color: 0, width: 1, pts: new Array(n * 2).fill(x || 1), press: null, box: [1, 1, 1, 1] });
    I.commit(book, 0, [big(I.LIMIT.points - 2)]);
    const id = f.begin(1, "pen", 0, 0);
    ok("상한: 자리가 있으면 begin 은 번호를 준다", id > 0);
    ok("상한: 자리 안의 add 는 참", f.add(id, [1, 1, 2, 2], [1, 1]) === true);
    ok("상한: 진행 중인 feed 획도 포인터의 자리(room)에서 센다", I.room(book, 0, 0) && !I.room(book, 0, 1));
    ok("상한: 넘는 add 는 거짓 — 그 점은 받지 않고 그 획을 거기서 끝낸다", f.add(id, [3, 3], [1]) === false && !book.feedLive && I.pageOf(book, 1).list[0].pts.length === 4 && book.points === I.LIMIT.points && f.add(id, [3, 3], [1]) === false);
    ok("상한: 닿으면 begin 은 0", f.begin(1, "pen", 0, 0) === 0 && !book.feedLive);
    const w2 = world(), b2 = w2.I.bookFor("fd-lim2"), f2 = w2.I.feed("fd-lim2");
    w2.I.commit(b2, 0, Array.from({ length: w2.I.LIMIT.strokes - 1 }, (_, k) => ({ id: b2.nextId++, tool: "pen", color: 0, width: 1, pts: [k % 1000, 1], press: null, box: [0, 0, 0, 0] })));
    const s2 = f2.begin(0, "pen", 0, 0);
    ok("상한(획 수): 마지막 한 획 자리에서 begin·add 는 받는다 — 그동안 포인터의 새 획 자리는 없다", s2 > 0 && f2.add(s2, [1, 1], [1]) === true && !w2.I.room(b2, 1, 1));
    ok("상한(획 수): 진행 중인 획을 취소하면 자리가 돌아온다", f2.erase(0, [s2]) === 1 && w2.I.room(b2, 1, 1));
    const s3 = f2.begin(0, "pen", 0, 0);
    f2.add(s3, [1, 1], [1]);
    f2.end(s3);
    ok("상한(획 수): 닿으면 begin 은 0", b2.strokes === w2.I.LIMIT.strokes && f2.begin(0, "pen", 0, 0) === 0);
    // 포인터로 긋는 중인 획의 점도 feed 의 자리에서 센다
    const w3 = world(), b3 = w3.I.bookFor("fd-lim3"), f3 = w3.I.feed("fd-lim3");
    w3.I.commit(b3, 1, [{ id: b3.nextId++, tool: "pen", color: 0, width: 1, pts: new Array((w3.I.LIMIT.points - 2) * 2).fill(1), press: null, box: [1, 1, 1, 1] }]);
    open(w3, { inkKey: "fd-lim3" });
    key(w3, "p", "KeyP");
    fire(w3.P.slides[0], "pointerdown", { clientX: 400, clientY: 500, buttons: 1 });
    fire(w3.P.slides[0], "pointermove", { clientX: 450, clientY: 500, buttons: 1 });
    ok("상한: 포인터로 긋는 중인 획의 점도 센다 — 자리가 없으면 begin 은 0", b3.live && b3.live.pts.length === 4 && f3.begin(0, "pen", 0, 0) === 0, b3.live && b3.live.pts);
    fire(w3.P.slides[0], "pointerup", { clientX: 450, clientY: 500 });
    w3.H.stop();
    // 포인터로 긋는 중인 획은 feed 의 자리에서 한 획으로도 센다(리뷰 1회차 P2-2) — 마지막 한 획 자리를 포인터가 쓰고 있으면 begin 은 0
    const w4 = world(), b4 = w4.I.bookFor("fd-lim4"), f4 = w4.I.feed("fd-lim4");
    w4.I.commit(b4, 1, Array.from({ length: w4.I.LIMIT.strokes - 1 }, (_, k) => ({ id: b4.nextId++, tool: "pen", color: 0, width: 1, pts: [k % 1000, 1], press: null, box: [0, 0, 0, 0] })));
    open(w4, { inkKey: "fd-lim4" });
    key(w4, "p", "KeyP");
    fire(w4.P.slides[0], "pointerdown", { clientX: 400, clientY: 500, buttons: 1 });
    ok("상한(획 수): 포인터가 마지막 한 획 자리로 긋는 중이면 begin 은 0", !!b4.live && f4.begin(0, "pen", 0, 0) === 0 && !b4.feedLive);
    fire(w4.P.slides[0], "pointerup", { clientX: 400, clientY: 500 });
    ok("상한(획 수): 포인터 획이 끝나면 합계가 상한 그대로다", b4.strokes === w4.I.LIMIT.strokes);
    w4.H.stop();
  }
  // B. 붙은 발표 — 따로 그리는 canvas·포인터 획과 동시 진행·되돌리기·지우개 중·쉬는 화면·떼기
  {
    const w = world(), { I, P } = w, book = I.bookFor("fd-p"), f = I.feed("fd-p");
    const pre = f.begin(0, "pen", 0, 1);
    f.add(pre, [100, 100, 200, 100], [0.5, 0.5]);
    f.end(pre);
    const pre2 = f.begin(0, "hl", 2, 1);
    f.add(pre2, [100, 300, 300, 300], [1, 1]);
    open(w, { inkKey: "fd-p" });
    ok("붙기: 붙기 전에 끝난 feed 획은 SVG 로 보인다", inkOf(P.slides[0]).length === 1 && inkOf(P.slides[0])[0].includes(I.pathOf(I.pageOf(book, 0).list[0])));
    runRaf(w);
    const fe = feedOf(P.slides[0]);
    ok("붙기: 진행 중인 feed 획은 지금까지의 점 전체를 .ink-live.ink-feed 에 그린다(형광펜 층 표지)", !!fe && fe.classList.contains("ink-live") && fe.classList.contains("ink-live-hl") && fe.ctx.paints.length === 1 && fe.ctx.paints[0].d === I.pathOf(book.feedLive), fe && fe.ctx.paints);
    ok("붙기: 붙은 동안은 점을 슬라이드(1280×720) 안으로 자른다", f.add(pre2, [2000, -3], [1]) === true && json(book.feedLive.pts.slice(-2)) === "[1280,0]");
    ok("붙기: 점 추가는 다음 프레임에 다시 그린다", w.raf.length >= 1 && (runRaf(w), fe.ctx.paints.length === 1 && fe.ctx.paints[0].d === I.pathOf(book.feedLive)));
    // 맞춤(배율·dpr)이 바뀌면 진행 중인 feed 획을 곧바로 새 뒷버퍼로 다시 그린다(리뷰 1회차 P3-4)
    const bw0 = fe.width;
    w.win.devicePixelRatio = 3;
    w.H.ink().resize();
    ok("resize: 진행 중인 feed 획을 곧바로 새 뒷버퍼 크기로 다시 그린다", bw0 === 2560 && fe.width === 3840 && fe.ctx.paints.length === 1, [bw0, fe.width]);
    w.win.devicePixelRatio = 2;
    w.H.ink().resize();
    f.add(pre2, [300, 400], [1]); // 마지막 점을 슬라이드 안으로
    // 발표자가 포인터로 긋는 중에 feed 획이 함께 진행된다
    key(w, "p", "KeyP");
    fire(P.slides[0], "pointerdown", { clientX: 400, clientY: 500, buttons: 1 });
    fire(P.slides[0], "pointermove", { clientX: 450, clientY: 500, buttons: 1 });
    runRaf(w);
    const pl = ptrLive(P.slides[0]);
    ok("동시: 포인터 획과 feed 획이 따로인 canvas 에 함께 보인다", !!pl && pl !== fe && fe.parentNode === P.slides[0] && pl.ctx.paints.length === 1 && fe.ctx.paints.length === 1 && book.live && book.feedLive);
    f.add(pre2, [310, 410], [1]);
    const ptrPts = json(book.live.pts);
    ok("동시: feed 획이 끝나면 같은 태스크에서 SVG 로 옮기고 feed canvas 만 지운다", f.end(pre2) && inkOf(P.slides[0]).length === 2 && fe.ctx.paints.length === 0 && pl.ctx.paints.length === 1 && json(book.live.pts) === ptrPts);
    const id3 = f.begin(0, "pen", 3, 0);
    f.add(id3, [600, 600], [1]);
    runRaf(w);
    fire(P.slides[0], "pointermove", { clientX: 500, clientY: 500, buttons: 1 });
    fire(P.slides[0], "pointerup", { clientX: 500, clientY: 500 });
    ok("동시: 포인터 획이 끝나도 feed 획은 지워지지 않는다", fe.ctx.paints.length === 1 && book.feedLive.id === id3 && inkOf(P.slides[0]).length === 3 && pl.ctx.paints.length === 0);
    const ptr = I.pageOf(book, 0).list.find(s => s.id !== pre && s.id !== pre2);
    ok("동시: 두 획의 점이 섞이지 않는다", json(ptr.pts) === "[400,500,425,500,462.5,500]" && json(I.pageOf(book, 0).list.find(s => s.id === pre2).pts) === "[100,300,300,300,1280,0,300,400,310,410]", ptr.pts);
    f.end(id3);
    ok("되돌리기: feed 획도 발표자 ⌘Z 의 한 칸이다", (key(w, "z", "KeyZ", { metaKey: true }), !I.pageOf(book, 0).list.some(s => s.id === id3)) && inkOf(P.slides[0]).length === 3);
    ok("되돌리기: 발표자가 뺀 feed 획은 erase 가 세지 않는다", f.erase(0, [id3]) === 0);
    key(w, "z", "KeyZ", { metaKey: true, shiftKey: true });
    ok("다시 실행: 돌아온 feed 획을 erase 가 지우고 SVG 에서 뗀다", inkOf(P.slides[0]).length === 4 && f.erase(0, [id3]) === 1 && inkOf(P.slides[0]).length === 3);
    ok("erase: 발표자 획은 지우지 않는다", f.erase(0, [ptr.id]) === 0 && inkOf(P.slides[0]).length === 3);
    ok("erase: 되돌리기 단추가 그 칸을 본다", (key(w, "z", "KeyZ", { metaKey: true }), I.pageOf(book, 0).list.some(s => s.id === id3)) && inkOf(P.slides[0]).length === 4);
    // 발표자가 지우개를 누른 채(빈 자리)일 때 feed 획이 끝나거나 지워진다 — 지우개를 뗄 때의 확정이 그것을 덮지 않는다
    key(w, "e", "KeyE");
    fire(P.slides[0], "pointerdown", { clientX: 1000, clientY: 650, buttons: 1 });
    const id4 = f.begin(0, "pen", 1, 0);
    f.add(id4, [900, 50], [1]);
    f.end(id4);
    fire(P.slides[0], "pointerup", { clientX: 1000, clientY: 650 });
    ok("지우개 중: feed 획이 끝나면 지우개를 뗀 뒤에도 남는다", I.pageOf(book, 0).list.some(s => s.id === id4) && inkOf(P.slides[0]).length === 5);
    fire(P.slides[0], "pointerdown", { clientX: 900, clientY: 50, buttons: 1 });
    ok("지우개 중: 지우개는 그 동안 끝난 feed 획도 지운다", inkOf(P.slides[0]).length === 4);
    fire(P.slides[0], "pointerup", { clientX: 900, clientY: 50 });
    ok("지우개 중: 뗀 뒤 확정", !I.pageOf(book, 0).list.some(s => s.id === id4));
    key(w, "z", "KeyZ", { metaKey: true });
    fire(P.slides[0], "pointerdown", { clientX: 1000, clientY: 650, buttons: 1 });
    ok("지우개 중: feed 의 erase 는 지운 것으로 확정되고 SVG 에서 뗀다", f.erase(0, [id4]) === 1 && inkOf(P.slides[0]).length === 4);
    fire(P.slides[0], "pointerup", { clientX: 1000, clientY: 650 });
    ok("지우개 중: 지우개를 뗀 뒤에도 지운 feed 획은 돌아오지 않는다", !I.pageOf(book, 0).list.some(s => s.id === id4) && inkOf(P.slides[0]).length === 4);
    // 보이지 않는 장·쉬는 화면
    key(w, "b", "KeyB");
    ok("쉬는 화면: 검은 화면이다", P.black === true);
    const id5 = f.begin(2, "pen", 5, 2);
    f.add(id5, [50, 60, 70, 80], [0.5, 0.5]);
    runRaf(w);
    ok("쉬는 화면·보이지 않는 장: 받고 그 장 .page 에 진행 중인 획을 그린다", P.idx === 0 && fe.parentNode === P.slides[2] && fe.ctx.paints.length === 1);
    f.end(id5);
    key(w, "b", "KeyB");
    ok("보이지 않는 장: 끝난 획은 그 장 SVG 에 있다(넘기기 전에)", !P.black && P.idx === 0 && inkOf(P.slides[2]).length === 1);
    // 상한 알림은 도구 막대에
    const room = I.LIMIT.points - book.points - 1;
    I.commit(book, 1, [{ id: book.nextId++, tool: "pen", color: 0, width: 1, pts: new Array(room * 2).fill(1), press: null, box: [1, 1, 1, 1] }]);
    const id6 = f.begin(0, "pen", 0, 0);
    const note = () => rootOf(w).querySelector(".pr-ink-note").textContent;
    ok("상한: add 가 거짓이면 도구 막대에 상한 알림을 남긴다", id6 > 0 && f.add(id6, [1, 1, 2, 2], [1, 1]) === false && /상한/.test(note()) && !book.feedLive, note());
    const id6b = f.begin(0, "pen", 0, 0); // 마지막 점 하나로 상한을 채운다
    f.add(id6b, [1, 1], [1]);
    f.end(id6b);
    key(w, "p", "KeyP"); // 도구를 바꾸면 알림이 지워진다
    key(w, "p", "KeyP");
    ok("상한: begin 이 0 이어도 알림을 남긴다", note() === "" && book.points === I.LIMIT.points && f.begin(0, "pen", 0, 0) === 0 && /상한/.test(note()), note());
    I.undo(book, 0); // 자리를 돌린다
    I.undo(book, 1);
    // 떼기: 진행 중인 feed 획은 거기까지 확정하고 canvas 를 뗀다
    const id7 = f.begin(1, "pen", 0, 0);
    f.add(id7, [10, 10], [1]);
    w.H.stop();
    ok("떼기: 진행 중인 feed 획은 거기까지 확정한다 — 그 번호의 add 는 거짓", !book.feedLive && I.pageOf(book, 1).list.some(s => s.id === id7) && f.add(id7, [1, 1], [1]) === false && !fe.parentNode);
    const id8 = f.begin(1, "pen", 0, 0);
    ok("뗀 뒤: 모델만 바꾼다(점은 0~V_COORD 로만 자른다)", id8 > 0 && f.add(id8, [5000, 9], [1]) === true && json(book.feedLive.pts) === "[5000,9]");
    f.end(id8);
    open(w, { inkKey: "fd-p", index: 1 });
    ok("다시 붙기: 뗀 뒤 끝난 feed 획도 보인다", inkOf(w.P.slides[1]).filter(x => x.includes(I.pathOf(I.pageOf(book, 1).list.find(s => s.id === id8)))).length === 1);
    w.H.stop();
  }
  // B-2. 리뷰 1회차 P3-4: 끝난 feed 획이 되돌리기 단추를 켠다 · 새 발표가 먼저 붙은 뒤 옛 발표를 떼어도 진행 중인 feed 획은 새 발표 몫으로 남는다
  {
    const w = world(), { I, P } = w, book = I.bookFor("fd-bar"), f = I.feed("fd-bar");
    open(w, { inkKey: "fd-bar" });
    key(w, "p", "KeyP");
    const undoBtn = rootOf(w).querySelectorAll(".pr-ink-act").find(b => b.textContent === "되돌리기");
    ok("단추: 판서가 없으면 되돌리기는 꺼져 있다", undoBtn.disabled === true);
    const id = f.begin(P.idx, "pen", 0, 0);
    f.add(id, [10, 10], [1]);
    f.end(id);
    ok("단추: 지금 장에 feed 획이 끝나면 되돌리기가 켜진다", undoBtn.disabled === false);
    w.H.stop();
    // 발표 표면 둘을 직접 붙인다(present.js 는 한 번에 하나지만, 붙이는 차례가 바뀌는 호스트를 대비한다)
    const mk = () => {
      const root = new El("div"), deck = root.appendChild(new El("div")), pages = [slide([]), slide([])];
      for (const pg of pages) deck.appendChild(pg);
      return { pages, ink: I.attach({ root, deck, size: [1280, 720], book, slides: () => pages, idx: () => 0, scale: () => 1, paused: () => false, click() {}, eatClick() {}, wake() {} }) };
    };
    const a = mk(), b = mk();
    const live = f.begin(1, "pen", 1, 1);
    f.add(live, [20, 20], [1]);
    a.ink.detach();
    runRaf(w);
    ok("떼기 차례: 새 발표가 붙은 뒤 옛 발표를 떼면 진행 중인 feed 획을 확정하지 않는다", book.feedLive && book.feedLive.id === live && f.add(live, [30, 30], [1]) === true);
    runRaf(w);
    ok("떼기 차례: 새 발표가 그 획을 그린다", !!feedOf(b.pages[1]) && feedOf(b.pages[1]).ctx.paints.length === 1);
    f.end(live);
    ok("떼기 차례: 끝나면 새 발표의 SVG 로 간다", inkOf(b.pages[1]).length === 1);
    b.ink.detach();
  }
  // C. 중계 — 포인터와 같은 연산을 같은 차례로 내고, view 가 같은 그림을 만든다
  {
    const pw = world(), aw = world(), sent = [], book = pw.I.bookFor("fd-r");
    open(pw, { inkKey: "fd-r" });
    aw.H.start({ pages: [slide([]), slide([]), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {}, audience: true, onState() {} });
    const f = pw.I.feed("fd-r"), v = aw.H.inkView();
    const r0 = f.begin(1, "hl", 1, 2);
    f.add(r0, [50, 50, 60, 60], [0.3, 0.4]);
    pw.I.relay("fd-r", { ink: j => { sent.push(j); v.apply(j); return ""; }, laser() {} });
    await pump();
    const first = JSON.parse(sent[0]);
    ok("중계: 잇기 전에 시작한 feed 획은 reset 에 진행 중(끝남 0)으로 실린다", first.k === "reset" && first.ops.some(op => json(op) === json(["s", 1, r0, "hl", 1, 2, [50, 50, 60, 60], [0.3, 0.4], 0])), first);
    sent.length = 0;
    f.add(r0, [70, 70], [0.5]);
    f.end(r0);
    key(pw, "p", "KeyP");
    fire(pw.P.slides[0], "pointerdown", { clientX: 400, clientY: 500, buttons: 1 });
    const r1 = f.begin(0, "pen", 4, 1);
    f.add(r1, [10, 10], [0.5]);
    fire(pw.P.slides[0], "pointermove", { clientX: 450, clientY: 500, buttons: 1 });
    f.add(r1, [20, 20, 30, 30], [0.6, 0.7]);
    await pump();
    ok("중계: 포인터 획과 feed 획이 받는 쪽에서도 함께 진행 중이다", v.held().live === 2, v.held());
    fire(pw.P.slides[0], "pointerup", { clientX: 450, clientY: 500 });
    f.end(r1);
    ok("중계: feed erase", f.erase(0, [r1]) === 1);
    const r2 = f.begin(0, "pen", 0, 0);
    f.add(r2, [5, 5], [1]);
    ok("중계: 진행 중인 획 취소", f.erase(0, [r2]) === 1);
    await pump();
    const ops = sent.flatMap(j => JSON.parse(j).ops), mineIds = new Set([r0, r1, r2]);
    const of = op => op[0] === "b" ? [op[2]] : op[0] === "d" ? op[2] : [op[1]];
    const feedOps = ops.filter(op => of(op).some(x => mineIds.has(x)));
    ok("중계: feed 연산은 포인터와 같은 꼴·차례다(b 의 필압 칸 1, a, e, 지우기 d, 취소 d)", json(feedOps) === json([["a", r0, [70, 70], [0.5]], ["e", r0], ["b", 0, r1, "pen", 4, 1, 1], ["a", r1, [10, 10], [0.5]], ["a", r1, [20, 20, 30, 30], [0.6, 0.7]],
      ["e", r1], ["d", 0, [r1]], ["b", 0, r2, "pen", 0, 0, 1], ["a", r2, [5, 5], [1]], ["d", 0, [r2]]]), feedOps);
    const pid = ops.find(op => op[0] === "b" && !mineIds.has(op[2]))[2];
    ok("중계: 포인터 획의 연산은 그 획의 점만 싣는다", json(ops.filter(op => of(op).includes(pid))) === json([["b", 0, pid, "pen", 0, 1, 0], ["a", pid, [400, 500]], ["a", pid, [425, 500]], ["e", pid]]), ops.filter(op => of(op).includes(pid)));
    runRaf(aw);
    const same = name => ok("중계: " + name + " — view 가 같은 그림을 만든다", json(pw.P.slides.map(inkOf)) === json(aw.P.slides.map(inkOf)) && [0, 1, 2].every(i => v.ids(i).join() === ids(pw.I, book, i)) && v.held().live === 0,
      { p: pw.P.slides.map(inkOf), a: aw.P.slides.map(inkOf), ids: [0, 1, 2].map(i => [v.ids(i), ids(pw.I, book, i)]) });
    same("끝난 뒤");
    ok("중계: 그림에 feed 획과 포인터 획이 다 있다", inkOf(aw.P.slides[0]).length === 1 && inkOf(aw.P.slides[1]).length === 1);
    key(pw, "z", "KeyZ", { metaKey: true }); // feed erase 되돌리기(장 0 의 맨 위 칸)
    await pump();
    runRaf(aw);
    same("발표자 되돌리기 뒤");
    ok("중계: 되돌리기가 지운 feed 획을 되살린다", ids(pw.I, book, 0) === [pid, r1].join());
    // 리뷰 1회차 P2-1: feed 획이 진행 중일 때 발표자가 그 장 목록 전체를 바꿔도(c·r) 받는 쪽에 그 획이 남아 끝난 뒤 같은 그림이 된다.
    // pre 는 진행 중인 획을 시작하기 전, act 는 진행 중에 하는 발표자 동작이다.
    const during = async (name, pre, act) => {
      pre();
      const id = f.begin(0, "pen", 2, 1);
      f.add(id, [600, 100], [0.5]);
      await pump();
      act();
      f.add(id, [620, 120], [0.5]);
      f.end(id);
      await pump();
      runRaf(aw);
      same(name + "(진행 중인 feed 획)");
      ok("중계: " + name + " — 끝난 feed 획이 두 쪽 목록에 다 있다", ids(pw.I, book, 0).split(",").includes(String(id)) && v.ids(0).includes(id), { p: ids(pw.I, book, 0), a: v.ids(0) });
    };
    await during("장 지우기 X", () => {}, () => key(pw, "x", "KeyX"));
    await during("목록이 늘어나는 되돌리기", () => {}, () => { key(pw, "z", "KeyZ", { metaKey: true }); key(pw, "z", "KeyZ", { metaKey: true }); });
    await during("다시 실행", () => key(pw, "z", "KeyZ", { metaKey: true }), () => key(pw, "z", "KeyZ", { metaKey: true, shiftKey: true }));
    await during("지우개 취소 Esc", () => key(pw, "e", "KeyE"), () => {
      fire(pw.P.slides[0], "pointerdown", { clientX: 610, clientY: 110, buttons: 1 });
      key(pw, "Escape", "Escape");
      fire(pw.P.slides[0], "pointerup", { clientX: 610, clientY: 110 });
    });
    ok("중계: 지우개 취소 뒤 발표가 그대로다", pw.P.on && pw.H.ink().tool() === "erase");
    await during("모든 장 지우기", () => {}, () => {
      key(pw, "X", "KeyX", { shiftKey: true });
      fire(rootOf(pw).querySelector(".pr-ink-ask-yes"), "click", {});
    });
    ok("중계: 모든 장 지우기 뒤 장 0 에는 진행 중이던 feed 획만 남는다", ids(pw.I, book, 0).split(",").length === 1 && ids(pw.I, book, 1) === "");
    pw.H.stop();
    aw.H.stop();
  }
}

// ---- 19-2. 두 출처가 겹칠 때의 목록 차례(리뷰 2회차 P2-3 — ink.js emitOrder): 받는 쪽은 시작한 차례, 발표자는 끝난 차례로 목록에 넣는다.
// 리뷰어 재현 다섯 갈래를 고정 사례로 둔다 — 끝난 뒤 두 쪽의 id 목록(차례까지)·SVG 가 같고, feed 를 쓰지 않으면 연산이 기준과 같다.
async function feedOrderCases() {
  const tick = () => new Promise(r => setImmediate(r));
  const pump = async () => { for (let k = 0; k < 8; k++) { runTimers(); await tick(); } };
  const ids = (I, b, i) => I.pageOf(b, i).list.map(s => s.id).join();
  for (const kind of ["clearThenPointer", "plainPointer", "redoThenCancel", "clearThenErase", "nofeedOps", "pointerFirst"]) {
    const pw = world(), aw = world(), book = pw.I.bookFor("q-" + kind), sent = [], rets = [];
    open(pw, { inkKey: "q-" + kind });
    aw.H.start({ pages: [slide([]), slide([]), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {}, audience: true, onState() {} });
    const v = aw.H.inkView();
    pw.I.relay("q-" + kind, { ink: j => { sent.push(j); rets.push(v.apply(j)); return ""; }, laser() {} });
    await pump();
    key(pw, "p", "KeyP");
    const f = pw.I.feed("q-" + kind);
    if (kind === "nofeedOps") {
      drag(pw, pw.P.slides[0], line(100, 300, 4));
      await pump();
      key(pw, "z", "KeyZ", { metaKey: true });
      key(pw, "z", "KeyZ", { metaKey: true, shiftKey: true });
      key(pw, "x", "KeyX");
      await pump();
      const ops = sent.slice(1).flatMap(j => JSON.parse(j).ops).filter(o => o[0] === "r" || o[0] === "c" || o[0] === "d");
      ok("차례: feed 를 쓰지 않으면 되돌리기·다시 실행·장 지우기의 연산이 기준과 같다", JSON.stringify(ops) === JSON.stringify([["d", 0, [1]], ["r", 0, [1]], ["c", 0]]), ops);
      pw.H.stop();
      aw.H.stop();
      continue;
    }
    if (kind === "pointerFirst") {
      // 포인터가 먼저 시작하고 feed 가 뒤에 시작해 먼저 끝난다(반대 방향의 겹침)
      fire(pw.P.slides[0], "pointerdown", { clientX: 90, clientY: 350, buttons: 1 });
      const c = f.begin(0, "pen", 1, 1);
      f.add(c, [100, 100, 600, 600], [1, 1]);
      fire(pw.P.slides[0], "pointermove", { clientX: 300, clientY: 350, buttons: 1 });
      await pump();
      f.end(c);
      fire(pw.P.slides[0], "pointermove", { clientX: 500, clientY: 350, buttons: 1 });
      fire(pw.P.slides[0], "pointerup", { clientX: 500, clientY: 350 });
    } else {
      const a = f.begin(0, "pen", 0, 1);
      f.add(a, [10, 10, 20, 20], [1, 1]);
      f.end(a);
      if (kind === "redoThenCancel") { key(pw, "z", "KeyZ", { metaKey: true }); await pump(); }
      const b = f.begin(0, "pen", 1, 1);
      f.add(b, [100, 100, 600, 600], [1, 1]);
      await pump();
      if (kind === "clearThenPointer" || kind === "clearThenErase") key(pw, "x", "KeyX");
      if (kind === "redoThenCancel") key(pw, "z", "KeyZ", { metaKey: true, shiftKey: true });
      await pump();
      if (kind === "clearThenPointer" || kind === "plainPointer") { drag(pw, pw.P.slides[0], line(90, 350, 60)); await pump(); }
      if (kind === "redoThenCancel" || kind === "clearThenErase") f.erase(0, [b]);
      else { f.add(b, [130, 130], [1]); f.end(b); }
    }
    await pump();
    runRaf(aw);
    const pS = JSON.stringify(pw.P.slides.map(inkOf)), aS = JSON.stringify(aw.P.slides.map(inkOf));
    ok("차례(" + kind + "): 끝난 뒤 두 쪽의 id 목록이 차례까지 같고 SVG 가 같다", ids(pw.I, book, 0) === v.ids(0).join() && pS === aS && v.held().live === 0 && rets.every(r => r === true),
      { presenter: ids(pw.I, book, 0), audience: v.ids(0).join(), sameSVG: pS === aS, live: v.held().live, rets });
    pw.H.stop();
    aw.H.stop();
  }
}

// ---- 19-3. 무작위 엇갈림(리뷰 2회차 — 두 출처가 겹쳐 진행될 때 받는 쪽 목록이 발표자와 갈리는 종류를 묶는다). 씨앗 고정 PRNG 라 같은 입력에 같은 결과다.
// 한 판: 발표자(attach) + relay → view(청중). 포인터 획 시작·점·끝, 지우개 누름·움직임·뗌·Esc, 되돌리기·다시 실행, 장 지우기·모든 장 지우기, 장 넘김,
// feed begin·add·end·erase(끝난 것·진행 중인 것)·close 뒤 다시 feed, 도구 바꾸기(펜·형광펜·지우개), 중계 비우기를 무작위 차례로 섞는다.
// 판이 끝나면 진행 중인 것을 모두 끝내고 중계를 비운 뒤 본다: 모든 장의 발표자 id 목록 = 받는 쪽 id 목록(차례까지), SVG 가 같다, 받는 쪽이 다시 맞춤을
// 요구하지 않았다(apply 가 늘 true), dump 가 load 된다, 상한을 넘지 않았다. 실패하면 씨앗과 걸음 목록을 찍는다.
// 판 수: 200판은 포인터가 먼저 시작하고 feed 가 뒤에 시작해 먼저 끝나는 갈래(emitOrder 의 포인터 쪽)를 한 번도 갈라 놓지 못했다 — 1000판(1초 안)에서 잡는다
const FUZZ_ROUNDS = 1000, FUZZ_SEED = 0x1d0c182;
function prng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
async function feedFuzzCases() {
  const tick = () => new Promise(r => setImmediate(r));
  const pump = async () => { for (let k = 0; k < 4; k++) { runTimers(); await tick(); } };
  const t0 = Date.now();
  let bad = 0, steps = 0;
  const pw = world(), aw = world();
  for (let round = 0; round < FUZZ_ROUNDS; round++) {
    const seed = (FUZZ_SEED + round * 7919) >>> 0, rnd = prng(seed), pick = a => a[Math.floor(rnd() * a.length)], n = 30 + Math.floor(rnd() * 31);
    const keyName = "fz-" + round, rets = [], log = [];
    open(pw, { inkKey: keyName });
    aw.H.start({ pages: [slide([]), slide([]), slide([])], notes: [], index: 0, ratio: "16:9", onExit() {}, audience: true, onState() {} });
    const v = aw.H.inkView(), book = pw.I.bookFor(keyName);
    v.reset();
    pw.I.relay(keyName, { ink: j => { rets.push(v.apply(j)); return ""; }, laser() {} });
    let f = pw.I.feed(keyName), done = [];
    // 누름 상태는 발표의 판단(held — 쥔 포인터)을 그대로 본다: 되돌리기·장 넘김 등이 settle 로 놓으면 그 뒤 움직임·떼기는 아무것도 하지 않는다
    const P = pw.P, at = () => P.slides[P.idx], xy = () => ({ clientX: 100 + Math.floor(rnd() * 400), clientY: 100 + Math.floor(rnd() * 300) });
    const held = () => pw.H.ink().held();
    const ensure = t => { if (pw.H.ink().tool() !== t) key(pw, t[0], { pen: "KeyP", hl: "KeyH", erase: "KeyE" }[t]); };
    const ensureOn = () => { if (!pw.H.ink().tool()) ensure(pick(["pen", "hl", "erase"])); };
    const live = () => book.feedLive;
    const acts = {
      tool: () => ensure(pick(["pen", "hl", "erase"])),
      down: () => { if (held()) return; ensureOn(); fire(at(), "pointerdown", { ...xy(), buttons: 1 }); },
      move: () => { if (held()) fire(at(), "pointermove", { ...xy(), buttons: 1 }); },
      up: () => { if (held()) fire(at(), "pointerup", xy()); },
      esc: () => { if (held() && pw.H.ink().drawing()) key(pw, "Escape", "Escape"); },
      undo: () => { ensureOn(); key(pw, "z", "KeyZ", { metaKey: true }); },
      redo: () => { ensureOn(); key(pw, "z", "KeyZ", { metaKey: true, shiftKey: true }); },
      clear: () => { ensureOn(); key(pw, "x", "KeyX"); },
      clearAll: () => { ensureOn(); key(pw, "X", "KeyX", { shiftKey: true }); const y = rootOf(pw).querySelector(".pr-ink-ask-yes"); if (pw.H.ink().asking()) fire(y, "click", {}); },
      next: () => pw.H.next(),
      prev: () => pw.H.prev(),
      // feed 획은 열에 일곱은 지금 장에서 시작한다 — 포인터 획과 같은 장에서 겹치는 차례를 자주 만든다
      begin: () => { f.begin(rnd() < 0.7 ? P.idx : Math.floor(rnd() * 3), pick(["pen", "hl"]), Math.floor(rnd() * 6), Math.floor(rnd() * 3)); },
      add: () => { const s = live(); if (s) { const k = 1 + Math.floor(rnd() * 3), pts = [], pr = []; for (let j = 0; j < k; j++) { const p = xy(); pts.push(p.clientX, p.clientY); pr.push(Math.round(rnd() * 100) / 100); } f.add(s.id, pts, pr); } },
      end: () => { const s = live(); if (s) { const id = s.id, at = s.at; if (f.end(id) && pw.I.pageOf(book, at).list.some(x => x.id === id)) done.push([at, id]); } },
      erase: () => { if (done.length) { const [i] = pick(done); f.erase(i, done.filter(d => d[0] === i && rnd() < 0.6).map(d => d[1])); } },
      eraseLive: () => { const s = live(); if (s) f.erase(s.at, [s.id]); },
      refeed: () => { f.close(); f = pw.I.feed(keyName); done = []; },
      flush: async () => { await pump(); runRaf(aw); },
    };
    // 비중 — 획을 만드는 동작이 자주, 목록 전체를 바꾸는 동작은 가끔
    const bag = ["tool", "down", "down", "move", "move", "move", "up", "up", "esc", "undo", "undo", "redo", "clear", "clearAll", "next", "prev",
      "begin", "begin", "add", "add", "add", "end", "end", "erase", "eraseLive", "refeed", "flush", "flush"];
    for (let k = 0; k < n; k++) {
      const a = pick(bag);
      log.push(a);
      await acts[a]();
      steps++;
    }
    // 진행 중인 것을 모두 끝내고 중계를 비운다
    if (held()) fire(at(), "pointerup", xy());
    f.close();
    await pump();
    runRaf(aw);
    const pages = [0, 1, 2], pIds = pages.map(i => pw.I.pageOf(book, i).list.map(s => s.id).join()), aIds = pages.map(i => v.ids(i).join());
    const pS = JSON.stringify(P.slides.map(inkOf)), aS = JSON.stringify(aw.P.slides.map(inkOf));
    const loads = pw.I.load(keyName + "-copy", pw.I.dump(keyName));
    const within = book.strokes <= pw.I.LIMIT.strokes && book.points <= pw.I.LIMIT.points;
    const good = JSON.stringify(pIds) === JSON.stringify(aIds) && pS === aS && rets.every(r => r === true) && v.held().live === 0 && loads && within && !book.live && !book.feedLive;
    if (!good) { bad++; console.log("무작위 실패 씨앗=" + seed + " 걸음=" + JSON.stringify(log) + " 발표자=" + JSON.stringify(pIds) + " 청중=" + JSON.stringify(aIds) + " svg같음=" + (pS === aS) + " apply=" + JSON.stringify(rets.filter(r => r !== true)) + " load=" + loads + " 상한안=" + within); }
    pw.H.stop();
    aw.H.stop();
    pw.I.drop(keyName);
    pw.I.drop(keyName + "-copy");
  }
  ok("무작위 엇갈림: " + FUZZ_ROUNDS + "판(" + steps + "걸음) 모두 발표자와 받는 쪽의 id 목록·SVG 가 같고 dump 가 load 되며 상한 안이다", bad === 0, { bad, ms: Date.now() - t0 });
  console.log("무작위 엇갈림 걸린 시간 " + (Date.now() - t0) + "ms, 걸음 " + steps);
}

mirrorCases().then(clearAllCases).then(feedCases).then(feedOrderCases).then(feedFuzzCases).then(() => console.log("PRESENT INK DONE cases=" + cases + " failed=" + failed), e => { console.log("실패 거울 시험 예외 — " + (e && e.stack)); process.exit(1); });
