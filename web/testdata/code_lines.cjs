// 코드 블록 줄 감싸기(codelines.js — itda-markdown#172 기본판, 원본 시험은 데스크톱 itda-hyve#435 의 같은 이름 파일)를 최소 DOM 대역으로 돌린다
// (codelines_test.go). 인자: codelines.js 경로, pager.js 에서 뗀 splitPre 원문 경로, share.js 경로(뒤 둘은 Go 가 넘긴다 — 변이 시험의 overlay 를 따른다).
// 줄 감싸기(code 안을 줄마다 span.ln[data-n]으로 — textContent 는 감싸기 전과 바이트까지 같다), 여러 줄에 걸친
// 강조 토큰의 줄 나눔(클래스 구조 보존)과 줄바꿈 글자의 소속(요소 밖 \n 은 줄 span 직속), 멱등, 제외 대상(1줄·끝 줄바꿈
// 하나뿐·빈 블록·raw-source·노트 — 원본 컨테이너 .notes 와 노트 칸 .sn-body·.pr-notes-body·code 없는 pre),
// 번호 자릿수 속성(5 자리 상한), wrap 반환 수, 복제 비용(줄마다 강조 span 이 있어도 cloneNode 수는 노드+줄 수에
// 선형 — itda-hyve#435 리뷰 [2]), 단 나누기·줄 강조·diff 표지·블록 번호 끄기·줄 흐리기·console 프롬프트.
// itda-markdown 에서 더한 것: 쪽 나눔은 pager.js 의 실제 splitPre 로 자른다(원본 시험은 복제 알고리즘을 흉내 냈다), 의뢰서의 깨지는 입력
// (번호 끈 문서의 2줄 블록에 dim=2 만), share.js 가 내는 호스트 부품 이름(pick "CodeLines")과 render 의 wrap 호출(번호 끔 값 읽기)을
// share.js 원문에서 떼어 그대로 부른 뒤 쪽 나눔까지 잇는 종단에 가까운 사례. 실제 화면 위치(번호 칸·띠)는 브라우저로 본다 — 미검증.
"use strict";
const fs = require("fs");
const vm = require("vm");

const [srcPath, splitPath, sharePath] = process.argv.slice(2);
if (!srcPath || !splitPath || !sharePath) throw new Error("인자: codelines.js splitPre-원문 share.js");

class Text {
  constructor(t) { this.nodeType = 3; this.data = t; this.nextSibling = null; this.parentElement = null; }
  get parentNode() { return this.parentElement; }
  get textContent() { return this.data; }
}
class Elem {
  constructor(tag, attrs) {
    this.nodeType = 1; this.tagName = tag.toUpperCase(); this.attrs = Object.assign({}, attrs); this.kids = []; this.parentElement = null; this.nextSibling = null;
  }
  get parentNode() { return this.parentElement; }
  get firstChild() { return this.kids[0] || null; }
  get childNodes() { return this.kids; }
  get lastElementChild() { return this.kids.filter(k => k.nodeType === 1).pop() || null; }
  get classList() {
    const cs = String(this.attrs.class || "").split(/\s+/).filter(Boolean);
    return {
      contains: c => cs.includes(c),
      add: c => { if (!cs.includes(c)) { cs.push(c); this.attrs.class = cs.join(" "); } },
    };
  }
  get textContent() { return this.kids.map(k => k.textContent).join(""); }
  getAttribute(k) { return k in this.attrs ? String(this.attrs[k]) : null; }
  setAttribute(k, v) { this.attrs[k] = v; }
  removeAttribute(k) { delete this.attrs[k]; }
  // cloneNode(false) 는 속성만 사본 — codelines.js 가 줄마다 조상 사본을 만들 때·splitPre 가 조각을 만들 때 쓰는 꼴
  cloneNode(deep) {
    const c = new Elem(this.tagName, {});
    for (const k of Object.keys(this.attrs)) c.attrs[k] = this.attrs[k];
    if (deep) for (const k of this.kids) c.append(k.cloneNode ? k.cloneNode(true) : new Text(k.data));
    return c;
  }
  append(...cs) {
    for (const c of cs) {
      const n = typeof c === "string" ? new Text(c) : c;
      if (this.kids.length) this.kids[this.kids.length - 1].nextSibling = n;
      n.parentElement = this;
      this.kids.push(n);
    }
    return this;
  }
  appendChild(n) { return this.append(n); }
  removeChild(n) {
    const i = this.kids.indexOf(n);
    if (i < 0) throw new Error("removeChild: 자식이 아님");
    this.kids.splice(i, 1);
    if (i > 0) this.kids[i - 1].nextSibling = this.kids[i] || null;
    n.parentElement = null;
    n.nextSibling = null;
    return n;
  }
  els() { return this.kids.filter(k => k.nodeType === 1); }
  // closest 은 이 시험이 쓰는 셀렉터만: ".class" · "tag" · "tag.class" — 셀렉터를 나눠 부르는 것과 대응
  closest(sel) {
    for (let e = this; e; e = e.parentElement) {
      if (e.nodeType !== 1) continue;
      const m = /^([a-zA-Z][a-zA-Z0-9-]*)?(?:\.([a-zA-Z][a-zA-Z0-9-]*))?$/.exec(sel.trim());
      if (m && (!m[1] || e.tagName === m[1].toUpperCase()) && (!m[2] || e.classList.contains(m[2]))) return e;
    }
    return null;
  }
  querySelector(sel) {
    const T = sel.toUpperCase();
    let out = null;
    (function walk(e) { if (out) return; for (const k of e.els()) { if (k.tagName === T) { out = k; return; } walk(k); } })(this);
    return out;
  }
  querySelectorAll(sel) {
    const out = [], T = sel.toUpperCase();
    (function walk(e) { for (const k of e.els()) { if (k.tagName === T) out.push(k); walk(k); } })(this);
    return out;
  }
}
const h = (tag, attrs, ...kids) => new Elem(tag, attrs).append(...kids);
// code 는 pre 안 code 요소 — 글자(문자열) 또는 자식 노드(강조 span)로 만든다.
const pre = (attrs, text, kids) => {
  const p = h("pre", attrs);
  const c = h("code", {});
  if (kids) for (const k of kids) c.append(k);
  else c.append(text);
  p.append(c);
  return p;
};
const lines = n => Array.from({ length: n }, (_, i) => "줄" + (i + 1)).join("\n") + "\n";

const doc = { createElement: tag => new Elem(tag), createTextNode: t => new Text(t) };
const ctx = { console, document: doc };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(srcPath, "utf8"), ctx);
const L = ctx.ItdaCodeLines;

// 쪽 나눔: pager.js 의 실제 splitPre(Go 가 떼어 준 원문). 한 쪽에 cap 줄이 들어간다고 보는 대역(code_copy.cjs 와 같은 꼴)
global.document = doc; // splitPre 는 전역 document 로 조각을 만든다
const lineCount = el => el.textContent.replace(/\n$/, "").split("\n").length;
const stage = h("div", {});
let cap = 3;
const fits = () => lineCount(stage.kids[stage.kids.length - 1]) <= cap;
const shallow = (el, cont) => { const c = el.cloneNode(false); if (cont) { c.removeAttribute("id"); c.classList.add("cont"); } return c; };
const splitPre = Function("shallow", "fits", fs.readFileSync(splitPath, "utf8") + "\nreturn splitPre;")(shallow, fits);
// split 은 paginate 처럼 넘치는 동안만 자른다 — 조각 목록
const split = p => {
  const out = [];
  for (let n = p; n;) {
    if (lineCount(n) <= cap) { out.push(n); break; }
    stage.kids.length = 0;
    const r = splitPre(n, stage);
    if (!r) { out.push(n); break; }
    out.push(r.head); n = r.tail;
  }
  return out;
};

let cases = 0, failed = 0;
function ok(name, cond, detail) { cases++; if (!cond) { failed++; console.log("실패 " + name + " — " + JSON.stringify(detail)); } else console.log("통과 " + name); }
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

// ---- 감싸기: 3줄 블록 → 줄마다 span.ln(data-n 1·2·3), textContent 불변, pre 표지(has-ln·자릿수)
{
  const flow = h("div", { class: "page-body" });
  const p = pre({ "data-line": "5" }, "aa\nbb\ncc\n");
  flow.append(p);
  const before = p.querySelector("code").textContent;
  eq("감싸기: wrap 반환 수", L.wrap(flow), 1);
  const spans = p.querySelector("code").els();
  eq("감싸기: 줄 span 3개", [spans.length, spans.map(s => s.getAttribute("data-n")), spans.map(s => s.getAttribute("class"))],
    [3, ["1", "2", "3"], ["ln", "ln", "ln"]]);
  eq("감싸기: 줄 span 글자(줄바꿈 포함, 마지막 줄이 끝 \\n 을 품는다)", spans.map(s => s.textContent), ["aa\n", "bb\n", "cc\n"]);
  ok("감싸기: textContent 바이트 불변", p.querySelector("code").textContent === before && p.textContent === before,
    { got: p.querySelector("code").textContent, before });
  ok("감싸기: pre 표지 has-ln·data-ln-digits=1", p.classList.contains("has-ln") && p.getAttribute("data-ln-digits") === "1",
    { cls: p.attrs.class, digits: p.getAttribute("data-ln-digits") });
}

// ---- 자릿수: 9줄 → 1, 10줄 → 2, 999줄 → 3, 10000줄 → 5(상한)
{
  for (const [n, d] of [[9, "1"], [10, "2"], [999, "3"], [10000, "5"]]) {
    const flow = h("div", {});
    const p = pre({}, lines(n));
    flow.append(p);
    L.wrap(flow);
    eq("자릿수: " + n + "줄 → " + d, p.getAttribute("data-ln-digits"), d);
  }
}

