// 슬라이드 나눔기 — 문서 흐름(A4 와 같은 HTML)을 16:9·4:3 슬라이드로 나눈다(설계 1.12·5장).
// 같은 md 가 A4 문서도 되고 발표도 된다. 나누는 규칙(Pandoc):
//   - 표지·제목 블록 → 제목 슬라이드
//   - 슬라이드 단계(level)보다 높은 제목 → 구역 슬라이드(제목만 크게. 바로 뒤의 내용은 그 슬라이드에 함께)
//   - 슬라이드 단계의 제목 → 새 슬라이드(그 제목이 슬라이드 제목)
//   - 가로줄(---)·쪽 나눔 → 그 자리에서 새 슬라이드(제목 없이)
//   - 넘치면 쪽 나눔기(pager.js)가 나눠 같은 제목 + "(계속 k/n)" 슬라이드로 잇는다 — 잘리는 슬라이드가 없다
//   - 그림·차트·표·요약문·KPI(구조 게이트를 지난 :::kpi) 하나만 있는 슬라이드는 그것을 크게(k-single)
//   - 분할 그림(mdoc 이 패널로 표시한 맨 위 블록 — data-slide-panel, itda-hyve#550)은 묶음의 패널로 빼 슬라이드 한쪽을 위아래 끝까지 채운다(takeSlot)
//   - 배경 그림(mdoc 이 배경으로 표시한 맨 위 블록 — data-slide-bg, itda-hyve#569)은 묶음의 배경으로 빼 슬라이드 전체(제목 띠 포함)를 채운다(takeSlot)
//   - .fit 그림만 든 문단(mdoc 이 class fit-row 를 단 맨 위 문단, itda-hyve#569)은 같은 높이로 가로에 늘어놓는다(rowCaptions·pager.js placeFit)
// 목차(nav.toc)와 할 일 모음(nav.todos, :::todos — itda-markdown#74)은 슬라이드에 넣지 않는다. :::notes 는 슬라이드에서 빼 슬라이드 노트로 모은다(슬라이드·PDF 에는 안 보인다 —
// 미리보기의 노트 칸·발표 N 칸만 쓴다, itda-hyve#344). 노트는 원문에서 놓인 자리의 장에 붙는다(groups·notePage, itda-hyve#518).
// 발표자 노트(:::speaker)는 여기 오는 HTML 에 빈 노트 자리(class notes, data-line 만)로만 있다 — 글은 호스트가 따로 받아 장마다의 노트 줄(build 의
// noteLines)로 장에 나누고 노트 칸에 넘긴다(placeNotes 의 speaker).
// 차례로 나타내기: ". . ."(div.pause) 뒤의 블록, :::incremental(또는 slides.incremental 이면 모든 목록, :::nonincremental 안은 빼고)의
// 목록 항목에 data-step(1, 2, …)을 단다. 미리보기·PDF 는 모두 보이고(정적), 발표(present.js)가 단계별로 보인다.
(function () {
  "use strict";

  const SIZE = { "16:9": [1280, 720], "4:3": [960, 720] };
  const isHeading = n => /^H[1-6]$/.test(n.tagName);
  const level = n => Number(n.tagName.slice(1));
  const SINGLE = n => n.matches("figure, table, .lead, blockquote, .kpi-tiles"); // .kpi-tiles — 구조 게이트를 지난 :::kpi 만(mdoc/kpi.go)

  function lang() { return (document.documentElement.lang || "ko").startsWith("ko"); }

  // groups 는 흐름의 맨 위 블록을 슬라이드 묶음으로 나눈다.
  // 노트(:::notes)는 묶음의 notes 에 { el, at } 로 모은다(itda-hyve#518). at 은 build 가 노트를 붙일 장을 고르는 법이다(notePage):
  //   "line" — 원문 자리(data-line)로: 노트 바로 앞 내용이 그려진 장. 묶음 안 노트는 모두 이것이다.
  //   "first" — 묶음의 첫 장. 제목 슬라이드(표지·제목 블록) 바로 뒤의 노트(제목 슬라이드의 노트, itda-hyve#179)와, 앞 슬라이드가 없어 다음
  //             슬라이드로 넘긴 노트.
  //   "last" — 묶음의 마지막 장. 걸러지는 묶음(제목도 의미 있는 블록도 없는 것 — 가로줄·쪽 나눔·각주 뒤에 노트와 멈춤 ". . ." 만
  //            있고 곧 새 슬라이드나 문서 끝이 오는 것)의 노트는 앞의 남는 묶음 끝에 붙인다(itda-hyve#179 — 예전에는 묶음과 함께 버려졌다).
  // 가로줄 뒤 노트 다음에 내용이 이어지면 노트와 내용이 한 묶음이라 그 새 슬라이드의 노트다("line" — 노트가 첫 블록 앞이라 첫 장).
  // 묶음 notes 의 차례는 원문 차례다(앞 묶음으로 넘긴 "last" 는 뒤에, 다음 묶음으로 넘긴 "first" 는 앞에 붙인다).
  function groups(flow, lvl) {
    const out = [];
    let cur = null, titleG = null;
    const open = (kind, title) => { cur = { kind, title, blocks: [], notes: [] }; out.push(cur); return cur; };
    for (const el of [...flow.children]) {
      if (el.matches("section.toc-page, nav.toc, nav.todos")) continue;
      // .notes 는 태그를 가리지 않지만 mdoc 은 제목의 notes class 를 버리므로(headings.go dropHeadingNotes) 결과적으로 :::notes 컨테이너만 걸린다
      if (el.matches(".notes")) {
        if (!cur && titleG) titleG.notes.push({ el, at: "first" });
        else (cur || open("content", null)).notes.push({ el, at: "line" });
        continue;
      }
      titleG = null;
      if (el.matches("section.cover, header.title-block")) {
        titleG = { kind: "title", src: el, blocks: [], notes: [] };
        out.push(titleG);
        cur = null;
        continue;
      }
      if (el.matches(".page-break, hr")) { cur = null; continue; }
      if (isHeading(el) && lvl > 0 && level(el) < lvl) { const lead = takeLeadIn(el, cur); open("section", el).lead = lead; continue; }
      if (isHeading(el) && level(el) === lvl) { const lead = takeLeadIn(el, cur); open("content", el).lead = lead; continue; }
      if (el.matches("section.footnotes") || el.matches(".footnotes")) {
        const h = document.createElement("h2");
        h.textContent = lang() ? "주석" : "Notes";
        open("content", h).blocks.push(el);
        cur = null;
        continue;
      }
      (cur || open("content", null)).blocks.push(el);
    }
    // 분할 그림(itda-hyve#550)·배경 그림(itda-hyve#569)을 패널·배경으로 뺀다 — mdoc 이 표시한 맨 위 블록만. 의미 있는 블록 하나 판정보다 먼저(빼고 남은 것으로 본다)
    for (const g of out) {
      if (g.kind === "title") continue;
      const s = takeSlot(g);
      g.panel = s && s.kind === "panel" ? s : null;
      g.bg = s && s.kind === "bg" ? s : null;
    }
    // 내용 슬라이드 가운데 의미 있는 블록이 하나(그림·차트·표·요약문)뿐인 것
    for (const g of out) {
      if (g.kind !== "content") continue;
      const real = g.blocks.filter(b => !b.matches(".pause"));
      if (real.length === 1 && SINGLE(real[0])) g.kind = "single";
    }
    // 걸러지는 묶음의 노트를 이웃 남는 묶음으로 옮기고 거른다 — 앞 묶음 마지막 장, 앞 묶음이 없으면 다음 묶음 첫 장
    const kept = g => g.kind === "title" || g.kind === "section" || g.title || g.panel || g.bg || g.blocks.some(b => !b.matches(".pause"));
    const res = [];
    let carry = [];
    for (const g of out) {
      if (kept(g)) {
        g.notes.unshift(...carry.map(n => ({ el: n.el, at: "first" })));
        carry = [];
        res.push(g);
      } else if (res.length) {
        for (const n of g.notes) res[res.length - 1].notes.push({ el: n.el, at: "last" });
      } else {
        carry.push(...g.notes);
      }
    }
    return res;
  }

  // takeLeadIn 은 슬라이드를 여는 제목 h 바로 앞 형제가 머리표(:::eyebrow — 테마 자기 어휘, 내장 graphite)이고 그것이 열린 묶음 cur 의 마지막 블록이면
  // cur 에서 떼어 돌려준다(없으면 null, itda-markdown#92). 머리표는 그 제목의 장으로 넘어가 제목 위에 놓인다 — 내용 장은 머리(.slide-head) 안 제목 앞(headBox),
  // 구역 장은 큰 번호와 제목 사이(sectionHead). 공통 코드가 머리표를 특별히 다루는 것은 이 꼴 하나다 — 제목 앞이 아닌 .eyebrow 는 보통 블록이다.
  // 떼어 낸 뒤 cur 가 비면 걸러지는 묶음이 된다(노트는 이웃 묶음으로 옮긴다 — groups 끝).
  function takeLeadIn(h, cur) {
    const p = h.previousElementSibling;
    if (!cur || !p || !p.classList.contains("eyebrow") || cur.blocks[cur.blocks.length - 1] !== p) return null;
    cur.blocks.pop();
    return p;
  }
  // leadCopy 는 머리표의 사본이다(id 없이) — 머리는 재기·장마다 새로 만들므로 원본은 화면에 넣지 않는다.
  function leadCopy(e) {
    const c = e.cloneNode(true);
    for (const x of [c, ...c.querySelectorAll("[id]")]) x.removeAttribute("id");
    return c;
  }

  // ---- 분할 그림(itda-hyve#550)·배경 그림(itda-hyve#569). 판정은 mdoc(transform.go slideSplits)이 한다: 맨 위 블록이 분할(.left·.right)·배경(.full)
  // 그림 하나뿐인 줄(그림 figure, 그림 하나만 감싼 링크 문단)이면 그 블록에 data-slide-panel·data-slide-bg 를 달고(둘을 합쳐 슬라이드당
  // 하나 — 먼저 적은 쪽), 그 밖의 자리는 제자리 .fit 으로 바꿔 낸다. 그림 배치는 img 의 class(img-left·img-right·img-full·img-fill·
  // img-fit)와 data-split 이다. 슬라이드에서만 뜻이 있고 문서(A4·이어보기)에는 규칙이 없어 보통 그림이다.
  const SPLITS = new Set(["1:1", "1:2", "1:3", "2:1", "3:1"]);
  const SLOT = b => b.hasAttribute && (b.hasAttribute("data-slide-panel") || b.hasAttribute("data-slide-bg"));
  // takeSlot 은 묶음 g 의 맨 위 블록 가운데 data-slide-panel·data-slide-bg 가 달린 첫 블록을 그대로, 통째로 떼어 돌려준다(없으면 null):
  // 분할이면 { kind: "panel", block, side, split }, 배경이면 { kind: "bg", block, fill }. 블록을 다시 짜지 않는다 — 통째로 옮기므로
  // 블록 안의 무엇도 잃지 않는다. 블록은 mdoc(slotImage)이 고른 단독 그림 figure(Figure: 캡션이 있으면 캡션의 글·각주 참조 등도 함께)
  // 또는 그림 하나를 감싼 링크 문단(막은 링크면 링크 없이 그림만)이다. 자리·cover·비율은 블록 안 img 의 class·data-split 에서 읽기만 한다.
  // mdoc 이 이미 슬라이드당 하나로 줄여 내지만, 표시가 둘 이상이면 두 번째부터 표시를 떼고 그림을 .fit 으로 둔다(화면 묶음 규칙으로 한 번 더).
  function takeSlot(g) {
    const marked = g.blocks.filter(SLOT);
    for (const b of marked.slice(1)) {
      b.removeAttribute("data-slide-panel");
      b.removeAttribute("data-slide-bg");
      const im = b.querySelector("img");
      if (im) { im.classList.remove("img-left", "img-right", "img-full", "img-fill"); im.removeAttribute("data-split"); im.classList.add("img-fit"); }
    }
    const block = marked[0];
    if (!block) return null;
    block.remove();
    g.blocks = g.blocks.filter(b => b !== block);
    const im = block.querySelector("img");
    if (block.hasAttribute("data-slide-bg")) return { kind: "bg", block, fill: !!im && im.classList.contains("img-fill") };
    const side = im && im.classList.contains("img-left") ? "left" : "right";
    const sp = im && im.getAttribute("data-split");
    const split = SPLITS.has(sp) ? sp : "1:1";
    return { kind: "panel", block, side, split };
  }

  // notePage 는 노트 하나가 붙을 장(묶음 안 순번, 0부터)이다(itda-hyve#518). at·line 은 노트의 자리(groups 의 at, 노트 요소의 data-line),
  // starts[k] 는 묶음의 k 번째 장 본문(.page-body)에서 가장 앞선 data-line(없으면 Infinity)이다. 쪽 나눔기는 쪼갠 조각에도 data-line
  // 을 남기므로(pager.js — 문단·목록·표 뒷조각은 블록 첫 줄, 코드 뒷조각은 그 조각의 첫 줄) 「노트 줄보다 앞에서 시작하는 블록(조각)이
  // 있는 장」 가운데 마지막 장이 노트 바로 앞 내용이 그려진 장이다 — 두 장에 걸친 블록 뒤 노트는 끝 조각의 장. 그런 장이 없으면(노트가
  // 첫 블록보다 앞 — 제목 바로 뒤) 첫 장, data-line 이 없는 노트도 첫 장.
  function notePage(at, line, starts) {
    if (at === "last") return Math.max(0, starts.length - 1);
    if (at === "first" || !(line > 0)) return 0;
    let k = 0;
    starts.forEach((s, i) => { if (s < line) k = i; });
    return k;
  }

  // firstLine 은 쪽 본문에서 가장 앞선 data-line 이다(없으면 Infinity). 머리(.slide-head — 제목 사본)는 본문 밖이라 세지 않는다.
  function firstLine(body) {
    let m = Infinity;
    if (!body) return m;
    for (const x of body.querySelectorAll("[data-line]")) { const v = Number(x.getAttribute("data-line")); if (v > 0 && v < m) m = v; }
    return m;
  }

  // headClone 은 제목의 사본이다(번호 span 포함). id 는 첫 슬라이드에만 둔다(목차 링크가 한 곳을 가리키게).
  // cont 는 넘쳐 여러 장이 된 묶음의 표지 — 없거나 false 면 표지 없음(한 장 묶음), { k, n } 이면 「(계속 k/n)」(영어 「(cont. k/n)」,
  // itda-hyve#482). k 는 그 묶음 안 순번(첫 장이 1 — 첫 장에도 「(계속 1/n)」을 단다), n 은 묶음의 장 수다. 표지 글자는 contLabel 하나에서
  // 만든다. 첫 장 표지는 class 가 slide-seq, 이어진 장(k ≥ 2)만 slide-cont 다 — .slide-cont 는 「이어진 장」 표식으로 쓰인다(pager.js
  // pageBands, itda-hyve present.js 목차 묶기). 첫 장은 id·내용 앵커를 그대로 갖는다.
  function contLabel(k, n) { return (lang() ? "(계속 " : "(cont. ") + k + "/" + n + ")"; }
  // headHeight 는 넘치는 묶음의 머리 높이(--slide-head-h)를 고른다(itda-hyve#482). 재기·나누기는 넘겨받는 순수 함수다(selftest 가 주입해 본다).
  //   plain: 표지 없는 머리 높이. tagged(d): 순번·장 수가 d 자리인 표지를 단 머리 높이 — 「(계속 9…9/9…9)」(k 와 n 을 d 개의 9 로.
  //   숫자 폭이 글꼴마다 달라도 같은 자릿수 안에서 9 를 가장 넓은 쪽으로 친다 — 실제 표지는 k ≤ n 이고 자릿수가 같거나 작다).
  //   count(h): 머리 높이 h 로 나눴을 때의 장 수.
  // plain 으로 나눠 n 장이면, n ≥ 2 이고 tagged(n 의 자릿수) 가 지금 높이보다 클 때만 그 높이로 다시 나눈다. 다시 나눈 장 수의
  // 자릿수가 늘어 표지가 더 높아지면 한 번 더 — 높이가 더 늘지 않을 때까지 하되 다시 나누기는 HEAD_ROUNDS(3)번까지다. 높이는
  // 늘기만 하므로(tagged 는 자릿수에 따라 줄지 않는다) 끝난다. 3번이면 자릿수 1→2→3→4 를 따라간다 — 한 묶음이 그보다 더
  // 불어나는 일은 머리가 한 줄 늘어 생기는 장 수 변화로는 사실상 없다. 상한에 닿으면 마지막 높이를 쓴다(그 높이의 장 수 자릿수가
  // 더 늘었어도 다시 재지 않는다). 다시 나눈 결과가 한 장이 되어도 높이는 그대로다(되돌리면 다시 넘쳐 오간다).
  // 돌려주는 값: { h, n, rounds } — n 은 마지막에 센 장 수(h 로 나눈 것), rounds 는 다시 나눈 횟수.
  const HEAD_ROUNDS = 3;
  // DIGITS_MAX 는 묶음 장 수의 자릿수 상한이다 — paginate 는 블록 처리 반복을 200000 번에서 끊으므로(pager.js) 한 번에 만드는 쪽은
  // 그보다 많지 않다(6 자리). 표지가 이 자릿수로도 줄을 바꾸지 않으면 어떤 장 수로도 바꾸지 않는다.
  const DIGITS_MAX = 6;
  function headHeight(plain, tagged, count) {
    let h = plain, n = count(plain), rounds = 0;
    while (n >= 2 && rounds < HEAD_ROUNDS) {
      const t = tagged(String(n).length);
      if (t <= h) break;
      h = t;
      rounds++;
      n = count(h);
    }
    return { h, n, rounds };
  }

  // ---- 장 배율·장 맞춤(itda-hyve#1116). 슬라이드를 여는 제목의 속성 {scale=0.6~1.5}·{.fit}(mdoc 이 값을 검사해 data-scale·class fit 으로 낸다 —
  // mdoc/slidescale.go). 내용 장(content·single)의 제목에만 뜻이 있다 — 구역 장·제목 슬라이드·제목 없는 장(--- 뒤)·주석 장은 없다.
  //   scale  이 장(과 그 「(계속)」 장)의 본문 배율 — 문서 배율(slides.font-scale)을 대신하는 절대값. 쪽에 --slide-body-scale 로 걸고 base.css 가
  //          본문 글자 토큰에만 곱한다(머리·바닥글·패널·배경 캡션은 문서 배율 그대로).
  //   .fit   본문이 한 장에 다 들어가는 가장 큰 배율(fitBodyScale) — 상한은 그 장의 배율(scale 이 있으면 그것, 없으면 문서 배율), 하한 BODY_MIN.
  //          「다 들어간다」는 마른 나눔이 한 장이고 잘림(paginate 의 overflow — 나눌 수 없는 블록이 빈 장에서도 넘쳐 잘린 채 놓인 수)이 0 인 것이다.
  //          하한에서도 들지 않으면 하한 배율 그대로 기존 처리를 따른다 — 「(계속)」 장이 생기고, 나눌 수 없는 블록은 잘린 채 놓인다.
  //          장 수·잘림은 실제 나눔과 같은 옵션의 마른 나눔(사본)으로 잰다 — 차례로 나타내기의 조각은 모두 보인 채로 잰다(나눔은 늘 그렇다).
  const BODY_MIN = 0.6, BODY_MAX = 1.5, FIT_ROUNDS = 6;
  const SCALE_NUM = /^(?:\d+(?:\.\d+)?|\.\d+)$/;
  // bodyAttrs 는 묶음 g 의 장 속성 { scale(0 이면 없음), fit } 이다. 없거나 뜻이 없는 묶음이면 null.
  function bodyAttrs(g) {
    if (!g.title || (g.kind !== "content" && g.kind !== "single") || !g.title.getAttribute) return null;
    const v = g.title.getAttribute("data-scale") || "";
    const n = SCALE_NUM.test(v) ? Number(v) : NaN;
    const scale = n >= BODY_MIN && n <= BODY_MAX ? n : 0;
    const fit = !!g.title.classList && g.title.classList.contains("fit");
    return scale || fit ? { scale, fit } : null;
  }
  // textSizeOf 는 본문 글자 크기(slides.text-size, itda-hyve#1140)를 CSS 값으로 돌려준다 — 테마의 --slide-text-size 를 대신하고, 배율은 base.css 가
  // 그 위에 곱한다. 대상(잴 때)과 쪽(옮겨진 뒤)에 건다. 10~32 밖·숫자 아님이면 "" — 걸지 않아 테마 값 그대로다
  function textSizeOf(o) {
    const ts = Number(o.textSize);
    return ts >= 10 && ts <= 32 ? ts + "pt" : "";
  }

  // docScale 은 장 맞춤의 상한이 될 문서 배율이다 — build 가 건 값(slides.font-scale), 없으면 쪽에 계산된 --slide-scale(base.css 기본 0.9·테마), 못 읽으면 0.9.
  function docScale(pageEl, scale) {
    if (scale) return Number(scale);
    const cs = getComputedStyle(pageEl);
    const v = Number(String((cs.getPropertyValue && cs.getPropertyValue("--slide-scale")) || "").trim());
    return v > 0 ? v : 0.9;
  }
  // fitBodyScale 은 measure(s)(배율 s 로 나눈 결과 { pages: 장 수, overflow: 잘린 블록 수 })가 「한 장·잘림 0」인 가장 큰 배율을 [lo, hi] 에서
  // 고른다(DOM 없음 — 재기는 넘겨받는다). hi 에서 들면 hi, lo 에서도 안 들면(두 장 이상이거나 잘림) lo, 그 사이는 이분 탐색 FIT_ROUNDS(6)번
  // — 폭 0.9 면 약 0.014 안쪽이다. 돌려주는 값은 드는 쪽(소수 셋째 자리 내림).
  function fitBodyScale(hi, lo, measure) {
    const fits = s => { const r = measure(s); return r.pages <= 1 && r.overflow === 0; };
    lo = Math.min(lo, hi);
    if (fits(hi)) return hi;
    if (!fits(lo)) return lo;
    let a = lo, b = hi;
    for (let i = 0; i < FIT_ROUNDS; i++) {
      const m = (a + b) / 2;
      if (fits(m)) a = m; else b = m;
    }
    return Math.floor(a * 1000) / 1000;
  }

  function headClone(h, cont) {
    const t = document.createElement("div");
    t.className = "slide-title";
    for (const n of h.childNodes) t.appendChild(n.cloneNode(true));
    const first = !cont || cont.k === 1;
    if (h.id && first) t.id = h.id;
    if (h.dataset.line) t.dataset.line = h.dataset.line;
    if (h.dataset.n && first) t.dataset.n = h.dataset.n; // 내용 앵커(itda-hyve#346) — 제목 블록은 첫 슬라이드의 머리로만 그려진다
    if (cont) { const c = document.createElement("span"); c.className = cont.k === 1 ? "slide-seq" : "slide-cont"; c.textContent = contLabel(cont.k, cont.n); t.append(" ", c); }
    return t;
  }

  // headBox 는 내용 장의 머리(.slide-head) 안을 채운다: 머리표(묶음에 있으면) + 제목 사본. 재기(probe)와 장마다 같은 꼴이라 잰 높이가 그린 높이다.
  function headBox(hd, g, cont) {
    hd.replaceChildren(...(g.lead ? [leadCopy(g.lead)] : []), headClone(g.title, cont));
    return hd;
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // rowCaptions 는 가로 배치 문단(mdoc 이 class fit-row 를 단 맨 위 문단, itda-hyve#569)의 그림마다 그 아래 캡션 자리(span.fr-cap)를 단다 — 글은
  // 그림의 title(mdoc 이 글자로 낸 값, textContent 로만 넣는다), 없으면 빈 자리(그림과 캡션이 같은 칸에 짝지어 놓이게). 그림(또는 그림을
  // 감싼 링크) 바로 뒤에 더하기만 하고 블록을 다시 짜지 않는다. base.css 가 문단을 그림 줄·캡션 줄 두 줄의 격자로 놓고, 높이는 pager.js
  // placeFit 이 건다. 캡션이 하나도 없으면 캡션 자리를 달지 않는다.
  function rowCaptions(f) {
    for (const p of f.querySelectorAll(":scope > p.fit-row")) {
      const items = [...p.children].filter(c => c.matches("img.img-fit, a"));
      if (!items.some(c => (c.matches("img") ? c : c.querySelector("img") || {}).title)) continue;
      p.classList.add("fr-has-cap");
      for (const c of items) {
        const im = c.matches("img") ? c : c.querySelector("img");
        c.after(el("span", "fr-cap", (im && im.title) || ""));
      }
    }
  }

  // markFigures 는 쪽을 나누기 전 슬라이드 본문의 그림에 슬라이드 전용 class 를 단다(itda-hyve#550 — base.css 가 .page.slide 안에서만 고른다):
  //   no-cap  캡션(figcaption) 없는 사진 그림(img 하나) — 높이 상한이 본문 높이(캡션 자리 60px 를 남기지 않는다)
  //   fig-fit .fit 그림 하나뿐인 figure — 맨 위 블록이면 쪽 나눔기가 남은 높이를 채운다(pager.js placeFit), 다단 칸·목록 안이면 CSS 만
  // .fit 그림의 width 는 쓰지 않는다(자리를 채우는 것이 뜻이다) — style 글자에서 width 선언만 지우고 그림 여백 변수(--fig-*, itda-markdown#180 —
  // 가로 배치 그림은 img 에 단다)는 남긴다. 쪽 나눔기(pager.js adoptWidths)보다 먼저 불리므로 CSSOM 이 아니라 글자로 고친다 — CSP 가 style
  // 속성을 막는 화면에서는 CSSOM 이 비어 있다. 차트·mermaid 그림(figure.chart·diagram)은 제 규칙 그대로다.
  function markFigures(f) {
    for (const im of f.querySelectorAll("img.img-fit[style]")) {
      const decls = im.getAttribute("style").split(";").filter(d => d.trim());
      const rest = decls.filter(d => !/^\s*width\s*:/i.test(d));
      if (!rest.length) im.removeAttribute("style");
      else if (rest.length !== decls.length) im.setAttribute("style", rest.join(";"));
    }
    for (const fig of f.querySelectorAll("figure")) {
      if (fig.matches(".chart, .diagram")) continue;
      const imgs = fig.querySelectorAll("img");
      if (imgs.length !== 1 || imgs[0].parentElement !== fig) continue;
      if (!fig.querySelector(":scope > figcaption")) fig.classList.add("no-cap");
      if (imgs[0].classList.contains("img-fit")) fig.classList.add("fig-fit");
    }
  }

  // slotBox 는 분할 그림 패널(.slide-panel, itda-hyve#550)·배경(.slide-bg, itda-hyve#569) 하나다. 첫 장은 표시된 블록을 그대로, 넘쳐 생긴 장은 그 블록의
  // 사본(cloneNode, id 없이)을 담는다. 크기·자리는 base.css 가 쪽 class(panel-left·panel-right·split-*·has-bg·bg-fill)로 정한다 — style 을
  // 걸지 않는다.
  function slotBox(p, copy) {
    // 배경 cover 는 상자에도 fill 을 단다 — 테마 CSS 는 @scope (.page) 안이라 쪽 자신의 bg-fill 을 고르지 못하고 형제(.slide-bg.fill ~ …)로 고른다
    const box = el("div", p.kind === "bg" ? "slide-bg" + (p.fill ? " fill" : "") : "slide-panel");
    const blk = copy ? p.block.cloneNode(true) : p.block;
    if (copy) for (const x of [blk, ...blk.querySelectorAll("[id]")]) x.removeAttribute("id");
    box.appendChild(blk);
    return box;
  }

  // titleSlide 는 표지·제목 블록에서 조직·제목·부제·날짜·작성자를 골라 제목 슬라이드를 만든다(구조는 앱이 정한 한 가지).
  // 값은 Go 가 준 문서 정보(o.info — frontmatter 와 테마 defaults)이고, 없으면 표지·제목 블록에서 고른다. 글자로만 넣는다.
  // 원본 표지에 id 가 있으면 새 표지 상자가 그 id 를 갖는다(itda-hyve#979) — 그 id 로 가는 #링크·목차 항목이 표지에 닿는다.
  // 원본 표지는 상자에 옮기지 않으므로 흐름과 함께 버려진다(share.js render 의 flow.remove) — id 는 하나만 남는다.
  // 상자는 쪽(.page)의 자손이라 발표 사본(present.js 의 querySelectorAll("[id]") 지우기)에서는 빠진다.
  function titleSlide(page, src, o) {
    const body = page.querySelector(".page-body");
    const box = el("div", "slide-cover");
    if (src.id) box.id = src.id;
    const info = o.info || {};
    const pick = (sel, key) => { if (info[key]) return info[key]; const x = src.querySelector(sel); return x ? x.textContent.trim() : ""; };
    const org = pick(".cover-org, .title-org", "organization");
    const top = el("div", "sc-top");
    if (o.logo) { const im = document.createElement("img"); im.className = "sc-logo"; im.src = o.logo; im.alt = ""; top.appendChild(im); }
    if (org) top.appendChild(el("div", "sc-org", org));
    const cls = pick(".cover-classification", "classification");
    if (cls) top.appendChild(el("div", "sc-class", cls));
    box.appendChild(top);
    const main = el("div", "sc-main");
    const h = el("h1", "sc-title", pick(".cover-title, .title", "title"));
    if (src.dataset.line) h.dataset.line = src.dataset.line;
    main.appendChild(h);
    const sub = pick(".cover-subtitle, .subtitle", "subtitle");
    if (sub) main.appendChild(el("p", "sc-sub", sub));
    box.appendChild(main);
    const meta = el("div", "sc-meta");
    for (const key of ["author", "date", "doc-no"]) {
      const v = pick('.meta-row[data-key="' + key + '"] dd', key);
      if (v) meta.appendChild(el("span", "sc-" + key, v));
    }
    if (meta.children.length) box.appendChild(meta);
    body.appendChild(box);
  }

  // sectionHead 는 구역 슬라이드의 머리다: 큰 번호 + 제목. 문서가 제목 번호를 쓰지 않으면 구역 차례(1, 2, …)를 번호 자리에 둔다
  // (테마가 그 자리를 꾸민다 — 보고서의 왼쪽 면, 매뉴얼의 "제 n 장"). 바로 뒤의 내용은 아래에.
  // 제목 앞 머리표(lead — takeLeadIn)가 있으면 큰 번호와 제목 사이에 둔다.
  function sectionHead(h, nth, lead) {
    const head = el("div", "slide-section");
    const num = h.querySelector(".header-section-number");
    head.appendChild(el("div", "ss-num" + (num ? "" : " auto"), num ? num.textContent : String(nth)));
    const t = el("h2", "ss-title");
    for (const n of h.childNodes) if (!(n.nodeType === 1 && n.classList.contains("header-section-number"))) t.appendChild(n.cloneNode(true));
    if (h.id) t.id = h.id;
    if (h.dataset.line) t.dataset.line = h.dataset.line;
    if (h.dataset.n) t.dataset.n = h.dataset.n; // 내용 앵커(itda-hyve#346) — 구역 제목은 사본으로만 그려진다
    if (lead) head.appendChild(leadCopy(lead));
    head.appendChild(t);
    return head;
  }

  // steps 는 쪽(슬라이드) 하나의 차례로 나타낼 블록에 data-step 을 단다. 단계 수를 돌려준다.
  // ". . ." 뒤의 블록은 다음 단계에, 차례로 나타낼 목록은 항목마다 한 단계씩. 다단·상자·:::incremental 안은 들어가 본다.
  function steps(body, incAll) {
    let s = 0;
    const walk = (parent, inc) => {
      for (const c of [...parent.children]) {
        if (c.classList.contains("pause")) { s++; continue; }
        if (s > 0) c.dataset.step = String(s);
        const here = c.classList.contains("nonincremental") ? false : inc || c.classList.contains("incremental");
        if (c.matches("ul, ol") && here) {
          for (const li of c.children) { s++; li.dataset.step = String(s); }
          continue;
        }
        if (c.matches(".incremental, .nonincremental, .columns, .column, .box")) walk(c, here);
      }
    };
    walk(body, !!incAll);
    return s;
  }

  // build 는 flow(문서 흐름 HTML 이 든 요소)를 target 안의 슬라이드(.page.slide)로 나눈다.
  // o = { ratio, level, incremental, fontScale(slides.font-scale — 0 이면 기본), textSize(slides.text-size pt — 0 이면 테마 값), logo, org, footer(글자), info, memo, key }.
  // 돌려주는 값: { slides, notes[], noteLines[], overflow, ms, pages[], made, reused }
  // notes[i] 는 슬라이드 i 에 붙은 노트 HTML 이다(없으면 "") — 노트는 원문에서 놓인 자리의 장에 붙는다(notePage, itda-hyve#518). 넘쳐 생긴
  // 「(계속)」 장도 제 노트만 갖고, 노트가 붙지 않은 장은 미리보기 노트 칸·발표 N 칸·공유 보는 화면 모두 「노트 없음」이다.
  // noteLines[i] 는 슬라이드 i 에 붙은 노트 자리의 줄 번호(number[], 원문 차례)다 — 글이 없는 빈 자리도 든다(noteLinesOf).
  // 이어 만들기(itda-hyve#658): o.memo(빈 객체로 시작해 렌더마다 같은 것을 넘긴다)를 주면 지난번 묶음을 기억해 두고, 서명(incr.js sig — 묶음
  // 종류·구역 차례·제목·블록·노트, 위치 속성은 상대값)이 같은 묶음의 장은 다시 만들지 않고 지난번 노드를 그대로 쓴다 — 위치 속성만 차이만큼
  // 밀고(shift) 번호는 아래 number 가 고친다. 노트 HTML 은 이번 묶음의 노트로 다시 만든다 — 노트 안 표의 위치값도 밀려야 하고, 장 배치(slots)는 서명이 같으면
  // 같다. 그대로 쓰는 장은 target 에 넣지 않는다(호출자의 상자에 그대로 있다). pages 가 새 차례의 장 전부이고,
  // 호출자가 그 차례로 상자를 맞춘다(incr.js place). 판 키(boardKey — 비율·단계·차례로 나타내기·글자 배율·로고·바닥 글·정보·문서 언어·o.key)가
  // 지난번과 다르면 기억을 비우고 모두 다시 만든다. 그림이 덜 읽혔거나 깨진 채 만든 묶음은 기억하되 그대로 쓰지 않는다(다음에 다시 만든다).
  // o.memo 가 없으면 이전과 같다 — 모든 장을 target 에 넣는다(공유 보는 화면·출력·내보내기).
  function build(flow, target, o) {
    const t0 = performance.now();
    const [w, h] = SIZE[o.ratio] || SIZE["16:9"];
    target.classList.add("slides", o.ratio === "4:3" ? "r43" : "r169");
    target.style.setProperty("--page-w", w + "px");
    target.style.setProperty("--page-h", h + "px");
    // 글자 배율(slides.font-scale, itda-hyve#430) — 쪽을 나누기 전에 걸어 잰 크기와 그린 크기가 같다. 쪽마다도 건다(쪽은 target 밖
    // 보기 영역·발표 사본·출력으로 옮겨진다). 없거나 범위 밖이면 걸지 않는다 — base.css 의 기본(--slide-scale 0.9)
    const fs = Number(o.fontScale);
    const scale = fs >= 0.6 && fs <= 1.5 ? String(fs) : "";
    if (scale) target.style.setProperty("--slide-scale", scale);
    const text = textSizeOf(o);
    if (text) target.style.setProperty("--slide-text-size", text);
    const gs = groups(flow, o.level || 0);
    const memo = o.memo || null;
    const I = memo && window.ItdaIncr;
    let old = null;
    if (I) {
      const key = boardKey(o);
      if (memo.key === key && memo.units) old = indexUnits(memo.units);
      else { I.clear(memo); memo.key = key; }
    }
    const notes = [], noteLines = [], pages = [], units = [];
    let overflow = 0, sections = 0, made = 0, reused = 0;
    for (const g of gs) {
      const nth = g.kind === "section" ? ++sections : 0;
      let u = null, sg = "", b = null;
      if (I) {
        b = I.base(groupEls(g));
        sg = groupSig(I, g, nth, b);
        u = old && takeUnit(old, sg);
      }
      if (u) {
        for (const pg of u.pages) I.shift(pg, b.line - u.base.line, b.n - u.base.n);
        u.base = b;
        u.notes = u.slots.map(s => noteHTML(s.map(i => g.notes[i].el)));
        reused += u.pages.length;
      } else {
        u = makeGroup(g, nth, target, o, scale);
        u.sig = sg;
        u.base = b;
        made += u.pages.length;
      }
      units.push(u);
      pages.push(...u.pages);
      notes.push(...u.notes);
      noteLines.push(...noteLinesOf(u.pages, u.slots, g.notes)); // 그대로 쓰는 장도 민 뒤(shift)의 줄로 매번 읽는다
      overflow += u.overflow;
    }
    number(pages);
    if (I) memo.units = units; // 이번 차례의 묶음만 — 쓰지 않은 옛 묶음의 장은 놓는다
    return { slides: pages.length, notes, noteLines, overflow, ms: Math.round(performance.now() - t0), pages, made, reused };
  }

  // boardKey 는 장 모양을 정하는 build 옵션 전부다(묶음 서명 밖의 값). o.key 는 호출자가 더하는 값(테마·용지 같은 화면 쪽 조건)이다.
  function boardKey(o) {
    return JSON.stringify([o.ratio, o.level || 0, !!o.incremental, o.fontScale || 0, o.textSize || 0, o.logo || "", o.footer || "", o.info || null,
      document.documentElement.lang || "", o.key || ""]);
  }
  // pageEls 는 묶음의 장 안에 놓이는 원본 요소다(없는 것은 빈 값). groupEls 는 장을 만들 때 읽는 원본 요소 전부 — 맨 위 노트까지다(서명과 위치 기준).
  function pageEls(g) { return [g.src, g.title, g.lead, g.panel && g.panel.block, g.bg && g.bg.block, ...g.blocks]; }
  function groupEls(g) { return [...pageEls(g), ...g.notes.map(n => n.el)]; }
  // groupSig 는 묶음의 서명이다 — 종류, 구역 차례(구역 장은 번호 자리에 차례를 쓸 수 있다), 원본 요소, 노트가 붙는 법(at).
  function groupSig(I, g, nth, b) {
    const parts = [g.kind, nth, "t", g.src || "", g.title || "", "l", g.lead || "", "p", g.panel ? g.panel.block : "", "b", g.bg ? g.bg.block : "", "k", ...g.blocks, "n"];
    for (const n of g.notes) parts.push(n.at, n.el);
    return I.sig(parts, b);
  }
  // indexUnits·takeUnit — 서명마다 지난번 묶음을 차례로 둔다(같은 서명이 둘이면 앞의 것부터 쓴다). 그림이 덜 읽혔거나 깨진 채 만든 묶음은 넣지 않는다.
  function indexUnits(units) {
    const m = new Map();
    for (const u of units) {
      if (!u.ok || !u.sig) continue;
      if (!m.has(u.sig)) m.set(u.sig, []);
      m.get(u.sig).push(u);
    }
    return m;
  }
  function takeUnit(m, sg) {
    const q = m.get(sg);
    return q && q.length ? q.shift() : null;
  }

  // makeGroup 은 묶음 하나의 장을 만들어 target 끝에 넣고, 장마다 한 번만 하는 꾸밈(decorate)까지 한다. 번호는 number 가 단다.
  // 돌려주는 값: { pages, notes(장마다 노트 HTML), slots(장마다 붙은 노트의 g.notes 번호), overflow, ok(만들 때 장 안 그림이 모두 읽혔고 깨지지 않았는가) }
  function makeGroup(g, nth, target, o, scale) {
    let overflow = 0;
    // 장 안에 남는 노트 자리(목록·인용·다단 안의 것)의 줄은 data-slot-line 으로 옮긴다 — 장의 data-line 은 보이는 블록에만 둔다. 보이지 않는 자리에
    // 두면 원문 줄로 장 안의 요소를 찾는 쪽(호스트 앱의 커서 따라가기, 여기 firstLine)이 높이 없는 그 자리를 고른다. noteLinesOf 가 읽고 incr.js 가 민다.
    for (const b of pageEls(g)) if (b) for (const x of b.querySelectorAll(".notes[data-line]")) {
      x.setAttribute("data-slot-line", x.getAttribute("data-line"));
      x.removeAttribute("data-line");
    }
    const sub = document.createElement("div");
    target.appendChild(sub);
    if (g.kind === "title") {
      const r = window.ItdaPager.paginate(document.createElement("div"), sub, { pageClass: "slide k-title" });
      overflow += r.overflow;
      titleSlide(sub.querySelector(".page"), g.src, o);
    } else {
      const f = document.createElement("div");
      f.className = "page-body doc-flow";
      // 구역 슬라이드는 제목을 본문 첫 블록으로 넣는다(뒤의 내용과 함께 나뉜다). 내용 슬라이드의 제목은 머리 자리(slide-head)에.
      if (g.kind === "section") f.appendChild(sectionHead(g.title, nth, g.lead));
      for (const b of g.blocks) f.appendChild(b);
      // 하나만 있는 슬라이드의 그 블록은 크게 — 쪽을 나누기 전에 붙여야 잰 크기와 그린 크기가 같다(뒤에 붙였더니 표가 넘쳐 잘렸다)
      if (g.kind === "single") for (const b of g.blocks) if (!b.matches(".pause")) b.classList.add("slide-only");
      markFigures(f);
      rowCaptions(f);
      sub.appendChild(f);
      // 분할 그림이 있는 묶음(itda-hyve#550)은 쪽 class 로 글 영역을 반대쪽으로 좁힌다(base.css has-panel·panel-*·split-*) — 쪽을 나누기 전에
      // 걸어야 글 영역 폭으로 잰다(머리 높이 재기 probe 도 같은 class). 패널 자체는 나눈 뒤 장마다 붙인다(넘친 장도 반복).
      const cls = "slide k-" + g.kind + (g.title && g.kind !== "section" ? " has-head" : "") +
        (g.panel ? " has-panel panel-" + g.panel.side + " split-" + g.panel.split.replace(":", "-") : "") +
        (g.bg ? " has-bg " + (g.bg.fill ? "bg-fill" : "bg-contain") + (g.bg.block.querySelector("figcaption") ? " bg-cap" : "") : "");
      // bg-cap: 캡션(figcaption)이 있는 배경 장 — base.css 가 본문 아래 끝을 캡션 위로 올린다(itda-markdown#128). 쪽 class 라 나누기 전에 걸려
      // 나눔(pager.js 가 .page-body 높이를 잰다)이 줄어든 본문 높이로 「(계속)」을 정한다
      // 머리(제목) 높이를 재어 본문 위치를 정한다 — 두 줄 제목도 본문을 가리지 않게.
      // 넘쳐 여러 장이 된 묶음의 머리에는(첫 장 포함) 「(계속 k/n)」 표지가 붙어 긴 제목은 한 줄 더 내려갈 수 있다(itda-hyve#482). 묶음의 쪽마다 같은 높이를 써야
      // 나눌 때 잰 본문 높이와 그린 높이가 같으므로, 표지가 실제로 줄을 바꾸는 묶음만 첫 장 포함 전체를 표지 단 높이로 나눈다.
      // 화면에 들어가는 블록은 늘 원본 f 이고 원본은 한 번만 나눈다 — 장 수를 미리 알아야 할 때는 사본(f.cloneNode)으로 센다.
      //   1. plain(표지 없는 머리)과 tagged(DIGITS_MAX 자리 표지)를 잰다. tagged ≤ plain 이면 어떤 장 수의 표지도 줄을 바꾸지
      //      않는다(표지 높이는 자릿수가 늘수록 줄지 않는다) — plain 으로 원본을 한 번 나눈다. 이전과 같은 길이다.
      //   2. 표지가 줄을 바꿀 수 있는 제목이면 headHeight 가 사본으로 장 수를 세며 실제 장 수의 자릿수 표지로 높이를 고른다.
      //      그 높이로 원본을 한 번 나눈다. 한 장이거나 실제 표지가 줄을 바꾸지 않으면 plain 이 남아 나눈 결과는 이전과 같다
      //      — 다만 사본 나눔이 한 번 더 든다(넘치지 않는 장도 이런 제목이면 한 쪽짜리 사본 나눔 한 번).
      //   3. 장 배율·장 맞춤(bodyAttrs — itda-hyve#1116): 본문 배율을 sub 에 --slide-body-scale 로 건 뒤 나눈다(머리 높이와 무관하다). .fit 이면
      //      plain 높이의 마른 나눔으로 한 장·잘림 0 이 되는 배율을 고르고(fitBodyScale), 하한에서도 넘쳐 「(계속)」 표지가 붙으면 위 2 가 그 배율로 다시 센다.
      let headH = 0, bodyScale = 0;
      const ba = bodyAttrs(g);
      if (g.title && g.kind !== "section") {
        const probe = document.createElement("div");
        probe.className = "page " + cls;
        const hd = headBox(probe.appendChild(el("div", "slide-head")), g, false);
        sub.appendChild(probe);
        const plainH = Math.ceil(hd.getBoundingClientRect().height);
        const tagCache = {};
        const tagged = d => {
          if (!(d in tagCache)) {
            const nines = "9".repeat(d);
            headBox(hd, g, { k: nines, n: nines });
            tagCache[d] = Math.ceil(hd.getBoundingClientRect().height);
          }
          return tagCache[d];
        };
        headH = plainH;
        sub.style.setProperty("--slide-head-h", plainH + "px");
        f.remove();
        // measure 는 머리 높이 h·본문 배율 s(0 이면 걸지 않음)로 사본을 나눈 결과 { pages: 장 수, overflow: 잘린 블록 수 } 다.
        // 장 맞춤(fitBodyScale)은 둘 다 보고, 머리 높이(headHeight)는 장 수만 본다(표지 자릿수는 장 수로 정해진다).
        const measure = (h, s) => {
          const dry = document.createElement("div");
          dry.style.setProperty("--slide-head-h", h + "px");
          if (s) dry.style.setProperty("--slide-body-scale", String(s));
          target.appendChild(dry);
          const r = window.ItdaPager.paginate(f.cloneNode(true), dry, { pageClass: cls, fitFill: true }); // 실제 나눔과 같은 옵션(.fit 높이 채우기)
          const pages = dry.querySelectorAll(":scope > .page").length;
          dry.remove();
          return { pages, overflow: (r && r.overflow) || 0 };
        };
        if (ba) {
          bodyScale = ba.scale;
          if (ba.fit) {
            const hi = ba.scale || docScale(probe, scale);
            const s = fitBodyScale(hi, BODY_MIN, x => measure(plainH, x));
            bodyScale = s === hi && !ba.scale ? 0 : s; // 문서 배율 그대로 한 장이면 걸지 않는다
          }
          if (bodyScale) sub.style.setProperty("--slide-body-scale", String(bodyScale));
        }
        if (tagged(DIGITS_MAX) > plainH) {
          headH = headHeight(plainH, tagged, h => measure(h, bodyScale).pages).h;
          sub.style.setProperty("--slide-head-h", headH + "px");
        }
        probe.remove();
      }
      f.remove();
      const r = window.ItdaPager.paginate(f, sub, { pageClass: cls, fitFill: true });
      overflow += r.overflow;
      const pgs = [...sub.querySelectorAll(":scope > .page")];
      pgs.forEach((pg, i) => {
        if (g.title && g.kind !== "section") {
          const hd = headBox(el("div", "slide-head"), g, pgs.length > 1 && { k: i + 1, n: pgs.length });
          // 높이는 단추와 장 번호를 함께 재고, 이어지는 장의 제목 사본에서는 단추를 뗀다.
          if (i > 0) for (const b of hd.querySelectorAll("button.itda-section-ask")) b.remove();
          pg.insertBefore(hd, pg.firstChild);
        }
        if (g.panel) pg.appendChild(slotBox(g.panel, i > 0));
        if (g.bg) pg.insertBefore(slotBox(g.bg, i > 0), pg.firstChild); // 배경은 쪽의 첫 자식 — 머리·본문·바닥이 그 위에 그려진다
      });
    }
    const pages = [...sub.querySelectorAll(":scope > .page")];
    const starts = pages.map(pg => firstLine(pg.querySelector(".page-body")));
    const slots = pages.map(() => []);
    g.notes.forEach((n, i) => slots[notePage(n.at, Number(n.el.getAttribute("data-line")), starts)].push(i));
    const notes = [];
    let ok = true;
    for (const [j, pg] of pages.entries()) {
      // 잴 때 임시 상자(sub)에 걸린 값(그림 최대 높이·제목 높이)을 쪽으로 옮긴다 — sub 를 지우면 사라져 차트가 커지고 잘렸다
      for (const k of ["--img-max-h", "--slide-head-h", "--slide-body-scale"]) { const v = sub.style.getPropertyValue(k); if (v) pg.style.setProperty(k, v); }
      if (scale) pg.style.setProperty("--slide-scale", scale);
      const text = textSizeOf(o);
      if (text) pg.style.setProperty("--slide-text-size", text);
      pg.dataset.kind = g.kind;
      notes.push(noteHTML(slots[j].map(i => g.notes[i].el)));
      for (const im of pg.querySelectorAll("img")) if (!im.complete || !im.naturalWidth) ok = false;
      target.insertBefore(pg, sub);
      decorate(pg, o);
      // 패널·.fit 그림의 상자를 그림 크기로 줄인다(itda-markdown#97 — 테두리가 빈 띠가 아니라 그림에 붙게). 패널·fit-sized 높이가 다 정해진 뒤라 여기서
      window.ItdaPager.fitImages(pg);
    }
    sub.remove();
    return { pages, notes, slots, overflow, ok };
  }

  // decorate 는 장마다 한 번만 하는 꾸밈이다: 단계, 장식 자리(테마가 CSS 로 칠한다), 종류 클래스를 안쪽 요소에도(테마 CSS 는 .page 자신을
  // 고르지 못한다), 바닥(로고·조직 — 번호 자리는 number 가 채운다). 장의 내용과 판 키(boardKey)로만 정해지므로 그대로 쓰는 장에는 다시 하지 않는다.
  function decorate(pg, o) {
    const kind = pg.dataset.kind;
    const body = pg.querySelector(".page-body");
    pg.dataset.steps = String(kind === "title" ? 0 : steps(body, o.incremental));
    // 맨 구역 장(bare — 테마가 장식 면 위에 큰 제목을 놓는다)은 배경 그림 장이 아닐 때만. 배경 장에는 장식이 없어(아래) 그 모양을 쓰지 않는다(itda-hyve#569)
    const hasBg = !!pg.querySelector(":scope > .slide-bg");
    if (kind === "section" && body.children.length === 1 && !hasBg) { body.classList.add("bare"); pg.classList.add("bare"); }
    for (const x of [pg.querySelector(".page-header"), pg.querySelector(".page-footer")]) if (x) x.remove();
    // 배경 그림 장(itda-hyve#569)에는 장식을 넣지 않는다 — 넓게 칠하는 장식이 그림을 가리고, DOM 에 두면 테마의 형제 선택자
    // (.slide-deco.k-section ~ .page-body 들여쓰기 등)가 보이지 않는 장식 폭만큼 본문을 민다. 종류 class(k-*)는 그대로 단다.
    if (!hasBg)
      pg.insertBefore(el("div", "slide-deco k-" + kind + (pg.classList.contains("bare") ? " bare" : "")), pg.firstChild);
    body.classList.add("k-" + kind);
    const head = pg.querySelector(".slide-head");
    if (head) head.classList.add("k-" + kind);
    if (kind !== "title") {
      const foot = el("div", "slide-foot k-" + kind);
      const left = el("div", "sf-left");
      if (o.logo) { const im = document.createElement("img"); im.className = "sf-logo"; im.src = o.logo; im.alt = ""; left.appendChild(im); }
      if (o.footer) left.appendChild(el("span", "sf-text", o.footer));
      foot.appendChild(left);
      foot.appendChild(el("div", "sf-num"));
      pg.appendChild(foot);
    }
  }

  // number 는 매번 하는 꾸밈이다: 장 번호(data-slide·data-page)와 바닥 번호(「i / 전체」). 값이 바뀐 장만 쓴다.
  function number(pages) {
    const total = pages.length;
    pages.forEach((pg, i) => {
      const s = String(i + 1);
      if (pg.dataset.slide !== s) pg.dataset.slide = s;
      if (pg.dataset.page !== s) pg.dataset.page = s;
      const num = pg.querySelector(":scope > .slide-foot > .sf-num");
      const t = s + " / " + total;
      if (num && num.textContent !== t) num.textContent = t;
    });
  }

  // noteHTML 은 한 장에 붙은 노트 요소들의 HTML 이다(원문 차례로 잇는다) — 빈 노트(공유가 「노트 함께 보이기」 꺼짐에서 남긴 빈 자리 — mdoc transform.go
  // notes, 안에 빈 노트 자리만 든 것 — emptyNote)는 「노트 없음」 으로 친다. 노트가 하나도 없거나 모두 비면 "".
  function noteHTML(els) {
    return els.filter(n => !emptyNote(n)).map(n => n.innerHTML).join("\n");
  }
  // emptyNote 는 노트 n 안에 보일 것이 없는지다. 안에 든 빈 노트 자리(발표자 노트의 자리)와 그것만 감싼 목록·인용·상자는 보일 것이 아니다.
  function emptyNote(n) {
    if (n.querySelector(".notes")) {
      n = n.cloneNode(true);
      for (const x of [...n.querySelectorAll(".notes")]) {
        for (let e = x; e && e !== n && e.innerHTML.trim() === "";) { const p = e.parentNode; e.remove(); e = p; }
      }
    }
    return n.innerHTML.trim() === "";
  }

  // noteLinesOf 는 묶음 하나의 장마다 붙은 노트 자리(.notes)의 줄(mdoc 이 단 data-line) 목록이다(줄 차례). 맨 위 노트는 붙은 장(slots — notePage)에,
  // 목록·인용·다단·각주 안의 노트는 장 안에 그 요소로 남아 있으므로(줄은 data-slot-line — makeGroup) 그려진 장에 넣는다. 노트 안에 든 노트 자리도 바깥
  // 노트의 장에 넣는다. 같은 줄은 묶음에서 한 번만 센다 — 넘친 장마다 되풀이되는 사본(머리표 leadCopy·패널 slotBox)은 첫 장의 것이다. 줄이 없는 노트
  // 자리는 넣지 않는다.
  function noteLinesOf(pages, slots, notes) {
    const seen = new Set();
    return pages.map((pg, j) => {
      const at = [...pg.querySelectorAll(".notes[data-slot-line]")].map(x => x.getAttribute("data-slot-line")), lines = [];
      for (const i of slots[j]) at.push(...[notes[i].el, ...notes[i].el.querySelectorAll(".notes")].map(x => x.getAttribute("data-line")));
      for (const a of at) {
        const v = Number(a);
        if (v > 0 && !seen.has(v)) { seen.add(v); lines.push(v); }
      }
      return lines.sort((a, b) => a - b);
    });
  }

  // ---- 노트 칸(itda-hyve#344) — 호스트 앱의 슬라이드 미리보기와 공유 보는 화면(share.js)이 함께 쓴다.
  // 노트 칸(aside.slide-note)은 슬라이드(.page) 밖이라 슬라이드 수·발표 사본·쪽 넘김(.page 만 센다)에 섞이지 않는다. 두 화면 모두 칸을 transform 이
  // 걸린 #pages 의 형제 상자(#notes)에 둔다 — WebKit 은 transform 요소 안에 합성 층 자손(굴러가는 칸)이 있으면 조상 전체를 비트맵으로 늘려 글자가 흐려진다(itda-hyve#752).

  // noteBody 는 노트 글 하나의 상자(.sn-body)다 — 발표자 노트와 슬라이드 노트가 같은 서식을 받는다.
  const noteBody = html => {
    const body = el("div", "sn-body");
    body.innerHTML = html; // mdoc 이 만든 HTML(스크립트 없음, CSP 가 2차로 막는다) — 발표 N 칸과 같은 글
    for (const x of body.querySelectorAll("[id]")) x.removeAttribute("id"); // 목차·링크가 노트 칸을 가리키지 않게(발표 사본과 같다)
    return body;
  };

  // placeNotes 는 box(#pages) 안의 슬라이드마다 노트 칸을 만들어 o.into(#notes)에 붙인다. o = { notes[](build 의 값), speaker[](장마다 발표자 노트 HTML — 없어도
  // 된다), on(붙일지), into(칸을 넣을 상자 — 없으면 칸을 쪽 바로 뒤 형제로), grip(오른쪽 배치에서 끌어 너비를 바꾸는 손잡이 .sn-grip 을 칸 왼쪽에 둘지) }.
  // on 이 거짓이면 지우기만 한다. 칸 안의 차례: 발표자 노트 구역(.sn-speaker — 이름표 .sn-speaker-label 과 글 .sn-body), 그 아래 슬라이드 노트(칸 바로 아래
  // .sn-body). 있는 것만 넣는다 — 슬라이드 노트만 있으면 칸 바로 아래 .sn-body 하나다. 구역의 모양은 base.css 다. 공유 보는 화면(share.js)은 speaker 를 넘기지 않는다.
  // 둘 다 없는 슬라이드는 넘쳐 생긴 「(계속)」 장이든 아니든 「노트 없음」(오른쪽 배치에서만 보이고 아래 배치에서는 접힌다, itda-hyve#518). 오른쪽 배치에서
  // 노트 있는 장 바로 뒤의 빈 「(계속)」 장 칸은 layoutNotes 가 숨기고 앞 칸을 늘인다(noteSpans, itda-hyve#1102).
  function placeNotes(box, o) {
    for (const x of (o.into || box).querySelectorAll(":scope > .slide-note")) x.remove();
    if (!o.on) return;
    box.querySelectorAll(":scope > .page").forEach((pg, i) => {
      const n = el("aside", "slide-note");
      n.dataset.slide = String(i + 1);
      if (o.grip) {
        const g = n.appendChild(el("div", "sn-grip"));
        g.title = "끌어 노트 칸 너비 바꾸기 — 두 번 누르면 기본 너비";
      }
      const html = o.notes[i] || "", speaker = (o.speaker && o.speaker[i]) || "";
      if (!html && !speaker) { n.classList.add("sn-empty"); n.appendChild(el("p", "sn-none", "노트 없음")); }
      if (speaker) {
        const s = n.appendChild(el("div", "sn-speaker"));
        s.appendChild(el("div", "sn-speaker-label", "발표자 노트"));
        s.appendChild(noteBody(speaker));
      }
      if (html) n.appendChild(noteBody(html));
      if (o.into) o.into.appendChild(n); else pg.after(n);
    });
  }

  const NOTE_BELOW_GAP = 10; // 아래 배치에서 쪽과 칸 사이(화면 px)

  // notePlacement 는 칸의 화면 픽셀 자리를 계산한다(DOM 없음). rects 는 쪽마다 { left, top, right, bottom, width, height, hidden }(transform 이 반영된 화면 좌표),
  // box 는 칸 좌표의 원점(.pages-box 의 rect), o = { layout: "right"|"below", noteW, gap }. 돌려주는 값은 쪽마다 { hidden: true } 또는
  // { hidden: false, left, top, width, height } — 아래 배치의 height 는 null(내용을 따른다).
  function notePlacement(rects, box, o) {
    return rects.map(r => {
      if (r.hidden) return { hidden: true };
      if (o.layout === "right") return { hidden: false, left: Math.round(r.right - box.left + o.gap), top: Math.round(r.top - box.top), width: o.noteW, height: Math.round(r.height) };
      return { hidden: false, left: Math.round(r.left - box.left), top: Math.round(r.bottom - box.top + NOTE_BELOW_GAP), width: Math.round(r.width), height: null };
    });
  }
  // noteSpans 는 오른쪽 배치에서 칸마다 몇 번째 쪽 아래끝까지 늘어나는지 고른다(DOM 없음, itda-hyve#1102). marks 는 쪽 차례로 쪽마다 { hidden(숨은 쪽), empty(노트 없는 칸
  // .sn-empty), cont(넘쳐 이어진 장 — 머리에 .slide-cont) }. 돌려주는 값 ends[i] 는 칸 i 가 덮는 마지막 쪽의 순번(늘지 않으면 i), 앞 칸에 흡수돼 숨길 칸이면 -1 이다.
  // 노트 있는 칸은 바로 뒤따르는 「노트 없음이면서 이어진 장」 들을 흡수한다 — 다음 노트 있는 칸·이어진 장이 아닌 쪽(다음 묶음)·숨은 쪽에서 멈춘다. 노트 없는 칸은
  // 앞에 덮어 줄 노트 있는 칸이 없으면 제자리에 서고(「노트 없음」) 뒤의 빈 칸을 흡수하지 않는다 — 빈 칸이 빈 칸을 덮지 않는다. 노트를 어느 장에 붙이는지(notePage)는 건드리지 않는다.
  function noteSpans(marks) {
    const ends = marks.map((_, i) => i);
    let owner = -1;
    marks.forEach((m, i) => {
      if (m.hidden) owner = -1;
      else if (!m.empty) owner = i;
      else if (m.cont && owner >= 0) { ends[i] = -1; ends[owner] = i; }
      else owner = -1;
    });
    return ends;
  }
  // noteAfter 는 아래 배치에서 칸 높이 h(화면 px)만큼 다음 쪽을 밀 여백이다 — 쪽은 transform 안이라 배치 px(1/zoom)로 돌려준다.
  function noteAfter(h, zoom) { return (h + NOTE_BELOW_GAP) / zoom; }

  // layoutNotes 는 notes(#notes) 의 칸을 pages(#pages) 의 쪽에 맞춰 놓는다. o = { layout: "off"|"right"|"below", zoom, noteW, gap, showEmpty }. showEmpty 가 참이면
  // 아래 배치에서도 「노트 없음」 칸(.sn-empty)을 접지 않는다 — 호스트 앱이 그 칸에 새 노트를 여는 단추를 둔다(itda-hyve#781). 공유 보는 화면은 넘기지 않아 접힌다. 호출자가 #pages 의 transform·너비를 정한
  // 뒤에 부르고, 쪽을 미는 여백이 #pages 높이에 들어가므로 바깥 상자 높이는 그 뒤에 잰다. 쪽의 여백은 인라인 margin 대신 --sn-after 로 건다 —
  // 발표 덱·축소본이 쪽을 복제해도 #pages.notes-below 규칙(화면 전용 CSS)이 닿지 않아 복제본과 인쇄에는 여백이 없다. 쓰기는 값이 다를 때만 한다.
  function layoutNotes(pages, notes, o) {
    const put = (el, k, v) => { if (el.style[k] !== v) el.style[k] = v; };
    const after = (pg, v) => { if (pg.style.getPropertyValue("--sn-after") !== v) { if (v) pg.style.setProperty("--sn-after", v); else pg.style.removeProperty("--sn-after"); } };
    const px = v => Math.round(v * 1000) / 1000 + "px";
    const list = [...pages.querySelectorAll(":scope > .page")], right = o.layout === "right", below = o.layout === "below";
    put(pages, "paddingRight", right ? px((o.noteW + o.gap) / o.zoom) : ""); // 쪽+칸 묶음이 가운데 오게
    if (!below) for (const pg of list) after(pg, "");
    if (!right && !below) return;
    const kids = [...notes.children];
    const pageOf = n => list[Number(n.dataset.slide) - 1];
    // 오른쪽 배치: 노트 있는 칸이 뒤따르는 빈 「(계속)」 장 칸을 흡수해 그 장 아래끝까지 늘어난다(noteSpans, itda-hyve#1102). 흡수된 칸은 숨긴다 — 칸마다 매번
    // 다시 고르므로 배치를 바꾸거나 칸을 다시 만들면 제자리로 돌아온다. 칸은 쪽 차례(placeNotes)이고, 쪽 번호가 이어지지 않으면(쪽 없는 칸) 끊는다.
    const ends = right ? noteSpans(kids.map((n, i) => {
      const pg = pageOf(n);
      return { hidden: !pg || pg.offsetParent === null || (i > 0 && Number(n.dataset.slide) !== Number(kids[i - 1].dataset.slide) + 1),
        empty: n.classList.contains("sn-empty"), cont: !!(pg && pg.querySelector(".slide-head .slide-cont")) };
    })) : null;
    const endOf = new Map();
    // 아래 배치: 너비 먼저 → 높이 재기 → 여백 걸기 → 위치. 칸 높이는 위치와 무관해 한 번으로 끝난다.
    const shown = kids.filter((n, i) => {
      if (ends && ends[i] > i) endOf.set(n, pageOf(kids[ends[i]]));
      const pg = pageOf(n), hide = !pg || pg.offsetParent === null || (ends && ends[i] < 0) || (below && !o.showEmpty && n.classList.contains("sn-empty"));
      n.hidden = hide;
      if (hide) { delete n.snH; if (pg) after(pg, ""); }
      else if (below) { put(n, "width", px(Math.round(pg.getBoundingClientRect().width))); put(n, "height", ""); }
      return !hide;
    });
    if (below) {
      const hs = shown.map(n => n.offsetHeight);
      shown.forEach((n, i) => { n.snH = hs[i]; after(pageOf(n), px(noteAfter(hs[i], o.zoom))); });
    } else for (const n of shown) delete n.snH;
    const b = notes.parentElement.getBoundingClientRect();
    const spots = notePlacement(shown.map(n => {
      const r = pageOf(n).getBoundingClientRect(), end = endOf.get(n);
      if (!end) return r;
      const bottom = end.getBoundingClientRect().bottom; // 흡수한 마지막 장의 아래끝까지(사이 간격 포함)
      return { left: r.left, top: r.top, right: r.right, bottom, width: r.width, height: bottom - r.top };
    }), b, o);
    shown.forEach((n, i) => {
      const s = spots[i];
      put(n, "left", px(s.left)); put(n, "top", px(s.top)); put(n, "width", px(s.width));
      put(n, "height", s.height === null ? "" : px(s.height));
    });
  }

  // watchNotes 는 아래 배치의 칸 높이가 layoutNotes 가 잰 값과 달라지면(노트 안 그림이 늦게 왔을 때) relayout 을 부르는 감시를 만든다. 돌려주는 함수를
  // 칸을 다시 만들 때마다 부른다. relayout 이 layoutNotes 를 다시 부르면 잰 값이 같아져 되돌이가 없다.
  function watchNotes(notes, relayout) {
    if (typeof ResizeObserver === "undefined") return () => {};
    const ro = new ResizeObserver(() => {
      for (const n of notes.children) if (n.snH !== undefined && n.offsetHeight !== n.snH) { relayout(); return; }
    });
    return () => { ro.disconnect(); for (const n of notes.children) ro.observe(n); };
  }

  // 노트 글자 크기 단계(px — Go 의 noteFontSizes 와 같다). 미리보기 노트 칸·발표 N 칸·공유 보는 화면이 함께 쓴다.
  // itda-hyve#541 에서 28~64 를 더했다(최대 24→64 — 강의장에서 청중과 함께 읽는다).
  const NOTE_FONTS = [12, 13, 14, 16, 18, 20, 22, 24, 28, 32, 36, 40, 48, 56, 64];
  // noteFontStep 은 지금 크기 cur(px — 단계 밖의 기본값 17 도 된다)에서 dir(1 크게, -1 작게) 쪽 다음 단계다. 끝이면 그대로.
  function noteFontStep(cur, dir) {
    if (dir > 0) return NOTE_FONTS.find(x => x > cur) || cur;
    const below = NOTE_FONTS.filter(x => x < cur);
    return below.length ? below[below.length - 1] : cur;
  }

  // 정식 이름은 window.ItdaSlides 다. window.HyveSlides 는 옛 이름(호환용 별칭) — 같은 객체를 한 번에 대입한다.
  window.ItdaSlides = window.HyveSlides = { build, groups, notePage, headHeight, fitBodyScale, SIZE, placeNotes, notePlacement, noteSpans, noteAfter, layoutNotes, watchNotes, noteHTML, NOTE_FONTS, noteFontStep };
})();
