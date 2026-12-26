// 크게 보기 부품(lightbox.js — itda-markdown#174) 단독 시험. Go 시험(lightbox_test.go TestLightbox)이 lightbox.js 경로를 넘긴다(overlay 를 따른다).
// 1부는 원본(데스크톱 itda-hyve testdata/lightbox_caption.cjs — itda-markdown#121 캡션) 24 사례를 그대로 옮긴 것이고, 2부는 이 모듈에서 더한
// 크기 규칙(창 90%·표 3배 상한·쪽 배율)·닫힘·다시 맞춤·표 번호·껍데기·SVG·스크롤 막대 사례다.
// 문서 요소는 작은 흉내다 — 무엇을 만들고 어떤 크기를 거는지만 본다. 실제 모양(창 틀 CSS .lb·.lb-*)은 브라우저로 본다.
"use strict";
const fs = require("fs");
const vm = require("vm");
let cases = 0, failed = 0;
function ok(name, cond, detail) {
  cases++;
  if (!cond) { failed++; console.log("실패 " + name + " — " + JSON.stringify(detail === undefined ? null : detail)); } else console.log("통과 " + name);
}

// ==== 1부: 캡션(원본 24 사례 그대로)
class El {
  constructor(tag, attrs) {
    this.tagName = tag.toUpperCase();
    this.attrs = Object.assign({}, attrs || {});
    this.children = [];
    this.style = {};
    this.text = "";
    this.className = this.attrs.class || "";
    const cl = new Set(this.className.split(/\s+/).filter(Boolean));
    this.classList = { add: c => cl.add(c), remove: (...cs) => cs.forEach(c => cl.delete(c)), contains: c => cl.has(c) };
  }
  appendChild(c) { this.children.push(c); c.parentElement = this; return c; }
  set textContent(v) { this.children = []; this.text = String(v); }
  get textContent() { return this.text + this.children.map(c => c.textContent).join(""); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  cloneNode() { const c = new El(this.tagName, this.attrs); c.naturalWidth = this.naturalWidth; c.naturalHeight = this.naturalHeight; return c; }
  getBoundingClientRect() { return this.rect || { left: 0, top: 0, width: 400, height: 200 }; }
  // 캡션 높이: 기본 44. capModel 이 있으면 그 폭(style.width)에서의 높이 — 글자 수 × 15px 를 폭으로 나눈 줄 수 × 24px(좁으면 줄이 는다)
  get offsetHeight() {
    if (this.className !== "lb-cap") return 0;
    if (!capModel) return 44;
    const w = parseFloat(this.style.width) || 1;
    return Math.ceil(this.text.length * 15 / w) * 24;
  }
  closest() { return null; }
}
let capModel = false;
function load(vw, vh) {
  const body = new El("body");
  const ctx = { console, setTimeout: () => 0, clearTimeout: () => {}, document: { body, createElement: t => new El(t) } };
  ctx.window = ctx;
  ctx.window.innerWidth = vw || 1000;
  ctx.window.innerHeight = vh || 600;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(process.argv[2], "utf8"), ctx);
  return { L: ctx.window.ItdaLightbox, body };
}
const img = () => { const i = new El("img", { src: "a.png", alt: "설명 글", tabindex: "0", id: "x", style: "width:1px", "data-fig": "zoom" }); i.naturalWidth = 2000; i.naturalHeight = 1000; return i; };