// ---- 여러 줄 강조 토큰: 줄 경계에서 나눠도 같은 hl 클래스가 각 줄에 남는다
{
  const flow = h("div", {});
  // Go 여러 줄 주석 꼴: span.hl-c 가 두 줄에 걸친다
  const p = pre({ "data-line": "2" }, null, [
    h("span", { class: "hl-c" }, "/* 코\n멘트 */"), new Text("\nx = 1\n"),
  ]);
  flow.append(p);
  const before = p.querySelector("code").textContent;
  L.wrap(flow);
  const spans = p.querySelector("code").els();
  eq("강조: 줄 수·번호", [spans.length, spans.map(s => s.getAttribute("data-n"))], [3, ["1", "2", "3"]]);
  const line1 = spans[0].els(), line2 = spans[1].els();
  ok("강조: 여러 줄 주석이 각 줄에 같은 클래스로 나뉨(클래스 구조 보존)",
    line1.length === 1 && line1[0].getAttribute("class") === "hl-c" && line1[0].textContent === "/* 코\n" &&
    line2.length === 1 && line2[0].getAttribute("class") === "hl-c" && line2[0].textContent === "멘트 */",
    { l1: spans[0].textContent, l2: spans[1].textContent, cls: [line1[0] && line1[0].attrs.class, line2[0] && line2[0].attrs.class] });
  ok("강조: textContent 바이트 불변", p.querySelector("code").textContent === before, { got: p.querySelector("code").textContent, before });

  // 한 줄 안에서 여러 토큰 + 줄 중간에서 시작해 다음 줄로 이어지는 문자열
  const flow2 = h("div", {});
  const p2 = pre({}, null, [
    new Text("a := "), h("span", { class: "hl-s" }, "\"첫줄\n둘째\""), new Text("\nb\n"),
  ]);
  flow2.append(p2);
  const before2 = p2.querySelector("code").textContent;
  L.wrap(flow2);
  const sp2 = p2.querySelector("code").els();
  eq("강조: 줄 중간 토큰도 줄 안에", [sp2.length, sp2[0].childNodes.length, sp2[0].els().map(x => x.getAttribute("class")), sp2[1].els().map(x => x.getAttribute("class"))],
    [3, 2, ["hl-s"], ["hl-s"]]);
  ok("강조: 섞인 줄도 textContent 불변", p2.querySelector("code").textContent === before2, { got: p2.querySelector("code").textContent, before: before2 });

  // 줄바꿈 글자의 소속 — 요소가 닫힌 뒤 오는 \n 은 요소 밖(원본 구조 그대로). 두 번째 줄의 끝 \n 이 span 안에 들지 않는다
  // (itda-hyve#435 리뷰 [2] 재작성 회귀: 앞 구현은 \n 을 그때 열린 요소 사본 안에 넣어 강조가 다음 줄까지 번졌다).
  {
    const flow = h("div", {});
    const p = pre({}, null, [h("span", { class: "hl-c" }, "주석"), new Text("\n코드\n")]);
    flow.append(p);
    L.wrap(flow);
    const sp = p.querySelector("code").els();
    eq("소속: 요소 밖 줄바꿈은 줄 span 직속", [sp.length, sp[0].els().map(x => [x.getAttribute("class"), x.textContent]), sp[0].childNodes.length, sp[1].els().length],
      [2, [["hl-c", "주석"]], 2, 0]);
  }
}

// ---- 빈 줄: 줄 span 이 줄바꿈만 품어도 번호는 data-n 으로 남는다
{
  const flow = h("div", {});
  const p = pre({}, "a\n\nb\n");
  flow.append(p);
  L.wrap(flow);
  const spans = p.querySelector("code").els();
  eq("빈 줄: 줄 span 3개, 가운데가 빈 줄", [spans.length, spans.map(s => s.textContent)], [3, ["a\n", "\n", "b\n"]]);
}

// ---- 멱등: 두 번째 wrap 은 아무것도 하지 않는다
{
  const flow = h("div", {});
  const p = pre({}, lines(4));
  flow.append(p);
  L.wrap(flow);
  const once = p.querySelector("code").els().map(s => s.textContent);
  eq("멱등: 두 번째 wrap 반환 수", L.wrap(flow), 0);
  eq("멱등: 구조 그대로", p.querySelector("code").els().map(s => s.textContent), once);
}

// ---- 제외: 1줄·끝 줄바꿈 하나뿐·빈 블록·raw-source·노트 칸·code 없는 pre
{
  const flow = h("div", {});
  const one = pre({}, "한 줄\n");           // 끝 줄바꿈 하나 → 내용 1줄
  const oneNoNl = pre({}, "한 줄");          // 줄바꿈 없음
  const raw = pre({ class: "raw-source", "data-line": "9" }, lines(5));
  const noCode = h("pre", {}, "pre>code 아님\n");
  flow.append(one, oneNoNl, raw, noCode);
  const noteFlow = h("div", {});
  // 실제 호출 시점 꼴 — wrap 은 slides.js build 전의 원본 흐름에서 돌아 노트의 조상은 :::notes 컨테이너(class notes)다
  const notes = h("div", { class: "notes" }, h("p", {}, new Text("노트:")), pre({}, lines(4)));
  const sn = h("div", { class: "sn-body" }, pre({}, lines(4)));
  const pr = h("div", { class: "pr-notes-body" }, pre({}, lines(4)));
  noteFlow.append(notes, sn, pr);
  eq("제외: 본문 흐름에서 wrap 수(대상 없음)", L.wrap(flow), 0);
  eq("제외: 노트 흐름에서 wrap 수", L.wrap(noteFlow), 0);
  const clean = el => !el.classList.contains("has-ln");
  ok("제외: 1줄·raw-source·code 없는 pre 를 감싸지 않음", [one, oneNoNl, raw, noCode].every(clean), {});
  ok("제외: 노트(.notes 원본 컨테이너)·노트 칸(.sn-body·.pr-notes-body) 안 pre 를 감싸지 않음",
    [notes.querySelector("pre"), sn.querySelector("pre"), pr.querySelector("pre")].every(clean), {});
  // 빈 블록("\n")도 1줄 취급
  const flowEmpty = h("div", {});
  const empty = pre({}, "\n");
  flowEmpty.append(empty);
  eq("제외: 빈 블록(끝 줄바꿈만)", L.wrap(flowEmpty), 0);
}

// ---- wrap 반환 수: 대상과 제외가 섞인 흐름
{
  const flow = h("div", {});
  const a = pre({}, lines(3)), b = pre({}, "한 줄\n"), c = pre({}, lines(12));
  flow.append(a, b, c);
  eq("반환 수: 대상만 센다(3줄·12줄)", [L.wrap(flow), a.classList.contains("has-ln"), c.classList.contains("has-ln"), b.classList.contains("has-ln")],
    [2, true, true, false]);
}

// ---- 비용: 감싸기는 원본 트리를 한 번 순회한다(itda-hyve#435 리뷰 [2] — 줄마다 전체를 다시 훑으면 줄 수×토큰 수).
// 줄마다 강조 span 2개+텍스트 3개인 1000줄에서 cloneNode 호출 수가 노드+줄 수의 상수 배 안에 든다.
{
  const N = 1000;
  const kids = [];
  for (let i = 0; i < N; i++) kids.push(new Text("v" + i + " := "), h("span", { class: "hl-s" }, "\"문자열\""), h("span", { class: "hl-k" }, "if"), new Text("\n"));
  const flow = h("div", {});
  const p = pre({}, null, kids);
  flow.append(p);
  const countNodes = n => n.nodeType === 3 ? 1 : n.kids.reduce((a, k) => a + countNodes(k), 1);
  const nodes = countNodes(p.querySelector("code")); // 요소+텍스트 노드 수(자기 자신 포함)
  const origClone = Elem.prototype.cloneNode;
  let clones = 0;
  Elem.prototype.cloneNode = function (d) { clones++; return origClone.call(this, d); };
  try {
    L.wrap(flow);
  } finally {
    Elem.prototype.cloneNode = origClone;
  }
  ok("비용: 1000줄×줄마다 강조 span 2개도 감싸기 성공·글자 수 일치", p.querySelector("code").els().length === N && p.querySelector("code").textContent.split("\n").length - 1 === N, {});
  ok("비용: cloneNode 호출 수는 노드+줄 수의 상수 배(선형)", clones <= 3 * (nodes + N) && clones <= 2 * N + 10,
    { clones, nodes, lines: N });
}

// ---- 단 나누기(itda-hyve#487): 줄 번호를 꺼도(wrap numbers:false) 노트가 아닌 2줄 이상 data-cols 블록은 번호 없이 감싸고 has-cols 를
// 단다(has-ln·data-ln-digits 없음). 1줄 cols 블록·노트는 has-cols 가 없다. 켬(기본 wrap)에서는 cols 블록에 has-ln·has-cols 둘 다.
{
  const flow = h("div", {});
  const c = pre({ "data-cols": "2" }, lines(5)), plain = pre({}, lines(5)), c1 = pre({ "data-cols": "3" }, "한 줄\n");
  const note = h("div", { class: "notes" }, pre({ "data-cols": "2" }, lines(3)));
  flow.append(c, plain, c1, note);
  const before = c.querySelector("code").textContent;
  const np = note.querySelector("pre");
  eq("단 끔: 번호 끔 wrap 은 cols 블록만(반환 수·표지)", [L.wrap(flow, { numbers: false }), c.classList.contains("has-cols"), c.classList.contains("has-ln"),
    c.getAttribute("data-ln-digits"), plain.classList.contains("has-ln"), plain.classList.contains("has-cols"), c1.classList.contains("has-cols"),
    np.classList.contains("has-cols")], [1, true, false, null, false, false, false, false]);
  eq("단 끔: 줄 span(번호 속성은 그대로, 그리지 않음 — has-ln 없음), textContent 불변",
    [c.querySelector("code").els().map(x => x.getAttribute("data-n")), c.querySelector("code").textContent === before], [["1", "2", "3", "4", "5"], true]);
  eq("단 끔: 멱등", L.wrap(flow, { numbers: false }), 0);
  const flow2 = h("div", {});
  const c2 = pre({ "data-cols": "2" }, lines(3));
  flow2.append(c2);
  eq("단 켬: 기본 wrap 은 cols 블록에 has-ln·has-cols", [L.wrap(flow2), c2.classList.contains("has-ln"), c2.classList.contains("has-cols"), c2.getAttribute("data-ln-digits")], [1, true, true, "1"]);
}

