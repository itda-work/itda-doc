// 판서 — 슬라이드 발표(present.js) 위의 레이저·펜·형광펜·지우개·되돌리기·전부 지우기·도구 막대.
// 전부 지우기: 단추 짧게 누르기·X 는 이 장, 단추 길게 누르기(터치·펜)·⇧X 는 확인 뒤 모든 장이다(itda-markdown#162 — 아래 「모든 장 지우기」).
// 판서는 메모리에만 있고 md 원문·저장 상태를 건드리지 않는다. 발표 슬라이드는 복제본이라 모델은 DOM 밖에(슬라이드 번호 + 설계 px) 둔다 — 공유 중계(relay)가 그대로 쓴다.
// 보관: 호스트가 dump(key) 로 판서를 JSON 글로 꺼내고 load(key, json) 으로 되살린다(아래 「꺼내기·되살리기」). 어디에 둘지는 호스트 몫이다 — 이 파일은 쓰지 않는다.
//   언제 꺼낼지는 watch(key, fn) 가 알린다(보이는 목록이 바뀐 뒤 — 입력 이벤트로 짐작하지 않는다).
// 획 모양(경로·색·바탕 밝기)은 inkshape.js 에 있다 — 공유 보는 화면과 같은 규칙이다.
// 중계: relay 로 나가는 길을 이으면 모델을 바꿀 때마다 연산을 낸다. 공유·DOM 을 모른다 — 잇지 않으면 연산을 만들지 않는다(공유가 꺼져 있으면 비용이 없다).
// 받아 그리기: view 가 그 연산·레이저를 받아 다른 발표 표면(청중 화면 — present.js 「두 화면 발표」)의 슬라이드에 같은 층·같은 경로로 그린다(itda-markdown#108).
// 호스트 입력: feed(key) 로 호스트가 다른 입력 장치에서 받은 획을 시작·점 추가·끝·지우기로 넣는다(itda-markdown#182 — 아래 「호스트 입력」).
//   넣은 획은 포인터 획과 같은 모델·상한·되돌리기·watch·relay 를 탄다. feed 를 부르지 않으면 아무것도 달라지지 않는다.
//
// 층(슬라이드 .page 의 자식 — .page 는 contain: paint 로 쌓임 맥락이다):
//   .ink-hl   끝난 형광펜 SVG. 혼합(곱하기, 어두운 바탕은 스크린)·투명도를 경로가 아니라 층에 건다 — 층이 .page 맥락에서 글자·바탕과 섞이고,
//             층에 쌓임 맥락이 생겨도 혼합이 격리되지 않으며, 형광펜이 몇 개든 합성은 한 번이다(스파이크의 비용은 경로마다 곱하기를 건 값이다).
//   .ink-pen  끝난 펜 SVG. 형광펜 위에 온다.
//   .ink-live 진행 중인 획 canvas(뒷버퍼 설계×배율×dpr) 하나. 지금 슬라이드로 옮겨 다닌다. 끝난 획과 같은 경로(pathOf)를 프레임마다 그리고, 획이 끝나면
//             같은 태스크에서 SVG 로 옮기고 지운다.
//   .ink-live.ink-feed  호스트 입력(feed)의 진행 중인 획 canvas 하나(attach 의 paintFeed). 포인터의 .ink-live 와 따로라 둘이 함께 진행돼도
//             서로 지우지 않는다. 그 획의 장 .page 에 붙는다(보이는 장이 아니어도). 실제 WebKit 에서 두 canvas 가 겹쳐 합성되는 모양은 미검증이다.
// 레이저는 슬라이드 밖 창 전체 canvas(.ink-laser)다 — 판서가 아니라 남지 않는다.
// 스타일은 CSP(style-src 'self') 때문에 style 속성을 쓰지 않는다 — 클래스·CSSOM·SVG 표현 속성만 쓴다.
(function () {
  "use strict";

  const LIMIT = { strokes: 2000, points: 200000 }; // 문서 합계 상한(잠정) — 닿으면 새 획을 받지 않고 막대에 알린다
  const { COLORS, HL_SKIP, WIDTHS, r1, widthOf, filled, pathOf, dress, laserKeep, laserTipFade, paintLaser, LASER_TIP_IDLE, parseColor, luminance, slideDark } = window.ItdaInkShape;
  const SMOOTH = 0.5;      // 흔들림 보정 — 새 입력을 따라가는 비율(1 이면 보정 없음)
  const MIN_STEP = 0.6;    // 이보다 가까운 점은 버린다(설계 px)
  const ERASE_R = 8;       // 지우개 반지름(설계 px)
  const UNDO_MAX = 200;    // 슬라이드마다 되돌리기 칸 수
  const LASER_DRAG = 6;    // 레이저: 이만큼(화면 px) 움직이면 클릭이 아니라 선이다
  // 돋보기 누르기의 빠른 밀기(flicked — 장 넘김): 가로 이동 하한(화면 px)·세로/가로 비율 상한·누른 때부터 뗀 때까지 시간 상한(ms).
  // 호스트 앱의 손가락 밀기(가로 60px 이상·세로 ≤ 가로 × 0.6·900ms 이내)보다 짧은 시간이다 — 돋보기는 천천히 옮기며 읽는 도구라 느린 가로 이동은 밀기가 아니다
  const LOUPE_FLICK_PX = 80, LOUPE_FLICK_RATIO = 0.5, LOUPE_FLICK_MS = 250;
  const RELAY_MS = 33;     // 중계 묶음 간격(ms)
  // 모든 장 지우기(itda-markdown#162): 「전부 지우기」 길게 누르기 문턱(터치·펜, ms)·문턱 뒤 뒤따르는 click 을 먹는 시간(뗀 때부터, ms)·확인이 저절로 닫히는 시간(ms)
  const HOLD_MS = 500, HOLD_EAT_MS = 800, HOLD_MOVE = 10, ASK_MS = 4000;
  const SVG_NS = "http://www.w3.org/2000/svg";
  // 판서가 받지 않는 자리 — 노트·목차·막대·코드 단추 등은 present.js onMouse 의 제외 목록과 같고, YouTube 재생(a.yt·.yt-play)은 호스트가 mousedown 을 창 단계에서 가로채므로 여기서 뺀다.
  // 호스트의 겹침 층([data-pr-overlay] — present.js 머리 주석 「호스트 계약」)도 판서 자리가 아니다. 노트 표지 점(.pr-note-hint — itda-markdown#126) 위에서는
  // 획·레이저 누르기를 시작하지 않고 레이저 커서도 그리거나 보내지 않는다
  const BLOCKED = ".pr-notes, .pr-hud, .pr-notes-grip, .pr-toc, .pr-toc-grip, .pr-ink-bar, .pr-note-hint, .pr-lightbox, .itda-codecopy, .itda-codedraft, .itda-codetitle, a.yt, .yt-play, [data-pr-overlay]";
  const LIMIT_NOTE = "판서 상한(2천 획·20만 점)에 닿았습니다 — 지우면 다시 그릴 수 있습니다";
  const RELAY_NOTE = "판서가 공유 상한을 넘어 보는 사람에게 보내지 못합니다 — 공유 패널의 「판서 함께 보이기」 를 껐다 켜면 다시 시도합니다";

  // ---- 모델: 슬라이드 번호 → 획 목록. 획은 {id(그 판서 안 번호), tool: "pen"|"hl", color(팔레트 번호), width(0~2), pts[x,y,…], press[0~1,…]|null, box[x0,y0,x1,y1]}.
  // 되돌리기는 조작 전후의 목록(획 참조 — 복사가 아니다)을 쥔다. 추가·지우개·전부 지우기가 같은 꼴이다. 모든 장 지우기(itda-markdown#162)는 장마다 칸을
  // 하나씩 쌓고 같은 묶음 표지(g)로 잇는다 — 어느 장에서 되돌리기·다시 실행을 해도 그 묶음이 맨 위인 장들이 한 번에 돌아간다(commitAll·step).
  // live·wiped 는 지금 그리는 획·지우개다(attach — reset 이 본다), out 은 나가는 길(relay), notice·paint 는 도구 막대에 남기는 중계 알림이다.
  // host 는 붙은 발표(attach)의 {settle, redraw, size, feed…} 다 — load 가 판서를 갈아 끼울 때 진행 중인 입력을 확정하고 층을 다시 그린다.
  // feed 는 그 판서의 호스트 입력(아래 「호스트 입력」 — 판서마다 하나), feedLive 는 그 입력의 진행 중인 획이다(포인터의 live 와 따로).
  // watch 는 그 판서의 보이는 목록이 바뀌면 부를 함수들이다(watch — 아래 「꺼내기·되살리기」).
  // zoom·loupe 는 붙은 발표의 보기 상태(집어 확대·돋보기 — 아래 「보기 상태」)의 마지막 값이다 — 판서가 아니라 dump 에 담지 않고 발표를 떼면(detach) 비운다.
  function newBook() { return { pages: new Map(), strokes: 0, points: 0, nextId: 1, live: null, wiped: null, out: null, notice: "", paint: null, host: null, watch: new Set(), told: false, zoom: null, loupe: null, feed: null, feedLive: null }; }
  function pageOf(book, i) {
    let p = book.pages.get(i);
    if (!p) { p = { list: [], undo: [], redo: [] }; book.pages.set(i, p); }
    return p;
  }
  const pointsIn = list => list.reduce((n, s) => n + s.pts.length / 2, 0);
  // room 은 획 strokes 개·점 points 개를 더 받을 자리가 있는가다. 호스트 입력의 진행 중인 획(feedLive)도 한 획과 그 점으로 센다 — 포인터 획과
  // 함께 진행되면 둘이 끝난 뒤의 합계가 상한을 넘지 않게. 호스트 입력 쪽은 거꾸로 포인터의 진행 중인 획을 센다(feedRoom). feed 를 쓰지 않으면 지금과 같다.
  function room(book, strokes, points) {
    const f = book.feedLive;
    return book.strokes + strokes + (f ? 1 : 0) <= LIMIT.strokes && book.points + points + (f ? f.pts.length / 2 : 0) <= LIMIT.points;
  }
  function feedRoom(book, strokes, points) {
    const s = book.live;
    return book.strokes + strokes + (s ? 1 : 0) <= LIMIT.strokes && book.points + points + (s ? s.pts.length / 2 : 0) <= LIMIT.points;
  }
  function swapIn(book, p, list) {
    book.strokes += list.length - p.list.length;
    book.points += pointsIn(list) - pointsIn(p.list);
    p.list = list;
    touched(book);
  }
  // touched 는 watch 에 알린다 — 지금 하던 일(획 확정·되돌리기·지우기)이 끝난 뒤 한 번(같은 차례의 바뀜은 하나로 합친다). 함수의 예외는 삼킨다.
  function touched(book) {
    if (book.told || !book.watch.size) return;
    book.told = true;
    Promise.resolve().then(() => {
      book.told = false;
      for (const f of [...book.watch]) try { f(); } catch (e) { /* 호스트 함수의 예외가 판서를 멈추지 않게 */ }
    });
  }
  function commit(book, i, list) {
    const p = pageOf(book, i);
    p.undo.push({ before: p.list, after: list });
    if (p.undo.length > UNDO_MAX) p.undo.shift();
    p.redo = [];
    swapIn(book, p, list);
  }
  // commitAll 은 여러 장을 한 조작으로 바꾼다(모든 장 지우기) — changes 는 [[장, 새 목록], …]. 장마다 되돌리기 칸에 같은 묶음 g 를 단다.
  function commitAll(book, changes) {
    const g = { pages: changes.map(c => c[0]) };
    for (const [i, list] of changes) {
      const p = pageOf(book, i);
      p.undo.push({ before: p.list, after: list, g });
      if (p.undo.length > UNDO_MAX) p.undo.shift();
      p.redo = [];
      swapIn(book, p, list);
    }
  }
  // step 은 되돌리기·다시 실행이다. 할 것이 없으면 "", 상한을 넘게 되면 "limit"(그대로 둔다), 했으면 "ok".
  // 맨 위 칸이 묶음(g)이면 그 묶음이 맨 위인 장 모두를 함께 돌린다 — 그 뒤에 따로 고친 장(맨 위가 다른 칸)은 건드리지 않고, 나중에 그 장에서 되돌리면 그 장만 돈다.
  // 상한 판정(room)은 호스트 입력의 진행 중인 획(feedLive)도 센다 — 상한 가까이에서는 목록이 늘어나는 칸(지운 것을 되살리기·다시 그리기)만 "limit" 으로 막히고,
  // 목록이 줄어드는 칸(ds·dp 가 0 이하)은 늘 된다.
  function step(book, i, from, to, side) {
    const p = pageOf(book, i), top = p[from][p[from].length - 1];
    if (!top) return "";
    const at = top.g ? top.g.pages.map(k => book.pages.get(k)).filter(q => q && q[from].length && q[from][q[from].length - 1].g === top.g) : [p];
    let ds = 0, dp = 0;
    for (const q of at) { const op = q[from][q[from].length - 1]; ds += op[side].length - q.list.length; dp += pointsIn(op[side]) - pointsIn(q.list); }
    if (!room(book, ds, dp)) return "limit";
    for (const q of at) { const op = q[from].pop(); q[to].push(op); swapIn(book, q, op[side]); }
    return "ok";
  }
  const undo = (book, i) => step(book, i, "undo", "redo", "before");
  const redo = (book, i) => step(book, i, "redo", "undo", "after");

  // bookFor 는 그 탭의 판서를 준다 — 같은 탭에서 발표를 다시 시작해도 남는다. key 가 없으면 이번 발표만의 판서다.
  // drop 은 닫힌 탭의 판서를 놓는다(호스트가 탭을 닫을 때 부른다). 탭 id 는 다시 쓰이지 않는다고 본다(id 를 매기는 것은 호스트다).
  const books = new Map();
  function bookFor(key) {
    if (!key) return newBook();
    if (!books.has(key)) books.set(key, newBook());
    return books.get(key);
  }
  function drop(key) {
    const b = books.get(key);
    if (b && b.feed) b.feed.close(); // 호스트 입력도 닫는다(진행 중인 획은 놓는 판서에 확정된다) — 그 뒤 그 입력의 begin 은 0 이다
    if (b) closeOut(b);
    books.delete(key);
    if (shownKey === key) preview("", []);
  }

  // ---- 미리보기: 그 탭의 판서를 슬라이드 보기 미리보기 위에 읽기 전용 층으로 그린다 — 입력·되돌리기가 없고 그리기는 발표(attach)에서만이다.
  // pages 는 미리보기의 슬라이드 .page 들이다 — 발표 P.slides 와 같은 목록·차례(호스트가 같은 목록을 넘긴다)라 장 번호가 그대로 맞는다. 빈 목록이면
  // 지우기만 한다(쪽·이어보기 꼴). 없는 번호의 판서는 그리지 않고 모델에 남긴다. 판서가 없는 탭은 층을 만들지 않는다(bookFor 를 부르지 않는다 — 책도 만들지 않는다).
  // 층에는 .ink-preview 를 함께 단다 — 발표 복제(present.js start)가 떼어 발표 화면에 두 겹이 되지 않고, 출력에서는 호스트가 숨긴다.
  // 부를 때마다 앞서 붙인 층을 모두 떼고 다시 그린다 — 이어 만들기(바뀌지 않은 장을 그대로 두는 다시 그리기)가 그대로 쓴 장에 남은 옛 층도 여기서 떨어진다. 돌려주는 값은 그린 획 수다.
  let shown = [], shownKey = "";
  function svgLayer(cls, W, H) {
    const s = document.createElementNS(SVG_NS, "svg");
    s.setAttribute("class", cls);
    s.setAttribute("viewBox", "0 0 " + W + " " + H);
    s.setAttribute("aria-hidden", "true");
    return s;
  }
  function preview(key, pages, size) {
    for (const e of shown) e.remove();
    shown = [];
    shownKey = "";
    const book = key ? books.get(key) : null;
    if (!book || !book.strokes || !pages || !pages.length) return 0;
    const [W, H] = size;
    let n = 0;
    for (const [i, p] of book.pages) {
      const pg = pages[i];
      if (!pg || !p.list.length) continue;
      const hl = svgLayer("ink-hl ink-preview" + (slideDark(pg, W, H) ? " ink-dark" : ""), W, H), pen = svgLayer("ink-pen ink-preview", W, H);
      for (const s of p.list) {
        const e = document.createElementNS(SVG_NS, "path");
        dress(e, s);
        (s.tool === "hl" ? hl : pen).appendChild(e);
        n++;
      }
      for (const l of [hl, pen]) if (l.children.length) { pg.appendChild(l); shown.push(l); }
    }
    if (shown.length) shownKey = key;
    return n;
  }

  // ---- 획 기하
  function boxOf(pts) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < pts.length; i += 2) {
      x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]);
      y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]);
    }
    return [x0, y0, x1, y1];
  }
  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  }
  // hits 는 (x, y) 가 획 s 에 닿는가다 — 지우개는 획 단위다.
  function hits(s, x, y, r) {
    const w = r + widthOf(s) / 2, b = s.box, pts = s.pts;
    if (x < b[0] - w || x > b[2] + w || y < b[1] - w || y > b[3] + w) return false;
    if (pts.length === 2) return Math.hypot(x - pts[0], y - pts[1]) <= w;
    for (let i = 0; i + 3 < pts.length; i += 2) if (segDist(x, y, pts[i], pts[i + 1], pts[i + 2], pts[i + 3]) <= w) return true;
    return false;
  }

  // ---- 중계. 책 하나에 나가는 길 하나다(book.out). 연산은 JSON 배열이고 슬라이드 번호·획 id 로 모델을 가리킨다:
  //   ["b", 장, id, 도구, 색, 굵기, 필압 0·1] 획 시작 · ["a", id, [x,y,…], [필압,…]] 점 추가 · ["e", id] 획 끝 · ["d", 장, [id,…]] 삭제 · ["r", 장, [id,…]] 그 장의 목록을 이 차례로(복구)
  //   ["c", 장] 장 지우기 · ["s", 장, id, 도구, 색, 굵기, [x,y,…], [필압,…]|0, 끝남 0·1] 획 전체(reset 안에서만)
  // 묶음은 {"k": "reset"|"clear"|"", "ops": […]} 한 줄 JSON 이다. k 가 허브가 보는 전부다 — reset 은 지금 상태 전체로 로그를 바꾸고, clear 는 기록에 전부 지우기를 남긴다.
  // 호스트의 보내기 호출이 순서를 보장한다고 보지 않으므로 묶음은 앞 호출이 끝난 뒤에야 보낸다 — 그 사이의 연산은 다음 묶음에 합쳐진다. 레이저도 같다(마지막 값 하나).
  // known 은 그 reset 뒤로 보는 쪽이 받은 획이다 — 그 밖의 획을 되살리면(reset 이 뺀 되돌리기 칸) id 로 가리킬 수 없어 reset 을 다시 보낸다.
  // 보기 상태(itda-markdown#161 — 발표의 집어 확대·돋보기. 판서가 아니라 모델·dump 에 남지 않는다)도 같은 길로 낸다:
  //   ["z", 장, 배율, x, y] 그 장을 배율(1 초과)로 확대하고 (x, y)(설계 px — 원래 크기 덱 자리에서 확대한 덱의 왼쪽 위까지)만큼 옮겼다 · ["z"] 원래 크기
  //   ["m", 장, x, y, r, 배율] 그 장의 (x, y)(설계 px)를 반지름 r(보이는 슬라이드 기준 설계 px)의 둥근 돋보기로 배율만큼 키워 보인다 · ["m"] 돋보기 없음
  // 둘 다 마지막 값만 뜻이 있어 보낼 줄(q)에서 같은 종류의 맨 끝 연산을 덮어쓴다(emitView). reset 은 지금 값을 함께 싣는다(없으면 싣지 않는다 — 받는 쪽은 reset 에서 둘 다 비운다).
  // 이 연산을 모르는 받는 쪽(옛 view)은 버린다(op1 default).
  function resetOps(book, o) {
    const ops = [], full = (i, s, done) => { o.known.add(s); ops.push(["s", i, s.id, s.tool, s.color, s.width, s.pts, s.press || 0, done]); };
    o.known.clear();
    for (const [i, p] of book.pages) for (const s of book.wiped && book.wiped.at === i ? book.wiped.list : p.list) full(i, s, 1);
    if (book.live) full(book.live.at, book.live, 0);
    if (book.feedLive) full(book.feedLive.at, book.feedLive, 0);
    if (book.zoom) ops.push(["z"].concat(book.zoom));
    if (book.loupe) ops.push(["m"].concat(book.loupe));
    return ops;
  }
  // emitView 는 보기 상태(kind "z" 확대·"m" 돋보기)의 마지막 값을 책에 두고 낸다 — v 는 연산의 나머지 칸(배열), 없으면 꺼짐이다.
  function emitView(book, kind, v) {
    const key = kind === "z" ? "zoom" : "loupe", was = book[key];
    if (!v && !was) return;
    book[key] = v || null;
    const o = book.out;
    if (!o) return;
    const op = [kind].concat(v || []), last = o.q[o.q.length - 1];
    if (last && last[0] === kind) o.q[o.q.length - 1] = op; else o.q.push(op);
    wakeOut(book, o);
  }
  function emit(book, op) {
    const o = book.out;
    if (!o) return;
    o.q.push(op);
    wakeOut(book, o);
  }
  function emitPoint(book, s, x, y, press) {
    const o = book.out;
    if (!o) return;
    let a = o.q[o.q.length - 1];
    if (!a || a[0] !== "a" || a[1] !== s.id) o.q.push(a = s.press ? ["a", s.id, [], []] : ["a", s.id, []]);
    a[2].push(x, y);
    if (s.press) a[3].push(press);
    wakeOut(book, o);
  }
  // feedTail 은 장 i 에서 진행 중인 호스트 입력(feed)의 획 id 다(없으면 []). 받는 쪽(view)은 진행 중인 획도 그 장 목록에 두므로, 목록 전체를 바꾸는
  // r·c 가 그 id 를 빼면 그 획의 뒤 연산(a·e)이 목록 밖에 쌓여 그려지지 않는다. 그래서 r 에는 끝에 다시 싣고, c 뒤에는 ["r", i, [id]] 로 되돌린다.
  // 받는 쪽은 바꾸지 않았다 — view 의 r 은 처음부터 모델에 있는 같은 장의 id 면 진행 중인 획도 받는다(op1 "r"). 포인터 획은 이 연산들 앞에 settle 되어 해당이 없다.
  const feedTail = (book, i) => (book.feedLive && book.feedLive.at === i ? [book.feedLive.id] : []);
  // emitOrder 는 한 출처의 획을 장 i 에 확정(commit)한 뒤, 다른 출처의 진행 중인 획 other 가 같은 장에 있으면 받는 쪽 목록의 차례를 맞춘다.
  // 받는 쪽은 획을 시작한 차례(b)로 목록에 넣고 발표자는 끝난 차례(commit)로 넣는다 — 한 출처뿐이면 둘이 같지만, 포인터와 호스트 입력이 같은 장에서
  // 겹쳐 진행되면 먼저 시작한 쪽이 늦게 끝날 때 갈린다. 그래서 ["r", i, [목록 id…, other id]] 로 「끝난 차례 + 진행 중 획 끝」 을 다시 싣는다.
  // 목록에 보는 쪽이 모르는 획이 있으면(id 로 가리킬 수 없다) emitList 처럼 reset 으로 넘긴다. 다른 출처의 진행 중 획이 없으면 아무것도 내지 않는다.
  function emitOrder(book, i, other) {
    const o = book.out;
    if (!o || !other || other.at !== i) return;
    const list = pageOf(book, i).list;
    if (list.every(s => o.known.has(s))) emit(book, ["r", i, list.map(s => s.id).concat([other.id])]);
    else { o.stale = true; wakeOut(book, o); }
  }
  // emitClear 는 장 i 지우기를 낸다(전부 지우기·모든 장 지우기).
  function emitClear(book, i) {
    emit(book, ["c", i]);
    const t = feedTail(book, i);
    if (t.length) emit(book, ["r", i, t]);
  }
  // emitList 는 장 i 의 목록이 was 에서 now 로 바뀐 것을 낸다(되돌리기·다시 실행·지우개 취소).
  function emitList(book, i, was, now) {
    const o = book.out;
    if (!o) return;
    if (was.length === now.length && was.every((s, k) => s === now[k])) return;
    const keep = new Set(now), left = was.filter(s => keep.has(s));
    if (left.length === now.length && left.every((s, k) => s === now[k])) emit(book, ["d", i, was.filter(s => !keep.has(s)).map(s => s.id)]); // 빠지기만 했다
    else if (now.every(s => o.known.has(s))) emit(book, ["r", i, now.map(s => s.id).concat(feedTail(book, i))]);
    else { o.stale = true; wakeOut(book, o); }
  }
  // emitLaser 는 레이저의 마지막 값을 고친다. at 이 null 이면 레이저 없음이다.
  function emitLaser(book, at) {
    const o = book.out;
    if (!o || (!at && o.spotOff)) return;
    o.spot = at || [-1, 0, 0, false];
    o.spotOff = !at;
    wakeOut(book, o);
  }
  function wakeOut(book, o) {
    if (o.timer || o.closed) return;
    if ((o.q.length || o.stale) && !o.busy || (o.spot && !o.spotBusy)) o.timer = setTimeout(() => flushOut(book, o), RELAY_MS);
  }
  const called = f => new Promise(ok => ok(f()));
  function flushOut(book, o) {
    o.timer = 0;
    if (o.closed) return;
    if (o.spot && !o.spotBusy) {
      const v = o.spot, done = () => { o.spotBusy = false; wakeOut(book, o); };
      o.spot = null;
      o.spotBusy = true;
      called(() => o.send.laser(v[0], v[1], v[2], v[3])).then(done, done);
    }
    if (o.busy || (!o.q.length && !o.stale)) return;
    const reset = o.stale, ops = reset ? resetOps(book, o) : o.q;
    const kind = reset ? "reset" : ops.some(op => op[0] === "c") ? "clear" : "";
    o.q = [];
    o.stale = false;
    o.busy = true;
    called(() => o.send.ink(JSON.stringify({ k: kind, ops }))).then(st => {
      o.busy = false;
      if (o.closed) return;
      if (st === "stopped") return halt(book, o);
      if (st === "full") o.stale = true;
      wakeOut(book, o);
    }, () => {
      o.busy = false;
      if (o.closed) return;
      if (reset) return halt(book, o); // reset 까지 거부되면 다시 보내도 같다
      o.stale = true; // 이 묶음이 빠졌다 — 지금 상태로 다시 잡는다
      wakeOut(book, o);
    });
  }
  function halt(book, o) {
    closeOut(book);
    book.notice = RELAY_NOTE;
    if (book.paint) book.paint();
    if (o.send.stopped) o.send.stopped();
  }
  function closeOut(book) {
    const o = book.out;
    if (!o) return;
    o.closed = true;
    if (o.timer) clearTimeout(o.timer);
    o.timer = 0;
    book.out = null;
  }
  // relay 는 key 탭의 판서를 send 로 잇는다 — send.ink(묶음 JSON) 은 ""·"full"·"stopped"·"off" 의 Promise, send.laser(장, x, y, 선), send.stopped()(전달이 멈췄다). 잇자마자 지금 상태를
  // reset 으로 보낸다(판서한 뒤 공유 시작). 돌려준 close 로 끊는다.
  function relay(key, send) {
    const book = bookFor(key);
    closeOut(book);
    const o = { send, q: [], known: new Set(), stale: true, busy: false, timer: 0, closed: false, spot: null, spotBusy: false, spotOff: true };
    book.out = o;
    book.notice = "";
    if (book.paint) book.paint();
    wakeOut(book, o);
    return { close: () => { if (book.out === o) closeOut(book); } };
  }

  // ---- 꺼내기·되살리기(dump·load). 호스트가 판서를 발표 밖에 두었다가 같은 문서를 다시 발표할 때 되살린다.
  // 꼴: {"v": 1, "pages": [{"at": 장, "strokes": [{"tool": "pen"|"hl", "color": 팔레트 번호, "width": 0~2, "pts": [x,y,…], "press": [0~1,…]|null}, …]}, …]}
  //   · 장은 번호 차례이고 획이 있는 장만 싣는다. 획은 그 장 목록의 그리는 차례다. 좌표는 설계 px 다.
  //   · 장마다 지금 보이는 획만 담는다 — 되돌리기·다시 실행 칸은 담지 않는다. 되돌리기 칸은 지운 획까지 쥐어 크기가 끝없이 늘 수 있고, 되살린 뒤
  //     「되돌리기」 가 다른 발표에서 그은 획을 걷어 내면 사람이 기대하는 차례와 다르다. 되살린 판서는 되돌리기가 빈 채로 시작한다.
  //   · 획 id·진행 중인 획·지우개 중인 목록은 담지 않는다(진행 중인 획은 끝난 뒤의 dump 가 담는다 — 지우개 중이면 지우기 전 목록이다).
  // load 는 모두 맞을 때만 바꾼다: 모르는 판(v)·깨진 JSON·모양이 틀린 장이나 획·겹친 장·상한(LIMIT — 문서 합계)을 넘는 판서면 아무것도 바꾸지 않고 false 다.
  // 받는 값의 범위는 받아 그리기(view)와 같다(vLook·vCoords·vWeights). 바꾸면 그 키의 판서 전체를 갈아 끼우고(빈 pages 면 비운다) 되돌리기 칸을 비운다.
  //   · 발표에 붙어 있으면(attach) 진행 중인 입력을 거기까지 확정한 뒤 갈아 끼우고 층을 다시 그린다.
  //   · 중계(relay)가 이어져 있으면 다음 묶음을 reset(지금 상태 전체)으로 보낸다 — 보는 쪽 화면도 같아진다.
  //   · 그 키의 미리보기 층(preview)이 붙어 있으면 뗀다 — 다시 그리려면 호스트가 preview 를 다시 부른다.
  // watch(key, fn) 는 그 키의 보이는 목록이 바뀔 때마다 fn() 을 부른다 — 획 확정(떼기·취소·포인터 캡처를 잃음 모두)·지우개·전부 지우기·되돌리기·
  // 다시 실행·load. 입력 이벤트가 아니라 모델이 바뀐 뒤라 호스트가 저장 때를 잡는 데 쓴다. 같은 차례의 바뀜은 한 번으로 합쳐 다음 마이크로태스크에
  // 부른다. 돌려준 close 로 그만 받는다.
  function watch(key, fn) {
    if (!key || typeof fn !== "function") return { close() {} };
    const book = bookFor(key), f = () => fn();
    book.watch.add(f);
    return { close: () => { book.watch.delete(f); } };
  }
  const DUMP_V = 1;
  function dump(key) {
    const book = key ? books.get(key) : null, pages = [];
    if (book) {
      for (const i of [...book.pages.keys()].sort((a, b) => a - b)) {
        const list = book.pages.get(i).list;
        if (list.length) pages.push({ at: i, strokes: list.map(s => ({ tool: s.tool, color: s.color, width: s.width, pts: s.pts, press: s.press || null })) });
      }
    }
    return JSON.stringify({ v: DUMP_V, pages });
  }
  function load(key, json) {
    if (!key || typeof json !== "string" || json.length > V_CHARS) return false;
    let d;
    try { d = JSON.parse(json); } catch (e) { return false; }
    if (!d || typeof d !== "object" || d.v !== DUMP_V || !Array.isArray(d.pages)) return false;
    const next = new Map();
    let strokes = 0, points = 0;
    for (const pg of d.pages) {
      if (!pg || typeof pg !== "object" || !vInt(pg.at, V_PAGE) || next.has(pg.at) || !Array.isArray(pg.strokes)) return false;
      const list = [];
      for (const s of pg.strokes) {
        if (!s || typeof s !== "object" || !vLook(s.tool, s.color, s.width) || !vCoords(s.pts) || !s.pts.length) return false;
        const n = s.pts.length / 2;
        if (s.press != null && !vWeights(s.press, n)) return false;
        strokes++;
        points += n;
        if (strokes > LIMIT.strokes || points > LIMIT.points) return false;
        list.push({ id: 0, tool: s.tool, color: s.color, width: s.width, pts: s.pts.slice(), press: s.press ? s.press.slice() : null, box: boxOf(s.pts) });
      }
      next.set(pg.at, list);
    }
    const book = bookFor(key);
    if (book.host) book.host.settle();
    if (book.feed) book.feed.settle(); // 호스트 입력의 진행 중인 획도 거기까지 확정한 뒤 갈아 끼운다 — 그 획 번호의 add·end 는 그 뒤 거짓이다
    book.pages.clear();
    book.strokes = book.points = 0;
    for (const [i, list] of next) {
      if (!list.length) continue;
      for (const s of list) s.id = book.nextId++;
      book.pages.set(i, { list, undo: [], redo: [] });
      book.strokes += list.length;
      book.points += pointsIn(list);
    }
    if (book.out) { book.out.stale = true; wakeOut(book, book.out); }
    if (book.host) book.host.redraw();
    if (shownKey === key) preview("", []);
    touched(book);
    return true;
  }

  // ---- 호스트 입력(feed — itda-markdown#182). 호스트가 다른 입력 장치(예: 짝지은 태블릿의 펜)에서 받은 획을 key 의 판서에 넣는다.
  //   const f = feed(key)                  key 는 bookFor 의 열쇠. 판서마다 입력은 하나다 — 같은 key 로 다시 부르면 앞 입력을 close 한다. key 가 없으면 닫힌 입력이다(다 0·거짓)
  //   f.begin(at, tool, color, width) → 획 번호(>0) | 0   at 은 장 번호(0~V_PAGE 정수), 도구·색·굵기는 vLook 과 같고 형광펜은 HL_SKIP 색이 없다. 틀리거나 상한이면 0
  //   f.add(id, pts, press) → 참 | 거짓   pts [x, y, …] 설계 px 유한수 짝수 개(빈 배열은 거짓), press 점마다 0~1 · 점 수와 같다. 틀리면 그 add 전체를 받지 않는다
  //   f.end(id) → 참 | 거짓               진행 중인 그 획을 끝냈으면 참
  //   f.erase(at, ids) → 지운 수          이 입력이 넣은 획 가운데 지금 at 장 목록에 있는 것 + at 장에서 진행 중인 이 입력의 획(취소)
  //   f.close()                           진행 중인 획을 끝내고 그 뒤로는 받지 않는다
  // 모델: 획은 포인터 획과 같은 꼴({id, tool, color, width, pts, press, box})이고 필압은 늘 있다(relay b 의 필압 칸 1). 진행 중인 획은 book.feedLive 하나다 —
  //   포인터의 book.live 와 따로라 서로 끊거나 섞지 않는다. 끝나지 않았는데 begin 이 오면 앞 획을 먼저 끝낸다. 점이 없는 획은 끝낼 때 버린다(목록·되돌리기에 넣지 않는다 — relay 는 e 를 내고 view 도 버린다).
  //   점은 r1 로 반올림하고 슬라이드 안으로 자른다 — 붙은 발표의 크기(attach size)를 모르면 0~V_COORD(view·load 가 받는 범위)로만. 필압은 포인터처럼 0.01 단위다.
  //   흔들림 보정(SMOOTH)·최소 간격(MIN_STEP)은 걸지 않는다(보내는 쪽이 다듬었다).
  // 상한: 포인터와 같은 LIMIT 를 함께 쓴다(feedRoom — 포인터의 진행 중인 획을 센다). 닿으면 begin 은 0, add 는 거짓이고 그 획을 거기까지로 끝내며
  //   붙은 발표가 있으면 도구 막대에 LIMIT_NOTE 를 남긴다(붙지 않았으면 알림이 없다).
  // 되돌리기: 끝난 획은 그 장의 commit 한 칸, erase 한 번이 한 칸이다(지운 것이 없으면 쌓지 않는다). 발표자가 되돌리기로 뺀 획은 목록에 없어 erase 가 세지 않고,
  //   다시 실행으로 돌아오면 다시 센다(같은 획 번호). 진행 중인 획의 취소는 포인터의 Esc 처럼 칸을 쌓지 않는다.
  //   erase 의 범위는 입력 객체 단위다 — 같은 key 로 feed 를 다시 부른 새 입력은 앞 입력의 획을 지우지 못한다. load 는 되살린 획에 새 번호를 매기므로
  //   같은 입력도 load 앞에 넣은 획은 지우지 못한다(새 번호는 이 입력이 넣은 번호가 아니다).
  //   발표자가 지우개로 그 장을 지우는 중(book.wiped)이면 끝난 획·지운 획을 그 목록에도 맞춘다 — 지우개를 뗄 때의 commit 이 호스트 입력을 덮지 않게.
  // 중계: 포인터와 같은 연산을 같은 차례로 낸다 — begin ["b", at, id, tool, color, width, 1], add ["a", id, pts, press], end ["e", id],
  //   erase ["d", at, [진행 중 취소 id]] 뒤 ["d", at, [지운 id…]]. relay 를 잇기 전에 시작한 진행 중인 획은 reset 에 실린다(resetOps).
  //   발표자가 그 장 목록 전체를 바꾸는 r(되돌리기·다시 실행·지우개 취소)·c(전부 지우기·모든 장 지우기)를 내면 진행 중인 획 id 를 다시 싣는다(feedTail·emitClear).
  //   포인터 획과 feed 획이 같은 장에서 겹쳐 진행되다 한쪽이 끝나면 받는 쪽 목록의 차례(시작한 차례)를 발표자의 차례(끝난 차례)로 r 로 맞춘다(emitOrder).
  //   셋 다 다른 출처의 진행 중인 획이 그 장에 있을 때만 연산을 더한다 — feed 를 쓰지 않으면 연산은 그대로다. 받는 쪽이 모르는 획이 목록에 있으면 reset 으로 넘긴다.
  // 붙은 발표(attach — book.host): 진행 중인 획은 들어오는 대로 다음 프레임에 .ink-live.ink-feed 에 그리고, 끝나면 같은 태스크에서 SVG 로 옮긴다.
  //   보이는 장이 아니어도·쉬는 화면(paused)이어도 받는다. 붙지 않았으면 모델만 바꾸고, 나중에 붙으면 끝난 획은 sync 로, 진행 중인 획은 붙자마자
  //   지금까지의 점 전체를 그린다(paintFeed — 붙은 뒤의 점부터가 아니라 획 전체).
  // 진행 중인 획의 수명: 발표를 뗄 때(detach)·load 는 포인터 settle 처럼 거기까지 확정한다(그 뒤 그 번호의 add·end 는 거짓 — 호스트는 새 획을 begin 한다).
  //   drop 은 입력을 닫는다(close — 확정은 놓는 판서에 한다).
  function feed(key) {
    const book = key ? bookFor(key) : null;
    if (book && book.feed) book.feed.close();
    const mine = new Set(); // 이 입력이 끝낸 획 번호 — erase 가 지울 수 있는 획
    let closed = !book;
    const hostFeed = () => book.host && book.host.feed;
    const tell = t => { const h = hostFeed(); if (h) h.note(t); };
    // settle 은 진행 중인 획을 거기까지 끝낸다(end·close·begin·상한·detach·load 가 부른다).
    function settle() {
      const s = book.feedLive;
      if (!s) return;
      book.feedLive = null;
      const i = s.at;
      delete s.at;
      emit(book, ["e", s.id]);
      const h = hostFeed();
      if (!s.pts.length) { if (h) h.clear(); return; }
      s.box = boxOf(s.pts);
      mine.add(s.id);
      commit(book, i, pageOf(book, i).list.concat([s]));
      emitOrder(book, i, book.live); // 포인터 획이 같은 장에서 진행 중이면 받는 쪽 차례를 맞춘다
      if (book.wiped && book.wiped.at === i) book.wiped.list.push(s);
      if (h) h.done(s, i);
    }
    function close() {
      if (closed) return;
      settle();
      closed = true;
      if (book.feed === inner) book.feed = null;
    }
    const inner = { settle, close };
    if (book) book.feed = inner;
    const finite = v => typeof v === "number" && Number.isFinite(v);
    return {
      begin(at, tool, color, width) {
        if (closed || !vInt(at, V_PAGE) || !vLook(tool, color, width) || (tool === "hl" && HL_SKIP.includes(color))) return 0;
        settle();
        if (!feedRoom(book, 1, 1)) { tell(LIMIT_NOTE); return 0; }
        const s = book.feedLive = { id: book.nextId++, tool, color, width, pts: [], press: [], box: null, at };
        if (book.out) book.out.known.add(s);
        emit(book, ["b", at, s.id, tool, color, width, 1]);
        return s.id;
      },
      add(id, ptsIn, pressIn) {
        const s = book && book.feedLive;
        if (closed || !s || id !== s.id || !Array.isArray(ptsIn) || !Array.isArray(pressIn)) return false;
        // 한 번 복사한 사본만 검사하고 읽는다 — 구멍 난 배열(every 가 건너뛴다)은 undefined 가 되어 거르고, getter·Proxy 가 두 번 읽힐 때 다른 값을 주어도 검사한 값을 쓴다
        const pts = Array.from(ptsIn), press = Array.from(pressIn);
        if (!pts.length || pts.length % 2 || !pts.every(finite)) return false;
        const n = pts.length / 2;
        if (press.length !== n || !press.every(v => finite(v) && v >= 0 && v <= 1)) return false;
        if (!feedRoom(book, 1, s.pts.length / 2 + n)) { tell(LIMIT_NOTE); settle(); return false; }
        const [W, H] = book.host && book.host.size ? book.host.size : [V_COORD, V_COORD];
        for (let k = 0; k < n; k++) {
          const x = r1(Math.max(0, Math.min(W, pts[2 * k]))), y = r1(Math.max(0, Math.min(H, pts[2 * k + 1]))), p = Math.round(press[k] * 100) / 100;
          s.pts.push(x, y);
          s.press.push(p);
          emitPoint(book, s, x, y, p);
        }
        const h = hostFeed();
        if (h) h.paint();
        return true;
      },
      end(id) {
        if (closed || !book.feedLive || book.feedLive.id !== id) return false;
        settle();
        return true;
      },
      erase(at, ids) {
        if (closed || !vInt(at, V_PAGE) || !Array.isArray(ids)) return 0;
        const want = new Set(Array.from(ids)), h = hostFeed(), s = book.feedLive; // add 와 같이 한 번 복사한 값만 본다(구멍은 undefined — 어느 획 번호와도 같지 않다)
        let n = 0;
        if (s && s.at === at && want.has(s.id)) { // 진행 중인 획은 취소한다(포인터의 Esc 와 같은 연산)
          book.feedLive = null;
          emit(book, ["d", at, [s.id]]);
          if (h) h.clear();
          n++;
        }
        const p = book.pages.get(at), gone = p ? p.list.filter(x => want.has(x.id) && mine.has(x.id)) : [];
        if (gone.length) {
          const out = new Set(gone);
          commit(book, at, p.list.filter(x => !out.has(x)));
          if (book.wiped && book.wiped.at === at) book.wiped.list = book.wiped.list.filter(x => !out.has(x));
          emit(book, ["d", at, gone.map(x => x.id)]);
          if (h) h.erased(gone);
          n += gone.length;
        }
        return n;
      },
      close,
    };
  }

  // ---- 받아 그리기(view — itda-markdown#108). 다른 발표 표면(청중 화면 — present.js 「두 화면 발표」)이 relay 의 묶음·레이저를 받아 슬라이드 위에 그린다.
  // 모델은 DOM 밖(장 번호 → 획 id 목록, id → 획)이라 붙이기(mount) 전·뗀 뒤에 온 연산도 남고, 붙이면 그 장들을 그린다. 없는 장의 판서는 모델에만 남는다.
  // 층은 발표자(attach)와 같다: 끝난 획은 그 장 .page 의 .ink-hl·.ink-pen SVG(경로는 dress — pathOf), 진행 중인 획은 .ink-live canvas 하나(그 획의 장으로 옮겨
  // 다닌다), 형광펜 층의 어두운 바탕 판정(slideDark → .ink-dark)도 같다. 레이저만 다르다: 창 전체가 아니라 그 장 .page 의 canvas(.ink-laser-page)라 배율·전환을 탄다.
  // apply·laser 는 모델만 바꾸고 그리기는 다음 프레임(rAF)에 한 번이다 — 묶음이 잦아도 프레임마다 한 번 그린다.
  // 전달 계약: 받는 쪽은 relay 가 낸 묶음을 낸 차례대로 한 번씩 받는다고 본다(relay 는 앞 묶음이 끝난 뒤에야 다음을 낸다). 연산에는 순번이 없어
  // 다시 온 묶음·빠진 묶음을 가려낼 수 없다 — 재전송에 대한 멱등은 보장하지 않는다. 호스트가 순서·한 번 전달을 보장하고 재전송하지 않으며, 빠졌거나 순서가 흐트러졌으면 보내는 쪽 relay 를 다시 이어 reset(전체 상태)으로만 되돌린다.
  // (b·s 는 이미 있는 id 면 버리고, e·d·r·c 는 다시 와도 결과가 같지만, a(점 추가)가 다시 오면 점이 겹친다.)
  // 다시 맞춤 신호: apply 는 적용했으면 true, 읽지 못하면 false, 받은 상태를 믿을 수 없게 되면 "reset" 을 돌려준다 — 호스트는 true 가 아니면 relay 를 다시
  // 부른다. "reset" 은 reset 묶음을 받을 때까지 계속 돌려준다(그동안 오는 연산도 할 수 있는 만큼 적용한다). 까닭:
  //   · 묶음이 입력 예산을 넘었다 — 그 묶음은 하나도 적용하지 않는다. 예산은 연산 종류를 가리지 않는 두 가지다: 문자열은 읽기(JSON.parse) 전 길이 V_CHARS,
  //     묶음은 「연산 수 + 연산 안 배열들의 원소 수」(a·s 의 점·필압, d·r 의 id 모두) 합계 V_ELEMS — 모델을 바꾸기 전에 센다.
  //   · 보관 상한(획 수 V_KEEP·점 수 V_POINTS·진행 중 획 V_LIVE)을 넘는다 — 먼저 지운 획(d·c 로 목록에서 빠진 끝난 획)을 오래된 것부터 버려 자리를 만들고,
  //     그래도 모자라면 그 연산을 버린다.
  //   · 모르는 id 를 가리키는 a·e·r — 앞 연산이 빠졌거나, 위에서 버린 지운 획을 되돌리기(r)가 되살리려 한다.
  // 받은 값은 숫자·범위만 받는다(색은 팔레트 번호 — 문자열 CSS 를 받지 않는다). 모양이 틀린 연산은 그 연산만 버린다(신호 없음 — 다시 받아도 같다).
  const V_PAGE = 1 << 16, V_ID = 2 ** 31, V_COORD = 1 << 14; // 받는 값의 범위
  // 상한: 발표자 상한(LIMIT)의 두 배까지 보관한다 — 지운 획을 되돌리기에 대비해 남기는 몫이다.
  const V_POINTS = LIMIT.points * 2, V_KEEP = LIMIT.strokes * 2, V_LIVE = 4;
  // 입력 예산: 묶음 하나가 발표자 상태 전체(reset — 20만 점의 좌표 40만·필압 20만 + 획마다 연산 하나)를 담을 수 있게 둔다. 글자 수는 좌표 한 개를
  // 「1279.5,」 일곱 글자로 잡은 크기의 두 배쯤이다
  const V_ELEMS = LIMIT.points * 4, V_CHARS = 8 << 20;
  const V_TRAIL = 240; // 레이저 꼬리 점 상한 — 중계는 RELAY_MS 마다 점 하나 이하(초당 30 점 이하)라 약 8초 분량으로, 획 길이 상한 LASER_SPAN(8초)과 맞먹는다
  const vInt = (v, top) => Number.isInteger(v) && v >= 0 && v <= top;
  const vCoords = a => Array.isArray(a) && a.length % 2 === 0 && a.every(v => typeof v === "number" && v >= 0 && v <= V_COORD);
  const vWeights = (a, n) => Array.isArray(a) && a.length === n && a.every(v => typeof v === "number" && v >= 0 && v <= 1);
  const vLook = (tool, color, width) => (tool === "pen" || tool === "hl") && vInt(color, COLORS.length - 1) && vInt(width, WIDTHS[tool].length - 1);
  const vIds = a => Array.isArray(a) && a.every(v => vInt(v, V_ID));
  // 보기 상태(z·m — 위 「중계」)의 받는 범위: 배율은 1~V_ZOOM, 확대의 옮김은 0 이하(확대한 덱이 원래 자리를 덮는다 — 정확한 가두기는 발표가 한다), 돋보기 반지름은 0 초과.
  const V_ZOOM = 8;
  const vNum = (v, lo, hi) => typeof v === "number" && v >= lo && v <= hi;
  function view() {
    const strokes = new Map(), lists = new Map(); // id → {page, tool, color, width, pts, press|null, done} · 장 → [id…](그리는 차례)
    const live = new Set();                       // 끝나지 않은 획 id(받은 차례)
    const layers = new Map(), paths = new Map();  // 장 → {pg, hl, pen, dark} · id → SVG path
    const dirty = new Set(), ended = new Set();   // 다시 그릴 장 · 이번 프레임에 끝난 획
    const spot = { at: null, off: 0, trail: [], el: null, ctx: null, raf: 0 }; // off: 레이저 없음을 받은 시각(끝 빛이 옅어지는 중) · 0 이면 켜져 있다
    const removed = new Set(); // 지운 획 — 목록에서 빠진 끝난 획 id(빠진 차례 — 앞이 오래된 것). 보관 상한에 닿으면 앞에서부터 버린다
    let m = null, raf = 0, liveStale = false, points = 0, liveEl = null, lctx = null, stale = false;
    // 받은 보기 상태(확대 {i, k, x, y}·돋보기 {i, x, y, r, k} — 없으면 null). 그리는 것은 붙인 발표다(mount 의 o.view() — 바뀔 때마다 부른다).
    // 붙기 전에 받은 값도 남아, 붙이면 한 번 알린다.
    let zoom = null, loupe = null;
    function viewChanged() { if (m && m.view) m.view(); }

    // ---- 모델
    function add(page, id, s) {
      s.page = page;
      strokes.set(id, s);
      let l = lists.get(page);
      if (!l) lists.set(page, l = []);
      l.push(id);
      points += s.pts.length / 2;
      if (!s.done) { live.add(id); liveStale = true; }
      dirty.add(page);
    }
    function forget(id) {
      const s = strokes.get(id);
      if (!s) return;
      strokes.delete(id);
      paths.delete(id);
      live.delete(id);
      removed.delete(id);
      ended.delete(id);
      points -= s.pts.length / 2;
      liveStale = true;
    }
    function clearModel() {
      for (const i of lists.keys()) dirty.add(i);
      strokes.clear(); lists.clear(); live.clear(); paths.clear(); ended.clear(); removed.clear();
      points = 0;
      liveStale = true;
    }
    // setList 는 장 i 의 목록을 next 로 바꾸고 지운 획 표(removed)를 맞춘다 — 빠진 끝난 획은 표 끝(가장 새것)에, 다시 든 획은 표에서 뺀다.
    function setList(i, next) {
      const keep = new Set(next);
      for (const id of lists.get(i) || []) if (!keep.has(id)) { const s = strokes.get(id); if (s && s.done) { removed.delete(id); removed.add(id); } }
      for (const id of next) removed.delete(id);
      lists.set(i, next);
      liveStale = true;
      dirty.add(i);
    }
    // fits 는 획 n 개·점 k 개를 더 보관할 자리를 만든다 — 모자라면 지운 획을 오래된 것부터 버린다. 그래도 모자라면 거짓(다시 맞춤 신호를 단다).
    function fits(n, k) {
      for (const id of removed) {
        if (strokes.size + n <= V_KEEP && points + k <= V_POINTS) break;
        forget(id);
      }
      if (strokes.size + n <= V_KEEP && points + k <= V_POINTS) return true;
      stale = true;
      return false;
    }
    // pushAll 은 src 를 dst 끝에 붙인다 — 인자 펼치기(push(...src))는 긴 배열에서 엔진의 인자 수 한도를 넘는다.
    function pushAll(dst, src) { for (let j = 0; j < src.length; j++) dst.push(src[j]); }
    function op1(op) {
      if (!Array.isArray(op)) return;
      const [kind, a, b, c] = op;
      switch (kind) {
        case "b": { // 획 시작
          const [, page, id, tool, color, width, pressed] = op;
          if (!vInt(page, V_PAGE) || !vInt(id, V_ID) || strokes.has(id) || !vLook(tool, color, width) || (pressed !== 0 && pressed !== 1)) return;
          if (live.size >= V_LIVE) { stale = true; return; } // 발표자의 진행 중 획은 출처마다 하나(포인터·호스트 입력 — 둘)라 V_LIVE 는 넉넉하다
          if (fits(1, 0)) add(page, id, { tool, color, width, pts: [], press: pressed ? [] : null, done: false });
          return;
        }
        case "a": { // 점 추가
          const s = strokes.get(a);
          if (!vInt(a, V_ID) || !vCoords(b) || !b.length) return;
          if (!s) { stale = true; return; } // 그 획의 b 를 받지 못했다
          if (s.done || (s.press && !vWeights(c, b.length / 2))) return;
          if (!fits(0, b.length / 2)) return;
          pushAll(s.pts, b);
          if (s.press) pushAll(s.press, c);
          points += b.length / 2;
          liveStale = true;
          return;
        }
        case "e": { // 획 끝 — 점 없는 획은 그릴 것이 없어 버린다(발표자는 첫 점 없이 획을 끝내지 않는다)
          if (!vInt(a, V_ID)) return;
          const s = strokes.get(a);
          if (!s) { stale = true; return; }
          if (s.done) return;
          if (!s.pts.length) { const l = lists.get(s.page); forget(a); if (l) setList(s.page, l.filter(id => id !== a)); return; }
          s.done = true;
          live.delete(a);
          liveStale = true;
          ended.add(a);
          return;
        }
        case "d": { // 삭제 — 끝난 획은 되돌리기(r)가 id 로 되살리므로 지운 획 표에 남긴다. 끝나지 않은 획(그리다 취소)은 버린다
          if (!vInt(a, V_PAGE) || !vIds(b) || !lists.has(a)) return;
          const gone = new Set(b);
          for (const id of b) { const s = strokes.get(id); if (s && !s.done && s.page === a) forget(id); }
          setList(a, lists.get(a).filter(id => !gone.has(id)));
          return;
        }
        case "r": { // 그 장의 목록을 이 차례로(되돌리기·다시 실행) — 다른 장의 id·겹친 id 는 뺀다. 모르는 id 는 빼고 다시 맞춤 신호를 단다
          if (!vInt(a, V_PAGE) || !vIds(b)) return;
          const seen = new Set();
          setList(a, b.filter(id => {
            const s = strokes.get(id);
            if (!s) { stale = true; return false; }
            if (s.page !== a || seen.has(id)) return false;
            seen.add(id);
            return true;
          }));
          return;
        }
        case "c": // 장 지우기 — 끝난 획은 되돌리기(r)를 위해 지운 획 표에 남긴다
          if (!vInt(a, V_PAGE) || !lists.has(a)) return;
          setList(a, []);
          return;
        case "s": { // 획 전체(reset 안)
          const [, page, id, tool, color, width, pts, press, done] = op;
          if (!vInt(page, V_PAGE) || !vInt(id, V_ID) || strokes.has(id) || !vLook(tool, color, width) || !vCoords(pts) || (done !== 0 && done !== 1)) return;
          if (done === 1 && !pts.length) return;
          if (press !== 0 && !vWeights(press, pts.length / 2)) return;
          if (!done && live.size >= V_LIVE) { stale = true; return; }
          if (fits(1, pts.length / 2)) add(page, id, { tool, color, width, pts: pts.slice(), press: press === 0 ? null : press.slice(), done: done === 1 });
          return;
        }
        case "z": { // 확대(보기 상태) — 칸이 없으면 원래 크기. 모양이 틀리면 그 연산만 버린다(앞 값 그대로)
          if (op.length === 1) { zoom = null; return; }
          const [, page, k, x, y] = op;
          if (!vInt(page, V_PAGE) || !vNum(k, 1, V_ZOOM) || !vNum(x, -V_COORD * V_ZOOM, 0) || !vNum(y, -V_COORD * V_ZOOM, 0)) return;
          zoom = k > 1 ? { i: page, k, x, y } : null;
          return;
        }
        case "m": { // 돋보기(보기 상태) — 칸이 없으면 없음
          if (op.length === 1) { loupe = null; return; }
          const [, page, x, y, r, k] = op;
          if (!vInt(page, V_PAGE) || !vNum(x, 0, V_COORD) || !vNum(y, 0, V_COORD) || !vNum(r, 0, V_COORD) || !r || !vNum(k, 1, V_ZOOM)) return;
          loupe = { i: page, x, y, r, k };
          return;
        }
        default:
      }
    }
    // tooBig 은 묶음이 입력 예산(머리 주석 — 연산 수 + 연산 안 배열들의 원소 수)을 넘는가다. 연산 종류·모양은 보지 않는다 — 어느 자리의 배열이든 센다.
    // 원소를 훑지 않고 길이만 더하므로 비용은 연산 수에 비례하고, 연산 수도 예산에 들어 있다.
    function tooBig(ops) {
      if (ops.length > V_ELEMS) return true;
      let n = ops.length;
      for (const op of ops) {
        if (!Array.isArray(op)) continue;
        n += op.length;
        if (n > V_ELEMS) return true; // 칸이 아주 많은 연산은 칸을 훑기 전에 거른다
        for (const f of op) if (Array.isArray(f)) n += f.length;
        if (n > V_ELEMS) return true;
      }
      return false;
    }
    // apply 는 묶음 하나를 받는다 — relay 가 낸 JSON 문자열이나 그 객체. k 가 "reset" 이면 지금 모델을 버리고 묶음으로 바꾼다.
    // 돌려주는 값: true 적용함 · false 읽지 못함 · "reset" 다시 맞춤이 필요하다(머리 주석 「다시 맞춤 신호」). true 가 아니면 호스트는 relay 를 다시 부른다.
    function apply(batch) {
      let b = batch;
      if (typeof b === "string") {
        if (b.length > V_CHARS) { stale = true; return "reset"; } // 읽기 전에 거른다 — 하나도 적용하지 않는다
        try { b = JSON.parse(b); } catch (e) { return false; }
      }
      if (!b || typeof b !== "object" || !Array.isArray(b.ops)) return false;
      if (tooBig(b.ops)) { stale = true; return "reset"; } // 하나도 적용하지 않는다
      const z0 = zoom, m0 = loupe;
      if (b.k === "reset") { clearModel(); stale = false; zoom = loupe = null; }
      for (const op of b.ops) op1(op);
      queue();
      // 보기 상태가 바뀌었으면 같은 묶음의 판서를 먼저 그린 뒤 알린다 — 돋보기는 그때의 장을 복사하므로, 판서가 다음 프레임에 그려지면 사본에 빠진다(리뷰 1회차)
      if (!sameView(z0, zoom) || !sameView(m0, loupe)) { if (m) flush(); viewChanged(); }
      return stale ? "reset" : true;
    }
    function sameView(a, b) { return a === b || !!(a && b && a.i === b.i && a.k === b.k && a.x === b.x && a.y === b.y && a.r === b.r); }
    function reset() {
      clearModel();
      stale = false;
      spot.trail = [];
      spot.at = null; // 다시 맞춤은 옅어지지 않고 곧바로 지운다
      spot.off = 0;
      laser(-1, 0, 0, false);
      const had = zoom || loupe;
      zoom = loupe = null;
      if (had) viewChanged();
      queue();
    }

    // ---- 그리기(프레임마다 한 번)
    function layerOf(i) {
      let l = layers.get(i);
      if (l) return l;
      const pg = m && m.slides()[i];
      if (!pg) return null;
      const [W, H] = m.size, dark = slideDark(pg, W, H);
      l = { pg, hl: svgLayer("ink-hl" + (dark ? " ink-dark" : ""), W, H), pen: svgLayer("ink-pen", W, H), dark };
      pg.appendChild(l.hl);
      pg.appendChild(l.pen);
      layers.set(i, l);
      return l;
    }
    function pathFor(id, s) {
      let p = paths.get(id);
      if (!p) { p = document.createElementNS(SVG_NS, "path"); dress(p, s); paths.set(id, p); }
      return p;
    }
    // paintPage 는 장 i 의 SVG 층을 목록에 맞춘다 — 끝난 획만, 목록 차례로(경로 요소는 획마다 하나를 다시 쓴다).
    function paintPage(i) {
      const list = lists.get(i);
      const l = list && list.length ? layerOf(i) : layers.get(i);
      if (!l) return;
      l.hl.textContent = "";
      l.pen.textContent = "";
      if (list) for (const id of list) {
        const s = strokes.get(id);
        if (s && s.done && s.pts.length) (s.tool === "hl" ? l.hl : l.pen).appendChild(pathFor(id, s));
      }
    }
    const scaleNow = () => (m && m.scale()) || 1;
    // 뒷버퍼 해상도는 확대(집어 확대)를 뺀 배율(m.res — 없으면 scale)로 잡는다 — 확대 배율까지 곱하면 canvas 넓이 한도를 넘는다. 레이저 굵기는 보이는 배율(scale)로 나눈다
    const resNow = () => (m && m.res && m.res()) || scaleNow();
    function fitCanvas(c, x) {
      const [W, H] = m.size, k = resNow() * (window.devicePixelRatio || 1), bw = Math.round(W * k), bh = Math.round(H * k);
      if (c.width !== bw || c.height !== bh) { c.width = bw; c.height = bh; }
      x.setTransform(k, 0, 0, k, 0, 0);
    }
    // paintLive 는 끝나지 않은 획을 발표자 paintLive 와 같은 경로·색으로 다시 그린다. canvas 는 하나이고 가장 늦게 시작한 진행 중 획의 장으로 옮긴다.
    // 발표자 쪽은 포인터 획과 호스트 입력(feed) 획이 동시에 진행될 수 있다(진행 중 획은 출처마다 하나 — 둘). 이 canvas 는 그 장의 진행 중 획을 모두 그리지만:
    //   · 두 획이 다른 장이면 늦게 시작한 획의 장만 진행 중으로 그린다 — 다른 장의 진행 중 획은 그 장의 획이 끝나거나 다시 그 장이 될 때 그린다.
    //   · 같은 장에서 펜과 형광펜이 함께 진행되면 canvas 의 형광펜 표지(혼합·투명도)를 마지막 획 하나가 정한다 — 다른 쪽은 끝날 때까지 모양이 다르다.
    // 끝난 획은 SVG 로 옮겨 발표자와 같은 그림이 된다.
    function paintLive() {
      liveStale = false;
      if (!m) return;
      let last = null;
      for (const id of live) { const s = strokes.get(id); if (s && s.pts.length && (lists.get(s.page) || []).includes(id)) last = s; }
      const l = last && layerOf(last.page);
      if (!l) { if (lctx && liveEl) lctx.clearRect(0, 0, m.size[0], m.size[1]); return; }
      if (!liveEl) { liveEl = document.createElement("canvas"); lctx = liveEl.getContext ? liveEl.getContext("2d") : null; }
      const hl = last.tool === "hl";
      liveEl.className = "ink-live" + (hl ? " ink-live-hl" : "") + (hl && l.dark ? " ink-dark" : "");
      if (liveEl.parentNode !== l.pg) l.pg.appendChild(liveEl);
      if (!lctx) return;
      fitCanvas(liveEl, lctx);
      lctx.lineCap = "round";
      lctx.lineJoin = "round";
      lctx.clearRect(0, 0, m.size[0], m.size[1]);
      for (const id of lists.get(last.page)) {
        const s = strokes.get(id);
        if (!s || s.done || !s.pts.length) continue;
        const p = new window.Path2D(pathOf(s));
        lctx.strokeStyle = lctx.fillStyle = COLORS[s.color];
        if (filled(s)) lctx.fill(p);
        else { lctx.lineWidth = widthOf(s); lctx.stroke(p); }
      }
    }
    // frame 은 모인 바뀜을 한 번에 그린다. 끝난 획이 그 장 목록의 맨 끝이면 경로 하나만 붙이고(발표자 finish 와 같다), 아니면 그 장을 다시 맞춘다.
    // 끝난 획을 SVG 로 옮기는 것과 canvas 를 다시 그리는 것이 같은 프레임이라 두 층이 함께 그려지는 틈이나 빈 틈이 없다.
    function frame() {
      raf = 0;
      if (!m) return;
      const drawn = new Set(dirty); // SVG 층이 바뀌는 장 — 끝에 붙인 발표에 알린다(m.painted)
      for (const id of ended) {
        const s = strokes.get(id);
        if (!s) continue;
        drawn.add(s.page);
        if (dirty.has(s.page)) continue;
        const list = lists.get(s.page) || [], l = list[list.length - 1] === id ? layerOf(s.page) : null;
        if (l) (s.tool === "hl" ? l.hl : l.pen).appendChild(pathFor(id, s));
        else dirty.add(s.page);
      }
      ended.clear();
      for (const i of dirty) paintPage(i);
      dirty.clear();
      if (liveStale) paintLive();
      if (drawn.size && m.painted) m.painted(drawn); // 장의 사본을 쥔 쪽(돋보기)이 새 판서로 다시 만든다
    }
    function queue() {
      if (!m || raf) return;
      if (window.requestAnimationFrame) raf = window.requestAnimationFrame(frame);
      else frame();
    }

    // ---- 레이저: 마지막 값 + 사라지는 꼬리. 발표자 drawLaser 와 같은 색·굵기·크기(화면 px — 배율로 나눈다)다. 지금 장에 있고 쉬는 화면이 아닐 때만 보인다.
    function laser(i, x, y, line) {
      const on = Number.isInteger(i) && i >= 0 && i <= V_PAGE && typeof x === "number" && typeof y === "number" && x >= 0 && y >= 0 && x <= V_COORD && y <= V_COORD;
      // 받을 때도 꼬리를 줄인다 — 다 사라진 획과 오래된 점을 빼고(발표자와 같은 laserKeep) V_TRAIL 개만 남긴다. 붙지 않은 동안은 꼬리를 쌓지 않고
      // 마지막 위치만 둔다(그릴 프레임이 없다)
      const now = performance.now();
      spot.trail = m ? laserKeep(spot.trail, now) : [];
      // 레이저 없음은 끝 빛을 곧바로 지우지 않고 그 자리에서 LASER_TIP_FADE 동안 옅어지게 한다(drawSpot) — 발표자는 끝 빛이 다 사라진 뒤에 보내므로
      // 청중 끝 빛은 그만큼(중계 지연 + LASER_TIP_FADE) 늦게 사라진다
      const was = spot.at && !spot.off ? spot.at : null;
      if (!on) { if (was) spot.off = now; }
      else {
        spot.off = 0;
        // 장이 바뀌면 꼬리를 비운다 — 지금 점이 없어도(꺼짐을 거쳐 넘긴 장) 꼬리 끝 점의 장으로 본다(발표자 slide 도 꼬리를 비운다)
        const tail = spot.trail[spot.trail.length - 1];
        if ((spot.at && spot.at.i !== i) || (tail && tail.i !== i)) spot.trail = [];
        // 자취는 선(line) 참인 점만 쌓는다 — 선 거짓(누르지 않은 움직임·끌기 전 누르기)은 끝 빛만 보인다(발표자와 같은 규칙). 앞 점이 선이 아니었으면 새 획이다.
        // 발표자는 누른 뒤 LASER_DRAG 를 넘기 전의 점도 획 앞부분으로 넣지만 그 점들은 선 거짓으로 왔으므로, 청중 획은 그 짧은 앞부분이 빠진다.
        if (m && line) spot.trail.push({ x, y, t: now, brk: !(was && was.line), i });
        if (spot.trail.length > V_TRAIL) spot.trail.splice(0, spot.trail.length - V_TRAIL);
        spot.at = { i, x, y, line: !!line };
      }
      wakeSpot();
    }
    function wakeSpot() { if (m && !spot.raf && window.requestAnimationFrame) spot.raf = window.requestAnimationFrame(drawSpot); }
    function drawSpot() {
      spot.raf = 0;
      if (!m) return;
      const now = performance.now(), ta = spot.off ? laserTipFade(spot.off, now) : 1;
      if (spot.at && ta <= 0) { spot.at = null; spot.off = 0; } // 레이저 없음을 받은 뒤 다 옅어졌다
      const at = spot.at;
      spot.trail = laserKeep(spot.trail, now);
      if (m.paused()) spot.trail = []; // 쉬는 화면 동안의 자취는 남기지 않는다(발표자 drawLaser 와 같다)
      // 꼬리는 장이 바뀌면 비우지만(laser), 그릴 때도 점마다 장을 본다 — 지금 장의 점만 잇는다
      const i = m.idx(), pg = m.slides()[i], here = !m.paused() && (at ? at.i === i : spot.trail.some(t => t.i === i));
      if (!here || !pg) { if (spot.ctx) spot.ctx.clearRect(0, 0, m.size[0], m.size[1]); return; }
      if (!spot.el) { spot.el = document.createElement("canvas"); spot.el.className = "ink-laser-page"; spot.ctx = spot.el.getContext ? spot.el.getContext("2d") : null; }
      if (spot.el.parentNode !== pg) pg.appendChild(spot.el);
      const c = spot.ctx;
      if (!c) return;
      fitCanvas(spot.el, c);
      c.clearRect(0, 0, m.size[0], m.size[1]);
      // 다른 장의 점은 빼고 그 앞뒤를 잇지 않는다. 모양은 발표자와 같은 paintLaser 다(설계 px 라 굵기는 배율로 나눈다)
      const pts = [];
      let cut = false;
      for (const t of spot.trail) {
        if (t.i !== i) { cut = true; continue; }
        pts.push({ x: t.x, y: t.y, t: t.t, brk: t.brk || cut });
        cut = false;
      }
      paintLaser(c, pts, at && { x: at.x, y: at.y, a: ta }, now, 1 / scaleNow());
      if (spot.trail.length || (at && spot.off)) wakeSpot();
    }

    // ---- 붙이기. o = { slides()(장 .page 들 — 장 번호 차례), size: [w, h](설계 px), scale()(화면 배율 — 확대 포함), idx()(지금 장), paused()(검은 화면 등 — 레이저를 숨긴다),
    //   res()(canvas 뒷버퍼 배율 — 확대를 뺀 값, 없으면 scale), view()(받은 보기 상태 — zoom()·loupe() — 가 바뀌면 부른다, 없어도 된다),
    //   painted(장 번호 Set)(그 장들의 끝난 획 SVG 층을 그린 뒤 부른다, 없어도 된다) }
    function unmount() {
      if (raf && window.cancelAnimationFrame) window.cancelAnimationFrame(raf);
      if (spot.raf && window.cancelAnimationFrame) window.cancelAnimationFrame(spot.raf);
      raf = spot.raf = 0;
      for (const l of layers.values()) { l.hl.remove(); l.pen.remove(); }
      layers.clear();
      if (liveEl) liveEl.remove();
      if (spot.el) spot.el.remove();
      spot.trail = []; // 붙지 않은 동안은 마지막 위치만 둔다
      m = null;
    }
    function mount(o) {
      unmount();
      m = o;
      for (const i of lists.keys()) dirty.add(i);
      ended.clear();
      liveStale = true;
      queue();
      wakeSpot();
      if (zoom || loupe) viewChanged(); // 붙기 전에 받은 보기 상태
    }
    // resize 는 배율이 바뀐 뒤(fit) — canvas 뒷버퍼를 맞춰 다시 그린다. wake 는 장·쉬는 화면이 바뀐 뒤 — 레이저를 다시 본다.
    function resize() { if (m) { paintLive(); wakeSpot(); } }
    // flush 는 기다리는 프레임을 지금 그린다(호스트가 곧바로 화면을 찍을 때).
    function flush() { if (raf && window.cancelAnimationFrame) window.cancelAnimationFrame(raf); raf = 0; frame(); }
    // needsReset 은 다시 맞춤을 기다리는가(apply 가 "reset" 을 돌려준 뒤 reset 묶음 전까지)다. held 는 보관량이다(시험·진단용).
    // zoom·loupe 는 받은 보기 상태의 사본이다(없으면 null) — 어느 장의 것인지(i)는 부른 쪽이 지금 장과 견준다.
    return { apply, laser, reset, mount, unmount, resize, wake: wakeSpot, flush, ids: i => (lists.get(i) || []).slice(), mounted: () => !!m, needsReset: () => stale,
      zoom: () => zoom && { ...zoom }, loupe: () => loupe && { ...loupe },
      held: () => ({ strokes: strokes.size, points, live: live.size, removed: removed.size, trail: spot.trail.length }) };
  }

  // ---- 발표에 붙이기. o = { root, deck, size: [w, h](설계 px), book, slides()(복제된 .page 들), idx(), scale(), paused()(라이트박스·한눈에 보기·검은 화면),
  //   click(target, button, x, own, y)(레이저의 클릭 — 링크·가장자리 넘김·크게 보기, x·y 는 누른 자리의 창 좌표, own 은 아래 onUp), eatClick()(뒤따르는 click 을 먹는다), wake()(도구가 바뀌면 커서 숨김을 다시 판단),
  //   penOnly(참이면 pointerType "pen" 만 판서 — itda-markdown#100. 시작 값이고 발표 중에는 돌려준 setPenOnly(b) 로 바꾼다), settleTransition()(진행 중인 장 넘김 전환을 곧바로 끝낸다 — itda-markdown#105, 없어도 된다),
  //   집어 확대·돋보기(itda-markdown#161 — 모두 없어도 된다): scale() 은 확대를 곱한 보이는 배율이고 res() 는 canvas 뒷버퍼 배율(확대를 뺀 값 — 없으면 scale),
  //   busy()(참이면 발표가 그 포인터를 쓴다 — 집기·확대 중 이동. 새 판서 입력을 시작하지 않는다), loupe(p)(돋보기 도구의 누른 자리 p(설계 px) — 뗐으면 null),
  //   flick(dir)(돋보기 누르기를 빠르게 좌·우로 밀어 뗐다 — 1 다음·-1 이전. 돋보기는 그 전에 loupe(null) 로 거뒀다. 없으면 밀기를 재지 않는다) }
  function attach(o) {
    const { root, deck, book } = o, [W, H] = o.size;
    const mac = /Mac/.test(window.navigator ? window.navigator.platform : "");
    const pref = { pen: { color: 0, width: 1 }, hl: { color: 2, width: 1 } }; // 도구마다 색·굵기를 따로 기억한다(발표 하나 동안)
    const layers = new Map(), paths = new Map();
    let tool = "", stroke = null, smoothed = null, wiped = null, press = null, slideAt = -1, note = "", pointer = null, liveRaf = 0;
    let lens = false, heldT = 0, heldKind = ""; // 돋보기 누르기({x, y(누른 창 좌표), at(누른 입력 시각 — stamp)} — 없으면 false) · 쥔 포인터를 잡은 시각·종류(pointerType)
    let barEl = null, rowEl = null, noteEl = null, toolBtns = {}, swatches = [], widthBtns = [], undoBtn = null, redoBtn = null, clearBtn = null;
    // 모든 장 지우기: 확인 칸·자동 닫힘 타이머, 「전부 지우기」 길게 누르기({id, x, y, fired, t})·뒤따르는 click 먹기
    let askEl = null, askT = 0, hold = null, holdEat = false, holdEatT = 0;
    // cursor 는 끝 빛 자리다. tipFrom 은 끝 빛이 옅어지기 시작하는 시각(누르는 동안은 보지 않는다), tipUp 은 뗀 뒤 옅어지는 중인가다.
    let raf = 0, cursor = null, trail = [], tipFrom = 0, tipUp = false;

    const live = el("canvas", "ink-live");
    const ctx = live.getContext ? live.getContext("2d") : null;
    const laser = el("canvas", "ink-laser");
    const lctx = laser.getContext ? laser.getContext("2d") : null;
    root.appendChild(laser);
    buildBar();

    function el(tag, cls, text) {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text != null) e.textContent = text;
      return e;
    }
    const pageNow = () => o.slides()[o.idx()];
    const dpr = () => window.devicePixelRatio || 1;

    // ---- 끝난 획: SVG 층
    const layerSvg = cls => svgLayer(cls, W, H);
    function layerOf(i) {
      let l = layers.get(i);
      if (l) return l;
      const pg = o.slides()[i];
      const dark = slideDark(pg, W, H);
      l = { hl: layerSvg("ink-hl" + (dark ? " ink-dark" : "")), pen: layerSvg("ink-pen"), dark };
      pg.appendChild(l.hl);
      pg.appendChild(l.pen);
      layers.set(i, l);
      return l;
    }
    function pathFor(s) {
      let p = paths.get(s);
      if (p) return p;
      p = document.createElementNS(SVG_NS, "path");
      dress(p, s);
      paths.set(s, p);
      return p;
    }
    // sync 는 슬라이드 i 의 층을 모델에 맞춘다(되돌리기·전부 지우기·시작). 경로는 획마다 하나를 다시 쓴다 — 획을 끝낼 때는 부르지 않는다(appendChild 하나).
    function sync(i) {
      if (!o.slides()[i]) return; // 문서가 줄어 없는 장의 판서는 모델에만 남는다
      const l = layerOf(i), list = pageOf(book, i).list;
      l.hl.textContent = "";
      l.pen.textContent = "";
      for (const s of list) (s.tool === "hl" ? l.hl : l.pen).appendChild(pathFor(s));
    }

    // ---- 진행 중인 획: canvas
    // 뒷버퍼는 확대(집어 확대)를 뺀 배율로 잡는다(o.res) — 확대 배율까지 곱하면 canvas 넓이 한도를 넘는다. 확대 중 그리는 획은 끝나 SVG 가 되기 전까지 그만큼 덜 또렷하다
    function fitLive() {
      if (!ctx) return;
      const k = ((o.res ? o.res() : o.scale()) || 1) * dpr(), bw = Math.round(W * k), bh = Math.round(H * k);
      if (live.width !== bw || live.height !== bh) { live.width = bw; live.height = bh; }
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
    }
    function fitLaser() {
      if (!lctx) return;
      const k = dpr(), bw = Math.round(root.clientWidth * k), bh = Math.round(root.clientHeight * k);
      if (laser.width !== bw || laser.height !== bh) { laser.width = bw; laser.height = bh; }
      lctx.setTransform(k, 0, 0, k, 0, 0);
    }
    function clearLive() {
      if (liveRaf && window.cancelAnimationFrame) window.cancelAnimationFrame(liveRaf);
      liveRaf = 0;
      if (ctx) ctx.clearRect(0, 0, W, H);
    }
    // paintLive 는 진행 중인 획 전체를 끝난 획과 같은 경로로 다시 그린다 — 조각을 덧그리면 끝부분이 끝난 획과 달라진다. 입력이 아니라 프레임마다 한 번이다
    // (스파이크: 2천 획 위 긴 획의 전체 다시 그리기가 p50 17ms). 형광펜은 불투명하게 그리고 투명도·혼합은 canvas 요소(present.css)에 있다.
    function paintLive() {
      clearLive();
      const s = stroke;
      if (!ctx || !s) return;
      const p = new window.Path2D(pathOf(s));
      ctx.strokeStyle = ctx.fillStyle = COLORS[s.color];
      if (filled(s)) ctx.fill(p);
      else { ctx.lineWidth = widthOf(s); ctx.stroke(p); }
    }
    function queueLive() {
      if (liveRaf) return;
      if (window.requestAnimationFrame) liveRaf = window.requestAnimationFrame(paintLive);
      else paintLive();
    }
    // ---- 호스트 입력(feed)의 진행 중인 획: 포인터 canvas 와 따로인 canvas 하나(.ink-live.ink-feed). 그 획의 장 .page 에 붙는다 — 보이는 장이 아니어도 된다.
    // 포인터 paintLive 와 같은 경로·색으로 프레임마다 한 번 전체를 다시 그린다. 그 장이 발표에 없으면(문서가 줄었다) 그리지 않고 모델에만 둔다.
    const feedEl = el("canvas", "ink-live ink-feed");
    const fctx = feedEl.getContext ? feedEl.getContext("2d") : null;
    let feedRaf = 0;
    function clearFeed() {
      if (feedRaf && window.cancelAnimationFrame) window.cancelAnimationFrame(feedRaf);
      feedRaf = 0;
      if (fctx) fctx.clearRect(0, 0, W, H);
    }
    function paintFeed() {
      clearFeed();
      const s = book.feedLive, pg = s && o.slides()[s.at];
      if (!pg) return;
      const hl = s.tool === "hl", l = layerOf(s.at);
      feedEl.className = "ink-live ink-feed" + (hl ? " ink-live-hl" : "") + (hl && l.dark ? " ink-dark" : "");
      if (feedEl.parentNode !== pg) pg.appendChild(feedEl);
      if (!fctx || !s.pts.length) return;
      const k = ((o.res ? o.res() : o.scale()) || 1) * dpr(), bw = Math.round(W * k), bh = Math.round(H * k);
      if (feedEl.width !== bw || feedEl.height !== bh) { feedEl.width = bw; feedEl.height = bh; }
      fctx.setTransform(k, 0, 0, k, 0, 0);
      fctx.lineCap = "round";
      fctx.lineJoin = "round";
      const p = new window.Path2D(pathOf(s));
      fctx.strokeStyle = fctx.fillStyle = COLORS[s.color];
      if (filled(s)) fctx.fill(p);
      else { fctx.lineWidth = widthOf(s); fctx.stroke(p); }
    }
    function queueFeed() {
      if (feedRaf) return;
      if (window.requestAnimationFrame) feedRaf = window.requestAnimationFrame(paintFeed);
      else paintFeed();
    }
    // feedHost 는 호스트 입력(feed)이 부른다 — paint 점이 들었다 · done(s, i) 획이 끝났다(같은 태스크에서 SVG 로 옮기고 canvas 를 지운다) ·
    // clear 진행 중인 획이 사라졌다(점 없는 끝·취소) · erased(획들) 끝난 획을 지웠다 · note(글) 도구 막대 알림.
    // 지운 획은 경로 요소만 뗀다 — 발표자가 그 장을 지우개로 지우는 중이면 sync 가 지우개로 뗀 경로를 되살리므로 다시 맞추지 않는다.
    const feedHost = {
      paint: queueFeed,
      done(s, i) {
        clearFeed();
        if (!o.slides()[i]) return;
        const l = layerOf(i);
        (s.tool === "hl" ? l.hl : l.pen).appendChild(pathFor(s));
        paintBar();
      },
      clear: clearFeed,
      erased(list) {
        for (const s of list) { const e = paths.get(s); if (e) e.remove(); }
        paintBar();
      },
      note: t => setNote(t),
    };

    function placeLive(hl) {
      const pg = pageNow();
      if (!pg) return;
      const l = layerOf(o.idx());
      live.className = "ink-live" + (hl ? " ink-live-hl" : "") + (hl && l.dark ? " ink-dark" : "");
      if (live.parentNode !== pg) pg.appendChild(live);
      fitLive();
    }

    // ---- 그리기
    function toDesign(e) {
      const r = deck.getBoundingClientRect(), s = o.scale() || 1;
      return { x: (e.clientX - r.left) / s, y: (e.clientY - r.top) / s };
    }
    const inSlide = p => p.x >= 0 && p.y >= 0 && p.x <= W && p.y <= H;
    function addPoint(p, pressure) {
      const x = r1(Math.max(0, Math.min(W, p.x))), y = r1(Math.max(0, Math.min(H, p.y))), s = stroke, n = s.pts.length;
      if (n && Math.hypot(x - s.pts[n - 2], y - s.pts[n - 1]) < MIN_STEP) return;
      if (!room(book, 1, n / 2 + 1)) { setNote(LIMIT_NOTE); finish(); return; }
      s.pts.push(x, y);
      if (s.press) s.press.push(Math.round(pressure * 100) / 100);
      emitPoint(book, s, x, y, s.press ? s.press[s.press.length - 1] : 0);
      queueLive();
    }
    function begin(e, p) {
      if (!room(book, 1, 1)) { setNote(LIMIT_NOTE); return; }
      placeLive(tool === "hl");
      const pen = e.pointerType === "pen";
      stroke = book.live = { id: book.nextId++, tool, color: pref[tool].color, width: pref[tool].width, pts: [], press: pen ? [] : null, box: null, at: o.idx() };
      if (book.out) book.out.known.add(stroke);
      emit(book, ["b", stroke.at, stroke.id, tool, stroke.color, stroke.width, pen ? 1 : 0]);
      smoothed = { x: p.x, y: p.y };
      addPoint(p, e.pressure || 0.5);
    }
    function moveTo(e) {
      for (const ev of (e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e])) {
        if (!stroke) return;
        const p = toDesign(ev);
        smoothed.x += (p.x - smoothed.x) * SMOOTH;
        smoothed.y += (p.y - smoothed.y) * SMOOTH;
        addPoint(smoothed, ev.pressure || 0.5);
      }
    }
    // finish 는 진행 중인 획을 모델과 SVG 로 옮긴다 — 같은 태스크에서 canvas 를 지우므로 두 층이 함께 그려지는 틈이나 빈 틈이 없다.
    function finish() {
      const s = stroke;
      if (!s) return;
      stroke = book.live = null;
      const i = s.at;
      delete s.at;
      emit(book, ["e", s.id]);
      s.box = boxOf(s.pts);
      commit(book, i, pageOf(book, i).list.concat([s]));
      emitOrder(book, i, book.feedLive); // 호스트 입력의 획이 같은 장에서 진행 중이면 받는 쪽 차례를 맞춘다(feed 를 쓰지 않으면 내지 않는다)
      const l = layerOf(i);
      (s.tool === "hl" ? l.hl : l.pen).appendChild(pathFor(s));
      clearLive();
      paintBar();
    }
    function cancel() {
      if (stroke) {
        emit(book, ["d", stroke.at, [stroke.id]]);
        stroke = book.live = null;
        clearLive();
        return true;
      }
      if (wiped) {
        const w = wiped;
        wiped = book.wiped = null;
        sync(o.idx());
        emitList(book, w.at, w.list, pageOf(book, w.at).list);
        return true;
      }
      return false;
    }
    function eraseAt(p) {
      const hit = wiped.list.filter(s => hits(s, p.x, p.y, ERASE_R));
      if (!hit.length) return;
      wiped.list = wiped.list.filter(s => !hit.includes(s));
      for (const s of hit) { const e = paths.get(s); if (e) e.remove(); }
      emit(book, ["d", wiped.at, hit.map(s => s.id)]);
    }
    function endErase() {
      const w = wiped;
      wiped = book.wiped = null;
      if (w && w.list.length !== pageOf(book, w.at).list.length) commit(book, w.at, w.list);
      paintBar();
    }

    // ---- 레이저
    function wakeLaser() { if (!raf && window.requestAnimationFrame) raf = window.requestAnimationFrame(drawLaser); }
    function drawLaser() {
      raf = 0;
      if (!lctx) return;
      fitLaser();
      lctx.clearRect(0, 0, root.clientWidth, root.clientHeight);
      if (o.paused() || tool !== "laser") { trail = []; return; }
      const now = performance.now(), r = deck.getBoundingClientRect(), base = root.getBoundingClientRect(), s = o.scale() || 1;
      trail = laserKeep(trail, now);
      // 끝 빛은 누르는 동안 그대로, 아니면 tipFrom 부터 옅어진다 — 다 사라지면 청중에게도 레이저 없음을 보낸다
      const ta = press ? 1 : laserTipFade(tipFrom, now);
      if (cursor && ta <= 0) { cursor = null; emitLaser(book, null); }
      const sx = x => r.left - base.left + x * s, sy = y => r.top - base.top + y * s;
      // 창 전체 canvas 라 화면 px 로 옮겨 그린다 — 모양은 청중 drawSpot 과 같은 paintLaser 다
      paintLaser(lctx, trail.map(t => ({ x: sx(t.x), y: sy(t.y), t: t.t, brk: t.brk })), cursor && { x: sx(cursor.x), y: sy(cursor.y), a: ta }, now, 1);
      if (trail.length || (cursor && !press)) wakeLaser();
    }
    // hideTip 은 끝 빛을 곧바로 숨긴다 — 포인터가 창을 떠나거나(pointerleave) 취소되거나(pointercancel) 창이 포커스를 잃거나 쉬는 화면으로 들어갈 때다.
    function hideTip() {
      cursor = null;
      tipUp = false;
      emitLaser(book, null);
      wakeLaser();
    }
    // 자취는 누른 채 끈 것만 남는다 — 누르지 않은 움직임은 끝 빛(cursor)만 옮긴다. 누르기 하나가 획 하나다: 누른 자리(onDown)부터 LASER_DRAG 를 넘기 전의
    // 점까지 획 앞부분으로 넣어 틈이 없게 하고, 넘지 못하고 뗀 누르기(클릭)는 unpress 가 그 점들을 거둔다. 점은 누르기(press)를 달고 있다.
    // laserMove 는 누른 동안 펜처럼 getCoalescedEvents 의 점을 모두 넣어 빠른 움직임도 촘촘히 잇는다. 전송(emitLaser)은 지금처럼 마지막 점 하나다.
    function laserMove(e, p) {
      const line = !!(press && press.line), now = performance.now();
      if (press) {
        const evs = e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents().map(toDesign) : [p];
        for (const q of evs) trail.push({ x: q.x, y: q.y, t: now, brk: false, press });
      }
      cursor = e.target && e.target.closest && e.target.closest(BLOCKED) ? null : p;
      tipFrom = now + LASER_TIP_IDLE; // 움직이면 곧바로 보이고, 누르지 않은 채 LASER_TIP_IDLE 가만 있으면 옅어지기 시작한다
      tipUp = false;
      emitLaser(book, cursor && inSlide(p) ? [o.idx(), r1(p.x), r1(p.y), line] : null);
      wakeLaser();
    }

    // ---- 입력(Pointer Events — 펜 필압·getCoalescedEvents 가 여기서 온다. 뒤따르는 mousedown 은 present.js onMouse 가 takes 로 받는다)
    // 판서 입력이 될 터치 접촉은 touchstart 에서 기본 동작을 취소한다(아래 onTouchStart — itda-markdown#157). 그 접촉에는 뒤따르는 mousedown·click 이 오지 않는다고 본다(실기 미검증).
    function canStart(e) { return !o.paused() && !(e.target && e.target.closest && e.target.closest(BLOCKED)); }
    // penOnly(itda-markdown#100)면 펜이 아닌 입력(손가락·마우스)은 판서가 아니다 — 획·지우개·레이저를 만들지도 움직이지도 않는다.
    // 그 누르기가 발표 입력이 되는가는 takes 가 정한다(도구가 켜진 동안은 먹는다).
    // penOnly 는 발표 중에 바뀐다(setPenOnly — present.js 머리 주석 「펜만 판서」). 이미 쥔 포인터(pointer)는 바뀌기 전 판정 그대로 끝까지 간다 —
    // 손가락 획 도중 펜만으로 바꿔도 그 획은 떼기까지 이어지고, 바뀐 판정은 다음 누르기부터다.
    // 그 예외(쥔 포인터)는 진행 중 입력을 마치는 길(move·up·cancel·lostpointercapture — notPen)에만 둔다. 새 누르기(onDown)는 늘 지금 정책
    // (refused)으로 본다 — 떼기를 놓친 같은 id 의 새 down 은 앞 입력을 먼저 정리한 뒤 판정한다.
    // 돋보기(loupe — itda-markdown#161)는 판서가 아니라 penOnly 와 무관하다 — 손가락·마우스·펜 모두 받는다.
    let penOnly = !!o.penOnly;
    const refused = e => penOnly && tool !== "loupe" && e.pointerType !== "pen";
    const notPen = e => refused(e) && e.pointerId !== pointer;
    function onDown(e) {
      if (pointer === e.pointerId) settle(); // 떼기를 놓쳤다 — 같은 포인터의 새 누르기이므로 앞 입력을 확정한다(다른 id 는 여기 오지 않는다)
      freed(e.pointerId); // 같은 포인터의 새 누르기다 — 앞 누르기는 이미 뗐다(아래 loose)
      if (refused(e)) return; // 진행 중인 펜 획은 그대로 — 다른 id 의 손바닥·손가락은 위 settle 에 닿지 않아 끊지 않는다
      if (!tool || pointer !== null || !canStart(e)) return; // 진행 중인 입력이 있으면 둘째 손가락은 받지 않는다
      if (o.busy && o.busy()) return; // 발표가 그 포인터를 쓴다(집기·확대 중 이동 — present.js) — 획·지우개·레이저·돋보기를 시작하지 않는다
      if (e.button !== 0 && !(tool === "laser" && e.button === 2)) return;
      // 판서 입력을 받기 전에 장 넘김 전환을 끝낸다(itda-markdown#105) — toDesign 은 멈춘 덱 기준이라, 움직이는 장 위 획은 펜 끝에서 어긋난다.
      // penOnly 의 펜 아닌 입력은 위(refused)에서 이미 돌아갔다 — 판서가 아니므로 전환을 끊지 않는다
      if (o.settleTransition) o.settleTransition();
      if (tool === "loupe") {
        if (!o.loupe) return;
        lens = { x: e.clientX, y: e.clientY, at: stamp(e) }; // 빠른 밀기(flicked)를 잴 시작 자리(창 좌표)·입력 시각
        o.loupe(toDesign(e));
      } else if (tool === "laser") {
        // state 는 이 누르기 자신의 터치 접촉이 기본 동작을 취소당했는가의 판정이다(아래 「터치 기본 동작 취소」): "pending"(아직 모름) →
        // "quiet"(자기 접촉을 취소했다 — 뒤따르는 click 이 없으므로 그 click 을 먹을 깃발을 세우지 않는다) 또는 "loud"(지금처럼 깃발을 세운다).
        // 한 번 정하면 바꾸지 않는다 — 뒤 접촉이 덮지 못한다. 마우스와 덱 밖에서 시작한 누르기(취소 대상이 아니다)는 여기서 바로 "loud" 다.
        // 그 밖은 같은 접촉의 touchstart 와 짝지어 정한다(pairTouch — 종류·좌표): touchstart 가 먼저 왔으면 여기서, pointerdown 이 먼저 왔으면 onTouchStart 가.
        // 끝까지 "pending" 이면 "loud" 처럼 다룬다 — 지금까지처럼 뒤따르는 click 을 먹는다
        press = { x: e.clientX, y: e.clientY, target: e.target, button: e.button, line: false, kind: e.pointerType, id: e.pointerId, state: "pending" };
        if (e.pointerType === "mouse") press.state = "loud";
        else {
          const c = pairTouch(press, touches.values()); // 덱 밖이어도 짝은 지어 둔다 — 그 접촉이 뒤 누르기와 짝지어지지 않게
          press.state = !deck.contains(e.target) ? "loud" : c ? (c.cancel ? "quiet" : "loud") : "pending";
        }
        const p = toDesign(e);
        trail.push({ x: p.x, y: p.y, t: performance.now(), brk: true, press }); // 획의 첫 점 — 끌기가 되지 않으면 unpress 가 거둔다
        // 누르는 동안은 끝 빛이 보인다 — 호버가 없는 터치처럼 움직이기 전에도 누른 자리에 켠다(아직 선이 아니다)
        cursor = p;
        tipUp = false;
        emitLaser(book, inSlide(p) ? [o.idx(), r1(p.x), r1(p.y), false] : null);
        wakeLaser();
      } else {
        const p = toDesign(e);
        if (tool === "erase") { wiped = book.wiped = { list: pageOf(book, o.idx()).list.slice(), at: o.idx() }; eraseAt(p); }
        else if (inSlide(p)) begin(e, p);
        else return;
      }
      if (!stroke && !wiped && !press && !lens) return; // 상한에 닿아 시작하지 못했다
      pointer = e.pointerId;
      heldT = performance.now();
      heldKind = e.pointerType || "";
      try { root.setPointerCapture(e.pointerId); } catch (err) { /* 합성 입력 — 끌기는 root 로 그대로 온다 */ }
    }
    const other = e => pointer !== null && e.pointerId !== pointer;
    function onMove(e) {
      if (other(e) || notPen(e)) return;
      if (pointer !== null && (e.buttons === 0 || o.paused())) settle(); // 창 밖에서 놓아 pointerup 을 놓쳤거나 쉬는 화면으로 들어갔다 — 클릭으로 치지 않는다
      if (stroke) moveTo(e);
      else if (wiped) eraseAt(toDesign(e));
      else if (lens) o.loupe(toDesign(e));
      if (tool === "laser" && !o.paused() && !(o.busy && o.busy())) { // 집기·옮기기 중인 손가락은 레이저 점을 끌고 다니지 않는다
        if (press && !press.line && Math.hypot(e.clientX - press.x, e.clientY - press.y) >= LASER_DRAG) press.line = true;
        laserMove(e, toDesign(e));
      }
    }
    function onUp(e) {
      up(e);
      if (e.type !== "lostpointercapture") freed(e.pointerId); // 뗐다(pointerup·pointercancel) — 포인터를 잃은 것(lostpointercapture)은 뗀 것이 아니다
    }
    function up(e) {
      if (other(e) || notPen(e)) return;
      // 돋보기 누르기의 빠른 좌·우 밀기는 창을 거두고(settle — 청중에도 돋보기 없음) 장을 넘긴다(o.flick). 판정은 떼는 때 한 번이다(flicked)
      const dir = lens && e.type === "pointerup" && !o.paused() && o.flick ? flicked(e) : 0;
      if (dir) { settle(); o.flick(dir); return; }
      const p = press;
      if (e.type === "pointercancel") { settle(); hideTip(); return; }
      if (!p || e.type !== "pointerup" || o.paused()) { settle(); return; }
      press = null;
      settle();
      unpress(p);
      // 떼면 끝 빛은 그 자리에서 LASER_TIP_FADE 동안 옅어진다(획은 그대로 남았다가 LASER_HOLD 뒤 옅어진다)
      tipFrom = performance.now();
      tipUp = true;
      wakeLaser();
      // x 는 누른 자리의 창 x 좌표 — 발표의 가장자리 넘김(present.js sideAt — 열 링크 위가 아니면 edgeAt). 넷째 값은 뒤따르는 click 을 먹을 깃발의 주인이다(owner — 이미 뗐다).
      // quiet 면 null 이다 — 이 누르기의 click 은 오지 않으므로 깃발을 세우지 않는다(남이 세운 깃발은 건드리지 않는다 — present.js inkClick)
      const own = p.state === "quiet" ? null : { up: true };
      if (p.line) { if (own) o.eatClick(own); } else o.click(p.target, p.button, p.x, own);
    }
    // 깃발의 주인(owner — present.js eats)은 { up } 이다: 그 누르기를 뗐는가. present.js 는 뗀 누르기의 깃발로만 click 을 먹고(click 은 떼기 뒤에 온다),
    // 다음 mousedown 에서 뗀 누르기의 깃발을 내린다. 누른 채 거둔 레이저 누르기(settle — 장 넘김·쉬는 화면·포인터 잃음)의 주인은 아직 떼지 않았다(up 거짓) —
    // 그 포인터의 pointerup·pointercancel·새 pointerdown 이 오면 뗀 것으로 바꾼다(loose — 포인터 번호 → 주인). 그동안 다른 누르기는 그 깃발을 먹거나 내리지 못한다(리뷰 3회차)
    const loose = new Map();
    function freed(id) { const own = loose.get(id); if (own) { own.up = true; loose.delete(id); } }
    // flicked 는 돋보기 누르기를 뗀 e 가 빠른 좌·우 밀기인가다 — 왼쪽으로 밀었으면 1(다음), 오른쪽이면 -1(이전), 아니면 0.
    // 펜·손가락만이다(마우스는 아니다 — 키·단추가 있다). 누른 때부터 뗀 때까지 LOUPE_FLICK_MS 안에 가로로 LOUPE_FLICK_PX(화면 px) 넘게 움직였고
    // 세로 움직임이 가로의 LOUPE_FLICK_RATIO 배 이하일 때다. 천천히 옮기는 돋보기(글 따라 읽기)는 시간이 넘어 밀기가 아니다.
    // 시간은 처리기가 도는 때가 아니라 입력 시각(event.timeStamp)의 차다 — 바쁜 주 스레드가 down·up 을 늦게 연달아 배달해도 실제 누른 시간으로 잰다.
    // 차가 0 이상 LOUPE_FLICK_MS 이하일 때만 밀기다 — 음수이거나 두 시각의 출처가 다르면(한쪽만 timeStamp — 서로 비교할 수 없다) 밀기가 아니다.
    function flicked(e) {
      if (heldKind !== "touch" && heldKind !== "pen") return 0;
      const dx = e.clientX - lens.x, dy = e.clientY - lens.y, at = stamp(e), dt = at.t - lens.at.t;
      if (!(Math.abs(dx) >= LOUPE_FLICK_PX) || Math.abs(dy) > Math.abs(dx) * LOUPE_FLICK_RATIO) return 0;
      if (at.ev !== lens.at.ev || !(dt >= 0 && dt <= LOUPE_FLICK_MS)) return 0;
      return dx < 0 ? 1 : -1;
    }
    // stamp 는 입력 e 의 시각이다 → { t(ms), ev(event.timeStamp 인가) }. 유한한 timeStamp 는 0 도 쓴다(브라우저가 늘 준다),
    // 없으면(합성 입력) 지금 시각(ev 거짓).
    function stamp(e) {
      const s = e ? e.timeStamp : undefined;
      return typeof s === "number" && isFinite(s) ? { t: s, ev: true } : { t: performance.now(), ev: false };
    }
    // settle 은 진행 중인 입력을 끝내는 한 곳이다 — 슬라이드가 바뀌거나 쉬는 화면으로 들어가거나 도구가 바뀌거나 포인터를 잃으면 부른다. 획과 지우개는 그때까지 한
    // 만큼 확정하고(그린 것을 버리지 않는다), 레이저 누르기는 클릭이 되지 않게 거두고 뒤따르는 click 도 먹는다. 포인터를 놓으므로 그 뒤 움직임·떼기는 아무것도 하지 않는다.
    function settle() {
      if (stroke) finish();
      if (wiped) endErase();
      if (press) {
        const q = press;
        unpress(q);
        press = null;
        if (q.state !== "quiet") { const own = { up: false }; loose.set(q.id, own); o.eatClick(own); }
      }
      if (lens) { lens = false; o.loupe(null); } // 돋보기는 떼면 사라진다
      const id = pointer;
      pointer = null;
      if (id !== null) try { root.releasePointerCapture(id); } catch (err) { /* 이미 놓였다 */ }
    }
    // unpress 는 끌기가 되지 못한 레이저 누르기 p 의 점을 꼬리에서 거둔다 — 클릭은 획을 남기지 않는다. 끌기가 된 누르기의 획은 그대로 남아 옅어진다.
    function unpress(p) {
      if (!p.line) { trail = trail.filter(t => t.press !== p); wakeLaser(); }
    }
    // abort 는 진행 중인 입력을 남기지 않고 거둔다(itda-markdown#161 — 두 손가락 집기가 시작되면 발표가 부른다): 그리던 획은 버리고(취소 — Esc 와 같다),
    // 지우개는 지우기 전으로 되돌리고, 레이저 누르기·돋보기는 거둔다. 포인터도 놓는다. 레이저 누르기는 click 을 먹을 깃발 없이 거둔다 —
    // 두 손가락 누르기에는 뒤따르는 click 이 없어, 세우면 남은 깃발이 다음 별개 click 을 먹는다.
    function abort() {
      cancel();
      if (press) {
        // 합칠 때 정함(itda-markdown#157 과 #161): 자기 접촉을 취소하지 못한 누르기("quiet" 아님)는 뒤따르는 click 이 올 수 있어 onUp 처럼 주인 깃발을 세운다 — 판정 못 한("pending") 누르기는 세우지 않는다(두 손가락 집기는 click 을 만들지 않는다)
        const q = press;
        unpress(q);
        if (q.state === "loud") { const own = { up: false }; loose.set(q.id, own); o.eatClick(own); }
      }
      press = null;
      settle();
    }
    // pause 는 한눈에 보기·검은 화면으로 들어갈 때 부른다 — 레이저 자취는 drawLaser 가 쉬는 동안 지운다. 라이트박스는 누르기로만 열려 진행 중인 입력이 없다.
    // end 는 진행 중인 입력을 거기까지 끝낸다(itda-markdown#161 — 발표의 화면 상태가 바뀔 때 present.js endInputs 가 부른다): 획·지우개는 확정하고, 레이저 누르기·
    // 돋보기는 거둔다(settle). 쥔 입력이 없으면 아무것도 하지 않는다.
    function end() { settle(); }
    // moved 는 슬라이드가 화면에서 옮겨지거나 크기가 달라진 뒤 부른다(present.js — 확대·옮김이 바뀜, 맞춤이 바뀜). 레이저 점과 자취를 지운다 — 발표자 화면과
    // 받는 쪽 모두. 점은 슬라이드 좌표로 쥐고 있어, 포인터가 멈춘 채 슬라이드만 움직이면 점이 포인터에서 벗어난 자리에 남는다(누르고 있든 아니든).
    // 다음 포인터 움직임이 점을 포인터 자리에 다시 그린다.
    function moved() {
      if (!cursor && !trail.length) return;
      cursor = null;
      trail = [];
      emitLaser(book, null);
      wakeLaser();
    }
    function pause() {
      settle();
      hideTip();
    }
    // onLeave 는 포인터가 창(root)을 떠날 때다 — 끝 빛을 곧바로 숨긴다. 다만 뗀 뒤 옅어지는 중이면 그대로 둔다(터치·펜은 떼자마자 떠난다).
    function onLeave(e) {
      if (other(e) || notPen(e) || tipUp) return;
      hideTip();
    }
    function onBlur() { settle(); hideTip(); }
    const on = [["pointerdown", onDown], ["pointermove", onMove], ["pointerup", onUp], ["pointercancel", onUp], ["lostpointercapture", onUp], ["pointerleave", onLeave]];
    for (const [t, f] of on) root.addEventListener(t, f);
    window.addEventListener("blur", onBlur);

    // ---- 터치 기본 동작 취소(itda-markdown#157). iPad 웹뷰는 Pointer Events 만 듣는 판서에서 펜 접촉 일부를 페이지에 보내지 않는다(이슈의 실기 관찰 —
    // 빠진 획은 touchstart·pointerdown 이 둘 다 오지 않았다). 그래서 판서 입력이 될 접촉의 touchstart 를 시작부터 취소한다(onTouchStart).
    // 취소하는 접촉: 도구가 켜졌고(tool) 쉬는 화면이 아니며(o.paused() 거짓) 덱(deck — 판서 좌표의 슬라이드) 안, BLOCKED 밖에서 시작한 것.
    // 펜(touchType "stylus")은 늘, 손가락은 penOnly 가 거짓일 때만이다 — 펜만 판서의 손가락은 호스트의 밀기라 취소하지 않는다.
    // 판정은 접촉의 시작 때 한 번이다: touchstart 의 changedTouches 번호는 앞 판정(떼기를 놓친 같은 번호)을 먼저 지우고 다시 판정한다 —
    // 취소하지 않는 시작(도구 꺼짐·쉬는 화면·cancelable 거짓 포함)이면 그 번호는 취소 대상이 아니다. touchend·touchcancel 은 그 번호를 지운다.
    // touchmove 는 시작 때 취소한 번호(identifier — touches 의 cancel)가 changedTouches 에 든 이동 이벤트를 취소한다 — 취소는 이벤트 단위라,
    // 한 이벤트에 그 번호와 취소하지 않은 접촉(펜만 판서의 손가락)이 함께 들면 손가락의 기본 동작도 함께 취소된다. 손가락만 바뀐 이벤트는 취소하지 않는다.
    // e.cancelable 이 거짓이면 아무것도 하지 않는다.
    // 덱 밖 여백·BLOCKED(노트·HUD·막대·코드 복사·YouTube·겹침 층) 위 누르기는 지금처럼 기본 동작(호환 mousedown·click)이 간다.
    // 리스너는 attach 에서 창 붙잡기 단계(passive: false)로 걸고 detach 에서 뗀다 — 첫 획 전에 걸려 있어야 한다(이미 시작한 접촉에 늦게 다는 것은 효과가 없다고 본다 — 미검증).
    // 취소한 접촉에는 호환 mousedown·click 이 오지 않는다고 본다(Touch Events 명세 — 실기 미검증). 펜·형광펜·지우개는 원래 그 누르기를 먹었고(takes "draw"),
    // 레이저의 클릭은 onUp 의 o.click 이 pointerup 으로 부른다. 그 레이저 누르기 자신의 접촉을 취소했으면(press.state "quiet" — 아래 pairTouch 로 짝지은 접촉)
    // 뒤따르는 click 을 먹을 깃발을 세우지 않는다(onUp·settle 의 o.eatClick, o.click 넷째 값 null) — 오지 않을 click 의 깃발이 남아 별개 단추의 click 을 먹지 않게.
    // 깃발은 세운 누르기(주인)의 것이다 — 세우지 않는 것은 남이 세운 깃발을 내리는 것이 아니다(present.js eats·inkClick — 리뷰 3회차).
    // 그래도 click 이 온다면 덱 안 링크의 click 은 present.js eatClick 이 늘 먹고, 라이트박스 위 click 은 lbEl 자리로 먹는다.
    // 실기 확인 범위: 판서 중 펜 획의 전달(시작 63회 중 58획이 그려졌고, 나머지는 막대·가장자리 누르기)과 펜만 판서의 손가락 밀기는 확인했다.
    // 관측한 펜 121쌍에서 pointerdown 과 touchstart 의 반올림한 clientX·clientY 가 일치함을 확인했다(pairTouch 의 전제).
    // 미검증: 반올림 전 좌표의 정확한 일치, 같은 자리의 서로 다른 접촉의 식별, 호환 mousedown·click 의 순서, 서로 다른 접촉이 겹치는 경우(손가락 누르기 중 펜 접촉 등).
    // touches 는 지금 닿아 있는 접촉의 번호 → 시작({ x, y, pen, cancel, paired })이다 — 취소한 접촉(cancel 참)만이 아니라 시작한 접촉을 다 적는다.
    // 레이저 누르기(press)는 자기 접촉과 짝지어(pairTouch) state 를 정한다: 짝지은 접촉을 취소했으면 "quiet", 취소하지 않았으면 "loud".
    // Pointer Events 와 Touch Events 에는 둘을 잇는 번호가 없으므로, 같은 접촉의 pointerdown 과 touchstart 를 종류(pen ↔ stylus, touch ↔ 그 밖)와
    // 시작 좌표(clientX·clientY — PAIR_PX 안)로 짝짓는다. 두 축의 좌표가 모두 유한수가 아니면 짝짓지 않는다. 한 접촉은 한 누르기와만 짝짓는다(paired).
    // 시각 창은 쓰지 않는다. 판정은 한 번 정하면 바꾸지 않으므로(press.state 가 "pending" 일 때만 짝짓는다) 뒤에 같은 자리에서 시작한 접촉이 덮지 못하고,
    // 덱 밖에서 시작한 누르기는 시작 때 "loud" 다(리뷰 3회차 — 덱 위쪽 여백 손가락 끌기 중 덱 안 같은 자리 손가락 탭).
    // 짝이 맞지 않는 접촉의 취소는 진행 중인 누르기의 판정을 바꾸지 않는다(리뷰 2회차). 판정이 아직 "pending" 인 누르기와 같은 종류의 다른 접촉이
    // 같은 자리(PAIR_PX 안)에서 시작하면 잘못 짝지을 수 있다 — 그 접촉을 취소했으면 그 누르기의 click 깃발이 하나 덜 선다.
    const touches = new Map();
    const PAIR_PX = 2;
    const finite = (...v) => v.every(Number.isFinite);
    function pairTouch(p, list) {
      if (!finite(p.x, p.y)) return null;
      for (const c of list) {
        if (c.paired || c.pen !== (p.kind === "pen") || !finite(c.x, c.y) || Math.abs(c.x - p.x) > PAIR_PX || Math.abs(c.y - p.y) > PAIR_PX) continue;
        c.paired = true;
        return c;
      }
      return null;
    }
    const touchInk = t => {
      const x = t.target;
      if (!x || !deck.contains(x) || (x.closest && x.closest(BLOCKED))) return false;
      return t.touchType === "stylus" || !penOnly;
    };
    const touchList = l => Array.from(l || []); // TouchList 는 배열 꼴(length·번호)이다
    function onTouchStart(e) {
      const changed = touchList(e.changedTouches);
      for (const t of changed) touches.delete(t.identifier); // 새 시작이다 — 같은 번호의 앞 판정(떼기를 놓친 접촉)은 버리고 아래에서 다시 판정한다
      if (e.touches) { const now = new Set(touchList(e.touches).map(t => t.identifier)); for (const id of [...touches.keys()]) if (!now.has(id)) touches.delete(id); } // 떼기를 놓친 접촉은 버린다
      const can = !!(e.cancelable && tool && !o.paused());
      const recs = changed.map(t => {
        const c = { x: t.clientX, y: t.clientY, pen: t.touchType === "stylus", cancel: can && touchInk(t), paired: false };
        touches.set(t.identifier, c);
        return c;
      });
      if (recs.some(c => c.cancel)) e.preventDefault();
      // pointerdown 이 먼저 온 레이저 누르기 — 아직 판정 전이면 이번에 시작한 접촉 가운데 자기 것과 짝지어 정한다(pairTouch). 정한 판정은 바꾸지 않는다
      if (press && press.state === "pending") { const c = pairTouch(press, recs); if (c) press.state = c.cancel ? "quiet" : "loud"; }
    }
    function onTouchMove(e) {
      if (!e.cancelable || !touches.size) return;
      if (touchList(e.changedTouches).some(t => { const c = touches.get(t.identifier); return !!(c && c.cancel); })) e.preventDefault();
    }
    function onTouchEnd(e) { for (const t of touchList(e.changedTouches)) touches.delete(t.identifier); }
    const touchOn = [["touchstart", onTouchStart], ["touchmove", onTouchMove], ["touchend", onTouchEnd], ["touchcancel", onTouchEnd]];
    for (const [t, f] of touchOn) window.addEventListener(t, f, { capture: true, passive: false });

    // ---- 도구·색·되돌리기
    const canColor = i => !(tool === "hl" && HL_SKIP.includes(i));
    function setTool(t) {
      settle();
      closeAsk(); // 도구를 바꾸거나 끄면 모든 장 지우기 확인은 취소다
      tool = t === tool ? "" : t;
      cursor = null;
      emitLaser(book, null);
      if (tool !== "laser") { trail = []; }
      setNote("");
      paintBar();
      root.classList.toggle("pr-ink-on", !!tool);
      for (const n of ["laser", "pen", "hl", "erase", "loupe"]) root.classList.toggle("pr-ink-" + n, tool === n);
      if (tool === "laser") fitLaser();
      wakeLaser();
      o.wake();
      if (o.toolSet) o.toolSet(); // 발표가 진행 중인 집기·옮기기를 끝낸다(present.js dropTouches — itda-markdown#161)
    }
    function setColor(i) { if ((tool === "pen" || tool === "hl") && canColor(i)) { pref[tool].color = i; paintBar(); } }
    function setWidth(i) { if (tool === "pen" || tool === "hl") { pref[tool].width = i; paintBar(); } }
    function stepColor(dir) {
      if (tool !== "pen" && tool !== "hl") return;
      let i = pref[tool].color;
      do { i = (i + dir + COLORS.length) % COLORS.length; } while (!canColor(i));
      setColor(i);
    }
    // history 는 되돌리기·다시 실행이다 — 묶음(모든 장 지우기)이면 여러 장이 바뀌므로 바뀐 장마다 층을 맞추고 중계한다.
    function history(fn) {
      settle();
      const i = o.idx();
      pageOf(book, i);
      const was = new Map([...book.pages].map(([k, p]) => [k, p.list]));
      const r = fn(book, i);
      if (r === "limit") setNote(LIMIT_NOTE);
      else if (r === "ok") {
        setNote("");
        for (const [k, before] of was) { const now = book.pages.get(k).list; if (now !== before) { sync(k); emitList(book, k, before, now); } }
      }
      paintBar();
    }
    function clearPage() {
      settle();
      const i = o.idx();
      if (!pageOf(book, i).list.length) return;
      commit(book, i, []);
      emitClear(book, i);
      setNote("");
      sync(i);
      paintBar();
    }
    // ---- 모든 장 지우기(itda-markdown#162). 「전부 지우기」 길게 누르기(터치·펜 HOLD_MS)·⇧X 가 막대 안 확인(.pr-ink-ask — 「모든 장 지우기? 지우기·취소」)을 띄운다.
    // 판서가 하나도 없으면 띄우지 않는다. ASK_MS 안에 고르지 않거나 Esc·도구 바꿈·발표 뗌이면 취소다(아무것도 지우지 않는다). 「지우기」 는 판서가 있는 장마다
    // 빈 목록으로 바꾸고(commitAll — 되돌리기·다시 실행 한 번에 모두) 중계에는 장마다 ["c", 장] 을 같은 차례에 내어 한 묶음(k "clear")으로 보낸다.
    // 받는 쪽(view op1 "c")은 장 하나 지우기와 같은 연산이라 바꾸지 않았다.
    function hasInk() { for (const p of book.pages.values()) if (p.list.length) return true; return false; }
    function clearAll() {
      closeAsk();
      settle();
      const changes = [...book.pages].filter(([, p]) => p.list.length).map(([k]) => [k, []]);
      if (!changes.length) return;
      commitAll(book, changes);
      for (const [k] of changes) { emitClear(book, k); sync(k); }
      setNote("");
      paintBar();
    }
    function askAll() {
      settle();
      if (!askEl || !hasInk()) return false;
      clearTimeout(askT);
      askT = setTimeout(closeAsk, ASK_MS);
      barEl.classList.add("asking");
      return true;
    }
    // closeAsk 는 확인을 닫는다 — 열려 있었으면 참.
    function closeAsk() {
      if (!barEl || !barEl.classList.contains("asking")) return false;
      clearTimeout(askT);
      askT = 0;
      barEl.classList.remove("asking");
      return true;
    }
    function setNote(t) {
      note = t = t || book.notice; // 중계 알림은 다른 알림이 없는 동안 남는다
      if (noteEl) noteEl.textContent = t;
      if (barEl) barEl.classList.toggle("has-note", !!t);
    }

    // key 는 판서 키다. 받았으면 참. 새 키는 수식키가 없을 때만 받고(⌘L·⌘C·⌘P·⌘W 가 도구를 바꾸지 않게), 한글 입력 상태에서도 되게 e.code 로 본다.
    // 도구가 꺼져 있으면 도구를 켜는 키(L·P·H·E)만 받는다 — 나머지는 지금처럼 삼켜진다.
    function key(e) {
      if (e.key === "Escape") {
        if (closeAsk()) return true; // 모든 장 지우기 확인이 먼저 닫힌다(취소)
        if (cancel()) return true;
        if (tool) { setTool(tool); return true; }
        return false;
      }
      const cmd = mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
      if (cmd && !e.altKey && e.code === "KeyZ") {
        if (!tool) return false;
        history(e.shiftKey ? redo : undo);
        return true;
      }
      // ⇧X 는 모든 장 지우기 확인이다(도구가 켜진 동안 — X 와 같다)
      if (tool && e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && e.code === "KeyX") { askAll(); return true; }
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return false;
      const t = { KeyL: "laser", KeyP: "pen", KeyH: "hl", KeyE: "erase", KeyM: o.loupe ? "loupe" : "" }[e.code];
      if (t) { setTool(t); return true; }
      if (!tool) return false;
      switch (e.code) {
        case "KeyX": clearPage(); return true;
        case "KeyC": case "BracketRight": stepColor(1); return true;
        case "BracketLeft": stepColor(-1); return true;
      }
      return false;
    }

    // ---- 도구 막대
    // 막대(.pr-ink-bar)는 단추 행(.pr-ink-row)과 그 아래 안내(.pr-ink-note — 용량·중계)로 나뉜다. 터치 화면에서 단추 행은 한 줄로 두고
    // 넘치면 가로로 굴린다(present.css @media (hover: none)) — 안내는 행 밖이라 굴림 끝에 묻히지 않는다(itda-markdown#161).
    // 행이 넘치면 막대에 more-l·more-r 를 걸어 굴릴 쪽 가장자리를 흐리게 보인다(paintMore — 행의 scroll·크기 바뀜).
    function buildBar() {
      barEl = root.appendChild(el("div", "pr-ink-bar"));
      rowEl = barEl.appendChild(el("div", "pr-ink-row"));
      const btn = (cls, text, title, fn) => {
        const b = rowEl.appendChild(el("button", cls, text));
        b.type = "button";
        b.title = title;
        b.addEventListener("click", ev => { ev.stopPropagation(); fn(); if (b.blur) b.blur(); });
        return b;
      };
      for (const [t, label, k] of [["laser", "레이저", "L"], ["pen", "펜", "P"], ["hl", "형광펜", "H"], ["erase", "지우개", "E"]]) toolBtns[t] = btn("pr-ink-tool", label, label + "(" + k + ")", () => setTool(t));
      // 돋보기(itda-markdown#161) — 발표가 그리는 길(o.loupe)을 줬을 때만 단추를 둔다
      if (o.loupe) toolBtns.loupe = btn("pr-ink-tool pr-ink-loupe-btn", "돋보기", "돋보기(M) — 누른 자리를 둥근 창으로 키워 보인다. 켠 채 두 손가락으로 집으면 창 크기가 바뀐다", () => setTool("loupe"));
      rowEl.appendChild(el("span", "pr-ink-gap"));
      COLORS.forEach((c, i) => {
        const b = btn("pr-ink-sw", null, "색 바꾸기(C·[·])", () => setColor(i));
        b.style.backgroundColor = c;
        swatches.push(b);
      });
      rowEl.appendChild(el("span", "pr-ink-gap"));
      for (let i = 0; i < 3; i++) {
        const b = btn("pr-ink-w w" + i, null, "굵기 " + (i + 1), () => setWidth(i));
        b.appendChild(el("i"));
        widthBtns.push(b);
      }
      rowEl.appendChild(el("span", "pr-ink-gap"));
      undoBtn = btn("pr-ink-act", "되돌리기", mac ? "되돌리기(⌘Z)" : "되돌리기(Ctrl+Z)", () => history(undo));
      redoBtn = btn("pr-ink-act", "다시", mac ? "다시 실행(⇧⌘Z)" : "다시 실행(Ctrl+Shift+Z)", () => history(redo));
      clearBtn = btn("pr-ink-act", "전부 지우기", "이 장 전부 지우기(X) · 길게 누르기·⇧X 는 모든 장(확인 뒤) — 되돌리기로 복구", () => {
        if (holdEat) { holdEat = false; clearTimeout(holdEatT); return; } // 길게 누른 누르기의 뒤따르는 click — 이 장 지우기가 아니다
        clearPage();
      });
      armHold(clearBtn);
      btn("pr-ink-act", "끄기", "도구 끄기(Esc)", () => setTool(tool));
      // 모든 장 지우기 확인 — 막대 안(행 아래). 보이는 것은 막대의 asking 표지다(present.css)
      askEl = barEl.appendChild(el("div", "pr-ink-ask"));
      askEl.setAttribute("role", "alertdialog");
      askEl.setAttribute("aria-label", "모든 장 지우기 확인");
      askEl.appendChild(el("span", "pr-ink-ask-q", "모든 장의 판서를 지울까요?"));
      for (const [cls, text, fn] of [["pr-ink-ask-yes", "지우기", clearAll], ["pr-ink-ask-no", "취소", closeAsk]]) {
        const b = askEl.appendChild(el("button", cls, text));
        b.type = "button";
        b.addEventListener("click", ev => { ev.stopPropagation(); fn(); if (b.blur) b.blur(); });
      }
      noteEl = barEl.appendChild(el("span", "pr-ink-note"));
      rowEl.addEventListener("scroll", paintMore, { passive: true });
      if (typeof ResizeObserver === "function") new ResizeObserver(paintMore).observe(rowEl);
    }
    // armHold 는 「전부 지우기」 단추 b 의 길게 누르기다 — 주 포인터(터치·펜)의 기본 단추 누르기가 HOLD_MS 동안 HOLD_MOVE(화면 px) 안에 머물면
    // 확인을 띄우고(askAll), 그 누르기의 뒤따르는 click 은 한 번 먹는다(뗀 때부터 HOLD_EAT_MS — 새 누르기가 오면 내린다). 짧게 떼면 지금처럼 click 이
    // 이 장을 지운다. 마우스는 길게 누르기가 없다(⇧X). 길게 누르기의 기본 메뉴(contextmenu)는 발표 root 가 이미 막는다(present.js — 막대도 그 안이다),
    // 말풍선(-webkit-touch-callout)은 present.css 가 끈다.
    function armHold(b) {
      b.addEventListener("pointerdown", e => {
        holdEat = false;
        clearTimeout(holdEatT);
        if (e.pointerType === "mouse" || e.isPrimary === false || (e.button || 0) !== 0 || hold) return;
        const h = { id: e.pointerId, x: e.clientX, y: e.clientY, fired: false, t: 0 };
        h.t = setTimeout(() => { if (hold !== h) return; h.fired = true; holdEat = true; askAll(); }, HOLD_MS);
        hold = h;
      });
      b.addEventListener("pointermove", e => {
        if (hold && e.pointerId === hold.id && !hold.fired && (Math.abs(e.clientX - hold.x) > HOLD_MOVE || Math.abs(e.clientY - hold.y) > HOLD_MOVE)) endHold();
      });
      const up = e => { if (hold && e.pointerId === hold.id) endHold(); };
      b.addEventListener("pointerup", up);
      b.addEventListener("pointercancel", up);
    }
    // endHold 는 진행 중인 길게 누르기를 끝낸다 — 문턱을 넘겼으면 그때부터 뒤따르는 click 을 먹을 시간을 센다.
    function endHold() {
      if (!hold) return;
      clearTimeout(hold.t);
      if (hold.fired) { clearTimeout(holdEatT); holdEatT = setTimeout(() => { holdEat = false; }, HOLD_EAT_MS); }
      hold = null;
    }
    // paintMore 는 단추 행이 가로로 넘쳐 왼쪽(more-l)·오른쪽(more-r)에 가려진 단추가 있는지 막대에 건다 — 굴릴 단서다(present.css).
    function paintMore() {
      if (!barEl || !rowEl) return;
      const x = rowEl.scrollLeft || 0, w = rowEl.clientWidth || 0, sw = rowEl.scrollWidth || 0;
      barEl.classList.toggle("more-l", x > 1);
      barEl.classList.toggle("more-r", sw - w - x > 1);
    }
    function paintBar() {
      for (const t in toolBtns) toolBtns[t].classList.toggle("on", t === tool);
      const inks = tool === "pen" || tool === "hl";
      swatches.forEach((b, i) => { b.disabled = !inks || !canColor(i); b.classList.toggle("on", inks && pref[tool].color === i); });
      widthBtns.forEach((b, i) => { b.disabled = !inks; b.classList.toggle("on", inks && pref[tool].width === i); });
      const p = book.pages.get(o.idx());
      undoBtn.disabled = !p || !p.undo.length;
      redoBtn.disabled = !p || !p.redo.length;
      // 이 장이 비어도 다른 장에 판서가 있으면 켠다 — 길게 누르기(모든 장)를 받아야 한다(꺼진 단추는 누르기를 받지 않는다). 그때 짧은 탭은 아무것도 하지 않는다
      clearBtn.disabled = !(p && p.list.length) && !hasInk();
    }

    // ---- present.js 가 부르는 것
    // takes 는 onMouse 가 이 누르기를 넘김·크게 보기로 쓰면 안 되는가다 — "draw"(펜·형광펜·지우개의 왼쪽 단추) · "laser"(떼는 때로 미룬다) · ""(지금처럼).
    // penOnly 면 도구가 켜진 동안 누르기는 출처(손가락·마우스·펜)를 가리지 않고 "draw"(먹는다 — 장이 넘어가지 않고 뒤따르는 click 도 먹는다)다.
    // 누르기(mousedown — MouseEvent)에는 pointerType 이 없어 출처를 알 수 없다 — 시각·자리로 짐작하지 않는다. 펜의 호환 mousedown 도 원래 판서 몫이라
    // 넘기지 않는다(레이저의 펜 클릭은 onUp 의 o.click 이 넘긴다). 도구가 꺼졌거나 쉬는 화면(검은 화면)이면 ""(발표의 보통 누르기 — present.js 머리 주석 「조작」)다.
    function takes(e) {
      if (!tool || o.paused()) return "";
      if (penOnly) return "draw";
      if (tool === "laser") return e.button === 0 || e.button === 2 ? "laser" : "";
      return e.button === 0 ? "draw" : "";
    }
    // slide 는 슬라이드가 바뀔 때 부른다(go). 그리던 획은 그 슬라이드에 남기고, 레이저 자취는 지운다.
    function slide(i) {
      if (i === slideAt) return;
      slideAt = i;
      settle();
      trail = [];
      emitLaser(book, null);
      setNote("");
      paintBar();
    }
    function resize() {
      if (live.parentNode) { fitLive(); paintLive(); }
      if (book.feedLive) paintFeed();
      fitLaser();
      wakeLaser();
    }
    function detach() {
      cancel();
      // 호스트 입력의 진행 중인 획은 버리지 않고 거기까지 확정한다(settle 과 같은 태도 — 머리 주석 「호스트 입력」). canvas 는 뗀다
      if (book.feed && book.host === host) book.feed.settle(); // 다른 발표가 이미 이 판서에 붙었으면 그쪽 몫이다
      clearFeed();
      feedEl.remove();
      closeAsk();
      if (hold) { clearTimeout(hold.t); hold = null; }
      clearTimeout(holdEatT);
      holdEat = false;
      if (lens) { lens = false; o.loupe(null); }
      emitLaser(book, null);
      emitView(book, "z", null); // 보기 상태는 발표와 함께 끝난다 — 받는 쪽도 원래 크기·돋보기 없음으로
      emitView(book, "m", null);
      book.paint = null;
      if (book.host === host) book.host = null;
      press = null;
      pointer = null;
      for (const [t, f] of on) root.removeEventListener(t, f);
      window.removeEventListener("blur", onBlur);
      for (const [t, f] of touchOn) window.removeEventListener(t, f, { capture: true });
      touches.clear();
      loose.clear();
      if (raf && window.cancelAnimationFrame) window.cancelAnimationFrame(raf);
      raf = 0;
    }

    for (const i of book.pages.keys()) if (pageOf(book, i).list.length) sync(i);
    book.paint = () => setNote(note === RELAY_NOTE ? "" : note);
    // host 는 load(꺼내기·되살리기)가 부른다 — 갈아 끼우기 전에 진행 중인 입력을 확정하고, 뒤에 층(그린 장·새 판서의 장)을 모델에 맞춘다
    // size·feed 는 호스트 입력(feed)이 쓴다 — 점을 자를 슬라이드 크기와 그리기 길(feedHost).
    const host = {
      settle,
      redraw() {
        const at = new Set([...layers.keys(), ...book.pages.keys()]);
        paths.clear();
        for (const i of at) if (layers.has(i) || pageOf(book, i).list.length) sync(i);
        setNote("");
        paintBar();
      },
      size: [W, H],
      feed: feedHost,
    };
    book.host = host;
    if (book.feedLive) queueFeed(); // 붙기 전에 시작한 호스트 입력의 획 — 지금까지의 점 전체를 그린다
    setNote("");
    paintBar();
    // setPenOnly 는 펜만 판서를 켜고 끈다(present.js setPenOnly 가 부른다). 진행 중인 입력은 끊지 않는다(notPen).
    // heldBy 는 쥔 포인터({id, kind(pointerType), t(잡은 시각 — performance.now)}) — 없으면 null. abort 는 위. view(kind, v) 는 발표의 보기 상태를 중계에 싣는다(emitView).
    // askAll 은 모든 장 지우기 확인을 띄운다(띄웠으면 참 — 판서가 없으면 거짓), asking 은 확인이 떠 있는가다.
    return { tool: () => tool, setTool, setColor, setWidth, undo: () => history(undo), redo: () => history(redo), clearPage, askAll, clearAll, closeAsk,
      asking: () => !!(barEl && barEl.classList.contains("asking")), key, takes, slide, pause, resize, detach,
      abort, end, moved, heldBy: () => (pointer === null ? null : { id: pointer, kind: heldKind, t: heldT }), view: (kind, v) => emitView(book, kind, v),
      drawing: () => !!(stroke || wiped), held: () => pointer !== null, note: () => note, book,
      setPenOnly: b => { penOnly = !!b; }, penOnly: () => penOnly };
  }

  window.ItdaInk = { LIMIT, COLORS, WIDTHS, HL_SKIP, newBook, pageOf, room, commit, undo, redo, bookFor, drop, preview, dump, load, watch, relay, view, feed, pathOf, filled, hits, parseColor, luminance, slideDark, attach };
})();
