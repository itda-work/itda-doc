// 공유 보기 목차의 구역 번호·쪽 번호(itda-hyve#1125 — share.js tocMark·tocDecorate) 시험. Go 시험(toc_number_test.go)이
// pager.js·slides.js·share.js 경로를 넘긴다. 작은 가짜 DOM(태그·.클래스·[속성] 고르개, closest, insertBefore)으로 규칙과 다시 달기만 본다 — 실제 배치는 브라우저로 본다.
"use strict";
const fs = require("fs");
const vm = require("vm");
const files = process.argv.slice(2);
const ctx = { console };
ctx.window = ctx;
vm.createContext(ctx);
for (const f of files) vm.runInContext(fs.readFileSync(f, "utf8"), ctx);
const S = ctx.window.ItdaShare;
let cases = 0, failed = 0;
function ok(name, cond, detail) {
  cases++;
  if (!cond) { failed++; console.log("실패 " + name + " — " + JSON.stringify(detail === undefined ? null : detail)); } else console.log("통과 " + name);
}
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

// ---- 가짜 DOM
function matchOne(e, sel) {
  const m = sel.trim().match(/^([a-z]*)((?:\.[\w-]+)*)((?:\[[\w-]+\])*)$/);
  if (!m) throw new Error("모르는 고르개 " + sel);
  if (m[1] && e.tagName !== m[1].toUpperCase()) return false;
  for (const c of m[2].split(".").filter(Boolean)) if (!e.classList.includes(c)) return false;
  for (const a of (m[3].match(/[\w-]+/g) || [])) if (!(a in e.attrs)) return false;
  return true;
}
const matches = (e, sel) => sel.split(",").some(s => matchOne(e, s));
function walk(e, out) {
  for (const c of e.children) { out.push(c); walk(c, out); }
  return out;
}
const doc = { createElement: tag => mk(tag) };
function mk(tag, cls, attrs, kids, text) {
  const e = {
    tagName: tag.toUpperCase(), attrs: Object.assign({}, attrs || {}), children: [], parentNode: null, ownerDocument: doc, _text: text || "",
    get className() { return this.classList.join(" "); },
    set className(v) { this.classList = String(v).split(/\s+/).filter(Boolean); },
    get textContent() { return this._text + this.children.map(c => c.textContent).join(""); },
    set textContent(v) { this._text = String(v); this.children = []; },
    get firstChild() { return this.children[0] || null; },
    getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; },
    setAttribute(n, v) { this.attrs[n] = String(v); },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    insertBefore(c, ref) { c.parentNode = this; const i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c; },
    remove() { if (this.parentNode) { const p = this.parentNode; p.children.splice(p.children.indexOf(this), 1); this.parentNode = null; } },
    querySelectorAll(sel) { return walk(this, []).filter(x => matches(x, sel)); },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
    closest(sel) { for (let x = this; x; x = x.parentNode) if (x.tagName && matches(x, sel)) return x; return null; },
  };
  e.classList = [];
  e.className = cls || "";
  for (const k of kids || []) e.appendChild(k);
  return e;
}
// 목차 항목 a — tocHTML 의 꼴(span.num(있으면) + span 글자)
const tocA = (id, number, text) => mk("a", "", { "data-id": id }, [number ? mk("span", "num", {}, [], number) : null, mk("span", "", {}, [], text)].filter(Boolean));
// a 의 모양: [구역 번호 또는 제목 번호, 글자, 쪽 번호]
const look = a => a.children.map(c => (c.classList.includes("pno") ? "p:" : c.classList.includes("num") ? (c.getAttribute("data-ss") !== null ? "s:" : "n:") : "") + c.textContent);
const finder = root => id => root.querySelectorAll("[id]").find(x => x.attrs.id === id) || null;