// ---- 단 나누기 × 줄 강조(itda-hyve#487 × #479): cols + data-hl 은 번호 켬·끔 모두 감싸고 강조 줄에 hl, 단 표지 has-cols. 번호는 켬에서만
{
  const cls = sp => sp.map(s => s.getAttribute("class"));
  for (const numbers of [true, false]) {
    const tag = numbers ? "켬" : "끔";
    const flow = h("div", {});
    const p = pre({ "data-cols": "2", "data-hl": "2,5" }, lines(6));
    const one = pre({ "data-cols": "2", "data-hl": "1" }, "한 줄\n");
    flow.append(p, one);
    const before = p.querySelector("code").textContent;
    eq("단+강조 번호 " + tag + ": wrap 수", L.wrap(flow, { numbers }), 2);
    eq("단+강조 번호 " + tag + ": 2·5줄에 hl", cls(p.querySelector("code").els()), ["ln", "ln hl", "ln", "ln", "ln hl", "ln"]);
    eq("단+강조 번호 " + tag + ": 표지(has-cols·has-hl·has-ln·digits)", [p.classList.contains("has-cols"), p.classList.contains("has-hl"),
      p.classList.contains("has-ln"), p.getAttribute("data-ln-digits")], [true, true, numbers, numbers ? "1" : null]);
    eq("단+강조 번호 " + tag + ": 번호 속성 1..6 이어짐·글자 불변", [p.querySelector("code").els().map(x => x.getAttribute("data-n")).join(","),
      p.querySelector("code").textContent === before], ["1,2,3,4,5,6", true]);
    eq("단+강조 번호 " + tag + ": 1줄 cols 블록은 강조만(has-cols·has-ln 없음)", [one.classList.contains("has-hl"), one.classList.contains("has-cols"),
      one.classList.contains("has-ln"), cls(one.querySelector("code").els())], [true, false, false, ["ln hl"]]);
  }
}

// ---- 줄 강조(itda-hyve#479): pre data-hl 의 줄 span 에 hl 클래스, pre 에 has-hl. 번호 켬/끔·1줄·노트에서도 강조, 글자 불변
{
  const cls = sp => sp.map(s => s.getAttribute("class"));
  // 번호 켬
  const flow = h("div", {});
  const p = pre({ "data-hl": "1,3-4" }, "a\nb\nc\nd\ne\n");
  flow.append(p);
  const before = p.querySelector("code").textContent;
  eq("강조: 번호 켬 wrap 수", L.wrap(flow), 1);
  const sp = p.querySelector("code").els();
  eq("강조: 번호 켬 — 1·3·4줄에 hl", cls(sp), ["ln hl", "ln", "ln hl", "ln hl", "ln"]);
  ok("강조: 번호 켬 — pre has-ln·has-hl, 글자 불변",
    p.classList.contains("has-ln") && p.classList.contains("has-hl") && p.querySelector("code").textContent === before,
    { cls: p.attrs.class, got: p.querySelector("code").textContent });

  // 번호 끔: data-hl 있는 블록만 번호 없이 감싼다
  const flow2 = h("div", {});
  const q = pre({ "data-hl": "2" }, "a\nb\nc\n"), plain = pre({}, lines(4));
  flow2.append(q, plain);
  const before2 = q.querySelector("code").textContent;
  eq("강조: 번호 끔 wrap 수(강조 블록만)", L.wrap(flow2, { numbers: false }), 1);
  const sq = q.querySelector("code").els();
  ok("강조: 번호 끔 — 2줄에 hl, has-ln·data-ln-digits 없음, 글자 불변",
    JSON.stringify(cls(sq)) === JSON.stringify(["ln", "ln hl", "ln"]) && !q.classList.contains("has-ln") &&
    q.getAttribute("data-ln-digits") === null && q.classList.contains("has-hl") && q.querySelector("code").textContent === before2,
    { cls: cls(sq), pre: q.attrs });
  ok("강조: 번호 끔 — 강조 없는 블록은 그대로", plain.querySelector("code").els().length === 0 && !plain.classList.contains("has-ln"), {});
  eq("강조: 번호 끔 멱등", L.wrap(flow2, { numbers: false }), 0);

  // 1줄 블록(번호 켬이어도 번호 없이)·노트 안
  const flow3 = h("div", {});
  const one = pre({ "data-hl": "1" }, "한 줄\n");
  const note = h("div", { class: "notes" }, pre({ "data-hl": "2" }, lines(3)));
  flow3.append(one, note);
  eq("강조: 1줄·노트 wrap 수", L.wrap(flow3), 2);
  const np = note.querySelector("pre");
  ok("강조: 1줄 블록 강조·번호 없음", one.classList.contains("has-hl") && !one.classList.contains("has-ln") &&
    JSON.stringify(cls(one.querySelector("code").els())) === JSON.stringify(["ln hl"]) && one.textContent === "한 줄\n", { pre: one.attrs });
  ok("강조: 노트 안 강조·번호 없음", np.classList.contains("has-hl") && !np.classList.contains("has-ln") &&
    JSON.stringify(cls(np.querySelector("code").els())) === JSON.stringify(["ln", "ln hl", "ln"]), { pre: np.attrs });

  // 받은 값은 다시 믿지 않는다 — 줄 수 밖·0·거꾸로·글자 낱말은 버린다. 남는 줄이 없으면(번호 끔) 감싸지 않는다
  const flow4 = h("div", {});
  const r = pre({ "data-hl": "0,x,3-2,4-99, 9" }, lines(5)), none = pre({ "data-hl": "7-9" }, lines(3));
  flow4.append(r, none);
  eq("강조: 틀린 값 wrap 수", L.wrap(flow4, { numbers: false }), 1);
  eq("강조: 줄 수 밖·틀린 낱말 버림(4-99 → 4·5)", cls(r.querySelector("code").els()), ["ln", "ln", "ln", "ln hl", "ln hl"]);
  // 서버 정규화 값 재검증 — 0 으로 시작하는 범위(0-2)는 통째로 버리고, 1000 넘는 줄은 강조하지 않는다(정수 넘침은 맞추지 않는다)
  const flow5 = h("div", {});
  const z = pre({ "data-hl": "0-2,3" }, lines(4)), big = pre({ "data-hl": "999-1001" }, lines(1002));
  flow5.append(z, big);
  L.wrap(flow5, { numbers: false });
  eq("강조: 0-2 는 버림", cls(z.querySelector("code").els()), ["ln", "ln", "ln hl", "ln"]);
  eq("강조: 1000 넘는 줄 번호는 강조하지 않음", [999, 1000, 1001].map(n => big.querySelector("code").els()[n - 1].getAttribute("class")), ["ln hl", "ln hl", "ln"]);
  ok("강조: 맞는 줄이 없으면 감싸지 않음", none.querySelector("code").els().length === 0 && !none.classList.contains("has-hl"), {});
}