// 1. 캡션 옵션이 없으면 지금 꼴 그대로 — .lb 직계가 그림 복제본, 화면 90%(900×540) 안 비율 유지
{
  const { L, body } = load();
  const lb = L.create(body, {});
  lb.open(img());
  const c = lb.el.children[0];
  ok("캡션 없음: 직계가 그림", lb.el.children.length === 1 && c.className === "lb-img" && c.attrs.src === "a.png", c && c.className);
  ok("캡션 없음: 크기 900×450", c.style.width === "900px" && c.style.height === "450px", c.style);
  ok("복제본에 id·tabindex·style 이 없다", !("id" in c.attrs) && !("tabindex" in c.attrs) && !("style" in c.attrs), c.attrs);
}
// 2. 캡션이 빈 글·공백이면 캡션 없이
{
  const { L, body } = load();
  const lb = L.create(body, { caption: () => "   " });
  lb.open(img());
  ok("빈 캡션: 직계가 그림", lb.el.children.length === 1 && lb.el.children[0].className === "lb-img");
}
// 3. 캡션이 있으면 .lb-fig 안에 그림과 .lb-cap(글자로만·aria-hidden), 그림 높이 상한이 캡션 높이(44 + 사이 10)만큼 준다
{
  const { L, body } = load();
  let got = null;
  const lb = L.create(body, { caption: h => { got = h; return "  <b>설명</b> 글  "; } });
  const src = img();
  lb.open(src);
  const fig = lb.el.children[0];
  ok("캡션: 직계가 .lb-fig", lb.el.children.length === 1 && fig.className === "lb-fig" && fig.children.length === 2, fig && fig.className);
  const [c, cap] = fig.children;
  ok("캡션: 부른 쪽에 원본 그림을 넘긴다", got === src);
  ok("캡션: 그림 다음 .lb-cap, 앞뒤 공백을 뺀 글자 그대로(요소를 만들지 않음)", c.className === "lb-img" && cap.className === "lb-cap" && cap.textContent === "<b>설명</b> 글" && cap.children.length === 0);
  ok("캡션: 화면 읽기에서 감춘다(alt 와 두 번 읽지 않게)", cap.attrs["aria-hidden"] === "true");
  // H = 540, 캡션 54 → 그림 높이 486, 너비 972 이지만 W 900 이 먼저라 900×450 — 높이가 모자라지 않으면 그대로
  ok("캡션: 높이가 남으면 그림 크기 그대로", c.style.width === "900px" && c.style.height === "450px", c.style);
  ok("캡션 폭은 그림 폭(창 90% 상한)", cap.style.width === "900px", cap.style);
}
{
  const { L, body } = load();
  const lb = L.create(body, { caption: () => "설명" });
  const tall = img(); tall.naturalWidth = 1000; tall.naturalHeight = 1000;
  lb.open(tall);
  const [c, cap] = lb.el.children[0].children;
  // H 540 - 캡션 54 = 486 → 486×486
  ok("캡션: 높이가 모자라면 캡션 높이만큼 그림을 줄인다", c.style.width === "486px" && c.style.height === "486px", c.style);
  ok("캡션: 좁은 그림 아래 캡션은 최소 폭 360 과 그림 폭 중 큰 쪽", cap.style.width === "486px", cap.style);
  ok("배율은 쪽에서 보이던 너비 대비", Math.abs(lb.zoom() - 486 / 400) < 1e-9, lb.zoom());
}
{
  const { L, body } = load();
  const lb = L.create(body, { caption: () => "설명" });
  const small = img(); small.naturalWidth = 200; small.naturalHeight = 100; small.rect = { left: 0, top: 0, width: 200, height: 100 };
  lb.open(small);
  const [c, cap] = lb.el.children[0].children;
  ok("작은 그림: 원본 크기, 캡션은 최소 폭 360", c.style.width === "200px" && cap.style.width === "360px", { c: c.style, cap: cap.style });
  ok("닫으면 종류가 빈다", lb.close() === true && lb.kind() === "");
}
// 4. 긴 캡션(리뷰 1회차 P2-1) — 그림은 창 90% 높이의 60%(그림이 더 작으면 그림 크기) 아래로 줄지 않고, 캡션은 남은 높이를 max-height 로 받아 그 안에서 굴린다
capModel = true;
{
  const { L, body } = load(1000, 600); // W 900, H 540
  const long = "아주 긴 설명 ".repeat(400); // 2800 자 — 어느 폭에서도 화면보다 높다
  const lb = L.create(body, { caption: () => long });
  const sq = img(); sq.naturalWidth = 1000; sq.naturalHeight = 1000;
  lb.open(sq);
  const [c, cap] = lb.el.children[0].children;
  ok("화면을 넘는 캡션: 그림은 H×0.6 = 324 를 지킨다(1px 로 줄지 않음)", c.style.width === "324px" && c.style.height === "324px", c.style);
  ok("화면을 넘는 캡션: 캡션 높이 상한 = 540 - 324 - 10 = 206", cap.style.maxHeight === "206px", cap.style);
  ok("화면을 넘는 캡션: 캡션 폭은 최소 360", cap.style.width === "360px", cap.style);
}
{
  const { L, body } = load(1000, 600);
  const lb = L.create(body, { caption: () => "아주 긴 설명 ".repeat(400) });
  const small = img(); small.naturalWidth = 200; small.naturalHeight = 100; small.rect = { left: 0, top: 0, width: 200, height: 100 };
  lb.open(small);
  const [c, cap] = lb.el.children[0].children;
  ok("작은 그림 + 긴 캡션: 그림은 원래 크기(60% 보다 작음)", c.style.width === "200px" && c.style.height === "100px", c.style);
  ok("작은 그림 + 긴 캡션: 캡션 상한 = 540 - 100 - 10 = 430", cap.style.maxHeight === "430px", cap.style);
}
{
  const { L, body } = load(400, 300); // 좁고 낮은 창: W 360, H 270
  const lb = L.create(body, { caption: () => "설명 글이 좁은 창에서는 여러 줄로 꺾인다 ".repeat(6) });
  const wide = img(); // 2000×1000
  lb.open(wide);
  const [c, cap] = lb.el.children[0].children;
  const w = parseFloat(c.style.width), hh = parseFloat(c.style.height), mh = parseFloat(cap.style.maxHeight);
  ok("좁은 창: 그림 폭은 창 90%(360) 안, 높이는 60%(162) 이상", w <= 360 && hh >= 162 - 1, c.style);
  ok("좁은 창: 그림 + 사이 + 캡션 상한 = H(270)", Math.abs(hh + 10 + mh - 270) <= 1, { hh, mh });
  ok("좁은 창: 캡션 폭은 창 90% 상한(360)", cap.style.width === "360px", cap.style);
}
{
  // 폭이 바뀌면 다시 잰다(리뷰 2회차 P3-1) — 처음 폭(540)에서는 한 줄이지만 줄인 폭(506)에서는 두 줄이 되는 캡션.
  // 한 번만 재면 그림 506·캡션 상한 24 가 되어 두 번째 잼을 가른다
  const { L, body } = load(1000, 600);
  const text = "가".repeat(35); // 525px 분량: 525 이상 폭 1줄(24), 360~524 폭 2줄(48)
  const lb = L.create(body, { caption: () => text });
  const tall = img(); tall.naturalWidth = 1000; tall.naturalHeight = 1000;
  lb.open(tall);
  const [c, cap] = lb.el.children[0].children;
  // 첫 잼: 폭 540 → 1줄 24 → 그림 540-34 = 506. 둘째 잼: 폭 506 → 2줄 48 → 그림 540-58 = 482. 상한 540-482-10 = 48
  ok("폭을 줄인 뒤 다시 잰 높이로 맞춘다(한 번만 재면 506·24)", c.style.height === "482px" && cap.style.maxHeight === "48px" && cap.style.width === "482px", { c: c.style, cap: cap.style });
}
capModel = false;

