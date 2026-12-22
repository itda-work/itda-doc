// 발표 — 슬라이드 미리보기(slides.js 가 나눈 쪽)를 전체 화면에서 넘긴다. 전역은 window.ItdaPresent 다.
// 검은 바탕에 슬라이드를 화면에 맞춘다(비율 유지). 움직임은 CSS(present.css)이고 여기서는 클래스만 바꾼다.
//
// 호스트 계약 — 창 틀은 직접 부르지 않고 호스트가 주는 훅으로만 만난다. 훅은 부를 때마다 window.ItdaPresentHost 에서 찾고,
// 없거나 그 함수가 없으면 그 동작만 건너뛴다(발표는 그대로 돈다). 훅이 던지는 예외는 삼킨다.
//   ItdaPresentHost.fullscreen(on)  발표를 열 때 true, 끝낼 때 false 로 부른다 — 창 자체를 전체 화면으로 바꾸는 일(웹뷰 안 JS 전체 화면 API 는
//                                   믿을 수 없는 웹뷰가 있다). state.fsCalls 는 발표를 열 때(start·startBoard)의 전체 화면 진입
//                                   요청 횟수다 — 훅이 없어도 오르고, 끝낼 때의 false 요청은 세지 않는다.
//   ItdaPresentHost.ownLink(href)   참이면 그 href 는 호스트 전용 앵커라 발표가 링크로 다루지 않는다(누르기는 가장자리 넘김·크게 보기 그대로 — 띠 안이면 넘김).
//   ItdaPresentHost.ownsKey(e)      발표의 keydown(capture — onKey) 맨 앞에서 부른다. 참이면 발표는 그 키에 아무것도 하지 않는다(넘김·판서 키·
//                                   preventDefault·stopPropagation 모두 — 키는 호스트 몫이다). 겹침 층을 가린 동안(아래)에도 늘 먼저 부른다.
//                                   가려진 층의 키를 양보할지는 호스트 몫이다 — 호스트는 훅 안에서 body 의 pr-overlay-hidden 을 읽어 정할 수 있다.
//                                   가린 동안 참을 돌려주면 그 키로 검은 화면·한눈에 보기·크게 보기를 닫지 못하므로, 가린 동안은 거짓을 권한다.
// 겹침 층 — 호스트가 발표 위에 띄우는 자기 요소(예: 내장 터미널). body 의 자식에 OVERLAY 속성(data-pr-overlay)을 달면:
//   · body.presenting 의 숨김에서 빠지고 z-index 101(#present 는 100)로 보인다(present.css — 자리 잡기 position 은 호스트가 준다).
//   · 그 안의 mousedown·click·auxclick·pointer 는 넘김·판서·링크·크게 보기로 다루지 않는다(onMouse·eatClick·ink.js BLOCKED). #present 의
//     커서 숨김(pr-idle)은 층에 닿지 않는다(body 의 자식이면 #present 밖이고, 안에 있어도 present.css 가 커서를 되살린다).
//   · 검은 화면·한눈에 보기·크게 보기 동안 body 에 OVERLAY_HIDDEN 클래스(pr-overlay-hidden)를 달아 층과 그 자손을 모두 가리고(visibility —
//     display 는 바꾸지 않아 층 안의 크기 재기가 그대로다), 끝나면 뗀다. 호스트는 이 클래스로 가림을 안다(syncOverlay). 자손의 인라인
//     visibility !important 는 이 가림을 이긴다(CSS 우선순위) — 층 안에서는 쓰지 않는다. 발표가 끝나면 클래스는 떼고 층 요소는 지우지 않는다.
// 두 화면 발표(itda-doc#95) — 발표자 화면과 청중 화면을 따로 띄우는 호스트를 위한 세 가지(슬라이드 발표 start 에만, 보드 발표에는 없다):
//   o.onState(s)        보이는 상태 s = { i, step, steps, total, next, black, grid, lightbox, on } 가 바뀔 때마다 한 번 부른다(emitState) — 장·단계·
//                       검은 화면·한눈에 보기·크게 보기·열림. 직전에 보낸 값과 같으면 부르지 않는다. 열 때 첫 상태를 한 번, 끝낼 때 on:false 를 한 번
//                       보낸다(끝의 black·grid·lightbox 는 false). lightbox 는 크게 보기가 열렸는가(참·거짓)다. onSlide 는 그대로다.
//                       next 는 다음 장 번호(i+1 — 지금 장이 마지막이면 -1)다. 단계가 남아도 다음 「장」 이다(아래 「발표자 보조」 의 미리보기와 같은 장 —
//                       호스트가 그 장의 그림을 뜰 때 쓴다). i 에서 정해지므로 next 만 바뀌어 따로 알리는 일은 없다.
//   o.audience = true   청중(따라가기) 열기 — 덱·전환·fit·검은 화면 층만 만든다. 노트·목차·아래 줄(HUD)·번호 이동·한눈에 보기·크게 보기·판서를 만들지
//                       않고, 키·마우스·커서 깨우기 리스너를 걸지 않는다(커서는 늘 숨긴다 — present.css .pr-audience). 덱 사본에 딸려 온 단추·링크·입력
//                       (섹션 묻기 단추·코드 복사 단추 등)은 입력이 아니다: 덱에 inert 를 달고(WebKit 동작은 미검증), 포커스 차례에서 빼며(tabindex -1),
//                       덮개 안의 click·auxclick 은 창 붙잡기 단계에서 모두 먹는다(eatClick — 문서의 위임 처리기까지 가지 않는다). 섹션 묻기 단추·코드 복사
//                       단추는 보이지 않는다(present.css). 호스트 훅(fullscreen 등)은 그대로 부른다. 넘김은 ItdaPresent.show 로만 한다.
//                       판서 입력·도구 막대는 없지만 발표자의 판서를 받아 그린다(아래 「판서 받기」).
//   ItdaPresent.show({ i, step, black })  보이는 상태를 덮어쓴다(멱등). 범위 밖 값은 잘라낸다(i 는 0~장 수−1, step 은 0~그 장의 단계 수). 없는 키는
//                       그대로 둔다(step 이 없으면 같은 장이면 지금 단계, 다른 장이면 0). 같은 장·같은 단계·같은 검은 화면이면 아무것도 하지 않는다(차트도
//                       다시 돌지 않는다). 장이 바뀌면 go(i, step, dir) 규칙(dir 은 장 번호 차례 — 차트는 앞으로 갈 때만 움직인다), 같은 장의 단계만 바뀌면
//                       next·prev 와 같다. 검은 화면은 setBlack 과 같은 길이다. 바뀐 것이 여럿이어도 onState 는 한 번이다.
// 판서 받기(itda-doc#108) — 발표자 화면의 판서·레이저를 청중 화면에 같은 모양으로 그린다. 둘 사이 길(창·기기 사이 전달)은 호스트 몫이다.
//   발표자 표면: start 에 inkKey 를 주고, 청중 화면이 붙으면 같은 키로 ItdaInk.relay(inkKey, send) 를 부른다. send =
//     · ink(json)            묶음 JSON 문자열 한 줄({"k", "ops"} — ink.js 「중계」). 그대로 청중 표면에 넘기고 ""(받음)·"full"(다음에 전체 상태를 다시
//                            보내라)·"stopped"(그만 보낸다) 또는 그 Promise 를 돌려준다. relay 는 앞 묶음의 값이 오기 전에는 다음 묶음을 보내지 않는다
//                            (그사이 연산은 다음 묶음에 합쳐진다) — 순서를 지키는 길이면 넘기자마자 "" 를 돌려줘도 된다. 던지거나 거부하면 그 묶음이 빠진
//                            것으로 보고 다음에 전체 상태(reset)를 보낸다(reset 묶음까지 거부되면 멈추고 stopped 를 부른다).
//     · laser(i, x, y, line) 레이저의 마지막 값(장·설계 px·끈 선인가) — 꺼지면 i = -1. 그대로 청중 표면에 넘긴다(잃어도 다음 값이 덮는다).
//     · stopped()            (없어도 된다) relay 가 전달을 멈췄다.
//     잇자마자 지금 상태 전체를 reset 묶음으로 보낸다. 돌려받은 close() 로 끊는다. 청중 화면이 새로 붙거나 끊겼다 다시 붙거나, 청중 쪽 apply 가 true 가
//     아닌 값을 돌려주면 relay 를 다시 부른다(앞 길은 저절로 닫히고 새 reset 이 빠진 연산을 메운다).
//   청중 표면: ItdaPresent.inkView() 가 받는 쪽(ink.js view)을 준다(ink.js 가 없으면 null). 받은 것을 그대로 넘긴다 —
//     inkView().apply(json)  묶음(문자열이나 객체) · inkView().laser(i, x, y, line) 레이저 · inkView().reset() 판서를 모두 비운다(다른 문서·발표로 바꿀 때).
//     호스트가 순서와 한 번 전달을 보장한다 — 받는 쪽은 재전송에 멱등이 아니다(전송 꼴에 순번이 없다). 묶음은 relay 가 낸 차례대로 한 번씩 넘기고
//     같은 묶음을 다시 넘기지 않는다(점 추가 a 가 다시 오면 점이 겹치고 apply 는 알아채지 못한다). 빠졌거나 차례가
//     흐트러졌으면 재전송 대신 발표자 쪽 relay 를 다시 불러 reset 을 받는다. apply 가 true 가 아닌 값(false 읽지 못함·"reset" 받는 쪽 상한·모르는 id —
//     ink.js 「다시 맞춤 신호」)을 돌려줘도 같다: 발표자 쪽에 알려 relay 를 다시 부른다. "reset" 은 reset 묶음이 올 때까지 이어진다.
//     받는 쪽은 발표 밖에서도 받는다: 청중 열기(audience) 동안 덱의 장 위에 그리고, 열기 전·닫은 뒤에 온 판서도 모델에 남아 다시 열면 그린다.
//     장 번호는 발표자와 같은 덱 차례다(두 표면이 같은 문서를 연다고 본다). 장 넘김은 show 가 하고, 넘긴 장의 판서는 그 장에 남아 돌아오면 다시 보인다
//     (발표자와 같다). 레이저는 청중 화면의 지금 장이 레이저의 장이고 검은 화면이 아닐 때만 보인다. 그리기는 프레임(rAF)마다 한 번이다.
// 판서 보관 — 판서를 발표 밖에 두는 것은 호스트 몫이다. 같은 inkKey 로 ItdaInk.dump(inkKey)(JSON 글 — 장별 지금 획, 판 번호 v)를 꺼내 두었다가
//   start 앞(또는 발표 중)에 ItdaInk.load(inkKey, json) 으로 되살린다(ink.js 「꺼내기·되살리기」). 발표 중에 되살리면 층을 다시 그리고, 이어진 relay 는 reset 을 보낸다.
//   꺼낼 때는 ItdaInk.watch(inkKey, fn) 가 알린다(획 확정·지우기·되돌리기 뒤 — 포인터 캡처를 잃어 확정한 획도).
// 펜만 판서(itda-doc#100) — o.penOnly = true(슬라이드 발표 start 에만, 청중 열기·보드 발표에는 없다):
//   · 판서(펜·형광펜·지우개·레이저)는 pointerType "pen" 입력만 받는다(ink.js notPen) — 손가락·마우스는 획·지우개·레이저를 만들지 않는다.
//   · 판서 도구가 켜진 동안 펜이 아닌 누르기(손가락·마우스, 그 호환 mousedown·click)는 장을 넘기지 않고 먹는다 — 링크·크게 보기도 아니다(펜·형광펜·
//     지우개가 켜진 동안의 기존 누르기와 같다). 호환 mousedown 에는 pointerType 이 없어 출처를 가리지 않는다 — 도구가 켜져 있으면 먹는다(ink.js takes).
//     그래서 손바닥이 닿거나 펜을 먼저 떼도 획이 끊기거나 장이 넘어가지 않는다. 도구를 끄면 누르기는 아래 「조작」 의 누르기 규칙(가장자리 넘김·크게 보기)이다. 쉬는 화면(검은 화면)의 누르기는 어디든 다음이다.
//     도구가 켜진 동안의 장 넘김은 키·호스트의 밀기·단추 몫이다.
//   · 덮개에 pr-pen-only 클래스를 단다(호스트 CSS 가 쓸 수 있다 — present.css 에는 이 클래스의 규칙이 없다).
//   · 손가락 밀기(좌우로 넘기기)는 발표가 판정하지 않는다 — 옵션이 없을 때와 같이 호스트 몫이다. 호스트는 ItdaPresent.inkHeld() 가 참인 동안
//     (펜 입력이 진행 중) 밀기를 버릴 수 있다.
//   · 옵션이 없으면 지금 그대로다(마우스·손가락도 그린다). Pencil 이 없는 기기에서 판서 도구를 숨길지는 호스트 몫이다.
//   ItdaPresent.setPenOnly(b)  발표 중에 펜만 판서를 켜고 끈다(호스트의 「손가락으로도 그리기」 토글 같은 것) — 발표를 다시 열지 않으므로 장·단계·판서·
//     도구는 그대로다. P.penOnly·pr-pen-only 클래스·판서(ink.js)의 판정이 함께 바뀐다. 진행 중인 입력(쥔 획·지우개·레이저)은 바뀌기 전 판정으로
//     끝까지 가고, 바뀐 판정은 다음 누르기부터다. 슬라이드 발표 중에만 듣는다 — 발표 밖·보드 발표·청중 열기에는 아무것도 하지 않고 false 를
//     돌려준다(적용하면 true). 다음 발표는 물려받지 않는다(start 의 o.penOnly 가 정한다). onState 의 보이는 상태에는 넣지 않는다 — 청중 화면이 쓰는
//     값이 아니고, 바꾼 것은 부른 호스트가 안다(P.penOnly 로도 읽는다).
//   ItdaPresent.inkHeld()  판서 입력(포인터를 쥔 획·지우개·레이저 누르기)이 진행 중인가 — penOnly 면 펜 입력뿐이다. 발표 밖·판서가 없으면 거짓.
// 발표자 보조 — 두 화면 발표의 발표자 화면을 위한 두 가지(슬라이드 발표 start 에만, 청중 열기·보드 발표에는 없다). 둘 다 기본 꺼짐이다.
//   o.nextPreview = true · ItdaPresent.setNextPreview(b)  다음 장 미리보기 — 노트 칸 머리 아래·노트 위의 「다음」 칸에 다음 장(i+1)의 축소 사본을 둔다.
//                       단계가 남았어도 다음 「단계」 가 아니라 다음 장이고, 사본은 다 나타난 모습이다(한눈에 보기 사본과 같다). 마지막 장이면 「끝」 이다.
//                       노트 칸 안이라 노트를 접으면 함께 숨는다. 사본은 하나만 두고 다음 장 번호가 바뀔 때만 넘김 안에서 곧바로 바꾼다(빠른 연달아 넘김에도
//                       늦게 따라오지 않는다 — 단계만 바뀌면 그대로). 사본은 판서 층·섹션 묻기 단추·코드 복사 단추를 떼고, id 를 지우며, 칸에 aria-hidden·inert 를
//                       달고 그 안의 포커스 가능한 것을 포커스 차례에서 뺀다(tabindex -1). 차트 재생 클래스를 떼고 움직임을 끈다(present.css .pr-thumb).
//                       판서는 넣지 않는다. 노트 칸 너비가 바뀌면 칸 너비에 맞춰 다시 줄인다(relayout). 그림·표 번호(CSS 카운터 fig·tbl)는 상자에 독립
//                       범위를 두고 덱에서 다음 장 앞까지의 캡션 수로 시작해 덱의 번호와 같게 한다(NEXT_COUNTERS — 덱·원문 카운터는 건드리지 않는다).
//                       캡션은 브라우저가 실제로 배치한 것만 센다(display: none 은 빠지고 visibility: hidden 은 남는다 — laidOut).
//   o.clock = true · ItdaPresent.setClock(b)  아래 줄(HUD)의 경과 시간 옆에 현재 시각(HH:mm — 기기 시각, 24시간)을 보인다(.pr-clock — present.css 는
//                       #present.pr-clock-on 일 때만 보인다). 경과 시간과 같은 타이머(tick)로 고친다.
//   setNextPreview·setClock 은 발표를 다시 열지 않고 바꾼다 — 슬라이드 발표 중에만 듣고(발표 밖·보드 발표·청중 열기면 false), 적용하면 true. 다음 발표는
//   물려받지 않는다(start 의 o 가 정한다). P.nextPreview·P.clock 으로 읽는다.
// 화이트보드(화이트보드 기획 ④-1a) — ItdaPresent.whiteboard() 가 화이트보드 표면(whiteboard.js — ItdaWhiteboard.open)을 연다. W(수식키 없이)는 그것을 부른다.
//   호스트가 저장 계약 window.ItdaWhiteboardHost(계약은 whiteboard.js 머리 주석)를 줬고 whiteboard.js 가 실렸을 때만 연다 — 없으면 W 는 지금처럼
//   아무 일도 하지 않고 whiteboard() 는 false 다. 슬라이드 발표·보드 발표에서 열고, 청중 열기(audience)·한눈에 보기·검은 화면·크게 보기·번호 입력
//   중에는 열지 않는다(이 조건은 whiteboard() 한 곳에 있다 — 키로 부르든 호스트가 부르든 같다). 여는 순간 그리던 판서는 거기까지 확정하고(ink.js pause), 열린 동안 판서는 쉬는 화면으로 본다(attachInk paused).
//   열린 동안 키·포인터는 표면이 창 붙잡기 단계에서 먼저 받아 발표에 오지 않는다(onKey 도 열린 동안은 아무것도 하지 않는다). 닫으면 발표는 그대로다.
// 집어 확대·돋보기(itda-doc#161) — 슬라이드 발표의 발표자 화면에서 슬라이드 일부를 키워 본다(보드 발표에는 없다). 웹뷰의 페이지 확대가 아니라 덱의 CSS transform 이다.
//   확대 상태 P.zoom = { k, x, y }: 덱을 원래 맞춤(fit) 위에 k 배(1~ZOOM_MAX)로 키우고 (x, y)(설계 px)만큼 옮긴다 — 화면 자리 = 맞춤 원점 + (설계 점 × k + (x, y)) × 맞춤 배율.
//     옮김은 확대한 덱이 원래 덱 자리를 늘 덮게 가둔다(x ∈ [너비 × (1 − k), 0] — setZoomNow). 맞춤 배율(P.scale)은 그대로고, 판서 좌표·레이저는 보이는 배율(P.scale × k)을 쓴다.
//   입력(onZDown·onZMove·onZUp — Pointer Events, 무대의 노트·목차·막대·단추 밖에서 시작한 것만. 한눈에 보기·검은 화면·크게 보기·화이트보드 동안은 받지 않는다):
//     · 두 손가락(pointerType "touch" 둘) 집기 = 두 손가락 가운데 아래의 점을 붙든 채 배율을 바꾸고, 함께 끌면 옮긴다. 놓을 때 배율이 ZOOM_SNAP 보다 작으면 원래 크기다.
//     · 확대 중 한 포인터 끌기(손가락·마우스 왼쪽 단추·판서 도구가 받지 않는 펜) = 옮기기. 확대 중 슬라이드 위 누르기는 넘김·링크·크게 보기가 아니다(onMouse — 먹는다).
//     · Ctrl+휠(트랙패드 집기) = 포인터 자리에서 확대·축소, 확대 중 휠 = 옮기기. WebKit 의 gesturestart·gesturechange(트랙패드 집기)도 같다(터치 집기 중에는 듣지 않는다).
//     · 원래 크기로: 장이 바뀔 때(goNow — 단계만 바뀌면 그대로), 「원래 크기」 단추(.pr-zoom-reset — 확대 중에만 보인다), 0·Esc(Esc 는 그리던 획 취소 다음, 도구 끔·발표 끝보다 먼저).
//     · 터치: 무대는 touch-action: none 이다(present.css — 보드 발표 밖). 그 위에 두 손가락이 닿았거나 확대 중이면 touchstart·touchmove 의 기본 동작도 취소한다(onZTouch —
//       웹뷰가 굴리기·집어 확대로 가져가 pointercancel 이 오지 않게. 실기 미검증).
//     · 리뷰 1회차로 더한 규칙: 접촉은 무대(.pr-stage) 안에서 시작한 것만 센다(호스트가 뿌리에 붙인 단추 줄 등은 아니다 — zoomArea). 처리한 휠·gesture 는
//       위로 올려 보내지 않는다(stopPropagation — 창에서 Ctrl+휠을 듣는 호스트가 같은 휠을 또 쓰지 않게). 원래 크기로 돌아가거나(단추·0·Esc·resetZoom)
//       호스트가 setZoom 을 부르거나 판서 도구가 바뀌면 진행 중인 집기·옮기기·gesture 는 끝나고, 새로 누르기 전에는 다시 시작하지 않는다(dropTouches).
//       판서가 포인터를 쥔 동안(펜 획 중 닿은 손바닥)에는 한 포인터 옮기기도 시작하지 않는다 — 덱이 움직이면 그리던 획의 좌표가 어긋난다.
//       확대 중 덱의 링크·YouTube 블록·플레이어·틀은 누르기를 받지 않는다(present.css pointer-events: none — 창 붙잡기 단계에서 그것들을 먼저 받는
//       호스트 처리기가 누르기를 링크 열기·재생으로 가져가지 않게. 노트 칸의 링크는 그대로다).
//     · 리뷰 2회차로 더한 규칙: 휠·gesture 는 무대 안 전부에서 받는다(덱 안의 코드 복사·파일명 단추 위도 — wheelArea. 단추의 누르기는 그대로 단추 몫이다).
//       확대 중 무대에서 시작한 브라우저의 그림 끌기(dragstart)는 취소한다(그림에서 시작한 끌기도 옮기기다). 집기의 배율은 처음 거리가 PINCH_MIN 이상이면
//       지금 거리가 아무리 작아도 거리 비율 그대로다(끝까지 오므려도 시작 배율로 튀지 않는다). 원래 크기로 돌아가거나 호스트가 setZoom 을 부르면 판서가 쥔
//       입력도 거기까지 끝낸다(endHeld — 그리던 획은 확정, 한 포인터로 띄운 돋보기는 거둔다). 0 은 그리는 중에도 원래 크기다 — 획 취소가 먼저인 것은 Esc 뿐이다.
//     · 진행 중인 입력과 상태 바뀜(리뷰 3회차 — 규칙 둘, endInputs·setZoom 주석): ① 판서가 포인터를 쥔 동안(획·지우개·레이저 누르기·돋보기) 이어지는 입력
//       (휠·Ctrl+휠·gesture·끌기·집기)은 확대·옮김을 바꾸지 못한다 — 이벤트는 먹고 덱은 그대로다(멈춘 포인터 아래의 슬라이드 점이 달라지지 않는다).
//       ② 화면의 좌표계·가림을 바꾸는 진입점(원래 크기로·호스트 setZoom·맞춤 바뀜(노트·목차 칸, 창 크기)·화이트보드·한눈에 보기·검은 화면·장 넘김)은
//       진행 중인 입력을 먼저 끝낸다 — 획·지우개는 확정, 레이저 누르기·돋보기·옮기기·집기는 거두고 레이저 점도 지운다. 끝낸 포인터의 남은 움직임은 아무것도 하지 않는다.
//   판서와 함께: 판서 도구가 켜져 있어도 두 손가락 집기는 확대다 — 첫 손가락이 시작한 획·지우개·레이저 누르기·돋보기는 남기지 않고 거둔다(ink.js abort). 다만 판서가 쥔
//     포인터가 그 두 손가락이 아니거나(펜 획 중 손바닥), 손가락 획을 시작한 지 PINCH_JOIN_MS 가 지났으면(그리는 중 닿은 손바닥) 집기가 아니다 — 획을 끊지 않는다.
//     집기·옮기기 동안 새 판서 입력은 시작하지 않는다(ink.js o.busy). 확대 중 그린 획·레이저는 슬라이드 좌표로 남는다(좌표는 덱의 화면 사각형과 보이는 배율로 잰다 — ink.js toDesign).
//   돋보기: 판서 도구 막대의 「돋보기」·M 으로 켜고 끄는 도구(ink.js tool "loupe" — 펜만 판서와 무관하게 손가락·마우스·펜 모두). 켠 동안 누른 채 움직이면
//     둥근 창(.pr-loupe — 지금 장의 사본을 LOUPE_MAG 배로)을 띄우고 떼면 사라진다. 창 가운데에는 늘 누른 자리가 확대되어 보이고, 창은 누른 자리가 창 가운데보다
//     반지름의 LOUPE_LIFT 배만큼 아래(창 안)에 오게 놓인다. 창은 늘 화면 안에 다 들어온다 — 화면 끝에서는 창만 화면 안으로 당기고(창 안 내용은 그대로 누른
//     자리가 가운데), 화면보다 큰 창은 보이는 지름을 줄인다(paintLoupe). 돋보기 누르기(펜·손가락)를 좌·우로 빠르게 밀면(ink.js LOUPE_FLICK_*) 창을 거두고
//     (청중 화면도) 이전·다음 장으로 넘긴다(loupeFlick). 천천히 움직이면 지금처럼 창이 따라간다. 켠 채 두 손가락 집기·Ctrl+휠은 확대가 아니라 창 지름(P.loupeD,
//     LOUPE_MIN~LOUPE_MAX 화면 px)을 바꾼다. 사본은 누를 때 한 번 만든다(끝난 판서 획은 함께 보이고, 그리는 중인 획·레이저는 빠진다). 미디어(재생 중인
//     YouTube 플레이어·iframe·video·audio 등)와 script 는 사본에 만들지 않고 대표 그림·포스터·빈 자리표시자로 둔다(copyStill).
//   청중 화면: 확대와 돋보기를 판서 중계(ItdaInk.relay — ink.js 의 보기 상태 연산 z·m)에 실어 보낸다. 호스트는 묶음을 그대로 넘기면 된다(새 길이 없다). 청중 열기는 받은 값이
//     지금 장의 것일 때만 같은 확대·돋보기를 그린다(syncAud — 장이 먼저 넘어오든 값이 먼저 오든 같다). 돋보기 사본은 받은 판서를 그린 뒤의 장이고,
//     떠 있는 동안 그 장의 판서가 바뀌면 다시 만든다(ink.js view 의 painted → audPainted). 중계가 이어지지 않았으면 청중 화면은 원래 크기 그대로다.
//   호스트: ItdaPresent.inkHeld() 는 집기·확대 중 옮기기 동안에도 참이다 — 호스트의 손가락 밀기(장 넘김)가 그 입력을 넘김으로 치지 않게.
//     ItdaPresent.setZoom(k, x, y)·resetZoom() 으로 호스트가 바꿀 수 있다(슬라이드 발표의 발표자 화면에서만 — 아니면 false). onState 에는 싣지 않는다.
// 있으면 쓰고 없으면 건너뛰는 부품(전역): window.ItdaLightbox(크게 보기 — create·SEL), window.ItdaCodeCopy(노트 코드 복사 단추 — arm),
// window.ItdaInk(판서 — ink.js), window.ItdaWhiteboard(화이트보드 — whiteboard.js). 늘 있어야 하는 것: window.ItdaSlides(slides.js — 쪽 크기·노트 글자 단계).
// 조작: → Space PageDown = 다음(차례로 나타낼 것이 남았으면 그것부터), ← PageUp Backspace = 이전(이전 슬라이드는 다 나타난 모습),
//       숫자 + Enter = 그 슬라이드, Home·End = 처음·끝, G = 한눈에 보기, B·. = 검은 화면, N = 발표자 노트, Esc = 끝,
//       노트를 편 동안 + = 노트 글자 크게, − = 작게(머리의 A−/A+ 와 같다), D = 노트 붙이기·띄우기(머리 단추와 같다),
//       T = 목차 칸, 목차를 편 동안 Shift+D = 목차 붙이기·띄우기(머리 단추와 같다),
//       확대 중 0·Esc = 원래 크기(위 「집어 확대·돋보기」), M = 돋보기 도구,
//       누르기(슬라이드 발표. 보드 발표는 아래 「보드 발표」):
//         왼쪽 단추 누르기·탭이 무대(.pr-stage — 붙인 노트·목차 칸을 뺀 슬라이드 자리) 왼쪽 가장자리면 이전, 오른쪽 가장자리면 다음이다(edgeAt —
//         폭은 무대 너비의 EDGE_FRAC 를 EDGE_MIN~EDGE_MAX px 로 묶는다). 가장자리 판정이 크게 보기보다 먼저다(띠 안 그림·표는 넘김) — 다만 누른
//         자리가 열 링크(linkAt) 위면 띠 안이어도 넘기지 않고 링크 동작이다(sideAt — 본문 왼쪽 끝에서 시작하는 표·본문 링크가 띠에 걸쳐도 열리게).
//         열지 않는 링크(상대 파일 링크·ownLink)·숨은 단계(.pr-pending)·지난 슬라이드의 링크는 linkAt 이 null 이라 띠에서는 넘김이다.
//         가운데 왼쪽 누르기: 지금 슬라이드의 외부 링크·# 링크 = 링크 동작(동작은 부른 쪽 onLink), 이미지·표·그림(차트·다이어그램 SVG)·분할 그림 =
//         크게 보기(라이트박스 — 열린 동안 클릭·Esc·Space·Enter 는 닫기만, 다른 키는 삼킨다), 배경 그림 슬라이드면 그 밖의 곳 = 배경 그림 크게 보기
//         (zoomTarget), 나머지 빈 곳 = 아무것도 하지 않는다(넘기지 않는다). 오른쪽 단추 = 어디서나 이전. 검은 화면에서는 왼쪽 누르기가 어디든 다음이다.
//         코드 복사 단추(.itda-codecopy)에 닿은 누르기는 복사 단추 몫이다 — 가장자리라도 넘김·링크·크게 보기가 아니다(onMouse 의 부품 제외 NOT_STAGE,
//         판서는 ink.js BLOCKED. 검은 화면은 단추가 숨어 그대로 다음). 단추 밖은 띠 안이면 넘김이다(단추를 살짝 빗나간 누르기도 — 1회차 리뷰 수정).
//         단추에서 시작한 터치·펜 누르기의 호환 mousedown·click 이 단추 밖으로 가면 codecopy.js 가 창 붙잡기 단계에서 먹는다(그 누르기는 복사 몫).
//         가장자리 표시(.pr-edge)는 누르기를 받지 않는다(present.css pointer-events: none) — 띠 안의 단추·링크 대상이 그대로 누르기를 받고,
//         넘김은 대상이 아니라 누른 자리(edgeAt)로 정한다 — 열 링크 위만 빼고(sideAt). 표시의 진해짐·화살표 커서는 mousemove 의 sideAt 으로 건
//         클래스(edgeHover)가 한다 — 띠 위 열 링크에서는 걸지 않아 링크 제 커서가 보인다. 마우스를 그대로 둔 채 장·단계가 바뀌면(goNow) 마지막
//         마우스 자리 아래 대상을 document.elementFromPoint 로 다시 얻어 표시를 다시 잰다(rehover — 띠 위에 링크가 나타나거나 사라져도 표시가 판정과 같게).
// 노트는 기본으로 슬라이드 위에 떠 있는 카드다(청중과 함께 보므로 슬라이드는 제자리·제 크기, fit 결과가 노트 켜기 전과 같다).
// 카드 머리(단추 밖)를 끌면 카드가 옮겨진다(화면 안, 아래 줄 위까지 가둔다 — 위치는 이 발표 동안만). 머리의 「붙이기」 단추나 D 키(노트를 편
// 동안)로 오른쪽에 붙인 칸(도킹 — 슬라이드가 남은 자리로 줄어든다)으로, 「띄우기」·D 로 다시 카드로 바꾼다.
// 노트의 왼쪽 경계(.pr-notes-grip — 카드면 카드를 따라다닌다)를 끌면 너비가 바뀐다(창의 22~60%, 두 번 누르면 34%).
// 너비·글자 크기·도킹은 부른 쪽이 기억한다.
// 목차 칸(T)은 노트 카드와 같은 규칙의 왼쪽 칸이다: 기본은 왼쪽 위 떠 있는 카드(슬라이드 제자리·제 크기), 머리 끌기로 옮기고
// 오른쪽 경계 끌기로 너비(창의 16~40%, 두 번 누르면 22%), 머리 단추·Shift+D 로 왼쪽에 붙인 칸(무대 왼쪽이 칸만큼 준다). 항목은
// 구역 → 슬라이드 2단(넘쳐 생긴 「(계속)」 장은 한 항목), 누르면 그 슬라이드로 간다. 모드·너비는 부른 쪽이 기억한다(켬은 기억하지 않는다).
// 노트·목차 머리 오른쪽 끝의 닫기 단추(.pr-close, 「×」 — itda-doc#159)는 setNotes(false)·setToc(false) 와 같다(키보드 없는 터치 기기의 닫는 길).
// 누르기는 넘김·판서·머리 끌기·크게 보기가 아니고(칸 안이라 onMouse·ink.js BLOCKED 가 빼고, onHeadDrag 는 단추를 건너뛴다) 포커스를 남기지 않는다.
// 노트가 있는 슬라이드는 목차 항목·진행 막대 눈금·한눈에 보기 썸네일에 점이 붙고, 노트 칸 머리에 「노트 k/n」 이 보인다(노트가 하나도
// 없는 문서면 그리지 않는다).
// 노트 표지 점(itda-doc#126 — .pr-note-hint, 슬라이드 발표의 발표자 화면에만): 지금 장에 노트가 있고 노트 칸이 닫혀 있으면 우상단에 작은 점을 보인다
// (paintHint — 한눈에 보기·검은 화면·크게 보기 동안은 숨는다. 아래 줄과 달리 커서를 숨긴 동안에도 보인다). 점을 누르거나 점에 포커스가 있을 때
// Enter·Space 는 노트를 연다(setNotes(true) — N 과 같다). 점 누르기는 넘김·판서·크게 보기가 아니다.
// 마우스를 가만히 두면 2초 뒤 숨고, 아래 진행 막대·번호·경과 시간도 함께 숨는다(움직이면 다시 보인다).
// 판서(ink.js): L 레이저, P 펜, H 형광펜, E 지우개, 다시 누르면 끈다. 켠 동안 X = 이 장 전부 지우기, ⇧X(또는 「전부 지우기」 길게 누르기) = 확인 뒤 모든 장 지우기(itda-doc#162 — 되돌리기 한 번에 모두), C·[·] = 색, ⌘Z·⇧⌘Z(Windows 는 Ctrl) = 되돌리기·다시 실행.
// Esc 는 그리는 중 → 취소, 도구 켜짐 → 도구 끔, 그다음에야 발표 끝. 펜·형광펜·지우개가 켜진 동안 왼쪽 클릭은 넘김·크게 보기가 아니고, 레이저가 켜진 동안
// 넘김은 떼는 때로 미룬다(움직이지 않았으면 클릭, 끌었으면 사라지는 선). 도구가 켜진 동안 커서를 숨기지 않고, 라이트박스·한눈에 보기·검은 화면에서는 쉰다 —
// 누른 채 그 화면으로 들어가면 획·지우개는 거기까지 확정하고 레이저 누르기는 거둔다(ink.js settle).
// 도구가 켜진 동안(쉬는 화면 밖) 덱 위·판서 제외 자리(ink.js BLOCKED) 밖에서 시작한 터치 접촉 — 펜은 늘, 손가락은 펜만 판서가 아닐 때 — 은 touchstart·touchmove 의
// 기본 동작을 취소한다(ink.js onTouchStart — itda-doc#157). 시작 때 기억한 번호가 든 touchmove 이벤트를 취소한다(한 이벤트에 펜과 손가락이 함께 들면
// 손가락의 기본 동작도 함께 취소된다). 그 접촉에는 호환 mousedown·click 이 오지 않는다고 본다(미검증) — onMouse 가 보지 못한다: 펜·형광펜·지우개는
// 원래 그 누르기를 먹었고, 레이저 클릭은 ink.js onUp 이 inkClick 을 직접 부른다(링크·가장자리 넘김·크게 보기 그대로). 그 레이저 누르기는 뒤따르는 click 을
// 먹을 깃발(eats)을 세우지 않는다(inkClick own null·ink.js press.state "quiet") — 그 누르기 자신의 접촉을 취소했을 때만이다(ink.js pairTouch): 다른 접촉의 취소는
// 진행 중인 레이저 누르기의 판정을 바꾸지 않고(판정은 한 번 정하면 그대로다), 마우스 레이저 끌기 뒤 click 은 지금처럼 먹는다. 클릭 억제 깃발은 세운 누르기(주인)의
// 것이다 — 다른 누르기가 세우거나 내리지 못한다(eatClick 위 주석). 펜만 판서의 손가락(호스트 밀기)·
// 덱 밖 여백·BLOCKED 위 누르기는 취소하지 않는다. 실기(iPad 웹뷰)에서 확인한 것: 판서 중 펜 획의 전달(시작 63회 중 58획 — 나머지는 막대·가장자리 누르기)과
// 펜만 판서의 손가락 밀기, 관측한 펜 121쌍에서 pointerdown 과 touchstart 의 반올림 좌표 일치. 미검증: 반올림 전 좌표의 정확한 일치, 서로 다른 접촉의 식별,
// 호환 mousedown·click 의 순서, 서로 다른 접촉이 겹치는 경우.
(function () {
  "use strict";

  const P = { on: false, idx: 0, step: 0, slides: [], notes: [], started: 0, latency: [], switchMs: [], fsCalls: 0, grid: false, black: false, showNotes: false,
    entered: 0, transition: "none", zoom: { k: 1, x: 0, y: 0 }, loupe: null, loupeD: 220, fitX: 0, fitY: 0 };
  let shareEl = null, shareSummary = ""; // 공유 미션 숫자 요약(setShareSummary)
  let root, deck, gridEl, notesBody, numEl, timeEl, barEl, gotoEl, fsVal, timer = 0, idleT = 0, digits = "", onExit = null, onSlide = null, sentIdx = -1;
  let opts = {}, notesEl = null, dockBtn = null, cardRO = null, barRO = null, dragEnd = null, lb = null, lbEl = null, eats = [], linkDown = null;
  let hoverAt = null; // 마지막 mousemove 의 창 좌표 {x, y}(edgeHover) — 창 밖이면 null. 장·단계가 바뀐 뒤 표시를 다시 잴 자리(rehover)
  let tocEl = null, tocBody = null, tocDockBtn = null, tocItems = [];
  // 발표자 보조(머리 주석) — 다음 장 미리보기 칸·축소 상자·지금 담은 장 번호(-1 끝, -2 비었음)·현재 시각 칸
  let nextEl = null, nextBox = null, nextAt = -2, clockEl = null;
  let hintEl = null; // 노트 표지 점(머리 주석 — 발표자 화면에만)
  let ink = null; // 판서(ink.js) — 슬라이드 발표에만 붙는다. 보드 발표에는 없다
  // 받아 그리는 판서(ink.js view — itda-doc#108). 청중 열기에만 붙인다(inkMounted). 모델은 발표를 닫아도 남는다 — 청중 화면을 다시 열면 그대로 그린다
  let inkView = null, inkMounted = false;
  function inkViewOf() {
    if (!inkView && window.ItdaInk && window.ItdaInk.view) inkView = window.ItdaInk.view();
    return inkView;
  }
  let onState = null, sentState = "", hold = 0; // 두 화면 발표의 상태 알림(emitState) — 마지막으로 보낸 값(JSON)·묶음 깊이(batch)
  const NOTE_W_DEF = 34, NOTE_W_MIN = 22, NOTE_W_MAX = 60, NOTE_FS_DEF = 17;
  const TOC_W_DEF = 22, TOC_W_MIN = 16, TOC_W_MAX = 40; // 목차 칸 너비(창의 % — 너비를 기억하는 호스트의 범위와 같게 둔다)
  const CARD_M = 24; // 떠 있는 카드의 기본 자리 — 창 위·오른쪽에서 띄우는 px(present.css 의 max-height 여백과 같다)
  const HUD_H = 40;  // 아래 줄(.pr-hud — 진행 막대·번호·시간) 높이(present.css) — 카드는 그 위까지만 옮긴다
  // 라이트박스(그리기·크기 규칙은 호스트의 크게 보기 부품 ItdaLightbox): 크게 볼 수 있는 것은 슬라이드 본문(.page-body)의 ItdaLightbox.SEL
  // (이미지·표·차트·다이어그램 SVG)과 분할 그림·배경 그림(slides.js slotBox — 쪽의 직접 자식 .slide-panel·.slide-bg 안 img, zoomTarget).
  // 머리·꼬리의 로고(.sc-logo·.sf-logo, slides.js)는 아니다. 호스트의 cursor: zoom-in 규칙과 같은 대상이다
  // 가장자리 넘김(머리 주석 「조작」 누르기): 폭 = 무대 너비 × EDGE_FRAC 를 EDGE_MIN~EDGE_MAX px 로 묶는다. present.css 의 .pr-edge 폭(clamp)과 같은 값이다
  const EDGE_FRAC = 0.07, EDGE_MIN = 48, EDGE_MAX = 96; // 본문 왼쪽 여백(기본 테마 슬라이드 너비의 약 7.7%)에 들지 않게
  // 슬라이드 누르기가 아닌 부품(onMouse 가 먼저 빼고, edgeHover 도 이 위에서는 가장자리를 진하게 하지 않는다)
  const NOT_STAGE = ".pr-notes, .pr-hud, .pr-notes-grip, .pr-toc, .pr-toc-grip, .pr-ink-bar, .pr-note-hint, .pr-zoom-reset, .itda-codecopy, .itda-codedraft, .itda-codetitle";
  const OVERLAY = "[data-pr-overlay]", OVERLAY_HIDDEN = "pr-overlay-hidden"; // 겹침 층 표지·가림 클래스(머리 주석 「호스트 계약」)
  const inOverlay = t => !!(t && t.closest && t.closest(OVERLAY));
  // 포커스를 받을 수 있는 것 — 청중 열기에서 덱 사본의 이것들을 포커스 차례에서 뺀다(startAudience)
  const FOCUSABLE = "a[href], area[href], button, input, select, textarea, summary, iframe, audio, video, [tabindex], [contenteditable]";
  // 게시 강의 용어사전 밑줄(glossary.js termSpan — itda-doc#135)은 발표에서 누르지 않는다: 덱·보드 사본에서 단추 의미(role·tabindex·aria)·표지·꼴 class 를 벗기고
  // 글자(span 과 그 속)는 그대로 둔다. 미리보기·한눈에 보기는 덱 사본을 다시 복제하므로 따라 벗겨진다. 사전 없는 화면에는 .itda-term 이 없어 아무 일도 없다.
  const TERM_ATTRS = ["role", "tabindex", "aria-haspopup", "aria-expanded", "data-term"];
  function plainTerms(c) {
    for (const x of c.querySelectorAll(".itda-term")) {
      for (const a of TERM_ATTRS) x.removeAttribute(a);
      x.classList.remove("itda-term");
    }
  }
  const reduce = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // 장 넘김 전환(present.css .t-*). 모르는 값은 none 이다 — mdoc 이 이미 걸러 주지만 호스트가 다른 값을 넘겨도 클래스가 새지 않게.
  // OUT_MS 는 나가는 장(pr-out)을 보이게 두는 시간 — present.css 의 나가는 움직임(지연 포함)은 이 안에 끝난다(present_test.go 가 묶는다)
  const TRANSITIONS = ["none", "fade", "slide", "zoom", "push", "cover"], OUT_MS = 450;
  const stepsOf = i => Number(P.slides[i].dataset.steps || 0);

  // hostCall 은 호스트 훅 window.ItdaPresentHost[name] 을 부른다(머리 주석 「호스트 계약」). 훅이 없으면 undefined, 훅의 예외는 삼킨다.
  function hostCall(name, ...args) {
    const h = window.ItdaPresentHost;
    if (!h || typeof h[name] !== "function") return undefined;
    try { return h[name](...args); } catch (e) { return undefined; }
  }

  // syncOverlay 는 겹침 층 가림 클래스를 지금 상태(검은 화면·한눈에 보기·크게 보기)에 맞춘다. 발표가 끝났으면 뗀다.
  function overlayHidden() { return !!(P.on && (P.black || P.grid || P.lightbox)); }
  function syncOverlay() { document.body.classList.toggle(OVERLAY_HIDDEN, overlayHidden()); }

  // stateOf 는 보이는 상태(머리 주석 「두 화면 발표」 onState)다.
  function stateOf() {
    const i = P.idx;
    return { i, step: P.step, steps: P.slides[i] ? stepsOf(i) : 0, total: P.slides.length, next: nextIndex(), black: !!P.black, grid: !!P.grid, lightbox: !!P.lightbox, on: !!P.on };
  }
  // nextIndex 는 다음 장 번호다 — 마지막 장이면 -1(머리 주석 「두 화면 발표」 onState 의 next).
  function nextIndex() { return P.idx + 1 < P.slides.length ? P.idx + 1 : -1; }
  // emitState 는 보이는 상태가 지난번 보낸 것과 다르면 onState 로 보낸다. 묶음(batch) 안·첫 장을 보이기 전·보드 발표에는 보내지 않는다.
  function emitState() {
    if (!onState || hold || !P.on || P.board || !P.entered) return;
    const s = stateOf(), j = JSON.stringify(s);
    if (j === sentState) return;
    sentState = j;
    onState(s);
  }
  // batch 는 f 안의 상태 바뀜을 모아 끝에 한 번만 알린다(go 안의 크게 보기 닫기, show 의 장·검은 화면 함께 바꾸기).
  function batch(f) {
    hold++;
    try { f(); } finally { hold--; }
    emitState();
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // start 는 발표를 연다. o = { pages(미리보기의 .page 들), notes(슬라이드마다 노트 HTML), index, transition, ratio, onExit, onSlide,
  //   noteW(N 칸 너비 % — 없으면 34), noteFont()(지금 노트 글자 px — 0 이면 기본 17), onNoteW(pct)(끌기를 놓을 때), onNoteFont(px)(A−/A+·+/−),
  //   noteDock(참이면 오른쪽에 붙인 칸 — 없거나 거짓이면 떠 있는 카드), onNoteDock(dock)(머리 단추로 바꿀 때),
  //   tocDock(참이면 목차를 왼쪽에 붙인 칸 — 없거나 거짓이면 떠 있는 카드), tocW(목차 칸 너비 % — 없으면 22),
  //   onToc(dock, w)(목차 붙이기·띄우기를 바꿀 때, 너비 끌기를 놓을 때), inkKey(판서가 딸린 탭 id — ink.js bookFor),
  //   onLink(href)(지금 슬라이드의 외부 링크·# 링크를 눌렀을 때), onState(s)·audience(머리 주석 「두 화면 발표」), penOnly(머리 주석 「펜만 판서」),
  //   nextPreview·clock(머리 주석 「발표자 보조」) }
  // onSlide(i, total) 는 슬라이드 번호가 바뀔 때마다(첫 슬라이드 포함 — 단계만 바뀌면 부르지 않는다), 끝낼 때 onExit 뒤 (-1, total) 로 부른다.
  function start(o) {
    if (P.on) return;
    P.on = true;
    opts = o;
    P.audience = !!o.audience;
    P.penOnly = !!o.penOnly && !P.audience; // 청중 열기에는 판서가 없다
    P.nextPreview = !!o.nextPreview && !P.audience; // 발표자 보조는 발표자 화면에만(머리 주석)
    P.clock = !!o.clock && !P.audience;
    nextAt = -2;
    capCache = []; // 미리보기 번호용 장별 캡션 수(capsOf) — 새 덱이다
    onState = typeof o.onState === "function" ? o.onState : null;
    sentState = "";
    hold = 0;
    P.slides = [];
    P.entered = 0; // 지난 발표와 같은 번호에서 다시 열어도 첫 슬라이드를 보인다 — 남은 값이면 go 가 「같은 슬라이드」 로 보고 pr-cur 를 달지 않는다
    // 지난 발표가 남긴 화면 상태(한눈에 보기·검은 화면·노트)는 새 발표가 물려받지 않는다 — root 는 새로 만들지만 P 의 깃발은 남는다
    P.grid = false;
    P.black = false;
    P.showNotes = false;
    P.noteDock = !!o.noteDock;
    P.card = null; // 끌어 옮긴 카드 자리 {x, y}(창 기준 px) — null 이면 기본 자리(위·오른쪽 CARD_M). 다음 발표는 물려받지 않는다
    P.lightbox = ""; // 열린 라이트박스의 종류("img"·"table"·"svg" — 닫혔으면 ""). 다음 발표는 물려받지 않는다
    P.lbZoom = 0;
    P.showToc = false; // 목차 칸 켬은 기억하지 않는다(노트 N 과 같다)
    clearZoom(); // 확대·돋보기도 물려받지 않는다(머리 주석 「집어 확대·돋보기」)
    P.tocDock = !!o.tocDock;
    P.tocW = TOC_W_DEF; // 노트 너비를 먼저 놓을 때(applyWidths) 목차 값이 비지 않게 — 아래 setTocW 가 기억한 값으로 바꾼다
    P.tocCard = null; // 끌어 옮긴 목차 카드 자리 — null 이면 기본 자리(위·왼쪽 CARD_M)
    P.notes = o.notes || [];
    P.transition = reduce() || !TRANSITIONS.includes(o.transition) ? "none" : o.transition;
    onExit = o.onExit;
    onSlide = o.onSlide || null;
    sentIdx = -1;
    root = el("div", "present t-" + P.transition + (P.noteDock ? " pr-dock" : "") + (P.tocDock ? " pr-toc-dock" : "") + (P.audience ? " pr-audience" : "") + (P.penOnly ? " pr-pen-only" : "") + (P.nextPreview ? " pr-next-on" : "") + (P.clock ? " pr-clock-on" : ""));
    root.id = "present";
    const stage = stageBox = root.appendChild(el("div", "pr-stage"));
    deck = stage.appendChild(el("div", "pr-deck pages slides " + (o.ratio === "4:3" ? "r43" : "r169")));
    const [w, h] = window.ItdaSlides.SIZE[o.ratio] || window.ItdaSlides.SIZE["16:9"];
    deck.style.setProperty("--page-w", w + "px");
    deck.style.setProperty("--page-h", h + "px");
    deck.style.width = w + "px";
    deck.style.height = h + "px";
    for (const pg of o.pages) {
      const c = pg.cloneNode(true);
      c.classList.remove("src-active");
      for (const x of c.querySelectorAll(".src-active, .chart-wait, .chart-play")) x.classList.remove("src-active", "chart-wait", "chart-play");
      for (const x of c.querySelectorAll("[id]")) x.removeAttribute("id"); // 미리보기와 id 가 겹치지 않게
      // 미리보기의 읽기 전용 판서 층(ink.js preview)은 따라오지 않는다: 발표는 같은 판서를 자기 층(attachInk)에 그리므로, 따라오면 두 겹이 되고
      // 지우개·되돌리기·전부 지우기가 복제된 층을 지우지 못한다. 코드 복사·터미널에 입력 단추(codecopy.js)는 따라와 덱에서도 쓴다
      for (const x of c.querySelectorAll(".ink-preview")) x.remove();
      plainTerms(c);
      c.classList.add("pr-slide");
      deck.appendChild(c);
      P.slides.push(c);
    }
    root.appendChild(el("div", "pr-black"));
    if (P.audience) { startAudience(w, h); return; }
    // 가장자리 넘김의 표시(‹ ›·화살표 커서 — present.css .pr-edge). 넘김 판정은 표시가 아니라 누른 자리(edgeAt)로 한다 — 표시는 모양뿐이고
    // 누르기를 받지 않는다(pointer-events: none — 띠 안 코드 복사 단추를 덮지 않게, 실기 2026-12-02). 진해짐은 edgeHover 가 건다
    for (const [cls, txt] of [["pr-edge pr-edge-prev", "‹"], ["pr-edge pr-edge-next", "›"]]) stage.appendChild(el("div", cls, txt)).setAttribute("aria-hidden", "true");
    const notes = notesEl = root.appendChild(el("div", "pr-notes"));
    const head = notes.appendChild(el("div", "pr-notes-head"));
    head.appendChild(el("span", "pr-notes-title", "발표자 노트"));
    // 노트 있는 슬라이드 수/전체 — 노트가 하나도 없으면 그리지 않는다
    const nNoted = notedCount();
    if (nNoted) { const c = head.appendChild(el("span", "pr-notes-count", "노트 " + nNoted + "/" + P.slides.length)); c.title = "노트가 있는 슬라이드 " + nNoted + "장 / 전체 " + P.slides.length + "장"; }
    dockBtn = head.appendChild(el("button", "pr-dock-btn"));
    dockBtn.type = "button";
    dockBtn.addEventListener("click", ev => { ev.stopPropagation(); setDock(!P.noteDock); });
    paintDock();
    head.addEventListener("mousedown", onHeadDrag);
    const fsBtn = (text, dir, title) => {
      const b = head.appendChild(el("button", "pr-fs", text));
      b.type = "button";
      b.title = title;
      b.addEventListener("click", ev => { ev.stopPropagation(); stepFont(dir); });
      return b;
    };
    fsBtn("A−", -1, "노트 글자 작게(−)");
    fsVal = head.appendChild(el("span", "pr-fs-val"));
    fsBtn("A+", 1, "노트 글자 크게(+)");
    paintFont();
    closeBtn(head, "노트 닫기", "N", () => setNotes(false));
    buildNext(notes, w, h); // 머리 아래·노트 위
    notesBody = notes.appendChild(el("div", "pr-notes-body"));
    const grip = root.appendChild(el("div", "pr-notes-grip"));
    grip.title = "끌어 노트 너비 바꾸기 — 두 번 누르면 기본 너비";
    grip.addEventListener("mousedown", onGrip);
    grip.addEventListener("dblclick", ev => { ev.stopPropagation(); resizeNote(NOTE_W_DEF, cardRight()); if (opts.onNoteW) opts.onNoteW(P.noteW); });
    setNoteW(Number(o.noteW) || NOTE_W_DEF);
    buildToc();
    setTocW(Number(o.tocW) || TOC_W_DEF);
    const hud = root.appendChild(el("div", "pr-hud"));
    const bar = hud.appendChild(el("div", "pr-bar"));
    barEl = bar.appendChild(el("i"));
    // 노트 있는 슬라이드 자리의 눈금 — 슬라이드 i 의 막대 구간 [i/N, (i+1)/N] 가운데. 아래 줄과 함께 숨는다
    if (nNoted) P.slides.forEach((_, i) => { if (hasNote(i)) { const t = bar.appendChild(el("b", "pr-tick")); t.style.left = ((i + 0.5) / P.slides.length * 100).toFixed(3) + "%"; } });
    numEl = hud.appendChild(el("span", "pr-num"));
    timeEl = hud.appendChild(el("span", "pr-time", "00:00"));
    clockEl = hud.appendChild(el("span", "pr-clock")); // 현재 시각 — pr-clock-on 일 때만 보인다(머리 주석 「발표자 보조」)
    clockEl.title = "현재 시각";
    shareEl = hud.appendChild(el("span", "pr-share", shareSummary));
    hud.appendChild(el("span", "pr-hint", "← → 넘기기 · 번호 Enter 이동 · G 한눈에 · T 목차(⇧D 붙이기/띄우기) · N 노트(+/− 글자 · D 붙이기/띄우기 · 머리 끌어 옮기기) · 그림·표 클릭 크게 · B 검은 화면 · L 레이저 · P 펜 · H 형광펜 · E 지우개(켠 동안 X 이 장 지우기 · ⇧X 모든 장 지우기 · C 색 · ⌘Z 되돌리기) · 두 손가락 집기·Ctrl+휠 확대(0 원래 크기) · M 돋보기 · Esc 끝"));
    buildHint();
    buildZoomBtn();
    gotoEl = root.appendChild(el("div", "pr-goto"));
    gridEl = root.appendChild(el("div", "pr-grid"));
    // 한눈에 보기 칸의 복제 쪽도 덱과 같은 쪽 크기로 놓는다 — 칸은 덱 밖(#present 바로 아래)이라 덱에 건 변수를 받지 못해
    // :root 기본값(A4 210mm)으로 놓였다. 사이드바 축소본이 칸 상자에 거는 것과 같은 방식이다
    gridEl.style.setProperty("--page-w", w + "px");
    gridEl.style.setProperty("--page-h", h + "px");
    attachLightbox();
    document.body.appendChild(root);
    document.body.classList.add("presenting");
    // 창 전체 화면(호스트 훅 — 머리 주석 「호스트 계약」). fsCalls 는 진입 요청 횟수 — 훅이 없어도 센다
    P.fsCalls++;
    hostCall("fullscreen", true);
    P.started = Date.now();
    timer = setInterval(tick, 500);
    tick();
    window.addEventListener("resize", onResize);
    window.addEventListener("blur", endDrag); // 끌다가 창이 포커스를 잃으면 mouseup 이 오지 않을 수 있다
    // 라이트박스를 열고 닫은 누르기의 뒤따르는 click·auxclick 은 아무것도 하지 않는다 — 창 붙잡기 단계에서 먼저 먹어
    // 문서의 링크 처리기(호스트 — document 거품 단계)·기본 동작(링크 이동)까지 가지 않게 한다
    window.addEventListener("click", eatClick, true);
    window.addEventListener("auxclick", eatClick, true);
    // 카드 높이는 내용·글자 크기를 따른다 — 바뀌면 화면 안에 다시 가두고 경계(grip)를 맞춘다
    // 목차 카드 높이도 같다
    if (window.ResizeObserver) { cardRO = new ResizeObserver(() => { layoutCard(); layoutToc(); fitNext(); }); cardRO.observe(notes); cardRO.observe(tocEl); }
    document.addEventListener("keydown", onKey, true);
    root.addEventListener("mousemove", wake);
    root.addEventListener("mousemove", edgeHover);
    root.addEventListener("mouseleave", () => edgeHover(null));
    root.addEventListener("mousedown", onMouse);
    root.addEventListener("contextmenu", e => e.preventDefault());
    armZoom(); // 판서(attachInk)보다 먼저 건다 — 같은 누르기에서 집기 판정이 판서의 시작보다 앞선다
    fit();
    attachInk(w, h);
    go(Math.max(0, Math.min(o.index || 0, P.slides.length - 1)), 0, 1);
    wake();
  }

  // startAudience 는 청중(따라가기) 열기의 나머지다(start 가 덱·검은 화면 층까지 만든 뒤 — 머리 주석 「두 화면 발표」). 노트·목차·아래 줄·번호 이동·
  // 한눈에 보기·크게 보기·판서 입력은 만들지 않고(받은 판서는 inkView 가 그린다) 키·마우스·커서 깨우기 리스너도 걸지 않는다. 지난 발표가 남긴 부품 참조는 비워 go·stop 이 건너뛰게 한다.
  function startAudience(w, h) {
    notesEl = notesBody = dockBtn = fsVal = numEl = timeEl = barEl = gotoEl = gridEl = tocEl = tocBody = tocDockBtn = shareEl = null;
    nextEl = nextBox = clockEl = hintEl = null;
    lb = lbEl = null;
    tocItems = [];
    // 덱 사본의 단추·입력·링크(섹션 묻기 단추·코드 복사 단추 등)는 청중 화면에서 입력이 아니다: 덱을 inert 로 두고(지원하는 웹뷰), 지원하지 않아도
    // 포커스 차례에서 빼며(tabindex -1), 누르기·키보드 활성화의 click 은 eatClick 이 붙잡기 단계에서 먹는다(문서의 위임 처리기 — ask.js handler — 까지 가지 않는다)
    deck.setAttribute("inert", "");
    deck.inert = true;
    for (const x of deck.querySelectorAll(FOCUSABLE)) x.setAttribute("tabindex", "-1");
    P.noteW = NOTE_W_DEF;
    P.tocW = TOC_W_DEF;
    document.body.appendChild(root);
    document.body.classList.add("presenting");
    P.fsCalls++;
    hostCall("fullscreen", true);
    P.started = Date.now();
    window.addEventListener("resize", onResize);
    // 덱 안 링크의 click 은 먹는다 — 창이 그 주소로 이동하지 않게(누른 링크 표지 linkDown 이 없으니 열지는 않는다)
    window.addEventListener("click", eatClick, true);
    window.addEventListener("auxclick", eatClick, true);
    root.addEventListener("contextmenu", e => e.preventDefault());
    fit();
    // 발표자 판서를 받아 그린다(머리 주석 「두 화면 발표」 판서 받기). 붙이기 전에 받은 연산도 여기서 그린다
    const v = inkViewOf();
    if (v) {
      // scale 은 확대를 곱한 보이는 배율, res 는 canvas 뒷버퍼 배율(확대를 뺀 값), view 는 받은 확대·돋보기가 바뀌면 그린다(머리 주석 「집어 확대·돋보기」)
      v.mount({ slides: () => P.slides, size: [w, h], scale: effScale, res: () => P.scale || 1, idx: () => P.idx, paused: () => !!P.black, view: syncAud, painted: audPainted });
      inkMounted = true;
    }
    go(Math.max(0, Math.min(opts.index || 0, P.slides.length - 1)), 0, 1);
  }

  // ---- 보드 발표: 보드는 나누지 않는 긴 한 장이라 넘기지 않고 전체 화면에서 굴린다. 폭을 화면에 맞추고 휠·↑↓·Space·PageUp/Down·Home/End 로
  // 굴린다(↑↓ 는 BOARD_LINE, Space·Page 는 한 화면 안쪽). 진행 막대는 굴림 비율이다. 장 번호를 전제한 것(번호·한눈에 보기·노트·목차·번호 Enter)은 없다.
  // 링크·표·그림 라이트박스는 그대로다 — 눌러도 다음 장이 없으니 그 밖의 누르기는 아무것도 하지 않는다. 타일 크게 보기는 발표 중에 쓰지 않는다.
  // o = { page(미리보기의 보드), ratio, from(시작 굴림 비율 0~1), motion(false 면 타일 등장 없음 — 없으면 켜짐), onSlide(i, total)(시작 0, 끝 -1 — 공유가 꼴을 붙든다), onScroll()(굴릴 때마다),
  //   onExit(frac)(끝난 굴림 비율), onLink(href)(start 와 같다) }
  const BOARD_LINE = 120; // ↑↓ 한 번의 화면 px
  let boardBox = null, stage = null;
  function startBoard(o) {
    if (P.on) return;
    P.on = true;
    P.board = true;
    P.audience = false; // 두 화면 발표(onState·audience·show)는 슬라이드 발표에만 있다
    P.penOnly = false; // 보드 발표에는 판서가 없다
    P.nextPreview = P.clock = false; // 발표자 보조도 없다
    clearZoom(); // 집어 확대·돋보기도 없다
    nextEl = nextBox = clockEl = hintEl = null; // 노트 표지 점도 없다(노트가 없다)
    onState = null;
    opts = o;
    P.slides = [];
    P.notes = [];
    P.grid = false;
    P.black = false;
    P.showNotes = false;
    P.showToc = false;
    P.lightbox = "";
    P.lbZoom = 0;
    P.idx = 0;
    onExit = o.onExit;
    onSlide = o.onSlide || null;
    root = el("div", "present pr-board");
    root.id = "present";
    stage = root.appendChild(el("div", "pr-stage"));
    boardBox = stage.appendChild(el("div", "pr-board-box"));
    deck = boardBox.appendChild(el("div", "pr-deck pages boards " + (o.ratio === "4:3" ? "r43" : "r169")));
    const [w, h] = window.ItdaSlides.SIZE[o.ratio] || window.ItdaSlides.SIZE["16:9"];
    deck.style.setProperty("--page-w", w + "px");
    deck.style.setProperty("--page-h", h + "px");
    deck.style.width = w + "px";
    const c = o.page.cloneNode(true);
    for (const x of c.querySelectorAll(".src-active, .chart-wait, .chart-play, .toc-focus")) x.classList.remove("src-active", "chart-wait", "chart-play", "toc-focus");
    for (const x of c.querySelectorAll("[id]")) x.removeAttribute("id"); // 미리보기와 id 가 겹치지 않게
    plainTerms(c);
    c.classList.add("pr-slide", "pr-cur");
    // 타일 등장(보드 화면 부품 dashboard.js enter — 명세 dashboard.md 8장 「움직임」): 발표 화면에 처음 그리는 것이므로 복제본에서 한 번 돈다 — 굴려야 보이는 타일도 함께(늦춤은 읽는 차례로 0.3초 안).
    // 복제가 원래 보드의 남은 움직임 표지를 물려받아도 enter 가 지우고 다시 건다. 원래 보드는 건드리지 않아 발표를 닫아도 다시 나타나지 않는다.
    // o.motion === false 면 걸지 않는다(그래도 남은 표지는 지운다). 움직임 줄이기·인쇄는 CSS 가 멈춘다(base.css 보드 절, 이 파일의 prefers-reduced-motion).
    // 등장은 아래 document.body 연결 뒤에 건다 — enter 가 표지를 떼는 늦은 끝 시간을 계산 스타일(animation-duration·delay)에서 읽는데(dashboard.js lifeMs),
    // 문서에 붙지 않은 복제본은 그 값이 비어 최소값(1.2초)이 되어 테마가 늘린 등장을 자른다. 연결과 enter 는 같은 동기 흐름이라 그 사이에 그림이 한 번도 칠해지지 않는다.
    // 남은 표지는 연결 전에 지운다 — 원래 보드에서 물려받은 표지로 연결 순간 애니메이션이 먼저 돌지 않게.
    for (const t of c.querySelectorAll(".tile-enter, .tile-changed")) { t.classList.remove("tile-enter", "tile-changed"); t.style.removeProperty("--tile-enter-delay"); }
    deck.appendChild(c);
    P.slides.push(c);
    root.appendChild(el("div", "pr-black"));
    const hud = root.appendChild(el("div", "pr-hud"));
    barEl = hud.appendChild(el("div", "pr-bar")).appendChild(el("i"));
    timeEl = hud.appendChild(el("span", "pr-time", "00:00"));
    shareEl = hud.appendChild(el("span", "pr-share", shareSummary));
    hud.appendChild(el("span", "pr-hint", "휠·↑ ↓·Space 굴리기 · Home·End 처음·끝 · 그림·표 클릭 크게 · B 검은 화면 · Esc 끝"));
    attachLightbox();
    document.body.appendChild(root);
    document.body.classList.add("presenting");
    if (o.motion !== false && window.ItdaBoard && window.ItdaBoard.enter) window.ItdaBoard.enter(c); // 연결 뒤 — 위 주석
    P.fsCalls++;
    hostCall("fullscreen", true);
    P.started = Date.now();
    timer = setInterval(tick, 500);
    tick();
    window.addEventListener("resize", onResize);
    window.addEventListener("click", eatClick, true);
    window.addEventListener("auxclick", eatClick, true);
    document.addEventListener("keydown", onKey, true);
    root.addEventListener("mousemove", wake);
    root.addEventListener("mousedown", onMouse);
    root.addEventListener("contextmenu", e => e.preventDefault());
    stage.addEventListener("scroll", onBoardScroll, { passive: true });
    fit();
    stage.scrollTop = (o.from || 0) * (stage.scrollHeight - stage.clientHeight);
    onBoardScroll();
    wake();
    if (onSlide) onSlide(0, 1);
  }
  function boardFrac() { const max = stage.scrollHeight - stage.clientHeight; return max > 0 ? stage.scrollTop / max : 0; }
  // boardBarWidth 는 진행 막대 % 다 — 굴릴 곳이 없으면(보드가 화면보다 짧다) 끝까지 본 것이다.
  function boardBarWidth(top, max) { return max > 0 ? Math.min(100, Math.max(0, top / max * 100)) : 100; }
  function onBoardScroll() {
    barEl.style.width = boardBarWidth(stage.scrollTop, stage.scrollHeight - stage.clientHeight).toFixed(2) + "%";
    if (opts.onScroll) opts.onScroll();
  }
  // fitBoard 는 폭을 화면에 맞춘다. 상자는 그린 크기를 갖고(굴림 범위가 된다) 보드가 화면보다 짧으면 상자를 세로 가운데로 내린다 — 상자가 overflow: hidden 이라
  // 덱만 내리면 아래가 잘린다.
  function fitBoard() {
    const frac = boardFrac();
    const W = stage.clientWidth, H = stage.clientHeight;
    const w = parseFloat(deck.style.width), s = W / w, h = deck.firstElementChild.offsetHeight;
    P.scale = s;
    deck.style.height = h + "px";
    const drawn = Math.ceil(h * s);
    boardBox.style.height = drawn + "px";
    boardBox.style.marginTop = Math.max(0, Math.floor((H - drawn) / 2)) + "px";
    deck.style.transform = "scale(" + s + ")";
    stage.scrollTop = frac * (stage.scrollHeight - stage.clientHeight);
  }
  // boardKey 는 굴림 키다 — 뜻이 없는 키(번호·G·N·T·D)는 삼킨다. 움직임 줄이기면 즉시 옮긴다.
  function boardKey(k) {
    const page = Math.max(BOARD_LINE, stage.clientHeight - 80), max = stage.scrollHeight - stage.clientHeight;
    const to = { ArrowDown: BOARD_LINE, ArrowUp: -BOARD_LINE, " ": page, PageDown: page, PageUp: -page }[k];
    if (to !== undefined) stage.scrollTo({ top: stage.scrollTop + to, behavior: reduce() ? "auto" : "smooth" });
    else if (k === "Home") stage.scrollTop = 0;
    else if (k === "End") stage.scrollTop = max;
    else if (k === "b" || k === "B" || k === ".") setBlack();
    else if (k === "Escape") stop();
  }

  function stop() {
    if (!P.on) return;
    if (P.board) { stopBoard(); return; }
    P.on = false;
    clearInterval(timer);
    clearTimeout(idleT);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("blur", endDrag);
    window.removeEventListener("click", eatClick, true);
    window.removeEventListener("auxclick", eatClick, true);
    eats = [];
    if (ink) { ink.detach(); ink = null; }
    if (inkMounted) { inkView.unmount(); inkMounted = false; } // 층만 뗀다 — 받은 판서(모델)는 남는다
    window.removeEventListener("blur", dropTouches);
    clearZoom(); // 확대·돋보기는 발표와 함께 끝난다(리스너는 root 와 함께 사라진다)
    linkDown = null;
    hoverAt = null;
    endDrag(); // 끄는 중에 끝내도 document 리스너가 남아 다음 발표를 건드리지 않게
    if (cardRO) { cardRO.disconnect(); cardRO = null; }
    if (barRO) { barRO.disconnect(); barRO = null; }
    tocItems = [];
    document.removeEventListener("keydown", onKey, true);
    hostCall("fullscreen", false);
    if (lb) lb.close();
    P.lightbox = "";
    root.remove(); // 겹침 층(호스트 요소)은 root 밖이라 남는다
    document.body.classList.remove("presenting");
    syncOverlay(); // P.on 이 내려가 가림 클래스를 뗀다
    const at = P.idx, total = P.slides.length, last = { i: at, step: P.step, steps: P.slides[at] ? stepsOf(at) : 0, total, next: nextIndex(), black: false, grid: false, lightbox: false, on: false };
    // 끝낼 발표의 콜백을 지역으로 쥐고, 공유 상태 정리를 콜백 앞에 끝낸다 — 콜백(onExit·onSlide·onState) 안에서 새 발표를 열어도
    // 그 발표의 콜백·상태·부품을 이 발표의 끝 처리가 건드리지 않는다. 끝 알림(onState on:false)은 첫 상태를 보낸 발표에만 한 번이다.
    const exitCb = onExit, slideCb = onSlide, stateCb = onState && sentState ? onState : null;
    P.slides = [];
    onExit = onSlide = onState = null;
    sentState = "";
    P.audience = false;
    notesEl = notesBody = dockBtn = fsVal = numEl = timeEl = barEl = gotoEl = gridEl = tocEl = tocBody = tocDockBtn = shareEl = null;
    nextEl = nextBox = clockEl = hintEl = null;
    nextAt = -2;
    P.nextPreview = P.clock = false;
    lb = lbEl = null;
    if (exitCb) exitCb(at);
    if (slideCb) slideCb(-1, total);
    if (stateCb) stateCb(last);
  }

  function stopBoard() {
    const frac = boardFrac();
    P.on = false;
    P.board = false;
    clearInterval(timer);
    clearTimeout(idleT);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("click", eatClick, true);
    window.removeEventListener("auxclick", eatClick, true);
    eats = [];
    linkDown = null;
    document.removeEventListener("keydown", onKey, true);
    hostCall("fullscreen", false);
    if (lb) lb.close();
    P.lightbox = "";
    root.remove(); // 겹침 층(호스트 요소)은 root 밖이라 남는다
    document.body.classList.remove("presenting");
    syncOverlay(); // P.on 이 내려가 가림 클래스를 뗀다
    P.slides = [];
    stage = boardBox = null;
    if (onExit) onExit(frac);
    if (onSlide) onSlide(-1, 1);
  }

  function onResize() { relayout(); if (P.lightbox && lb) lb.relayout(); }

  // ---- 두 칸의 실제 너비: 목차·노트를 둘 다 붙이면 무대(슬라이드)에 창의 STAGE_MIN% 이상을 남긴다.
  // 선호 너비(P.noteW·P.tocW — 끌기·기억한 값)는 그대로 두고, 두 칸 합이 100 − STAGE_MIN 을 넘으면 실제 배치 너비만 두 칸을 선호 너비
  // 비율대로 줄인다(effWidths — 선호값의 순수 함수라 켜기·도킹 전환·시작·창 크기 바꾸기 모두 같은 결과). 그 밖(한 칸만 붙임·카드)은
  // 선호 너비 그대로다. 줄인 값은 저장하지 않는다.
  // 둘 다 기본 자리 카드로 떠 있으면(옮기지 않은 노트·목차 카드 — 목차는 왼쪽, 노트는 오른쪽 CARD_M) 두 카드가 겹치지 않게 같은 방식으로
  // 창 너비에서 양쪽 가장자리(CARD_M × 2)와 카드 사이 CARD_GAP 을 뺀 몫을 상한으로 둔다(itda-doc#161 — 한 카드를 닫거나 옮기면 선호 너비로 돌아간다).
  const STAGE_MIN = 40, CARD_GAP = 12;
  function bothDocked() { return P.showNotes && P.noteDock && P.showToc && P.tocDock; }
  function bothCards() { return P.showNotes && !P.noteDock && !P.card && P.showToc && !P.tocDock && !P.tocCard; }
  // widthCap 은 두 칸 실제 너비 합의 상한(창의 %)이다 — 둘 다 붙임·둘 다 기본 카드일 때만, 그 밖은 0(상한 없음)
  function widthCap() {
    if (bothDocked()) return 100 - STAGE_MIN;
    const W = root ? root.clientWidth : 0;
    return bothCards() && W > 0 ? Math.max(0, (W - 2 * CARD_M - CARD_GAP) / W * 100) : 0;
  }
  function effWidths() {
    const n = P.noteW, t = P.tocW, cap = widthCap();
    if (!cap || n + t <= cap) return { n, t };
    const k = cap / (n + t);
    return { n: Math.floor(n * k * 100) / 100, t: Math.floor(t * k * 100) / 100 }; // 내림 — 합이 cap 을 넘지 않게
  }
  // prefFor 는 둘 다 붙인 채 끌 때, 끄는 칸의 실제 너비가 e(%)가 되는 선호 너비다(다른 칸의 선호 너비 other 는 그대로).
  // 합이 넘치지 않으면 e 그대로, 넘치면 effWidths 의 역(e = p × cap/(p+other) → p = e × other/(cap − e)). 칸 범위 [lo, hi] 에 가둔다 —
  // hi 에 닿으면 실제 너비도 거기서 멈춘다(무대는 늘 STAGE_MIN% 이상). 놓을 때 저장하는 값은 이 선호 너비다.
  function prefFor(e, other, lo, hi) {
    const cap = widthCap() || 100 - STAGE_MIN;
    const p = e + other <= cap ? e : e >= cap ? hi : e * other / (cap - e);
    return Math.round(Math.min(hi, Math.max(lo, p)) * 10) / 10;
  }
  function applyWidths() {
    if (!root || P.board) return;
    const e = effWidths();
    root.style.setProperty("--pr-notes-w", e.n + "%");
    root.style.setProperty("--pr-toc-w", e.t + "%");
  }
  // relayout 은 칸 너비·켬·도킹·창 크기가 바뀐 뒤 한 번에 다시 놓는다: 실제 너비 → 슬라이드 맞춤 → 떠 있는 카드 가두기.
  function relayout() { if (P.board) { fitBoard(); return; } applyWidths(); fit(); layoutCard(); layoutToc(); fitNext(); }

  // fit 은 슬라이드를 화면(노트를 오른쪽에·목차를 왼쪽에 붙였으면 남은 자리 — 떠 있는 카드면 화면 전체)에 비율을 지켜 맞춘다.
  function fit() {
    if (!P.on) return;
    if (P.board) { fitBoard(); return; }
    const st = root.querySelector(".pr-stage");
    const W = st.clientWidth, H = st.clientHeight;
    const w = parseFloat(deck.style.width), h = parseFloat(deck.style.height);
    const s = Math.min(W / w, H / h), fx = Math.round((W - w * s) / 2), fy = Math.round((H - h * s) / 2);
    // 맞춤이 바뀌면(노트·목차 칸 붙이기, 창 크기) 슬라이드가 화면에서 옮겨지거나 크기가 달라진다 — 진행 중인 입력을 먼저 끝낸다(endInputs). 첫 맞춤은 아니다
    if (P.entered && (s !== P.scale || fx !== P.fitX || fy !== P.fitY)) { endInputs(); if (ink) ink.moved(); }
    P.scale = s;
    P.fitX = fx;
    P.fitY = fy;
    placeDeck();
    if (loupeM) paintLoupe(loupeM); // 청중 화면의 돋보기는 새 배율로 다시 놓는다(발표자 화면의 것은 위에서 거뒀다)
    if (ink) ink.resize();
    if (inkMounted) inkView.resize();
  }
  // placeDeck 은 덱의 transform 을 맞춤(P.scale·P.fitX·P.fitY — fit)과 확대(P.zoom)로 건다. 확대가 없으면(k 1, 옮김 0) 맞춤 그대로다.
  function placeDeck() {
    const z = P.zoom, s = P.scale;
    deck.style.transform = "translate(" + (P.fitX + z.x * s) + "px," + (P.fitY + z.y * s) + "px) scale(" + s * z.k + ")";
  }

  // ---- 집어 확대·돋보기(머리 주석 「집어 확대·돋보기」 — itda-doc#161)
  const ZOOM_MAX = 4, ZOOM_SNAP = 1.05; // 배율 한도 · 집기를 놓을 때 이보다 작으면 원래 크기
  const PINCH_JOIN_MS = 300;            // 손가락 획을 시작한 지 이 안에 둘째 손가락이 닿으면 그 획을 버리고 집기로 본다(지나면 그리는 중 닿은 손바닥으로 본다)
  const PINCH_MIN = 10;                 // 두 손가락 사이가 이보다 가까우면(화면 px) 비율을 재지 않는다
  const WHEEL_ZOOM = 0.01;              // Ctrl+휠 한 눈금(deltaY 1)마다 배율의 자연로그 변화
  const LOUPE_D = 220, LOUPE_MIN = 120, LOUPE_MAX = 480; // 돋보기 지름(화면 px) 기본·한도
  // 돋보기 배율(보이는 크기의 몇 배) · 창 가운데가 누른 자리보다 위에 오는 거리(반지름의 몇 배 — 누른 자리는 창 안 가운데 조금 아래. 지름 220 이면 33px)
  const LOUPE_MAG = 2, LOUPE_LIFT = 0.3;
  // 확대 입력을 받지 않는 자리 — onMouse 의 제외 목록에 한눈에 보기·크게 보기·원래 크기 단추를 더한 것. 그 밖(슬라이드와 둘레 여백)에서 시작한 것만 받는다
  const Z_BLOCKED = ".pr-notes, .pr-hud, .pr-notes-grip, .pr-toc, .pr-toc-grip, .pr-ink-bar, .pr-note-hint, .pr-zoom-reset, .pr-grid, .pr-lightbox, .itda-codecopy, .itda-codedraft, .itda-codetitle";
  const r1 = v => Math.round(v * 10) / 10, r3 = v => Math.round(v * 1000) / 1000;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  let stageBox = null, zoomBtn = null;
  const fingers = new Map(); // 닿아 있는 손가락(pointerType "touch") 포인터 id → 창 좌표 {x, y}
  let pinch = null;          // 진행 중인 집기 { ids: [a, b], d0(처음 거리), mode: "zoom"|"loupe", k0(처음 배율), q(붙든 설계 점), size0(처음 돋보기 지름) }
  let pan = null;            // 확대 중 한 포인터 옮기기 { id, x, y(지난 창 좌표) }
  let gesture0 = 0;          // WebKit gesture 이벤트의 시작 값(배율 또는 돋보기 지름) — 0 이면 진행 중이 아니다
  let loupeEl = null, loupeDeck = null, loupeAt = -1, loupeM = null; // 돋보기 창·그 안 덱·사본의 장 번호(-1 없음)·지금 그린 값 {i, x, y, r, k}
  const zoomed = () => P.zoom.k > 1;
  // effScale 은 보이는 배율(맞춤 × 확대)이다 — 판서 좌표·레이저·돋보기가 쓴다.
  function effScale() { return (P.scale || 1) * P.zoom.k; }
  // zoomOK 는 확대 입력을 받는 때인가다 — 슬라이드 발표의 발표자 화면이고 가린 화면(한눈에 보기·크게 보기·검은 화면·화이트보드)이 아닐 때.
  function zoomOK() { return !!(P.on && !P.board && !P.audience && root && !P.grid && !P.lightbox && !P.black && !wbOn()); }
  // zoomArea 는 확대 입력이 시작될 수 있는 자리인가다 — 무대(.pr-stage) 안이고 받지 않는 자리(Z_BLOCKED)·겹침 층 밖. 무대 밖(노트·목차·아래 줄·호스트가
  // 뿌리에 붙인 단추 줄 등)에서 시작한 접촉은 세지 않는다 — 호스트 요소가 거품을 멈추기 전에 붙잡기 단계에서 먼저 보므로 자리로 가른다(리뷰 1회차).
  const zoomArea = t => !!(stageBox && t && stageBox.contains(t)) && !inOverlay(t) && !(t.closest && t.closest(Z_BLOCKED));
  // wheelArea 는 휠·gesture 를 받는 자리다 — 무대 안 전부(겹침 층 밖). 누르기와 달리 덱 안의 단추(코드 복사·파일명 띠 — Z_BLOCKED)도 빼지 않는다:
  // 그 위의 Ctrl+휠을 받지 않으면 창까지 올라가 호스트가 뒤 문서의 배율을 바꾼다(리뷰 2회차). 단추의 누르기는 그대로 단추 몫이다(zoomArea·onMouse).
  const wheelArea = t => !!(stageBox && t && stageBox.contains(t)) && !inOverlay(t);
  // clearZoom 은 확대·돋보기 상태를 처음으로 돌린다(발표를 열 때·끝낼 때) — DOM 은 건드리지 않는다(root 가 새로 생기거나 사라진다).
  function clearZoom() {
    P.zoom = { k: 1, x: 0, y: 0 };
    P.loupe = null;
    P.loupeD = LOUPE_D;
    fingers.clear();
    pinch = pan = null;
    gesture0 = 0;
    stageBox = zoomBtn = loupeEl = loupeDeck = loupeM = null;
    loupeAt = -1;
  }
  // setZoomNow 는 확대 상태를 놓는다(발표자·청중 공통) — 배율은 1~ZOOM_MAX 로, 옮김은 확대한 덱이 원래 덱 자리를 덮게 가둔다. 바뀌었으면 참.
  function setZoomNow(k, x, y) {
    const w = parseFloat(deck.style.width), h = parseFloat(deck.style.height);
    k = clamp(Number(k) || 1, 1, ZOOM_MAX);
    x = k === 1 ? 0 : clamp(Number(x) || 0, w * (1 - k), 0);
    y = k === 1 ? 0 : clamp(Number(y) || 0, h * (1 - k), 0);
    const z = P.zoom;
    if (z.k === k && z.x === x && z.y === y) return false;
    P.zoom = { k, x, y };
    placeDeck();
    root.classList.toggle("pr-zoom-on", k > 1);
    if (zoomBtn) zoomBtn.textContent = "원래 크기 · " + k.toFixed(1) + "×";
    return true;
  }
  // setZoom 은 발표자 화면의 확대를 바꾼다 — 바뀌면 청중에 알리고(판서 중계의 보기 상태) 레이저·그리는 획을 새 배율로 다시 그린다.
  // 슬라이드 발표의 발표자 화면이 아니면 false(아무것도 하지 않는다).
  function setZoom(k, x, y) {
    if (!presenterOn()) return false;
    // 판서가 포인터를 쥔 동안(획·지우개·레이저 누르기·돋보기)에는 확대·옮김을 바꾸지 않는다 — 덱이 움직이면 멈춰 있는 포인터 아래의 슬라이드 점이 달라져
    // 획이 꺾이고 레이저·돋보기가 포인터에서 어긋난다(리뷰 3회차). 휠·gesture·끌기처럼 이어지는 입력은 여기서 버려지고(이벤트는 부른 쪽이 이미 먹었다),
    // 원래 크기로·호스트의 setZoom 같은 명시적 바꿈은 먼저 그 입력을 끝낸 뒤(endInputs) 온다.
    if (ink && ink.held()) return true;
    if (!setZoomNow(k, x, y)) return true;
    const z = P.zoom;
    // 슬라이드가 화면에서 움직였다 — 레이저 점을 지운다(ink.js moved — 멈춘 포인터에서 벗어난 자리에 남지 않게, 받는 쪽도)
    if (ink) { ink.view("z", z.k > 1 ? [P.idx, r3(z.k), r1(z.x), r1(z.y)] : null); ink.moved(); ink.resize(); }
    if (loupeM) paintLoupe(loupeM);
    return true;
  }
  // resetZoom(원래 크기로 — 단추·0·Esc·장 넘김·호스트)과 호스트의 setZoom(hostZoom)은 진행 중인 집기·옮기기도 끝낸다(dropTouches) — 닿아 있던 손가락의
  // 다음 움직임이 옛 시작 값으로 다시 확대하지 않게(리뷰 1회차). 집기·휠이 부르는 안쪽 길(zoomAbout·panBy)은 setZoom 을 바로 쓴다.
  // 판서가 쥔 입력도 거기까지 끝낸다(endHeld — 리뷰 2회차): 그리던 획·지우개는 확정하고, 한 포인터로 띄운 돋보기는 거둔다 — 돋보기의 초점·반지름은 누를 때의
  // 배율로 잰 값이라 배율이 바뀌면 포인터에서 어긋나고, 획은 바뀐 화면에서 같은 포인터로 이어지지 않는다. 그 포인터의 남은 움직임은 아무것도 하지 않는다.
  // endInputs 는 진행 중인 입력을 모두 끝내는 한 곳이다(리뷰 3회차) — 발표의 집기·옮기기·gesture(dropTouches)와 판서가 쥔 입력(ink.js end: 획·지우개는
  // 확정, 레이저 누르기·돋보기는 거둔다. 레이저 점은 슬라이드가 실제로 움직일 때 지운다 — setZoom·fit 의 ink.moved). 화면의 좌표계나 가림이 바뀌는 진입점이 모두 이것을 부른다:
  //   원래 크기로(resetZoom — 확대 중일 때)·호스트의 setZoom(hostZoom)·맞춤 바뀜(fit — 노트·목차 칸, 창 크기)·화이트보드 열기(whiteboard)·
  //   한눈에 보기·검은 화면(toggleGridNow·setBlack). 장 넘김은 판서가 먼저 끝내고(ink.js slide) resetZoom 으로 온다.
  // 끝낸 입력의 포인터는 놓으므로 그 포인터의 남은 움직임·떼기는 아무것도 하지 않는다 — 새로 눌러야 바뀐 화면에서 다시 시작한다.
  // 이어지는 입력(휠·gesture·끌기·집기)은 반대로 판서가 쥔 동안 확대·옮김을 바꾸지 못한다(setZoom 의 문). 둘을 합치면: 판서가 쥔 입력이 있는 동안
  // 덱은 움직이지 않고, 덱을 움직이는 명시적 동작은 그 입력을 먼저 끝낸다.
  function endInputs() {
    dropTouches();
    if (ink) ink.end();
  }
  function resetZoom() { if (presenterOn() && zoomed()) endInputs(); else if (presenterOn()) dropTouches(); return setZoom(1, 0, 0); }
  function hostZoom(k, x, y) { if (presenterOn()) endInputs(); return setZoom(k, x, y); }
  // stagePos 는 창 좌표를 맞춤 원점 기준 설계 단위(확대 전 좌표계)로, pointAt 은 그 자리에 보이는 슬라이드의 설계 점으로 바꾼다.
  // 덱의 화면 사각형이 아니라 무대 사각형과 맞춤 값으로 잰다 — 덱의 transform 을 바꾸는 중에도 같은 값이다.
  function stagePos(cx, cy) {
    const r = stageBox.getBoundingClientRect(), s = P.scale || 1;
    return { x: (cx - r.left - P.fitX) / s, y: (cy - r.top - P.fitY) / s };
  }
  function pointAt(cx, cy) {
    const p = stagePos(cx, cy), z = P.zoom;
    return { x: (p.x - z.x) / z.k, y: (p.y - z.y) / z.k };
  }
  // zoomAbout 은 설계 점 q(없으면 지금 창 좌표 (cx, cy) 아래의 점)를 (cx, cy) 에 둔 채 배율을 k 로 바꾼다 — 집기의 가운데·휠의 포인터 자리.
  function zoomAbout(cx, cy, k, q) {
    q = q || pointAt(cx, cy);
    k = clamp(k, 1, ZOOM_MAX);
    const p = stagePos(cx, cy);
    return setZoom(k, p.x - q.x * k, p.y - q.y * k);
  }
  function panBy(dx, dy) { const s = P.scale || 1, z = P.zoom; setZoom(z.k, z.x + dx / s, z.y + dy / s); }
  // inkTakes 는 그 포인터가 판서(돋보기 포함) 입력이 되는가다 — 도구가 켜져 있고, 펜만 판서면 펜만(돋보기는 모든 입력 — ink.js refused).
  function inkTakes(e) { const t = ink ? ink.tool() : ""; return !!t && (t === "loupe" || !P.penOnly || e.pointerType === "pen"); }
  const loupeTool = () => !!(ink && ink.tool() === "loupe");
  function setLoupeD(d) { P.loupeD = Math.round(clamp(d, LOUPE_MIN, LOUPE_MAX)); }
  // dropTouches 는 진행 중인 집기·옮기기를 거둔다(창이 초점을 잃었거나 가린 화면으로 들어갔다 — 떼기가 오지 않을 수 있다).
  // 원래 크기로 돌아갈 때(resetZoom)·호스트가 확대를 바꿀 때(hostZoom)·판서 도구가 바뀔 때(ink.js o.toolSet)도 부른다. 닿아 있던 손가락은 세기에서
  // 빼므로 새로 누르기 전에는 집기·옮기기를 다시 시작하지 않고, 진행 중이던 트랙패드 gesture 도 다음 gesturestart 까지 듣지 않는다(gesture0 −1).
  // 지름을 바꾸느라 띄운 돋보기 창은 거둔다. 놓을 때 되돌림(ZOOM_SNAP)은 손가락을 뗀 집기(endPinch)에만 있다.
  function dropTouches() {
    const p = pinch;
    fingers.clear();
    pinch = pan = null;
    if (gesture0) gesture0 = -1;
    if (p && p.mode === "loupe") showLoupe(null);
  }
  function startPinch() {
    const ids = [...fingers.keys()], held = ink ? ink.heldBy() : null;
    if (held) {
      // 판서가 쥔 포인터가 이 두 손가락이 아니면(펜 획 중 닿은 손바닥·손가락) 집기가 아니다 — 획을 끊지 않는다
      if (held.kind !== "touch" || !ids.includes(held.id)) return;
      // 오래 그리던 손가락 획에 닿은 둘째 손가락도 집기가 아니다(손바닥) — 획을 버리지 않는다. 레이저 누르기·돋보기는 남는 것이 없어 늘 거둔다
      const t = ink.tool();
      if (t !== "laser" && t !== "loupe" && performance.now() - held.t > PINCH_JOIN_MS) return;
      ink.abort(); // 첫 손가락이 시작한 획·지우개·레이저 누르기·돋보기를 남기지 않는다
    }
    pan = null;
    const [a, b] = ids.map(id => fingers.get(id)), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    pinch = { ids, d0: Math.hypot(b.x - a.x, b.y - a.y), mode: loupeTool() ? "loupe" : "zoom", k0: P.zoom.k, q: pointAt(mx, my), size0: P.loupeD };
    if (pinch.mode === "loupe") showLoupe(pointAt(mx, my)); // 창 크기를 보면서 바꾼다
  }
  function endPinch() {
    const p = pinch;
    pinch = null;
    if (p.mode === "loupe") showLoupe(null);
    else if (zoomed() && P.zoom.k < ZOOM_SNAP) resetZoom();
  }
  function onZDown(e) {
    if (e.pointerType === "touch" && e.isPrimary) dropTouches(); // 첫 손가락이 새로 닿았다 — 떼기를 놓친 접촉은 버린다
    if (!zoomOK() || !zoomArea(e.target)) return;
    if (e.pointerType === "touch") {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 2 && !pinch) { startPinch(); return; }
      if (fingers.size > 1) return;
    }
    // 확대 중 한 포인터 끌기 = 옮기기(판서 도구가 받는 포인터는 그리기다). 판서가 다른 포인터를 쥔 동안(펜 획 중 닿은 손바닥)에는 옮기지 않는다 —
    // 덱이 움직이면 그리던 획의 다음 점이 바뀐 원점으로 재어져 저장되는 좌표까지 어긋난다(리뷰 1회차)
    if (pan || pinch || !zoomed() || e.button || inkTakes(e) || (ink && ink.held())) return;
    pan = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }
  function onZMove(e) {
    if ((pinch || pan) && !zoomOK()) { dropTouches(); return; }
    const f = fingers.get(e.pointerId);
    if (f) { f.x = e.clientX; f.y = e.clientY; }
    if (pinch) {
      if (!pinch.ids.includes(e.pointerId)) return;
      const [a, b] = pinch.ids.map(id => fingers.get(id)), d = Math.hypot(b.x - a.x, b.y - a.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      // 처음 거리가 너무 가까우면(PINCH_MIN 미만) 비율을 재지 않는다. 처음 거리가 유효하면 지금 거리가 아무리 작아져도 그대로 잰다 — 끝까지 오므린
      // 손가락이 시작 배율로 튀지 않고 하한(1배·최소 지름)에 머문다(리뷰 2회차)
      const ratio = pinch.d0 >= PINCH_MIN ? d / pinch.d0 : 1;
      if (pinch.mode === "loupe") { setLoupeD(pinch.size0 * ratio); showLoupe(pointAt(mx, my)); }
      else zoomAbout(mx, my, pinch.k0 * ratio, pinch.q);
      return;
    }
    if (pan && e.pointerId === pan.id) {
      if (e.pointerType === "mouse" && !(e.buttons & 1)) { pan = null; return; } // 창 밖에서 놓아 떼기를 놓쳤다
      panBy(e.clientX - pan.x, e.clientY - pan.y);
      pan.x = e.clientX;
      pan.y = e.clientY;
    }
  }
  function onZUp(e) {
    fingers.delete(e.pointerId);
    if (pinch && pinch.ids.includes(e.pointerId)) endPinch(); // 한 손가락을 떼면 집기는 끝난다 — 남은 손가락은 새로 눌러야 옮긴다
    if (pan && pan.id === e.pointerId) pan = null;
  }
  // onZTouch 는 무대 위 터치의 기본 동작(웹뷰의 굴리기·집어 확대)을 취소한다 — 두 손가락이 닿았거나 확대 중일 때만(그 밖의 한 손가락 누르기는 지금처럼 호환 mousedown 이 간다).
  function onZTouch(e) {
    if (!e.cancelable || !zoomOK() || !zoomArea(e.target)) return;
    if ((e.touches ? e.touches.length : 0) >= 2 || pinch || zoomed()) e.preventDefault();
  }
  // onZWheel: Ctrl+휠(트랙패드 집기도 이 꼴로 온다) = 포인터 자리에서 확대·축소(돋보기 도구가 켜져 있으면 창 지름), 확대 중 휠 = 옮기기.
  function onZWheel(e) {
    if (!zoomOK() || !wheelArea(e.target)) return;
    // 처리한 휠은 창까지 올려 보내지 않는다 — 창에서 Ctrl+휠로 뒤 문서의 배율을 바꾸는 호스트가 같은 휠을 한 번 더 쓰지 않게(리뷰 1회차)
    if (e.ctrlKey) {
      e.preventDefault(); // 브라우저의 페이지 확대는 쓰지 않는다
      e.stopPropagation();
      const f = Math.exp(-(Number(e.deltaY) || 0) * WHEEL_ZOOM);
      if (loupeTool()) { setLoupeD(P.loupeD * f); if (P.loupe) showLoupe(P.loupe); }
      else zoomAbout(e.clientX, e.clientY, P.zoom.k * f);
    } else if (zoomed()) {
      e.preventDefault();
      e.stopPropagation();
      panBy(-(Number(e.deltaX) || 0), -(Number(e.deltaY) || 0));
    }
  }
  // onZGesture: WebKit 의 트랙패드 집기(gesturestart·gesturechange·gestureend — e.scale 은 시작 대비 비율). 터치 집기 중(손가락이 닿아 있다)에는 포인터 이벤트가 한다.
  function onZGesture(e) {
    if (!zoomOK() || !wheelArea(e.target)) return;
    if (e.preventDefault) e.preventDefault(); // 웹뷰의 페이지 확대는 쓰지 않는다
    if (e.stopPropagation) e.stopPropagation(); // 창의 호스트 처리기로 올려 보내지 않는다(휠과 같다)
    if (fingers.size) return;
    if (e.type === "gestureend") { const live = gesture0 > 0; gesture0 = 0; if (live && zoomed() && P.zoom.k < ZOOM_SNAP) resetZoom(); return; }
    const lens = loupeTool(), scale = Number(e.scale) || 1;
    if (e.type === "gesturestart") gesture0 = lens ? P.loupeD : P.zoom.k;
    if (!(gesture0 > 0)) return; // 시작을 받지 못했거나 도중에 거둔(dropTouches) gesture — 다음 gesturestart 까지 듣지 않는다
    if (lens) { setLoupeD(gesture0 * scale); if (P.loupe) showLoupe(P.loupe); }
    else zoomAbout(e.clientX, e.clientY, gesture0 * scale);
  }
  // armZoom 은 확대 입력을 건다(슬라이드 발표의 발표자 화면 — start). 포인터는 root 의 붙잡기 단계다 — 판서(ink.js — root 거품 단계)·호스트의 밀기 판정보다
  // 먼저 보고, 판서가 포인터를 root 에 붙잡아도(setPointerCapture) 그 움직임이 온다. 기본 동작을 취소하는 리스너(터치·휠·gesture — passive 가 아니다)는
  // 무대(.pr-stage)에만 건다 — 노트·목차 칸의 굴리기는 이 리스너를 거치지 않는다.
  function armZoom() {
    for (const [t, f] of [["pointerdown", onZDown], ["pointermove", onZMove], ["pointerup", onZUp], ["pointercancel", onZUp]]) root.addEventListener(t, f, true);
    for (const t of ["touchstart", "touchmove"]) stageBox.addEventListener(t, onZTouch, { capture: true, passive: false });
    stageBox.addEventListener("wheel", onZWheel, { passive: false });
    for (const t of ["gesturestart", "gesturechange", "gestureend"]) stageBox.addEventListener(t, onZGesture);
    // 확대 중 그림에서 시작한 마우스 끌기는 덱 옮기기다 — 브라우저의 그림 끌기(dragstart)가 시작되면 포인터 움직임이 끊기므로 취소한다(리뷰 2회차)
    stageBox.addEventListener("dragstart", e => { if (zoomOK() && (zoomed() || pan)) e.preventDefault(); });
    window.addEventListener("blur", dropTouches);
  }
  // buildZoomBtn 은 「원래 크기」 단추다 — 확대 중에만 보인다(present.css #present.pr-zoom-on). 누르기는 넘김·판서·확대 입력이 아니다(노트 표지 점과 같다).
  function buildZoomBtn() {
    zoomBtn = root.appendChild(el("button", "pr-zoom-reset", "원래 크기"));
    zoomBtn.type = "button";
    zoomBtn.title = "원래 크기로(0·Esc)";
    zoomBtn.addEventListener("pointerdown", ev => ev.stopPropagation());
    zoomBtn.addEventListener("mousedown", ev => ev.preventDefault()); // 누르기로 포커스를 받지 않는다(넘기려는 Space·Enter 가 단추로 가지 않게)
    zoomBtn.addEventListener("click", ev => { ev.stopPropagation(); resetZoom(); if (zoomBtn && zoomBtn.blur) zoomBtn.blur(); });
  }
  // showLoupe 는 발표자 화면의 돋보기다 — p 는 초점(설계 px — ink.js 돋보기 도구의 누른 자리, 집기 중이면 두 손가락 가운데), 없으면 거둔다.
  // 그리고(paintLoupe) 청중에 알린다(판서 중계의 보기 상태). 반지름은 화면 지름(P.loupeD)을 보이는 배율로 나눈 설계 px 다 — 청중은 제 배율로 되곱한다.
  // loupeFlick 은 돋보기 누르기의 빠른 좌·우 밀기다(ink.js flicked — 돋보기는 이미 거둬 청중에도 돋보기 없음이 갔다): 1 이면 다음, -1 이면 이전.
  function loupeFlick(dir) {
    if (!P.on || P.board) return;
    if (dir > 0) next(); else if (dir < 0) prev();
  }
  function showLoupe(p) {
    if (!deck || !presenterOn()) return;
    const w = parseFloat(deck.style.width), h = parseFloat(deck.style.height);
    P.loupe = p ? { x: clamp(p.x, 0, w), y: clamp(p.y, 0, h) } : null;
    loupeM = P.loupe ? { i: P.idx, x: P.loupe.x, y: P.loupe.y, r: P.loupeD / 2 / effScale(), k: LOUPE_MAG } : null;
    paintLoupe(loupeM);
    if (ink) ink.view("m", loupeM ? [loupeM.i, r1(loupeM.x), r1(loupeM.y), r1(loupeM.r), loupeM.k] : null);
  }
  // loupeClone 은 돋보기 안에 넣을 지금 장의 사본이다 — 지금 보이는 모습 그대로(단계 숨김 표지·끝난 판서 층은 남긴다). 전환 클래스·그리는 중인 획과 레이저의
  // canvas(복제하면 빈 그림이다)·입력 부품은 뗀다.
  // 미디어(재생 중인 YouTube 플레이어 .yt-play, iframe·video·audio·object·embed)와 script 는 사본에 만들지도 않는다(LOUPE_MEDIA — 리뷰 1회차):
  // 통째로 복제한 뒤 떼면 그사이 같은 주소의 틀·소리가 한 번 더 생길 수 있다. 그런 요소가 있는 장은 요소마다 얕게 복제하며 건너뛴다(copyStill):
  //   · .yt-play(호스트가 대표 그림 a.yt 를 숨기고 그 뒤에 둔 플레이어 상자) → 넣지 않고, 바로 앞 a.yt 의 숨김(hidden)을 풀어 대표 그림을 보인다.
  //   · video 에 poster 가 있으면 그 그림(img), 그 밖의 미디어는 같은 크기의 빈 자리표시자(.pr-loupe-media). script 는 넣지 않는다.
  const LOUPE_MEDIA = ".yt-play, iframe, video, audio, object, embed, script";
  function stillOf(n) {
    const tag = String(n.tagName).toLowerCase(), poster = tag === "video" && n.getAttribute("poster");
    const x = el(poster ? "img" : "span", "pr-loupe-media");
    if (poster) x.setAttribute("src", poster);
    // 원본의 단계 표지와 숨김을 옮긴다 — 미디어 자신이 차례로 나타낼 대상이면 사본에서도 아직 숨은 단계로 숨는다(리뷰 2회차 — 다음 단계의 포스터를 먼저 보이지 않게)
    if (n.dataset && n.dataset.step !== undefined) x.dataset.step = n.dataset.step;
    for (const c of ["pr-pending", "pr-shown"]) if (n.classList.contains(c)) x.classList.add(c);
    if (n.getAttribute("hidden") != null) { x.setAttribute("hidden", ""); x.hidden = true; }
    if (n.offsetWidth > 0) x.style.width = n.offsetWidth + "px";
    if (n.offsetHeight > 0) x.style.height = n.offsetHeight + "px";
    return x;
  }
  function copyStill(n) {
    const c = n.cloneNode(false);
    let last = null;
    for (const k of n.childNodes || n.children) {
      if (k.nodeType !== undefined && k.nodeType !== 1) { c.appendChild(k.cloneNode(true)); continue; } // 글자 등
      if (!k.matches(LOUPE_MEDIA)) { last = c.appendChild(copyStill(k)); continue; }
      if (k.matches(".yt-play")) { if (last && last.matches("a.yt")) { last.removeAttribute("hidden"); last.hidden = false; } continue; }
      if (String(k.tagName).toLowerCase() !== "script") last = c.appendChild(stillOf(k));
    }
    return c;
  }
  function loupeClone(i) {
    const pg = P.slides[i], c = pg.querySelector(LOUPE_MEDIA) ? copyStill(pg) : pg.cloneNode(true);
    c.classList.remove("pr-out", "pr-in", "pr-back");
    c.classList.add("pr-cur");
    for (const x of c.querySelectorAll(".ink-live, .ink-laser-page, .itda-section-ask, .itda-codecopy, .itda-codedraft")) x.remove();
    for (const x of c.querySelectorAll(".chart-play, .chart-wait")) x.classList.remove("chart-play", "chart-wait");
    for (const x of c.querySelectorAll("[id]")) x.removeAttribute("id");
    for (const x of c.querySelectorAll(FOCUSABLE)) x.setAttribute("tabindex", "-1");
    return c;
  }
  // paintLoupe 는 돋보기 창을 m = {i, x, y, r, k}(장·초점 설계 px·반지름 설계 px·배율)대로 그린다(발표자·청중 공통) — 없거나 지금 장의 것이 아니면 거둔다.
  // 창은 둥근 자르기 상자(.pr-loupe)이고 그 안 덱(.pr-loupe-deck — 덱과 같은 쪽 크기·그림·표 번호 시작값)에 장 사본을 보이는 배율 × k 로 놓아 초점이 창 가운데에 오게 한다.
  // 창 가운데는 초점(누른 자리)보다 반지름 × LOUPE_LIFT 위다 — 누른 자리는 창 안, 가운데 조금 아래에 온다(손가락은 창 아래쪽 일부를 가린다).
  function paintLoupe(m) {
    if (!m || m.i !== P.idx || !P.slides[m.i] || !root) {
      if (loupeEl) { loupeEl.remove(); loupeDeck.textContent = ""; }
      loupeAt = -1;
      return;
    }
    const w = parseFloat(deck.style.width), h = parseFloat(deck.style.height);
    if (!loupeEl) {
      loupeEl = el("div", "pr-loupe");
      loupeEl.setAttribute("aria-hidden", "true");
      loupeEl.setAttribute("inert", "");
      loupeEl.inert = true;
      loupeDeck = loupeEl.appendChild(el("div", "pr-loupe-deck pages slides " + (deck.classList.contains("r43") ? "r43" : "r169")));
      loupeDeck.style.setProperty("--page-w", w + "px");
      loupeDeck.style.setProperty("--page-h", h + "px");
      loupeDeck.style.width = w + "px";
      loupeDeck.style.height = h + "px";
    }
    if (loupeAt !== m.i || !loupeEl.parentNode) {
      loupeDeck.textContent = "";
      loupeDeck.style.setProperty("counter-reset", countersBefore(m.i)); // 그림·표 번호가 덱과 같게(다음 장 미리보기와 같은 규칙)
      loupeDeck.appendChild(loupeClone(m.i));
      loupeAt = m.i;
      root.appendChild(loupeEl);
    }
    // 창은 늘 화면 안에 다 들어온다(뿌리는 넘치는 것을 자른다): 반지름은 화면의 짧은 변의 반을 넘지 않고, 창 자리(cx, cy)만 화면 안으로 당긴다.
    // 창 안 덱은 창 자리와 상관없이 초점을 창 가운데에 둔다 — 화면 끝에서 당겨도 창 가운데의 내용은 누른 자리다. 그때 누른 자리는 창 가운데에서
    // 더 벗어난다(위 끝: 더 아래·가운데보다 위일 수도, 아래 끝: 가운데 가까이·더 위, 좌우 끝: 옆). 누른 자리가 창 밖으로 나갈 수도 있다(화면 모서리 가까이)
    const s = effScale(), z = P.zoom, S = s * m.k, W = root.clientWidth, H = root.clientHeight, R = Math.min(m.r * s, W / 2, H / 2);
    const base = root.getBoundingClientRect(), st = stageBox.getBoundingClientRect();
    const fx = st.left - base.left + P.fitX + (m.x * z.k + z.x) * P.scale, fy = st.top - base.top + P.fitY + (m.y * z.k + z.y) * P.scale;
    const cx = clamp(fx, R, W - R), cy = clamp(fy - LOUPE_LIFT * R, R, H - R);
    loupeEl.style.width = loupeEl.style.height = r1(2 * R) + "px";
    loupeEl.style.left = r1(cx - R) + "px";
    loupeEl.style.top = r1(cy - R) + "px";
    loupeDeck.style.transform = "translate(" + r1(R - m.x * S) + "px," + r1(R - m.y * S) + "px) scale(" + S + ")";
  }
  // syncAud 는 청중 열기의 확대·돋보기를 받은 보기 상태(ink.js view 의 zoom()·loupe())에 맞춘다 — 받은 값이 지금 장의 것일 때만 그린다.
  // 받을 때(mount 의 view)와 장·검은 화면이 바뀔 때 부른다 — 장 넘김(show)과 보기 상태(판서 중계)는 다른 길로 오므로 어느 쪽이 먼저 와도 같은 화면이 된다.
  function syncAud() {
    if (!inkMounted || !P.on || !P.audience) return;
    const z = inkView.zoom(), zz = z && z.i === P.idx ? z : null;
    if (setZoomNow(zz ? zz.k : 1, zz ? zz.x : 0, zz ? zz.y : 0)) inkView.resize();
    const m = inkView.loupe();
    loupeM = m && m.i === P.idx && !P.black ? m : null;
    paintLoupe(loupeM);
  }
  // audPainted 는 청중 열기에서 받은 판서의 SVG 층을 그린 뒤(ink.js view 의 painted — 그린 장 번호들) 부른다. 떠 있는 돋보기의 장이면 사본을 다시 만든다 —
  // 판서를 그리기 전에 만든 사본에는 그 획이 없다(늦게 붙은 청중의 reset 묶음, 돋보기가 떠 있는 동안 온 획·지우기 — 리뷰 1회차).
  function audPainted(pages) {
    if (!loupeM || !pages.has(loupeM.i)) return;
    loupeAt = -1;
    paintLoupe(loupeM);
  }

  function tick() {
    const t = Math.floor((Date.now() - P.started) / 1000);
    const mm = String(Math.floor(t / 60)).padStart(2, "0"), ss = String(t % 60).padStart(2, "0");
    timeEl.textContent = (t >= 3600 ? Math.floor(t / 3600) + ":" : "") + mm + ":" + ss;
    if (clockEl && P.clock) clockEl.textContent = clockText(new Date());
  }
  // clockText 는 현재 시각 글(HH:mm, 24시간 — 머리 주석 「발표자 보조」)이다.
  function clockText(d) { return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); }

  // ---- 다음 장 미리보기(머리 주석 「발표자 보조」). 칸은 노트 칸 안(머리 아래)에 늘 만들고, 보이기는 pr-next-on(present.css)이다.
  // 상자는 한눈에 보기 썸네일(.pr-thumb)과 같은 규칙으로 사본을 그린다 — 덱 밖이라 쪽 크기 변수를 상자에 건다(한눈에 보기 칸과 같다).
  // 사본에서 떼는 것: 판서 층(발표자의 판서를 미리보기에 넣지 않는다)·섹션 묻기 단추·코드 복사·터미널에 입력 단추(입력 부품)
  const NEXT_DROP = ".ink-hl, .ink-pen, .ink-live, .ink-laser-page, .ink-preview, .itda-section-ask, .itda-codecopy, .itda-codedraft";
  // 장을 넘어 이어지는 CSS 카운터 — 이름과 그 카운터를 올리는 요소의 선택자. base.css 의 증가 규칙과 정확히 같은 선택자다:
  //   fig ← `.page-body figcaption::before { counter-increment: fig }`(base.css 388 부근), tbl ← `.page-body caption::before { counter-increment: tbl }`(678 부근).
  //   둘의 시작은 `.pages { counter-reset: fig tbl }`(384 부근 — 덱 .pr-deck.pages 가 이것을 받는다). base.css 의 다른 카운터(list-item)는 목록마다 새로
  //   세므로 장을 넘지 않는다. base.css 에 장을 넘는 카운터를 더하면 여기에도 더한다(present_test.go TestPresentCountersCSS 가 묶는다).
  // 사본만 따로 두면 앞 장의 캡션 수를 잃어 「그림 1.」 부터 다시 센다 — 미리보기 상자에 독립 범위를 두고 다음 장 앞까지의 수로 시작한다(paintNext).
  const NEXT_COUNTERS = [["fig", ".page-body figcaption"], ["tbl", ".page-body caption"]];
  // 「카운터를 올리는 캡션」 = 증가 선택자에 맞고 브라우저가 실제로 배치한 것(getClientRects 가 하나 이상)이다. CSS 숨김 규칙을 여기서 흉내 내지 않는다:
  //   덱의 장은 visibility: hidden 으로 숨는다(present.css 28 부근 `.pr-deck .page { … visibility: hidden }`) — 배치는 살아 있어 지금 장이 아닌 장·아직
  //   나타나지 않은 단계(visibility hidden)의 캡션은 상자가 있고 카운터도 오른다. 자신이나 조상이 display: none 인 캡션(예: 결재란 캡션 — base.css)은
  //   상자도 ::before 도 없어 카운터가 오르지 않고 여기서도 빠진다. 판정은 브라우저 몫이라 개별 예외를 적지 않는다.
  //   getClientRects 가 없는 환경(시험의 가짜 DOM)은 선택자에 맞는 것을 모두 센다 — 실제 판정은 호스트 앱의 WebKit 시험이 본다.
  const laidOut = x => typeof x.getClientRects !== "function" || x.getClientRects().length > 0;
  // capCache[i] 는 장 i 의 카운터별 수다 — 발표마다 새로(start). 발표 동안 덱은 바뀌지 않는다(문서 갱신은 새 발표의 새 덱이다)
  let capCache = [];
  function capsOf(i) {
    if (!capCache[i]) capCache[i] = NEXT_COUNTERS.map(([, sel]) => { let k = 0; for (const x of P.slides[i].querySelectorAll(sel)) if (laidOut(x)) k++; return k; });
    return capCache[i];
  }
  // countersBefore 는 덱에서 장 n 앞(0~n−1 장)까지 각 카운터를 올리는 캡션 수로 만든 counter-reset 글이다(예: "fig 3 tbl 1").
  function countersBefore(n) {
    const sum = NEXT_COUNTERS.map(() => 0);
    for (let i = 0; i < n; i++) capsOf(i).forEach((k, j) => { sum[j] += k; });
    return NEXT_COUNTERS.map(([name], j) => name + " " + sum[j]).join(" ");
  }
  function buildNext(notes, w, h) {
    nextEl = notes.appendChild(el("div", "pr-next"));
    nextEl.setAttribute("aria-hidden", "true"); // 읽어 주지 않는다 — 미리 보는 그림이다
    nextEl.setAttribute("inert", "");
    nextEl.inert = true;
    nextEl.appendChild(el("div", "pr-next-label", "다음"));
    nextBox = nextEl.appendChild(el("div", "pr-thumb pr-next-box"));
    nextBox.style.setProperty("--page-w", w + "px");
    nextBox.style.setProperty("--page-h", h + "px");
  }
  // paintNext 는 미리보기를 지금 장의 다음 장으로 맞춘다 — 담은 장과 같으면 아무것도 하지 않는다(단계 넘김·같은 장). 꺼져 있으면 비운다.
  // 넘김(goNow) 안에서 곧바로(동기) 부르므로 연달아 넘겨도 마지막 장의 다음 장이 남는다.
  function paintNext() {
    if (!nextBox) return;
    if (!P.nextPreview) { if (nextAt !== -2) { nextBox.textContent = ""; nextAt = -2; } return; }
    const n = nextIndex();
    if (n === nextAt) return;
    nextAt = n;
    nextBox.textContent = "";
    nextBox.classList.toggle("pr-next-end", n < 0);
    if (n < 0) { nextBox.appendChild(el("span", "pr-next-end-t", "끝")); fitNext(); return; }
    const c = P.slides[n].cloneNode(true);
    c.classList.remove("pr-cur", "pr-out", "pr-in", "pr-back");
    c.classList.add("pr-static");
    for (const x of c.querySelectorAll(NEXT_DROP)) x.remove();
    for (const x of c.querySelectorAll(".pr-pending, .pr-shown, .chart-play, .chart-wait")) x.classList.remove("pr-pending", "pr-shown", "chart-play", "chart-wait");
    for (const x of c.querySelectorAll("[id]")) x.removeAttribute("id"); // 덱 사본에서 이미 지웠지만 뒤에 붙은 것이 있어도 겹치지 않게
    for (const x of c.querySelectorAll(FOCUSABLE)) x.setAttribute("tabindex", "-1");
    // 그림·표 번호: 상자가 새 카운터 범위다(덱·원문 카운터는 건드리지 않는다) — 사본의 첫 캡션이 덱의 같은 캡션과 같은 번호가 되게 앞 장까지의 수로 시작한다
    nextBox.style.setProperty("counter-reset", countersBefore(n));
    nextBox.appendChild(c);
    fitNext();
  }
  // fitNext 는 미리보기 상자를 노트 칸 너비에 맞춘다(높이는 쪽 비율, 사본은 같은 배율로 줄인다). 칸이 숨어 너비가 0 이면 다음에 보일 때(relayout) 맞춘다.
  function fitNext() {
    if (!nextBox || !P.nextPreview || !P.showNotes || !deck) return;
    const bw = nextBox.clientWidth;
    if (!bw) return;
    const w = parseFloat(deck.style.width), h = parseFloat(deck.style.height), s = bw / w;
    nextBox.style.height = Math.round(h * s) + "px";
    const c = nextBox.firstElementChild;
    if (c && c.classList.contains("page")) c.style.transform = "scale(" + s + ")";
  }

  // wake 는 마우스·HUD 를 보이고 2초 뒤 숨긴다. 판서 도구가 켜진 동안은 숨기지 않는다.
  function wake() {
    root.classList.remove("pr-idle");
    clearTimeout(idleT);
    if (ink && ink.tool()) return;
    idleT = setTimeout(() => root.classList.add("pr-idle"), 2000);
  }

  // showSteps 는 슬라이드 i 의 단계를 step 까지 보인다(움직임 없이 바로 — present.css). animate 면 새로 보이는 것 안의 차트가 움직인다.
  function showSteps(i, step, animate) {
    const pg = P.slides[i];
    for (const x of pg.querySelectorAll("[data-step]")) {
      const on = Number(x.dataset.step) <= step;
      const was = x.classList.contains("pr-shown");
      x.classList.toggle("pr-shown", on);
      x.classList.toggle("pr-pending", !on);
      if (on && !was && animate) for (const f of (x.matches("figure.chart") ? [x] : x.querySelectorAll("figure.chart"))) playChart(f);
    }
  }

  function playChart(f) {
    if (reduce()) return;
    f.classList.remove("chart-play", "chart-wait");
    void f.offsetWidth;
    f.classList.add("chart-play");
    setTimeout(() => f.classList.remove("chart-play"), 2400);
  }

  // go 는 슬라이드 i 를 step 단계까지 보인다. dir 은 넘기는 방향(1 다음, -1 이전) — 앞으로 갈 때만 차트가 움직인다.
  // 슬라이드 안 블록은 움직이지 않는다 — 확대(transform scale)된 덱에서 움직이는 블록은 WebKit 이 흐리게 그렸다가 끝난 뒤 다시 그려,
  // 넘길 때마다 1~2초 일그러져 보였다. 그래서 블록 떠오름을 뺐고 전환 기본도 none 이다.
  // 상태 알림(onState)은 다 바꾼 뒤 한 번이다(batch — 안의 크게 보기 닫기는 따로 알리지 않는다).
  function go(i, step, dir) { batch(() => goNow(i, step, dir)); }
  const outTimer = new WeakMap(); // 장 → 나가는 장 정리 타이머(goNow)
  function dropOut(s) { const t = outTimer.get(s); if (t !== undefined) { clearTimeout(t); outTimer.delete(s); } }
  // settleTransition 은 진행 중인 장 넘김 전환을 곧바로 끝낸다(itda-doc#105) — 판서 입력(ink.js onDown)이 좌표를 재기 전에 부른다.
  // 판서 좌표(ink.js toDesign)는 멈춘 덱 기준이라, 움직이는 장(pr-in·pr-out 의 transform) 위 획은 펜 끝에서 어긋난다. 그래서 지금 장은
  // pr-in·pr-back 을 떼어 제자리에 두고, 나가는 장은 pr-out·pr-back 을 떼어 숨기며 그 정리 타이머도 지운다 — 보이는 장은 지금 장 하나다.
  function settleTransition() {
    const cur = P.slides[P.idx];
    for (const s of P.slides) {
      if (s === cur) s.classList.remove("pr-in", "pr-back");
      else s.classList.remove("pr-out", "pr-back");
      dropOut(s);
    }
  }
  function goNow(i, step, dir) {
    const t0 = performance.now();
    closeLightbox(); // 슬라이드·단계가 바뀌면 라이트박스는 남지 않는다
    const prev = P.slides[P.idx];
    const next = P.slides[i];
    const same = prev === next && P.entered;
    P.idx = i;
    P.step = step;
    if (ink) ink.slide(i);
    if (inkMounted) inkView.wake(); // 레이저는 지금 장일 때만 보인다
    // 장이 바뀌면 원래 크기로 돌아간다(머리 주석 「집어 확대·돋보기」 — 단계만 바뀌면 그대로). 떠 있는 돋보기의 사본은 옛 모습이라 버린다(아래에서 다시 그린다).
    // 청중 열기는 받은 보기 상태를 새 장에 맞춘다(syncAud)
    if (!same && !P.audience) { dropTouches(); resetZoom(); }
    loupeAt = -1;
    if (!same) {
      // 빠른 연달아 넘김: 넘길 때마다 지금(next)·바로 앞(prev) 밖의 장은 곧바로 숨긴다 — 보이는 장은 늘 둘 이하다.
      // 나가는 장 정리 타이머는 장마다 하나 — 앞 넘김에서 건 것이 남아 있다가 다시 나가는 그 장의 움직임을 중간에 끊지 않게 새로 걸 때 지운다
      for (const s of P.slides) if (s !== next && s !== prev) { s.classList.remove("pr-cur", "pr-out", "pr-in", "pr-back"); dropOut(s); }
      if (prev && prev !== next) {
        prev.classList.remove("pr-cur", "pr-in");
        prev.classList.add("pr-out");
        prev.classList.toggle("pr-back", dir < 0);
        dropOut(prev);
        outTimer.set(prev, setTimeout(() => { outTimer.delete(prev); if (P.slides[P.idx] !== prev) prev.classList.remove("pr-out", "pr-back"); rehover(); }, OUT_MS));
      }
      dropOut(next);
      next.classList.remove("pr-out", "pr-in", "pr-back");
      void next.offsetWidth;
      next.classList.add("pr-cur", "pr-in");
      next.classList.toggle("pr-back", dir < 0);
      const forward = dir > 0 && !reduce();
      showSteps(i, step, false);
      for (const f of next.querySelectorAll("figure.chart")) {
        const hidden = f.closest(".pr-pending");
        if (forward && !hidden) playChart(f); else f.classList.remove("chart-play", "chart-wait");
      }
      P.entered = 1;
    } else {
      showSteps(i, step, dir > 0);
    }
    // 청중 열기에는 아래 줄·노트 칸이 없다(startAudience)
    if (numEl) numEl.textContent = (i + 1) + " / " + P.slides.length;
    if (barEl) barEl.style.width = ((i + (stepsOf(i) ? step / (stepsOf(i) + 1) : 0) + 1) / P.slides.length * 100).toFixed(2) + "%";
    if (notesBody) {
      notesBody.innerHTML = P.notes[i] || ""; // mdoc 이 만든 HTML(스크립트 없음, CSP 가 2차로 막는다)
      if (!P.notes[i]) notesBody.appendChild(el("p", "pr-none", "이 슬라이드에는 노트가 없습니다."));
      // 노트 칸을 매 슬라이드 다시 만들므로 복사 단추도 매번 다시 붙인다(ItdaCodeCopy 가 있을 때) — 노트 코드의 조각 범위는 이 칸 안
      if (window.ItdaCodeCopy) window.ItdaCodeCopy.arm(notesBody);
    }
    if (P.audience) syncAud(); else if (loupeM) paintLoupe(loupeM); // 돋보기 사본을 새 장·새 단계의 모습으로
    paintNext(); // 다음 장 미리보기(머리 주석 「발표자 보조」) — 다음 장이 바뀔 때만 사본을 바꾼다
    paintHint(); // 노트 표지 점 — 새 장의 노트 여부를 따른다
    layoutCard(); // 카드 높이가 노트를 따라 바뀐다(ResizeObserver 가 없는 웹뷰에서도 화면 안에 가둔다)
    // 키 → 화면 전환(DOM·클래스)까지, 그리고 다음 슬라이드가 그려지기까지(다음 그리기 두 번 뒤 — 창이 가려지면 그리기가 미뤄져 재지 않는다)
    P.switchMs.push(Math.round((performance.now() - t0) * 10) / 10);
    if (P.switchMs.length > 50) P.switchMs.shift();
    requestAnimationFrame(() => requestAnimationFrame(() => { P.latency.push(Math.round(performance.now() - t0)); if (P.latency.length > 50) P.latency.shift(); }));
    if (P.grid) markGrid();
    markToc();
    // 마우스를 그대로 둔 채 바뀐 장·단계의 표시를 다시 잰다 — 들어오는 장이 움직이는 전환은 그 움직임이 거의 끝난 때(나가는 장 정리 — 위 OUT_MS 타이머)에 한 번 더 잰다
    rehover();
    if (onSlide && i !== sentIdx) { sentIdx = i; onSlide(i, P.slides.length); }
  }

  function next() {
    if (P.step < stepsOf(P.idx)) go(P.idx, P.step + 1, 1);
    else if (P.idx < P.slides.length - 1) go(P.idx + 1, 0, 1);
  }
  function prev() {
    if (P.step > 0) go(P.idx, P.step - 1, -1);
    else if (P.idx > 0) go(P.idx - 1, stepsOf(P.idx - 1), -1);
  }
  function jump(i) { if (i >= 0 && i < P.slides.length && i !== P.idx) go(i, i > P.idx ? 0 : stepsOf(i), i > P.idx ? 1 : -1); }

  // show 는 보이는 상태를 덮어쓴다(멱등 — 머리 주석 「두 화면 발표」). 청중 화면이 발표자 화면을 따라갈 때 부른다.
  function show(s) {
    if (!P.on || P.board || !s || !P.slides.length) return;
    const n = P.slides.length;
    const num = v => (v === undefined || v === null || v === "" || !isFinite(Number(v))) ? null : Math.trunc(Number(v));
    const ri = num(s.i), i = ri === null ? P.idx : Math.max(0, Math.min(ri, n - 1));
    const rs = num(s.step), step = Math.max(0, Math.min(rs === null ? (i === P.idx ? P.step : 0) : rs, stepsOf(i)));
    const black = s.black === undefined || s.black === null ? P.black : !!s.black;
    batch(() => {
      if (i !== P.idx) go(i, step, i > P.idx ? 1 : -1);
      else if (step !== P.step) go(i, step, step > P.step ? 1 : -1);
      if (black !== P.black) setBlack(black);
    });
  }

  // ---- 한눈에 보기: 슬라이드 사본을 작게. 누르거나 화살표+Enter 로 간다.
  let gridSel = 0;
  // 청중 열기에는 한눈에 보기 칸이 없다 — 켜지 않는다. 상태 알림은 다 바꾼 뒤 한 번이다(batch).
  function toggleGrid(on) { if (!gridEl) return; batch(() => toggleGridNow(on)); }
  function toggleGridNow(on) {
    P.grid = on === undefined ? !P.grid : on;
    root.classList.toggle("pr-grid-on", P.grid);
    if (P.grid) closeLightbox();
    syncOverlay();
    paintHint();
    if (P.grid && ink) ink.pause(); // 그리던 획을 확정한 뒤 복제한다
    if (P.grid) endInputs(); // 진행 중인 집기·옮기기도 끝낸다(확대 상태는 그대로 — 돌아오면 그 모습이다)
    if (!P.grid) { gridEl.textContent = ""; return; }
    gridSel = P.idx;
    gridEl.textContent = "";
    const w = parseFloat(deck.style.width), h = parseFloat(deck.style.height);
    const cols = P.slides.length > 20 ? 6 : P.slides.length > 9 ? 5 : 4;
    const tw = Math.floor((root.clientWidth - 48 - (cols - 1) * 16) / cols);
    const s = tw / w;
    gridEl.style.setProperty("--cols", String(cols));
    P.slides.forEach((pg, i) => {
      const cell = el("button", "pr-cell");
      cell.type = "button";
      cell.dataset.i = String(i);
      const box = el("div", "pr-thumb");
      box.style.width = tw + "px";
      box.style.height = Math.round(h * s) + "px";
      const c = pg.cloneNode(true);
      c.classList.remove("pr-cur", "pr-out", "pr-in", "pr-back");
      c.classList.add("pr-static");
      for (const x of c.querySelectorAll(".pr-pending")) x.classList.remove("pr-pending");
      c.style.transform = "scale(" + s + ")";
      box.appendChild(c);
      cell.appendChild(box);
      cell.appendChild(el("span", "pr-cell-n", String(i + 1)));
      if (hasNote(i)) { const d = cell.appendChild(el("span", "pr-cell-note")); d.title = "노트 있음"; }
      cell.addEventListener("click", ev => { ev.stopPropagation(); toggleGrid(false); jump(i); });
      gridEl.appendChild(cell);
    });
    markGrid();
  }
  function markGrid() {
    for (const c of gridEl.children) c.classList.toggle("on", Number(c.dataset.i) === gridSel);
    const c = gridEl.children[gridSel];
    if (c && c.scrollIntoView) c.scrollIntoView({ block: "nearest" });
  }

  // ---- 노트 칸 너비·글자 크기·떠 있는 카드
  function setNoteW(pct) {
    P.noteW = Math.min(NOTE_W_MAX, Math.max(NOTE_W_MIN, pct));
    relayout();
  }
  // cardRight 는 노트 오른쪽 끝(창 왼쪽에서 px)이다 — 도킹이면 창 오른쪽 끝, 카드면 지금 카드의 오른쪽 끝.
  function cardRight() {
    const W = root.clientWidth;
    if (P.noteDock || !P.card) return P.noteDock ? W : W - CARD_M;
    return P.card.x + notesEl.offsetWidth;
  }
  // resizeNote 는 너비를 pct 로 바꾸되 오른쪽 끝(right)을 그대로 둔다 — 카드를 옮긴 뒤에도 경계 끌기가 왼쪽 경계만 움직이게.
  function resizeNote(pct, right) {
    setNoteW(pct);
    if (P.card) { P.card.x = right - notesEl.offsetWidth; layoutCard(); }
  }
  // layoutCard 는 떠 있는 카드를 화면 안에 가두고(끌어 옮긴 자리·기본 자리) 그 자리·높이를 뿌리의 --pr-card-x·y·h 로 건다 — present.css 가
  // 카드와 경계(grip)를 거기에 둔다. 도킹이거나 노트를 접었으면 아무것도 하지 않는다.
  // 사람이 옮기지 않은 카드(기본 자리)는 보이는 판서 막대 아래에서 시작하고(cardTop), 높이 상한(--pr-card-max)도 그 자리부터 아래 줄 위까지다 —
  // 긴 카드를 위로 당겨 막대를 덮지 않고 그 안에서 굴린다(itda-doc#161). 옮긴 카드는 지금처럼 present.css 의 상한이다.
  // 높이는 자리를 건 뒤에 잰다(호스트 CSS 가 자리에 따라 상한을 더 줄일 수 있다).
  function layoutCard() {
    if (!P.on || !root || !notesEl || P.noteDock || !P.showNotes) return;
    const W = root.clientWidth, H = root.clientHeight;
    cardDefault("--pr-card", P.card);
    const w = notesEl.offsetWidth, h = notesEl.offsetHeight;
    let x = P.card ? P.card.x : W - CARD_M - w, y = P.card ? P.card.y : cardTop();
    x = Math.round(Math.max(0, Math.min(x, W - w)));
    y = Math.round(Math.max(0, Math.min(y, H - HUD_H - h))); // 아래 줄을 가리지 않게
    if (P.card) P.card = { x, y };
    root.style.setProperty("--pr-card-x", x + "px");
    root.style.setProperty("--pr-card-y", y + "px");
    root.style.setProperty("--pr-card-h", h + "px");
  }
  // cardTop 은 기본 자리 카드의 위 끝(뿌리 기준 px)이다 — 판서 막대가 보이면 그 아래 8px, 아니면 CARD_M.
  function cardTop() {
    const bar = root && root.querySelector && root.querySelector(".pr-ink-bar");
    if (!bar || !bar.offsetHeight || !bar.getBoundingClientRect) return CARD_M;
    return Math.max(CARD_M, Math.round(bar.getBoundingClientRect().bottom - root.getBoundingClientRect().top + 8));
  }
  // cardDefault 는 카드(pre — "--pr-card"·"--pr-toc")가 기본 자리면 위 끝(-y)과 높이 상한(-max — 위 끝부터 아래 줄 위 24px 까지)을 먼저 건다.
  // 옮긴 카드(moved)면 상한을 떼어 present.css 의 기본 상한으로 둔다.
  function cardDefault(pre, moved) {
    if (moved) { if (root.style.removeProperty) root.style.removeProperty(pre + "-max"); return; }
    const top = cardTop();
    root.style.setProperty(pre + "-y", top + "px");
    root.style.setProperty(pre + "-max", Math.max(80, root.clientHeight - top - HUD_H - CARD_M) + "px");
  }
  // closeBtn 은 칸 머리 끝에 닫기 단추(×)를 단다(itda-doc#159 — 머리 주석 「닫기 단추」). mousedown 의 기본 동작(포커스 받기)을 막고, 누른 뒤에도
  // blur 한다 — 숨은 칸의 단추에 포커스가 남아 Enter·Space 가 그 몫으로 가지 않게(표지 점과 같다). 거품은 click 만 막는다: mousedown 은 칸 안이라
  // onMouse 가 넘김·크게 보기에서 빼고, 머리 끌기(onHeadDrag·onTocHeadDrag)는 단추 위 누르기를 건너뛴다.
  function closeBtn(head, label, key, close) {
    const b = head.appendChild(el("button", "pr-close", "×"));
    b.type = "button";
    b.title = label + " (" + key + ")";
    b.setAttribute("aria-label", label);
    b.addEventListener("mousedown", ev => ev.preventDefault());
    b.addEventListener("click", ev => { ev.stopPropagation(); close(); if (b.blur) b.blur(); });
    return b;
  }
  // onHeadDrag 는 카드 머리(단추 밖) 끌기다 — 카드를 옮긴다(화면 안에 가둔다). 도킹이면 옮기지 않는다. 발표의 누르기(다음 슬라이드)가 아니다.
  function onHeadDrag(e) {
    if (e.button !== 0 || P.noteDock || e.target.closest("button")) return;
    e.preventDefault(); // 머리 글자를 고르지 않게(카드 안 글 고르기는 몸통에서 그대로 된다)
    e.stopPropagation();
    const r = root.getBoundingClientRect(), nr = notesEl.getBoundingClientRect();
    const dx = e.clientX - nr.left, dy = e.clientY - nr.top;
    root.classList.add("pr-moving");
    // 처음 옮기는 순간 두 기본 카드의 너비 배분(widthCap)이 풀리므로 실제 너비를 다시 건다
    beginDrag(ev => { const first = !P.card; P.card = { x: ev.clientX - r.left - dx, y: ev.clientY - r.top - dy }; if (first) applyWidths(); layoutCard(); },
      () => { if (root) root.classList.remove("pr-moving"); });
  }
  // beginDrag 는 끌기 하나의 document 리스너(mousemove·mouseup)를 건다 — 한 번에 하나만이고, 끝(endDrag)은 mouseup·왼쪽 단추가 놓인
  // mousemove(창 밖에서 놓아 mouseup 을 놓쳤을 때)·창 blur·발표 끝(stop)에서 반드시 온다. 그래서 끝난 발표의 끌기가 다음 발표의 카드를
  // 움직이지 않는다. done 은 끝날 때 한 번 부른다.
  function beginDrag(move, done) {
    endDrag();
    const mv = ev => { if (!(ev.buttons & 1)) { endDrag(); return; } move(ev); };
    const up = () => endDrag();
    dragEnd = () => {
      dragEnd = null;
      document.removeEventListener("mousemove", mv);
      document.removeEventListener("mouseup", up);
      done();
    };
    document.addEventListener("mousemove", mv);
    document.addEventListener("mouseup", up);
  }
  function endDrag() { if (dragEnd) dragEnd(); }
  function paintDock() {
    if (!dockBtn) return;
    dockBtn.textContent = P.noteDock ? "띄우기" : "붙이기";
    dockBtn.title = P.noteDock ? "노트를 슬라이드 위에 떠 있는 카드로(D) — 슬라이드는 제자리·제 크기, 머리를 끌어 옮긴다"
      : "노트를 오른쪽에 붙이기(D) — 슬라이드가 남은 자리로 줄어든다";
  }
  // setDock 은 떠 있는 카드(거짓)·오른쪽에 붙인 칸(참)을 고른다 — 슬라이드를 다시 맞추고 부른 쪽에 알린다(onNoteDock — 기억).
  function setDock(on) {
    on = !!on;
    if (on === P.noteDock) return;
    P.noteDock = on;
    root.classList.toggle("pr-dock", on);
    paintDock();
    relayout();
    if (opts.onNoteDock) opts.onNoteDock(on);
  }
  // onGrip 은 노트 왼쪽 경계 끌기다: 노트 오른쪽 끝(도킹이면 창 끝, 카드면 카드 끝 — 끄는 동안 그대로)에서 마우스까지가 너비다(창의 22~60%).
  // 놓을 때 한 번 알린다(onNoteW).
  function onGrip(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation(); // 발표의 누르기(다음 슬라이드)가 아니다
    const w0 = P.noteW, right = cardRight();
    root.classList.add("pr-dragging");
    beginDrag(ev => {
      const r = root.getBoundingClientRect();
      const e = Math.round((r.left + right - ev.clientX) / r.width * 1000) / 10;
      resizeNote(widthCap() ? prefFor(e, P.tocW, NOTE_W_MIN, NOTE_W_MAX) : e, right); // 둘 다 붙였거나 둘 다 기본 카드면 실제 너비가 마우스를 따른다
    }, () => {
      if (root) root.classList.remove("pr-dragging");
      if (P.noteW !== w0 && opts.onNoteW) opts.onNoteW(P.noteW);
    });
  }
  function curFont() { return (opts.noteFont && opts.noteFont()) || NOTE_FS_DEF; }
  function paintFont() { if (fsVal) fsVal.textContent = String(curFont()); }
  // stepFont 는 노트 글자를 한 단계 바꾼다 — 값은 부른 쪽이 쥐고(미리보기와 같은 값) 문서 뿌리의 --note-fs 로 건다(onNoteFont).
  function stepFont(dir) {
    const px = window.ItdaSlides.noteFontStep(curFont(), dir);
    if (px !== curFont() && opts.onNoteFont) opts.onNoteFont(px);
    paintFont();
    layoutCard();
  }

  // ---- 목차 칸
  // hasNote(i) 는 슬라이드 i 에 노트가 있는가, notedCount 는 노트 있는 슬라이드 수다(P.notes[i] 가 빈 글이면 없음).
  function hasNote(i) { return !!P.notes[i]; }
  function notedCount() { let n = 0; for (let i = 0; i < P.slides.length; i++) if (hasNote(i)) n++; return n; }
  // slideTitle 은 복제된 슬라이드의 머리 글이다 — 제목 슬라이드는 .sc-title, 구역은 .ss-num + .ss-title, 내용은 .slide-title(「(계속 k/n)」
  // 표지 — 이어진 장 .slide-cont·첫 장 .slide-seq — 는 뺀다). cont 는 그 머리에 이어진 장 표지(.slide-cont)가 있는가다. 머리가 없으면 title 이 "" 다.
  function slideTitle(pg) {
    const kind = pg.dataset.kind;
    const text = x => (x && x.textContent || "").replace(/\s+/g, " ").trim();
    if (kind === "title") return { title: text(pg.querySelector(".sc-title")), cont: false };
    if (kind === "section") {
      const sec = pg.querySelector(".slide-section");
      if (!sec) return { title: "", cont: true }; // 넘쳐 생긴 구역 장 — 머리가 없다
      const num = text(sec.querySelector(".ss-num:not(.auto)"));
      const t = text(sec.querySelector(".ss-title"));
      return { title: num && t ? num + " " + t : t, cont: false };
    }
    const h = pg.querySelector(".slide-head .slide-title");
    if (!h) return { title: "", cont: false };
    const c = h.cloneNode(true);
    const cont = c.querySelector(".slide-cont");
    if (cont) cont.remove();
    const seq = c.querySelector(".slide-seq");
    if (seq) seq.remove();
    const num = c.querySelector(".header-section-number");
    let t;
    if (num) { const n = text(num); num.remove(); t = (n + " " + text(c)).trim(); } else t = text(c);
    return { title: t, cont: !!cont };
  }
  // tocEntries 는 슬라이드를 목차 항목으로 묶는다: {start, end(포함), title, kind, sub(구역 아래 슬라이드인가), noted}.
  // 「(계속)」 표지가 있는 내용 장(같은 제목)·머리 없는 구역 장은 앞 항목에 묶는다. 제목이 없으면 「슬라이드 N」.
  function tocEntries() {
    const out = [];
    let inSec = false;
    P.slides.forEach((pg, i) => {
      const kind = pg.dataset.kind || "content";
      const { title, cont } = slideTitle(pg);
      const prev = out[out.length - 1];
      const isContent = kind === "content" || kind === "single";
      if (prev && cont && ((kind === "section" && prev.kind === "section") || (isContent && (prev.kind === "content" || prev.kind === "single") && prev.title === title))) {
        prev.end = i;
        if (hasNote(i)) prev.noted = true;
        return;
      }
      if (kind === "section") inSec = true;
      if (kind === "title") inSec = false;
      out.push({ start: i, end: i, title: title || "슬라이드 " + (i + 1), kind, sub: isContent && inSec, noted: hasNote(i) });
    });
    return out;
  }
  // buildToc 은 목차 칸(머리·항목·오른쪽 경계)을 만든다. 슬라이드는 발표 동안 바뀌지 않으므로 시작할 때 한 번.
  function buildToc() {
    const toc = tocEl = root.appendChild(el("div", "pr-toc"));
    const head = toc.appendChild(el("div", "pr-toc-head"));
    head.appendChild(el("span", "pr-toc-title", "목차"));
    tocDockBtn = head.appendChild(el("button", "pr-toc-dock-btn"));
    tocDockBtn.type = "button";
    tocDockBtn.addEventListener("click", ev => { ev.stopPropagation(); setTocDock(!P.tocDock); tocDockBtn.blur && tocDockBtn.blur(); });
    paintTocDock();
    closeBtn(head, "목차 닫기", "T", () => setToc(false));
    head.addEventListener("mousedown", onTocHeadDrag);
    tocBody = toc.appendChild(el("div", "pr-toc-body"));
    const showDots = notedCount() > 0;
    tocItems = tocEntries().map(en => {
      const b = tocBody.appendChild(el("button", "pr-toc-item k-" + en.kind + (en.sub ? " sub" : "")));
      b.type = "button";
      b.dataset.start = String(en.start);
      b.dataset.end = String(en.end);
      b.title = en.end > en.start ? "슬라이드 " + (en.start + 1) + "–" + (en.end + 1) : "슬라이드 " + (en.start + 1);
      b.appendChild(el("span", "pr-toc-n", String(en.start + 1)));
      b.appendChild(el("span", "pr-toc-t", en.title));
      if (showDots && en.noted) { const d = b.appendChild(el("span", "pr-toc-dot")); d.title = "노트 있음"; }
      // 누르면 그 슬라이드(묶음이면 첫 장)로 — 포커스를 단추에 남기지 않는다(발표 키는 어차피 발표가 갖는다)
      b.addEventListener("click", ev => { ev.stopPropagation(); jump(en.start); if (b.blur) b.blur(); });
      return { b, start: en.start, end: en.end };
    });
    const grip = root.appendChild(el("div", "pr-toc-grip"));
    grip.title = "끌어 목차 너비 바꾸기 — 두 번 누르면 기본 너비";
    grip.addEventListener("mousedown", onTocGrip);
    grip.addEventListener("dblclick", ev => { ev.stopPropagation(); setTocW(TOC_W_DEF); saveToc(); });
  }
  // markToc 은 지금 슬라이드가 든 항목을 강조하고 칸 안에서 보이게 굴린다.
  function markToc() {
    for (const it of tocItems) {
      const on = P.idx >= it.start && P.idx <= it.end;
      it.b.classList.toggle("on", on);
      if (on && P.showToc && it.b.scrollIntoView) it.b.scrollIntoView({ block: "nearest" });
    }
  }
  function saveToc() { if (opts.onToc) opts.onToc(P.tocDock, P.tocW); }
  function setTocW(pct) {
    P.tocW = Math.min(TOC_W_MAX, Math.max(TOC_W_MIN, pct));
    relayout();
  }
  // layoutToc 은 떠 있는 목차 카드를 화면 안(아래 줄 위)에 가두고 자리·높이를 --pr-toc-x·y·h 로 건다 — layoutCard 와 같은 규칙이다.
  function layoutToc() {
    if (!P.on || !root || !tocEl || P.tocDock || !P.showToc) return;
    const W = root.clientWidth, H = root.clientHeight;
    cardDefault("--pr-toc", P.tocCard);
    const w = tocEl.offsetWidth, h = tocEl.offsetHeight;
    let x = P.tocCard ? P.tocCard.x : CARD_M, y = P.tocCard ? P.tocCard.y : cardTop();
    x = Math.round(Math.max(0, Math.min(x, W - w)));
    y = Math.round(Math.max(0, Math.min(y, H - HUD_H - h)));
    if (P.tocCard) P.tocCard = { x, y };
    root.style.setProperty("--pr-toc-x", x + "px");
    root.style.setProperty("--pr-toc-y", y + "px");
    root.style.setProperty("--pr-toc-h", h + "px");
  }
  // onTocHeadDrag 는 목차 카드 머리(단추 밖) 끌기다 — onHeadDrag 와 같다(도킹이면 옮기지 않는다).
  function onTocHeadDrag(e) {
    if (e.button !== 0 || P.tocDock || e.target.closest("button")) return;
    e.preventDefault();
    e.stopPropagation();
    const r = root.getBoundingClientRect(), tr = tocEl.getBoundingClientRect();
    const dx = e.clientX - tr.left, dy = e.clientY - tr.top;
    root.classList.add("pr-moving");
    beginDrag(ev => { const first = !P.tocCard; P.tocCard = { x: ev.clientX - r.left - dx, y: ev.clientY - r.top - dy }; if (first) applyWidths(); layoutToc(); },
      () => { if (root) root.classList.remove("pr-moving"); });
  }
  // onTocGrip 은 목차 오른쪽 경계 끌기다: 목차 왼쪽 끝(도킹이면 창 왼쪽, 카드면 카드 왼쪽 — 끄는 동안 그대로)에서 마우스까지가 너비다
  // (창의 16~40%). 놓을 때 한 번 알린다(onToc).
  function onTocGrip(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const w0 = P.tocW;
    const left = P.tocDock ? 0 : (P.tocCard ? P.tocCard.x : Math.round(Math.max(0, Math.min(CARD_M, root.clientWidth - tocEl.offsetWidth))));
    root.classList.add("pr-toc-dragging");
    beginDrag(ev => {
      const r = root.getBoundingClientRect();
      const e = Math.round((ev.clientX - r.left - left) / r.width * 1000) / 10;
      setTocW(widthCap() ? prefFor(e, P.noteW, TOC_W_MIN, TOC_W_MAX) : e);
    }, () => {
      if (root) root.classList.remove("pr-toc-dragging");
      if (P.tocW !== w0) saveToc();
    });
  }
  function paintTocDock() {
    if (!tocDockBtn) return;
    tocDockBtn.textContent = P.tocDock ? "띄우기" : "붙이기";
    tocDockBtn.title = P.tocDock ? "목차를 슬라이드 위에 떠 있는 카드로(Shift+D) — 슬라이드는 제자리·제 크기, 머리를 끌어 옮긴다"
      : "목차를 왼쪽에 붙이기(Shift+D) — 슬라이드가 남은 자리로 줄어든다";
  }
  // setTocDock 은 떠 있는 카드(거짓)·왼쪽에 붙인 칸(참)을 고른다 — 슬라이드를 다시 맞추고 부른 쪽에 알린다(onToc — 기억).
  function setTocDock(on) {
    on = !!on;
    if (on === P.tocDock) return;
    P.tocDock = on;
    root.classList.toggle("pr-toc-dock", on);
    paintTocDock();
    relayout();
    saveToc();
  }
  function setToc(on) {
    P.showToc = on === undefined ? !P.showToc : !!on;
    root.classList.toggle("pr-toc-on", P.showToc);
    relayout();
    if (P.showToc) markToc();
  }

  function setBlack(on) { P.black = on === undefined ? !P.black : on; root.classList.toggle("pr-black-on", P.black); syncOverlay(); paintHint(); if (P.black && ink) ink.pause(); if (P.black) endInputs(); if (inkMounted) { inkView.wake(); syncAud(); } emitState(); }
  function setNotes(on) { P.showNotes = on === undefined ? !P.showNotes : on; root.classList.toggle("pr-notes-on", P.showNotes); paintHint(); relayout(); }

  // ---- 노트 표지 점(머리 주석 「노트 표지 점」). buildHint 는 발표자 화면(start)에서만 부른다 — 청중 열기·보드 발표에는 점이 없다(hintEl null).
  // 누르기: pointerdown 은 점에서 멈춰 판서(ink.js — root 의 pointerdown)가 획·레이저 누르기를 시작하지 않게 하고, mousedown 은 onMouse 가
  // 제외 목록(.pr-note-hint)으로 넘김·크게 보기에서 뺀다. 여는 것은 click 이다(키보드는 onKey — 발표가 keydown 을 모두 삼켜 단추의 기본 활성화가 없다).
  function buildHint() {
    hintEl = root.appendChild(el("button", "pr-note-hint"));
    hintEl.type = "button";
    hintEl.title = "노트 보기 (N)";
    hintEl.setAttribute("aria-label", "노트 보기 (N)");
    hintEl.addEventListener("pointerdown", ev => ev.stopPropagation());
    // 누르기로 포커스를 받지 않는다(Chromium 계열은 mousedown 으로 단추에 포커스를 준다) — click 없이 끝난 누르기(밖으로 끌어 놓기·오른쪽 단추) 뒤에
    // 포커스가 점에 남으면 넘기려는 Space·Enter 가 노트 열기로 간다. 거품은 막지 않는다(onMouse 의 깨우기·깃발 내리기는 그대로)
    hintEl.addEventListener("mousedown", ev => ev.preventDefault());
    hintEl.addEventListener("click", ev => { ev.stopPropagation(); openFromHint(); });
    paintHint();
  }
  // hintOn 은 점이 보이는가다: 슬라이드 발표의 발표자 화면이고, 지금 장에 노트가 있고, 노트 칸·한눈에 보기·검은 화면·크게 보기가 닫혀 있을 때.
  function hintOn() { return !!(hintEl && P.on && !P.board && !P.audience && !P.showNotes && !P.grid && !P.black && !P.lightbox && hasNote(P.idx)); }
  // paintHint 는 점을 지금 상태에 맞춘다 — 보이면 .on, 숨으면 .on 을 떼고 aria-hidden·tabindex -1(읽기·포커스 차례에서 뺀다).
  // display 는 바꾸지 않는다: 켜질 때 서서히 나타나기는 .on 의 전환이다(present.css).
  function paintHint() {
    if (!hintEl) return;
    const on = hintOn();
    hintEl.classList.toggle("on", on);
    root.classList.toggle("pr-hint-on", on); // 판서 막대가 위 행 오른쪽 점 칸을 비운다(present.css --ink-r)
    if (on) { hintEl.removeAttribute("aria-hidden"); hintEl.removeAttribute("tabindex"); }
    else {
      hintEl.setAttribute("aria-hidden", "true");
      hintEl.setAttribute("tabindex", "-1");
      if (document.activeElement === hintEl && hintEl.blur) hintEl.blur(); // 숨은 점에 포커스를 남기지 않는다
    }
  }
  // openFromHint 는 점으로 노트를 연다(점이 보일 때만). 포커스를 점에 남기지 않는다 — 숨은 단추에 포커스가 남아 Enter 가 점 몫으로 가지 않게.
  function openFromHint() {
    if (!hintOn()) return;
    setNotes(true);
    if (hintEl && hintEl.blur) hintEl.blur();
  }

  // ---- 라이트박스: 슬라이드 안 이미지·표·그림을 눌러 크게 본다. 발표자 화면에만 있다 — 공유 따라가기(onSlide)로 보내지 않는다.
  // zoomTarget 은 누른 자리 t 에서 크게 볼 대상을 찾는다(지금 슬라이드 cur 안만, 없으면 null — 가운데 빈 곳이라 아무것도 하지 않는다):
  //   1) cur 의 본문(.page-body) 안 ItdaLightbox.SEL, 또는 cur 의 직접 자식 .slide-panel(분할 그림) 안 img — 로고가 아니고, 차례로 나타내기로
  //      아직 숨은(흐린 목록 항목 포함 — .pr-pending) 요소 안이 아닐 때만.
  //   2) 1) 이 아니고 cur 에 직접 자식 .slide-bg(배경 그림)가 있으면 그 안 img — 누른 자리가 링크(a[href] — 파일 링크 포함) 안·로고(.sc-logo·.sf-logo) 위가
  //      아니고, 배경 img 가 링크(그림 하나를 감싼 링크 문단·YouTube 블록) 안이 아닐 때만. 배경은 본문 밑에 깔려(base.css z-index 0) 그 위 글자·빈 곳을
  //      눌러도 배경을 본다. 아직 숨은 단계 요소(.pr-pending — 보이지 않는다) 위는 배경이다.
  //   링크 판정(linkAt)은 부르는 쪽이 이보다 먼저 한다 — 링크로 감싼 분할 그림은 링크다.
  const directChild = (pg, cls) => { for (const k of pg.children) if (k.classList && k.classList.contains(cls)) return k; return null; };
  function zoomTarget(t) {
    if (!t || !t.closest || !deck || !deck.contains(t)) return null;
    if (!window.ItdaLightbox) return null; // 크게 보기 부품이 없는 호스트 — 가운데 누르기는 아무것도 하지 않는다
    const cur = P.slides[P.idx];
    if (!cur || !cur.contains(t)) return null;
    const hit = t.closest(window.ItdaLightbox.SEL);
    if (hit && cur.contains(hit) && !hit.closest(".sc-logo, .sf-logo, .pr-pending")) {
      if (hit.closest(".page-body")) return hit;
      const panel = hit.closest(".slide-panel");
      if (panel && panel.parentNode === cur && String(hit.tagName).toLowerCase() === "img") return hit;
    }
    const bg = directChild(cur, "slide-bg"), im = bg && bg.querySelector("img");
    if (!im || im.closest("a") || t.closest("a[href], .sc-logo, .sf-logo")) return null;
    return im;
  }
  // linkAt 은 누른 자리 t 에서 열 링크를 찾는다: 덱의 지금 슬라이드 안 a[href] 로, 아직 숨은 단계(.pr-pending) 안이 아니고 href 가
  // #·http·https·mailto·tel 일 때만(호스트의 링크 처리와 같은 판정 — 호스트 전용 앵커 ItdaPresentHost.ownLink 는 아니다). 없으면 null(파일 링크도 — 가장자리 넘김·크게 보기·빈 곳 규칙). 띠 안이어도 이것이 열 링크면 넘기지 않는다(sideAt).
  function linkAt(t) {
    if (!t || !t.closest || !deck || !deck.contains(t)) return null;
    const a = t.closest("a[href]"), cur = P.slides[P.idx];
    if (!a || !cur || !cur.contains(a) || a.closest(".pr-pending")) return null;
    const href = a.getAttribute("href");
    return /^(#|https?:|mailto:|tel:)/i.test(href) && !hostCall("ownLink", href) ? a : null;
  }
  // attachLightbox 는 이 발표 root 에 라이트박스(호스트의 크게 보기 부품 ItdaLightbox — 그리기·크기 규칙·닫힘 페이드. 없으면 붙이지 않는다)를 붙인다. 쪽 카드는 지금 슬라이드, 배율은 덱 배율,
  // 표 번호는 덱에서 센다. 열고 닫을 때 P.lightbox(종류 "img"·"table"·"svg" — 닫혔으면 "")·P.lbZoom 을 채운다(호스트의 시험이 본다)
  function attachLightbox() {
    if (!window.ItdaLightbox) { lb = lbEl = null; return; }
    lb = window.ItdaLightbox.create(root, {
      scale: () => P.scale || 1,
      card: () => P.slides[P.idx],
      scope: () => deck,
      cls: "pr-lightbox", // 옛 표지 — ink.js BLOCKED(라이트박스 위 판서 입력 제외)·호스트의 YouTube 재생이 이 이름을 본다
      onOpen: (kind, k) => { P.lightbox = kind; P.lbZoom = k; digits = ""; root.classList.remove("pr-goto-on"); syncOverlay(); paintHint(); emitState(); },
      onClose: () => { P.lightbox = ""; syncOverlay(); paintHint(); emitState(); },
    });
    lbEl = lb.el;
  }
  function openLightbox(hit) { lb.open(hit); }
  // closeLightbox 는 라이트박스를 닫는다(페이드 — 크게 보기 부품). 슬라이드 번호·단계는 그대로다. 내용은 사라진 뒤 비운다.
  function closeLightbox() { if (lb) lb.close(); }

  // eatClick 은 라이트박스 안(복제본 — 표 안 링크 포함)에서 온 click·auxclick 과, 라이트박스를 열거나 닫은 누르기의 뒤따르는 click 을 먹는다.
  // 닫는 순간 P.lightbox 가 비므로 상태가 아니라 자리(lbEl 안)·깃발(eats — 아래)로 가른다.
  // 덱 안 링크의 click·auxclick 도 언제나 먹는다 — 창이 그 주소로 이동하지 않게. 링크는 그 링크 위에서 눌렀을 때(linkDown)만 연다:
  // 넘김으로 누른 자리에 늦게 나타난 링크(숨은 단계)는 뒤따르는 click 으로 열리지 않는다.
  // 겹침 층(호스트 요소) 안의 click·auxclick 은 건드리지 않는다 — 깃발도 그대로 둔다(층 밖 다음 click 의 몫이다).
  // 깃발(eats)은 뒤따르는 click 하나를 먹을 몫을 세운 누르기(주인 — { up: 그 누르기를 뗐는가 })마다 하나씩 든 목록이다(itda-doc#157 리뷰 3회차).
  // 주인은 마우스 흐름(MOUSE — onMouse 의 mousedown 이 세운 것)이거나 판서 레이저 누르기(ink.js onUp·settle 이 넘긴 주인)다.
  // click 은 떼기 뒤에 오므로 뗀 주인의 깃발 하나만 먹는다(eatOne — 먼저 세운 것부터). 누른 채 거둔 레이저 누르기의 깃발(up 거짓)은 그 누르기를 뗄 때까지
  // 남의 click 에 쓰이지 않는다. 내리기: mousedown(onMouse)은 뗀 주인의 깃발을 내린다 — click 이 오지 않은(밖으로 끌어 놓음) 지난 누르기의 몫이다.
  // 그 밖의 누르기는 남이 세운 깃발을 내리지 않는다 — 판서 레이저 탭이 깃발을 세우지 않는 것(inkClick own null)은 남의 깃발을 지우는 것이 아니다.
  // 호환 mousedown 에는 출처가 없어(머리 주석 「펜만 판서」) 다른 접촉의 호환 mousedown 도 뗀 주인의 깃발을 내린다 — 떼지 않은 주인의 깃발은 남는다
  const MOUSE = { up: true };
  const eat = own => { if (own) eats.push(own); };
  function eatOne() {
    const i = eats.findIndex(o => o.up);
    if (i < 0) return false;
    eats.splice(i, 1);
    return true;
  }
  function eatClick(e) {
    if (!P.on) return;
    const t = e.target;
    if (inOverlay(t)) return;
    // 청중 열기: 덮개 안의 click·auxclick 은 모두 먹는다 — 덱 사본의 단추(섹션 묻기 단추 등)·링크가 아무것도 하지 않게(키보드 활성화도 click 으로 온다)
    if (P.audience) { if (root && root.contains(t)) { e.preventDefault(); e.stopPropagation(); } return; }
    // 크게 보기 부품이 없으면 lbEl 이 없다 — 판서가 건 깃발·덱 안 링크는 그대로 먹는다
    if (eatOne() || (lbEl && t && lbEl.contains(t))) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const a = t && t.closest && deck.contains(t) ? t.closest("a[href]") : null;
    if (!a) return;
    const down = linkDown;
    linkDown = null;
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "click" && a === down && opts.onLink) opts.onLink(a.getAttribute("href"));
  }

  function onMouse(e) {
    if (inOverlay(e.target)) return; // 겹침 층은 호스트 몫 — 넘김·판서·링크·크게 보기·커서 깨우기 모두 아니다
    wake();
    eats = eats.filter(o => !o.up); // 뗀 지난 누르기의 깃발은 click 이 오지 않았어도(밖으로 끌어 놓음) 여기서 내린다 — 이 누르기의 click 을 잘못 먹지 않게(떼지 않은 누르기의 깃발은 남긴다)
    linkDown = null; // 링크 표지도 같다 — 이 누르기의 click 만 그 링크를 연다
    // 라이트박스가 열린 동안 누르기(어느 단추든)는 닫기만 한다 — 넘기지 않는다. 라이트박스의 스크롤 막대를 누른 것은 닫기가 아니다.
    // 닫히는 페이드 동안(P.lightbox 는 이미 비었지만 라이트박스가 아직 보이고 누르기를 받는다 — 크게 보기 부품의 지연 visibility)의 누르기도
    // 라이트박스 안이면 아무것도 하지 않는다(빠르게 두 번 눌러 닫을 때 다음으로 새지 않게). 다 사라진 뒤에는 visibility:hidden
    // 이라 누르기가 라이트박스에 닿지 않는다.
    if (lbEl && lbEl.contains(e.target)) {
      if (lb.onScrollbar(e)) return;
      eat(MOUSE);
      if (e.preventDefault) e.preventDefault();
      closeLightbox();
      return;
    }
    if (P.lightbox) { eat(MOUSE); closeLightbox(); return; } // 라이트박스가 창을 덮으므로 밖에서 오는 누르기는 드물다(방어)
    if (P.grid || e.target.closest(NOT_STAGE)) return;
    // 판서가 링크보다 먼저다 — 펜·형광펜·지우개의 왼쪽 누르기는 링크 위에서도 그리기다: 뒤따르는 click 을 먹어 링크가 열리지 않는다.
    // 레이저는 떼는 때 ink.js 가 클릭인지 판단한다(inkClick). 보드 발표에는 판서가 없다(ink 없음)
    const inking = ink ? ink.takes(e) : "";
    if (inking) { if (inking === "draw") eat(MOUSE); return; }
    // 확대 중 슬라이드 위 누르기는 옮기기다(onZDown) — 넘김·링크·크게 보기가 아니고 뒤따르는 click 도 먹는다. 검은 화면은 지금처럼 어디든 다음이다(넘어가면 원래 크기)
    if (zoomed() && !P.black) { eat(MOUSE); return; }
    // 가장자리 왼쪽 누르기는 넘김이다 — 크게 보기보다 먼저, 열 링크 위는 빼고(sideAt — 머리 주석 「조작」 누르기). 보드 발표·검은 화면에는 가장자리가 없다
    const side = e.button === 0 && !P.black && !P.board ? sideAt(e.target, e.clientX) : 0;
    // 링크 위 왼쪽 클릭은 크게 보기가 아니라 링크 동작이다 — 여는 것은 뒤따르는 click(eatClick). 검은 화면에서는 아니다(어디든 다음)
    if (!side && e.button === 0 && !P.black) { const a = linkAt(e.target); if (a) { linkDown = a; return; } }
    // 보드 발표: 그림·표는 라이트박스, 그 밖의 누르기는 아무것도 하지 않는다(다음 장이 없다)
    if (P.board) { if (e.button === 0 && !P.black) { const hit = zoomTarget(e.target); if (hit) { eat(MOUSE); openLightbox(hit); } } return; }
    pressAt(e.target, e.button, side, MOUSE);
  }
  // edgeHover 는 마우스 자리 e 의 가장자리(sideAt — 누르기와 같은 판정)를 root 클래스(pr-edge-at-prev·pr-edge-at-next)로 건다 — present.css 가
  // 그 표시를 진하게 하고 화살표 커서를 쓴다(.pr-edge 는 누르기를 받지 않아 :hover 가 없다). 부품 위·검은 화면·보드 발표·창 밖(e 없음)·
  // 띠 위 열 링크(누르면 링크를 연다 — 링크 제 커서)면 내린다.
  // 숨김 규칙(쉬는 화면·판서·확대·크게 보기·한눈에 보기)은 present.css 가 그대로 한다
  function edgeHover(e) {
    hoverAt = e ? { x: e.clientX, y: e.clientY } : null;
    markEdge(e && e.target, e ? e.clientX : 0);
  }
  // markEdge 는 대상 t·창 x 좌표의 표시를 건다(edgeHover·rehover 가 함께 쓴다)
  function markEdge(t, x) {
    if (!root) return;
    const side = t && t.closest && !t.closest(NOT_STAGE) && !P.black && !P.board ? sideAt(t, x) : 0;
    root.classList.toggle("pr-edge-at-prev", side < 0);
    root.classList.toggle("pr-edge-at-next", side > 0);
  }
  // rehover 는 마우스를 움직이지 않은 채 장·단계가 바뀐 뒤(goNow·나가는 장 정리) 마지막 마우스 자리의 표시를 다시 잰다 — 판정(sideAt)이 자리 아래
  // 대상(열 링크)을 따르므로, 띠 위에 링크가 새로 나타나거나 사라지면 표시도 따라 바뀌게(띠 위 링크 리뷰 1회차). 자리 아래 대상은
  // document.elementFromPoint 로 다시 얻는다(.pr-edge 는 누르기를 받지 않아 잡히지 않는다). 그 함수가 없는 곳·창 밖이면 그대로 둔다
  function rehover() {
    if (!hoverAt || typeof document.elementFromPoint !== "function") return;
    markEdge(document.elementFromPoint(hoverAt.x, hoverAt.y), hoverAt.x);
  }
  // sideAt 은 누른 자리(대상 t·창 x 좌표)의 넘김 방향이다 — 열 링크(linkAt) 위면 0(링크 동작), 아니면 edgeAt.
  // 왼쪽 단추 누르기(onMouse)·레이저 클릭(inkClick)·가장자리 표시(edgeHover)가 함께 쓴다(머리 주석 「조작」 누르기)
  function sideAt(t, x) { return linkAt(t) ? 0 : edgeAt(x); }
  // edgeAt 은 창 x 좌표가 무대(.pr-stage) 왼쪽 가장자리면 -1, 오른쪽 가장자리면 1, 아니면 0 이다(폭 EDGE_FRAC·EDGE_MIN·EDGE_MAX).
  // 무대는 붙인 노트·목차 칸을 뺀 슬라이드 자리다 — 칸을 붙이면 가장자리도 칸 안쪽으로 온다(칸 위 누르기는 onMouse 가 먼저 뺀다)
  function edgeAt(x) {
    const st = root && root.querySelector(".pr-stage");
    if (!st || typeof x !== "number") return 0;
    const r = st.getBoundingClientRect(), w = r.width || 0;
    if (!w) return 0;
    const ew = Math.min(EDGE_MAX, Math.max(EDGE_MIN, w * EDGE_FRAC)), dx = x - r.left;
    if (dx < 0 || dx > w) return 0;
    return dx < ew ? -1 : dx > w - ew ? 1 : 0;
  }
  // pressAt 은 슬라이드 위 누르기 하나다(링크는 부른 쪽이 먼저 갈랐다). side 는 sideAt 의 값이다(왼쪽 단추일 때만 잰다).
  // 오른쪽 단추 = 이전. 왼쪽 단추: 검은 화면이면 어디든 다음(화면이 가려져 있다), 가장자리면 이전·다음, 그 밖은 크게 볼 대상(zoomTarget)이면
  // 크게 보기, 아니면 아무것도 하지 않는다(가운데 빈 곳은 넘기지 않는다). own 은 크게 보기를 연 누르기의 뒤따르는 click 을 먹을 깃발의 주인이다(null 이면 세우지 않는다)
  function pressAt(target, button, side, own) {
    if (button === 2) { prev(); return; }
    if (button !== 0) return;
    if (P.black) { next(); return; }
    if (side) { if (side < 0) prev(); else next(); return; }
    const hit = zoomTarget(target);
    if (hit) { eat(own); openLightbox(hit); }
  }
  // attachInk 는 판서를 붙인다. 판서는 탭에 딸린다(opts.inkKey — ink.js bookFor) — 같은 탭에서 다시 발표해도 남는다.
  function attachInk(w, h) {
    const I = window.ItdaInk;
    if (!I) return;
    // scale 은 확대를 곱한 보이는 배율(판서 좌표·레이저), res 는 canvas 뒷버퍼 배율(확대를 뺀 값), busy 는 집기·옮기기 중인가, loupe 는 돋보기 도구의 누른 자리다
    // (머리 주석 「집어 확대·돋보기」)
    ink = I.attach({ root, deck, size: [w, h], book: I.bookFor(opts.inkKey), penOnly: P.penOnly,
      slides: () => P.slides, idx: () => P.idx, scale: effScale, res: () => P.scale, paused: () => !!(P.grid || P.lightbox || P.black || wbOn()),
      click: inkClick, eatClick: own => eat(own || MOUSE), wake, settleTransition, busy: () => !!(pinch || pan), loupe: showLoupe, flick: loupeFlick,
      // 도구가 바뀌면 진행 중인 집기·옮기기를 끝낸다 — 시작할 때의 도구(확대냐 돋보기 지름이냐)로 이어 가지 않게.
      // 판서 막대가 나타나거나 사라지므로 기본 자리 카드를 다시 놓는다(cardTop — itda-doc#161)
      toolSet: () => { dropTouches(); layoutCard(); layoutToc(); } });
    // 판서 막대 상자 전체(단추 행 + 안내 줄)의 크기 바뀜 — 숨김↔보임(검은 화면·한눈에 보기·크게 보기에서 돌아올 때 포함)·안내가 뜨고 질 때 — 에
    // 기본 자리 카드를 다시 놓는다(cardTop 이 막대 아래 끝을 다시 읽는다). 상태 처리기마다 덧대지 않고 이 관찰 하나로 한다. 발표 끝(stop)에 끊는다
    const bar = root.querySelector(".pr-ink-bar");
    if (bar && window.ResizeObserver) { barRO = new ResizeObserver(() => { layoutCard(); layoutToc(); }); barRO.observe(bar); }
  }
  // inkClick 은 움직이지 않은 레이저 클릭이다 — 도구가 꺼진 클릭과 같다: 열 링크가 먼저(띠 안이어도), 그다음 가장자리 넘김, 그다음 크게 보기다(sideAt — x 는 누른 자리의 창 x 좌표).
  // 복사 단추 위 누르기는 판서가 시작하지 않아(ink.js BLOCKED) 여기 오지 않는다.
  // 다만 링크를 여는 것은 뒤따르는 click(eatClick)이 아니라 여기다: 레이저는 포인터를 잡고 있어 click 이 링크가 아니라 root 로 올 수 있다. 그 click 은 깃발로 먹는다.
  // own 은 그 깃발의 주인이다(ink.js onUp — 뗀 누르기). null 이면(그 누르기 자신의 터치 접촉을 취소했다, ink.js press.state "quiet") 뒤따르는 click 이
  // 없으므로 깃발을 세우지 않는다 — 남은 깃발이 별개 단추의 mousedown 없는 click 을 먹지 않게(itda-doc#157). 다른 누르기가 세운 깃발은 건드리지 않는다(리뷰 3회차)
  function inkClick(target, button, x, own) {
    if (zoomed()) return; // 확대 중 누르기는 넘김·링크·크게 보기가 아니다(onMouse 와 같다 — 머리 주석 「집어 확대·돋보기」)
    const side = button === 0 ? sideAt(target, x) : 0; // 쉬는 화면(검은 화면)의 누르기는 여기 오지 않는다(ink.js onUp)
    const a = button === 0 && !side ? linkAt(target) : null;
    if (!a) { pressAt(target, button, side, own); return; }
    eat(own);
    if (opts.onLink) opts.onLink(a.getAttribute("href"));
  }

  // onKey 는 발표 키를 전부 삼킨다(capture — Tab 도). 발표 중 코드 복사 단추·파일명 띠 단추는 마우스로만 누른다: 발표 키는 단추에 포커스가
  // 있어도 발표가 갖고, 누른 뒤 포커스를 단추에 남기지 않는 건 복사 단추 쪽이 한다.
  // 호스트가 ownsKey 로 가져간 키는 맨 앞에서 놓아준다(머리 주석 「호스트 계약」 — 겹침 층을 가린 동안에도 묻는다).
  function onKey(e) {
    if (!P.on || wbOn()) return; // 화이트보드가 열린 동안 키는 표면 몫이다(머리 주석 「화이트보드」 — 보통은 표면이 먼저 받아 여기 오지 않는다)
    if (hostCall("ownsKey", e)) return;
    e.preventDefault();
    e.stopPropagation();
    const k = e.key;
    // 노트 표지 점에 포커스가 있으면 Enter·Space 는 점 누르기다(노트 열기 — 머리 주석 「노트 표지 점」). 점이 숨었으면 아래 보통 키다
    if (hintEl && e.target === hintEl && (k === "Enter" || k === " ") && !e.isComposing && hintOn()) { openFromHint(); return; }
    // 확대 중 0·Esc 는 원래 크기다(머리 주석 「집어 확대·돋보기」) — 그리던 획의 취소(Esc)가 먼저고, 도구 끔·발표 끝보다 앞이다. 번호 입력 중의 0·Esc 는 번호 몫이다
    // 그 차례는 Esc 에만 있다 — 0 은 그리는 중에도 원래 크기다(그리던 획은 거기까지 확정한다 — resetZoom 의 endHeld). 그리는 중의 0 이 번호 입력으로 새지 않게(리뷰 2회차)
    if (zoomed() && !P.lightbox && !P.grid && !P.black && !digits && (k === "0" || e.code === "Digit0" || (k === "Escape" && !(ink && ink.drawing())))) { resetZoom(); return; }
    // 판서 키는 조합 검사 앞이다 — 한글 입력 상태에서도 e.code 로 받는다. 숨겨진 상태(라이트박스·한눈에 보기·검은 화면)와 번호 지우기 Esc 는 아래가 먼저다
    if (ink && !P.lightbox && !P.grid && !P.black && !(digits && k === "Escape") && ink.key(e)) return;
    // W 는 화이트보드다 — 판서 키처럼 조합 검사 앞이고 e.code 로도 받는다(한글 입력 상태). 열 수 있는지는 whiteboard() 가 정한다 —
    // 열지 못하면(계약 없음·가린 화면·번호 입력 중) 아래로 흘러 지금처럼 그 상태의 키로 다룬다
    if (!e.metaKey && !e.ctrlKey && !e.altKey && (e.code === "KeyW" || k === "w" || k === "W") && whiteboard()) return;
    if (e.isComposing) return;
    // 라이트박스가 열린 동안: Esc·Space·Enter 는 닫기만(발표를 끝내거나 넘기지 않는다), 다른 키는 삼킨다
    if (P.lightbox) { if (k === "Escape" || k === " " || k === "Enter") closeLightbox(); return; }
    if (P.board) { if (P.black && k !== "b" && k !== "B" && k !== ".") setBlack(false); else boardKey(k); return; }
    if (P.grid) {
      const cols = Number(gridEl.style.getPropertyValue("--cols")) || 4;
      if (k === "Escape" || k === "g" || k === "G") toggleGrid(false);
      else if (k === "ArrowRight") gridSel = Math.min(P.slides.length - 1, gridSel + 1);
      else if (k === "ArrowLeft") gridSel = Math.max(0, gridSel - 1);
      else if (k === "ArrowDown") gridSel = Math.min(P.slides.length - 1, gridSel + cols);
      else if (k === "ArrowUp") gridSel = Math.max(0, gridSel - cols);
      else if (k === "Enter" || k === " ") { toggleGrid(false); jump(gridSel); return; }
      markGrid();
      return;
    }
    if (/^[0-9]$/.test(k)) { digits = (digits + k).slice(-4); gotoEl.textContent = digits + " ↵"; root.classList.add("pr-goto-on"); return; }
    if (k === "Enter" && digits) { const n = parseInt(digits, 10); digits = ""; root.classList.remove("pr-goto-on"); jump(n - 1); return; }
    if (digits && (k === "Escape" || k === "Backspace")) { digits = ""; root.classList.remove("pr-goto-on"); return; }
    if (P.black && k !== "b" && k !== "B" && k !== ".") { setBlack(false); return; }
    switch (k) {
      case "ArrowRight": case "ArrowDown": case " ": case "PageDown": case "Enter": next(); break;
      case "ArrowLeft": case "ArrowUp": case "PageUp": case "Backspace": prev(); break;
      case "Home": jump(0); break;
      case "End": jump(P.slides.length - 1); break;
      case "g": case "G": toggleGrid(true); break;
      case "b": case "B": case ".": setBlack(); break;
      case "n": case "N": setNotes(); break;
      case "+": case "=": if (P.showNotes) stepFont(1); break;
      case "-": case "_": if (P.showNotes) stepFont(-1); break;
      case "t": case "T": setToc(); break;
      // Shift+D 는 목차 칸(편 동안), D 는 노트 칸(편 동안) — 목차를 접었으면 Shift+D 는 무시한다(노트로 넘기지 않는다)
      case "d": case "D": if (e.shiftKey) { if (P.showToc) setTocDock(!P.tocDock); } else if (P.showNotes) setDock(!P.noteDock); break;
      case "Escape": stop(); break;
    }
  }

  // wbOn 은 화이트보드 표면이 열려 있는가다. whiteboard 는 화이트보드를 연다(머리 주석 「화이트보드」) — 열기 시작했으면 true, 열 수 없으면 false.
  // 열 수 있는 조건은 여기 한 곳이다(W 키도 이것을 부른다): 발표 중, 청중 화면이 아님, 검은 화면·한눈에 보기·크게 보기·번호 입력 중이 아님, 계약·모듈이 있음.
  function wbOn() { const W = window.ItdaWhiteboard; return !!(W && typeof W.isOpen === "function" && W.isOpen()); }
  function whiteboard() {
    const W = window.ItdaWhiteboard, host = window.ItdaWhiteboardHost;
    if (!P.on || P.audience || !root || P.black || P.grid || P.lightbox || digits) return false;
    if (!W || typeof W.open !== "function" || !host || !host.store || wbOn()) return false;
    // 진행 중인 입력을 끝낸다 — 그리던 획은 거기까지 확정하고, 확대 중 옮기기·집기도 끝낸다(확대 상태는 그대로): 열린 동안 포인터는 표면이 받아
    // 발표에 떼기가 오지 않으므로, 끝내지 않으면 닫은 뒤에도 옮기는 중으로 남는다(리뷰 3회차)
    endInputs();
    if (ink) ink.pause();
    try { Promise.resolve(W.open({ host })).catch(() => {}); } catch (e) { return false; }
    return wbOn();
  }

  // boardDeck 은 보드 발표 중이면 덱({root, scroller}), 아니면 null 이다 — 공유 위치를 재는 쪽(호스트)이 쓴다.
  function boardDeck() { return P.on && P.board ? { root: deck, scroller: stage } : null; }

  // current 는 지금 발표의 {on, index, total} 이다(발표 중 공유를 시작했을 때 지금 슬라이드를 한 번 보내려고 — 호스트).
  function current() { return { on: P.on, index: P.on ? P.idx : -1, total: P.slides.length }; }

  // setShareSummary 는 아래 줄의 공유 미션 숫자 요약이다(호스트가 만든 글 — 이름은 싣지 않는다). 발표 밖에서 와도 다음 발표가 쓴다.
  function setShareSummary(text) {
    shareSummary = text || "";
    if (shareEl) shareEl.textContent = shareSummary;
  }
  // setPenOnly 는 발표 중 펜만 판서를 바꾼다(머리 주석 「펜만 판서」 setPenOnly).
  function setPenOnly(b) {
    if (!P.on || P.board || P.audience) return false;
    P.penOnly = !!b;
    if (root) root.classList.toggle("pr-pen-only", P.penOnly);
    if (ink) ink.setPenOnly(P.penOnly);
    return true;
  }
  // setNextPreview·setClock 은 발표 중 발표자 보조를 바꾼다(머리 주석 「발표자 보조」).
  function presenterOn() { return P.on && !P.board && !P.audience && !!root; }
  function setNextPreview(b) {
    if (!presenterOn()) return false;
    P.nextPreview = !!b;
    root.classList.toggle("pr-next-on", P.nextPreview);
    paintNext();
    relayout(); // 카드 높이·미리보기 크기
    return true;
  }
  function setClock(b) {
    if (!presenterOn()) return false;
    P.clock = !!b;
    root.classList.toggle("pr-clock-on", P.clock);
    if (clockEl) clockEl.textContent = P.clock ? clockText(new Date()) : "";
    return true;
  }
  window.ItdaPresent = { setShareSummary, setPenOnly, setNextPreview, setClock, setZoom: hostZoom, resetZoom, start, startBoard, boardDeck, boardBarWidth, stop, next, prev, jump, show, toggleGrid, setBlack, setNotes, setDock, setToc, setTocDock, closeLightbox, current, whiteboard, ink: () => ink, state: P,
    // inkView 는 청중 화면이 발표자 판서를 받아 그리는 view(ink.js view)다 — 머리 주석 「두 화면 발표」 판서 받기. ink.js 가 없으면 null
    inkView: inkViewOf,
    // inkHeld 는 판서 입력이 진행 중인가다(머리 주석 「펜만 판서」) — 호스트가 손가락 밀기를 버릴지 정할 때 묻는다.
    // 집기·확대 중 옮기기 동안에도 참이다(머리 주석 「집어 확대·돋보기」) — 그 입력도 밀기(장 넘김)가 아니다
    inkHeld: () => !!(P.on && ((ink && ink.held()) || pinch || pan)) };
})();