// ---- diff 표지(itda-hyve#943): code.language-diff·language-patch 블록은 줄 첫 표지(+·-·공백)를 span.dm 으로, 코드가 아닌 줄(@@·파일 머리·
// \ No newline)은 줄 span 에 dm 을 단다. textContent 바이트 불변, 번호 끔·1줄·노트·강조·Chroma 꼴(줄 전체가 hl-gi 안)·쪽 나눔 조각에서도.
// shape 는 줄마다 [줄 class, 표지 span 글자들, 줄 글자] — 표지는 줄 안 어디(강조 사본 안 포함)에 있든 찾는다
const dms = e => e.nodeType !== 1 ? [] : (e.getAttribute("class") === "dm" ? [e] : []).concat(...e.kids.map(dms));
const shape = p => p.querySelector("code").els().map(s => [s.getAttribute("class"), s.kids.flatMap(dms).map(d => d.textContent), s.textContent]);
{
  // diffPre 는 code 에 언어 클래스를 단 pre — 글자 또는 자식 노드(Chroma 강조 span)
  const diffPre = (attrs, lang, text, kids) => {
    const p = pre(attrs, text, kids);
    p.querySelector("code").setAttribute("class", "language-" + lang);
    return p;
  };
  const src = "diff --git a/x.go b/x.go\n--- a/x.go\n+++ b/x.go\n@@ -1,3 +1,3 @@\n a := 1\n-b := 2\n+b := 3\n\n\\ No newline at end of file\n";
  const flow = h("div", {});
  const p = diffPre({}, "diff", src);
  flow.append(p);
  const before = p.querySelector("code").textContent;
  eq("diff: wrap 수", L.wrap(flow), 1);
  eq("diff: 줄마다 표지·비코드 줄", shape(p), [
    ["ln", [], "diff --git a/x.go b/x.go\n"],
    ["ln dm", [], "--- a/x.go\n"],
    ["ln dm", [], "+++ b/x.go\n"],
    ["ln dm", [], "@@ -1,3 +1,3 @@\n"],
    ["ln", [" "], " a := 1\n"],
    ["ln", ["-"], "-b := 2\n"],
    ["ln", ["+"], "+b := 3\n"],
    ["ln", [], "\n"],
    ["ln dm", [], "\\ No newline at end of file\n"],
  ]);
  ok("diff: textContent 바이트 불변·pre has-dm·has-ln", p.querySelector("code").textContent === before && p.classList.contains("has-dm") && p.classList.contains("has-ln"),
    { got: p.querySelector("code").textContent, cls: p.attrs.class });
  eq("diff: 멱등", L.wrap(flow), 0);

  // --- / +++ 짝이 아니면 파일 머리가 아니다 — 지운 「-- 주석」 줄과 더한 「++ x」 줄은 표지 줄
  const flow2 = h("div", {});
  const q = diffPre({}, "diff", "@@ -1,2 +1,2 @@\n--- 주석\n x\n+++ y\n");
  flow2.append(q);
  L.wrap(flow2);
  eq("diff: 짝 없는 ---·+++ 는 표지 줄", shape(q).map(x => [x[0], x[1]]), [["ln dm", []], ["ln", ["-"]], ["ln", [" "]], ["ln", ["+"]]]);

  // Chroma 꼴: 줄 전체(줄바꿈 포함)가 강조 span 하나 — 표지는 그 사본 안에 들어가 색을 잃지 않는다
  const flow3 = h("div", {});
  const c = diffPre({}, "diff", null, [
    h("span", { class: "hl-gu" }, "@@ -1,2 +1,2 @@\n"), h("span", { class: "hl-gd" }, "-old\n"), h("span", { class: "hl-gi" }, "+new\n"), new Text(" same\n"),
  ]);
  flow3.append(c);
  const beforeC = c.querySelector("code").textContent;
  L.wrap(flow3);
  const l2 = c.querySelector("code").els()[1];
  eq("diff Chroma: 표지 span 이 강조 사본 안 첫 자식", [l2.els().map(x => x.getAttribute("class")), l2.els()[0].kids[0].getAttribute("class"),
    l2.els()[0].kids[0].textContent, l2.els()[0].textContent], [["hl-gd"], "dm", "-", "-old\n"]);
  eq("diff Chroma: 줄 모양·글자 불변", [shape(c).map(x => [x[0], x[1]]), c.querySelector("code").textContent === beforeC],
    [[["ln dm", []], ["ln", ["-"]], ["ln", ["+"]], ["ln", [" "]]], true]);

  // 번호 끔·1줄·노트·patch: 번호 없이 감싸 표지만. 다른 언어 블록은 그대로
  const flow4 = h("div", {});
  const off = diffPre({}, "diff", "-a\n+b\n"), one = diffPre({}, "diff", "+한 줄\n"), patch = diffPre({}, "patch", " x\n-y\n");
  const note = h("div", { class: "notes" }, diffPre({}, "diff", "-n\n+m\n"));
  const go = diffPre({}, "go", "-a\n+b\n"), none = pre({}, "-a\n+b\n");
  flow4.append(off, one, patch, note, go, none);
  eq("diff 번호 끔: wrap 수(diff·patch·노트만)", L.wrap(flow4, { numbers: false }), 4);
  eq("diff 번호 끔: 표지·번호 없음", [shape(off), off.classList.contains("has-ln"), off.getAttribute("data-ln-digits"), off.classList.contains("has-dm")],
    [[["ln", ["-"], "-a\n"], ["ln", ["+"], "+b\n"]], false, null, true]);
  eq("diff 1줄·patch·노트: 표지", [shape(one), shape(patch).map(x => x[1]), shape(note.querySelector("pre")).map(x => x[1])],
    [[["ln", ["+"], "+한 줄\n"]], [[" "], ["-"]], [["-"], ["+"]]]);
  ok("diff: 다른 언어·언어 없는 블록은 번호 끔에서 그대로", go.querySelector("code").els().length === 0 && none.querySelector("code").els().length === 0 &&
    !go.classList.contains("has-dm") && !none.classList.contains("has-dm"), {});
  const flow5 = h("div", {});
  const go2 = diffPre({}, "go", "-a\n+b\n");
  flow5.append(go2);
  L.wrap(flow5);
  eq("diff: 다른 언어는 번호 켬에서 번호만(표지 없음)", [shape(go2).map(x => x[1]), go2.classList.contains("has-dm")], [[[], []], false]);
  ok("diff 1줄 1글자 표지만: 글자 불변", (() => {
    const f = h("div", {}), x = diffPre({}, "diff", "+");
    f.append(x); L.wrap(f);
    return x.querySelector("code").textContent === "+" && JSON.stringify(shape(x)) === JSON.stringify([["ln", ["+"], "+"]]);
  })(), {});

  // 강조(data-hl)와 함께: 비코드 줄에도 hl 이 더해진다
  const flow6 = h("div", {});
  const hlp = diffPre({ "data-hl": "1-2" }, "diff", "@@ -1 +1 @@\n-a\n+b\n");
  flow6.append(hlp);
  L.wrap(flow6, { numbers: false });
  eq("diff+강조: 줄 class", shape(hlp).map(x => [x[0], x[1]]), [["ln dm hl", []], ["ln hl", ["-"]], ["ln", ["+"]]]);

  // 쪽 나눔: pager.js 의 실제 splitPre(rich 경로 — 감싼 code 는 요소 자식만 있다)로 자른다. 표지 span·비코드 줄·번호가 뒷조각으로 따라간다
  {
    const fresh = diffPre({ "data-line": "3" }, "diff", src);
    const f = h("div", {});
    f.append(fresh);
    L.wrap(f);
    cap = 5;
    const parts = split(fresh);
    eq("diff 쪽 나눔(실제 splitPre): 조각 수·뒷조각 cont·번호 이어짐", [parts.length, parts.map(x => x.classList.contains("cont")),
      parts.map(x => x.querySelector("code").els().map(s => s.getAttribute("data-n")).join(","))],
      [2, [false, true], ["1,2,3,4,5", "6,7,8,9"]]);
    eq("diff 쪽 나눔(실제 splitPre): 뒷조각 표지·비코드 줄·pre 표지", [shape(parts[1]).map(x => [x[0], x[1]]), parts[1].classList.contains("has-dm"), parts[1].classList.contains("has-ln")],
      [[["ln", ["-"]], ["ln", ["+"]], ["ln", []], ["ln dm", []]], true, true]);
    ok("diff 쪽 나눔(실제 splitPre): 조각 글자를 이으면 원문", parts.map(x => x.textContent).join("") === src, parts.map(x => x.textContent));
  }

  // hunk 문맥(itda-hyve#943 리뷰 1회차 [1]): 파일 머리 짝은 hunk 본문 밖에서만 — 본문 안 「--- x」「+++ y」는 지운·더한 코드(첫 글자만 표지)
  const kindsOf = text => {
    const f = h("div", {}), x = diffPre({}, "diff", text);
    f.append(x); L.wrap(f);
    return shape(x).map(r => [r[0], r[1]]);
  };
  eq("diff hunk: 본문 안 --- x·+++ y 는 코드 줄", kindsOf("@@ -1 +1 @@\n--- x\n+++ y\n"), [["ln dm", []], ["ln", ["-"]], ["ln", ["+"]]]);
  eq("diff hunk: 정상 파일 머리", kindsOf("--- a/f\n+++ b/f\n@@ -1 +1 @@\n-x\n+y\n"),
    [["ln dm", []], ["ln dm", []], ["ln dm", []], ["ln", ["-"]], ["ln", ["+"]]]);
  eq("diff hunk: 두 hunk 연속·hunk 뒤 다음 파일 머리", kindsOf(
    "--- a/f\n+++ b/f\n@@ -1,2 +1,2 @@\n a\n-b\n+--- c\n+++ d\n@@ -9 +9,0 @@\n--- e\n\\ No newline at end of file\n--- a/g\n+++ b/g\n@@ -1 +1 @@\n-x\n+y\n"),
    [["ln dm", []], ["ln dm", []], ["ln dm", []], ["ln", [" "]], ["ln", ["-"]], ["ln", ["+"]], ["ln", ["+"]], ["ln dm", []], ["ln", ["-"]], ["ln dm", []],
      ["ln dm", []], ["ln dm", []], ["ln dm", []], ["ln", ["-"]], ["ln", ["+"]]]);
  eq("diff hunk: 수 없는 @@ 뒤는 다음 @@ 전까지 짝 규칙 없음(코드 줄)", kindsOf("@@ 바뀐 곳 @@\n--- x\n+++ y\n@@ -1 +1 @@\n-a\n+b\n"),
    [["ln dm", []], ["ln", ["-"]], ["ln", ["+"]], ["ln dm", []], ["ln", ["-"]], ["ln", ["+"]]]);
  eq("diff hunk: @@ 없는 --- / +++ 짝만 있는 조각은 파일 머리", kindsOf("--- a\n+++ b\n"), [["ln dm", []], ["ln dm", []]]);
  eq("diffKinds·isDiff 내보냄", [typeof L.diffKinds, typeof L.isDiff, L.diffKinds(["@@ -1 +1 @@", "-a", "+b"])], ["function", "function", ["meta", "mark", "mark"]]);
}

