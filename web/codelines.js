// 코드 블록 줄 감싸기(window.ItdaCodeLines — itda-doc#172 기본판, 원본은 데스크톱 itda-hyve 의 같은 이름 파일, itda-hyve#435).
// 공유 화면·웹 뷰어(share.js — 호스트 부품 CodeLines)가 쓴다. 같은 자리(_/codelines.js)를 스스로 내는 호스트는 자기 파일을 쓴다.
// 펜스 코드 블록(2줄 이상)의 pre > code 안을 줄마다 <span class="ln" data-n="k">…줄 글자…줄바꿈</span> 으로 감싸고, pre 에 has-ln 클래스와
// data-ln-digits(번호 자릿수 — 5 까지)를 단다. 번호 글자는 CSS(::before content: attr(data-n), base.css)가 그린다 —
// 선택·복사·검색·textContent 에 들어가지 않고, 인라인 style 속성(CSP style-src 'self' 로 막힘)도 쓰지 않는다.
// 감싸기는 쪽 나눔(pager.js paginate)·슬라이드 나눔(slides.js build)·이어보기 렌더 **전에** 한다 — 번호 칸 너비가
// 들어간 상태로 재야 잰 크기와 그린 크기가 같다. 감싸기는 원본 트리를 한 번 순회한다(itda-hyve#435 리뷰 [2] — 줄마다 전체를 다시
// 훑면 줄 수 × 토큰 수 만큼 든다): 글자를 그 글자가 속한 원본 노드의 조상 사슬 사본에 그대로 방출하고, 줄바꿈 뒤 첫 글자에서
// 새 줄 span 을 열어 그 순간 열려 있는 강조 요소(Chroma hl-*, 여러 줄에 걸칠 수 있다)를 얕은 복제해 다시 열어 클래스 구조를
// 보존한다 — 비용은 글자·노드 수에 선형이다. 쪽 나눔(pager.js splitPre rich 경로)은 줄 span 을 통째로 복사해 뒷조각 번호가
// 이어진다. textContent 는 감싸기 전과 바이트까지 같다(마지막 줄이 끝 줄바꿈을 품는다 — 조각의 「줄들 + 끝 줄바꿈 하나」와 같은 꼴).
// 번호 제외: 1줄 블록(끝 줄바꿈 하나만 있는 것 포함)·노트(아래 noteOf) — 줄 강조(data-hl)가 있으면 번호 없이 감싼다.
// 감싸기 제외: 그림이 된 mermaid·수식(pre 가 아님), .raw-source(안전 모드 원문), code 없는 pre, 이미 감싼 pre(멱등). 복사 단추(codecopy.js —
// itda-doc#160)의 조각 잇기(sameBlock)는 조각 textContent 의 줄 수에 기대는데 감싸기는 글자를 바꾸지 않아 그대로다. 발표 덱(present.js)은
// 쪽의 클론이라 따라온다.
// 단 나누기(itda-hyve#487): mdoc 이 펜스 줄 cols=2|3 을 pre[data-cols] 로 내면 base.css 가 감싼 code 를 CSS 다단으로 흘린다 —
// 줄 span 이 단 경계에서 잘리지 않게 하는 단위라, 노트가 아닌 2줄 이상 cols 블록은 줄 번호를 꺼도(numbers:false) 감싸고
// pre 에 has-cols 를 단다(번호는 numbers 일 때만 — has-ln 없으면 번호 칸·::before 없음). base.css 의 단 규칙은
// has-cols 기준이다. 1줄 블록·노트는 has-cols 를 달지 않아 단도 나누지 않는다(강조가 있으면 감싸기는 한다).
// 줄 강조(itda-hyve#479): mdoc 이 pre 에 data-hl("1,3-5" — 정규화한 목록)을 달면 그 줄 span 에 hl 클래스를, pre 에 has-hl 을 단다
// (띠는 base.css). 줄 번호를 끈 문서(wrap 의 numbers:false)·1줄 블록·노트에서도 data-hl 이 있으면 같은 꼴로 감싸되 번호는
// 달지 않는다(has-ln·data-ln-digits 없음 — 번호 칸·::before 없음). 쪽 나눔 뒷조각은 줄 span 이 통째로 복사돼 hl 클래스도 따라간다.
// diff 표지(itda-hyve#943): code 가 language-diff·language-patch 인 블록은 줄 번호를 끈 문서(numbers:false)·1줄 블록·노트에서도 감싸고
// pre 에 has-dm 을 단다(번호는 위 규칙 그대로). 줄 첫 글자가 +·-·공백인 줄은 그 한 글자를 <span class="dm"> 으로 감싸고(강조
// 요소 사본 안 — 색은 그대로), 코드가 아닌 줄(diffKinds — @@ 머리·hunk 본문 밖의 --- 와 바로 다음 +++ 파일 머리·\ No newline …)은
// 줄 span 에 dm 클래스를 단다(hunk 본문 안의 --- x·+++ y 는 코드라 첫 글자만 — @@ 의 옛·새 줄 수로 본문을 센다). .dm 은
// 창 틀 CSS(웹 뷰어 web/viewer/viewer.css 의 기본, 호스트 앱은 자기 창 틀 CSS)가 user-select:none 으로 둬 마우스로 끌어 선택·복사할 때
// 빠진다(번호 ::before 와 같은 목적이지만 글자는 그대로 DOM 에 있다 — textContent·복사 단추·검색·쪽 나눔은 표지 포함 원문 그대로).
// 줄 흐리기(itda-hyve#1130): mdoc 이 pre 에 data-dim("2-5" — 강조와 겹친 줄은 서버가 이미 뺀 정규화 목록)을 달면 그 줄 span 에 dim 클래스를,
// pre 에 has-dim 을 단다(불투명도는 base.css). 감싸기 규칙은 줄 강조와 같다(번호 끔·1줄·노트에서도). 받은 값이 강조와 겹치면 강조가 이긴다.
// 프롬프트(itda-hyve#1132): console·shell-session 블록에서 Chroma 가 낸 프롬프트 span(hl-gp — 「$」「#」 등)에 바로 뒤 공백 하나를 옮겨 담는다
// (keepPrompt). 창 틀 CSS(웹 뷰어 viewer.css 의 기본)가 그 span 을 user-select:none 으로 둬 끌어 선택·복사할 때 「$ 」가 통째로 빠진다.
// 글자(textContent)·복사 단추·검색은 그대로다. 감싸기(wrapPre)와 따로, 번호·감싸기 여부와 상관없이 모든 pre 에 돈다. 이미 공백으로 끝나는
// 프롬프트는 건너뛴다(멱등).
// 블록 하나만 번호 끄기(itda-hyve#1024): mdoc 이 펜스 낱말 nonumber 를 pre[data-ln="off"] 로 내면 그 블록은 numbers:false 와 같은 꼴이다 —
// 줄 강조·단·diff 표지는 위 규칙 그대로 감싸고 has-ln·data-ln-digits 는 달지 않는다(그 밖이 없으면 감싸지 않는다). 다른 값은 무시한다.
// node 시험: web/codelines_test.go(testdata/code_lines.cjs — 가짜 DOM, pager.js 의 실제 splitPre 로 조각 나눔).
(function (root) {
  "use strict";

  // noteOf 는 pre 가 든 노트다(번호를 달지 않는다 — 줄 강조만). wrap 은 slides.js build 전의 원본 문서 흐름에서 돌아 그때 노트의 조상은
  // :::notes 컨테이너(class notes — slides.js groups 가 노트로 모은다)다. 슬라이드 노트 칸(.sn-body)·발표 노트 칸
  // (.pr-notes-body)은 그 뒤에 만들어지지만(노트 HTML 을 받는다) 같은 검사로 둔다. closest 셀렉터를 나눠 부르는 건
  // node 시험 대역(testdata/code_lines.cjs)이 단일 클래스만 지원해서다.
  function noteOf(pre) {
    if (!pre || !pre.closest) return null;
    return pre.closest(".notes") || pre.closest(".sn-body") || pre.closest(".pr-notes-body");
  }

  // MAX_HL_LINE 은 강조할 수 있는 가장 큰 줄 번호다 — mdoc codehl.go maxCodeHLLine 과 같은 값.
  const MAX_HL_LINE = 1000;

  // hlLines 는 data-hl("1,3-5")을 줄 번호 집합으로 읽는다 — 서버(mdoc normalizeHL)가 낸 정규화 값을 재검증할 뿐 Go 의
  // 규칙과 같다고 보장하지 않는다(예: Go 가 버리는 정수 넘침 범위도 여기서는 큰 수로 읽어 줄 수에 맞춰 자른다). 재검증은
  // 0·거꾸로 범위·읽지 못한 낱말을 버리고, count 줄·MAX_HL_LINE 밖은 범위 안쪽만 남긴다(공유 보기 등 받은 HTML 을 다시
  // 믿지 않는다 — 클래스만 달고 HTML 로 넣지 않는다).
  function hlLines(v, count) {
    const out = new Set();
    const limit = Math.min(count, MAX_HL_LINE);
    for (const w of String(v || "").split(",")) {
      const m = /^\s*(\d+)(?:-(\d+))?\s*$/.exec(w);
      if (!m) continue;
      const a = parseInt(m[1], 10), b = m[2] ? parseInt(m[2], 10) : a;
      if (a < 1 || b < a) continue;
      for (let k = a; k <= Math.min(b, limit); k++) out.add(k);
    }
    return out;
  }

  // isDiff 는 code 가 diff 표지 처리 대상(language-diff·language-patch — 둘 다 Chroma diff 렉서의 이름)인지다.
  function isDiff(code) {
    const cl = code.classList;
    return !!cl && (cl.contains("language-diff") || cl.contains("language-patch"));
  }

  // diffKinds 는 줄마다 "meta"(코드가 아닌 줄 — 줄 전체를 선택에서 뺀다)·"mark"(첫 글자 +·-·공백 표지)·""(그대로)다.
  // hunk 문맥을 센다(itda-hyve#943 리뷰 1회차 [1]): @@ -a[,b] +c[,d] @@ 를 읽으면 옛·새 남은 줄 수(b·d 생략은 1)가 남은 동안이 hunk
  // 본문이다 — 첫 글자 - 는 옛 수, + 는 새 수, 공백·빈 줄(끝 공백이 지워진 문맥 줄)은 둘 다 줄이고, \ 줄은 세지 않는 비코드 줄이다.
  // 본문 안의 「--- x」「+++ y」는 지운·더한 코드라 표지 줄로 남는다. 파일 머리(--- 와 바로 다음 +++ 짝)는 hunk 본문 밖에서만
  // 본다. 수를 읽지 못한 @@ 머리(수 없는 @@·@@@ 합본 diff 등)는 그 뒤를 세지 않고 다음 @@ 전까지 짝 규칙을 쓰지 않는다 —
  // 판별이 불확실하면 줄을 선택 가능한 표지 줄로 둔다. @@ 없이 --- / +++ 짝만 있는 조각은 본문 밖이라 파일 머리다.
  // 그 밖의 git 머리(diff --git·index …·new file mode)는 첫 글자가 표지가 아니라 그대로다.
  function diffKinds(lines) {
    const kinds = [];
    let oldLeft = 0, newLeft = 0, unsure = false;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (oldLeft > 0 || newLeft > 0) {
        const c = l.charAt(0);
        if (l.startsWith("\\ ")) { kinds.push("meta"); continue; }
        if (c === "-") { oldLeft--; kinds.push("mark"); continue; }
        if (c === "+") { newLeft--; kinds.push("mark"); continue; }
        if (c === " " || l === "") { oldLeft--; newLeft--; kinds.push(l ? "mark" : ""); continue; }
        oldLeft = newLeft = 0; // 수보다 일찍 끝난 hunk — 아래 본문 밖 규칙으로
      }
      if (/^@@/.test(l)) {
        const m = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(l);
        oldLeft = m ? (m[1] === undefined ? 1 : parseInt(m[1], 10)) : 0;
        newLeft = m ? (m[2] === undefined ? 1 : parseInt(m[2], 10)) : 0;
        unsure = !m;
        kinds.push("meta");
        continue;
      }
      if (/^\\ /.test(l)) { kinds.push("meta"); continue; }
      if (!unsure && /^--- /.test(l) && /^\+\+\+ /.test(lines[i + 1] || "")) { kinds.push("meta", "meta"); i++; continue; }
      kinds.push(/^[+\- ]/.test(l) ? "mark" : "");
    }
    return kinds;
  }

  // wrapPre 는 pre 하나를 감싼다(이미 감싸졌거나 제외 대상이면 false). numbers 가 false 이거나 pre 가 data-ln="off"(itda-hyve#1024)면
  // 줄 강조·단 나누기·diff 블록만 번호 없이 감싼다.
  function wrapPre(pre, doc, numbers) {
    const cl = pre.classList;
    if (cl.contains("has-ln") || cl.contains("has-hl") || cl.contains("has-dim") || cl.contains("has-cols") || cl.contains("has-dm")) return false; // 멱등
    if (pre.classList.contains("raw-source")) return false; // 안전 모드 원문 블록
    const code = pre.querySelector("code");
    if (!code) return false;
    const text = code.textContent;
    if (!text) return false; // 빈 블록
    const lines = text.replace(/\n$/, "").split("\n");
    // 번호는 노트가 아닌 2줄 이상 블록에만, 펜스 nonumber(data-ln="off" — itda-hyve#1024) 블록은 빼고. 강조는 노트·1줄에도
    const numbered = numbers && pre.getAttribute("data-ln") !== "off" && !noteOf(pre) && lines.length >= 2;
    // 단은 노트가 아닌 2줄 이상 cols 블록에만(itda-hyve#487) — 번호를 꺼도 감싼다
    const cols = !!pre.getAttribute("data-cols") && !noteOf(pre) && lines.length >= 2;
    const hl = hlLines(pre.getAttribute("data-hl"), lines.length);
    const dim = hlLines(pre.getAttribute("data-dim"), lines.length); // 줄 흐리기(itda-hyve#1130) — 강조와 같은 재검증
    for (const k of hl) dim.delete(k);
    // diff 표지(itda-hyve#943)는 번호 끔·1줄·노트에도 — 줄마다 종류를 먼저 정한다(줄 첫 글자를 방출할 때 쓴다)
    const kinds = isDiff(code) ? diffKinds(lines) : null;
    if (!numbered && !cols && !hl.size && !dim.size && !kinds) return false;
    const spans = [];
    let cur = null, lineNo = 0, pending = false, fresh = false;
    let copies = new Map(); // 이번 줄에서 원본 요소 → 그 사본(줄이 바뀌면 다시 연다)
    const openLine = () => {
      lineNo++;
      cur = doc.createElement("span");
      cur.setAttribute("class", kinds && kinds[lineNo - 1] === "meta" ? "ln dm" : "ln");
      cur.setAttribute("data-n", String(lineNo));
      fresh = true;
      copies = new Map();
      spans.push(cur);
    };
    // hostOf 는 node 의 글자가 붙을 곳이다 — 원본에서 그 노드의 조상 요소들을 지금 줄의 사본으로 물린다(처음 보는 요소는
    // 얕은 복제). 방출이 원본 구조를 그대로 따르므로 줄바꿈 글자도 원본에서 속한 요소 안/밖이 그대로 재현된다.
    const hostOf = node => {
      const anc = [];
      for (let e = node.parentNode; e && e !== code; e = e.parentNode) anc.unshift(e);
      let parent = cur;
      for (const a of anc) {
        let c = copies.get(a);
        if (!c) { c = a.cloneNode(false); copies.set(a, c); parent.appendChild(c); }
        parent = c;
      }
      return parent;
    };
    // emit 은 node 의 글자를 방출한다 — 줄바꿈 뒤 첫 글자(\n 포함)에서 줄을 연다(그때 열린 요소만 다시 연다). diff 표지 줄이면
    // 줄의 첫 글자(표지 — 그 줄 원문 첫 글자라 kinds 와 같다)를 그 자리(강조 요소 사본 안)의 span.dm 으로 떼어 낸다.
    const emit = (node, s) => {
      if (pending) { pending = false; openLine(); }
      const host = hostOf(node);
      if (fresh) {
        fresh = false;
        if (kinds && kinds[lineNo - 1] === "mark" && s !== "\n") {
          const m = doc.createElement("span");
          m.setAttribute("class", "dm");
          m.appendChild(doc.createTextNode(s.charAt(0)));
          host.appendChild(m);
          s = s.slice(1);
          if (!s) return;
        }
      }
      host.appendChild(doc.createTextNode(s));
    };
    const visit = n => {
      if (n.nodeType === 3) {
        const parts = n.textContent.split("\n");
        for (let i = 0; i < parts.length; i++) {
          if (i > 0) { emit(n, "\n"); pending = true; } // 줄바꿈 글자는 그 글자가 속한 사슬에, 그 뒤로 줄이 바뀐다
          if (parts[i]) emit(n, parts[i]);
        }
        return;
      }
      for (const child of n.childNodes) visit(child);
    };
    openLine();
    for (const child of code.childNodes) visit(child);
    while (code.firstChild) code.removeChild(code.firstChild);
    for (const s of spans) code.appendChild(s);
    if (numbered) {
      pre.classList.add("has-ln");
      pre.setAttribute("data-ln-digits", String(Math.min(5, String(lines.length).length)));
    }
    if (hl.size) {
      pre.classList.add("has-hl");
      spans.forEach((s, i) => { if (hl.has(i + 1)) s.classList.add("hl"); });
    }
    if (dim.size) {
      pre.classList.add("has-dim");
      spans.forEach((s, i) => { if (dim.has(i + 1)) s.classList.add("dim"); });
    }
    if (cols) pre.classList.add("has-cols");
    if (kinds) pre.classList.add("has-dm");
    return true;
  }

  // isPromptLang 은 code 가 프롬프트 처리 대상(Chroma Bash Session 렉서의 이름 console·shell-session)인지다.
  function isPromptLang(code) {
    const cl = code.classList;
    return !!cl && (cl.contains("language-console") || cl.contains("language-shell-session"));
  }

  // keepPrompt 는 code 안 프롬프트 span(hl-gp) 바로 뒤 글자의 첫 공백 하나를 그 span 안으로 옮긴다(itda-hyve#1132). 뒤 글자는 다음 형제 글자 노드이거나
  // 다음 형제 요소의 첫 글자 노드다. 옮긴 수를 돌려준다.
  function keepPrompt(code, doc) {
    if (!isPromptLang(code)) return 0;
    const gps = [];
    (function walk(e) { for (const k of e.childNodes) if (k.nodeType === 1) { if (k.classList.contains("hl-gp")) gps.push(k); else walk(k); } })(code);
    let n = 0;
    for (const gp of gps) {
      const t = gp.textContent;
      if (!t || /\s$/.test(t)) continue; // 빈 span·이미 옮긴 것
      let next = gp.nextSibling;
      if (next && next.nodeType === 1) next = next.firstChild;
      if (!next || next.nodeType !== 3) continue;
      const v = next.data;
      if (v.charAt(0) !== " ") continue;
      next.data = v.slice(1);
      gp.appendChild(doc.createTextNode(" "));
      n++;
    }
    return n;
  }

  // wrap 은 scope 안 코드 블록을 감싸고 감싼 pre 수를 돌려준다. frontmatter code.line-numbers: false 면 부르는 쪽
  // (share.js render — View.code.line_numbers)이 opts.numbers=false 로 불러 줄 강조(data-hl)·줄 흐리기(data-dim)·단 나누기(data-cols)·
  // diff(itda-hyve#943) 블록만 번호 없이 감싼다.
  function wrap(scope, opts) {
    const doc = root.document;
    if (!scope || !scope.querySelectorAll || !doc) return 0;
    const numbers = !opts || opts.numbers !== false;
    let n = 0;
    for (const pre of scope.querySelectorAll("pre")) {
      const code = pre.classList.contains("raw-source") ? null : pre.querySelector("code");
      if (code) keepPrompt(code, doc); // 감싸기 전에 — 줄 span 사본이 옮긴 공백을 그대로 따른다
      if (wrapPre(pre, doc, numbers)) n++;
    }
    return n;
  }

  // diffKinds·isDiff 는 호스트의 diff 나란히 보기(데스크톱 itda-hyve#940 — diffsplit.js parse)가 같은 줄 판별 규칙을 쓰려고 함께 내보낸다.
  root.ItdaCodeLines = { wrap, diffKinds, isDiff };
})(typeof window !== "undefined" ? window : globalThis);
