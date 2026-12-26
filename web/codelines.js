// 코드 블록 줄 감싸기(window.ItdaCodeLines — itda-markdown#172 기본판, 원본은 데스크톱 itda-hyve 의 같은 이름 파일, itda-hyve#435).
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
// itda-markdown#160)의 조각 잇기(sameBlock)는 조각 textContent 의 줄 수에 기대는데 감싸기는 글자를 바꾸지 않아 그대로다. 발표 덱(present.js)은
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
// TODO·FIXME 표지(itda-hyve#1171): Chroma 주석 토큰(hl-c·hl-c1·hl-cm·hl-cs — 전처리 hl-cp·hl-cpf·hashbang hl-ch 는 뺀다) 안의 대소문자 구분 낱말
// TODO·FIXME(앞뒤가 ASCII 영숫자·_ 가 아닐 때)를 <span class="codetag codetag-todo|codetag-fixme"> 로 감싼다(markTags — DOM API 로만, 모양은
// base.css). keepPrompt 와 같이 감싸기 전에, 번호·감싸기 여부와 상관없이 모든 pre 에(.raw-source 는 빼고) 돈다. 글자(textContent)·복사 단추·
// 검색은 그대로이고, 이미 감싼 span 안은 다시 보지 않는다(멱등). Chroma 주석 토큰이 없는 블록(언어를 적지도, 파일명으로
// 짐작하지도 못한 블록 등 — 펜스 title 파일명으로 언어를 짐작하면 주석 토큰이 생겨 강조된다)·문자열 토큰 안 낱말은 그대로다(판정은 토큰 클래스 기준).
// pptx·docx 내보내기는 서버 HTML 을 따로 읽어 따라가지 않는다.
// 글자 강조(itda-hyve#1173): mdoc 이 펜스 낱말 mark="…" 를 pre[data-mark](JSON 문자열 배열)로 내면 code 글자(textContent)에서 그 값과 글자 그대로
// (대소문자 구분) 일치하는 구간을 찾아, 구간에 걸친 글자 노드 조각마다 <span class="codemark"> 로 감싼다(markText — DOM API 로만, 모양은 base.css).
// 구간이 Chroma 토큰 span 여럿에 걸치면 토큰마다 따로 감싸 이어 보인다. 받은 값을 다시 믿지 않는다(hlLines 와 같은 태도 — markValues): JSON 이
// 아니거나 배열이 아니거나 문자열 아닌 항목이 있으면 속성 전체를 무시하고, 빈 문자열은 버리고, 16개·200글자(코드 포인트) 상한이다. 찾기는 글자 처음부터
// 차례로, 한 자리에서 여러 값이 맞으면 긴 것, 칠한 구간 뒤부터 다시 찾는다(겹침 없음 — markRanges). keepPrompt·markTags 뒤, 감싸기(wrapPre) 전에
// 돈다 — 줄 span 사본(조상 사슬 복제)이 codemark span 도 그대로 따르고, 줄을 넘는 구간은 줄마다 나뉜다. .raw-source 는 건너뛰고, 이미 .codemark 가
// 있는 code 는 다시 하지 않는다(멱등). 글자(textContent)·복사 단추·검색·쪽 나눔 글자는 그대로다. 표지·글자 강조를 마친 code 에는 빈 속성
// data-codemarks 를 달아 다음 wrap(쪽 나눔 사본 포함)에서 둘 다 건너뛴다 — 강조가 나눈 글자 노드를 표지가 따로 읽어 낱말이 아니던 글자에
// 표지가 생기지 않게(itda-hyve#1173 리뷰 1회차 [2]).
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

  // COMMENT_CLASSES 는 TODO·FIXME 표지(itda-hyve#1171)를 찾는 Chroma 주석 토큰 클래스다 — Comment·Comment.Single·Comment.Multiline·
  // Comment.Special. 전처리(hl-cp·hl-cpf — `#define TODO 1` 은 주석이 아니다)·hashbang(hl-ch)은 뺀다.
  const COMMENT_CLASSES = ["hl-c", "hl-c1", "hl-cm", "hl-cs"];
  // CODETAG 는 대소문자 구분 낱말 TODO·FIXME 이고, 앞뒤가 ASCII 영숫자·_ 가 아닐 때만 낱말이다(TODO:·TODO(x)·TODO를 은 맞고
  // TODOS·MY_TODO·todo 는 아니다). 앞 경계는 lookbehind 대신 잡은 앞 글자(그룹 1)로 본다 — 오래된 WebView 를 위해.
  const CODETAG = /(^|[^A-Za-z0-9_])(TODO|FIXME)(?![A-Za-z0-9_])/g;

  function isComment(e) {
    const cl = e.classList;
    return !!cl && COMMENT_CLASSES.some(c => cl.contains(c));
  }

  // tagText 는 글자 노드 t(주석 span 의 자식)에 낱말이 있으면 t 의 자리를 「글자 · span.codetag · 글자 …」로 바꾼다. 바꾼 낱말 수를 돌려준다.
  // 부모의 자식을 모두 떼어 같은 차례로 다시 붙인다(appendChild·removeChild 만 — insertBefore 를 쓰지 않는다). 글자는 그대로다.
  function tagText(t, doc) {
    const v = t.data;
    const parts = [];
    let last = 0, m;
    CODETAG.lastIndex = 0;
    while ((m = CODETAG.exec(v))) {
      const at = m.index + m[1].length;
      if (at > last) parts.push(v.slice(last, at));
      parts.push({ word: m[2] });
      last = at + m[2].length;
      CODETAG.lastIndex = last; // 다음 낱말의 앞 경계 글자는 이 낱말 끝 글자 뒤부터 — 「TODO FIXME」처럼 공백 하나로 이어진 둘도 잡는다
    }
    if (!parts.length) return 0;
    if (last < v.length) parts.push(v.slice(last));
    const host = t.parentNode;
    const kids = [...host.childNodes];
    while (host.firstChild) host.removeChild(host.firstChild);
    for (const k of kids) {
      if (k !== t) { host.appendChild(k); continue; }
      for (const p of parts) {
        if (typeof p === "string") { host.appendChild(doc.createTextNode(p)); continue; }
        const s = doc.createElement("span");
        s.setAttribute("class", "codetag codetag-" + p.word.toLowerCase());
        s.appendChild(doc.createTextNode(p.word));
        host.appendChild(s);
      }
    }
    return parts.filter(p => typeof p !== "string").length;
  }

  // markTags 는 code 안 Chroma 주석 span 의 TODO·FIXME 낱말을 span.codetag(codetag-todo·codetag-fixme)로 감싼다(itda-hyve#1171). 낱말 판정은
  // 글자 노드 하나 안에서만 한다(Chroma 는 주석 토큰 하나를 글자 노드 하나로 낸다). 이미 감싼 span.codetag 안은 보지 않는다(멱등).
  // 바꾼 낱말 수를 돌려준다.
  function markTags(code, doc) {
    const texts = [];
    const collect = e => { for (const k of e.childNodes) { if (k.nodeType === 3) texts.push(k); else if (k.nodeType === 1 && !k.classList.contains("codetag")) collect(k); } };
    (function walk(e) { for (const k of e.childNodes) if (k.nodeType === 1) { if (isComment(k)) collect(k); else walk(k); } })(code);
    let n = 0;
    for (const t of texts) n += tagText(t, doc);
    return n;
  }

  // MARKED_ATTR 는 wrap 이 표지(markTags)·글자 강조(markText)를 마친 code 에 다는 빈 속성이다 — 있으면 두 처리를 다시 하지 않는다(멱등).
  const MARKED_ATTR = "data-codemarks";

  // MAX_MARKS·MAX_MARK_LEN 은 글자 강조(itda-hyve#1173) 값의 상한이다 — mdoc codemark.go maxCodeMarks·maxCodeMarkLen(룬 — 여기서는 코드 포인트)과 같은 값.
  const MAX_MARKS = 16, MAX_MARK_LEN = 200;

  // markValues 는 data-mark 를 칠할 값 목록으로 읽는다(재검증 — 받은 HTML 을 믿지 않는다). JSON 이 아니거나 배열이 아니거나 문자열 아닌 항목이 하나라도
  // 있으면 빈 목록(속성 전체 무시), 빈 문자열·200글자 넘는 값은 버리고, 같은 값은 한 번, 16개까지(앞에서부터).
  function markValues(v) {
    if (v == null) return [];
    let a;
    try { a = JSON.parse(String(v)); } catch (e) { return []; }
    if (!Array.isArray(a) || a.some(x => typeof x !== "string")) return [];
    const out = [];
    for (const s of a) {
      if (out.length >= MAX_MARKS) break;
      if (!s || Array.from(s).length > MAX_MARK_LEN || out.includes(s)) continue;
      out.push(s);
    }
    return out;
  }

  // markRanges 는 글자 text 에서 칠할 구간([시작, 끝) — UTF-16 위치) 목록이다. 값마다 indexOf 로 모든 시작 자리(겹치는 자리 포함)를 찾아 자리마다 가장 긴
  // 값의 길이를 적고, 처음부터 차례로 걸으며 칠한 구간 끝 뒤에서 시작하는 자리만 고른다 — 「처음부터 차례로, 한 자리에서 여러 값이 맞으면 긴 것, 칠한 구간
  // 뒤부터 다시」와 같은 결과다. 비용은 값 수 × 글자 수에 선형(자리마다 한 번 적기)이다.
  function markRanges(text, vals) {
    const best = new Map();
    for (const v of vals) {
      for (let at = text.indexOf(v); at >= 0; at = text.indexOf(v, at + 1)) {
        if ((best.get(at) || 0) < v.length) best.set(at, v.length);
      }
    }
    const out = [];
    let end = 0;
    for (const at of [...best.keys()].sort((a, b) => a - b)) {
      if (at < end) continue;
      end = at + best.get(at);
      out.push([at, end]);
    }
    return out;
  }

  // markText 는 pre[data-mark] 의 값과 일치하는 code 글자 구간을 span.codemark 로 감싼다(itda-hyve#1173). 글자 노드를 문서 차례로 걸으며 구간에 걸친
  // 조각마다 따로 감싸고(토큰 span 경계를 넘지 않는다), 부모마다 자식을 한 번 떼어 같은 차례로 다시 붙인다(appendChild·removeChild 만 — tagText 와
  // 같은 꼴). 이미 .codemark 가 있으면 하지 않는다(멱등). 감싼 조각 수를 돌려준다.
  function markText(pre, code, doc) {
    const vals = markValues(pre.getAttribute("data-mark"));
    if (!vals.length) return 0;
    const texts = [];
    let has = false;
    (function walk(e) {
      for (const k of e.childNodes) {
        if (k.nodeType === 3) texts.push(k);
        else if (k.nodeType === 1) { if (k.classList.contains("codemark")) has = true; walk(k); }
      }
    })(code);
    if (has) return 0;
    const text = texts.map(t => t.data).join("");
    const ranges = markRanges(text, vals);
    if (!ranges.length) return 0;
    // 글자 노드마다 조각 목록(문자열 = 그대로, {mark} = 감쌀 글자)
    const plan = new Map();
    let pos = 0, r = 0, n = 0;
    for (const t of texts) {
      const st = pos, en = pos + t.data.length;
      pos = en;
      while (r < ranges.length && ranges[r][1] <= st) r++;
      if (r >= ranges.length || ranges[r][0] >= en) continue;
      const parts = [];
      let at = st;
      for (let k = r; k < ranges.length && ranges[k][0] < en; k++) {
        const a = Math.max(ranges[k][0], st), b = Math.min(ranges[k][1], en);
        if (a > at) parts.push(t.data.slice(at - st, a - st));
        parts.push({ mark: t.data.slice(a - st, b - st) });
        n++;
        at = b;
      }
      if (at < en) parts.push(t.data.slice(at - st));
      plan.set(t, parts);
    }
    const hosts = new Set();
    for (const t of plan.keys()) hosts.add(t.parentNode);
    for (const host of hosts) {
      const kids = [...host.childNodes];
      while (host.firstChild) host.removeChild(host.firstChild);
      for (const k of kids) {
        const parts = plan.get(k);
        if (!parts) { host.appendChild(k); continue; }
        for (const p of parts) {
          if (typeof p === "string") { host.appendChild(doc.createTextNode(p)); continue; }
          const s = doc.createElement("span");
          s.setAttribute("class", "codemark");
          s.appendChild(doc.createTextNode(p.mark));
          host.appendChild(s);
        }
      }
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
      // 표지·글자 강조는 code 하나에 한 번만(처리 표지 MARKED_ATTR — itda-hyve#1173 리뷰 1회차 [2]): markText 가 나눈 글자 노드를 다음 wrap 의
      // markTags 가 따로 읽으면 원래 낱말이 아니던 「TODOS」의 TODO 에 표지가 생긴다. 표지는 code 의 속성이라 쪽 나눔 사본(splitPre 의
      // cloneNode(false))에도 따라가 조각에서도 다시 돌지 않는다
      if (code && code.getAttribute(MARKED_ATTR) === null) {
        markTags(code, doc); // 감싸기 전에 — 줄 span 사본(조상 사슬 복제)이 codetag span 도 그대로 따른다
        markText(pre, code, doc); // 글자 강조(itda-hyve#1173) — 표지 뒤, 감싸기 전에(줄 span 사본이 codemark span 도 따르고 줄마다 나뉜다)
        code.setAttribute(MARKED_ATTR, "");
      }
      if (wrapPre(pre, doc, numbers)) n++;
    }
    return n;
  }

  // diffKinds·isDiff 는 호스트의 diff 나란히 보기(데스크톱 itda-hyve#940 — diffsplit.js parse)가 같은 줄 판별 규칙을 쓰려고 함께 내보낸다.
  root.ItdaCodeLines = { wrap, diffKinds, isDiff };
})(typeof window !== "undefined" ? window : globalThis);
