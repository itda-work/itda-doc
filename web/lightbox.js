// 라이트박스(크게 보기 — itda-markdown#174, 원본은 데스크톱 itda-hyve 의 같은 이름 파일: itda-hyve#556 발표 → itda-hyve#787 공용) — 쪽 안 이미지·표·그림(차트·다이어그램 SVG)의
// 복제본을 어두운 바탕 위 창의 90% 안에 크게 보인다. 발표(present.js — root=#present, 쪽 카드는 지금 슬라이드)와 공유 보기·웹 뷰어의 그림 크게 보기
// (share.js figTips — root=document.body, 쪽 카드는 대상이 든 .page, itda-markdown#121)가 같은 코드를 쓴다(데스크톱 문서 창 미리보기도 자기 사본으로 같다).
// 이 모듈은 그리기·크기 규칙·닫힘 페이드·스크롤 막대 판정만 갖는다 — 무엇을 눌러 여는지, 열린 동안의 키·누르기(닫기만)는 부른 쪽이 정한다.
// 모양은 창 틀 CSS 의 .lb·.lb-* 이고(기본판은 web/viewer/viewer.css — 자기 창 틀 CSS 를 내는 호스트는 자기 것), 열린 동안 root 에 .lb-on 을 붙인다.
// 이 파일은 itda-markdown 이 내는 기본판이다 — 같은 자리(_/lightbox.js)를 스스로 내는 호스트는 자기 파일을 쓴다.
//
// ItdaLightbox.create(root, opts) 는 root 안에 .lb 요소를 만들고 { el, open(hit), close(), kind(), zoom(), relayout(), hit(), onScrollbar(e) } 를 돌려준다.
//   opts = { scale() → 쪽이 화면에 그려진 배율(발표 P.scale·공유 보기 쪽 배율 — 없으면 1),
//            card(hit) → 표·SVG 를 감쌀 쪽 카드(얕게 복제한다), body(hit) → 그 쪽의 본문(.page-body — 없으면 hit.closest(".page-body")),
//            scope(hit) → 표 번호(caption 카운터)를 세는 범위(발표 덱 — 없으면 card(hit)),
//            onOpen(kind, k), onClose() — 열고 닫을 때(부른 쪽 상태 — 발표 P.lightbox·P.lbZoom 등),
//            cls — .lb 에 함께 다는 표지(발표는 옛 이름 "pr-lightbox" — ink.js BLOCKED(판서 입력 제외)·호스트의 YouTube 재생이 그 이름으로 가른다. 공유 보기는 "fig-lb"),
//            caption(hit) → 이미지 아래에 보일 설명 글(itda-markdown#121 공유 읽기 화면 — 없거나 빈 글이면 캡션 없이 지금 꼴 그대로. 발표는 넘기지 않는다) }
(function () {
  "use strict";

  // 크게 볼 수 있는 것 — 쪽 본문(.page-body)의 이미지·표·차트·다이어그램 SVG(mdoc chartsvg.go·diagram.go 가 붙이는 클래스).
  // 어느 것이 대상인지(로고·숨은 단계·노트 칸 제외 등)는 부른 쪽이 이 선택자 위에서 가른다. 쪽 나눔으로 갈린 표의 이어짐 조각(table.cont)은
  // 그 조각만 복제한다(전체 표를 합치지 않는다). 코드 블록(pre)은 대상이 아니다
  const SEL = "img, table, svg.chart-svg, svg.diagram-svg";
  const FILL = 0.9;    // 창(root)의 90% 안에 맞춘다
  const TABLE_MAX = 3; // 표는 쪽에서 보이던 크기의 3배까지만 키운다(작은 표가 화면을 덮는 글자가 되지 않게)
  // 캡션(opts.caption)의 최소 폭(좁은 그림 아래 설명이 한 글자씩 꺾이지 않게)과 그림과의 사이(창 틀 CSS .lb-cap margin-top 과 같다)
  // CAP_IMG_MIN 은 캡션이 길어도 그림이 지키는 높이 — 창 90% 높이의 60%(그림이 그보다 작으면 그림 크기)
  const CAP_MIN = 360, CAP_GAP = 10, CAP_IMG_MIN = 0.6;
  // 복제한 쪽 카드·껍데기에서 떼는 표지 — 발표 덱(넘김·차례로 나타내기)과 문서 화면(원문 따라가기·목차 강조·차트 움직임)의 것
  const CARD_DROP = ["pr-slide", "pr-cur", "pr-in", "pr-out", "pr-back", "src-active", "toc-focus", "chart-play", "chart-wait"];
  const SHELL_DROP = ["pr-shown", "pr-pending", "src-active", "chart-play", "chart-wait"];

  function create(root, opts) {
    opts = opts || {};
    const el = document.createElement("div");
    el.className = "lb" + (opts.cls ? " " + opts.cls : "");
    root.appendChild(el);
    let kind = "", zoom = 0, hit = null, fadeT = 0;
    const bodyOf = h => (opts.body && opts.body(h)) || h.closest(".page-body");

    // captionNo 는 표 hit 의 caption 앞에 범위(scope)에서 그려진(display:none 이 아닌) caption 수다 — 복제본의 「표 n.」 번호(base.css 의 tbl 카운터)를
    // 쪽과 같게 이어 준다. hit 의 caption 자신이 숨은 것(결재란 .approval caption)이어도 앞의 수를 센다 — 복제본에서도 숨으므로(중간 껍데기,
    // shellsOf) 번호가 보이지 않지만 값은 일관되게.
    function captionNo(h) {
      const cap = h.querySelector && h.querySelector("caption");
      if (!cap) return 0;
      const scope = (opts.scope && opts.scope(h)) || (opts.card && opts.card(h));
      if (!scope) return 0;
      const gcs = window.getComputedStyle;
      const caps = [...scope.querySelectorAll("caption")].filter(c => c === cap || (c.closest(".page-body") && !(gcs && gcs(c).display === "none")));
      return Math.max(0, caps.indexOf(cap));
    }
    // shellsOf 는 hit 와 쪽 본문(.page-body) 사이 조상들을 바깥에서 안으로 얕게 복제해 겹쳐 넣은 껍데기 사슬이다 — 결재란(.approval)·
    // 다단(.columns > .column)·상자·그림(figure.chart) 같은 중간 부모에 걸린 서식(.approval table·.approval caption 숨김 등)이 복제본에도 걸리게.
    // 얕은 복제라 형제 노드(다른 단·figcaption·결재란 앞뒤 글)는 끌고 오지 않는다. 껍데기는 lb-shell 표지를 달고 차례로 나타내기 표지는 뗀다
    // (창 틀 CSS 가 껍데기의 폭·flex·바깥 여백을 풀어 표가 한 단의 폭에 묶이지 않게 한다). { outer, inner } — 조상이 없으면 둘 다 null.
    function shellsOf(h) {
      const chain = [];
      for (let e = h.parentElement; e && !e.classList.contains("page-body"); e = e.parentElement) chain.unshift(e);
      let outer = null, inner = null;
      for (const e of chain) {
        const c = e.cloneNode(false);
        if (c.removeAttribute) c.removeAttribute("id");
        c.classList.remove(...SHELL_DROP);
        c.classList.add("lb-shell");
        if (inner) inner.appendChild(c); else outer = c;
        inner = c;
      }
      return { outer, inner };
    }
    // open 은 h 의 복제본을 어두운 바탕 위 창의 90% 안에 비율을 지켜 보인다.
    //  · 이미지: 원본(naturalWidth) 크기 — 다만 쪽에서 보이던 크기보다 작게는 줄이지 않는다(둘 중 큰 쪽), 화면 90% 가 상한. 원본 크기를
    //    모르면(아직 안 읽힘) 화면 90% 까지.
    //  · 표·SVG: 쪽 카드(opts.card — .page)·본문(.page-body)과 그 사이 중간 조상(shellsOf)을 얕게 복제해 감싼다 — 테마의 .page-body table·
    //    .page.slide 변수(--table-size·--slide-scale 인라인 값)·결재란 같은 부모 서식이 그대로 걸린다.
    //  · SVG: 벡터라 그림 비율(viewBox — 없으면 쪽에서 보이던 상자)대로 화면 90%(카드 여백 뺌)까지 키운다. 쪽의 svg 상자는 본문 너비를
    //    다 쓰고 그림은 그 안에 가운데 놓이므로 상자가 아니라 viewBox 로 잰다.
    //  · 표: 내용 너비(창 틀 CSS 가 라이트박스 안에서 width:auto — 쪽 본문 너비가 상한)로 한 번 그린 뒤 CSS zoom 으로 키운다(글자·선이 함께
    //    커지고 다시 그린다). 쪽에서 보이던 크기 이상 그 3배 이하 — 화면을 넘으면 라이트박스 안에서 휠로 굴린다.
    function open(h) {
      const tag = String(h.tagName).toLowerCase();
      const kd = tag === "img" ? "img" : tag === "table" ? "table" : "svg";
      const s = (opts.scale && opts.scale()) || 1;
      // 창 크기: root 가 문서 body 면(공유 보기 — .lb 는 창에 고정) 창 안쪽 크기, 아니면 root 상자(발표 #present — 창 전체)
      const atBody = root === document.body;
      const W = (atBody ? window.innerWidth : root.clientWidth) * FILL, H = (atBody ? window.innerHeight : root.clientHeight) * FILL;
      const r = h.getBoundingClientRect();
      clearTimeout(fadeT);
      el.textContent = "";
      el.scrollTop = 0;
      el.scrollLeft = 0;
      let k = 1;
      if (kd === "img") {
        const c = h.cloneNode(false);
        c.removeAttribute("style");
        if (c.removeAttribute) { c.removeAttribute("id"); c.removeAttribute("tabindex"); } // 복제본은 포커스를 받지 않는다(원본의 tabindex — itda-markdown#121)
        c.className = "lb-img";
        const nw = h.naturalWidth || 0, nh = h.naturalHeight || 0;
        const ar = nw && nh ? nw / nh : (r.width && r.height ? r.width / r.height : 1);
        let w = nw ? Math.max(nw, r.width) : W;
        w = Math.min(w, W, H * ar);
        // 캡션(opts.caption — 있을 때만): 그림과 설명 글을 .lb-fig 에 위아래로 담는다. 그림이 먼저다 — 그림 높이는 캡션 없이 맞춘 높이(w/ar)와
        // 창 90% 높이(H)의 CAP_IMG_MIN 중 작은 쪽 아래로 줄이지 않고, 그 위에서 캡션이 들도록만 줄인다. 캡션은 남은 높이(H - 그림 - 사이)를
        // max-height 로 받고 넘치면 그 안에서 굴린다(창 틀 CSS .lb-cap overflow:auto — 휠, 부른 쪽의 굴림 키). 폭은 그림 폭과 CAP_MIN 중 큰 쪽(창 90% 상한)이고,
        // 폭이 바뀌면 줄바꿈이 달라지므로 한 번 더 잰다. 설명 글은 textContent 로만 넣고 화면 읽기에서는 감춘다(aria-hidden — 그림의 alt 와 같은 글을 두 번 읽지 않게)
        const cap = opts.caption ? String(opts.caption(h) || "").trim() : "";
        if (cap) {
          const fig = document.createElement("div");
          fig.className = "lb-fig";
          const t = document.createElement("div");
          t.className = "lb-cap";
          t.setAttribute("aria-hidden", "true");
          t.textContent = cap;
          fig.appendChild(c);
          fig.appendChild(t);
          el.appendChild(fig);
          const w0 = w, hMin = Math.min(w0 / ar, H * CAP_IMG_MIN);
          const fit = () => {
            t.style.width = Math.round(Math.min(W, Math.max(w, CAP_MIN))) + "px";
            const need = (t.offsetHeight || 0) + CAP_GAP;
            w = Math.max(hMin, Math.min(w0 / ar, H - need)) * ar;
          };
          fit();
          fit(); // 좁아진 폭으로 다시 잰다(줄이 늘어 캡션이 높아질 수 있다)
          t.style.width = Math.round(Math.min(W, Math.max(w, CAP_MIN))) + "px";
          t.style.maxHeight = Math.max(0, Math.floor(H - w / ar - CAP_GAP)) + "px";
        } else el.appendChild(c);
        c.style.width = Math.round(w) + "px";
        c.style.height = Math.round(w / ar) + "px";
        k = r.width ? w / r.width : 1;
      } else {
        const card = opts.card(h).cloneNode(false);
        if (card.removeAttribute) card.removeAttribute("id");
        card.classList.remove(...CARD_DROP);
        card.classList.add("lb-page");
        const pb = bodyOf(h);
        const body = card.appendChild(pb.cloneNode(false));
        if (body.removeAttribute) body.removeAttribute("id");
        const sh = shellsOf(h);
        if (sh.outer) body.appendChild(sh.outer);
        const c = (sh.inner || body).appendChild(h.cloneNode(true));
        if (kd === "svg") {
          el.appendChild(card);
          const vb = h.viewBox && h.viewBox.baseVal;
          const ar = vb && vb.width && vb.height ? vb.width / vb.height : (r.width && r.height ? r.width / r.height : 1);
          const cs = window.getComputedStyle ? window.getComputedStyle(card) : {};
          const px = v => parseFloat(v) || 0;
          const padX = px(cs.paddingLeft) + px(cs.paddingRight), padY = px(cs.paddingTop) + px(cs.paddingBottom);
          const w = Math.max(1, Math.min(W - padX, (H - padY) * ar));
          c.style.width = Math.round(w) + "px";
          c.style.height = Math.round(w / ar) + "px";
          const shown = Math.min(r.width, r.height * ar); // 쪽에서 그림이 그려진 너비(상자 안 가운데 — 비율 유지)
          k = shown ? w / shown : 1;
        } else {
          // 쪽 본문의 배치 너비(배율을 걷어 낸 값)가 상한 — 카드는 라이트박스(flex)의 항목이라 내용 너비로 줄어든다(껍데기가 있어도)
          body.style.maxWidth = (pb.getBoundingClientRect().width / s) + "px";
          card.style.setProperty("counter-reset", "tbl " + captionNo(h));
          el.appendChild(card);
          const w0 = card.offsetWidth || 1, h0 = card.offsetHeight || 1;
          k = Math.max(s, Math.min(W / w0, H / h0, s * TABLE_MAX));
          card.style.zoom = String(Math.round(k * 1000) / 1000);
        }
      }
      hit = h;
      kind = kd;
      zoom = k;
      if (opts.onOpen) opts.onOpen(kd, k);
      root.classList.add("lb-on");
    }
    // close 는 라이트박스를 닫는다(페이드 — 창 틀 CSS). 내용은 사라진 뒤 비운다. 닫혀 있으면 아무것도 하지 않는다(거짓).
    function close() {
      if (!kind) return false;
      kind = "";
      hit = null;
      root.classList.remove("lb-on");
      clearTimeout(fadeT);
      fadeT = setTimeout(() => { if (!kind) el.textContent = ""; }, 250);
      if (opts.onClose) opts.onClose();
      return true;
    }
    // relayout 은 창 크기가 바뀌었을 때 같은 대상을 다시 연다(열려 있을 때만). 대상이 문서에서 떨어졌으면 닫는다
    function relayout() {
      if (!kind || !hit) return;
      if (!hit.isConnected && hit.isConnected !== undefined) { close(); return; }
      open(hit);
    }
    // onScrollbar 는 누르기가 라이트박스 자체의 스크롤 막대 자리인지 본다(itda-hyve#556 리뷰 R2) — 창 좌표(clientX/Y)에서 라이트박스 상자의 왼쪽 위와
    // 테두리(clientLeft/Top)를 뺀 「보이는 자리」가 내용 칸(clientWidth/Height) 밖이면 막대다. offsetX/Y 는 쓰지 않는다 — 스크롤한 요소에서
    // 스크롤 양을 넣는지가 엔진마다 다를 수 있다(WebKit 실측은 넣지 않음). 막대가 내용 위에 떠 있는 꼴(macOS 기본)이면 막대 자리가 없어 늘 거짓이다.
    function onScrollbar(e) {
      if (e.target !== el) return false;
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left - (el.clientLeft || 0), y = e.clientY - r.top - (el.clientTop || 0);
      return x >= el.clientWidth || y >= el.clientHeight;
    }
    return { el, open, close, relayout, onScrollbar, kind: () => kind, zoom: () => zoom, hit: () => hit };
  }

  window.ItdaLightbox = { create, SEL, FILL, TABLE_MAX };
})();