// ---- 블록 하나만 번호 끄기(itda-hyve#1024): pre[data-ln="off"] 는 그 블록만 numbers:false 와 같은 꼴 — 다른 표지가 없으면 감싸지 않고,
// data-hl·data-cols·diff 는 번호 없이 감싼다(has-ln·data-ln-digits 없음). 다른 블록은 그대로 번호, data-ln 의 다른 값은 무시.
{
  const cls = sp => sp.map(s => s.getAttribute("class"));
  const langPre = (attrs, lang, text) => { const p = pre(attrs, text); p.querySelector("code").setAttribute("class", "language-" + lang); return p; };
  const flow = h("div", {});
  const off = pre({ "data-ln": "off" }, "aa\nbb\n");
  const offHL = pre({ "data-ln": "off", "data-hl": "2" }, lines(3));
  const offCols = pre({ "data-ln": "off", "data-cols": "2" }, lines(4));
  const offDiff = langPre({ "data-ln": "off" }, "diff", "-a\n+b\n");
  const plain = pre({}, lines(3));
  const other = pre({ "data-ln": "on" }, lines(2));
  flow.append(off, offHL, offCols, offDiff, plain, other);
  const befores = [off, offHL, offCols, offDiff].map(p => p.querySelector("code").textContent);
  const has = (p, c) => p.classList.contains(c);
  eq("nonumber: wrap 수(off 2줄 블록은 빼고)", L.wrap(flow), 5);
  eq("nonumber: 2줄 블록은 감싸지 않음(has-ln·줄 span 없음)", [off.querySelector("code").els().length, has(off, "has-ln"), off.getAttribute("data-ln-digits")], [0, false, null]);
  eq("nonumber: data-hl 은 강조만(번호 없음)", [cls(offHL.querySelector("code").els()), has(offHL, "has-hl"), has(offHL, "has-ln"), offHL.getAttribute("data-ln-digits")],
    [["ln", "ln hl", "ln"], true, false, null]);
  eq("nonumber: cols 는 has-cols 만", [has(offCols, "has-cols"), has(offCols, "has-ln"), offCols.getAttribute("data-ln-digits")], [true, false, null]);
  eq("nonumber: diff 는 has-dm 만", [has(offDiff, "has-dm"), has(offDiff, "has-ln"), offDiff.getAttribute("data-ln-digits")], [true, false, null]);
  eq("nonumber: 다른 블록·data-ln 다른 값은 번호 그대로", [has(plain, "has-ln"), has(other, "has-ln")], [true, true]);
  ok("nonumber: 글자 불변", [off, offHL, offCols, offDiff].every((p, i) => p.querySelector("code").textContent === befores[i]), {});
  eq("nonumber: 멱등", L.wrap(flow), 0);
}

// ---- 줄 흐리기(itda-hyve#1130): pre data-dim 의 줄 span 에 dim 클래스, pre 에 has-dim. 번호 끔·1줄에서도 감싸고, 강조와 겹친 줄은 강조가 이긴다, 글자 불변
{
  const cls = sp => sp.map(s => s.getAttribute("class"));
  const flow = h("div", {});
  const p = pre({ "data-dim": "2-3" }, "$ ls\na\nb\n");
  const both = pre({ "data-hl": "1-2", "data-dim": "2-4" }, lines(4));
  const one = pre({ "data-dim": "1" }, "한 줄\n");
  const bad = pre({ "data-dim": "0,x,9" }, lines(3)), plain = pre({}, lines(3));
  flow.append(p, both, one, bad, plain);
  const before = p.querySelector("code").textContent;
  eq("흐리기: 번호 끔 wrap 수(흐릴 줄이 남은 블록만)", L.wrap(flow, { numbers: false }), 3);
  eq("흐리기: 2·3줄에 dim, has-dim, 번호 없음, 글자 불변",
    [cls(p.querySelector("code").els()), p.classList.contains("has-dim"), p.classList.contains("has-ln"), p.querySelector("code").textContent === before],
    [["ln", "ln dim", "ln dim"], true, false, true]);
  eq("흐리기: 강조와 겹친 줄은 강조만", cls(both.querySelector("code").els()), ["ln hl", "ln hl", "ln dim", "ln dim"]);
  eq("흐리기: 1줄 블록도", [cls(one.querySelector("code").els()), one.classList.contains("has-dim")], [["ln dim"], true]);
  eq("흐리기: 틀린 값만이면 감싸지 않음", [bad.querySelector("code").els().length, bad.classList.contains("has-dim")], [0, false]);
  eq("흐리기: 멱등", L.wrap(flow, { numbers: false }), 0);
  const flow2 = h("div", {});
  const q = pre({ "data-dim": "2" }, lines(3));
  flow2.append(q);
  L.wrap(flow2);
  eq("흐리기: 번호 켬 — has-ln·has-dim", [q.classList.contains("has-ln"), q.classList.contains("has-dim"), cls(q.querySelector("code").els())], [true, true, ["ln", "ln dim", "ln"]]);
}

// ---- 깨지는 입력(itda-markdown#172 의뢰서): 줄 번호를 끈 문서(numbers:false)의 2줄 블록에 dim=2 만 — 번호 없이 감싸고 2번째 줄만 흐린다.
// 감싼 뒤 textContent 는 감싸기 전과 바이트까지 같다(Chroma 강조 span 이 든 꼴도).
{
  const cls = sp => sp.map(s => s.getAttribute("class"));
  const flow = h("div", {});
  const p = pre({ "data-line": "4", "data-dim": "2" }, "echo 하나\necho 둘\n");
  const rich = pre({ "data-dim": "2" }, null, [h("span", { class: "hl-nb" }, "echo"), new Text(" 하나\n"), h("span", { class: "hl-nb" }, "echo"), new Text(" 둘\n")]);
  flow.append(p, rich);
  const before = [p, rich].map(x => x.querySelector("code").textContent);
  eq("깨지는 입력: 번호 끔 wrap 수", L.wrap(flow, { numbers: false }), 2);
  eq("깨지는 입력: 2번째 줄만 dim·번호 없음(has-ln·data-ln-digits 없음)·has-dim",
    [cls(p.querySelector("code").els()), p.classList.contains("has-ln"), p.getAttribute("data-ln-digits"), p.classList.contains("has-dim"),
      p.querySelector("code").els().map(s => s.getAttribute("data-n"))],
    [["ln", "ln dim"], false, null, true, ["1", "2"]]);
  eq("깨지는 입력: Chroma 강조 꼴도 2번째 줄만 dim·강조 사본 보존", [cls(rich.querySelector("code").els()), rich.querySelector("code").els().map(s => s.els().map(e => e.getAttribute("class")))],
    [["ln", "ln dim"], [["hl-nb"], ["hl-nb"]]]);
  ok("깨지는 입력: textContent 바이트 불변", [p, rich].every((x, i) => x.querySelector("code").textContent === before[i] && x.textContent === before[i]),
    [p, rich].map(x => x.textContent));
  eq("깨지는 입력: 멱등", L.wrap(flow, { numbers: false }), 0);
  // 번호 켬이면 같은 블록에 번호도 단다(대조)
  const flow2 = h("div", {});
  const q = pre({ "data-dim": "2" }, "echo 하나\necho 둘\n");
  flow2.append(q);
  L.wrap(flow2);
  eq("깨지는 입력 대조: 번호 켬은 has-ln·digits 1·2번째 줄 dim", [q.classList.contains("has-ln"), q.getAttribute("data-ln-digits"), cls(q.querySelector("code").els())],
    [true, "1", ["ln", "ln dim"]]);
}

// ---- console 프롬프트(itda-hyve#1132): language-console·shell-session 의 hl-gp 에 바로 뒤 공백 하나를 옮긴다. 번호 켬/끔, 글자 불변, 멱등, 다른 언어 그대로
{
  const gp = () => h("span", { class: "hl-gp" }, "$");
  const con = (lang, kids) => { const p = pre({}, null, kids); p.querySelector("code").setAttribute("class", "language-" + lang); return p; };
  const flow = h("div", {});
  const a = con("console", [gp(), " uv run x\n", h("span", { class: "hl-go" }, "out\n"), gp(), " ls\n"]);
  const b = con("shell-session", [gp(), h("span", { class: "hl-w" }, " "), "ls\n"]); // 뒤 글자가 요소 안
  const c = con("bash", [gp(), " ls\n"]); // 다른 언어는 그대로
  const d = con("console", [gp(), "ls\n"]); // 뒤 공백이 없으면 그대로
  flow.append(a, b, c, d);
  const before = [a, b, c, d].map(p => p.querySelector("code").textContent);
  L.wrap(flow, { numbers: false });
  const gpText = p => { const out = []; (function w(e) { for (const k of e.childNodes) if (k.nodeType === 1) { if (k.classList.contains("hl-gp")) out.push(k.textContent); else w(k); } })(p.querySelector("code")); return out; };
  eq("프롬프트: console 두 줄 모두 공백을 품음", gpText(a), ["$ ", "$ "]);
  eq("프롬프트: shell-session 뒤 요소 안 공백", gpText(b), ["$ "]);
  eq("프롬프트: bash·공백 없음은 그대로", [gpText(c), gpText(d)], [["$"], ["$"]]);
  ok("프롬프트: 글자 불변", [a, b, c, d].every((p, i) => p.querySelector("code").textContent === before[i]), {});
  L.wrap(flow, { numbers: false });
  eq("프롬프트: 멱등", gpText(a), ["$ ", "$ "]);
  const flow2 = h("div", {});
  const e = con("console", [gp(), " a\n", gp(), " b\n"]);
  flow2.append(e);
  const be = e.querySelector("code").textContent;
  L.wrap(flow2);
  ok("프롬프트: 번호 켬 — 줄 span 사본 안 프롬프트도 공백을 품고 글자 불변",
    JSON.stringify(gpText(e)) === JSON.stringify(["$ ", "$ "]) && e.classList.contains("has-ln") && e.querySelector("code").textContent === be, { g: gpText(e) });
}