// ==== 2부: 크기 규칙·닫힘·표·SVG(itda-markdown#174 에서 더함). 선택자는 tag·.class 와 쉼표 목록만 아는 조금 더 큰 흉내다.
class N {
  constructor(tag, cls, kids) {
    this.tagName = tag.toUpperCase();
    this.attrs = {};
    this.kids = [];
    this.parentElement = null;
    this.text = "";
    this.style = { setProperty(k, v) { this[k] = v; } };
    this._cls = new Set(String(cls || "").split(/\s+/).filter(Boolean));
    const c = this._cls;
    this.classList = { add: (...a) => a.forEach(x => c.add(x)), remove: (...a) => a.forEach(x => c.delete(x)), contains: x => c.has(x) };
    this.scrollTop = this.scrollLeft = 0;
    this.clientWidth = 1280; this.clientHeight = 720; this.clientLeft = 0; this.clientTop = 0;
    for (const k of kids || []) this.appendChild(k);
  }
  get className() { return [...this._cls].join(" "); }
  set className(v) { this._cls.clear(); for (const x of String(v).split(/\s+/).filter(Boolean)) this._cls.add(x); }
  get children() { return this.kids; }
  get isConnected() { let n = this; while (n.parentElement) n = n.parentElement; return !!n.root; }
  appendChild(k) { k.parentElement = this; this.kids.push(k); return k; }
  set textContent(v) { for (const k of this.kids) k.parentElement = null; this.kids = []; this.text = String(v); }
  get textContent() { return this.text + this.kids.map(k => k.textContent).join(""); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  matches(sel) {
    return sel.split(",").some(s => {
      const m = /^([a-z]*)((?:\.[\w-]+)*)$/i.exec(s.trim());
      if (!m) return false;
      if (m[1] && this.tagName !== m[1].toUpperCase()) return false;
      return (m[2].match(/\.[\w-]+/g) || []).every(c => this._cls.has(c.slice(1)));
    });
  }
  closest(sel) { for (let e = this; e; e = e.parentElement) if (e.matches(sel)) return e; return null; }
  querySelectorAll(sel) { const out = []; const walk = e => { for (const k of e.kids) { if (k.matches(sel)) out.push(k); walk(k); } }; walk(this); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  cloneNode(deep) {
    const c = new N(this.tagName.toLowerCase(), this.className);
    c.attrs = { ...this.attrs };
    c.text = this.text;
    c.viewBox = this.viewBox;
    if (deep) for (const k of this.kids) c.appendChild(k.cloneNode(true));
    return c;
  }
  getBoundingClientRect() { return this.rect || { left: 0, top: 0, width: 400, height: 200 }; }
  // 표 카드의 그린 크기 — 시험이 card(.lb-page)마다 정한다(cardSize)
  get offsetWidth() { return this._cls.has("lb-page") ? cardSize[0] : 0; }
  get offsetHeight() { return this._cls.has("lb-page") ? cardSize[1] : 0; }
}
let cardSize = [200, 100];
function load2(vw, vh) {
  const body = new N("body");
  body.root = true;
  const timers = [];
  const ctx = { console, setTimeout: f => { timers.push(f); return timers.length; }, clearTimeout: id => { if (id) timers[id - 1] = null; },
    document: { body, createElement: t => new N(t) } };
  ctx.window = ctx;
  ctx.window.innerWidth = vw || 1000;
  ctx.window.innerHeight = vh || 600;
  // 계산 스타일: 숨은 caption(hidden 표지)은 display none, 쪽 카드(.lb-page)는 안쪽 여백 14·18(창 틀 CSS 의 값)
  ctx.window.getComputedStyle = e => e._cls.has("hidden") ? { display: "none" } : e._cls.has("lb-page") ? { paddingLeft: "18px", paddingRight: "18px", paddingTop: "14px", paddingBottom: "14px" } : {};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(process.argv[2], "utf8"), ctx);
  return { L: ctx.window.ItdaLightbox, body, win: ctx.window, runTimers: () => { const t = timers.splice(0); t.forEach(f => f && f()); } };
}
const pic = (nw, nh, rect) => { const i = new N("img"); i.attrs.src = "b.png"; i.naturalWidth = nw; i.naturalHeight = nh; if (rect) i.rect = rect; return i; };

// 5. 내보내는 것과 이미지 크기 규칙(창 90% 안, 원본 크기·쪽에서 보이던 크기 중 큰 쪽)
{
  const { L, body } = load2();
  ok("내보냄: create·SEL·FILL·TABLE_MAX", typeof L.create === "function" && L.SEL === "img, table, svg.chart-svg, svg.diagram-svg" && L.FILL === 0.9 && L.TABLE_MAX === 3, Object.keys(L));
  const lb = L.create(body, { cls: "fig-lb" });
  ok("만들 때 root 의 끝에 .lb(+cls) 하나, 닫힌 상태", body.kids.length === 1 && lb.el.className === "lb fig-lb" && lb.kind() === "" && lb.hit() === null && !body.classList.contains("lb-on"));
  const unk = pic(0, 0); // 아직 안 읽힌 그림 — 쪽에서 보이던 비율(400×200)로 창 90% 까지
  lb.open(unk);
  ok("원본 크기를 모르면 창 90% 까지(900×450)", lb.el.kids[0].style.width === "900px" && lb.el.kids[0].style.height === "450px", lb.el.kids[0].style);
  lb.open(pic(200, 100));
  ok("원본이 쪽에서 보이던 것보다 작으면 쪽 크기(400×200) — 줄이지 않는다", lb.el.kids[0].style.width === "400px" && lb.zoom() === 1, lb.el.kids[0].style);
  ok("다시 열면 앞 내용을 비우고 새 복제본 하나", lb.el.kids.length === 1);
  lb.open(pic(1000, 2000, { left: 0, top: 0, width: 100, height: 200 }));
  ok("세로 그림은 높이 90%(540)가 상한 — 270×540, 배율 2.7", lb.el.kids[0].style.width === "270px" && lb.el.kids[0].style.height === "540px" && Math.abs(lb.zoom() - 2.7) < 1e-9, [lb.el.kids[0].style, lb.zoom()]);
}
// 6. root 가 body 가 아니면(발표 #present) root 상자 기준, 열고 닫을 때 표지·알림
{
  const { L, body, runTimers } = load2();
  const root = body.appendChild(new N("div", "present"));
  root.clientWidth = 1280; root.clientHeight = 720;
  const log = [];
  const lb = L.create(root, { onOpen: (k, z) => log.push(["open", k, z]), onClose: () => log.push(["close"]) });
  const h = body.appendChild(new N("div", "page")).appendChild(pic(4000, 1000)); // 문서에 붙은 대상(relayout 이 다시 연다)
  lb.open(h);
  ok("root 상자 기준 90%(1152×288 — 너비가 먼저)", lb.el.kids[0].style.width === "1152px" && lb.el.kids[0].style.height === "288px", lb.el.kids[0].style);
  ok("열면 root 에 lb-on, kind·hit, onOpen(종류·배율) 한 번", root.classList.contains("lb-on") && lb.kind() === "img" && lb.hit() === h && log.length === 1 && log[0][1] === "img" && Math.abs(log[0][2] - 1152 / 400) < 1e-9, log);
  ok("닫기: 참·lb-on 뗌·onClose 한 번·내용은 페이드 뒤에 비운다", lb.close() === true && !root.classList.contains("lb-on") && lb.kind() === "" && lb.hit() === null && log.length === 2 && lb.el.kids.length === 1);
  ok("이미 닫혔으면 거짓·onClose 를 다시 부르지 않는다", lb.close() === false && log.length === 2);
  runTimers();
  ok("페이드(250ms) 뒤 내용을 비운다", lb.el.kids.length === 0);
  lb.open(h);
  lb.close();
  lb.open(h); // 페이드 중 다시 열면 비우기 타이머를 지운다
  runTimers();
  ok("닫힘 페이드 중 다시 열면 내용이 남는다", lb.kind() === "img" && lb.el.kids.length === 1);
  // 다시 맞춤: 창 크기가 바뀌면 같은 대상을 다시 연다, 대상이 문서에서 떨어졌으면 닫는다
  root.clientWidth = 640;
  lb.relayout();
  ok("relayout: 새 상자 기준으로 다시 연다(576)", lb.el.kids[0].style.width === "576px" && lb.kind() === "img", lb.el.kids[0].style);
  const page = body.appendChild(new N("div", "page"));
  const att = page.appendChild(pic(400, 200));
  lb.open(att);
  page.parentElement = null; body.kids.splice(body.kids.indexOf(page), 1);
  lb.relayout();
  ok("relayout: 대상이 떨어졌으면 닫는다", lb.kind() === "" && !root.classList.contains("lb-on"));
  lb.relayout();
  ok("relayout: 닫혀 있으면 아무것도 하지 않는다", lb.kind() === "");
}
// 7. 표: 쪽 카드·본문·껍데기를 얕게 복제해 감싸고, 쪽에서 보이던 크기 이상 그 3배 이하로 zoom
function tableWorld(scale) {
  const w = load2();
  const deck = w.body.appendChild(new N("div", "deck"));
  const cap = (hidden) => { const c = new N("caption", hidden ? "hidden" : ""); return c; };
  const t1 = new N("table", "", [cap(false)]);
  const t2 = new N("table", "", [cap(true)]); // 숨은 caption(결재란 꼴) — 세지 않는다
  const tHit = new N("table", "", [cap(false), new N("tbody", "", [new N("tr", "", [new N("td")])])]);
  const col = new N("div", "column pr-pending", [new N("p"), tHit]); // 형제 p 는 껍데기에 따라오지 않는다
  col.attrs.id = "c1";
  const cols = new N("div", "columns", [col, new N("div", "column")]);
  const pb = new N("div", "page-body", [t1, t2, cols]);
  pb.attrs.id = "pb";
  pb.rect = { left: 0, top: 0, width: 600 * (scale || 1), height: 400 };
  const card = new N("div", "page slide pr-cur pr-slide", [pb]);
  card.attrs.id = "s1";
  deck.appendChild(card);
  deck.appendChild(new N("div", "notes", [new N("caption")])); // 본문 밖 caption — 세지 않는다
  return Object.assign(w, { deck, card, pb, tHit, scale: scale || 1 });
}
{
  const w = tableWorld(1);
  const lb = w.L.create(w.body, { scale: () => w.scale, card: () => w.card, scope: () => w.deck });
  cardSize = [200, 100];
  lb.open(w.tHit);
  const c = lb.el.kids[0];
  ok("표: 직계는 쪽 카드 복제본(lb-page, 덱 표지·id 없음)", c.classList.contains("lb-page") && c.classList.contains("page") && c.classList.contains("slide") && !c.classList.contains("pr-cur") && !c.classList.contains("pr-slide") && !("id" in c.attrs), c.className);
  const b = c.kids[0];
  ok("표: 카드 안 본문(.page-body) 복제본 하나, id 없음, 너비 상한 = 쪽 본문 너비 / 배율", c.kids.length === 1 && b.classList.contains("page-body") && !("id" in b.attrs) && b.style.maxWidth === "600px", b.style);
  const s1 = b.kids[0], s2 = s1 && s1.kids[0];
  ok("표: 중간 조상 껍데기(columns → column) — lb-shell 표지, 차례로 나타내기 표지·id 를 뗀다, 형제 없음",
    b.kids.length === 1 && s1.classList.contains("columns") && s1.classList.contains("lb-shell") && s1.kids.length === 1 &&
    s2.classList.contains("column") && s2.classList.contains("lb-shell") && !s2.classList.contains("pr-pending") && !("id" in s2.attrs) && s2.kids.length === 1 && s2.kids[0].tagName === "TABLE",
    s1 && s1.className);
  ok("표: 깊은 복제(행·칸까지)", s2.kids[0].querySelectorAll("td").length === 1);
  ok("표 번호: 범위(덱)의 본문 안에서 보이는 caption 앞 수 — 숨은 것·본문 밖은 세지 않는다(tbl 1)", c.style["counter-reset"] === "tbl 1", c.style);
  ok("작은 표(200×100): 3배 상한 — zoom 3", c.style.zoom === "3" && lb.zoom() === 3 && lb.kind() === "table", [c.style.zoom, lb.zoom()]);
  cardSize = [1000, 300];
  lb.open(w.tHit);
  ok("넓은 표(1000×300): 창 90%(0.9)가 쪽 크기(배율 1)보다 작으면 쪽 크기 — zoom 1(줄이지 않는다, 넘치면 안에서 굴린다)", lb.el.kids[0].style.zoom === "1", lb.el.kids[0].style.zoom);
  cardSize = [300, 400];
  lb.open(w.tHit);
  ok("높은 표(300×400): 높이 90%(540/400 = 1.35) 가 먼저", lb.el.kids[0].style.zoom === "1.35", lb.el.kids[0].style.zoom);
}
{
  const w = tableWorld(0.5); // 쪽이 반으로 그려진 화면(쪽 배율 0.5)
  const lb = w.L.create(w.body, { scale: () => w.scale, card: () => w.card });
  cardSize = [200, 100];
  lb.open(w.tHit);
  const c = lb.el.kids[0];
  ok("쪽 배율 0.5: 3배 상한은 배율 기준(1.5), 본문 너비 상한은 배율을 걷어 낸 값(600)", c.style.zoom === "1.5" && c.kids[0].style.maxWidth === "600px", [c.style.zoom, c.kids[0].style.maxWidth]);
  ok("scope 가 없으면 card 에서 센다(tbl 1)", c.style["counter-reset"] === "tbl 1", c.style);
  cardSize = [3000, 2000];
  lb.open(w.tHit);
  ok("쪽 배율 0.5 의 큰 표: 쪽에서 보이던 크기(0.5) 아래로 줄이지 않는다", lb.el.kids[0].style.zoom === "0.5", lb.el.kids[0].style.zoom);
}
{
  // 대상 표의 caption 자신이 숨은 것(결재란 .approval caption)이어도 앞의 보이는 caption 수를 센다(번호는 숨지만 값은 일관되게)
  const w = load2();
  const t1 = new N("table", "", [new N("caption")]);
  const tHit = new N("table", "", [new N("caption", "hidden")]);
  const pb = new N("div", "page-body", [t1, new N("div", "approval", [tHit])]);
  const card = new N("div", "page", [pb]);
  w.body.appendChild(card);
  const lb = w.L.create(w.body, { card: () => card });
  lb.open(tHit);
  ok("숨은 caption 의 표: 앞의 보이는 caption 하나를 센다(tbl 1)", lb.el.kids[0].style["counter-reset"] === "tbl 1", lb.el.kids[0].style);
}
{
  // caption 없는 표는 0, 본문 바로 아래 표는 껍데기 없음, body(hit) 옵션
  const w = load2();
  const t = new N("table");
  const pb = new N("div", "page-body", [t]);
  const card = new N("div", "page", [pb]);
  w.body.appendChild(card);
  let asked = null;
  const lb = w.L.create(w.body, { card: () => card, body: h => { asked = h; return pb; } });
  lb.open(t);
  const c = lb.el.kids[0];
  ok("caption 없는 표: tbl 0, 본문 바로 아래면 껍데기 없음, body 옵션에 대상을 넘긴다", c.style["counter-reset"] === "tbl 0" && c.kids[0].kids.length === 1 && c.kids[0].kids[0].tagName === "TABLE" && asked === t);
}
// 8. SVG(차트·다이어그램): viewBox 비율로 창 90%(카드 여백 뺌)까지, 배율은 쪽에서 그려진 너비 대비
{
  const w = load2();
  const svg = new N("svg", "chart-svg");
  svg.viewBox = { baseVal: { width: 400, height: 200 } };
  svg.rect = { left: 0, top: 0, width: 800, height: 300 }; // 쪽의 svg 상자는 본문 너비를 다 쓴다 — 그림은 가운데 600×300
  const fig = new N("figure", "chart chart-play", [svg]);
  const pb = new N("div", "page-body", [fig]);
  const card = new N("div", "page", [pb]);
  w.body.appendChild(card);
  const lb = w.L.create(w.body, { card: () => card });
  lb.open(svg);
  const c = lb.el.kids[0], sv = c.kids[0].kids[0].kids[0];
  ok("SVG: 카드 > 본문 > 껍데기(figure, chart-play 뗌) > svg", c.classList.contains("lb-page") && c.kids[0].kids[0].classList.contains("lb-shell") && !c.kids[0].kids[0].classList.contains("chart-play") && sv.tagName === "SVG", c.kids[0].kids[0].className);
  // W 900 - 여백 36 = 864, (540 - 28) × 2 = 1024 → 864×432
  ok("SVG: viewBox 비율로 창 90% − 카드 여백(864×432)", sv.style.width === "864px" && sv.style.height === "432px", sv.style);
  ok("SVG: 배율 = 864 / 그려진 너비 600(상자 800 이 아니다)", Math.abs(lb.zoom() - 864 / 600) < 1e-9 && lb.kind() === "svg", lb.zoom());
  ok("SVG 는 zoom 을 걸지 않는다(크기로 키운다)", c.style.zoom === undefined);
}
// 9. 스크롤 막대 판정: 라이트박스 자체를 누른 것만, 내용 칸 밖이면 막대
{
  const w = load2();
  const lb = w.L.create(w.body, {});
  lb.el.clientWidth = 1265; lb.el.clientHeight = 720;
  lb.el.rect = { left: 0, top: 0, width: 1280, height: 720 };
  ok("스크롤 막대: 오른쪽 15px 띠 안(1270)이면 참", lb.onScrollbar({ target: lb.el, clientX: 1270, clientY: 10 }) === true);
  ok("스크롤 막대: 내용 칸 안이면 거짓", lb.onScrollbar({ target: lb.el, clientX: 640, clientY: 10 }) === false);
  ok("스크롤 막대: 복제본 위 누르기는 거짓", lb.onScrollbar({ target: new N("img"), clientX: 1270, clientY: 10 }) === false);
}

console.log(`R174 LIGHTBOX DONE cases=${cases} failed=${failed}`);