// 1. tocMark — 규칙 하나씩
const h = mk("h2", "", { id: "x" });
const inPage = (n, el) => mk("div", "page", { "data-page": n }, [mk("div", "page-body", {}, [el])]);
inPage("3", h);
eq("쪽: 쪽 보기 → 그 .page 의 data-page", S.tocMark(true, h, "pages"), { num: "", pno: "3" });
eq("쪽: 이어보기는 없음", S.tocMark(true, h, "flow"), { num: "", pno: "" });
eq("쪽: 보드는 없음", S.tocMark(true, h, "dashboard"), { num: "", pno: "" });
const hc = mk("h1", "", { id: "c" });
inPage("0", hc);
eq("쪽: 0쪽(표지)은 없음", S.tocMark(true, hc, "pages"), { num: "", pno: "" });
eq("쪽: 제목 요소를 못 찾으면 없음", S.tocMark(false, null, "slides"), { num: "", pno: "" });
const loose = mk("h2", "", { id: "l" });
mk("div", "pages-inner", {}, [loose]);
eq("쪽: .page 밖 제목은 없음", S.tocMark(true, loose, "pages"), { num: "", pno: "" });
const hs = mk("h2", "", { id: "s" });
mk("div", "page slide", { "data-page": "5" }, [mk("section", "slide-section", {}, [mk("div", "ss-head", {}, [mk("div", "ss-num auto", {}, [], "  2 ")]), hs])]);
eq("번호: 제목 번호가 없으면 구역 .ss-num(trim)·쪽 번호", S.tocMark(false, hs, "slides"), { num: "2", pno: "5" });
eq("번호: 제목 번호가 있으면 구역 번호를 보지 않는다", S.tocMark(true, hs, "slides"), { num: "", pno: "5" });
const hn = mk("h2", "", { id: "n" });
mk("div", "page slide", { "data-page": "6" }, [mk("section", "slide-section", {}, [hn])]);
eq("번호: .ss-num 이 없는 구역은 번호 없음", S.tocMark(false, hn, "slides"), { num: "", pno: "6" });