// ---- 종단에 가까운 길(itda-markdown#172): share.js 를 codelines.js 와 같은 창에 싣고, share.js 가 호스트 부품을 찾는 pick(window, "CodeLines")이
// 이 기본판을 고르는지, render 안의 감싸기 줄(「if (CodeLines) CodeLines.wrap(flow, …)」 — View.code.line_numbers 를 읽는다)을 원문에서 떼어
// 그대로 부른 뒤 실제 splitPre 로 쪽을 나눠도 번호·강조·흐리기가 조각마다 이어지는지 본다. render 의 나머지(쪽 그리기·슬라이드 조립)는 부르지 않는다.
{
  const shareSrc = fs.readFileSync(sharePath, "utf8");
  const w = { console, document: doc };
  w.window = w;
  vm.createContext(w);
  vm.runInContext(fs.readFileSync(srcPath, "utf8"), w);
  vm.runInContext(shareSrc, w); // document.body 가 없어 화면은 시작하지 않고 window.ItdaShare 만 낸다
  const S = w.ItdaShare;
  ok("share.js: pick(window, \"CodeLines\") 가 기본판 ItdaCodeLines", !!S && typeof S.pick === "function" && S.pick(w, "CodeLines") === w.ItdaCodeLines, null);
  ok("share.js: 호스트 부품 이름 CodeLines 로 찾는다", /CodeLines = hostPart\("CodeLines"\)/.test(shareSrc), null);
  const line = (shareSrc.match(/^\s*if \(CodeLines\) CodeLines\.wrap\(flow, [^\n]*\);$/m) || [""])[0].trim();
  ok("share.js: render 의 감싸기 줄을 찾음", !!line, line);
  const at = shareSrc.indexOf(line), slides = shareSrc.indexOf("window.ItdaSlides.build(flow", at), pager = shareSrc.indexOf("window.ItdaPager.paginate(flow", at);
  ok("share.js: 감싸기가 슬라이드 나눔·쪽 나눔보다 앞(같은 render 안)", !!line && at > 0 && slides > at && pager > slides && shareSrc.lastIndexOf("async function render", at) === shareSrc.lastIndexOf("async function render", pager),
    { at, slides, pager });
  const run = Function("CodeLines", "flow", "v", line);
  const CL = S.pick(w, "CodeLines");
  // ① 번호 끔 문서(View.code.line_numbers false) — 깨지는 입력이 그대로 흐른다
  {
    const flow = h("div", { class: "page-body doc-flow" });
    const p = pre({ "data-line": "2", "data-dim": "2" }, "echo 하나\necho 둘\n");
    flow.append(p);
    run(CL, flow, { code: { line_numbers: false } });
    eq("share.js 길 — 번호 끔: 번호 없이 2번째 줄만 dim", [p.classList.contains("has-ln"), p.classList.contains("has-dim"), p.querySelector("code").els().map(s => s.getAttribute("class")), p.textContent],
      [false, true, ["ln", "ln dim"], "echo 하나\necho 둘\n"]);
  }
  // ② 기본(code 없음 — 번호 켬): 8줄 블록(강조 2, 흐리기 5-6, 여러 줄 강조 토큰)을 감싼 뒤 실제 splitPre 로 한 쪽 3줄씩 나눈다
  {
    const flow = h("div", { class: "page-body doc-flow" });
    const src = "a\n" + "/* 셋\n넷 */\n" + "d\ne\nf\ng\nh\n";
    const p = pre({ "data-line": "10", "data-hl": "2", "data-dim": "5-6" }, null, [new Text("a\n"), h("span", { class: "hl-c" }, "/* 셋\n넷 */"), new Text("\nd\ne\nf\ng\nh\n")]);
    flow.append(p);
    run(CL, flow, {});
    ok("share.js 길 — 번호 켬: has-ln·has-hl·has-dim·글자 불변", p.classList.contains("has-ln") && p.classList.contains("has-hl") && p.classList.contains("has-dim") && p.textContent === src,
      { cls: p.attrs.class, text: p.textContent });
    cap = 3;
    const parts = split(p);
    eq("share.js 길 — 쪽 나눔: 조각마다 번호 이어짐·강조·흐리기 따라감",
      parts.map(x => x.querySelector("code").els().map(s => s.getAttribute("data-n") + ":" + s.getAttribute("class")).join(" ")),
      ["1:ln 2:ln hl 3:ln", "4:ln 5:ln dim 6:ln dim", "7:ln 8:ln"]);
    eq("share.js 길 — 쪽 나눔: 조각 pre 표지(has-ln·cont)·data-body-line", parts.map(x => [x.classList.contains("has-ln"), x.classList.contains("cont"), x.getAttribute("data-body-line")]),
      [[true, false, "11"], [true, true, "14"], [true, true, "17"]]);
    eq("share.js 길 — 쪽 나눔: 여러 줄 강조 토큰이 조각 경계에서도 클래스 그대로", parts[0].querySelector("code").els()[2].els().map(e => [e.getAttribute("class"), e.textContent]), [["hl-c", "넷 */"]]);
    ok("share.js 길 — 쪽 나눔: 조각 글자를 이으면 원문(바이트)", parts.map(x => x.textContent).join("") === src, parts.map(x => x.textContent));
  }
}

// ---- TODO·FIXME 표지(itda-hyve#1171 — markTags, 원본 시험 22 사례를 옮김): 주석 span(hl-c·hl-c1·hl-cm·hl-cs) 안 낱말만 span.codetag 로. 전처리·hashbang·
// 문자열·plain 은 그대로, 낱말 경계, TODO·FIXME 클래스 구분, 한 주석에 둘 이상, 글자 불변, 멱등, 여러 줄 hl-cm 의 줄 감싸기, raw-source, 줄 강조·흐리기와 함께.
// 원본의 쪽 나눔 흉내(복제 알고리즘)는 pager.js 의 실제 splitPre 로 바꿨다.
{
  const tagsOf = p => { const out = []; (function w(e) { for (const k of e.childNodes) if (k.nodeType === 1) { if (k.classList.contains("codetag")) out.push([k.getAttribute("class"), k.textContent]); else w(k); } })(p.querySelector("code")); return out; };
  const one = (cls, s) => pre({}, null, [h("span", { class: cls }, s), "\n"]);
  const flow = h("div", {});
  const byCls = {};
  for (const c of ["hl-c", "hl-c1", "hl-cm", "hl-cs", "hl-cp", "hl-cpf", "hl-ch", "hl-s", "hl-s2"]) { byCls[c] = one(c, "# TODO: x"); flow.append(byCls[c]); }
  const plain = pre({}, "# TODO: x\n");
  const words = {};
  for (const w of ["TODO:", "TODO(x)", "TODO를", "TODOS", "MY_TODO", "todo", "FIXME", "XFIXME", "TODO_", "TODO1"]) { words[w] = one("hl-c1", "// " + w + " y"); flow.append(words[w]); }
  const two = one("hl-c1", "# TODO FIXME, TODO");
  flow.append(plain, two);
  const all = flow.querySelectorAll("pre");
  const before = all.map(p => p.querySelector("code").textContent);
  L.wrap(flow, { numbers: false });
  eq("표지: 주석 클래스 hl-c·hl-c1·hl-cm·hl-cs 는 감싼다", ["hl-c", "hl-c1", "hl-cm", "hl-cs"].map(c => tagsOf(byCls[c])),
    Array(4).fill([["codetag codetag-todo", "TODO"]]));
  eq("표지: hl-cp·hl-cpf·hl-ch·문자열·plain 블록은 그대로", ["hl-cp", "hl-cpf", "hl-ch", "hl-s", "hl-s2"].map(c => tagsOf(byCls[c])).concat([tagsOf(plain)]), Array(6).fill([]));
  eq("표지: 낱말 경계(TODO:·TODO(x)·TODO를·FIXME 는 감싸고 TODOS·MY_TODO·todo·XFIXME·TODO_·TODO1 은 아님)",
    Object.keys(words).map(w => tagsOf(words[w]).length), [1, 1, 1, 0, 0, 0, 1, 0, 0, 0]);
  eq("표지: FIXME 는 codetag-fixme", tagsOf(words.FIXME), [["codetag codetag-fixme", "FIXME"]]);
  eq("표지: 한 주석에 셋(공백·쉼표로 이어짐)", tagsOf(two), [["codetag codetag-todo", "TODO"], ["codetag codetag-fixme", "FIXME"], ["codetag codetag-todo", "TODO"]]);
  eq("표지: 주석 span 안 차례 그대로(글자·표지·글자)", two.querySelector("code").els()[0].childNodes.map(k => k.nodeType === 3 ? k.data : "<" + k.textContent + ">"),
    ["# ", "<TODO>", " ", "<FIXME>", ", ", "<TODO>"]);
  ok("표지: 글자 불변", all.every((p, i) => p.querySelector("code").textContent === before[i]), {});
  L.wrap(flow, { numbers: false });
  eq("표지: 멱등(겹 감싸기 없음)", [tagsOf(two).length, tagsOf(byCls["hl-c1"]).length, two.querySelector("code").els()[0].els().every(e => !e.els().length)], [3, 1, true]);
  ok("표지: 두 번째 뒤에도 글자 불변", all.every((p, i) => p.querySelector("code").textContent === before[i]), {});
}
{
  const tagsOf = p => { const out = []; (function w(e) { for (const k of e.childNodes) if (k.nodeType === 1) { if (k.classList.contains("codetag")) out.push(k); else w(k); } })(p.querySelector("code")); return out; };
  const cls = sp => sp.map(s => s.getAttribute("class"));
  const flow = h("div", {});
  // 여러 줄 블록 주석: 둘째 줄에 TODO, 셋째 줄에 FIXME — 번호·줄 강조·흐리기와 함께
  const p = pre({ "data-hl": "2", "data-dim": "3" }, null, [h("span", { class: "hl-cm" }, "/* 첫\n * TODO: 둘\n * FIXME 셋 */"), "\nx = 1\n"]);
  const raw = pre({ class: "raw-source" }, null, [h("span", { class: "hl-c1" }, "# TODO"), "\n"]);
  flow.append(p, raw);
  const before = p.querySelector("code").textContent;
  L.wrap(flow);
  const spans = p.querySelector("code").els();
  const tg = tagsOf(p);
  eq("표지 × 줄 감싸기: 줄 span 4개·강조·흐리기·번호", [cls(spans), p.classList.contains("has-ln")], [["ln", "ln hl", "ln dim", "ln"], true]);
  eq("표지 × 줄 감싸기: TODO 는 2줄 hl-cm 사본 안, FIXME 는 3줄 hl-cm 사본 안",
    tg.map(t => [t.getAttribute("class"), t.textContent, t.parentNode.getAttribute("class"), t.parentNode.parentNode.getAttribute("data-n")]),
    [["codetag codetag-todo", "TODO", "hl-cm", "2"], ["codetag codetag-fixme", "FIXME", "hl-cm", "3"]]);
  ok("표지 × 줄 감싸기: 글자 불변", p.querySelector("code").textContent === before, { got: p.querySelector("code").textContent });
  eq("표지: raw-source 는 건너뜀", tagsOf(raw).length, 0);
  L.wrap(flow);
  eq("표지 × 줄 감싸기: 멱등", [tagsOf(p).length, p.querySelector("code").els().length], [2, 4]);
}
{
  // diff 표지와 함께: + 줄 주석 안 TODO — 첫 글자 span.dm 은 따로, 낱말은 codetag
  const flow = h("div", {});
  const p = pre({}, null, [h("span", { class: "hl-gi" }, "+", h("span", { class: "hl-c1" }, "# TODO x")), "\n a\n"]);
  // 실제 Chroma diff 렉서는 주석을 따로 칠하지 않지만, 표지·dm 이 함께 서도 글자와 구조가 깨지지 않는지 본다
  p.querySelector("code").setAttribute("class", "language-diff");
  flow.append(p);
  const before = p.querySelector("code").textContent;
  L.wrap(flow);
  const first = p.querySelector("code").els()[0];
  const flat = []; (function w(e) { for (const k of e.childNodes) { if (k.nodeType === 3) flat.push(k.data); else { flat.push("<" + k.getAttribute("class") + ">"); w(k); } } })(first);
  eq("표지 × diff: dm 표지와 codetag 가 함께", flat, ["<hl-gi>", "<dm>", "+", "<hl-c1>", "# ", "<codetag codetag-todo>", "TODO", " x", "\n"]);
  ok("표지 × diff: 글자 불변", p.querySelector("code").textContent === before, {});
}
{
  // 주석 span 안에 다른 요소(예: 렉서가 낸 하위 span)가 섞이고 그 앞뒤에 글자 노드가 있는 경우 — 요소 안 글자도 같은 규칙, 차례·글자 불변·멱등
  const flow = h("div", {});
  const p = pre({}, null, [h("span", { class: "hl-cm" }, "/* TODO a ", h("span", { class: "x-sub" }, "FIXME b"), " c TODO */"), "\n"]);
  flow.append(p);
  const before = p.querySelector("code").textContent;
  const shapeOf = e => e.childNodes.map(k => k.nodeType === 3 ? k.data : (k.classList.contains("codetag") ? "<" + k.getAttribute("class") + ":" + k.textContent + ">" : [k.getAttribute("class"), shapeOf(k)]));
  L.wrap(flow, { numbers: false });
  const cm = p.querySelector("code").els()[0];
  const want = ["/* ", "<codetag codetag-todo:TODO>", " a ", ["x-sub", ["<codetag codetag-fixme:FIXME>", " b"]], " c ", "<codetag codetag-todo:TODO>", " */"];
  eq("표지 × 주석 안 요소: 앞 글자·요소 안·뒤 글자 차례", shapeOf(cm), want);
  ok("표지 × 주석 안 요소: 글자 불변", p.querySelector("code").textContent === before, {});
  L.wrap(flow, { numbers: false });
  eq("표지 × 주석 안 요소: 멱등", [shapeOf(p.querySelector("code").els()[0]), p.querySelector("code").textContent === before], [want, true]);
}
{
  // 쪽 나눔: pager.js 의 실제 splitPre 로 한 쪽 2줄씩 나눈다. TODO·FIXME 가 든 여러 줄 주석을 줄 경계에서 나눠도 조각마다 codetag 가 남고,
  // 뒷조각 번호가 이어지고, 조각 글자를 이으면 원문이다.
  const tagsIn = e => { const out = []; (function w(x) { for (const k of x.childNodes) if (k.nodeType === 1) { if (k.classList.contains("codetag")) out.push([k.getAttribute("class"), k.textContent, k.parentNode.getAttribute("class"), k.parentNode.parentNode.getAttribute("data-n")]); else w(k); } })(e); return out; };
  const flow = h("div", {});
  const p = pre({ "data-line": "3" }, null, [h("span", { class: "hl-cm" }, "/* 첫\n * TODO: 둘\n * FIXME 셋\n * TODO 넷 */"), "\nx = 1\n"]);
  flow.append(p);
  const before = p.querySelector("code").textContent;
  L.wrap(flow);
  cap = 2;
  const parts = split(p);
  const nums = x => x.querySelector("code").els().map(s => s.getAttribute("data-n")).join(",");
  eq("표지 쪽 나눔(실제 splitPre): 앞조각 codetag·번호", [tagsIn(parts[0].querySelector("code")), nums(parts[0])], [[["codetag codetag-todo", "TODO", "hl-cm", "2"]], "1,2"]);
  eq("표지 쪽 나눔(실제 splitPre): 뒷조각 codetag·번호 이어짐", parts.slice(1).map(x => [tagsIn(x.querySelector("code")), nums(x)]),
    [[[["codetag codetag-fixme", "FIXME", "hl-cm", "3"], ["codetag codetag-todo", "TODO", "hl-cm", "4"]], "3,4"], [[], "5"]]);
  ok("표지 쪽 나눔(실제 splitPre): 조각 글자를 이으면 원문", parts.map(x => x.textContent).join("") === before, parts.map(x => x.textContent));
}

