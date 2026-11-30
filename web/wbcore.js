// wbcore.js — 화이트보드(whiteboard.js)의 순수 함수. 전역은 window.ItdaWbCore 다(node 에서는 module.exports).
// DOM·canvas 를 모른다: 보기 좌표 변환·필압 외곽선·맞히기·공간 색인·타일 계산과 파일 형식(직렬화·검증)만 있다.
// 엔진 부분은 시제품(화이트보드 기획 ⓪ 스파이크 wbcore.js — curve 를 더한 판)에서 측정용(통계·부하 획 생성)만 뺀 것이다 — 동작은 바꾸지 않았다
// (더한 것: boundView·inRange, Grid.range·tilesFor 의 칸 번호 끌어 맞춤 — 좌표 범위 안에서는 결과가 같다).
//
// 파일 형식 v1 — JSON 한 덩어리(정본은 이 주석과 parse·serialize):
//   { "format": "itda-whiteboard", "v": 1, "name": 문자열, "bg": "dark"|"light"|"grid", "view": { "x", "y", "z" },
//     "strokes": [ { "t": "pen"|"hl", "c": 색 번호(0~COLORS-1), "w": 굵기(판 단위, W_MIN~W_MAX), "p": [x, y, 필압, …] } ],
//     "images": [ { "x", "y", "w", "h", "mime": "image/png"|"image/jpeg", "data": base64 } ] }
//   · images 는 판에 붙인 그림이다 — 넣은 차례(앞이 아래)이고, 그림은 늘 모든 획 아래에 깔린다. 그림이 없으면 키를 쓰지 않는다(없는 파일도 그대로 읽는다).
//     x·y 는 왼쪽 위(판 좌표 — 좌표 범위 안), w·h 는 판 단위 크기(IMG_MIN(0.01)~COORD_MAX), data 는 그림 파일 바이트의 base64(패딩 포함, 글자 A-Z a-z 0-9 + / = 만).
//     그림 수·바이트 합(base64 를 푼 바이트) 상한은 LIMIT.images(200)·LIMIT.imageBytes(24MB) — 넘으면 읽기를 거부한다.
//     쓸 때 x·y·w·h 는 소수 둘째 자리로 반올림하고 w·h 는 IMG_MIN~COORD_MAX 로 끌어 맞춘다. x·y 가 범위 밖이면 획의 점처럼 RangeError 를 던진다.
//   · 수치 범위(상수): 좌표 |x|·|y| ≤ COORD_MAX(1e9), 굵기 W_MIN(0.01) ≤ w ≤ W_MAX(10000), 보기 z 는 ZMIN~ZMAX(0.1~8), 보기 x·y 는 좌표 범위.
//     이 범위 안에서는 색인(Grid)·타일(tilesFor)의 칸 번호가 안전한 정수라 반복이 끝난다(범위 밖 값이 와도 두 함수는 끌어 맞춰 끝낸다).
//   · 쓸 때 좌표(x·y, view.x·y)는 소수 둘째 자리, 필압과 굵기는 셋째 자리로 반올림한다(serialize). 굵기는 W_MIN 아래로 내려가지 않고,
//     굵기·보기는 범위 안으로 끌어 맞춘다. 획의 점 좌표는 끌어 맞추지 않는다 — 유한하지 않거나 범위 밖이면 RangeError 를 던진다(획 모양을
//     조용히 바꾸지 않게. 표면은 범위 밖 점을 받지 않으므로 — whiteboard.js addPoint — 던지는 것은 내부 불변식이 깨졌을 때다).
//     serialize 가 돌려준 결과는 상한(LIMIT) 안이면 늘 parse 를 통과한다. 필압은 0~1 이다.
//   · 읽을 때 검증한다(parse): format·v(1 이상 정수), 배열·숫자 유한성, 색 번호 범위, 점 배열 길이(3 의 배수, 3 이상), 좌표·굵기 범위,
//     획 수·점 수 상한(LIMIT — 넘으면 읽기를 거부한다), 그림(images — 배열, 좌표 범위·w·h 범위·mime 은 둘만·data 는 base64 글자만·수와 바이트 합 상한).
//     틀리면 { ok: false, error } 이고 판을 열지 않는다. 그림을 디코드할 수 있는가는 보지 않는다(표면이 판을 열 때 디코드하고, 안 되면 자리 표시로 둔다).
//   · texts 는 판에 붙인 글상자다(화이트보드 글상자 기획) — 넣은 차례(앞이 아래)이고, 그림 위·획 아래에 그린다. 글상자가 없으면 키를 쓰지 않는다
//     (글상자 없는 판의 본문은 이 키를 더하기 전과 바이트까지 같다 — 옛 판(앱)은 이 키를 모르는 키로 extra 에 담아 다시 쓴다).
//     { "x", "y", "w", "fs", "kind": "plain"|"code"|"md"|"rich", "lang"?, "theme"?, "src", "spans"? }
//     x·y 는 왼쪽 위(좌표 범위 안), w 는 판 단위 폭(IMG_MIN~COORD_MAX — 글은 이 폭에서 줄을 바꾼다), fs 는 판 단위 글자 크기(FS_MIN~FS_MAX).
//     lang 은 코드 언어(LANG_RE — 글자·숫자·+#._- 32자까지), theme 은 글상자별 테마 이름(THEME_RE — 없으면 판 배경을 따르는 기본, 모르는 이름도 기본으로 그린다).
//     src 는 원문(UTF-16 TEXT_MAX(2만) 글자까지). spans 는 원문 앞에서부터의 서식 조각 [{ "n": 글자 수(UTF-16, 1 이상), "k"?, "c"?, "bg"?, "f"?, "z"?, "b"?, "i"?, "u"?, "s"? }]
//     이다 — n 의 합은 src 길이 이하(나머지는 서식 없음). k 는 토큰 종류(KIND_RE — 코드는 chroma 의 hl-*, md 는 md-*, 테마 무관 분류명),
//     c·bg 는 글자·바탕 색(#rrggbb 소문자), f 는 글꼴 이름 목록(FONT_RE — 100자까지, 그 기기에 없으면 대체 글꼴), z 는 글자 크기 배율(Z_SPAN 0.25~4),
//     b·i·u·s 는 굵게·기울임·밑줄·취소선(1). 조각 수는 원문 글자 수 이하다. 글상자 수·원문 글자 합 상한은 LIMIT.texts(1000)·LIMIT.textChars(200만).
//     쓸 때 x·y·w 는 그림과 같이, fs 는 셋째 자리로 반올림한다. 모르는 조각 키는 버린다.
//   · 모르는 최상위 키는 버리지 않고 extra 에 담아 다시 쓴다(뒤 판이 더한 키를 옛 판이 고쳐 써도 잃지 않게). 획·그림 안의 모르는 키는 버린다.
//   · v 가 VERSION 보다 크면 readOnly 로 연다(읽을 수 있으면 보여 주되 고쳐 쓰지 않는다 — 쓰는 쪽은 whiteboard.js).
//   · bg 가 모르는 값이면 "dark" 로 읽는다. view 가 없으면 {0, 0, 1}, z 는 ZMIN~ZMAX 로, x·y 는 좌표 범위로 끌어 맞춘다(거부하지 않는다).
//
// 중계 묶음 v1 — 표면이 강사의 판을 보기 전용 화면으로 내보내는 연산(whiteboard.js relay → viewer). 정본은 이 주석과 parseBatch·wire*:
//   묶음은 JSON 한 줄 { "v": 1, "k": "reset"|""|"off", "ops": [연산, …] } 이다(키 차례도 이대로).
//   · k "reset" 은 그 묶음부터 판 전체를 새로 만든다(받는 쪽은 지금 상태를 버린다). 큰 판의 reset 은 여러 묶음으로 나뉜다 — 첫 묶음만 "reset",
//     나머지는 "" 로 이어 붙는다(받는 쪽이 중간 상태를 잠깐 그려도 된다). "" 는 앞 상태에 더하는 증분, "off" 는 표면이 닫혔다(판 없음 — ops 는 비었다).
//   · 연산(배열 — 첫 칸이 이름. 수의 반올림은 파일 형식과 같다 — 좌표 둘째 자리, 필압·굵기 셋째 자리, 보기 z 넷째 자리):
//       ["h", 이름, bg]                       판 머리 — reset 안에, 그리고 이름·배경이 바뀔 때. 이름은 NAME_MAX(200) 글자까지.
//       ["s", id, "pen"|"hl", 색 번호, 굵기, [x, y, 필압, …]]  획 넣기(새 획·되돌리기로 돌아온 획 모두). 겹침 차례는 id 차례다(작은 id 가 아래).
//                                             같은 id 가 이미 있으면 바꾼다. 손을 뗀 뒤 확정된 획만 온다(긋는 중의 점은 오지 않는다).
//       ["a", id, [x, y, 필압, …]]             바로 앞의 s 에 점을 잇는다 — 한 묶음에 들지 않는 긴 획만 s 와 a 여럿으로 나뉜다. 없는 id 면 어긋남.
//       ["d", [id, …]]                         획 빼기(지우개·되돌리기). 없는 id 는 건너뛴다.
//       ["i", id, x, y, w, h, mime, 해시]      그림 넣기(넣기·되돌리기). 바이트는 싣지 않는다 — 해시는 그림 파일 바이트의 sha-256(소문자 hex 64 글자)이다.
//                                             겹침 차례는 id 차례이고 그림은 늘 모든 획 아래다. 같은 id 가 이미 있으면 바꾼다.
//       ["g", id, x, y, w, h]                  그림 옮기기·크기. 없는 id 면 어긋남.
//       ["x", [id, …]]                         그림 빼기. 없는 id 는 건너뛴다.
//       ["v", x, y, z, W, H]                   강사의 보기(화면 왼쪽 위의 판 좌표·배율)와 화면 크기(CSS px — 정수 1~VIEW_PX).
//       ["t", id, x, y, w, fs, kind, lang, theme, src, spans]  글상자 넣기·바꾸기(화이트보드 글상자 기획 — 값의 뜻·검사는 파일 형식 「texts」 와 같다. lang·theme 은 없으면 "").
//                                             같은 id 가 이미 있으면 바꾼다(고치기·테마 바꾸기도 이것이다). 겹침 차례는 id 차례, 글상자는 그림 위·획 아래다.
//       ["ta", id, src, spans]                 바로 앞의 t 에 원문·조각을 잇는다 — 한 묶음에 들지 않는 긴 글상자만 t 와 ta 여럿으로 나뉜다. 없는 id 면 어긋남.
//       ["tg", id, x, y, w, fs]                글상자 옮기기·폭 바꾸기. 없는 id 면 어긋남.
//       ["tx", [id, …]]                        글상자 빼기. 없는 id 는 건너뛴다.
//     옛 뷰어는 t·ta·tg·tx 를 모르는 연산으로 건너뛴다(글상자만 보이지 않는다).
//     획·그림의 id 는 1 이상 안전한 정수이고 한 reset 안에서만 뜻이 있다(reset 은 앞 id 를 모두 버린다). 모르는 이름의 연산은 건너뛴다(뒤 판이 더한 연산).
//   · 읽을 때(parseBatch) 파일 형식과 같은 수치 범위(좌표·굵기·색·필압·그림 w·h·mime)를 보고, 하나라도 틀리면 그 묶음 전체를 거부한다.
//     v 가 1 이 아니거나 k 를 모르면 거부한다(v 는 형식이 바뀔 때만 올린다). 판 상한(LIMIT)은 묶음을 적용하는 쪽이 본다(whiteboard.js viewer).
//   · 크기: 내는 쪽은 묶음 하나를 BATCH_MAX(192KB — UTF-8 바이트) 안으로 낸다. 읽는 쪽은 BATCH_READ(1MB 글자)를 넘는 본문을 읽지 않는다.
(function (root, factory) {
  const m = factory();
  if (typeof module === "object" && module.exports) module.exports = m;
  else root.ItdaWbCore = m;
})(typeof window !== "undefined" ? window : this, function () {
  "use strict";

  const ZMIN = 0.1, ZMAX = 8;
  const COORD_MAX = 1e9, W_MIN = 0.01, W_MAX = 10000; // 좌표·굵기 범위(머리 주석 「수치 범위」)
  const INDEX_MAX = 4 * COORD_MAX; // 색인·타일이 칸 번호를 셀 때 끌어 맞추는 끝(좌표 범위에 굵기·화면 여유를 더해도 넉넉하다)
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // ---- 보기(view): { x, y, z } — 화면 점(CSS px, 판 왼쪽 위 기준) s = (w - (x, y)) * z. x·y 는 화면 왼쪽 위의 판 좌표다(엔진은 boundView 로 묶는다).
  const toWorld = (v, sx, sy) => ({ x: v.x + sx / v.z, y: v.y + sy / v.z });
  const toScreen = (v, wx, wy) => ({ x: (wx - v.x) * v.z, y: (wy - v.y) * v.z });
  // anchor 는 판의 점 w 가 화면 (sx, sy) 에 오도록 배율 z 의 보기를 만든다(오므리기·커서 기준 확대가 모두 이것이다).
  function anchor(w, sx, sy, z) {
    z = clamp(z, ZMIN, ZMAX);
    return { x: w.x - sx / z, y: w.y - sy / z, z };
  }
  const zoomAt = (v, sx, sy, z) => anchor(toWorld(v, sx, sy), sx, sy, z);
  const panBy = (v, dsx, dsy) => ({ x: v.x - dsx / v.z, y: v.y - dsy / v.z, z: v.z });
  // boundView 는 cssW × cssH 화면 전체가 좌표 범위(±COORD_MAX) 안에 오도록 보기를 묶는다(엔진의 보기 바꾸기·크기 바꾸기·판 읽기가 모두 거친다).
  // 왼쪽 위 원점 x 는 [-COORD_MAX, COORD_MAX - cssW/z], y 는 [-COORD_MAX, COORD_MAX - cssH/z] 안이다 — 화면 안의 점은 늘 좌표 범위 안이다.
  // 화면이 좌표 세계보다 넓으면(배율 하한 0.1 에서 2억 px 넘는 화면 — 생기지 않는 크기) 그 축은 가운데(0)에 둔다.
  function boundView(v, cssW, cssH) {
    const span = (o, len) => (len > 2 * COORD_MAX ? -len / 2 : clamp(o, -COORD_MAX, COORD_MAX - len));
    return { x: span(v.x, (cssW || 0) / v.z), y: span(v.y, (cssH || 0) / v.z), z: v.z };
  }
  // inRange 는 판의 점 (x, y) 가 유한하고 좌표 범위 안인가다(표면이 받는 모든 점 — 쓴 점·coalesced·뗀 자리·예측 꼬리 — 이 거친다).
  const inRange = (x, y) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= COORD_MAX && Math.abs(y) <= COORD_MAX;
  // snap 은 그리기용 보기다 — 원점이 장치 픽셀에 맞아 타일을 옮겨 그려도 흐려지지 않는다. 입력은 맞추기 전 보기를 쓴다(작은 이동이 반올림에 먹히지 않게).
  function snap(v, dpr) {
    const k = v.z * dpr;
    return { x: Math.round(v.x * k) / k, y: Math.round(v.y * k) / k, z: v.z };
  }

  // ---- 획 굵기: 펜은 반지름이 필압(0~1)을 따른다. p 0.59 쯤이 기본 굵기다.
  const penRadius = (w, p) => (w * (0.35 + 1.1 * p)) / 2;
  // speedPressure 는 필압이 없는 입력(마우스·손가락)의 가짜 필압이다 — 빠를수록 가늘다. 점이 아니라 굵기만 이전 값과 섞는다.
  function speedPressure(prev, pxPerMs) {
    const target = clamp(0.8 - pxPerMs * 0.22, 0.18, 0.8);
    return prev == null ? target : prev * 0.65 + target * 0.35;
  }

  // ---- 외곽선: pts = [x, y, p, x, y, p, …](판 좌표), w = 기준 굵기(판 단위).
  // 돌려주는 poly 는 평평한 [x, y, …] 다각형(왼쪽 가장자리 → 끝 둥근 마개 → 오른쪽 가장자리 거꾸로 → 시작 둥근 마개)이다.
  // 꼭짓점 법선은 들어오는·나가는 방향의 가운데이고 마이터 길이(최대 2배)로 굵기를 지킨다. 120° 넘게 꺾인 곳은 joins 에
  // 원(x, y, r)을 더한다 — 다각형이 접히는 곳을 원으로 메운다(같은 색으로 따로 채운다).
  function outline(pts, w, seg) {
    seg = seg || 12;
    const P = [];
    for (let i = 0; i + 2 < pts.length; i += 3) {
      const n = P.length;
      if (n && Math.abs(pts[i] - P[n - 3]) < 1e-9 && Math.abs(pts[i + 1] - P[n - 2]) < 1e-9) continue;
      P.push(pts[i], pts[i + 1], pts[i + 2]);
    }
    const n = P.length / 3, poly = [], joins = [];
    if (!n) return { poly, joins };
    const r = i => penRadius(w, P[3 * i + 2]);
    if (n === 1) {
      const R = r(0);
      for (let k = 0; k < 2 * seg; k++) {
        const a = (k / (2 * seg)) * Math.PI * 2;
        poly.push(P[0] + Math.cos(a) * R, P[1] + Math.sin(a) * R);
      }
      return { poly, joins };
    }
    const L = [], Rt = [];
    let t0 = null, t1 = null;
    for (let i = 0; i < n; i++) {
      const x = P[3 * i], y = P[3 * i + 1];
      let inx = 0, iny = 0, outx = 0, outy = 0, hasIn = false, hasOut = false;
      if (i > 0) { const dx = x - P[3 * i - 3], dy = y - P[3 * i - 2], l = Math.hypot(dx, dy); inx = dx / l; iny = dy / l; hasIn = true; }
      if (i < n - 1) { const dx = P[3 * i + 3] - x, dy = P[3 * i + 4] - y, l = Math.hypot(dx, dy); outx = dx / l; outy = dy / l; hasOut = true; }
      let tx, ty, scale = 1;
      if (hasIn && hasOut) {
        tx = inx + outx; ty = iny + outy;
        const l = Math.hypot(tx, ty);
        const cosHalf = Math.sqrt(Math.max(0, (1 + inx * outx + iny * outy) / 2));
        if (l < 1e-6) { tx = outx; ty = outy; } else { tx /= l; ty /= l; }
        if (cosHalf >= 0.5) scale = 1 / cosHalf;
        else joins.push(x, y, r(i));
      } else if (hasOut) { tx = outx; ty = outy; } else { tx = inx; ty = iny; }
      if (i === 0) t0 = [tx, ty];
      if (i === n - 1) t1 = [tx, ty];
      const R = r(i) * scale, nx = -ty * R, ny = tx * R;
      L.push(x + nx, y + ny);
      Rt.push(x - nx, y - ny);
    }
    for (let i = 0; i < L.length; i++) poly.push(L[i]);
    // 끝 마개: +법선 → 진행 방향 → -법선(각이 줄어드는 쪽)
    const ex = P[3 * n - 3], ey = P[3 * n - 2], er = r(n - 1), ea = Math.atan2(t1[1], t1[0]);
    for (let k = 1; k < seg; k++) {
      const a = ea + Math.PI / 2 - (k / seg) * Math.PI;
      poly.push(ex + Math.cos(a) * er, ey + Math.sin(a) * er);
    }
    for (let i = Rt.length - 2; i >= 0; i -= 2) poly.push(Rt[i], Rt[i + 1]);
    // 시작 마개: -법선 → 거꾸로 방향 → +법선
    const sx = P[0], sy = P[1], sr = r(0), sa = Math.atan2(t0[1], t0[0]);
    for (let k = 1; k < seg; k++) {
      const a = sa - Math.PI / 2 - (k / seg) * Math.PI;
      poly.push(sx + Math.cos(a) * sr, sy + Math.sin(a) * sr);
    }
    return { poly, joins };
  }

  // curve 는 점 사이를 centripetal Catmull-Rom 곡선으로 잇는 그리기용 점열이다 — 받은 점은 전부 그대로 지나고(쓴 그대로),
  // 점이 성긴 곳(빠른 마우스·손가락)에서 꺾인 직선 대신 둥근 선이 된다. 획 자료(pts)는 바꾸지 않는다. step 은 조각 길이(판 단위)다.
  function curve(pts, step) {
    const n = pts.length / 3;
    if (n < 3) return pts;
    const out = [], MAXSUB = 24;
    const X = i => pts[3 * Math.max(0, Math.min(n - 1, i))], Y = i => pts[3 * Math.max(0, Math.min(n - 1, i)) + 1];
    for (let i = 0; i < n - 1; i++) {
      const x1 = X(i), y1 = Y(i), x2 = X(i + 1), y2 = Y(i + 1), p1 = pts[3 * i + 2], p2 = pts[3 * i + 5];
      out.push(x1, y1, p1);
      const len = Math.hypot(x2 - x1, y2 - y1), sub = Math.min(MAXSUB, Math.floor(len / step));
      if (sub < 2) continue;
      let x0 = X(i - 1), y0 = Y(i - 1), x3 = X(i + 2), y3 = Y(i + 2);
      if (i === 0) { x0 = 2 * x1 - x2; y0 = 2 * y1 - y2; }
      if (i === n - 2) { x3 = 2 * x2 - x1; y3 = 2 * y2 - y1; }
      const d01 = Math.sqrt(Math.hypot(x1 - x0, y1 - y0)) || 1e-6, d12 = Math.sqrt(len) || 1e-6, d23 = Math.sqrt(Math.hypot(x3 - x2, y3 - y2)) || 1e-6;
      // 접선(centripetal 매개변수) → Hermite
      const m1x = (x1 - x0) / d01 - (x2 - x0) / (d01 + d12) + (x2 - x1) / d12, m1y = (y1 - y0) / d01 - (y2 - y0) / (d01 + d12) + (y2 - y1) / d12;
      const m2x = (x2 - x1) / d12 - (x3 - x1) / (d12 + d23) + (x3 - x2) / d23, m2y = (y2 - y1) / d12 - (y3 - y1) / (d12 + d23) + (y3 - y2) / d23;
      const t1x = m1x * d12, t1y = m1y * d12, t2x = m2x * d12, t2y = m2y * d12;
      for (let k = 1; k < sub; k++) {
        const t = k / sub, t2 = t * t, t3 = t2 * t;
        const h1 = 2 * t3 - 3 * t2 + 1, h2 = t3 - 2 * t2 + t, h3 = -2 * t3 + 3 * t2, h4 = t3 - t2;
        out.push(h1 * x1 + h2 * t1x + h3 * x2 + h4 * t2x, h1 * y1 + h2 * t1y + h3 * y2 + h4 * t2y, p1 + (p2 - p1) * t);
      }
    }
    out.push(pts[3 * n - 3], pts[3 * n - 2], pts[3 * n - 1]);
    return out;
  }

  // ---- 상자·맞히기
  function strokeBox(pts, pad) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i + 2 < pts.length; i += 3) {
      const x = pts[i], y = pts[i + 1];
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
  }
  const boxHit = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = clamp(t, 0, 1);
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }
  // strokeRadius 는 획의 i 번째 점 굵기(반지름)다 — 펜은 필압, 형광펜은 일정.
  const strokeRadius = (s, i) => (s.tool === "hl" ? s.w / 2 : penRadius(s.w, s.pts[3 * i + 2]));
  // hitStroke 는 판의 점 (x, y) 에서 반지름 r 인 지우개 원이 획 s 에 닿는가다.
  function hitStroke(s, x, y, r) {
    const p = s.pts, n = p.length / 3;
    if (n === 1) return Math.hypot(x - p[0], y - p[1]) <= r + strokeRadius(s, 0);
    for (let i = 0; i < n - 1; i++) {
      const rr = Math.max(strokeRadius(s, i), strokeRadius(s, i + 1));
      if (segDist(x, y, p[3 * i], p[3 * i + 1], p[3 * i + 3], p[3 * i + 4]) <= r + rr) return true;
    }
    return false;
  }

  // ---- 공간 색인: 칸(cell 판 단위) 격자 해시. 너무 큰 획(칸 64개 넘게)은 big 에 두고 늘 후보로 본다.
  class Grid {
    constructor(cell) { this.cell = cell || 512; this.map = new Map(); this.big = new Set(); this.stamp = 0; this.size = 0; }
    // range 는 상자 b 가 걸친 칸 번호다 — 좌표를 ±INDEX_MAX 로 끌어 맞춰 칸 번호가 늘 안전한 정수다(i + 1 !== i — 반복이 끝난다).
    // 범위 밖 상자는 끝 칸에 모이고, 후보를 고른 뒤 boxHit 로 다시 보므로 결과는 맞다.
    range(b) {
      const c = this.cell, f = x => Math.floor(clamp(x, -INDEX_MAX, INDEX_MAX) / c);
      return [f(b[0]), f(b[1]), f(b[2]), f(b[3])];
    }
    insert(s) {
      const [i0, j0, i1, j1] = this.range(s.box);
      this.size++;
      if ((i1 - i0 + 1) * (j1 - j0 + 1) > 64) { this.big.add(s); s._cells = null; return; }
      s._cells = [];
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const k = i + "," + j;
        let a = this.map.get(k);
        if (!a) this.map.set(k, (a = new Set()));
        a.add(s);
        s._cells.push(k);
      }
    }
    remove(s) {
      this.size--;
      if (!s._cells) { this.big.delete(s); return; }
      for (const k of s._cells) {
        const a = this.map.get(k);
        if (a) { a.delete(s); if (!a.size) this.map.delete(k); }
      }
      s._cells = null;
    }
    clear() { this.map.clear(); this.big.clear(); this.size = 0; }
    // query 는 상자 b 에 걸친 획을 id 차례(쓴 차례)로 돌려준다.
    query(b) {
      const st = ++this.stamp, out = [];
      const take = s => { if (s._q !== st && boxHit(s.box, b)) { s._q = st; out.push(s); } };
      const [i0, j0, i1, j1] = this.range(b);
      const cells = (i1 - i0 + 1) * (j1 - j0 + 1);
      if (cells > this.map.size) {
        for (const [k, a] of this.map) {
          const c = k.indexOf(","), i = +k.slice(0, c), j = +k.slice(c + 1);
          if (i >= i0 && i <= i1 && j >= j0 && j <= j1) for (const s of a) take(s);
        }
      } else {
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
          const a = this.map.get(i + "," + j);
          if (a) for (const s of a) take(s);
        }
      }
      for (const s of this.big) take(s);
      out.sort((a, b) => a.id - b.id);
      return out;
    }
  }

  // ---- 타일: 한 변 px 장치 픽셀. 배율 z·dpr 에서 타일 하나는 판 단위 T = px / (z * dpr) 이다. 타일 (i, j) 는 판 [iT, (i+1)T) × [jT, (j+1)T).
  const tileWorld = (z, dpr, px) => px / (z * dpr);
  const tileBox = (i, j, T) => [i * T, j * T, (i + 1) * T, (j + 1) * T];
  // tilesFor 는 보기 v 로 cssW × cssH 화면을 덮는 타일 (i, j) 들이다 — 가운데에서 가까운 차례(먼저 구울 것).
  // 보기 원점은 ±INDEX_MAX 로 끌어 맞춘다 — 타일 번호가 안전한 정수라 반복이 끝난다(엔진의 보기는 boundView 로 이미 좌표 범위 안이다).
  function tilesFor(v, cssW, cssH, T) {
    if (!(T > 0) || !(v.z > 0)) return [];
    const x0 = clamp(v.x, -INDEX_MAX, INDEX_MAX), y0 = clamp(v.y, -INDEX_MAX, INDEX_MAX), x1 = x0 + cssW / v.z, y1 = y0 + cssH / v.z;
    const i0 = Math.floor(x0 / T), j0 = Math.floor(y0 / T), i1 = Math.floor((x1 - 1e-9) / T), j1 = Math.floor((y1 - 1e-9) / T);
    const ci = (x0 + x1) / 2 / T - 0.5, cj = (y0 + y1) / 2 / T - 0.5, out = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) out.push([i, j, (i - ci) * (i - ci) + (j - cj) * (j - cj)]);
    out.sort((a, b) => a[2] - b[2]);
    return out.map(t => [t[0], t[1]]);
  }

  // ---- 파일 형식(머리 주석 「파일 형식 v1」)
  const FORMAT = "itda-whiteboard", VERSION = 1;
  const COLORS = 8; // 색 번호 개수(whiteboard.js 의 팔레트 길이와 같다)
  const BGS = ["dark", "light", "grid"];
  // LIMIT 은 판 하나의 상한이다(잠정 — 화이트보드 기획 ④). 넘는 파일은 읽지 않고, 표면은 넘게 그리거나 넣지 않는다(whiteboard.js room·imgRoom).
  // images 는 그림 수, imageBytes 는 그림 바이트(base64 를 푼 크기) 합이다.
  const LIMIT = { strokes: 50000, points: 3000000, images: 200, imageBytes: 24 * 1024 * 1024, texts: 1000, textChars: 2000000 };
  const KNOWN = ["format", "v", "name", "bg", "view", "strokes", "images", "texts"];
  // 글상자(머리 주석 「texts」)
  const TEXT_KINDS = ["plain", "code", "md", "rich"], TEXT_MAX = 20000, FS_MIN = 0.05, FS_MAX = 10000, Z_SPAN = [0.25, 4];
  const LANG_RE = /^[A-Za-z0-9+#._-]{1,32}$/, THEME_RE = /^[a-z0-9-]{1,32}$/, KIND_RE = /^[a-z0-9-]{1,16}$/, COLOR_RE = /^#[0-9a-f]{6}$/;
  const FONT_RE = /^[\p{L}\p{N} ,'"._-]{1,100}$/u;
  const MIMES = ["image/png", "image/jpeg"], IMG_MIN = 0.01; // 그림의 mime·w·h 하한(머리 주석 「images」)
  const r2 = x => Math.round(x * 100) / 100, r3 = x => Math.round(x * 1000) / 1000, r4 = x => Math.round(x * 10000) / 10000;
  const rv = x => r2(clamp(x, -COORD_MAX, COORD_MAX)), rw = w => clamp(r3(w), W_MIN, W_MAX); // 보기·굵기 — 범위 안으로 끌어 맞춘 반올림(serialize)
  // rp 는 획의 점 좌표다 — 끌어 맞추지 않는다(범위 밖이면 던진다 — 머리 주석 「쓸 때」).
  const rp = x => { if (!(Number.isFinite(x) && Math.abs(x) <= COORD_MAX)) throw new RangeError("획의 점 좌표 " + x + " 가 좌표 범위(±" + COORD_MAX + ") 밖이다"); return r2(x); };
  const fin = x => typeof x === "number" && Number.isFinite(x);

  // ---- base64(그림 data) — 표면은 data URL 을 fetch·<img> 로 읽지 않고 이것으로 바이트를 푼다(CSP 에 기대지 않게 — whiteboard.js)
  const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", B64RE = /^[A-Za-z0-9+/]*={0,2}$/;
  const B64V = new Int16Array(128).fill(-1);
  for (let i = 0; i < 64; i++) B64V[B64.charCodeAt(i)] = i;
  // b64Ok 는 s 가 비지 않은 패딩 포함 base64 인가다(글자·길이 4 의 배수). b64Bytes 는 풀면 몇 바이트인가다(b64Ok 인 s 만).
  const b64Ok = s => typeof s === "string" && s.length > 0 && s.length % 4 === 0 && B64RE.test(s);
  const b64Bytes = s => (s.length / 4) * 3 - (s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0);
  // b64Decode 는 b64Ok 인 s 를 바이트(Uint8Array)로 푼다.
  function b64Decode(s) {
    const out = new Uint8Array(b64Bytes(s));
    let o = 0;
    for (let i = 0; i < s.length; i += 4) {
      const a = B64V[s.charCodeAt(i)], b = B64V[s.charCodeAt(i + 1)], c = B64V[s.charCodeAt(i + 2)], d = B64V[s.charCodeAt(i + 3)];
      const n = (a << 18) | (b << 12) | ((c < 0 ? 0 : c) << 6) | (d < 0 ? 0 : d);
      out[o++] = n >> 16;
      if (o < out.length) out[o++] = (n >> 8) & 255;
      if (o < out.length) out[o++] = n & 255;
    }
    return out;
  }
  // imageBox 는 그림 im = { x, y, w, h } 의 판 상자다.
  const imageBox = im => [im.x, im.y, im.x + im.w, im.y + im.h];

  const ri = w => clamp(r2(w), IMG_MIN, COORD_MAX); // 그림 w·h — 범위 안으로 끌어 맞춘 반올림(serialize)

  // roundPts 는 획의 점을 쓸 꼴로 반올림한다(좌표 둘째·필압 셋째 자리) — 좌표가 범위 밖이면 RangeError(rp). serialize 와 중계(wireStroke)가 같이 쓴다.
  function roundPts(pts) {
    const p = new Array(pts.length);
    for (let i = 0; i < pts.length; i += 3) { p[i] = rp(pts[i]); p[i + 1] = rp(pts[i + 1]); p[i + 2] = r3(pts[i + 2]); }
    return p;
  }

  // ---- 글상자(머리 주석 「texts」)
  // checkSpans 는 조각 배열 a 를 검사해 아는 키만 남긴 새 배열을 돌려준다(틀리면 null). len 은 원문 길이(UTF-16) — n 의 합이 이를 넘으면 틀리다.
  function checkSpans(a, len) {
    if (a == null) return [];
    if (!Array.isArray(a) || a.length > Math.max(1, len)) return null;
    const out = [];
    let sum = 0;
    for (const g of a) {
      if (!g || typeof g !== "object" || Array.isArray(g) || !Number.isSafeInteger(g.n) || g.n < 1) return null;
      sum += g.n;
      if (sum > len) return null;
      const s = { n: g.n };
      if (g.k != null) { if (typeof g.k !== "string" || !KIND_RE.test(g.k)) return null; s.k = g.k; }
      for (const key of ["c", "bg"]) if (g[key] != null) { if (typeof g[key] !== "string" || !COLOR_RE.test(g[key])) return null; s[key] = g[key]; }
      if (g.f != null) { if (typeof g.f !== "string" || !FONT_RE.test(g.f)) return null; s.f = g.f; }
      if (g.z != null) { if (!fin(g.z) || g.z < Z_SPAN[0] || g.z > Z_SPAN[1]) return null; s.z = g.z; }
      for (const key of ["b", "i", "u", "s"]) if (g[key] != null) { if (g[key] !== 1 && g[key] !== 0 && g[key] !== true && g[key] !== false) return null; if (g[key] === 1 || g[key] === true) s[key] = 1; }
      out.push(s);
    }
    return out;
  }
  // checkText 는 글상자 하나의 값을 검사해 { x, y, w, fs, kind, lang, theme, src, spans } 또는 까닭 문자열(틀림)을 돌려준다. 파일 형식과 중계가 같이 쓴다.
  function checkText(x, y, w, fs, kind, lang, theme, src, spans) {
    if (!fin(x) || !fin(y) || Math.abs(x) > COORD_MAX || Math.abs(y) > COORD_MAX) return "x·y 가 좌표 범위(±" + COORD_MAX + ")의 유한수가 아니다";
    if (!fin(w) || w < IMG_MIN || w > COORD_MAX) return "w 가 " + IMG_MIN + "~" + COORD_MAX + " 의 유한수가 아니다";
    if (!fin(fs) || fs < FS_MIN || fs > FS_MAX) return "fs 가 " + FS_MIN + "~" + FS_MAX + " 의 유한수가 아니다";
    if (!TEXT_KINDS.includes(kind)) return "kind 가 " + TEXT_KINDS.join("·") + " 가 아니다";
    if (lang != null && lang !== "" && (typeof lang !== "string" || !LANG_RE.test(lang))) return "lang 이 언어 이름이 아니다";
    if (theme != null && theme !== "" && (typeof theme !== "string" || !THEME_RE.test(theme))) return "theme 이 테마 이름이 아니다";
    if (typeof src !== "string" || !src.length || src.length > TEXT_MAX) return "src 가 1~" + TEXT_MAX + " 글자 문자열이 아니다";
    const sp = checkSpans(spans, src.length);
    if (!sp) return "spans 가 조각 배열이 아니다";
    return { x, y, w, fs, kind, lang: lang || "", theme: theme || "", src, spans: sp };
  }
  const rfs = v => clamp(r3(v), FS_MIN, FS_MAX);
  // textOut 은 글상자 t 를 파일에 쓸 꼴로 만든다(lang·theme·spans 는 비었으면 쓰지 않는다). x·y 가 범위 밖이면 RangeError(rp).
  function textOut(t) {
    const o = { x: rp(t.x), y: rp(t.y), w: ri(t.w), fs: rfs(t.fs), kind: TEXT_KINDS.includes(t.kind) ? t.kind : "plain" };
    if (t.lang) o.lang = t.lang;
    if (t.theme) o.theme = t.theme;
    o.src = String(t.src);
    if (t.spans && t.spans.length) o.spans = t.spans.map(spanOut);
    return o;
  }
  function spanOut(s) {
    const o = { n: s.n };
    for (const k of ["k", "c", "bg", "f"]) if (s[k]) o[k] = s[k];
    if (s.z != null && s.z !== 1) o.z = r3(s.z);
    for (const k of ["b", "i", "u", "s"]) if (s[k]) o[k] = 1;
    return o;
  }
  // sliceSpans 는 조각 spans 를 원문 [a, b) 구간으로 자른다(중계가 긴 글상자를 t·ta 로 나눌 때).
  function sliceSpans(spans, a, b) {
    const out = [];
    let at = 0;
    for (const s of spans || []) {
      const s0 = at, s1 = at + s.n;
      at = s1;
      const lo = Math.max(a, s0), hi = Math.min(b, s1);
      if (hi > lo) out.push(Object.assign({}, s, { n: hi - lo }));
      if (at >= b) break;
    }
    return out;
  }

  // ---- 붙여넣기 판정의 순수 부분(whiteboard.js onPaste — 차례: 그림 > VS Code > 코드 HTML > 펜스 > md > rich > plain·코드처럼 보이는 글)
  // fenceCode 는 글 전체가 ``` 펜스 하나뿐인가다 — 앞뒤 빈 줄을 뺀 첫 줄이 ```(또는 ~~~)+언어, 마지막 줄이 같은 펜스이고 사이에 펜스 줄이 없으면 { lang, src }, 아니면 null.
  function fenceCode(text) {
    const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
    while (lines.length && !lines[0].trim()) lines.shift();
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    if (lines.length < 2) return null;
    const m = /^\s{0,3}(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/.exec(lines[0]);
    if (!m) return null;
    const fence = m[1], close = new RegExp("^\\s{0,3}" + (fence[0] === "`" ? "`" : "~") + "{" + fence.length + ",}\\s*$");
    if (!close.test(lines[lines.length - 1])) return null;
    const body = lines.slice(1, -1);
    if (body.some(l => /^\s{0,3}(`{3,}|~{3,})/.test(l))) return null;
    const lang = LANG_RE.test(m[2]) ? m[2] : "";
    return { lang, src: body.join("\n") };
  }
  // mdScore 는 md 표지의 점수다 — 줄마다 제목(#~###### 뒤 공백)·펜스(```)·표(| … | 와 구분 줄 |---|) 는 2점, 목록(- * + 1. 1) 뒤 공백)·인용(>)·
  // 굵게(**…**)·링크([글](주소)) 는 1점(줄 하나에 가장 높은 것 하나만). looksMd 는 점수 2 이상이다(목록 한 줄·굵게 한 군데만으로는 md 가 아니다).
  function mdScore(text) {
    const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
    let score = 0;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (/^\s{0,3}#{1,6}\s+\S/.test(l) || /^\s{0,3}(`{3,}|~{3,})/.test(l)) score += 2;
      else if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(lines[i + 1])) score += 2;
      else if (/^\s*([-*+]|\d{1,9}[.)])\s+\S/.test(l) || /^\s{0,3}>\s?/.test(l) || /\*\*[^*\s][^*]*\*\*/.test(l) || /\[[^\]\n]+\]\([^)\s]+\)/.test(l)) score += 1;
    }
    return score;
  }
  const looksMd = text => mdScore(text) >= 2;
  // looksCode 는 일반 글이 코드처럼 보이는가다 — 두 줄 이상이고, 줄의 30% 이상이 ; { } ) 로 끝나거나, 코드 첫 낱말(def·class·import·func·function·
  // const·let·var·return·#include·package·public·private·fn·SELECT 등)로 시작하는 줄이 두 줄 이상이거나, 들여쓴 줄이 절반 넘고 기호(=(){}[];<>) 비율이 6% 이상.
  function looksCode(text) {
    const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n").filter(l => l.trim());
    if (lines.length < 2) return false;
    const ends = lines.filter(l => /[;{})]\s*$/.test(l)).length;
    const kw = lines.filter(l => /^\s*(def|class|import|from|func|function|const|let|var|return|if|for|while|#include|package|public|private|fn|async|export|SELECT|INSERT|UPDATE)\b/.test(l)).length;
    const ind = lines.filter(l => /^(\t| {2,})\S/.test(l)).length;
    const all = lines.join(""), sym = (all.match(/[=(){}[\];<>]/g) || []).length / Math.max(1, all.length);
    return ends / lines.length >= 0.3 || kw >= 2 || (ind / lines.length > 0.5 && sym >= 0.06);
  }
  // vscodeLang 은 클립보드 vscode-editor-data(JSON — { mode }) 의 언어다(읽지 못하면 null — VS Code 복사가 아니다, 언어를 모르면 "").
  function vscodeLang(json) {
    if (typeof json !== "string" || !json) return null;
    let j;
    try { j = JSON.parse(json); } catch (e) { return null; }
    if (!j || typeof j !== "object") return null;
    const m = typeof j.mode === "string" ? j.mode : "";
    return LANG_RE.test(m) && m !== "plaintext" ? m : "";
  }

  // ---- 색(rich 붙여넣기의 대비 보정 — whiteboard.js). parseColor 는 CSS 색 글자(#rgb·#rrggbb·rgb()·rgba()·이름 몇 개)를 #rrggbb 로(모르면 null, 투명은 null).
  const NAMED = { black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000", blue: "#0000ff", gray: "#808080", grey: "#808080", yellow: "#ffff00",
    orange: "#ffa500", purple: "#800080", navy: "#000080", maroon: "#800000", teal: "#008080", silver: "#c0c0c0", olive: "#808000", lime: "#00ff00",
    aqua: "#00ffff", fuchsia: "#ff00ff", darkgray: "#a9a9a9", darkgrey: "#a9a9a9", lightgray: "#d3d3d3", lightgrey: "#d3d3d3", windowtext: "#000000" };
  const hex2 = v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0");
  function parseColor(s) {
    if (typeof s !== "string") return null;
    s = s.trim().toLowerCase();
    if (NAMED[s]) return NAMED[s];
    let m = /^#([0-9a-f]{3})$/.exec(s);
    if (m) return "#" + m[1].split("").map(c => c + c).join("");
    if ((m = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/.exec(s))) return s.length === 9 && s.slice(7) === "00" ? null : "#" + m[1];
    m = /^rgba?\(\s*([\d.]+)%?\s*[, ]\s*([\d.]+)%?\s*[, ]\s*([\d.]+)%?\s*(?:[,/]\s*([\d.]+)(%?)\s*)?\)$/.exec(s);
    if (m) {
      if (m[4] != null && Number(m[4]) === 0) return null;
      return "#" + hex2(+m[1]) + hex2(+m[2]) + hex2(+m[3]);
    }
    return null;
  }
  const rgbOf = c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  function luminance(c) {
    const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const [r, g, b] = rgbOf(c);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  // contrast 는 두 색의 WCAG 대비비(1~21)다.
  function contrast(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  // CONTRAST_MIN 은 대비 보정의 기준이다 — 글자 색과 그 뒤 바탕의 대비가 3:1(WCAG 큰 글자·그래픽 기준) 아래면 fixContrast 가 바탕의 반대쪽(어두운 바탕이면 흰색,
  // 밝은 바탕이면 검정)으로 섞어 3:1 이 되는 가장 가까운 색을 돌려준다(색상 기운은 남는다). 기준 안이면 그대로다.
  // 방향은 양 끝(흰색·검정)과 바탕의 실제 대비로 고른다 — 한쪽만 기준을 넘으면 그쪽, 둘 다면 위 밝기 규칙, 둘 다 못 넘으면 더 큰 쪽
  // (흰색·검정 대비의 곱은 늘 21 이라 더 큰 쪽은 √21 ≈ 4.58 이상 — 기준 3 에 늘 닿는다).
  const CONTRAST_MIN = 3;
  function fixContrast(c, bg) {
    if (contrast(c, bg) >= CONTRAST_MIN) return c;
    const cw = contrast("#ffffff", bg), ck = contrast("#000000", bg), okW = cw >= CONTRAST_MIN, okK = ck >= CONTRAST_MIN;
    const white = okW && okK ? luminance(bg) < 0.4 : okW || okK ? okW : cw >= ck;
    const to = white ? [255, 255, 255] : [0, 0, 0], from = rgbOf(c);
    for (let k = 1; k <= 20; k++) {
      const t = k / 20, m = "#" + from.map((v, i) => hex2(v + (to[i] - v) * t)).join("");
      if (contrast(m, bg) >= CONTRAST_MIN) return m;
    }
    return to[0] ? "#ffffff" : "#000000";
  }

  // serialize 는 판 b ={ name, bg, view: {x, y, z}, strokes: [{ tool, color, w, pts }], images: [{ x, y, w, h, mime, data }], extra } 를
  // 파일 본문(JSON 문자열)으로 만든다(그림이 없으면 images 키를 쓰지 않는다).
  // extra(모르는 최상위 키)는 아는 키 뒤에 그대로 싣는다 — 아는 키와 이름이 겹치면 아는 키가 이긴다.
  // 획의 점 좌표가 범위 밖이면 RangeError 를 던진다(부르는 쪽은 저장을 멈추고 판을 메모리에 둔다 — whiteboard.js snapshot).
  function serialize(b) {
    const v = b.view || { x: 0, y: 0, z: 1 };
    const out = { format: FORMAT, v: VERSION, name: String(b.name || ""), bg: BGS.includes(b.bg) ? b.bg : "dark",
      view: { x: rv(v.x), y: rv(v.y), z: r4(clamp(v.z, ZMIN, ZMAX)) }, strokes: [] };
    for (const s of b.strokes || []) out.strokes.push({ t: s.tool === "hl" ? "hl" : "pen", c: s.color, w: rw(s.w), p: roundPts(s.pts) });
    const imgs = b.images || [];
    if (imgs.length) out.images = imgs.map(im => ({ x: rp(im.x), y: rp(im.y), w: ri(im.w), h: ri(im.h), mime: im.mime, data: im.data }));
    const txts = b.texts || [];
    if (txts.length) out.texts = txts.map(textOut);
    const extra = b.extra || {};
    for (const k of Object.keys(extra)) if (!KNOWN.includes(k)) out[k] = extra[k];
    return JSON.stringify(out);
  }

  // parse 는 파일 본문을 검증해 { ok: true, board, readOnly, v } 또는 { ok: false, error } 를 돌려준다. lim 은 시험용 상한(없으면 LIMIT).
  // board = { name, bg, view, strokes: [{ tool, color, w, pts }], images: [{ x, y, w, h, mime, data }], extra }(images 가 없는 파일은 빈 배열).
  function parse(text, lim) {
    lim = lim || LIMIT;
    let j;
    try { j = JSON.parse(text); } catch (e) { return { ok: false, error: "JSON 이 아니다" }; }
    if (!j || typeof j !== "object" || Array.isArray(j)) return { ok: false, error: "최상위가 객체가 아니다" };
    if (j.format !== FORMAT) return { ok: false, error: "format 이 " + FORMAT + " 가 아니다" };
    if (!Number.isInteger(j.v) || j.v < 1) return { ok: false, error: "v 가 1 이상 정수가 아니다" };
    if (j.name != null && typeof j.name !== "string") return { ok: false, error: "name 이 문자열이 아니다" };
    if (j.bg != null && typeof j.bg !== "string") return { ok: false, error: "bg 가 문자열이 아니다" };
    let view = { x: 0, y: 0, z: 1 };
    if (j.view != null) {
      const v = j.view;
      if (typeof v !== "object" || !fin(v.x) || !fin(v.y) || !fin(v.z) || v.z <= 0) return { ok: false, error: "view 가 유한한 {x, y, z} 가 아니다" };
      view = { x: clamp(v.x, -COORD_MAX, COORD_MAX), y: clamp(v.y, -COORD_MAX, COORD_MAX), z: clamp(v.z, ZMIN, ZMAX) };
    }
    if (!Array.isArray(j.strokes)) return { ok: false, error: "strokes 가 배열이 아니다" };
    if (j.strokes.length > lim.strokes) return { ok: false, error: "획이 상한(" + lim.strokes + ")을 넘는다" };
    const strokes = [];
    let points = 0;
    for (let k = 0; k < j.strokes.length; k++) {
      const s = j.strokes[k], bad = why => ({ ok: false, error: "획 " + k + ": " + why });
      if (!s || typeof s !== "object") return bad("객체가 아니다");
      if (s.t !== "pen" && s.t !== "hl") return bad("t 가 pen·hl 이 아니다");
      if (!Number.isInteger(s.c) || s.c < 0 || s.c >= COLORS) return bad("c 가 0~" + (COLORS - 1) + " 정수가 아니다");
      if (!fin(s.w) || s.w < W_MIN || s.w > W_MAX) return bad("w 가 " + W_MIN + "~" + W_MAX + " 의 유한수가 아니다");
      if (!Array.isArray(s.p) || s.p.length < 3 || s.p.length % 3) return bad("p 가 [x, y, 필압, …] 꼴이 아니다");
      points += s.p.length / 3;
      if (points > lim.points) return { ok: false, error: "점이 상한(" + lim.points + ")을 넘는다" };
      const pts = new Array(s.p.length);
      for (let i = 0; i < s.p.length; i++) {
        const x = s.p[i];
        if (!fin(x)) return bad("p[" + i + "] 가 유한수가 아니다");
        if (i % 3 !== 2 && Math.abs(x) > COORD_MAX) return bad("p[" + i + "] 가 좌표 범위(±" + COORD_MAX + ") 밖이다");
        pts[i] = i % 3 === 2 ? clamp(x, 0, 1) : x;
      }
      strokes.push({ tool: s.t, color: s.c, w: s.w, pts });
    }
    const images = [];
    if (j.images != null) {
      const maxN = lim.images != null ? lim.images : LIMIT.images, maxB = lim.imageBytes != null ? lim.imageBytes : LIMIT.imageBytes;
      if (!Array.isArray(j.images)) return { ok: false, error: "images 가 배열이 아니다" };
      if (j.images.length > maxN) return { ok: false, error: "그림이 상한(" + maxN + ")을 넘는다" };
      let bytes = 0;
      for (let k = 0; k < j.images.length; k++) {
        const g = j.images[k], bad = why => ({ ok: false, error: "그림 " + k + ": " + why });
        if (!g || typeof g !== "object") return bad("객체가 아니다");
        if (!fin(g.x) || !fin(g.y) || Math.abs(g.x) > COORD_MAX || Math.abs(g.y) > COORD_MAX) return bad("x·y 가 좌표 범위(±" + COORD_MAX + ")의 유한수가 아니다");
        if (!fin(g.w) || !fin(g.h) || g.w < IMG_MIN || g.h < IMG_MIN || g.w > COORD_MAX || g.h > COORD_MAX) return bad("w·h 가 " + IMG_MIN + "~" + COORD_MAX + " 의 유한수가 아니다");
        if (!MIMES.includes(g.mime)) return bad("mime 이 " + MIMES.join("·") + " 가 아니다");
        if (!b64Ok(g.data)) return bad("data 가 base64 가 아니다");
        bytes += b64Bytes(g.data);
        if (bytes > maxB) return { ok: false, error: "그림 바이트 합이 상한(" + maxB + ")을 넘는다" };
        images.push({ x: g.x, y: g.y, w: g.w, h: g.h, mime: g.mime, data: g.data });
      }
    }
    const texts = [];
    if (j.texts != null) {
      const maxN = lim.texts != null ? lim.texts : LIMIT.texts, maxC = lim.textChars != null ? lim.textChars : LIMIT.textChars;
      if (!Array.isArray(j.texts)) return { ok: false, error: "texts 가 배열이 아니다" };
      if (j.texts.length > maxN) return { ok: false, error: "글상자가 상한(" + maxN + ")을 넘는다" };
      let chars = 0;
      for (let k = 0; k < j.texts.length; k++) {
        const g = j.texts[k];
        if (!g || typeof g !== "object" || Array.isArray(g)) return { ok: false, error: "글상자 " + k + ": 객체가 아니다" };
        const t = checkText(g.x, g.y, g.w, g.fs, g.kind, g.lang, g.theme, g.src, g.spans);
        if (typeof t === "string") return { ok: false, error: "글상자 " + k + ": " + t };
        chars += t.src.length;
        if (chars > maxC) return { ok: false, error: "글상자 글자 합이 상한(" + maxC + ")을 넘는다" };
        texts.push(t);
      }
    }
    const extra = {};
    for (const key of Object.keys(j)) if (!KNOWN.includes(key)) extra[key] = j[key];
    const board = { name: j.name || "", bg: BGS.includes(j.bg) ? j.bg : "dark", view, strokes, images, texts, extra };
    return { ok: true, board, readOnly: j.v > VERSION, v: j.v };
  }

  // ---- 중계 묶음 v1(머리 주석 「중계 묶음 v1」)
  const BATCH_V = 1, BATCH_MAX = 192 * 1024, BATCH_READ = 1024 * 1024, NAME_MAX = 200, VIEW_PX = 100000;
  const BATCH_KINDS = ["reset", "", "off"], HASH_RE = /^[0-9a-f]{64}$/;
  // wire* 는 내는 쪽의 연산을 만든다(반올림은 파일 형식과 같다). 획·그림 자리가 좌표 범위 밖이면 RangeError 를 던진다(부르는 쪽이 그 연산을 뺀다).
  const wireName = name => Array.from(String(name || "")).slice(0, NAME_MAX).join("");
  const wireHead = (name, bg) => ["h", wireName(name), BGS.includes(bg) ? bg : "dark"];
  const wireStroke = (id, s) => ["s", id, s.tool === "hl" ? "hl" : "pen", s.color, rw(s.w), roundPts(s.pts)];
  const wireImage = (id, im, hash) => ["i", id, rp(im.x), rp(im.y), ri(im.w), ri(im.h), im.mime, hash];
  const wireGeom = (id, im) => ["g", id, rp(im.x), rp(im.y), ri(im.w), ri(im.h)];
  const wireText = (id, t) => { const o = textOut(t); return ["t", id, o.x, o.y, o.w, o.fs, o.kind, o.lang || "", o.theme || "", o.src, o.spans || []]; };
  const wireTextGeom = (id, t) => ["tg", id, rp(t.x), rp(t.y), ri(t.w), rfs(t.fs)];
  const wireView = (v, W, H) => ["v", rv(v.x), rv(v.y), r4(clamp(v.z, ZMIN, ZMAX)), clamp(Math.round(W) || 1, 1, VIEW_PX), clamp(Math.round(H) || 1, 1, VIEW_PX)];
  // batchText 는 미리 JSON 으로 만든 연산 문자열들(opStrs)로 묶음 한 줄을 만든다 — JSON.stringify({ v, k, ops }) 와 같은 글자다.
  const batchText = (k, opStrs) => '{"v":' + BATCH_V + ',"k":' + JSON.stringify(k) + ',"ops":[' + opStrs.join(",") + "]}";
  // utf8Len 은 문자열의 UTF-8 바이트 수다(묶음 크기 상한을 잰다).
  function utf8Len(s) {
    let n = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c < 0x80) n++;
      else if (c < 0x800) n += 2;
      else if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) { n += 4; i++; }
      else n += 3;
    }
    return n;
  }
  const safeId = x => Number.isSafeInteger(x) && x >= 1;
  // batchPts 는 점 배열 p 를 검증해 필압을 0~1 로 끌어 맞춘 새 배열을 돌려준다(틀리면 null — parse 의 획 검사와 같다).
  function batchPts(p) {
    if (!Array.isArray(p) || p.length < 3 || p.length % 3) return null;
    const out = new Array(p.length);
    for (let i = 0; i < p.length; i++) {
      const x = p[i];
      if (!fin(x)) return null;
      if (i % 3 !== 2 && Math.abs(x) > COORD_MAX) return null;
      out[i] = i % 3 === 2 ? clamp(x, 0, 1) : x;
    }
    return out;
  }
  const batchIds = a => (Array.isArray(a) && a.every(safeId) ? a.slice() : null);
  const imgGeomOk = (x, y, w, h) => fin(x) && fin(y) && Math.abs(x) <= COORD_MAX && Math.abs(y) <= COORD_MAX
    && fin(w) && fin(h) && w >= IMG_MIN && h >= IMG_MIN && w <= COORD_MAX && h <= COORD_MAX;
  // parseBatch 는 묶음 본문을 검증해 { ok: true, k, ops } 또는 { ok: false, error } 를 돌려준다. ops 는 풀어 쓴 객체다:
  //   { op: "h", name, bg } · { op: "s", id, tool, color, w, pts } · { op: "a", id, pts } · { op: "d", ids } · { op: "i", id, x, y, w, h, mime, hash }
  //   · { op: "g", id, x, y, w, h } · { op: "x", ids } · { op: "v", x, y, z, W, H }(x·y 는 좌표 범위로, z 는 ZMIN~ZMAX 로 끌어 맞춘다).
  // 모르는 이름의 연산은 건너뛴다. 하나라도 꼴이 틀리면 묶음 전체를 거부한다(머리 주석).
  function parseBatch(text) {
    if (typeof text !== "string" || text.length > BATCH_READ) return { ok: false, error: "묶음이 문자열이 아니거나 " + BATCH_READ + " 글자를 넘는다" };
    let j;
    try { j = JSON.parse(text); } catch (e) { return { ok: false, error: "JSON 이 아니다" }; }
    if (!j || typeof j !== "object" || Array.isArray(j)) return { ok: false, error: "최상위가 객체가 아니다" };
    if (j.v !== BATCH_V) return { ok: false, error: "v 가 " + BATCH_V + " 가 아니다" };
    if (!BATCH_KINDS.includes(j.k)) return { ok: false, error: "k 가 reset·''·off 가 아니다" };
    if (!Array.isArray(j.ops)) return { ok: false, error: "ops 가 배열이 아니다" };
    const ops = [];
    for (let n = 0; n < j.ops.length; n++) {
      const o = j.ops[n], bad = why => ({ ok: false, error: "연산 " + n + ": " + why });
      if (!Array.isArray(o) || typeof o[0] !== "string") return bad("[이름, …] 꼴이 아니다");
      const t = o[0];
      if (t === "h") {
        if (typeof o[1] !== "string" || Array.from(o[1]).length > NAME_MAX) return bad("이름이 " + NAME_MAX + " 글자 이하 문자열이 아니다");
        if (typeof o[2] !== "string") return bad("bg 가 문자열이 아니다");
        ops.push({ op: "h", name: o[1], bg: BGS.includes(o[2]) ? o[2] : "dark" });
      } else if (t === "s") {
        if (!safeId(o[1])) return bad("id 가 1 이상 정수가 아니다");
        if (o[2] !== "pen" && o[2] !== "hl") return bad("도구가 pen·hl 이 아니다");
        if (!Number.isInteger(o[3]) || o[3] < 0 || o[3] >= COLORS) return bad("색 번호가 0~" + (COLORS - 1) + " 정수가 아니다");
        if (!fin(o[4]) || o[4] < W_MIN || o[4] > W_MAX) return bad("굵기가 " + W_MIN + "~" + W_MAX + " 의 유한수가 아니다");
        const pts = batchPts(o[5]);
        if (!pts) return bad("점이 [x, y, 필압, …] 꼴·좌표 범위가 아니다");
        ops.push({ op: "s", id: o[1], tool: o[2], color: o[3], w: o[4], pts });
      } else if (t === "a") {
        if (!safeId(o[1])) return bad("id 가 1 이상 정수가 아니다");
        const pts = batchPts(o[2]);
        if (!pts) return bad("점이 [x, y, 필압, …] 꼴·좌표 범위가 아니다");
        ops.push({ op: "a", id: o[1], pts });
      } else if (t === "d" || t === "x") {
        const ids = batchIds(o[1]);
        if (!ids) return bad("id 목록이 1 이상 정수의 배열이 아니다");
        ops.push({ op: t, ids });
      } else if (t === "i" || t === "g") {
        if (!safeId(o[1])) return bad("id 가 1 이상 정수가 아니다");
        if (!imgGeomOk(o[2], o[3], o[4], o[5])) return bad("x·y·w·h 가 그림 범위가 아니다");
        const g = { op: t, id: o[1], x: o[2], y: o[3], w: o[4], h: o[5] };
        if (t === "i") {
          if (!MIMES.includes(o[6])) return bad("mime 이 " + MIMES.join("·") + " 가 아니다");
          if (typeof o[7] !== "string" || !HASH_RE.test(o[7])) return bad("해시가 sha-256 소문자 hex 가 아니다");
          g.mime = o[6]; g.hash = o[7];
        }
        ops.push(g);
      } else if (t === "v") {
        const [, x, y, z, W, H] = o;
        if (![x, y, z, W, H].every(fin) || z <= 0 || W < 1 || H < 1 || W > VIEW_PX || H > VIEW_PX) return bad("보기가 유한한 x·y·z(>0)·W·H(1~" + VIEW_PX + ") 가 아니다");
        ops.push({ op: "v", x: clamp(x, -COORD_MAX, COORD_MAX), y: clamp(y, -COORD_MAX, COORD_MAX), z: clamp(z, ZMIN, ZMAX), W, H });
      } else if (t === "t") {
        if (!safeId(o[1])) return bad("id 가 1 이상 정수가 아니다");
        const g = checkText(o[2], o[3], o[4], o[5], o[6], o[7], o[8], o[9], o[10]);
        if (typeof g === "string") return bad(g);
        ops.push(Object.assign({ op: "t", id: o[1] }, g));
      } else if (t === "ta") {
        if (!safeId(o[1])) return bad("id 가 1 이상 정수가 아니다");
        if (typeof o[2] !== "string" || !o[2].length || o[2].length > TEXT_MAX) return bad("이을 원문이 1~" + TEXT_MAX + " 글자 문자열이 아니다");
        const sp = checkSpans(o[3], o[2].length);
        if (!sp) return bad("spans 가 조각 배열이 아니다");
        ops.push({ op: "ta", id: o[1], src: o[2], spans: sp });
      } else if (t === "tg") {
        if (!safeId(o[1])) return bad("id 가 1 이상 정수가 아니다");
        const [, , x, y, w, fs] = o;
        if (!imgGeomOk(x, y, w, IMG_MIN) || !fin(fs) || fs < FS_MIN || fs > FS_MAX) return bad("x·y·w·fs 가 글상자 범위가 아니다");
        ops.push({ op: "tg", id: o[1], x, y, w, fs });
      } else if (t === "tx") {
        const ids = batchIds(o[1]);
        if (!ids) return bad("id 목록이 1 이상 정수의 배열이 아니다");
        ops.push({ op: "tx", ids });
      } // 모르는 이름은 건너뛴다(머리 주석)
    }
    if (j.k === "off" && ops.length) return { ok: false, error: "off 묶음에 연산이 있다" };
    return { ok: true, k: j.k, ops };
  }

  // ---- sha-256(중계의 그림 해시 — FIPS 180-4). bytes 는 Uint8Array, 돌려주는 값은 소문자 hex 64 글자다. 브라우저 crypto.subtle 은 보안 문맥에서만 있어 직접 센다.
  const K256 = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  function sha256Hex(bytes) {
    const n = bytes.length, total = Math.ceil((n + 9) / 64) * 64, buf = new Uint8Array(total);
    buf.set(bytes); buf[n] = 0x80;
    const dv = new DataView(buf.buffer), bits = n * 8;
    dv.setUint32(total - 8, Math.floor(bits / 4294967296)); dv.setUint32(total - 4, bits >>> 0);
    const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), w = new Uint32Array(64);
    const ror = (x, k) => (x >>> k) | (x << (32 - k));
    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
      for (let i = 16; i < 64; i++) {
        const a = w[i - 15], b = w[i - 2];
        w[i] = w[i - 16] + (ror(a, 7) ^ ror(a, 18) ^ (a >>> 3)) + w[i - 7] + (ror(b, 17) ^ ror(b, 19) ^ (b >>> 10));
      }
      let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], k = h[7];
      for (let i = 0; i < 64; i++) {
        const t1 = (k + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + K256[i] + w[i]) | 0;
        const t2 = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += k;
    }
    let out = "";
    for (let i = 0; i < 8; i++) out += (h[i] >>> 0).toString(16).padStart(8, "0");
    return out;
  }

  return {
    BATCH_V, BATCH_MAX, BATCH_READ, NAME_MAX, VIEW_PX, wireName, wireHead, wireStroke, wireImage, wireGeom, wireView, batchText, utf8Len, parseBatch, sha256Hex,
    ZMIN, ZMAX, COORD_MAX, W_MIN, W_MAX, clamp, toWorld, toScreen, anchor, zoomAt, panBy, boundView, inRange, snap,
    penRadius, speedPressure, outline, curve, strokeBox, boxHit, segDist, strokeRadius, hitStroke,
    Grid, tileWorld, tileBox, tilesFor,
    FORMAT, VERSION, COLORS, BGS, LIMIT, MIMES, IMG_MIN, serialize, parse, b64Ok, b64Bytes, b64Decode, imageBox,
    TEXT_KINDS, TEXT_MAX, FS_MIN, FS_MAX, Z_SPAN, LANG_RE, THEME_RE, KIND_RE, FONT_RE, checkText, checkSpans, textOut, sliceSpans, wireText, wireTextGeom,
    fenceCode, mdScore, looksMd, looksCode, vscodeLang, parseColor, contrast, fixContrast, CONTRAST_MIN, luminance,
  };
});
