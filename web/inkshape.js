// 판서의 모양 — 슬라이드 발표(ink.js)와 공유 보는 화면(shareink-view.js)이 함께 쓰는 순수 함수와 값이다. 두 쪽이 같은 경로·색·혼합 판정을 쓰므로 획 모양의 규칙은 여기 하나뿐이다.
// 획은 {tool: "pen"|"hl", color(팔레트 번호), width(0~2), pts[x,y,…], press[0~1,…]|null} 이다(설계 px). 모델·입력·공유는 모른다.
(function () {
  "use strict";

  const COLORS = ["#e5342b", "#f28c1e", "#ffd400", "#2fa84f", "#1f6fe0", "#8a3fd1", "#111111", "#ffffff"];
  const HL_SKIP = [6, 7]; // 형광펜에 없는 색 — 검정은 스크린에서, 흰색은 곱하기에서 보이지 않는다
  const WIDTHS = { pen: [2.5, 5, 9], hl: [14, 22, 34] }; // 굵기 3단(설계 px)
  const LASER_LINE = 1500; // 레이저 획(누른 채 끈 선)이 마지막 점부터 다 사라지기까지의 시간(ms) — LASER_HOLD 동안 그대로 있다가 옅어진다
  const DARK_LUM = 0.25;   // 슬라이드 바탕 상대 휘도가 이보다 낮으면 어두운 바탕이다

  // ---- 획 기하
  const r1 = v => Math.round(v * 10) / 10;
  const pressWidth = (w, p) => w * (0.35 + 1.1 * p); // 필압 0.59 쯤이 원래 굵기다
  const widthOf = s => WIDTHS[s.tool][s.width];
  const dot = (cx, cy, c) => "M" + +(cx - c).toFixed(2) + " " + cy + "a" + c + " " + c + " 0 1 0 " + 2 * c + " 0a" + c + " " + c + " 0 1 0 " + -2 * c + " 0Z";
  // linePath 는 고른 굵기 획이다 — 점 사이 가운데를 잇는 2차 곡선.
  function linePath(pts) {
    const n = pts.length / 2;
    let d = "M" + pts[0] + " " + pts[1];
    for (let i = 1; i < n - 1; i++) {
      const x = pts[2 * i], y = pts[2 * i + 1];
      d += "Q" + x + " " + y + " " + r1((x + pts[2 * i + 2]) / 2) + " " + r1((y + pts[2 * i + 3]) / 2);
    }
    return d + "L" + pts[2 * n - 2] + " " + pts[2 * n - 1];
  }
  // pressPiece 는 필압 획의 k 번째 조각(k 째 점의 원 + 다음 점까지의 사다리꼴)이다. 조각이 모두 같은 돌림이라 nonzero 채우기로 겹쳐도 구멍이 나지 않는다.
  function pressPiece(s, k) {
    const pts = s.pts, x = pts[2 * k], y = pts[2 * k + 1], r = r1(pressWidth(widthOf(s), s.press[k]) / 2);
    let d = dot(x, y, r);
    if (2 * k + 2 >= pts.length) return d;
    const x2 = pts[2 * k + 2], y2 = pts[2 * k + 3], r2 = r1(pressWidth(widthOf(s), s.press[k + 1]) / 2), len = Math.hypot(x2 - x, y2 - y) || 1;
    const nx = -(y2 - y) / len, ny = (x2 - x) / len;
    d += "M" + r1(x + nx * r) + " " + r1(y + ny * r) + "L" + r1(x2 + nx * r2) + " " + r1(y2 + ny * r2) + "L" + r1(x2 - nx * r2) + " " + r1(y2 - ny * r2) + "L" + r1(x - nx * r) + " " + r1(y - ny * r) + "Z";
    return d;
  }
  // filled·pathOf 가 획 모양의 하나뿐인 규칙이다 — SVG 도 canvas 도 이 경로를 그대로 쓰므로 획을 끝내도 모양이 바뀌지 않는다. 점 하나는 채운 원이다(canvas 는
  // 길이 0 인 선을 그리지 않는다), 필압 획은 채운 조각이다. 그 밖은 둥근 끝의 선이다.
  const filled = s => !!s.press || s.pts.length === 2;
  function pathOf(s) {
    if (!s.press) return s.pts.length === 2 ? dot(s.pts[0], s.pts[1], widthOf(s) / 2) : linePath(s.pts);
    let d = "";
    for (let k = 0; k < s.pts.length / 2; k++) d += pressPiece(s, k);
    return d;
  }
  // dress 는 SVG path 에 획 s 의 모양을 입힌다 — 표현 속성만 쓴다(CSP style-src 'self').
  function dress(p, s) {
    p.setAttribute("d", pathOf(s));
    if (filled(s)) {
      p.setAttribute("fill", COLORS[s.color]);
      p.setAttribute("stroke", "none");
    } else {
      p.setAttribute("fill", "none");
      p.setAttribute("stroke", COLORS[s.color]);
      p.setAttribute("stroke-width", String(widthOf(s)));
      p.setAttribute("stroke-linecap", "round");
      p.setAttribute("stroke-linejoin", "round");
    }
  }

  // ---- 레이저 빛줄기(itda-markdown#158): 발표자 drawLaser 와 청중 view.drawSpot 이 함께 쓰는 하나뿐인 그리기다.
  // 자취는 누른 채 끈 것만 남는다 — 누르지 않고 움직이는 레이저(호버·마우스 이동)는 끝 빛만 보인다. 꼬리는 획 단위이고, 획은 brk 로 끊긴 연속 점들이다
  // (누르기 하나 = 획 하나). 획은 그려진 모양 그대로 남았다가 획 전체가 한꺼번에 같은 알파로 옅어져 그 자리에서 사라진다 — 꼬리 끝에서 점을 깎으면
  // 따라가는 뱀처럼 보였고(iPad 실기), 나이별 단계 알파는 흐르는 점처럼 보였다. 획의 나이 = now − 획의 마지막 점 시각이다. 나이가 LASER_HOLD 보다
  // 적으면 층 알파 그대로, 그 뒤 LASER_LINE − LASER_HOLD 동안 선형으로 0 이 되고, 다 사라진 획은 점을 모두 버린다(laserKeep).
  // 획마다 층마다 경로 하나·stroke 하나라 경로 안의 겹침은 알파가 쌓이지 않는다(이음매 점 없음). 빛은 shadowBlur 없이 넓고 옅은 선 + 가는 밝은 심이다.
  const LASER_HOLD = 1000;
  // 쉬지 않고 움직여 획이 끝없이 길어지지 않게, 획의 마지막 점보다 이만큼(ms) 넘게 오래된 점은 버린다(평소 발표에서 한 획을 8초 넘게 긋는 일은 드물다).
  const LASER_SPAN = 8000;
  // 층(아래에서 위로): [굵기(화면 px), "r, g, b", 알파]. 바깥 빛 → 빨간 몸 → 분홍빛 흰 심. 밝은 바탕에서는 몸이, 어두운 바탕에서는 빛·심이 보인다.
  const LASER_LAYERS = [[14, "255, 40, 40", 0.16], [5, "255, 45, 45", 0.55], [1.8, "255, 228, 228", 0.95]];
  // 끝(지금 위치)은 진한 원 대신 부드러운 빛 — 반지름(화면 px)과 방사 그라디언트의 [위치, "r, g, b", 알파] 다.
  const LASER_TIP = { r: 12, stops: [[0, "255, 240, 240", 0.95], [0.25, "255, 70, 70", 0.7], [0.6, "255, 40, 40", 0.2], [1, "255, 40, 40", 0]] };
  // 끝 빛은 레이저를 쓸 때만 보인다: 누르는 동안은 그대로, 누르지 않고 움직이다 LASER_TIP_IDLE(ms) 가만 있거나 떼면 LASER_TIP_FADE(ms) 동안 옅어져
  // 사라진다. 청중은 레이저 없음(null)을 받은 때부터 같은 LASER_TIP_FADE 로 옅어진다.
  const LASER_TIP_IDLE = 1000;
  const LASER_TIP_FADE = 300;
  // laserTipFade 는 from(옅어지기 시작하는 시각)에 견준 끝 빛의 지금 알파 배율(1 → 0)이다. 0 이면 다 사라졌다.
  function laserTipFade(from, now) { return now <= from ? 1 : Math.max(0, 1 - (now - from) / LASER_TIP_FADE); }
  // laserRuns 는 점 pts([{x, y, t, brk}])를 획(점 배열)으로 나눈다.
  function laserRuns(pts) {
    const runs = [];
    let run = null;
    for (const p of pts) {
      if (p.brk || !run) runs.push(run = [p]);
      else run.push(p);
    }
    return runs;
  }
  // laserFade 는 획 r 의 지금 알파 배율(1 → 0)이다. 0 이면 다 사라졌다.
  function laserFade(r, now) {
    const age = now - r[r.length - 1].t;
    return age < LASER_HOLD ? 1 : Math.max(0, 1 - (age - LASER_HOLD) / (LASER_LINE - LASER_HOLD));
  }
  // laserKeep 은 보관할 점만 남긴다 — 다 사라진 획은 통째로 버리고, 남은 획에서는 마지막 점보다 LASER_SPAN 넘게 오래된 점만 버린다(획 안의 점은 나이로
  // 빠지지 않는다). 앞이 잘린 획의 첫 점은 brk 로 바꿔 앞 획과 잇지 않는다. 발표자 drawLaser 와 청중 view 가 같은 규칙을 쓴다.
  function laserKeep(pts, now) {
    const out = [];
    for (const r of laserRuns(pts)) {
      if (laserFade(r, now) <= 0) continue;
      const end = r[r.length - 1].t, k = r.filter(p => p.t >= end - LASER_SPAN);
      if (k.length < r.length && !k[0].brk) k[0] = Object.assign({}, k[0], { brk: true });
      for (const p of k) out.push(p);
    }
    return out;
  }
  // paintLaser 는 c 에 꼬리 pts(그릴 canvas 좌표 — laserKeep 을 거친 점)와 끝 tip({x, y, a(알파 배율 — 없으면 1, 0 이면 그리지 않는다)} 또는 null)을 그린다. unit 은 화면 px 하나의 canvas 길이다
  // (발표자 1, 청중 1/배율). 획마다 점 0 → 중점(0,1) 직선, 중점(j-1,j) → 중점(j,j+1) 을 점 j 를 제어점으로 한 곡선, 끝 중점 → 끝 점 직선이다.
  function paintLaser(c, pts, tip, now, unit) {
    c.lineCap = "round";
    c.lineJoin = "round";
    for (const r of laserRuns(pts)) {
      const fade = laserFade(r, now);
      if (r.length < 2 || fade <= 0) continue;
      for (const [w, rgb, a] of LASER_LAYERS) {
        c.lineWidth = w * unit;
        c.strokeStyle = "rgba(" + rgb + ", " + +(a * fade).toFixed(4) + ")";
        c.beginPath();
        c.moveTo(r[0].x, r[0].y);
        for (let j = 1; j < r.length - 1; j++) c.quadraticCurveTo(r[j].x, r[j].y, (r[j].x + r[j + 1].x) / 2, (r[j].y + r[j + 1].y) / 2);
        c.lineTo(r[r.length - 1].x, r[r.length - 1].y);
        c.stroke();
      }
    }
    const ta = tip ? (tip.a == null ? 1 : tip.a) : 0;
    if (ta > 0) {
      const r = LASER_TIP.r * unit, g = c.createRadialGradient(tip.x, tip.y, 0, tip.x, tip.y, r);
      for (const [o, rgb, a] of LASER_TIP.stops) g.addColorStop(o, "rgba(" + rgb + ", " + +(a * ta).toFixed(4) + ")");
      c.fillStyle = g;
      c.beginPath(); c.arc(tip.x, tip.y, r, 0, 7); c.fill();
    }
  }

  // ---- 슬라이드 바탕의 밝기: 형광펜 혼합을 고른다. 판서 색이 아니라 슬라이드 바탕이 기준이다. kia 의 제목·맨 구역 장처럼 면이 장식(.slide-deco 의
  // 가상 요소)으로 칠해지는 슬라이드가 있어 쪽 배경색만으로는 모른다. 슬라이드 절반 이상을 덮는 불투명한 장식 면이 있으면 그 색을 본다.
  function parseColor(c) {
    let m = /^rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[,/ ]+([\d.]+))?/.exec(c || "");
    if (m) return { r: m[1] / 255, g: m[2] / 255, b: m[3] / 255, a: m[4] === undefined ? 1 : +m[4] };
    m = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: *\/ *([\d.]+))?/.exec(c || "");
    return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null;
  }
  function luminance(c) {
    const f = v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  }
  function slideDark(pg, w, h) {
    const cs = window.getComputedStyle;
    if (!cs) return false;
    let c = parseColor(cs(pg).backgroundColor);
    const deco = pg.querySelector(".slide-deco");
    if (deco) for (const part of ["::before", "::after"]) {
      const s = cs(deco, part), face = parseColor(s.backgroundColor);
      if (face && face.a > 0.5 && parseFloat(s.width) >= w / 2 && parseFloat(s.height) >= h / 2) c = face;
    }
    return !!c && c.a > 0.5 && luminance(c) < DARK_LUM;
  }

  window.ItdaInkShape = { COLORS, HL_SKIP, WIDTHS, LASER_LINE, LASER_HOLD, LASER_SPAN, LASER_LAYERS, LASER_TIP_IDLE, LASER_TIP_FADE, r1, widthOf, filled, pathOf, dress, laserKeep, laserTipFade, paintLaser, parseColor, luminance, slideDark };
})();