// ---- 글자 강조(itda-hyve#1173 — markText): pre[data-mark] 의 값과 글자 그대로 일치하는 구간을 span.codemark 로. 토큰 경계를 넘으면 조각마다 감싼다
{
  // shape 는 code 안을 「글자」·<클래스>[…] 로 편다(줄 span 은 제외하지 않는다)
  const shape = e => e.childNodes.map(k => k.nodeType === 3 ? k.data : [k.getAttribute("class") || k.tagName, shape(k)]);
  const marksOf = p => { const out = []; (function w(e) { for (const k of e.childNodes) if (k.nodeType === 1) { if (k.classList.contains("codemark")) out.push(k.textContent); w(k); } })(p.querySelector("code")); return out; };
  const M = (vals, text, kids) => pre({ "data-mark": typeof vals === "string" ? vals : JSON.stringify(vals) }, text, kids);
  const flow = h("div", {});
  const plain = M(["pod-1"], "get pod-1 and pod-12\n"); // 언어 없는 블록
  const cross = M(["fmt.Println"], null, [h("span", { class: "hl-nx" }, "fmt"), h("span", { class: "hl-o" }, "."), h("span", { class: "hl-nf" }, "Println"), h("span", { class: "hl-p" }, "(x)"), "\n"]);
  const several = M(["b", "d"], "abcde\n");
  const longFirst = M(["ab", "abc"], "abcab\n"); // 한 자리에서 긴 것
  const noOverlap = M(["aa"], "aaaa a\n"); // 칠한 구간 뒤부터 — aa|aa, 마지막 a 는 아님
  const overlapVals = M(["abc", "bcd"], "abcd\n"); // 겹치는 두 값 — 앞에서 먼저 맞는 abc 만
  const caseSens = M(["Error"], "error Error\n");
  const badJSON = M("[\"a\"", "a\n");
  const notArr = M("{\"a\":1}", "a\n");
  const mixed = M("[\"a\", 1]", "a\n"); // 문자열 아닌 항목이 있으면 전체 무시
  const emptyVal = M(["", "a"], "a\n");
  const tooLong = M(["x".repeat(201), "x".repeat(200)], "x".repeat(201) + "\n"); // 201자는 버리고 200자만
  const many = M(Array.from({ length: 18 }, (_, i) => String.fromCharCode(97 + i)), "abcdefghijklmnopqr\n"); // 16개까지
  const dup = M(["a", "a"], "a a\n");
  const missing = M(["zz"], "abc\n");
  const raw = pre({ class: "raw-source", "data-mark": "[\"a\"]" }, "a\n");
  const none = pre({}, "a\n");
  const all = [plain, cross, several, longFirst, noOverlap, overlapVals, caseSens, badJSON, notArr, mixed, emptyVal, tooLong, many, dup, missing, raw, none];
  flow.append(...all);
  const before = all.map(p => p.querySelector("code").textContent);
  L.wrap(flow, { numbers: false });
  eq("글자 강조: 언어 없는 블록 — 낱말 경계 없이 글자 그대로(pod-12 의 pod-1 도)", [shape(plain.querySelector("code"))],
    [["get ", ["codemark", ["pod-1"]], " and ", ["codemark", ["pod-1"]], "2\n"]]);
  eq("글자 강조: 토큰 span 여럿에 걸치면 토큰마다 감싼다(토큰 구조·클래스 보존)", shape(cross.querySelector("code")),
    [["hl-nx", [["codemark", ["fmt"]]]], ["hl-o", [["codemark", ["."]]]], ["hl-nf", [["codemark", ["Println"]]]], ["hl-p", ["(x)"]], "\n"]);
  eq("글자 강조: 여러 값", shape(several.querySelector("code")), ["a", ["codemark", ["b"]], "c", ["codemark", ["d"]], "e\n"]);
  eq("글자 강조: 한 자리에서 긴 값이 이긴다", marksOf(longFirst), ["abc", "ab"]);
  eq("글자 강조: 같은 값의 겹침 없음(칠한 구간 뒤부터)", marksOf(noOverlap), ["aa", "aa"]);
  eq("글자 강조: 겹치는 다른 값은 앞에서 먼저 맞는 것만", marksOf(overlapVals), ["abc"]);
  eq("글자 강조: 대소문자 구분", marksOf(caseSens), ["Error"]);
  eq("글자 강조: 틀린 JSON·배열 아님·문자열 아닌 항목은 속성 전체 무시", [badJSON, notArr, mixed].map(marksOf), [[], [], []]);
  eq("글자 강조: 빈 문자열은 버리고 나머지", marksOf(emptyVal), ["a"]);
  eq("글자 강조: 200자 넘는 값은 버림", marksOf(tooLong).map(s => s.length), [200]);
  eq("글자 강조: 16개 상한(앞에서부터)", marksOf(many).join(""), "abcdefghijklmnop");
  eq("글자 강조: 같은 값 두 번 적어도 한 번", marksOf(dup), ["a", "a"]);
  eq("글자 강조: 블록에 없는 값·raw-source·data-mark 없음은 그대로", [marksOf(missing), marksOf(raw), marksOf(none)], [[], [], []]);
  ok("글자 강조: 글자(textContent) 바이트 불변", all.every((p, i) => p.querySelector("code").textContent === before[i]), all.map(p => p.textContent));
  const snap = all.map(p => JSON.stringify(shape(p.querySelector("code"))));
  L.wrap(flow, { numbers: false });
  ok("글자 강조: 멱등(두 번째 wrap 뒤 구조 그대로)", all.every((p, i) => JSON.stringify(shape(p.querySelector("code"))) === snap[i]), {});
  ok("글자 강조: 감싸지 않는 블록(번호 끔·1줄)은 줄 span 없음", plain.querySelector("code").els().every(e => e.classList.contains("codemark")), {});
}
{
  // 위 기능들과 함께: 번호·줄 강조·흐리기·줄을 넘는 값(줄마다 나뉨)·console 프롬프트·codetag
  const marksOf = p => { const out = []; (function w(e) { for (const k of e.childNodes) if (k.nodeType === 1) { if (k.classList.contains("codemark")) out.push([k.textContent, k.parentNode.getAttribute("class"), (k.closest("span.ln") || k).getAttribute("data-n")]); w(k); } })(p.querySelector("code")); return out; };
  const cls = sp => sp.map(s => s.getAttribute("class"));
  const flow = h("div", {});
  // 4줄: 1줄 hl-c 주석 안 TODO 와 값 「TODO: pod」(codetag 를 품고 주석 span 안), 2줄 강조, 3줄 흐리기, 값 「b\nc」 는 줄을 넘는다
  const p = pre({ "data-hl": "2", "data-dim": "3", "data-mark": JSON.stringify(["TODO: pod", "b\nc", "zz"]) }, null,
    [h("span", { class: "hl-c1" }, "# TODO: pod"), "\nab\ncd\nzz\n"]);
  const con = pre({ "data-mark": JSON.stringify(["$ ls -la"]) }, null, [h("span", { class: "hl-gp" }, "$"), " ls -la\n", h("span", { class: "hl-go" }, "out\n")]);
  con.querySelector("code").setAttribute("class", "language-console");
  const diff = pre({ "data-mark": JSON.stringify(["+new"]) }, null, [h("span", { class: "hl-gi" }, "+new\n"), " ctx\n"]);
  diff.querySelector("code").setAttribute("class", "language-diff");
  flow.append(p, con, diff);
  const before = [p, con, diff].map(x => x.querySelector("code").textContent);
  L.wrap(flow);
  eq("글자 강조 × 줄 감싸기: 줄 span·강조·흐리기·번호", [cls(p.querySelector("code").els()), p.classList.contains("has-ln")], [["ln", "ln hl", "ln dim", "ln"], true]);
  eq("글자 강조 × 줄 감싸기: codetag 안·주석 사본 안 조각, 줄을 넘는 값은 줄마다 나뉜다", marksOf(p),
    [["TODO", "codetag codetag-todo", "1"], [": pod", "hl-c1", "1"], ["b\n", "ln hl", "2"], ["c", "ln dim", "3"], ["zz", "ln", "4"]]);
  // keepPrompt 가 옮긴 공백은 hl-gp 안의 따로 된 글자 노드라 조각이 「$」「 」 둘이다(이어 붙어 보인다)
  eq("글자 강조 × console 프롬프트: 공백을 품은 hl-gp 안과 밖 조각", marksOf(con), [["$", "hl-gp", "1"], [" ", "hl-gp", "1"], ["ls -la", "ln", "1"]]);
  const first = diff.querySelector("code").els()[0];
  const flat = []; (function w(e) { for (const k of e.childNodes) { if (k.nodeType === 3) flat.push(k.data); else { flat.push("<" + k.getAttribute("class") + ">"); w(k); } } })(first);
  eq("글자 강조 × diff: 표지(dm)는 codemark 사본 안 첫 글자", flat, ["<hl-gi>", "<codemark>", "<dm>", "+", "new", "\n"]);
  ok("글자 강조 × 함께: 글자 불변", [p, con, diff].every((x, i) => x.querySelector("code").textContent === before[i]), [p, con, diff].map(x => x.textContent));
  L.wrap(flow);
  eq("글자 강조 × 함께: 멱등", [marksOf(p).length, marksOf(con).length, p.querySelector("code").els().length], [5, 3, 4]);
}
{
  // 쪽 나눔: 실제 splitPre 로 한 쪽 2줄씩 — 조각마다 codemark 가 남고(줄을 넘는 값은 조각 경계에서도 줄 조각 그대로), 조각 글자를 이으면 원문
  const marksIn = e => { const out = []; (function w(x) { for (const k of x.childNodes) if (k.nodeType === 1) { if (k.classList.contains("codemark")) out.push(k.textContent); w(k); } })(e); return out; };
  const flow = h("div", {});
  const src = "a pod-1\nb\nc pod-1\nd\ne pod-1\n";
  const p = pre({ "data-line": "7", "data-mark": JSON.stringify(["pod-1", "b\nc"]) }, null, [h("span", { class: "hl-n" }, "a "), "pod-1\nb\nc pod-1\nd\ne pod-1\n"]);
  flow.append(p);
  L.wrap(flow);
  cap = 2;
  const parts = split(p);
  eq("글자 강조 쪽 나눔(실제 splitPre): 조각마다 codemark·번호 이어짐", parts.map(x => [marksIn(x.querySelector("code")), x.querySelector("code").els().map(s => s.getAttribute("data-n")).join(",")]),
    [[["pod-1", "b\n"], "1,2"], [["c", "pod-1"], "3,4"], [["pod-1"], "5"]]);
  ok("글자 강조 쪽 나눔(실제 splitPre): 조각 글자를 이으면 원문", parts.map(x => x.textContent).join("") === src, parts.map(x => x.textContent));
}