// 2. tocDecorate — 그린 목차와 본문
// 슬라이드는 slides.js number 가 표지를 포함한 모든 장에 1부터 data-page 를 쓴다 — 표지가 첫 장이면 1쪽이다
function sceneSlides() {
  const pages = mk("div", "", { id: "pages" }, [
    mk("div", "page slide", { "data-page": "1" }, [mk("h1", "", { id: "cover" }, [], "표지")]),
    mk("div", "page slide", { "data-page": "2" }, [mk("section", "slide-section", {}, [mk("div", "ss-num", {}, [], "1"), mk("h2", "", { id: "a" }, [], "가")])]),
    mk("div", "page slide", { "data-page": "3" }, [mk("h3", "", { id: "a1" }, [], "가 하나")]),
    mk("div", "page slide", { "data-page": "4" }, [mk("section", "slide-section", {}, [mk("div", "ss-num", {}, [], "2"), mk("h2", "", { id: "b" }, [], "나")])]),
  ]);
  const toc = mk("nav", "", { id: "side-toc" }, [mk("ul", "", {}, [
    mk("li", "", {}, [tocA("cover", "", "표지")]),
    mk("li", "", {}, [mk("div", "toc-row", {}, [mk("button", "toc-tg", { "data-fold": "a" }), tocA("a", "", "가")]), mk("ul", "", {}, [mk("li", "", {}, [mk("div", "toc-row", {}, [mk("span", "toc-tg-pad"), tocA("a1", "", "가 하나")])])])]),
    mk("li", "", {}, [tocA("b", "", "나")]),
    mk("li", "", {}, [tocA("gone", "", "본문에 없음")]),
  ])]);
  return { pages, toc, a: id => toc.querySelectorAll("a[data-id]").find(x => x.attrs["data-id"] === id) };
}
{
  const s = sceneSlides();
  S.tocDecorate(s.toc, finder(s.pages), "slides");
  eq("슬라이드: 표지 장도 1쪽부터 쪽 번호", look(s.a("cover")), ["표지", "p:1"]);
  eq("슬라이드: 구역 장은 .ss-num 을 앞에·쪽 번호를 끝에", look(s.a("a")), ["s:1", "가", "p:2"]);
  eq("슬라이드: 구역 밖 하위 제목은 쪽 번호만(접기 꼴 toc-row 안)", look(s.a("a1")), ["가 하나", "p:3"]);
  eq("슬라이드: 다음 구역", look(s.a("b")), ["s:2", "나", "p:4"]);
  eq("슬라이드: 본문에 없는 제목은 그대로", look(s.a("gone")), ["본문에 없음"]);
  S.tocDecorate(s.toc, finder(s.pages), "slides");
  eq("다시 불러도 겹치지 않는다", look(s.a("a")), ["s:1", "가", "p:2"]);
  S.tocDecorate(s.toc, finder(mk("div", "", {}, [mk("div", "page page-flow", { "data-page": "1" }, [mk("h2", "", { id: "a" })])])), "flow");
  eq("이어보기로 바꾸면 쪽 번호·구역 번호를 거둔다", [look(s.a("a")), look(s.a("b"))], [["가"], ["나"]]);
  S.tocDecorate(s.toc, finder(s.pages), "slides");
  eq("다시 슬라이드로 바꾸면 다시 단다", look(s.a("b")), ["s:2", "나", "p:4"]);
  S.tocDecorate(s.toc, finder(mk("div", "", {}, [mk("div", "page", { "data-page": "4" }, [mk("h2", "", { id: "b" })])])), "pages");
  eq("쪽 보기로 바꾸면 그 쪽 나눔의 쪽 번호(구역 장이 없으면 구역 번호도 없음)", look(s.a("b")), ["나", "p:4"]);
}
{
  // 제목 번호(number-sections)가 있는 문서 — tocHTML 이 그린 span.num 은 그대로 두고 쪽 번호만
  const pages = mk("div", "", {}, [
    mk("div", "page", { "data-page": "1" }, [mk("h2", "", { id: "i" })]),
    mk("div", "page", { "data-page": "2" }, [mk("section", "slide-section", {}, [mk("div", "ss-num", {}, [], "9"), mk("h2", "", { id: "j" })])]),
  ]);
  const toc = mk("nav", "", {}, [mk("ul", "", {}, [mk("li", "", {}, [tocA("i", "1", "하나")]), mk("li", "", {}, [tocA("j", "2", "둘")])])]);
  const a = id => toc.querySelectorAll("a[data-id]").find(x => x.attrs["data-id"] === id);
  S.tocDecorate(toc, finder(pages), "pages");
  S.tocDecorate(toc, finder(pages), "pages");
  eq("제목 번호: 번호와 쪽 번호(두 번 불러도 하나씩)", look(a("i")), ["n:1", "하나", "p:1"]);
  eq("제목 번호가 있으면 구역 번호로 바꾸지 않는다", look(a("j")), ["n:2", "둘", "p:2"]);
  S.tocDecorate(toc, finder(pages), "flow");
  eq("이어보기: 제목 번호는 남고 쪽 번호만 거둔다", look(a("i")), ["n:1", "하나"]);
}
{
  // 쪽 보기의 표지(pager.js 가 data-page="0" 을 쓰는 생성 쪽) — 0쪽 제목은 쪽 번호 없이, 다음 쪽부터 단다
  const pages = mk("div", "", {}, [
    mk("div", "page page-cover", { "data-page": "0" }, [mk("h1", "", { id: "t" })]),
    mk("div", "page", { "data-page": "1" }, [mk("h2", "", { id: "u" })]),
  ]);
  const toc = mk("nav", "", {}, [mk("ul", "", {}, [mk("li", "", {}, [tocA("t", "", "표지")]), mk("li", "", {}, [tocA("u", "", "처음")])])]);
  const a = id => toc.querySelectorAll("a[data-id]").find(x => x.attrs["data-id"] === id);
  S.tocDecorate(toc, finder(pages), "pages");
  eq("쪽 보기: 표지(0쪽) 제목은 쪽 번호 없음·다음 쪽은 1", [look(a("t")), look(a("u"))], [["표지"], ["처음", "p:1"]]);
}
S.tocDecorate(null, () => null, "pages");
ok("목차가 없으면 아무것도 하지 않는다", true);

console.log("TOCNUMBER DONE cases=" + cases + " failed=" + failed);
