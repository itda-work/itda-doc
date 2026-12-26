// 코드 블록 복사 단추(itda-markdown#160) — itda-markdown 이 내장하는 기본 window.ItdaCodeCopy. 공유 화면(share.html 이 /_/codecopy.js 로 싣는다 —
// share.js hostPart("CodeCopy") 가 arm·handler 를 부른다)·웹 뷰어(web/viewer/index.html)·발표(present.js 노트 칸 arm)가 쓴다.
// 데스크톱 호스트처럼 같은 자리(/_/codecopy.js)에 자기 파일을 내는 호스트는 그 파일이 이 파일 대신 실린다(이 파일은 그 호스트를 바꾸지 않는다).
//
// 단추: 코드 블록(pre > code)의 오른쪽 위 button.itda-codecopy(type=button, aria-label 「코드 복사」, 글자 없이 SVG). pre 맨 끝(code 밖)에
// 붙어 code.textContent 를 더럽히지 않고(쪽 나눔 줄 계산·검색·표 복사에 끼지 않는다), 안 글자가 없어 pre.textContent 도 그대로다.
// .raw-source(안전 모드 원문 블록)·mermaid 원문(code.language-mermaid)·그림 상자(.diagram) 안 pre 에는 달지 않는다.
// 모양은 이 파일이 아니라 창 틀 CSS 몫이다(web/viewer/viewer.css — 웹 뷰어와 호스트 창 틀 자리를 대신 쓰는 호스트).
//
// 복사 글: 누른 블록 글자(조각을 모은 것) 그대로를 넣되, 셸 블록이면 명령만 고른다(pick):
//   셸 블록 = code 의 언어가 console·shell-session·sh·bash·zsh·pwsh·powershell. 화면 글자(줄) 기준이다 — 구문 강조 토큰(hl-gp 등)은 보지 않는다
//   (console 의 「# 주석」 줄도 프롬프트 토큰을 받고, sh·pwsh 의 「$ 」 는 토큰이 없다).
//   줄 맨 앞이 「$ 」(달러 + 공백)인 줄이 하나라도 있으면 그 줄들만 「$ 」 를 떼고 넣는다. 그 줄이 「\」(pwsh·powershell 은 「`」 — 바로 앞이 같은
//   글자가 아니어야 한다, 홀수 개)로 끝나면 다음 줄을 같은 명령으로 그대로 잇는다(이어지는 동안 계속). 고른 줄은 「\n」 으로 잇고 끝에 줄바꿈을 붙이지 않는다
//   (명령이 여럿이면 사이 줄바꿈은 남는다). 고른 글 끝의 빈 줄(공백뿐 포함 — 이음이 빈 줄로 끝난 경우)은 뗀다.
//   「$」 만 있는 줄·「$x」·「$IID = …」(달러 뒤 공백 없음)는 프롬프트가 아니다. 「$ 」 뒤에 글자가 없는 줄(공백뿐 포함 — 다음 입력을 기다리는 빈
//   프롬프트)은 고르지 않고 이음도 시작하지 않는다. 이 규칙은 itda-hyve#1148 의 같은 기능(pick)과 같다(이음 글자 홀수 개 판정·CRLF 만 다르다).
//   고를 명령이 없거나 셸 블록이 아니면 블록 전체(원문 그대로 — CRLF·끝 줄바꿈 그대로).
// 길게 누르기(터치·펜 ~500ms)·Alt+누르기(마우스·키보드)는 언제나 블록 전체다.
// 알림(handler 의 deps.toast — 사용자 결정 2026-12-02, itda-markdown#160): 탭·click(명령만이든 블록 전체든)은 「복사했습니다」, 길게 누르기·Alt 는
// 「전체를 복사했습니다」. 쓰지 못하면 「복사하지 못했습니다 — 까닭」: 브라우저 길(navigator.clipboard·대체 복사)이 둘 다 실패하면 「브라우저가
// 클립보드 쓰기를 막았습니다」, 호스트 쓰기(setWriter)가 false·throw·reject 면 「앱이 클립보드 쓰기를 거절했습니다」, 쓰기 전에 깨지면(코드 글 읽기)
// 「코드 글을 읽지 못했습니다」. 누른 단추는 잠깐(1.5초) 체크 아이콘(실패면 × 아이콘·failed 표지)으로 바뀐다.
// 발표 화면(#present — 발표 중 body 의 다른 자식인 토스트는 가려진다)에서는 같은 글을 #present 안 상태 칸(div.itda-codecopy-status,
// role=status — 모양은 present.css)에 2초 보인다. 청중 화면(pr-audience)에는 보이지 않는다.
// 발표 안에서는 지금 조작할 수 있는 단추만 단추로 본다 — 덱 단추는 지금 장이고 검은 화면(#present.pr-black-on — present.css 가 숨기고,
// 누르기는 발표의 「다음」으로 간다)·한눈에 보기가 아닐 때, 노트 단추는 노트가 열려 보일 때(덮개 위에 따로 보이는 노트 칸의 단추는 그대로 쓴다).
// 복사의 세 단계(아래 「복사 문맥과 자격」): 누르기 시작 때 문맥(단추·발표 root·청중 여부)을 잡고, 클립보드에 쓰기 직전 한 곳(copyable)에서
// 자격을 보고(누르는 사이 장을 넘기거나 노트를 접거나 검은 화면이 되면 쓰지 않는다) 요청 번호를 올린다(앞 요청의 늦은 대체 쓰기·알림은 버린다).
// 대체 복사 textarea 는 지금 포커스를 받을 수 있는 곳(발표 중이면 지금 #present)에, 발표 알림은 잡아 둔 root 가 아직 붙어 있을 때만 그 안에 둔다.
//
// 쪽 나눔 조각 잇기: pager.js splitPre 가 자른 뒷조각은 class="cont" 이고 조각마다 data-body-line(그 조각의 첫 내용 줄)을 단다.
// b 가 a 의 뒷조각 ⇔ b 가 cont 이고 둘 다 data-body-line 이 있고 b.data-body-line == a.data-body-line + (a 의 내용 줄 수).
// 줄 번호가 없는 pre(인용·목록 안)는 splitPre 가 조각마다 블록 지문 data-split-of 와 블록 안 상대 줄 data-split-at 을 단다 — 둘 중 하나라도
// 지문이 있으면 b 가 cont 이고 지문이 같고 b.data-split-at == a.data-split-at + (a 의 내용 줄 수)일 때만 잇는다(이웃 블록과 섞이지 않는다).
// splitPre 가 조각을 「줄들 + 줄바꿈 하나」로 만들어, 조각의 code 글자를 이어 붙이면 원래 블록 글자(끝 줄바꿈 하나 포함)다.
// 모으는 범위: 본문 pre 는 같은 .pages(#pages·발표 덱 .pr-deck) 안 노트 밖 pre 끼리, 노트 칸(.slide-note — .sn-body 를 감싼다 — ·발표 .pr-notes-body)
// 의 pre 는 그 칸 안 pre 끼리다(본문과 노트는 서로 잇지 않는다). .raw-source 는 잇지 않는다.
//
// 클립보드: navigator.clipboard.writeText, 없거나 거절되면 숨긴 textarea + execCommand("copy")(누른 처리 안에서 바로 — 공유 화면은 http 라
// navigator.clipboard 가 없다). 숨긴 textarea 는 발표 중(body.presenting)이면 지금 #present 안에 둔다(발표 중 body 의 다른 자식은
// visibility:hidden 이라 포커스·선택을 받지 못한다 — present.css).
// 호스트 쓰기: ItdaCodeCopy.setWriter(fn) 로 걸면(스크립트를 싣는 순간부터 받는다 — 같은 함수로 다시 걸어도 되고, setWriter(null) 로 푼다)
// 복사는 브라우저 길 대신 fn(글) 한 번으로 한다 — 자격 검사(copyable)·요청 번호 뒤 실제 쓰기 자리에서. fn 이 true(또는 Promise<true>)를 돌려줄 때만
// 성공이다. 앱(itda-hyve-ios#91)은 이 길로 앱 클립보드에 쓴다 — 브라우저 클립보드처럼 사용자 활성화를 요구하지 않는다.
// 계약: fn 은 요청마다 곧바로 불린다(앞 요청의 Promise 를 기다리지 않는다). 호스트는 불린 차례대로 클립보드 쓰기를 확정한다 — 그래야 마지막
// 요청의 글이 클립보드에 남는다. 웹은 최신 요청의 결과만 알린다(요청 번호). 앱(iOS)은 메인 스레드에서 차례로 처리해 이 계약을 지킨다.
//
// 누름: 단추에서 시작한 pointerdown·mousedown·touchstart·contextmenu 는 문서 붙잡기 단계에서 전파를 막는다 — 발표 넘김·판서·크게 보기·끌기·
// 스와이프로 새지 않는다(present.js onMouse·ink.js BLOCKED 도 .itda-codecopy 를 거른다). 다만 발표(#present) 안의 mousedown 은 막지 않는다 —
// 발표 root 의 onMouse 가 뗀 지난 누르기의 click 먹기 깃발(eats — 주인 있는 깃발 목록)을 먼저 내리고 .itda-codecopy 를 걸러 돌아가야, 앞선 판서
// 누르기의 click 이 오지 않았을 때도 이 단추의 click 이 창 붙잡기 단계(present.js eatClick)에 먹히지 않는다. click 은 handler 가 받아 기본 동작·전파를 막는다.
// 길게 누르기는 터치·펜 pointerdown 에서 500ms(LONG_MS) 타이머로 판단한다. 호스트 쓰기가 걸려 있으면 문턱이 지나는 순간(손을 떼기 전) 블록 전체를
// 복사하고 알린다(그 뒤 떼기는 먹는다). 없으면 문턱에서 단추를 「눌림 확정」 모양(class held — viewer.css)으로 바꾸고 손을 뗄 때(pointerup — 사용자
// 활성화 사건. 브라우저 클립보드는 활성화 없는 타이머 쓰기를 거절한다) 블록 전체를 복사한다.
// 길게 누르기는 주 포인터(isPrimary)의 기본 단추(button 0) 누르기 하나만 잰다 — 진행 중에는 다른 포인터(둘째 손가락·마우스)가 그 기록을
// 지우거나 바꾸지 못한다(그 포인터의 pointerdown 은 먹기 표지도 내리지 않는다). 문턱에서 이미 복사했으면 같은 단추로 온 포인터 click 한 번만
// 먹는다(두 번 복사하지 않는다 — 시간은 뗄 때부터 EAT_MS). 키보드·접근성 활성화(click.detail 0)는 먹지 않고 복사한다. 누르기가 끝난 뒤의 새 주
// pointerdown 은 먹기 표지를 내린다(새 누르기의 click 은 먹지 않는다).
// 문턱 전에 손가락이 10px 넘게 움직이거나 pointercancel·창 blur 이거나 단추를 조작할 수 없게 되면(copyable — 장·공개 단계·노트·발표가 원문을 가림)
// 예약을 푼다. 문턱 뒤 움직임·blur 는 「이미 복사함」 을 되돌리지 않는다(뒤따르는 click 은 그대로 먹는다). 짧은 탭은 마우스와 같이 click 으로 복사한다.
// 복사는 단추가 직접 받은 입력으로만 한다 — 단추 밖으로 간 사건은 보지 않는다. 받아들이는 깨지는 입력(사용자 결정 2026-12-02 「단순화」):
//   ① 단추를 빗나간 가장자리 탭은 발표가 넘긴다.
//   ② 단추에서 시작한 누르기의 호환 mousedown·click 만 단추 밖(본문·링크)으로 가면 그 대상의 동작이 일어난다 — 짧은 탭은 복사가 빠지고, 문턱에서
//      이미 복사했으면 복사와 넘김·링크 열기가 함께 일어난다(문턱 뒤 움직임·장 넘김·노트 접기 뒤 포함). 반대로 click 만 단추로 오면 복사가 더해진다.
//   ③ 동시에 댄 둘째 손가락은 따로 길게 복사하지 않는다(그 손가락의 click 은 탭으로 복사한다).
// ②는 실기에서 관측되지 않았다 — 관측되면 그 기기의 사건 순서를 회귀 시험으로 삼아 다시 넓힌다(code_copy_present.cjs 구간 4 대조 사례).
// contextmenu 의 기본 동작(길게 누르기 메뉴)은 그 단추의 터치·펜 누르기가 진행 중이거나 HELD_MS(1초) 안에 길게 누른 단추일 때만 막는다 —
// 마우스 오른쪽 클릭 메뉴는 그대로 둔다(전파는 어느 쪽이든 막는다 — itda-hyve#1148 과 같은 범위).
// 숨긴 textarea 로 복사한 뒤에는 그 전의 포커스(복사 단추 자신은 빼고)와 문서 선택·입력란 선택을 되돌린다.
// 누른 뒤에는 단추에 포커스를 남기지 않는다(blur — 발표 키가 단추로 가지 않게).
//
// 터미널에 입력(itda-markdown#168 — 받는 쪽 itda-hyve-ios#92. 3차 사용자 결정 2026-12-03: 앱이 확인 대화상자를 띄우고 「입력」 이면 지금 터미널 세션에
// 한 번 넣는다. 5차(같은 날): 대화상자에서 글을 고치고 「Enter 도 누르기」(기본 켬)로 실행까지 할지는 앱이 정한다 — 웹은 고른 글만 넘긴다.
// 이름 setDraft 는 1차 그대로): 호스트가 ItdaCodeCopy.setDraft(fn) 로 걸면(스크립트를 싣는 순간부터 받는다 —
// setDraft(null)·함수 아닌 값은 푼다) 복사 단추가 달린 블록 가운데 넘길 명령이 있는 블록(draftPlan — 쪽 나눔 조각은 모은 블록 기준)에만 복사 단추
// 옆 button.itda-codedraft(type=button, aria-label·title 「터미널에 입력」, 글자 없이 터미널 SVG)를 단다. 걸거나 풀면 문서에 이미 단
// 단추도 곧바로 달거나 뗀다(syncDraft — 복사 단추가 있는 pre 를 다시 본다). 넘길 명령은
//   ① copyPlan(pre, false) 이 「$ 」 프롬프트로 명령을 고른(commands — 위 「복사 글」) 블록이면 고른 명령 글(끝 줄바꿈을 뗀 것 — 이음·여러 명령이면
//      줄바꿈이 든 글 그대로, 한 줄 제한은 앱이 판정한다),
//   ② 아니면 프롬프트 없는 셸 블록 글이 한 줄 명령일 때 그 한 줄(앞뒤 공백 뗌 — oneLine: 앞뒤 빈 줄·끝 줄바꿈을 떼고 줄바꿈 없는 한 줄,
//      「#」 주석 줄·이음 글자로 끝나는 줄은 아니다 — itda-markdown#168 2차, 사용자 결정 2026-12-03)다.
// 프롬프트 없는 여러 줄 셸 블록·셸이 아닌 블록에는 달지 않는다(전체로 대신하지 않는다).
// 누르면(탭·click — 길게 누르기·Alt 는 뜻이 없다, 같은 click) 그 글을 fn(글) 에 곧바로 한 번 넘긴다. fn 의 답(값 또는 Promise 의 값)은 셋이다:
//   정확히 true → 「터미널에 입력했습니다」(체크 아이콘), 정확히 문자열 "cancel"(확인 대화상자 취소·무응답 등) → 알림 없이 단추를 원래대로(취소는
//   실패가 아니다), 그 밖(false·undefined·다른 값·throw·reject) → 「터미널에 입력하지 못했습니다 — 앱이 거절했습니다」(× 아이콘).
// 까닭 안내는 앱 화면 몫이다 — 한 줄 제한 등도 앱이 판정한다. 알림은 이 단추들의 최신 요청 결과만(draftSeq — 복사 요청 번호와 따로라 서로의
// 대체 쓰기·알림을 막지 않는다).
// 범위는 복사 단추와 같다(5차 — 사용자 결정 2026-12-03 「발표 모드에서도 보이게」): 문서 본문(문서 보기의 노트 칸 .slide-note 포함)과 발표 기기의
// 덱·노트(#present — 덱 사본에는 문서 쪽 단추가 따라오고, 노트 칸은 present.js 의 arm 이 단다). 넘길 수 있는가는 복사 단추의 자격(copyable — 지금 장·
// 열린 노트·검은 화면과 한눈에 보기 아님·발표 중 가려진 원문 아님)에 청중 화면(pr-audience) 아님을 더한 것이다(draftable). 청중 화면·검은 화면의 덱·
// 썸네일·축소본·다음 장 미리보기·돋보기 사본에는 보이지 않는다(present.css·viewer.css 가 숨기고, present.js 가 사본에서 뗀다). setDraft 를 걸지 않은
// 호스트에는 없다. 발표 안 결과 알림은 복사처럼 #present 상태 칸에도 같은 글을 보인다(취소는 알리지 않는다). 누르기는 복사 단추처럼 문서 붙잡기
// 단계에서 전파를 막아 장 넘김·크게 보기·판서로 새지 않는다 — 발표 안 mousedown 만은 발표 root 까지 보낸다(위 「누름」. present.js NOT_STAGE·
// Z_BLOCKED·ink.js BLOCKED 가 .itda-codedraft 를 거른다).
(function (root) {
  "use strict";

  const BTN = "itda-codecopy";
  const SHELLS = ["console", "shell-session", "sh", "bash", "zsh", "pwsh", "powershell"];
  const LONG_MS = 500, MOVE_PX = 10, EAT_MS = 800, FLASH_MS = 1500, HELD_MS = 1000;
  // 아이콘은 Lucide copy·check 꼴이다(LICENSE-Lucide.txt). 단추 안 글자는 없다(SVG 만) — aria-label 은 속성이라 pre.textContent 에 들어가지 않는다.
  const SVG_COPY = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>';
  const SVG_CHECK = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 6 9 17l-5-5"/></svg>';
  // Lucide x 꼴 — 복사 실패
  const SVG_FAIL = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  const STATUS = "itda-codecopy-status", STATUS_MS = 2000; // 발표 화면의 상태 칸
  // 알림 글(머리 주석 「알림」). 실패는 MSG.fail + 「 — 」 + 까닭(why — 쓰기 길이 단 표지 itdaWhy)
  const MSG = { copied: "복사했습니다", whole: "전체를 복사했습니다", fail: "복사하지 못했습니다",
    why: { blocked: "브라우저가 클립보드 쓰기를 막았습니다", app: "앱이 클립보드 쓰기를 거절했습니다", read: "코드 글을 읽지 못했습니다" } };
  // 터미널에 입력 단추(머리 주석 「터미널에 입력」). 아이콘은 Lucide terminal 꼴. CANCEL 은 앱이 확인 대화상자에서 취소했을 때의 답 값
  const DRAFT = "itda-codedraft", DRAFT_LABEL = "터미널에 입력", CANCEL = "cancel";
  const SVG_TERM = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m4 17 6-6-6-6M12 19h8"/></svg>';
  const DMSG = { ok: "터미널에 입력했습니다", fail: "터미널에 입력하지 못했습니다 — 앱이 거절했습니다" };
  const HELD = "held"; // 호스트 쓰기(setWriter)가 없을 때 길게 누르기 문턱을 넘긴 단추 — 「뗄 때 전체를 복사한다」 모양(viewer.css)

  // ---- 셸 명령 고르기(순수 함수)

  // normLang 은 언어 이름이다 — 「language-」 를 떼고 소문자로.
  function normLang(lang) { return String(lang || "").trim().toLowerCase().replace(/^language-/, ""); }
  function isShell(lang) { return SHELLS.indexOf(normLang(lang)) >= 0; }
  // countLines 는 글의 줄 수다(끝 줄바꿈 하나는 세지 않는다, 빈 글은 0).
  function countLines(t) {
    const s = String(t || "").replace(/\r\n?/g, "\n").replace(/\n$/, "");
    return s === "" ? 0 : s.split("\n").length;
  }
  // continues 는 줄이 이음 글자 ch 로 끝나는가다 — 끝의 ch 가 홀수 개일 때만(「\\」 처럼 짝이면 글자 그대로다).
  function continues(line, ch) {
    let n = 0;
    for (let i = line.length - 1; i >= 0 && line[i] === ch; i--) n++;
    return n % 2 === 1;
  }
  // pick 은 복사할 글이다 → { text, lines, commands }. commands 가 참이면 명령 줄만 고른 것(머리 주석 「복사 글」).
  function pick(lang, text) {
    const src = String(text == null ? "" : text);
    const whole = { text: src, lines: countLines(src), commands: false };
    const l = normLang(lang);
    if (SHELLS.indexOf(l) < 0) return whole;
    const ch = l === "pwsh" || l === "powershell" ? "`" : "\\";
    const lines = src.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      // 글자 없는 「$ 」(공백뿐 포함 — 다음 입력을 기다리는 빈 프롬프트)는 명령이 아니다 — 고르지도, 이음을 시작하지도 않는다(itda-hyve#1148 과 같다)
      if (!lines[i].startsWith("$ ") || !lines[i].slice(2).trim()) continue;
      out.push(lines[i].slice(2));
      while (continues(out[out.length - 1], ch) && i + 1 < lines.length) out.push(lines[++i]);
    }
    // 고른 글 끝의 빈 줄(공백뿐 포함 — 이음이 빈 줄로 끝난 경우)은 뗀다. 남는 명령이 없으면 블록 전체다
    while (out.length && !out[out.length - 1].trim()) out.pop();
    if (!out.length) return whole;
    return { text: out.join("\n"), lines: out.length, commands: true }; // 끝에 줄바꿈을 붙이지 않는다
  }

  // ---- 조각 모으기(머리 주석 「쪽 나눔 조각 잇기」)

  function codeOf(pre) { return pre && pre.querySelector ? pre.querySelector("code") : null; }
  // contentText 는 조각 pre 의 코드 글자다 — code 안을 본다(단추는 code 밖이라 code.textContent 는 깨끗하다).
  function contentText(pre) { const c = codeOf(pre); return (c || pre).textContent || ""; }
  function linesOf(pre) { return contentText(pre).replace(/\n$/, "").split("\n").length; }
  function bodyLine(pre) { return parseInt(pre.getAttribute("data-body-line") || "", 10) || 0; }
  function sameBlock(a, b) {
    if (!a || !b || !b.classList.contains("cont")) return false;
    if (a.classList.contains("raw-source") || b.classList.contains("raw-source")) return false;
    // 줄 번호가 없는 pre 의 조각(pager.js splitPre 의 data-split-of 지문·data-split-at 상대 줄): 표지가 어느 쪽에라도 있으면
    // 지문이 같고 b 의 상대 줄이 a 의 상대 줄 + a 의 줄 수일 때만 잇는다
    const sa = a.getAttribute("data-split-of"), sb = b.getAttribute("data-split-of");
    if (sa || sb) {
      const ta = a.getAttribute("data-split-at"), tb = b.getAttribute("data-split-at");
      return !!sa && sa === sb && ta !== null && tb !== null && parseInt(tb, 10) === parseInt(ta, 10) + linesOf(a);
    }
    const la = bodyLine(a), lb = bodyLine(b);
    return la > 0 && lb > 0 && lb === la + linesOf(a);
  }
  // chain 은 문서 차례의 pre 목록 list 에서 i 번 pre 가 속한 조각들이다.
  function chain(list, i) {
    let a = i, z = i;
    while (a > 0 && sameBlock(list[a - 1], list[a])) a--;
    while (z + 1 < list.length && sameBlock(list[z], list[z + 1])) z++;
    return list.slice(a, z + 1);
  }
  // scopeOf 는 pre 가 든 .pages(#pages·발표 덱)다. 없으면 null.
  function scopeOf(pre) {
    for (let el = pre; el; el = el.parentElement || el.parentNode) if (el.classList && el.classList.contains("pages")) return el;
    return null;
  }
  // noteOf 는 pre 가 든 노트 칸(.slide-note·.pr-notes-body)이다.
  function noteOf(pre) {
    if (!pre || !pre.closest) return null;
    return pre.closest(".slide-note") || pre.closest(".pr-notes-body");
  }
  // pieces 는 pre 가 속한 조각 전부(문서 차례)다. 노트 칸이면 그 칸 안에서, 아니면 scope 안 노트 밖 pre 끼리 잇는다.
  function pieces(pre, scope) {
    const note = noteOf(pre);
    if (note) {
      const nl = [...note.querySelectorAll("pre")];
      const ni = nl.indexOf(pre);
      return ni < 0 ? [pre] : chain(nl, ni);
    }
    const list = scope && scope.querySelectorAll ? [...scope.querySelectorAll("pre")].filter(p => !noteOf(p)) : [];
    const i = list.indexOf(pre);
    return i < 0 ? [pre] : chain(list, i);
  }
  function blockText(pres) { return pres.map(contentText).join(""); }
  // langOf 는 code 의 언어(class 의 language-*)다. 없으면 "".
  function langOf(code) {
    const cls = code && code.getAttribute ? (code.getAttribute("class") || "") : "";
    const m = /(?:^|\s)language-(\S+)/.exec(cls);
    return m ? m[1].toLowerCase() : "";
  }
  // copyPlan 은 단추가 든 블록에서 넣을 글이다(whole 이면 블록 전체).
  function copyPlan(pre, whole) {
    const parts = pieces(pre, scopeOf(pre));
    const raw = blockText(parts);
    if (whole) return { text: raw, lines: countLines(raw), commands: false };
    return pick(langOf(codeOf(parts[0])), raw);
  }

  // ---- 단추 달기

  // skip 은 단추를 달지 않는 pre 다 — code 없음·원문 블록·mermaid 원문·그림 상자 안.
  function skip(pre) {
    const code = codeOf(pre);
    if (!code || pre.classList.contains("raw-source")) return true;
    if (langOf(code) === "mermaid") return true;
    return !!(pre.closest && pre.closest(".diagram"));
  }
  function ownButton(pre, cls) {
    return [...(pre.children || [])].find(c => c.tagName === "BUTTON" && c.classList.contains(cls || BTN)) || null;
  }
  // arm 은 scope 안 코드 블록마다 단추를 붙인다(이미 있으면 다시 달지 않는다 — 멱등). 쪽 나눔이 끝난 뒤에 부른다(나누기 전에 붙으면
  // splitPre 가 단추를 함께 복제한다). 돌려주는 값은 새로 단 단추 수다.
  function arm(scope) {
    const doc = root.document;
    if (!scope || !scope.querySelectorAll || !doc) return 0;
    let n = 0;
    for (const pre of scope.querySelectorAll("pre")) {
      if (skip(pre) || ownButton(pre)) continue;
      const b = doc.createElement("button");
      b.type = "button";
      b.classList.add(BTN);
      b.setAttribute("aria-label", "코드 복사");
      b.title = "코드 복사 — 셸 블록은 $ 명령만(길게 누르기·Alt+누르기는 블록 전체)";
      b.innerHTML = SVG_COPY;
      pre.appendChild(b);
      n++;
    }
    if (drafter) for (const pre of scope.querySelectorAll("pre")) if (ownButton(pre)) armDraft(pre);
    return n;
  }

  // ---- 터미널에 입력 단추(머리 주석 「터미널에 입력」 — 코드 안 이름은 1차의 draft 그대로)

  // draftPlan 은 pre 에서 초안으로 넘길 글이다(머리 주석 「터미널에 입력」 — 모은 블록 기준). 명령을 고르지 못했거나 읽다 깨지면 null.
  // 1) 「$ 」 프롬프트로 명령을 고른 블록(copyPlan commands)은 고른 명령(끝 줄바꿈 뗌 — 여러 줄이어도 그대로).
  // 2) 아니면 한 줄 셸 블록(oneLine)의 그 한 줄.
  function draftPlan(pre) {
    try {
      const r = copyPlan(pre, false);
      if (r.commands === true) return r.text.replace(/(?:\r?\n)+$/, "");
      const parts = pieces(pre, scopeOf(pre));
      return oneLine(langOf(codeOf(parts[0])), blockText(parts));
    } catch (_) { return null; }
  }
  // oneLine 은 프롬프트 없는 셸 블록 글이 한 줄 명령이면 그 줄(앞뒤 공백 뗌), 아니면 null 이다(itda-markdown#168 2차 — 사용자 결정 2026-12-03).
  // 한 줄 = 앞뒤 빈 줄(공백뿐 포함)·끝 줄바꿈을 뗀 원문이 줄바꿈 없는 한 줄. 「#」 로 시작하는 주석 줄, 이음 글자(continues — pwsh·powershell 은 「`」,
  // 그 밖은 「\」)로 끝나는 줄, 「$」 만 남는 빈 프롬프트는 한 줄 명령이 아니다. 셸 판정은 pick 과 같은 SHELLS 다.
  function oneLine(lang, text) {
    const l = normLang(lang);
    if (SHELLS.indexOf(l) < 0) return null;
    const lines = String(text == null ? "" : text).replace(/\r\n?/g, "\n").split("\n");
    while (lines.length && !lines[0].trim()) lines.shift();
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    if (lines.length !== 1) return null;
    const one = lines[0].trim();
    if (one.startsWith("#") || /^\$\s*$/.test(one) || continues(one, l === "pwsh" || l === "powershell" ? "`" : "\\")) return null;
    return one;
  }
  // armDraft 는 복사 단추가 달린 pre 하나에 초안 단추를 맞춘다 — 걸려 있고 명령을 고른 블록이면 달고(멱등 — 발표 안 덱·노트도 같다, 5차), 아니면 뗀다.
  function armDraft(pre) {
    const has = ownButton(pre, DRAFT);
    const want = !!drafter && draftPlan(pre) !== null;
    if (want && !has) {
      const b = root.document.createElement("button");
      b.type = "button";
      b.classList.add(DRAFT);
      b.setAttribute("aria-label", DRAFT_LABEL);
      b.title = DRAFT_LABEL;
      b.innerHTML = SVG_TERM;
      pre.appendChild(b);
    } else if (!want && has) has.parentNode.removeChild(has);
  }
  // syncDraft 는 문서에 이미 단 복사 단추 곁의 초안 단추를 지금 걸림 상태에 맞춘다(setDraft 가 부른다).
  function syncDraft() {
    const doc = root.document;
    if (!doc || !doc.body || !doc.body.querySelectorAll) return;
    for (const pre of doc.body.querySelectorAll("pre")) {
      if (ownButton(pre)) armDraft(pre);
      else { const d = ownButton(pre, DRAFT); if (d) d.parentNode.removeChild(d); }
    }
  }
  // drafter 는 호스트의 초안 함수다(setDraft). 스크립트를 싣는 순간부터 받고, 쪽 나눔·다시 그리기와 상관없이 남는다
  let drafter = null;
  function setDraft(fn) { drafter = typeof fn === "function" ? fn : null; syncDraft(); }
  // draftable 은 지금 초안 단추 b 로 넘길 수 있는가다 — 걸려 있고, 복사 단추의 자격(copyable — 지금 화면에서 조작할 수 있는 단추)이 있고,
  // 청중 화면(#present.pr-audience — 덱 사본의 단추는 숨고 click 은 present.js 가 먹는다)이 아니다.
  function draftable(b) {
    if (!drafter || !copyable(b)) return false;
    const pr = b.closest("#present");
    return !(pr && pr.classList.contains("pr-audience"));
  }
  // draftOf 는 t 가 든, 지금 넘길 수 있는 초안 단추다.
  function draftOf(t) {
    if (t && t.nodeType === 3) t = t.parentNode;
    const b = t && t.closest ? t.closest("button." + DRAFT) : null;
    return b && draftable(b) ? b : null;
  }
  let draftSeq = 0; // 초안 요청 번호 — 최신 요청의 결과만 알린다(복사 요청 번호 seq 와 따로)
  // draft 는 초안 단추 b 의 블록 명령을 drafter 에 곧바로 한 번 넘기고 알린다. 자격이 없으면 null, 아니면 Promise<bool>(성공을 알렸으면 true,
  // 취소·실패이거나 더 새 요청이 있어 알리지 않았으면 false). 답이 정확히 "cancel" 이면 알리지 않고 단추를 원래대로 둔다(취소는 실패가 아니다 —
  // 최신 요청일 때만, 그 단추의 앞 체크·× 표시도 거둔다). 단추에 포커스는 남기지 않는다.
  function draft(b, deps) {
    if (!draftable(b)) return null;
    const fn = drafter, id = ++draftSeq, latest = () => id === draftSeq;
    const toast = deps && typeof deps.toast === "function" ? deps.toast : () => {};
    // 발표 안 단추면 결과를 그 발표의 상태 칸에도 알린다(복사와 같다 — 발표 중에는 토스트가 가려진다. 발표가 끝났으면 만들지 않는다)
    const ctx = context(b), status = (msg, bad) => { const pr = liveRoot(ctx); if (pr) presentStatus(pr, msg, bad); };
    let p;
    try {
      const t = draftPlan(b.closest("pre"));
      if (t === null) throw new Error("고른 명령이 없다");
      const r = fn(t);
      p = Promise.resolve(r).then(ok => {
        if (ok === CANCEL) return CANCEL;
        if (ok !== true) throw new Error("앱이 거절했다");
        return true;
      });
    } catch (err) { p = Promise.reject(err); }
    if (b.blur) b.blur();
    return p.then(v => {
      if (!latest()) return false;
      if (v === CANCEL) {
        clearTimeout(b._itdaCodeCopyT);
        b.innerHTML = SVG_TERM;
        b.classList.remove("copied", "failed");
        return false;
      }
      flash(b, false, SVG_TERM);
      status(DMSG.ok, false);
      toast(DMSG.ok);
      return true;
    }, () => {
      if (!latest()) return false;
      flash(b, true, SVG_TERM);
      status(DMSG.fail, true);
      toast(DMSG.fail);
      return false;
    });
  }

  // ---- 클립보드

  // legacyCopy 는 숨긴 textarea 를 골라 execCommand("copy") 한다 — 됐으면 true. host 는 textarea 를 둘 곳(없으면 body — copy 는
  // focusHost: 발표 중이면 지금 #present), near 는 누른 단추(그 단추에는 포커스를 되돌리지 않는다).
  function legacyCopy(doc, t, host, near) {
    let ta = null;
    // 되돌릴 것: 포커스(복사 단추 자신·body 는 빼고)·그 입력란의 선택·문서 선택(하나면 anchor·focus 끝점 — 거꾸로 고른 방향까지, 아니면 범위들)
    const prev = doc.activeElement && doc.activeElement !== doc.body && doc.activeElement !== near ? doc.activeElement : null;
    const field = prev && typeof prev.selectionStart === "number" ? [prev.selectionStart, prev.selectionEnd, prev.selectionDirection] : null;
    const sel = doc.getSelection ? doc.getSelection() : null;
    const ranges = [];
    let ends = null;
    try {
      if (sel) for (let i = 0; i < sel.rangeCount; i++) ranges.push(sel.getRangeAt(i));
      if (sel && sel.rangeCount === 1 && sel.anchorNode && typeof sel.setBaseAndExtent === "function") ends = [sel.anchorNode, sel.anchorOffset, sel.focusNode, sel.focusOffset];
    } catch (_) { /* 선택을 못 읽으면 되돌리지 않는다 */ }
    try {
      ta = doc.createElement("textarea");
      ta.value = t;
      ta.setAttribute("readonly", "");
      ta.setAttribute("aria-hidden", "true");
      // style 속성(CSP style-src 가 막는다)이 아니라 CSSOM 으로 둔다
      const s = ta.style;
      s.position = "fixed"; s.left = "0"; s.top = "0"; s.width = "1px"; s.height = "1px"; s.padding = "0"; s.border = "0";
      s.opacity = "0"; s.pointerEvents = "none"; s.fontSize = "16px"; // iOS 가 확대하지 않게
      (host || doc.body).appendChild(ta);
      try { ta.focus({ preventScroll: true }); } catch (_) { /* 포커스를 못 줘도 고르기는 해 본다 */ }
      ta.select();
      if (ta.setSelectionRange) ta.setSelectionRange(0, t.length);
      return !!doc.execCommand("copy");
    } catch (_) {
      return false;
    } finally {
      if (ta && ta.parentNode) ta.parentNode.removeChild(ta);
      restore(prev, field, sel, ranges, ends);
    }
  }
  // restore 는 legacyCopy 가 가져간 포커스·선택을 되돌린다 — 요소가 아직 문서에 붙어 있을 때만. 문서 선택이 하나였으면
  // setBaseAndExtent 로 anchor·focus 를 그대로(거꾸로 고른 선택의 움직이는 끝점까지) 되돌린다.
  function restore(prev, field, sel, ranges, ends) {
    try {
      if (prev && prev.isConnected !== false && prev.focus) {
        prev.focus({ preventScroll: true });
        if (field && prev.setSelectionRange) prev.setSelectionRange(field[0], field[1], field[2] || "none");
      }
    } catch (_) { /* 되돌리지 못해도 복사 결과는 그대로 */ }
    try {
      if (sel && !field) {
        if (ends) sel.setBaseAndExtent(ends[0], ends[1], ends[2], ends[3]);
        else if (sel.removeAllRanges) { sel.removeAllRanges(); for (const r of ranges) sel.addRange(r); }
      }
    } catch (_) { /* 같다 */ }
  }
  // write 는 t 를 클립보드에 쓴다 — Promise(실패면 reject). o = { host() — 대체 복사 textarea 를 둘 곳(그때 정한다), near — 누른 단추,
  // live() — 아직 최신 요청인가(거짓이면 writeText 거절 뒤 대체 쓰기를 하지 않는다 — 뒤에 누른 복사의 글을 덮지 않게) }.
  // 호스트 쓰기(setWriter)가 걸려 있으면 그것 하나로 쓴다 — navigator.clipboard·대체 복사는 하지 않는다. writer(t) 를 여기서 한 번(동기로) 부르고,
  // 돌려준 값(또는 Promise 의 값)이 true 일 때만 성공이다(false·그 밖의 값·throw·reject 는 실패 — 까닭 app).
  // 실패 Error 에는 까닭 표지 itdaWhy(blocked — 브라우저 길 둘 다 실패, app — 호스트 쓰기 실패)를 단다(copy 의 실패 알림).
  function write(t, o) {
    const doc = root.document, nav = root.navigator;
    if (writer) {
      const w = writer;
      let r;
      try { r = w(t); } catch (err) { return Promise.reject(why(err, "app")); }
      return Promise.resolve(r).then(ok => { if (ok !== true) throw why(null, "app"); }, err => { throw why(err, "app"); });
    }
    const legacy = () => {
      if (o && o.live && !o.live()) throw new Error("더 새 복사 요청이 있다");
      if (!legacyCopy(doc, t, o && o.host ? o.host() : null, o && o.near)) throw why(null, "blocked");
    };
    if (nav && nav.clipboard && typeof nav.clipboard.writeText === "function") {
      let p;
      try { p = nav.clipboard.writeText(t); } catch (err) { p = Promise.reject(err); }
      return Promise.resolve(p).then(() => undefined, () => legacy());
    }
    try { legacy(); return Promise.resolve(); } catch (err) { return Promise.reject(err); }
  }

  // why 는 실패 까닭 표지(itdaWhy)를 단 새 Error 다 — 받은 err 는 cause 로 둔다(호스트가 동결한 Error 를 던져도 표지를 달 수 있다).
  function why(err, k) { const e = new Error(MSG.why[k]); e.itdaWhy = k; if (err !== null && err !== undefined) e.cause = err; return e; }
  // failMsg 는 실패 알림 글이다 — 표지가 없으면(쓰기 전에 깨짐) 코드 글을 읽지 못한 것으로 본다.
  function failMsg(err) { return MSG.fail + " — " + MSG.why[(err && err.itdaWhy) || "read"]; }
  // writer 는 호스트 쓰기 함수다(setWriter — 머리 주석 「클립보드」). 스크립트를 싣는 순간부터 받고, 쪽 나눔·발표 다시 그리기와 상관없이 남는다
  let writer = null;
  function setWriter(fn) { writer = typeof fn === "function" ? fn : null; }

  // flash 는 단추 아이콘을 잠깐 체크(실패면 ×·failed 표지)로 바꾸고 FLASH_MS 뒤 제 아이콘(base — 없으면 복사 아이콘)으로 되돌린다.
  function flash(b, bad, base) {
    clearTimeout(b._itdaCodeCopyT);
    b.innerHTML = bad ? SVG_FAIL : SVG_CHECK;
    b.classList.remove(bad ? "copied" : "failed");
    b.classList.add(bad ? "failed" : "copied");
    b._itdaCodeCopyT = setTimeout(() => { b.innerHTML = base || SVG_COPY; b.classList.remove("copied", "failed"); }, FLASH_MS);
  }
  // presentStatus 는 발표 root pr(#present — 복사를 시작할 때 잡아 둔 것)의 상태 칸에 글을 잠깐 보인다 — 발표 중에는 토스트가 가려진다.
  function presentStatus(pr, msg, bad) {
    if (!pr) return null;
    let s = [...(pr.children || [])].find(c => c.classList.contains(STATUS)) || null;
    if (!s) {
      s = root.document.createElement("div");
      s.classList.add(STATUS);
      s.setAttribute("role", "status");
      s.setAttribute("aria-live", "polite");
      pr.appendChild(s);
    }
    s.textContent = msg;
    if (bad) s.classList.add("bad"); else s.classList.remove("bad");
    s.removeAttribute("hidden");
    clearTimeout(s._itdaCodeCopyT);
    s._itdaCodeCopyT = setTimeout(() => { s.setAttribute("hidden", ""); }, STATUS_MS);
    return s;
  }

  // ---- 복사 문맥과 자격(머리 주석 「복사의 세 단계」)
  // 1) 문맥: 누르기를 시작할 때(click 은 그 click, 길게 누르기는 pointerdown) 단추·발표 root·청중 여부를 한 번 잡는다(context).
  // 2) 자격: 실제 클립보드 쓰기 직전에 copyable 하나만 본다 — 모든 경로(click·Alt+click·길게 누르기)가 copy → copyable 을 거친다.
  //    copyable 은 「지금 화면에서 조작할 수 있는 단추」다: 문서에 붙어 있고, 아직 공개하지 않은 단계(.pr-pending) 안이 아니고, 발표 중이면
  //    #present 밖 원문 단추는 아니며(가려졌다 — 덮개 밖 호스트 칸은 뺀다), 발표(#present) 안이면 덱 단추는 지금 장(.pr-slide.pr-cur —
  //    나가는 중 pr-out 이 아님)이고 검은 화면(pr-black-on)·한눈에 보기(pr-grid-on)가 아니어야 하며, 노트 단추는 노트가 열려 보여야(pr-notes-on) 한다.
  //    present.js 는 장을 넘겨도 지난 장 DOM 을 남기고(pr-cur·pr-out 만 바꾼다) 노트를 접어도 DOM 을 남기므로(class 만 바꾼다) 붙어 있는지만으로는 모자란다.
  //    청중 화면에서 시작한 문맥(present.css 가 덱 단추를 숨기고 present.js 가 click 을 먹는다)은 쓰지도 알리지도 않는다.
  //    자격이 있으면 요청 번호를 올린다 — 앞 요청의 writeText 가 늦게 거절돼도 그 대체 쓰기·알림(아이콘·상태 칸·토스트)은 번호가 최신일 때만 한다.
  // 3) 자리: 둘을 따로 정한다.
  //    · 대체 복사 textarea — 「지금 포커스를 받을 수 있는 곳」: 발표 중(body.presenting — present.css 가 body 의 다른 자식을 가린다)이면 지금 문서의
  //      #present 안(복사를 시작한 발표가 끝나고 새 발표가 열렸어도 새 #present), 아니면 body.
  //    · 결과 알림 상태 칸 — 「결과를 알릴 발표」: 잡아 둔 발표 root 가 그때 아직 붙어 있을 때만 그 안(새 발표에는 옛 요청의 상태 칸을 만들지 않는다).
  //    자격은 쓰기를 시작할 때 한 번 본다 — 그 뒤 노트가 바뀌어도 이미 시작한 요청은 마친다.

  function connected(el) {
    if (!el) return false;
    if (typeof el.isConnected === "boolean") return el.isConnected;
    const doc = root.document;
    return !!(doc && doc.documentElement && doc.documentElement.contains ? doc.documentElement.contains(el) : true);
  }
  // copyable 은 지금 화면에서 단추 b 를 조작할 수 있는가다(위 2). copy 가 쓰기 직전에 부르고(자격 검사의 한 곳),
  // btnOf 도 같은 판단으로 누르기를 단추로 볼지 정한다(조작할 수 없는 단추의 누르기는 발표로 간다).
  function copyable(b) {
    if (!b || !b.closest || !connected(b) || !b.closest("pre")) return false;
    if (b.closest(".pr-pending")) return false; // 아직 공개하지 않은 단계(present.css 가 숨기거나 흐리게 둔다 — present.js linkAt 과 같은 판단)
    const pr = b.closest("#present");
    if (!pr) {
      // 발표 중(body.presenting)이면 #present 밖 원문은 가려졌다(present.css — 청중 화면도 같다). 덮개 밖에 보이는 호스트 칸([data-pr-overlay])은 쓴다
      const body = root.document && root.document.body;
      if (!body || !body.classList || !body.classList.contains("presenting")) return true;
      return !!b.closest("[data-pr-overlay]") && !body.classList.contains("pr-overlay-hidden");
    }
    const on = c => pr.classList.contains(c);
    if (b.closest(".pr-notes")) return on("pr-notes-on");
    const s = b.closest(".pr-slide");
    if (!s || !b.closest(".pr-deck")) return false; // 발표 안 다른 자리(한눈에 보기 썸네일·다음 장 미리보기 등)
    return s.classList.contains("pr-cur") && !s.classList.contains("pr-out") && !on("pr-black-on") && !on("pr-grid-on");
  }
  // focusHost 는 대체 복사 textarea 를 지금 둘 곳이다(위 3) — 발표 중이면 지금 문서의 #present, 아니면 body.
  function focusHost() {
    const doc = root.document;
    if (!doc || !doc.body) return null;
    if (doc.body.classList && doc.body.classList.contains("presenting")) {
      const pr = doc.getElementById ? doc.getElementById("present") : doc.body.querySelector("#present");
      if (pr && connected(pr)) return pr;
    }
    return doc.body;
  }
  // context 는 누르기를 시작할 때의 복사 문맥이다.
  function context(b) {
    const present = b.closest("#present");
    return { b, present, audience: !!(present && present.classList.contains("pr-audience")) };
  }
  // liveRoot 는 잡아 둔 발표 root 가 아직 붙어 있으면 그것이다(발표가 끝났으면 null).
  function liveRoot(ctx) { return ctx.present && connected(ctx.present) ? ctx.present : null; }

  let seq = 0; // 요청 번호 — 자격 있는 복사를 시작할 때마다 오른다
  // copy 는 문맥 ctx 의 블록을 복사하고 알린다. 자격이 없으면(청중 화면에서 시작한 문맥이거나 copyable 이 아님) 아무것도 쓰지 않고 null,
  // 아니면 Promise<bool>(더 새 요청이 있어 알리지 않았으면 false). 단추에 포커스는 남기지 않는다.
  function copy(ctx, whole, deps) {
    if (!ctx || ctx.audience || !copyable(ctx.b)) return null;
    const b = ctx.b;
    const id = ++seq, latest = () => id === seq;
    const toast = deps && typeof deps.toast === "function" ? deps.toast : () => {};
    const status = (msg, bad) => { const pr = liveRoot(ctx); if (pr) presentStatus(pr, msg, bad); };
    let r, p;
    try {
      r = copyPlan(b.closest("pre"), whole);
      p = write(r.text, { near: b, host: focusHost, live: latest });
    } catch (err) { p = Promise.reject(err); }
    if (b.blur) b.blur();
    return p.then(() => {
      if (!latest()) return false;
      const msg = whole ? MSG.whole : MSG.copied; // 탭은 명령만이든 전체든 「복사했습니다」, 길게 누르기·Alt 는 「전체를 복사했습니다」
      flash(b);
      status(msg, false);
      toast(msg);
      return true;
    }, err => {
      if (!latest()) return false;
      const msg = failMsg(err);
      flash(b, true);
      status(msg, true);
      toast(msg);
      return false;
    });
  }

  // ---- 누름

  // btnOf 는 t 가 든, 지금 복사할 수 있는 단추다(copyable — 검은 화면의 덱 안 단추는 단추로 보지 않아 누르기가 발표로 간다).
  function btnOf(t) {
    if (t && t.nodeType === 3) t = t.parentNode;
    const b = t && t.closest ? t.closest("button." + BTN) : null;
    return b && copyable(b) ? b : null;
  }
  function clearEat() { eat = null; clearTimeout(eatT); }
  let deps = null;   // 마지막 handler 의 deps — 길게 누르기 알림
  let press = null;  // 진행 중인 주 포인터의 터치·펜 누르기 { ctx, id, type, x, y, long, done, timer }
  let eat = null;    // 길게 누르기로 복사한 단추 — 뒤따르는 포인터 click 을 먹는다
  let eatT = 0;
  let held = null, heldT = 0; // 길게 누른(타이머를 넘긴) 단추 — HELD_MS 동안 contextmenu 를 막는다
  function hold(b) { held = b; clearTimeout(heldT); heldT = setTimeout(() => { held = null; }, HELD_MS); }
  // endPress 는 진행 중인 누르기를 끝낸다 — 「눌림 확정」 모양을 거두고, 문턱에서 이미 복사했으면(done) 그때부터 click 먹기 시간(EAT_MS)을 센다
  function endPress() {
    if (!press) return;
    clearTimeout(press.timer);
    if (press.ctx.b.classList) press.ctx.b.classList.remove(HELD);
    if (press.done && eat === press.ctx.b) { clearTimeout(eatT); eatT = setTimeout(() => { eat = null; }, EAT_MS); }
    press = null;
  }
  // onHold 는 길게 누르기 문턱(LONG_MS)이다. 호스트 쓰기가 있으면 손을 떼기 전에 블록 전체를 바로 복사하고(체크 아이콘·「전체를 복사했습니다」),
  // 그 누르기의 떼기·뒤따르는 click 은 먹는다(eat — 시간은 뗄 때부터 센다). 없으면(브라우저 — 활성화 없는 타이머 쓰기는 거절된다) 단추를
  // 「눌림 확정」 모양(HELD)으로 바꾸고 뗄 때(onUp) 복사한다.
  function onHold(p) {
    if (p.ctx.audience || !copyable(p.ctx.b)) { endPress(); return; } // 문턱 전에 조작 자격을 잃었다(장·공개 단계·노트·원문 가림) — 예약을 푼다
    p.long = true;
    hold(p.ctx.b);
    if (!writer) { if (p.ctx.b.classList) p.ctx.b.classList.add(HELD); return; }
    clearEat();
    if (copy(p.ctx, true, deps)) { p.done = true; eat = p.ctx.b; }
  }
  function onDown(e) {
    if (e.type === "pointerdown") {
      // 떼기를 놓친 앞 누르기(같은 id, 또는 같은 종류의 새 주 포인터)는 끝낸다. 다른 포인터(둘째 손가락·마우스)는 진행 중인 기록을 건드리지 않는다
      if (press && (e.pointerId === press.id || (e.isPrimary !== false && e.pointerType === press.type))) endPress();
      if (!press && e.isPrimary !== false) clearEat(); // 새 주 누르기 — 앞 누르기의 click 먹기 표지를 내린다
    }
    // 초안 단추의 누르기는 전파만 막는다 — 길게 누르기·메뉴 막기는 없다. 발표 안 mousedown 은 복사 단추처럼 발표 root 까지 보낸다(아래·머리 주석 「누름」)
    const dr = draftOf(e.target);
    if (dr) { if (!(e.type === "mousedown" && dr.closest("#present"))) e.stopPropagation(); return; }
    const b = btnOf(e.target);
    if (!b) return;
    // 발표 안 mousedown 은 발표 root(onMouse — 뗀 지난 누르기의 깃발 eats 내리기 뒤 .itda-codecopy 거르기)까지 보낸다(머리 주석 「누름」)
    if (!(e.type === "mousedown" && b.closest("#present"))) e.stopPropagation();
    if (e.type === "contextmenu") {
      // 길게 누르기의 기본 메뉴는 이 단추의 터치·펜 누르기가 진행 중이거나 HELD_MS 안에 길게 누른 단추일 때만 막는다 — 마우스 오른쪽 클릭 메뉴는 그대로
      if ((press && press.ctx.b === b) || held === b) e.preventDefault();
      return;
    }
    if (e.type !== "pointerdown" || press) return; // 진행 중인 누르기가 있으면 다른 포인터는 길게 누르기를 시작하지 않는다
    held = null; // 새 누르기 — 지난 길게 누르기의 메뉴 막기를 푼다(마우스 오른쪽 클릭도)
    if (e.pointerType === "mouse" || e.isPrimary === false || (e.button || 0) !== 0) return;
    const p = { ctx: context(b), id: e.pointerId, type: e.pointerType, x: e.clientX, y: e.clientY, long: false, done: false, timer: 0 };
    p.timer = setTimeout(() => { if (press === p) onHold(p); }, LONG_MS);
    press = p;
  }
  function onMove(e) {
    if (!press || e.pointerId !== press.id) return;
    if (Math.abs(e.clientX - press.x) > MOVE_PX || Math.abs(e.clientY - press.y) > MOVE_PX) endPress();
  }
  function onUp(e) {
    if (!press || e.pointerId !== press.id) return;
    const p = press;
    endPress();
    if (!p.long) return;
    hold(p.ctx.b); // 뗀 뒤 늦게 오는 contextmenu 도 HELD_MS 동안 막는다
    // 문턱에서 이미 복사했다(호스트 쓰기) — 이 떼기는 아무것도 하지 않고 먹는다(뒤따르는 click 도 eat 로 먹는다 — 시간은 endPress 가 세기 시작했다)
    if (p.done) { e.stopPropagation(); if (e.preventDefault) e.preventDefault(); return; }
    clearEat();
    // 자격은 copy 가 쓰기 직전에 본다 — 누르는 사이 검은 화면이 되었거나 단추가 떨어졌으면 쓰지 않고, 이 떼기·뒤따르는 click 도 막지 않는다
    if (!copy(p.ctx, true, deps)) return;
    e.stopPropagation();
    if (e.preventDefault) e.preventDefault();
    eat = p.ctx.b;
    eatT = setTimeout(() => { eat = null; }, EAT_MS);
  }
  // guard 는 문서 doc 에 누름 처리기를 단다(한 번만).
  function guard(doc) {
    if (!doc || !doc.addEventListener || doc._itdaCodeCopyGuard) return false;
    doc._itdaCodeCopyGuard = true;
    for (const t of ["pointerdown", "mousedown", "touchstart", "contextmenu"]) doc.addEventListener(t, onDown, true);
    doc.addEventListener("pointermove", onMove, true);
    doc.addEventListener("pointerup", onUp, true);
    doc.addEventListener("pointercancel", e => { if (press && e.pointerId === press.id) endPress(); }, true);
    // 창이 초점을 잃으면(떼기를 놓칠 수 있다) 진행 중인 누르기를 끝낸다 — 문턱 전이면 예약을 풀고, 문턱 뒤면 click 먹기 시간을 센다
    const w = doc.defaultView || root;
    if (w && w !== doc && w.addEventListener && !w._itdaCodeCopyBlur) {
      w._itdaCodeCopyBlur = true;
      w.addEventListener("blur", e => { if (e.target === w || e.target === doc) endPress(); }, true);
    }
    return true;
  }

  // handler 는 위임 click 처리기다 — 문서(document)에 한 번 단다(share.js). d = { toast(글) }. 초안 단추의 click 은 draft 로 간다(Alt 도 같다).
  // Alt+누르기는 블록 전체, 아니면 pick 규칙. 길게 누르기로 이미 복사한 단추의 포인터 click 은 먹는다(키보드·접근성 활성화 — detail 0 — 는 복사한다).
  function handler(d) {
    deps = d || null;
    if (root.document) guard(root.document);
    return function (e) {
      const dr = draftOf(e.target);
      if (dr) {
        if (e.preventDefault) e.preventDefault();
        e.stopPropagation();
        draft(dr, d);
        return;
      }
      const b = btnOf(e.target);
      if (!b) return;
      if (e.preventDefault) e.preventDefault();
      e.stopPropagation();
      if (eat === b && e.detail !== 0) { clearEat(); if (b.blur) b.blur(); return; }
      copy(context(b), !!e.altKey, d);
    };
  }

  if (root.document) guard(root.document);

  root.ItdaCodeCopy = { BTN, STATUS, SHELLS, LONG_MS, MSG, SVG_COPY, SVG_CHECK, SVG_FAIL, presentStatus, normLang, isShell, countLines, continues, pick,
    contentText, sameBlock, chain, scopeOf, noteOf, pieces, blockText, langOf, copyPlan, arm, write, legacyCopy, flash, connected, copyable, focusHost, context, copy, guard, handler, setWriter, HELD,
    DRAFT, DMSG, CANCEL, SVG_TERM, setDraft, draftable, draft, oneLine };
})(typeof window !== "undefined" ? window : globalThis);