// ---- 표지 × 글자 강조 멱등(itda-hyve#1173 리뷰 1회차 [2]): 비대상 낱말(TODOS·MY_TODO·XFIXME)의 일부를 mark 해도 두 번째 wrap 이 표지를 만들지 않는다.
// 첫 호출과 두 번째 호출의 구조(속성·클래스·글자를 편 꼴)가 같다. 원래 표지인 TODO 를 mark 한 사례도 같다. 쪽 나눔 조각을 다시 wrap 해도 같다
{
  const ser = e => e.nodeType === 3 ? JSON.stringify(e.data) : "<" + e.tagName + " " + JSON.stringify(e.attrs) + ">" + e.childNodes.map(ser).join("") + "</>";
  const tagCount = p => { let n = 0; (function w(e) { for (const k of e.childNodes) if (k.nodeType === 1) { if (k.classList.contains("codetag")) n++; w(k); } })(p.querySelector("code")); return n; };
  const one = (mark, s) => pre({ "data-mark": JSON.stringify([mark]) }, null, [h("span", { class: "hl-c1" }, s), "\n"]);
  for (const numbers of [false, true]) {
    const flow = h("div", {});
    const cs = [one("TODO", "# TODOS"), one("TODO", "# MY_TODO x"), one("FIXME", "# XFIXME"), one("TODO", "# TODO: x"), one("TODO", "# TODOS\n# 둘")];
    flow.append(...cs);
    const before = cs.map(p => p.querySelector("code").textContent);
    L.wrap(flow, { numbers });
    const first = cs.map(p => ser(p));
    L.wrap(flow, { numbers });
    const tag = numbers ? "번호 켬" : "번호 끔";
    eq("표지 × 글자 강조 멱등(" + tag + "): 비대상 낱말 TODOS·MY_TODO·XFIXME 일부 mark — 표지 0 개 그대로", cs.map(tagCount), [0, 0, 0, 1, 0]);
    ok("표지 × 글자 강조 멱등(" + tag + "): 두 번째 wrap 뒤 구조가 첫 호출과 같다(원래 표지 TODO 를 mark 한 사례 포함)", cs.every((p, i) => ser(p) === first[i]),
      cs.map((p, i) => [first[i], ser(p)]).filter(x => x[0] !== x[1]));
    ok("표지 × 글자 강조 멱등(" + tag + "): 글자 불변", cs.every((p, i) => p.querySelector("code").textContent === before[i]), {});
  }
  // 쪽 나눔 사본: 실제 splitPre 조각을 모은 흐름을 다시 wrap 해도 조각 구조가 같다(처리 표지가 code 사본에 따라간다)
  const p = pre({ "data-line": "1", "data-mark": JSON.stringify(["TODO"]) }, null, [h("span", { class: "hl-cm" }, "/* TODOS\n * TODO a\n * MY_TODO\n * x */"), "\n"]);
  const flow = h("div", {});
  flow.append(p);
  L.wrap(flow);
  cap = 2;
  const parts = split(p);
  const again = h("div", {});
  again.append(...parts);
  const snap = parts.map(ser);
  L.wrap(again);
  eq("표지 × 글자 강조 멱등: 쪽 나눔 조각 다시 wrap — 표지는 원래 TODO 하나뿐", parts.map(tagCount), [1, 0]);
  ok("표지 × 글자 강조 멱등: 쪽 나눔 조각 다시 wrap — 구조 같음", parts.every((x, i) => ser(x) === snap[i]), {});
}

console.log("R172 CODELINES DONE cases=" + cases + " failed=" + failed);
process.exit(failed ? 1 : 0);
