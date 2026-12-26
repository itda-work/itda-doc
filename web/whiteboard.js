// whiteboard.js — 화이트보드 표면. 전역은 window.ItdaWhiteboard 다. 순수 함수·파일 형식은 wbcore.js(window.ItdaWbCore — 먼저 싣는다).
// 어느 화면(문서·발표) 위에서든 화면 전체를 덮는 끝없는 판을 열고 닫는다. 외부 라이브러리·네트워크 요청이 없다 — 판은 호스트 저장 계약으로만 나간다.
//
// 공개 함수
//   ItdaWhiteboard.open({ host?, id? }) → Promise<id|null>  표면(<div class="itda-wb" data-pr-overlay>)을 host.mount(없으면 document.body)에 붙이고
//       판을 읽는다. host 가 없으면 window.ItdaWhiteboardHost 다 — 그것도 없거나 store 가 없으면 거부한다(표면을 만들지 않는다).
//       id 가 없으면 이 페이지에서 그 store 로 마지막에 쓴 판, 그것이 목록에 없으면 고친 때가 가장 늦은 판, 목록이 비었으면 새 판을 만든다(store.create).
//       이미 열려 있으면 연 때의 Promise 를 그대로 돌려준다. data-pr-overlay 는 발표(present.js 「겹침 층」) 중에도 보이게 하는 표지다.
//       열기를 요청한 때부터 STORE_WAIT(8초) 안에 첫 판이 다 뜨지 않으면(list·load·create·새 판의 첫 save·목록 다시 읽기를 합쳐) 표면을 떼고
//       Promise 를 거부한다 — onClose({ unsaved, failed: true }) 를 부르고 안내는 호스트 몫이다(unsaved 는 아래 onClose 와 같다 — 보통 false,
//       새 판의 빈 본문 save 가 기한을 넘겼거나 앞 세션이 남긴 미저장 본문이 있으면 true). 기한 안에 온 list·load 실패는 예전처럼 읽기 전용으로 연다.
//   ItdaWhiteboard.close() → Promise<boolean>  진행 중 획을 확정하고 잠근 뒤 그 자리에서 지금 판을 기록기에 넣고, 저장이 확인되면 표면을 뗀다(true).
//       저장이 거부되면 처음 한 번은 닫지 않고 안내만 한다(false) — 한 번 더 닫으면 다시 저장해 보고, 또 거부되면 본문을 기록기(이 페이지의 메모리)에
//       남긴 채 닫는다(같은 store 객체로 같은 판을 다시 열면 그 본문으로 열고 다시 저장한다). 「처음 한 번」 은 저장이 한 번 되거나 판을 바꾸면 다시 센다.
//       닫기를 요청한 때부터 STORE_WAIT(8초) 안에 확인되지 않으면 첫 닫기라도 본문을 기록기에 남긴 채 닫는다(앞 일 — 전환 등 — 은 기다리지 않는다).
//       판에 좌표 범위 밖 점이 있어 본문을 만들지 못하면 닫지 않는다(false — 닫으면 판을 잃는다).
//   ItdaWhiteboard.isOpen() · ItdaWhiteboard.toggle(opts)(열렸으면 close, 아니면 open(opts))
//   ItdaWhiteboard.unsaved(store) → string[]  그 store 객체에서 저장 성공을 아직 확인하지 못한 기록기 본문이 있는 판 id 의 새 배열(차례에 뜻 없음).
//       동기·읽기 전용이다 — 저장을 시작하지도 기록기·저장소별 상태를 만들거나 바꾸지도 않는다. 표면이 열려 있는지와 상관없이 그 store 의 기록기를 모두 본다.
//       판별은 아래 「기록기」 의 미저장(가장 새 번호 > done — 도는 save 만 있어도, 그 뒤 더 새 스냅샷이 있어도 든다)이고, 삭제가 된 판(gone)은 뺀다.
//       「디스크에 없음」 이 아니라 「이 store 의 save 성공을 확인하지 못함」 이다. 엔진에만 있는 변경(아직 기록기에 넣지 않은 획 — 자동 저장을 기다리거나
//       본문을 만들지 못한 것)은 들지 않는다 — 열린 표면의 마지막 획까지 지키려면 close() 가 true 인 것을 먼저 확인한다. 이 페이지에서 쓴 적 없는
//       store 는 빈 배열이고, store 가 객체(함수 포함)가 아니면 TypeError 를 던진다.
//   ItdaWhiteboard.relay({ send, image?, max? }) → { stop(), reset() }  중계 출구(아래 「중계」). 다시 부르면 앞 출구를 멈추고 바꾼다. send 가 함수가 아니거나
//       max 를 주었는데 유한한 수가 아니면 TypeError 다(앞 출구는 멈추지 않는다).
//   ItdaWhiteboard.viewer({ mount?, image?, onView?, onState? }) → { apply(batchText), setFollow(bool), following(), close() }  보기 전용 화면(아래 「보기 전용 화면」).
//       표면이 열려 있으면 던지고, 뷰어가 열려 있는 동안 open 은 거부한다 — 한 페이지에 표면과 뷰어를 함께 띄우지 않는다고 가정한다(도구·색 prefs 를 같이 쓴다).
//   ItdaWhiteboard.memoryStore()  메모리 저장소(아래 store 계약을 그대로 따른다 — 시험·데모용, 페이지를 닫으면 사라진다).
//   ItdaWhiteboard.debug()  열린 동안의 엔진 손잡이(시험·진단용 — 계약 아님). 닫혀 있으면 null.
//
// 저장 계약(정본) — 호스트는 window.ItdaWhiteboardHost = { store, mount?, onOpen?, onClose?, format? } 를 준다(format 은 아래 「호스트 서식 함수」).
//   store 의 함수는 모두 Promise 를 돌려준다(값을 바로 돌려줘도 Promise.resolve 로 받는다). 던지거나 거부하면 실패로 본다.
//     list()            → [{ id, name, modified(ms), bytes }]   차례는 상관없다 — 표면이 고친 때 내림차순으로 정렬한다.
//     load(id)          → 파일 본문 문자열(wbcore.js 「파일 형식 v1」). 빈 문자열이면 빈 새 판으로 연다(create 가 빈 파일을 만드는 호스트를 위해).
//     save(id, text)    → { modified }                            text 는 serialize 결과다. 표면은 이 id 의 본문을 통째로 바꿔 쓴다고 본다.
//     create(name)      → { id }                                  표면은 만든 곧바로 빈 판 본문을 save 한다.
//     rename(id, name)  · duplicate(id) → { id } · trash(id)      trash 는 목록에서 빼는 것이다(휴지통 등 되살리기는 호스트 몫).
//   id 는 호스트가 정하는 불투명 문자열이다. 표면은 경로를 만들거나 해석하지 않는다. 이름·크기·숫자 범위의 최종 검사는 호스트 몫이다.
//   mount  표면을 붙일 요소(없으면 document.body). onOpen()·onClose({ unsaved, failed? })  표면을 붙인 뒤·뗀 뒤 한 번씩 부른다(예외는 삼킨다).
//       failed 가 true 면 처음 열기가 기한을 넘겨 표면을 뗐다는 뜻이다(open 의 Promise 도 거부한다).
//       unsaved 가 true 면 저장하지 못한 판 본문을 이 페이지의 메모리(기록기)에 남긴 채 닫았다는 뜻이다(호스트가 안내한다 — 페이지를 닫으면 사라진다).
//   호스트가 지킬 것(표면은 이것을 믿는다 — 어기면 아래 보장이 없다):
//     · 페이지가 사는 동안 같은 저장소에는 같은 store 객체를 준다. 저장 상태는 store 객체마다 따로라, 같은 저장소를 새 객체로 감싸 주면 앞 객체의
//       미저장 본문·도는 save 를 잇지 않는다(새 객체는 저장소의 본문으로 열고, 앞 객체의 늦은 save 가 그 뒤에 끝나면 덮을 수 있다).
//     · store 함수의 Promise 가 이루어지거나 거부되면 그 요청(쓰기)은 정말 끝났다 — 거부한 뒤 뒤에서 쓰기를 계속하지 않는다.
//     · 한 판은 한 실행 환경에서 한 편집자다 — 두 탭·두 페이지가 같은 판을 함께 고치는 것은 지키지 않는다(늦게 쓴 쪽이 이긴다).
//
// 기록기(저장 요청의 수명): store 객체마다, 판 id 마다 하나 — 세션(열린 표면)을 닫고 다시 열어도 이어진다. 세션은 스냅샷을 넣고(put) 지켜볼(watch) 뿐이다.
//   · put 은 기록기가 내는 단조 증가 번호를 돌려준다. 아직 내지 않은 스냅샷(want)은 가장 새 것 하나로 합친다. 같은 본문이면 번호를 새로 내지 않는다.
//   · 한 판의 store.save 는 늘 하나만 돈다(running — 부르기 전에 잡는다). 끝나면 done 을 그 스냅샷의 번호까지 올리고 더 새 want 를 곧바로 낸다.
//     번호 n 의 성공은 done ≥ n 이다(합친 중간 번호는 따로 쓰이지 않는다 — 「n 뒤의 가장 새 본문이 저장됐다」 는 뜻).
//   · 거부(동기 throw 포함)면 want 를 둔 채 멈춘다 — 스스로 되풀이하지 않고, 다음 변경·떠나기·다시 열기 때 retry 로 다시 낸다.
//   · 시간 넘김·세션 닫힘은 도는 save 를 건드리지 않는다 — 그 요청이 끝날 때까지 그 판의 다음 save 를 내지 않는다(앞지르면 늦은 save 가 덮는다).
//   · 미저장의 정본은 기록기다(가장 새 번호 > done). 그런 판을 다시 열면 그 본문으로 열고 다시 저장한다. 깨끗한 기록기는 도는 save·지켜보는 쪽·
//     연 세션·관리 작업이 없을 때 치운다. 삭제가 된 판의 기록기는 폐기한다(남은 본문을 버리고 옛 put·retry 를 받지 않는다).
//   · 폐기(gone)된 기록기를 든 표면은 잠겨 있다(불변식 — unlock 이 풀지 않는다). 삭제가 언제 되든(요청한 세션이 닫혔어도, 기한을 넘겨 늦게 되어도)
//     그 판을 지금 보고 있는 세션이 곧바로 받아(bury → buried) 진행 중 획을 확정하고 잠근 뒤 「이 화이트보드는 삭제되었습니다」 를 보이고, 도는 시도가
//     없으면 다음 판(남은 판 중 고친 때가 가장 늦은 판, 없으면 새 판)을 새 시도로 연다 — 시도가 있으면 그 시도가 끝난 뒤(end) 옮긴다.
//     삭제가 된 판에 삭제 전까지 그은 미저장 획(막혀 있어 저장하지 못한 것)은 삭제와 함께 버려진다 — 사용자가 그 판을 지우라고 했다.
// 떠나기·기다림: 떠나는 모든 길(닫기·전환·새 판·복제·삭제·숨김)은 그 자리에서 진행 중 그리기·지우기를 확정(commit)하고 — 떠나는 길이면 잠그고 —
//   본문을 기록기에 넣은(put) 뒤 기다림만 뒤로 보낸다. 자동 저장 타이머도 put 만 한다(앞 저장이 도는 동안이면 끝난 뒤 기록기가 낸다).
//   처음 열기·전환·새 판·삭제 뒤 다음 판 열기·닫기·관리 작업은 시도 하나다(한 번에 하나 — 닫기는 앞 시도를 밀어낸다). 시도마다 요청한 때부터
//   STORE_WAIT(8초) 하나의 기한이 있다(앞 저장 확인·list·save·load·create 와 새 판의 첫 save·목록 다시 읽기를 합쳐 — 새 판 만들기(newBoard)는 판을 보인
//   뒤의 첫 save·목록 읽기를 시도 밖에서 따로 기다린다). 처음 열기가 기한을 넘기면 표면을 닫고 open 을 거부한다(open). 삭제 뒤 다음 판 열기가 넘기면
//   잠근 채 「판을 열지 못했습니다」 와 목록을 보여 고르게 한다(늦은 load·create 는 버린다). 전환·새 판은 떠나는 판의 저장이 확인된 뒤에만 대상을 읽거나 만든다 — 저장이 거부되거나, load·create 가
//   실패하거나, 기한을 넘기면 원래 판에 남고(잠금을 풀고 안내) 그 시도의 늦은 load·show·unlock 은 버린다(시도 토큰). 닫힌 세션의 늦은 완료는 표면의
//   DOM·상태를 건드리지 않는다(세션 토큰 alive) — 저장 결과는 기록기가 받는다.
// 관리 작업(이름·복제·삭제): 시작 전에 관련 판(지금 판이면) 편집을 잠근다. 요청이 도는 동안 그 판의 기록기를 막아 새 save 를 내지 않는다 —
//   기한을 넘겨도(「결과를 확인하지 못했습니다」 안내) 그 요청이 끝날 때까지 막는다.
//   · 복제는 그 판의 기록기가 깨끗해진 뒤에만 부른다 — 미저장이면 다시 저장해 보고, 기한 안에 깨끗해지지 않으면 철회한다(뒤늦게 부르지 않는다).
//   · 삭제는 요청한 그 자리에서 기록기를 막고, 도는 save 가 끝난 뒤에만 부른다 — 기한 안에 시작하지 못하면 철회한다. 되면 기록기를 폐기하고
//     그 판을 보는 세션에 알린다(위 「기록기」 불변식).
//   · 이름 바꾸기가 되면 그 판의 본문 이름도 맞춘다(열린 판이면 엔진 상태로 put, 닫힌 판에 미저장 본문이 있으면 그 본문의 name). 판을 열 때는
//     목록(호스트)의 이름을 먼저 쓴다.
// 한계: 끝나지 않는 save 가 있으면 그 판의 새 본문은 저장되지 않고 기록기(메모리)에만 있다(안내한다). 페이지를 닫으면 미저장 본문은 사라진다.
//   두 탭 동시 편집·store 객체 교체는 지키지 않는다(위 「호스트가 지킬 것」). 기한을 넘긴 create 가 늦게 이루어지면 호스트에 빈 판이 남을 수 있다.
//   숨겨져 멈춘 페이지·막힌 메인 스레드에서 8초 기한이 벽시계대로 지켜진다고 보장하지 않는다.
// 잠금: 판을 바꾸는 동안(떠나기 시작부터 새 판이 다 뜰 때까지 — 전환·새 판·지금 판 삭제·처음 열기), 지금 판의 관리 작업 동안, 닫는 동안,
// 지금 판이 삭제된 뒤(다음 판이 뜰 때까지 — 다음 판 열기가 기한을 넘기면 목록에서 고를 때까지) 표면은
// 「여는 중」·「닫는 중」 등을 보이고 그리기·지우기·되돌리기·배경 바꾸기·그림·글상자 넣기·옮기기·지우기를 받지 않는다(이동·확대는 된다 — 펜·마우스 끌기도 이동.
// 잠글 때 진행 중 그림 조작은 확정하고 고르기를 푼다).
//
// 저장 때(save): 판이 바뀐 뒤 SAVE_QUIET(2초) 조용하면, 그리고 판 전환·새 판·복제·닫기·visibilitychange(hidden)·pagehide 때(숨김은 처리기 안에서
// 곧바로 commit·put 한다). 저장이 확인됐을 때 자동 저장을 기다리는 변경이 있으면 2초를 기다리지 않고 곧바로 한 번 더 한다.
// 자동 저장(2초 타이머)과 그 「곧바로 한 번 더」 는 포인터를 쥔 그리기·지우기·그림 조작 중(엔진 busy)이면 부르지 않고 미룬다 — 쓰는 중 획을
// 끊지 않는다(뗀 뒤의 변경이 타이머를 새로 건다). 글상자 입력 중(입력 칸이 열림)에도 같이 미룬다 — 입력 칸을 닫지 않는다(입력을 끝내면 그 변경이
// 타이머를 새로 걸고, 바뀐 것이 없어도 미룬 타이머가 2초마다 다시 본다). 떠나는 길·숨김은 미루지 않고 그 자리에서 진행 중 획을 확정한다. 실패하면 표면 위 한 줄 안내(.itda-wb-note)를 보이고 판은 화면과 기록기에 그대로 두며, 다음 변경 때 다시 한다.
// 판에 좌표 범위 밖 점이 있어 본문을 만들지 못하면(wbcore serialize — 내부 불변식이 깨졌을 때) 저장을 멈추고 판은 엔진에 둔 채 안내한다.
// 저장소 구분: 기록기·마지막 판·미리보기 캐시는 store 객체마다 따로다 — 같은 id 를 쓰는 두 store 가 섞이지 않는다.
// 미리보기: 다른 판은 본문을 읽어 작은 canvas 에 그리고 그 canvas 만 캐시한다(store 마다 최대 40개, 오래 쓰지 않은 것부터 버림, 같은 판 요청은 하나로).
//   그림은 하나씩 디코드해 그리고 곧바로 close 한다 — 디코드가 안 되는 그림은 옅은 사각형이다.
// 상한: 판 하나는 wbcore LIMIT(획·점·그림 수·그림 바이트) 안, 진행 중 획 하나는 STROKE_PTS(2만) 점까지 — 닿으면 그 획을 끝내고 안내한다(떼고 다시 그어야 새 획).
//   든 bitmap 의 화소 합 상한은 없다 — 판의 그림 200개(LIMIT.images)와 되돌리기·다시 하기 더미에서 닿는 지운 그림까지, 그림 하나는 긴 변 IMG_SIDE(2000px)
//   까지다(파일에서 읽은 큰 그림도 디코드할 때 줄여 든다 — 줄이지 못하면 원래 크기). 화면 밖 그림의 bitmap 도 놓지 않는다.
// CSP: style 속성 문자열·HTML 문자열을 쓰지 않는다(CSSOM 대입 el.style.x = … 과 클래스만 — style-src 'self' 에서 된다).
//   그림은 data URL 을 fetch·<img src> 로 읽지 않고 blob URL 도 만들지 않는다 — base64 를 바이트로 풀어 Blob → createImageBitmap(아래 「그림」).
// 「바뀜」 은 획·배경·이름·그림(넣기·옮기기·크기·지우기)·글상자(넣기·고치기·옮기기·폭·테마·지우기·호스트 format 이 칠한 조각)다. 보기(이동·확대)만 바뀐 것은 저장을 부르지 않고 다음 저장·전환·닫기 때 함께 싣는다.
// 읽기 전용 — 파일의 v 가 이 판보다 크거나, 본문을 읽지 못했으면(형식·검증 실패, load 실패) 보기만 하고 그리기·배경 바꾸기·그림 넣기·옮기기·저장을 하지 않는다.
//
// 입력(엔진 — 화이트보드 기획 ⓪ 스파이크 시제품 wb.js 그대로): Apple Pencil(pen) = 그리기(필압 굵기), 손가락 하나 = 이동, 둘 = 오므려 확대·이동,
// 펜으로 쓰는 중 닿은 손가락(손바닥)과 펜이 닿은 순간 이미 닿아 있던 손가락은 뗄 때까지 무시, 마우스 끌기 = 그리기(속도 굵기), 휠 = 이동,
// ⌃·⌘+휠(트랙패드 오므리기)·Safari gesture = 커서 기준 확대, Space+끌기·가운데 단추 = 이동. 좌표 지킴이: coalesced 점이 앞 점과 이 사건의 자리에서
// 크게 벗어나면, 예측(predicted) 점이 마지막 점에서 PRED_MAX_PX 넘게 떨어지면 버린다. 예측 꼬리는 펜에만 쓴다(마우스·손가락은 쓴 자리만).
// 점은 쓴 그대로 저장하고(평활 없음), 그릴 때만 curve(centripetal Catmull-Rom — 받은 점을 그대로 지난다)로 잇는다.
// 좌표 범위: 보기는 화면 전체가 ±COORD_MAX 안이도록 묶는다(wbcore boundView — 이동·확대·크기 바꾸기·판 읽기). 그래도 범위 밖 점(화면 밖으로 붙잡은
// 포인터 등)이 오면 — 쓴 점·coalesced·뗀 자리 어느 길이든 — 그 획을 거기서 끝내고 안내한다(다시 들어와도 잇지 않는다). 첫 점부터 밖이면 획을 만들지 않는다.
// 범위 밖 예측 꼬리는 그리지 않는다.
// 그림: 판에 그림을 넣는다 — ⌘V(paste 사건 — 입력 칸에 초점이 없을 때 클립보드의 첫 image/* 하나, 그림이 없으면 글상자 — 아래 「붙여넣기」)와
//   도구 막대 「그림」(<input type="file" accept="image/*"> — iPad 에는 ⌘V 가 없다). 넣을 때 디코드(createImageBitmap) → 긴 변이 IMG_SIDE(2000px)를
//   넘으면 줄임 → 다시 인코드(투명 화소가 있으면 PNG, 없으면 JPEG 0.85) → 바이트가 IMG_BYTES(1.5MB)를 넘으면 긴 변을 0.75 배씩 줄여 다시(4번까지 —
//   그래도 넘으면 넣지 않고 안내). 판 하나의 그림 수·바이트 합 상한(wbcore LIMIT.images 200·imageBytes 24MB)을 넘으면 넣지 않고 안내한다.
//   놓는 자리는 화면 가운데, 처음 크기는 화면 px 로 긴 변 IMG_SHOW_PX(480 — 원래 그림이 더 작으면 원래 크기)이고 왼쪽 위와 폭을 격자(GRID 32 판 단위)에
//   맞춘다(높이는 비율대로). 넣은 뒤 고르기 도구로 바꾸고 그 그림을 고른다. 읽기 전용·잠금이면 넣지 않는다. 그림은 판 파일 안에 들어간다(wbcore
//   「images」 — 저장·복제는 본문을 따른다). 붙여넣은 그림은 판 본문으로만 나간다(네트워크 요청이 없다). 그림은 늘 획 아래에 그린다(그 위에 쓴다 —
//   그림 층이 획 층 아래다. 옮기기·크기 조절 중에도 그림끼리·획과의 차례는 같다).
// 고르기 도구(V): 그림을 누르면 고른다(테두리 + 네 귀 손잡이 — 화면 px 크기). 빈 곳을 누르면 풀고, 펜·마우스로 빈 곳을 끌면 판 이동이다.
//   겹친 그림은 나중에 넣은 것이 잡힌다. 몸통 끌기 = 옮기기(왼쪽 위가 격자에 붙는다), 귀 끌기 = 크기(비율을 지키고 맞은편 귀는 고정, 폭이 격자 배수 —
//   최소 격자 한 칸). 결과가 저장할 수 있는 자리(x·y·x+w·y+h 가 좌표 범위 안, w·h 가 IMG_MIN 이상)인 것이 격자보다 먼저다 — 고정한 귀를 둔 채
//   그런 결과가 없으면(좌표 끝의 작은 그림 등) 그 움직임은 적용하지 않고, 뗄 때도 한 번 더 보아 아니면 제자리로 둔다. 옮기기·크기 조절 동안은 바탕이 격자가 아니어도 옅은 격자를 보인다. 고른 그림 옆 「지우기」·Delete·Backspace 로 지운다.
//   그림 조작은 펜·마우스다 — 손가락 하나는 고르기 도구에서도 이동이고, 고르기 도구일 때에 한해 그림(손잡이) 위에서 시작한 손가락 하나만 그림 조작이다
//   (펜이 없는 기기를 위해 — 빈 곳을 톡 치면 고르기를 푼다). 두 손가락은 확대(하던 그림 조작은 제자리로). 지우개는 그림을 지우지 않는다.
//   넣기·옮기기·크기·지우기는 저마다 되돌리기 한 단계다. 끌기 동안은 저장하지 않는다(뗀 뒤 자동 저장 타이머로).
// 글상자(화이트보드 글상자 기획): 판에 글을 놓는다 — 파일 형식은 wbcore 「texts」(kind plain·code·md·rich, 원문 src 와 서식 조각 spans).
//   · 글 도구(T·도구 막대 「글」): 펜·마우스로 누른 자리(손가락은 톡 친 자리)에 입력 칸(textarea .itda-wb-edit)을 띄운다 — 글상자 위면 그것을 고친다.
//     글상자 위에서 누른 채 TEXT_DRAG_PX(포인터 종류마다 화면 px) 넘게 움직이면 고치지 않고 옮긴다(고르기 도구의 몸통 끌기와 같은 옮기기 — 손가락도 같다).
//     그 안에서 떼면 고친다. 글 도구에서 글상자 위의 커서는 옮기기 꼴(.over-text)이다.
//     입력 칸 밖을 누르거나(그 누름은 판에 넘기지 않는다) Esc·⌘Enter 로 끝낸다. 비었거나 공백뿐인 새 글은 넣지 않고, 고친 글을 다 비우면 그 글상자를 지운다.
//     입력 중의 키는 단축키가 아니다(글자·Enter 줄 바꿈·⌘Z 는 칸의 기본 동작) — 한글 조합 중(isComposing·keyCode 229)의 Esc·Enter 는 조합이 받는다.
//     새 글의 처음 크기는 화면 px 로 글자 TEXT_FS_PX(20)·폭 TEXT_W_PX(420)이고, 판을 바꾸거나 잠그거나 저장할 때 입력 중인 글은 그 자리에서 넣는다(끝낸다).
//   · 고르기 도구(V)에서 글상자를 누르면 고르고(테두리 + 좌우 폭 손잡이), 몸통 끌기 = 옮기기(왼쪽 위가 격자에 붙는다), 손잡이 끌기 = 폭(맞은편 가장자리 고정,
//     글자 두 개 이상), 두 번 누르기 = 고치기, 「지우기」·Delete·Backspace = 지우기. 글상자는 그림 위에 그리므로 그림보다 먼저 잡힌다(고른 그림의 귀 손잡이는 그보다 먼저).
//   · 고치기: code·md 는 종류를 지키고 조각을 비운 뒤 호스트 format 으로 다시 칠한다. rich·plain 은 원문을 바꾸면 서식 없는 plain 이 된다(rich 의 서식 조각은
//     원문 자리에 묶여 있어 고친 뒤에는 맞지 않는다 — 원문을 바꾸지 않고 끝내면 서식 그대로).
//   · 넣기·고치기·옮기기·폭·테마·지우기는 저마다 되돌리기 한 단계다(호스트 format 이 칠한 것은 단계를 만들지 않고 그 원문의 되돌리기 값에도 채운다).
//   · 그리기 층: 그림 층 canvas 에 그림 다음으로 그린다 — 그림 위·획 아래. 배치(줄 바꿈)는 폭 w 에서 공백으로 끊고 넓은 글자(한글·한자 등)는 글자마다 끊을 수 있다.
//     code·글상자별 테마가 있는 글상자는 테마 바탕(panel)을 깐다. 글상자 수·글자 합 상한(wbcore LIMIT.texts·textChars)을 넘으면 넣지 않고 안내한다.
// 붙여넣기(그림이 없는 클립보드): text/plain·text/html·vscode-editor-data 를 읽어 차례대로 판정한다(clipText) — ① VS Code → code(그 언어)
//   ② 코드로 보이는 HTML(<pre> 또는 고정폭 글꼴 + white-space: pre 인 글자가 보이는 글자의 80% 이상) → code ③ ``` 펜스 하나뿐 → code(펜스 언어, 펜스 줄은 뺀다)
//   ④ md 표지 점수 2 이상(wbcore mdScore — 제목·펜스·표 2점, 목록·인용·굵게·링크 1점) → md ⑤ 서식 있는 HTML → rich ⑥ 그 밖 → plain(코드처럼 보이면 — wbcore looksCode — code).
//   HTML 은 DOMParser 로 읽고 만든 문서를 화면에 붙이지 않는다(스크립트가 돌지 않는다). 옮기는 서식은 태그 b·strong·i·em·u·ins·s·strike·del·code·kbd·tt·font·h1~h6
//   와 inline style 의 color·background-color·font-family·font-size·font-weight·font-style·text-decoration 뿐이다(흰 바탕은 버린다). 넣는 자리는 화면 가운데이고
//   (처음 폭은 가장 긴 줄이 들 만큼 — 화면 px TEXT_W_PX~PASTE_W_MAX_PX(900)), 넣은 뒤 고르기 도구로 바꾸고 그 글상자를 고른다. 읽기 전용·잠금이면 넣지 않고,
//   한 상자 TEXT_MAX(2만 글자)를 넘으면 넣지 않고 안내한다. 입력 칸(글상자 입력·이름 고치기)에 붙이면 칸의 기본 동작이다.
// 테마: 내장 THEMES 여섯(GitHub·One·Solarized 의 Light·Dark — 이름만 빌린 자체 색표). 색은 테마 × 토큰 종류(조각 k — code 는 hl-*, md 는 md-*)로 그릴 때 정한다
//   (파일에는 종류만 — 배경·테마를 바꾸면 다시 칠한다). 테마를 정하지 않은 글상자는 판 배경의 기본(어두운 판 테마·밝은 판 테마 — 격자 판은 밝은 판)을 따르고,
//   plain·md 글도 그 테마의 본문 색이다. 도구 막대 「테마」 팝오버에서 두 기본(이 기기의 브라우저 저장소에 기억 — 쓰지 못하면 이 페이지 동안만)과 고른 글상자의
//   테마(「기본」 = 판을 따름)를 고른다. rich 의 글자 색은 조각 색 그대로 쓰되 뒤 바탕(조각 바탕, 없으면 판·panel 바탕)과의 대비가 CONTRAST_MIN(3) 아래면
//   흰색·검정 쪽으로 섞어 그린다(wbcore fixContrast — 파일의 색은 바꾸지 않는다).
// 글꼴: 조각의 f 는 글꼴 이름 문자열이다 — 그릴 때 CSS 목록(f, 그 뒤 본문 FONT_BODY 또는 고정폭 FONT_MONO)으로 쓰므로 그 기기에 없는 글꼴은 다음 것으로 그린다.
//   본문 목록은 Pretendard(itda-markdown web/fonts — 그 @font-face 를 실은 화면에서)가 먼저다.
// 호스트 서식 함수(선택): ItdaWhiteboardHost.format({ kind: "code"|"md", lang, src }) → { lang?, spans: [{ n, k }] } (값이나 Promise). code·md 글상자를 넣거나
//   고칠 때 부른다 — 원문 말고 경로·판 id 를 넘기지 않는다. 받은 조각은 wbcore checkSpans 로 검사하고(틀리면 버린다) 그사이 원문이 바뀌었거나 판을 떠났으면 버린다.
//   없거나 실패·FORMAT_WAIT(3초)를 넘기면 칠하지 않은 채 둔다(판은 그대로 쓴다). 칠한 조각은 판 파일에 실린다(다른 호스트·뷰어도 같은 색 분류).
// 키(열린 동안 — 창 붙잡기 단계에서 표면이 먼저 받고 아래 화면으로 보내지 않는다): P 펜 · H 형광펜 · E 지우개 · V 고르기 · T 글 · Delete·Backspace 고른 그림·글상자 지우기 ·
// ⌘Z(Windows Ctrl) 되돌리기 · ⇧⌘Z·⌘Y 다시 하기 · ⌘V 붙여넣기(이 키만 기본 동작을 막지 않는다 — paste 사건이 와야 한다) · [ ] 이전·다음 판(목록 차례) · W 닫기 ·
// Esc 한 겹씩(고른 그림 풀기 → 이름 고치기·삭제 확인 → 목록 → 팝오버 → 닫기) · Space 누른 채 끌기 = 이동.
// 포인터·휠·터치·클릭도 표면 안의 것은 창 붙잡기 단계에서 표면이 처리하고 전파를 멈춘다(아래 화면의 처리기는 받지 않는다).
//
// 중계(relay) — 강사의 판을 다른 화면(보기 전용 화면)으로 내보낸다. 묶음 형식은 wbcore.js 「중계 묶음 v1」 이 정본이다.
//   · 걸지 않으면 연산을 만들지 않는다(엔진 갈고리는 출구가 없으면 아무 일도 하지 않는다). 걸려 있는 동안:
//     표면이 닫혔거나 첫 판이 뜨기 전이면 k "off" 를 한 번, 판이 보이면(처음 열기·전환·새 판·삭제 뒤 다음 판 — show) k "reset" 을, 판이 바뀌면 증분("")을 낸다.
//     읽기 전용으로 연 판(못 읽은 판은 빈 판)도 보이는 그대로다. 바뀐 뒤 RELAY_MS(100ms) 모아 낸다 — 보기는 그사이 마지막 값 하나, 넣었다 뺀 획은 나가지 않는다.
//   · 획은 손을 뗀 뒤 확정된 것만(push — 긋는 중의 점은 보내지 않는다), 지우개는 뗀 뒤 한 번에, 되돌리기·다시 하기로 돌아온 획·그림은 같은 id 로 다시 넣는다
//     (겹침 차례가 id 차례라 원래 자리에 든다). 획·그림의 id 는 엔진의 id 다(판을 열 때마다 1 부터 — 그때 reset 이 나간다).
//   · send(batchText) 는 값이나 Promise 를 돌려준다 — 앞 호출이 끝나야 다음을 부르고, 기다리는 동안의 연산은 다음 묶음에 합친다. "full" 이면 곧바로 reset 을 다시 낸다.
//     거부·던짐은 삼키고 멈춘다 — 다음 바뀜(획·배경·이름·그림·보기·판 전환·닫기·reset()) 때 reset 부터 다시 한다. 중계는 그리기·저장과 묶이지 않는다(타이머 뒤에서 돈다).
//   · image(hash, bytes, mime) 는 그림 파일 바이트(Uint8Array)를 그 그림을 처음 가리키는 묶음의 send 보다 먼저 한 번 넘긴다(같은 해시는 이 출구에서 다시 넘기지 않는다).
//     Promise 면 끝난 뒤 send 한다. 실패하면 send 와 같이 멈추고, 다음 바뀜 때 reset 과 함께 다시 넘긴다. image 가 없으면 연산(해시)만 나간다.
//     해시는 sha-256(wbcore sha256Hex)이고 그림 객체마다 한 번 센다(그림 하나 1.5MB 에 수십 ms — 판을 열 때 그림이 많으면 첫 reset 이 그만큼 늦다).
//   · 묶음 하나는 출구의 상한(UTF-8 바이트 — 아래 max) 안이다 — 큰 판의 reset 은 여러 묶음(첫 묶음만 reset), 한 묶음에 들지 않는 획은 s 와 a 여럿으로,
//     긴 빼기 목록은 d·x 여럿으로 나뉜다. 내기 전에 묶음마다 크기를 재고, 넘으면 내지 않는다(다음 바뀜 때 reset 부터 — 위 「거부·던짐」 과 같다).
//   · max 는 출구마다의 묶음 상한이다(프레임이 작은 전송로용). 주지 않으면(undefined) BATCH_MAX(192KB)다. 준 값이 유한한 수가 아니면(문자열·null·NaN·
//     Infinity) TypeError 를 던진다 — 앞 출구를 멈추기 전에 검사하므로 던져도 앞 출구는 그대로 돈다(전송로 상한을 조용히 192KB 로 넘기지 않는다).
//     유한한 수는 정수로 내리고 RELAY_MIN(8KB)~BATCH_MAX 로 눌러 쓴다(8KB 보다 작으면 8KB, 192KB 보다 크면 192KB). 하한 8KB 는 가장 긴 나누지 않는
//     연산 하나(이름 NAME_MAX 글자를 실은 h)와 봉투가 들고, 획의 점 하나·id 하나가 조각(max − RELAY_ROOM)에 드는 크기다.
//   · image 는 없어도 된다 — 그때는 그림 바이트를 넘기지 않고 자리 연산(i·g·x)만 낸다.
//   · 글상자는 t(넣기·내용이 바뀌면 같은 id 를 통째로 바꾼다)·tg(자리·폭만 바뀜)·tx(빼기)다. 한 묶음에 들지 않는 글상자는 t 하나와 ta(원문·조각 이어 붙이기) 여럿으로
//     나뉜다(원문은 서로게이트 쌍을 가르지 않는 자리에서 끊는다). 이 연산을 모르는 옛 받는 쪽은 parseBatch 가 건너뛰어 글상자 없이 그린다.
//   · 증분 안의 차례는 빼기(d·x·tx) → 자리(g·tg) → 넣기(i·s·a·t·ta) → 머리(h) → 보기(v)다 — 받는 쪽이 쥔 것은 빼는 동안은 앞 판의 부분집합, 넣는 동안은 최종 판의 부분집합이라 두 판이 상한 안이면 중간도 상한 안이다
//     (상한에 찬 판에서 지우고 곧바로 그어도 받는 쪽이 새 획을 버리지 않는다). reset 은 머리 → 그림 → 글상자 → 획 → 보기다.
//   · reset() 은 다음 묶음을 reset 으로 한다(중간에 붙은 받는 쪽 — 호스트가 부른다). stop() 은 그 뒤로 아무것도 내지 않는다(도는 send 는 끝까지 둔다).
//   · 전달 계약: 받는 쪽은 낸 차례대로 한 번씩 받는다고 본다(연산에 순번이 없다 — 빠지거나 다시 온 묶음은 가려내지 못한다). 빠졌으면 호스트가 reset() 으로 되돌린다.
// 보기 전용 화면(viewer) — store·목록·도구 막대 없이 엔진을 읽기 전용으로 쓴다(이동·확대와 판 이름표만). mount(없으면 document.body)를 채운다.
//   · apply(batchText) → true(적용함) · false(읽지 못함 — 꼴이 틀림·형식 v 가 다름) · "resync"(앞 상태와 어긋남 — reset 전의 증분, 없는 획에 잇기·없는 그림 옮기기).
//     true 가 아니면 호스트는 보내는 쪽에 reset 을 청한다 — false 뒤로는 reset(또는 off)을 받을 때까지 증분에 "resync" 를 돌려준다. 예외를 밖으로 던지지 않는다.
//     받은 값은 믿지 않는다 — wbcore parseBatch 의 검사(좌표·굵기·색·z·mime·해시)를 거치고 하나라도 틀리면 그 묶음 전체를 버린다. 판 상한(LIMIT 획·점·그림 수)을
//     넘는 넣기는 그 연산만 버린다(true — 글상자 수·글자 합 상한도 같다). 판 이름은 textContent 로만 넣는다. 글상자는 판과 같이 그리고(테마는 이 화면의 기본),
//     ta·tg 가 없는 글상자를 가리키면 "resync" 다.
//   · image(hash) → Blob|바이트|null(Promise 여도 된다) — 그림 바이트를 호스트에서 받아 createImageBitmap 으로 디코드한다(null·실패면 옅은 자리 표시 상자).
//   · 따라가기: 처음엔 따라간다 — 강사가 보는 영역(보기 연산 v 의 x·y 와 W/z × H/z)이 내 화면에 다 들어오게 맞춘다(비율이 달라도 잘리지 않는다, 배율은 ZMIN~ZMAX).
//     내가 이동·확대하면 풀린다 — onView(false). setFollow(true) 는 곧바로 다시 맞춘다 — onView(true). 「강사 보기로」 단추는 호스트 몫이다(following()).
//   · onState({ on, name }) 은 켜짐(reset)·꺼짐(off)·이름이 바뀔 때 부른다. close() 는 떼고 그 뒤 apply 는 false 다.
(function () {
  "use strict";
  const C = window.ItdaWbCore;
  const TILE = 512;              // 타일 한 변(장치 px)
  const MAX_TILES = 140;         // 두 단계 합쳐 캐시 상한(512² × 4B = 1MB 씩)
  const BAKE_BUDGET = 8;         // 프레임마다 타일 굽기 시간 예산(ms)
  const ZOOM_SETTLE = 160;       // 배율이 이만큼(ms) 멈추면 새 단계로 다시 굽는다
  const MIN_STEP_PX = 1;         // 앞 점과 화면 px 로 이보다 가까운 점은 거른다(확대와 무관)
  const ERASE_PX = 10;           // 지우개 반지름(화면 px)
  const PRED_MAX_PX = 40;        // 예측 꼬리가 마지막 점에서 뻗을 수 있는 화면 px
  const FINGER_DRAW = false;     // 손가락 하나로 그리기(시제품의 토글 — 제품은 꺼 둔다: 손가락 하나는 이동)
  const WIDTHS = { pen: [2, 4, 8], hl: [14, 24, 40] }, WIDTH_RANGE = { pen: [1, 20], hl: [6, 80] }; // 굵기 3단·막대 범위(화면 px — 그릴 때 배율로 판 단위가 된다)
  const COLORS = ["ink", "#ff453a", "#ff9f0a", "#ffd60a", "#30d158", "#0a84ff", "#bf5af2", "#ff4fa3"]; // 0 「잉크」 는 바탕을 따른다
  const GRID = 32;               // 격자 칸(판 단위)
  const SAVE_QUIET = 2000;       // 바뀐 뒤 이만큼(ms) 조용하면 저장한다
  const THUMB_W = 160, THUMB_H = 100, THUMB_MAX = 20000; // 목록 미리보기 크기(CSS px)·그리는 획 상한
  const THUMB_CACHE = 40;        // 미리보기 캐시 상한(store 마다 — 넘으면 오래 쓰지 않은 것부터 버린다)
  const STORE_WAIT = 8000;       // store 요청 하나를 기다리는 끝(ms) — 넘으면 실패로 본다(머리 주석 「기다림」)
  const STROKE_PTS = 20000;      // 진행 중 획 하나의 점 상한 — 닿으면 그 획을 끝낸다(떼고 다시 그어야 새 획)
  const IMG_SIDE = 2000;         // 넣는 그림의 긴 변 상한(px) — 넘으면 줄여 다시 인코드한다
  const IMG_BYTES = 1.5 * 1024 * 1024; // 그림 하나의 인코드 바이트 상한 — 넘으면 긴 변을 IMG_SHRINK 배씩 줄여 다시(IMG_RETRY 번까지)
  const IMG_SHRINK = 0.75, IMG_RETRY = 4, IMG_JPEG_Q = 0.85;
  const IMG_SHOW_PX = 480;       // 넣은 그림의 처음 크기 — 화면 px 로 긴 변 최대(원래 크기가 더 작으면 원래 크기)
  const HANDLE_PX = 5;           // 고른 그림 귀 손잡이 반 변(화면 px — 확대와 무관)
  const HIT_PX = { mouse: 10, pen: 14, touch: 24 }; // 손잡이를 잡는 반지름(화면 px)
  const TEXT_DRAG_PX = { mouse: 4, pen: 6, touch: 8 }; // 글 도구에서 글상자를 누른 채 이만큼(화면 px) 넘게 움직이면 고치기가 아니라 옮기기
  const BG_NAMES = { dark: "검정", light: "흰색", grid: "격자" };
  const SAVE_FAIL = "저장하지 못했습니다 — 판은 이 화면에 그대로 있고, 다음에 바꾸면 다시 저장합니다.";
  const RANGE_FAIL = "판에 좌표 범위 밖의 점이 있어 저장하지 못했습니다 — 판은 이 화면에 그대로 있습니다(마지막 획을 되돌린 뒤 다시 해 보세요).";
  const IMG_READ_FAIL = "그림을 읽지 못해 넣지 않았습니다.";
  const IMG_BIG_FAIL = "그림을 줄여도 " + IMG_BYTES / 1024 / 1024 + "MB 를 넘어 넣지 않았습니다.";

  // 도구·색·굵기는 판이 아니라 사람의 것이다 — 페이지가 살아 있는 동안 판을 바꾸거나 닫았다 열어도 기억한다(도구마다 따로).
  const prefs = { tool: "pen", color: { pen: 0, hl: 3 }, width: { pen: 4, hl: 24 } };
  let S = null;                  // 열린 표면(세션)

  // ---- 기록기(머리 주석 「기록기」) — 저장 요청의 수명은 세션이 아니라 여기 있다. 세션은 넣고(put·retry) 지켜볼(watch) 뿐이다.
  // 저장소마다 따로 두는 것(store 객체가 열쇠 — 같은 id 를 쓰는 두 저장소가 섞이지 않는다. 객체가 바뀌면 잇지 않는다):
  //   lastId  이 페이지에서 그 저장소로 마지막에 쓴 판 · recs  id → 기록기 · thumbs  id → { modified, canvas } 목록 미리보기(그린 결과만)
  //   seq  기록기 번호(receipt)를 내는 단조 증가 수 — 저장소 하나에서 줄지 않는다(세션을 닫고 다시 열어도 이어 센다)
  const bags = new WeakMap();
  function bagOf(store) {
    let b = bags.get(store);
    if (!b) bags.set(store, (b = { store, lastId: null, recs: new Map(), thumbs: new Map(), seq: 0 }));
    return b;
  }
  // 기록기 r(판 하나): want  { text, n } 아직 내지 않은 가장 새 스냅샷(새 put 이 덮어 합친다) · running  { text, n } 지금 도는 store.save(하나뿐)
  //   done  끝난 스냅샷의 번호 중 가장 큰 것 · saved  저장소에 있다고 아는 본문(같은 본문 put 은 번호를 새로 내지 않는다) · halted  거부 뒤 멈춤
  //   blocked  관리 작업(이름·복제·삭제)이 막은 수 — 0 이 아니면 새 save 를 내지 않는다 · editors  이 판을 연 세션 수 · gone  삭제됨(put·retry 를 받지 않는다)
  //   waiters  지켜보는 쪽(watch·idle)
  function recOf(B, id) {
    let r = B.recs.get(id);
    if (!r) B.recs.set(id, (r = { B, id, want: null, running: null, done: 0, saved: null, modified: NaN, bytes: 0, halted: false, blocked: 0, editors: 0, gone: false, waiters: new Set() }));
    return r;
  }
  const latest = r => (r.want ? r.want.n : r.running ? r.running.n : r.done);
  // dirty 는 저장하지 못한 본문이 있는가다(미저장의 정본 — 가장 새 번호가 done 보다 크다). latestText 는 그 본문이다.
  const dirty = r => !!r && !r.gone && latest(r) > r.done;
  const latestText = r => (r.want ? r.want.text : r.running ? r.running.text : null);
  // prune 은 깨끗하고 쉬는 기록기(도는 save·지켜보는 쪽·연 세션·관리 작업이 없다)를 치운다. 미저장 기록기는 치우지 않는다.
  function prune(r) {
    if (!dirty(r) && !r.running && !r.waiters.size && !r.editors && !r.blocked && r.B.recs.get(r.id) === r) r.B.recs.delete(r.id);
  }
  // put 은 스냅샷 text 를 넣고 번호를 돌려준다 — 같은 본문이면 새 번호를 내지 않는다(이미 저장됐으면 done). 삭제된 판이면 0.
  // 멈춘(거부 뒤) 기록기는 put 만으로 다시 움직이지 않는다 — retry 가 따로다.
  function put(r, text) {
    if (r.gone) return 0;
    let n;
    if (r.want && r.want.text === text) n = r.want.n;
    else if (!r.want && (r.running ? r.running.text === text : r.saved === text)) return latest(r);
    else r.want = { text, n: (n = ++r.B.seq) };
    pump(r);
    return n;
  }
  function retry(r) { if (r.gone) return; r.halted = false; pump(r); }
  // pump 는 want 를 store.save 로 낸다 — running 은 부르기 전에 동기로 잡는다(한 판에 save 하나). 끝나면 done 을 그 스냅샷 번호까지 올리고,
  // 더 새 want 가 있으면 곧바로 다음을 낸다. 거부(동기 throw 포함)면 want 를 둔 채(더 새 것이 없으면 그 스냅샷을 다시 want 로) 멈춘다.
  // 시간 넘김·세션 닫힘은 running 을 건드리지 않는다 — 끝날 때까지 다음 save 를 내지 않는다.
  function pump(r) {
    if (r.running || !r.want || r.halted || r.blocked || r.gone) return;
    const job = r.running = r.want;
    r.want = null;
    let p;
    try { p = r.B.store.save(r.id, job.text); } catch (e) { p = Promise.reject(e); }
    Promise.resolve(p).then(res => {
      r.running = null;
      if (job.n > r.done) r.done = job.n;
      r.saved = job.text; r.bytes = job.text.length;
      r.modified = res && Number.isFinite(res.modified) ? res.modified : Date.now();
      for (const w of [...r.waiters]) if (w.idle || r.done >= w.n) w.fin("ok");
      pump(r);
      prune(r);
    }, () => {
      r.running = null;
      if (!r.want && !r.gone) r.want = job;
      r.halted = true;
      for (const w of [...r.waiters]) w.fin(w.idle || r.done >= w.n ? "ok" : "fail"); // 멈췄으니 기다리던 번호는 모두 실패다(다음 retry 의 관찰자는 따로 본다)
    });
  }
  // watch 는 번호 n 이 저장됐는가를 at(nowMs 기준 시각)까지 본다 → "ok"(done ≥ n)·"fail"(거부·삭제)·"timeout". idle 은 도는 save 가 끝나기를 본다.
  // 지켜보기를 그만둬도(시간 넘김) 기록기는 그대로 돈다.
  function watch(r, n, at) { return r.done >= n ? Promise.resolve("ok") : r.gone ? Promise.resolve("fail") : waitRec(r, { n }, at); }
  function idle(r, at) { return r.running ? waitRec(r, { idle: true }, at) : Promise.resolve("ok"); }
  function waitRec(r, w, at) {
    return new Promise(res => {
      const t = setTimeout(() => w.fin("timeout"), Math.max(0, at - nowMs()));
      w.fin = v => { if (!r.waiters.delete(w)) return; clearTimeout(t); res(v); prune(r); };
      r.waiters.add(w);
    });
  }
  // bury 는 삭제된 판의 기록기를 폐기한다 — 남은 본문을 버리고 옛 put·retry 를 받지 않는다(같은 id 가 다시 쓰이면 새 기록기다).
  // 그 판을 지금 보고 있는 세션이 있으면 곧바로 알린다(buried — 잠그고 안내하고 다음 판으로 옮긴다). 삭제를 낸 세션의 생존과 상관없다.
  function bury(r) {
    r.gone = true; r.want = null;
    for (const w of [...r.waiters]) w.fin(w.idle ? "ok" : "fail");
    if (r.B.recs.get(r.id) === r) r.B.recs.delete(r.id);
    r.B.thumbs.delete(r.id);
    if (S && S.state.rec === r) S.buried(); // 그 판을 지금 보고 있는 세션(요청한 세션이 아니어도 — renamed 와 같은 수명 구분)
  }
  // renamed 는 이름 바꾸기가 된 판의 본문 이름을 맞춘다(그 요청을 낸 세션이 닫혔어도) — 그 판을 연 세션이 있으면 그 세션의 이름과 본문(put),
  // 없고 저장하지 못한 본문이 있으면 그 본문의 name 을 바꿔 다시 넣는다. 깨끗한 닫힌 판은 다음에 열 때 목록의 이름을 쓴다(show).
  function renamed(r, name) {
    if (r.gone) return;
    if (S && S.state.rec === r) { S.applyName(name); return; }
    const text = latestText(r);
    if (text == null) return;
    const p = C.parse(text);
    if (!p.ok || p.readOnly) return;
    p.board.name = name;
    try { put(r, C.serialize(p.board)); } catch (e) { /* 범위 밖 — 본문은 그대로 둔다 */ }
  }
  // lateErr 는 기한을 넘겼다는 오류다(timeout 표지). within 은 p 를 시각 at 까지만 기다린다 — 넘으면 timeout 표지를 단 오류로 거부한다. p 가 늦게 끝나도 결과는 버린다(요청 자체는 취소하지 못한다).
  function lateErr() { const e = new Error("저장소가 " + STORE_WAIT / 1000 + "초 안에 답하지 않았습니다"); e.timeout = true; return e; }
  function within(p, at) {
    return new Promise((res, rej) => {
      const t = setTimeout(() => rej(lateErr()), Math.max(0, at - nowMs()));
      p.then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); });
    });
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function button(cls, text, act, title) {
    const b = el("button", cls, text);
    b.type = "button";
    if (act) b.dataset.act = act;
    if (title) b.title = title;
    return b;
  }
  const call = (f, ...a) => { try { return f && f(...a); } catch (e) { return undefined; } };
  const nowMs = () => (window.performance || performance).now();
  const raf = f => window.requestAnimationFrame(f);
  const snapG = v => Math.round(v / GRID) * GRID; // 격자에 붙이기(판 단위)

  // ---- 그림 디코드·인코드(머리 주석 「그림」). data URL 을 fetch·<img src> 로 읽지 않는다 — base64 를 바이트로 풀어(wbcore b64Decode)
  // Blob → createImageBitmap 으로 디코드한다(CSP img-src·connect-src 에 기대지 않는다). blob URL 도 만들지 않는다.
  // 긴 변이 IMG_SIDE 를 넘는 그림(파일에서 읽은 것 — 넣는 길은 이미 줄였다)은 줄인 bitmap 을 돌려주고 큰 것은 close 한다(fitBitmap — 본문의 data·w·h 는 그대로).
  function decodeImage(mime, data) {
    const cib = window.createImageBitmap, Bl = window.Blob;
    if (typeof cib !== "function" || typeof Bl !== "function") return Promise.reject(new Error("createImageBitmap 이 없다"));
    return Promise.resolve().then(() => cib.call(window, new Bl([C.b64Decode(data)], { type: mime }))).then(fitBitmap);
  }
  // fitBitmap 은 bitmap 의 긴 변이 IMG_SIDE 이하이면 그대로, 넘으면 canvas 에 줄여 그린 뒤 createImageBitmap(canvas) 로 만든 작은 bitmap 을 돌려주고
  // 큰 것은 close 한다. 줄이지 못하면(canvas·createImageBitmap(canvas) 실패) 큰 것을 그대로 돌려준다(그림은 보인다 — 그때는 그 그림의 화소를 줄이지 못한다).
  function fitBitmap(bmp) {
    const iw = bmp ? bmp.width : 0, ih = bmp ? bmp.height : 0, long = Math.max(iw, ih);
    if (!(long > IMG_SIDE)) return bmp;
    const s = IMG_SIDE / long, w = Math.max(1, Math.round(iw * s)), h = Math.max(1, Math.round(ih * s));
    let cv = null;
    const free = () => { if (cv) { cv.width = 0; cv.height = 0; } };
    try {
      cv = document.createElement("canvas");
      cv.width = w; cv.height = h;
      const ctx = cv.getContext && cv.getContext("2d");
      if (!ctx) { free(); return bmp; }
      ctx.drawImage(bmp, 0, 0, w, h);
    } catch (e) { free(); return bmp; }
    return Promise.resolve().then(() => window.createImageBitmap(cv)).then(small => {
      free();
      if (!small) return bmp;
      if (bmp.close) bmp.close();
      return small;
    }, () => { free(); return bmp; });
  }
  // hasAlpha 는 canvas 에 투명한 화소가 있는가다(알파 훑기). 읽지 못하면 있다고 본다(PNG 로 — 투명을 잃지 않게).
  function hasAlpha(ctx, w, h) {
    let d;
    try { d = ctx.getImageData(0, 0, w, h).data; } catch (e) { return true; }
    for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return true;
    return false;
  }
  // prepareImage 는 넣을 그림(Blob·File)을 판에 넣을 꼴 { mime, data, bytes, nat, iw, ih }(iw·ih 는 인코드한 크기 px)로 만든다 — 디코드 → 긴 변이 IMG_SIDE 를 넘으면 줄임 →
  // 다시 인코드(투명이 있으면 PNG, 없으면 JPEG IMG_JPEG_Q). 바이트가 IMG_BYTES 를 넘으면 긴 변을 IMG_SHRINK 배씩 줄여 다시(IMG_RETRY 번까지) —
  // 그래도 넘으면 거부한다. nat 은 원래 그림의 긴 변(px — 처음 크기를 정할 때 쓴다). 거부 오류의 message 는 사람에게 보일 안내다.
  function prepareImage(blob) {
    const cib = window.createImageBitmap;
    if (typeof cib !== "function") return Promise.reject(new Error(IMG_READ_FAIL));
    return Promise.resolve().then(() => cib.call(window, blob)).then(bmp => {
      try { return encodeImage(bmp); } finally { if (bmp && bmp.close) bmp.close(); }
    }, () => { throw new Error(IMG_READ_FAIL); });
  }
  function encodeImage(bmp) {
    const iw = bmp.width, ih = bmp.height, long = Math.max(iw, ih);
    if (!(iw > 0 && ih > 0)) throw new Error(IMG_READ_FAIL);
    let side = Math.min(long, IMG_SIDE), alpha = null;
    for (let k = 0; k <= IMG_RETRY; k++) {
      const s = side / long, w = Math.max(1, Math.round(iw * s)), h = Math.max(1, Math.round(ih * s));
      const cv = document.createElement("canvas");
      cv.width = w; cv.height = h;
      const ctx = cv.getContext && cv.getContext("2d");
      if (!ctx || !cv.toDataURL) throw new Error(IMG_READ_FAIL);
      ctx.drawImage(bmp, 0, 0, w, h);
      if (alpha === null) alpha = hasAlpha(ctx, w, h);
      let url = "";
      try { url = cv.toDataURL(alpha ? "image/png" : "image/jpeg", IMG_JPEG_Q); } catch (e) { /* 아래에서 거부 */ }
      cv.width = 0; cv.height = 0;
      const m = /^data:(image\/(?:png|jpeg));base64,/.exec(url);
      if (!m) throw new Error(IMG_READ_FAIL);
      const data = url.slice(m[0].length);
      if (!C.b64Ok(data)) throw new Error(IMG_READ_FAIL);
      const bytes = C.b64Bytes(data);
      if (bytes <= IMG_BYTES) return { mime: m[1], data, bytes, nat: long, iw: w, ih: h };
      side *= IMG_SHRINK;
    }
    throw new Error(IMG_BIG_FAIL);
  }
  // clipImage 는 클립보드(DataTransfer)의 첫 image/* 파일이다(없으면 null).
  function clipImage(dt) {
    if (!dt) return null;
    const items = dt.items || [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it && it.kind === "file" && /^image\//.test(it.type || "")) { const f = it.getAsFile && it.getAsFile(); if (f) return f; }
    }
    const files = dt.files || [];
    for (let i = 0; i < files.length; i++) if (files[i] && /^image\//.test(files[i].type || "")) return files[i];
    return null;
  }

  // ---- 붙여넣기 판정(머리 주석 「붙여넣기」) — 그림이 없는 클립보드의 글을 글상자 꼴 { kind, lang, src, spans } 로 만든다(글이 없으면 null). 차례:
  //   ① VS Code(vscode-editor-data 의 mode → 언어) → code  ② 코드로 보이는 HTML(readHtml code — <pre> 나 고정폭 글꼴 + white-space: pre 가 보이는 글자의 80% 이상) → code
  //   ③ 일반 글이 ``` 펜스 하나뿐 → code(펜스 언어, 펜스 줄은 뺀다)  ④ md 표지 점수 2 이상(wbcore mdScore) → md  ⑤ 서식 HTML(조각에 서식이 하나라도 있다) → rich
  //   ⑥ 그 밖 → plain, 다만 코드처럼 보이면(wbcore looksCode) code(언어는 비워 보낸다 — 호스트 format 이 추정한다).
  function clipText(dt) {
    if (!dt || typeof dt.getData !== "function") return null;
    const get = t => { try { return String(dt.getData(t) || ""); } catch (e) { return ""; } };
    const text = get("text/plain").replace(/\r\n?/g, "\n"), html = get("text/html"), vs = C.vscodeLang(get("vscode-editor-data"));
    const info = html ? readHtml(html) : null;
    const plain = text || (info ? info.text : "");
    if (!plain.trim()) return null;
    if (vs !== null) return { kind: "code", lang: vs, src: plain, spans: [] };
    if (info && info.code) return { kind: "code", lang: info.lang, src: text || info.text, spans: [] };
    const fc = C.fenceCode(plain);
    if (fc && fc.src.trim()) return { kind: "code", lang: fc.lang, src: fc.src, spans: [] };
    if (C.looksMd(plain)) return { kind: "md", lang: "", src: plain, spans: [] };
    if (info && info.rich && info.text.trim()) return { kind: "rich", lang: "", src: info.text, spans: info.spans };
    return { kind: C.looksCode(plain) ? "code" : "plain", lang: "", src: plain, spans: [] };
  }
  // readHtml 은 클립보드 HTML 을 DOMParser 로 읽는다 — 만든 문서는 화면에 붙이지 않고(스크립트가 돌지 않는다) 글과 서식만 뽑는다(CSP — style 속성은
  // getAttribute 글자로만 읽고 대입하지 않는다). 옮기는 것: 태그 b·strong·i·em·u·ins·s·strike·del·code·kbd·tt·font(color·face·size)·h1~h6·br·p·div·li·tr,
  // inline style 의 color·background-color·font-family·font-size·font-weight·font-style·text-decoration. 흰색·투명 바탕은 쪽 바탕으로 보고 버린다.
  // → { text, spans, rich(서식 있는 조각이 하나라도), code, lang } · DOMParser 가 없거나 읽지 못하면 null.
  const SKIP_TAGS = /^(SCRIPT|STYLE|HEAD|TITLE|META|LINK|TEMPLATE|NOSCRIPT|XML|SVG)$/;
  const BLOCK_TAGS = /^(P|DIV|LI|TR|H[1-6]|PRE|BLOCKQUOTE|UL|OL|TABLE|SECTION|ARTICLE|HEADER|FOOTER)$/;
  const MONO_RE = /mono|menlo|monaco|consolas|courier|code|d2coding/i;
  const H_Z = { H1: 2, H2: 1.5, H3: 1.25, H4: 1.1, H5: 1, H6: 0.9 };
  function styleOf(attr) {
    const o = {};
    for (const part of String(attr || "").split(";")) {
      const c = part.indexOf(":");
      if (c > 0) o[part.slice(0, c).trim().toLowerCase()] = part.slice(c + 1).trim();
    }
    return o;
  }
  const cleanFont = v => { const f = String(v || "").replace(/[^\p{L}\p{N} ,'"._-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 100); return C.FONT_RE.test(f) ? f : ""; };
  function sizeZ(v) {
    const m = /^([\d.]+)\s*(px|pt|em|rem|%)?$/.exec(String(v || "").trim());
    if (!m) return 0;
    const n = +m[1], px = m[2] === "pt" ? (n * 4) / 3 : m[2] === "em" || m[2] === "rem" ? n * 16 : m[2] === "%" ? (n / 100) * 16 : n;
    return px > 0 ? C.clamp(Math.round((px / 16) * 100) / 100, C.Z_SPAN[0], C.Z_SPAN[1]) : 0;
  }
  function readHtml(html) {
    const DP = window.DOMParser;
    if (typeof DP !== "function") return null;
    let doc;
    try { doc = new DP().parseFromString(html, "text/html"); } catch (e) { return null; }
    const body = doc && (doc.body || doc.documentElement);
    if (!body) return null;
    let text = "", codeChars = 0, lang = "";
    const runs = []; // [글자 수, 꼴, 꼴 열쇠]
    const push = (str, st, mono) => {
      if (!str) return;
      text += str;
      if (mono) codeChars += str.replace(/\s/g, "").length;
      const key = JSON.stringify(st), last = runs[runs.length - 1];
      if (last && last[2] === key) last[0] += str.length; else runs.push([str.length, st, key]);
    };
    const nl = () => { if (text && !text.endsWith("\n")) push("\n", {}, false); };
    const walk = (n, st, pre, mono) => {
      for (const k of n.childNodes || []) {
        if (k.nodeType === 3) {
          let v = String(k.nodeValue || "");
          if (!pre) { v = v.replace(/[\s ]+/g, " "); if ((!text || text.endsWith("\n")) && v.startsWith(" ")) v = v.slice(1); }
          push(v, st, mono && pre);
          continue;
        }
        if (k.nodeType !== 1) continue;
        const tag = String(k.tagName || "").toUpperCase();
        if (SKIP_TAGS.test(tag)) continue;
        if (tag === "BR") { push("\n", st, false); continue; }
        const s2 = Object.assign({}, st), css = styleOf(k.getAttribute && k.getAttribute("style"));
        let pre2 = pre || tag === "PRE", mono2 = mono || tag === "PRE" || tag === "CODE" || tag === "KBD" || tag === "TT";
        if (tag === "B" || tag === "STRONG") s2.b = 1;
        if (tag === "I" || tag === "EM") s2.i = 1;
        if (tag === "U" || tag === "INS") s2.u = 1;
        if (tag === "S" || tag === "STRIKE" || tag === "DEL") s2.s = 1;
        if (H_Z[tag]) { s2.b = 1; s2.z = H_Z[tag]; }
        if (tag === "CODE" || tag === "KBD" || tag === "TT") s2.f = "monospace";
        if ((tag === "PRE" || tag === "CODE") && !lang) { const m = /(?:^|\s)(?:language|lang)-([A-Za-z0-9+#._-]{1,32})/.exec((k.getAttribute && k.getAttribute("class")) || ""); if (m) lang = m[1]; }
        if (tag === "FONT") {
          const c = C.parseColor(k.getAttribute("color")); if (c) s2.c = c;
          const f = cleanFont(k.getAttribute("face")); if (f) s2.f = f;
          const z = { 1: 0.63, 2: 0.82, 3: 1, 4: 1.13, 5: 1.5, 6: 2, 7: 3 }[String(k.getAttribute("size") || "").trim()]; if (z) s2.z = z;
        }
        if (css.color) { const c = C.parseColor(css.color); if (c) s2.c = c; }
        // background-color 는 값 전체를, background 단축 속성은 괄호 안 공백을 지킨 토큰 가운데 처음 읽히는 색을 쓴다(rgb(0, 0, 255) 등)
        const bgv = css["background-color"] ? C.parseColor(css["background-color"]) : css.background ? (css.background.match(/[a-z-]+\([^)]*\)|#[0-9a-f]+|[a-z]+/gi) || []).map(C.parseColor).find(Boolean) || null : undefined;
        if (bgv !== undefined) { if (bgv && bgv !== "#ffffff") s2.bg = bgv; else delete s2.bg; }
        if (css["font-family"]) { const f = cleanFont(css["font-family"]); if (f) s2.f = f; if (MONO_RE.test(f)) mono2 = true; }
        if (css["font-size"]) { const z = sizeZ(css["font-size"]); if (z) s2.z = z; }
        if (css["font-weight"]) { const w = css["font-weight"]; if (/bold|bolder/.test(w) || +w >= 600) s2.b = 1; else if (/normal|lighter/.test(w) || +w > 0) delete s2.b; }
        if (css["font-style"]) { if (/italic|oblique/.test(css["font-style"])) s2.i = 1; else delete s2.i; }
        const td = css["text-decoration"] || css["text-decoration-line"];
        if (td) { if (/underline/.test(td)) s2.u = 1; if (/line-through/.test(td)) s2.s = 1; if (/none/.test(td)) { delete s2.u; delete s2.s; } }
        if (css["white-space"] && /^pre/.test(css["white-space"])) pre2 = true;
        const block = BLOCK_TAGS.test(tag);
        if (block) nl();
        walk(k, s2, pre2, mono2);
        if (block) nl();
      }
    };
    walk(body, {}, false, false);
    let cut = text.length; // 끝의 줄 바꿈·공백은 뺀다
    while (cut > 0 && (text[cut - 1] === "\n" || text[cut - 1] === " ")) cut--;
    text = text.slice(0, cut);
    const spans = [];
    let at = 0;
    for (const [n0, st] of runs) {
      const n = Math.min(n0, text.length - at);
      if (n <= 0) break;
      spans.push(Object.assign({ n }, st));
      at += n;
    }
    while (spans.length && Object.keys(spans[spans.length - 1]).length === 1) spans.pop(); // 끝의 서식 없는 조각은 없어도 같다
    const rich = spans.some(x => Object.keys(x).length > 1);
    const vis = text.replace(/\s/g, "").length;
    return { text, spans, rich, code: vis > 0 && codeChars / vis >= 0.8, lang };
  }

  // ---- 글상자(머리 주석 「글상자」) — 테마·글꼴·배치·그리기. 엔진·미리보기가 같이 쓴다(DOM 없이 canvas 2d 만).
  // THEMES 는 내장 테마다 — 이름만 빌린 자체 색표(외부 파일 없음). dark 는 어두운 판용인가, panel 은 코드 글상자 바탕, fg 는 본문 글자,
  // k 낱말·s 문자열·c 주석·m 수·f 함수·t 형·a 속성·o 연산자·b 내장·h md 제목·mark md 표지·code md 코드 조각 바탕.
  const THEMES = {
    "github-light": { name: "GitHub Light", dark: false, panel: "#f6f8fa", fg: "#1f2328", k: "#cf222e", s: "#0a3069", c: "#6e7781", m: "#0550ae", f: "#8250df", t: "#953800", a: "#116329", o: "#1f2328", b: "#0550ae", h: "#0550ae", mark: "#8c959f", code: "#eaeef2" },
    "github-dark": { name: "GitHub Dark", dark: true, panel: "#161b22", fg: "#e6edf3", k: "#ff7b72", s: "#a5d6ff", c: "#8b949e", m: "#79c0ff", f: "#d2a8ff", t: "#ffa657", a: "#7ee787", o: "#e6edf3", b: "#79c0ff", h: "#79c0ff", mark: "#6e7681", code: "#2d333b" },
    "one-light": { name: "One Light", dark: false, panel: "#fafafa", fg: "#383a42", k: "#a626a4", s: "#50a14f", c: "#a0a1a7", m: "#986801", f: "#4078f2", t: "#c18401", a: "#986801", o: "#0184bc", b: "#e45649", h: "#e45649", mark: "#a0a1a7", code: "#eaeaeb" },
    "one-dark": { name: "One Dark", dark: true, panel: "#282c34", fg: "#abb2bf", k: "#c678dd", s: "#98c379", c: "#7f848e", m: "#d19a66", f: "#61afef", t: "#e5c07b", a: "#d19a66", o: "#56b6c2", b: "#e06c75", h: "#e06c75", mark: "#5c6370", code: "#3a3f4b" },
    "solarized-light": { name: "Solarized Light", dark: false, panel: "#fdf6e3", fg: "#586e75", k: "#859900", s: "#2aa198", c: "#93a1a1", m: "#d33682", f: "#268bd2", t: "#b58900", a: "#cb4b16", o: "#657b83", b: "#6c71c4", h: "#cb4b16", mark: "#93a1a1", code: "#eee8d5" },
    "solarized-dark": { name: "Solarized Dark", dark: true, panel: "#002b36", fg: "#93a1a1", k: "#859900", s: "#2aa198", c: "#657b83", m: "#d33682", f: "#268bd2", t: "#b58900", a: "#cb4b16", o: "#839496", b: "#6c71c4", h: "#cb4b16", mark: "#586e75", code: "#073642" },
  };
  const THEME_IDS = Object.keys(THEMES);
  const BG_COLOR = { dark: "#000000", light: "#ffffff", grid: "#fbfbf7" }; // 판 바탕(whiteboard.css .bg-*) — 격자 판(옅은 흰 바탕)은 밝은 판 테마를 따른다
  // 글꼴(머리 주석 「글꼴」) — CSS 목록 꼴이라 그 기기에 없는 글꼴은 다음 것으로 그린다. 본문은 itda-markdown web/fonts 의 Pretendard 를 앞에 둔다
  // (그 글꼴을 @font-face 로 싣지 않은 화면은 다음 글꼴이다).
  const FONT_BODY = 'Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';
  const FONT_MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, "D2Coding", monospace';
  const TEXT_FS_PX = 20, CODE_FS_PX = 16, TEXT_W_PX = 420, PASTE_W_MAX_PX = 900; // 처음 글자 크기·폭(화면 px — 넣을 때 배율로 판 단위가 된다)
  const FORMAT_WAIT = 3000;      // 호스트 format 을 기다리는 끝(ms) — 넘기면 칠하지 않은 채 둔다
  // 테마 기본값(이 기기에 기억 — 머리 주석 「테마」). 브라우저 저장소를 못 쓰면(막힘·사생활 창) 이 페이지 동안만 기억한다.
  const THEME_KEY = "itda-wb-text-theme";
  const themePrefs = { dark: "github-dark", light: "github-light" };
  function themeStore(v) {
    try {
      const ls = window.localStorage;
      if (!ls) return;
      if (v) { ls.setItem(THEME_KEY, JSON.stringify(v)); return; }
      const j = JSON.parse(ls.getItem(THEME_KEY) || "null");
      if (j && THEMES[j.dark] && THEMES[j.dark].dark) themePrefs.dark = j.dark;
      if (j && THEMES[j.light] && !THEMES[j.light].dark) themePrefs.light = j.light;
    } catch (e) { /* 저장소를 못 쓴다 — 이 페이지 동안만 기억 */ }
  }
  themeStore();
  // themeOf 는 글상자 t 를 바탕 bg 의 판에 그릴 테마다 — 글상자별 테마가 있으면 그것, 없거나 모르는 이름이면 판 배경의 기본(어두운 판·밝은 판).
  const themeOf = (t, bg) => THEMES[t.theme] || THEMES[bg === "dark" ? themePrefs.dark : themePrefs.light] || THEMES["github-dark"];
  // tokenColor 는 테마 × 토큰 종류의 색이다(코드는 chroma 짧은 분류 hl-*, md 는 md-*). 모르는 종류는 본문 색.
  function tokenColor(th, k) {
    if (!k) return th.fg;
    if (k.startsWith("hl-")) {
      const c = k.slice(3);
      if (c === "kt") return th.t;
      if (c === "ow") return th.k;
      if (c[0] === "k") return th.k;
      if (c[0] === "c") return th.c;
      if (c[0] === "s") return th.s;
      if (c[0] === "m" || c === "il") return th.m;
      if (c === "nf" || c === "fm" || c === "nd") return th.f;
      if (c === "nb" || c === "bp") return th.b;
      if (c === "nc" || c === "nn" || c === "nt" || c === "ne") return th.t;
      if (c === "na") return th.a;
      if (c === "o") return th.o;
      if (c === "gh" || c === "gu") return th.h;
      if (c === "gd" || c === "err") return th.b;
      if (c === "gi") return th.a;
      return th.fg;
    }
    if (/^md-h[1-6]$/.test(k)) return th.h;
    if (k === "md-code") return th.s;
    if (k === "md-quote") return th.c;
    if (k === "md-li") return th.k;
    if (k === "md-mark") return th.mark;
    if (k === "md-link") return th.m;
    return th.fg;
  }
  const MD_SIZE = { "md-h1": 1.6, "md-h2": 1.4, "md-h3": 1.2, "md-h4": 1.08, "md-h5": 1.04, "md-h6": 1 };
  // runStyle 은 조각 s(없으면 서식 없음)의 그리기 꼴 { size, fam, color, bg, bold, italic, u, s } 이다(size 는 판 단위). 색은 여기서 정한다 —
  // code·md·plain 은 테마 × 토큰 종류, rich 는 조각의 색(없으면 테마 본문 색)을 그 뒤 바탕(조각 바탕, 없으면 판 바탕)에 대비 보정(wbcore fixContrast).
  function runStyle(t, s, th, behind) {
    s = s || {};
    const mono = t.kind === "code" || s.k === "md-code" || (!!s.k && s.k.startsWith("hl-") && t.kind === "md");
    let size = t.fs * (s.z || 1), bold = !!s.b, italic = !!s.i, color, bg = s.bg || "";
    if (MD_SIZE[s.k]) { size *= MD_SIZE[s.k]; bold = true; }
    if (s.k === "md-b") bold = true;
    if (s.k === "md-i") italic = true;
    if (s.k === "md-bi") { bold = true; italic = true; }
    if (s.k === "md-quote") italic = true;
    if (s.k === "md-code") bg = bg || th.code;
    if (t.kind === "rich") color = C.fixContrast(s.c || th.fg, bg || behind);
    else color = tokenColor(th, s.k);
    const fam = s.f ? s.f + ", " + (mono ? FONT_MONO : FONT_BODY) : mono ? FONT_MONO : FONT_BODY;
    return { size, fam, color, bg, bold, italic, u: !!s.u || s.k === "md-link", s: !!s.s };
  }
  const fontOf = (st, px) => (st.italic ? "italic " : "") + (st.bold ? "bold " : "") + px + "px " + st.fam;
  const isHighS = u => u >= 0xd800 && u <= 0xdbff, isLowS = u => u >= 0xdc00 && u <= 0xdfff; // UTF-16 서로게이트 높은·낮은 쪽
  const WIDE = /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/;
  // measure 는 글 str 을 꼴 st 로 그린 폭(판 단위)이다 — 100px 로 재고 크기로 줄인다(아주 작은 판 단위 글꼴의 반올림을 피하려고).
  // 꼴 글자가 틀려 canvas 가 무시해도 앞 꼴이 남지 않게 먼저 기본 꼴을 둔다. measureText 가 없으면 글자 수로 어림한다(넓은 글자 1, 좁은 글자 0.55 — 고정폭 0.6).
  function measure(ctx, st, str) {
    let w = NaN;
    try { ctx.font = "100px sans-serif"; ctx.font = fontOf(st, 100); const m = ctx.measureText(str); w = m && m.width; } catch (e) { w = NaN; }
    if (!Number.isFinite(w)) { w = 0; for (const ch of str) w += WIDE.test(ch) ? 100 : st.fam === FONT_MONO ? 60 : 55; }
    return (w * st.size) / 100;
  }
  let mctx = null;
  const measureCtx = () => { if (!mctx) { try { const cv = document.createElement("canvas"); mctx = (cv.getContext && cv.getContext("2d")) || {}; } catch (e) { mctx = {}; } } return mctx; };
  // layText 는 글상자 t 를 바탕 bg 의 판에서 폭 t.w 로 배치한다 → { lines: [{ top, h, base, runs: [{ x, w, str, st }] }], h, pad, panel, th }(판 단위,
  // 글상자 왼쪽 위 기준). 줄은 \n 과 폭에서 바뀐다 — 공백에서 끊고, 넓은 글자(한글·한자 등)는 글자마다 끊을 수 있고, 폭보다 긴 낱말은 글자에서 끊는다.
  // 코드·글상자별 테마가 있는 글상자는 테마 바탕(panel)을 깔고 안쪽 여백(0.6 글자)을 둔다. 결과는 t 에 캐시한다(원문·조각·폭·크기·테마·바탕이 같으면 다시 재지 않는다).
  function layText(ctx, t, bg) {
    const th = themeOf(t, bg), key = [t.w, t.fs, t.kind, t.theme, bg, themePrefs.dark, themePrefs.light].join("|");
    if (t._lay && t._layKey === key && t._laySrc === t.src && t._laySpans === t.spans) return t._lay;
    const panel = t.kind === "code" || !!THEMES[t.theme], pad = panel ? 0.6 * t.fs : 0, iw = Math.max(t.fs, t.w - 2 * pad);
    const behind = panel ? th.panel : BG_COLOR[bg] || BG_COLOR.dark;
    const src = t.src, styles = [runStyle(t, null, th, behind)], idx = new Uint16Array(src.length); // 0 = 서식 없음(나머지 글자)
    let at = 0;
    for (const s of t.spans || []) { styles.push(runStyle(t, s, th, behind)); idx.fill(styles.length - 1, at, Math.min(src.length, at + s.n)); at += s.n; }
    // 조각 경계가 서로게이트 쌍 가운데에 오면 낮은 쪽을 높은 쪽 꼴에 붙인다 — 그리는 조각이 쌍을 가르지 않게
    for (let i = 1; i < src.length; i++) if (isLowS(src.charCodeAt(i)) && isHighS(src.charCodeAt(i - 1))) idx[i] = idx[i - 1];
    const lines = [], lh = t.kind === "code" ? 1.45 : 1.35;
    let y = pad;
    const pushLine = runs => {
      let mx = t.fs;
      for (const r of runs) mx = Math.max(mx, r.st.size);
      const h = mx * lh;
      lines.push({ top: y, h, base: y + h * 0.76, runs });
      y += h;
    };
    const clean = str => str.replace(/\t/g, "    ");
    const partsOf = (a, b) => { const out = []; let k = a; while (k < b) { let e = k + 1; while (e < b && idx[e] === idx[k]) e++; out.push([k, e]); k = e; } return out; };
    let paraAt = 0;
    for (const para of src.split("\n")) {
      const base0 = paraAt;
      paraAt += para.length + 1;
      // 낱말(공백 덩어리·넓은 글자 하나·그 밖 글자 덩어리)로 나눈다 — 낱말 안에서도 조각이 바뀌면 부분으로 나눠 잰다
      const words = [];
      let i = 0;
      while (i < para.length) {
        const ch = para[i], sp = ch === " " || ch === "\t";
        let j = i + 1;
        if (!WIDE.test(ch)) while (j < para.length && !WIDE.test(para[j]) && ((para[j] === " " || para[j] === "\t") === sp)) j++;
        words.push({ a: base0 + i, b: base0 + j, sp });
        i = j;
      }
      let runs = [], x = 0;
      const place = (a, b) => {
        for (const [p, q] of partsOf(a, b)) {
          const st = styles[idx[p]], str = clean(src.slice(p, q)), w = measure(ctx, st, str), last = runs[runs.length - 1];
          if (last && last.st === st) { last.str += str; last.w += w; } else runs.push({ x, w, str, st }); // 같은 꼴이 이어지면 한 번에 그린다
          x += w;
        }
      };
      for (const wd of words) {
        let ww = 0;
        for (const [p, q] of partsOf(wd.a, wd.b)) ww += measure(ctx, styles[idx[p]], clean(src.slice(p, q)));
        if (x > 0 && x + ww > iw + 1e-9 && !wd.sp) { pushLine(runs); runs = []; x = 0; }
        if (wd.sp && x === 0 && runs.length === 0 && wd.a > base0 && t.kind !== "code") continue; // 바꾼 줄 앞의 공백은 버린다(문단 첫 공백·코드는 둔다)
        if (ww > iw && !wd.sp) { // 폭보다 긴 낱말은 글자에서 끊는다
          for (let k = wd.a, n; k < wd.b; k += n) { // 코드 포인트 단위 — 서로게이트 쌍을 가르지 않는다
            n = k + 1 < wd.b && isHighS(src.charCodeAt(k)) && isLowS(src.charCodeAt(k + 1)) ? 2 : 1;
            const cw = measure(ctx, styles[idx[k]], src.slice(k, k + n));
            if (x > 0 && x + cw > iw + 1e-9) { pushLine(runs); runs = []; x = 0; }
            place(k, k + n);
          }
        } else place(wd.a, wd.b);
      }
      pushLine(runs);
    }
    const lay = { lines, h: y + pad, pad, panel, th };
    t._lay = lay; t._layKey = key; t._laySrc = t.src; t._laySpans = t.spans;
    return lay;
  }
  // paintText 는 글상자 t 를 ctx 에 그린다 — k 는 판 단위 → 장치 px 배율, tx·ty 는 판 원점의 평행 이동(paint·paintImage 와 같다). g 는 그릴 자리(없으면 t 자리 —
  // 폭이 다르면 그 폭으로 다시 배치한다). 그린 높이(판 단위)를 돌려준다.
  function paintText(ctx, t, k, tx, ty, bg, g) {
    g = g || t;
    const lay = layText(ctx, g.w === t.w ? t : Object.assign({}, t, { w: g.w, _lay: null }), bg);
    const ox = g.x * k + tx, oy = g.y * k + ty;
    if (lay.panel) {
      ctx.setTransform(k, 0, 0, k, ox, oy);
      ctx.fillStyle = lay.th.panel;
      ctx.fillRect(0, 0, g.w, lay.h);
    }
    for (const ln of lay.lines) for (const r of ln.runs) {
      const st = r.st, sc = (k * st.size) / 100, x = lay.pad + r.x;
      if (st.bg) { ctx.setTransform(k, 0, 0, k, ox, oy); ctx.fillStyle = st.bg; ctx.fillRect(x, ln.top, r.w, ln.h); }
      if (!r.str.trim()) continue;
      ctx.setTransform(sc, 0, 0, sc, ox + x * k, oy + ln.base * k);
      ctx.font = "100px sans-serif"; ctx.font = fontOf(st, 100);
      ctx.fillStyle = st.color;
      ctx.textBaseline = "alphabetic";
      ctx.fillText(r.str, 0, 0);
      if (st.u || st.s) {
        ctx.setTransform(k, 0, 0, k, ox, oy);
        const lw = Math.max(st.size / 16, 0.5 / k), yy = st.u ? ln.base + st.size * 0.12 : ln.base - st.size * 0.3;
        ctx.fillRect(x, yy, r.w, lw);
      }
    }
    return lay.h;
  }
  // joinSpans 는 조각 a 뒤에 b 를 잇는다 — 이음매의 두 조각이 같은 서식이면 하나로(중계가 나눈 글상자를 보내는 쪽과 같은 조각으로 되돌린다).
  function joinSpans(a, b) {
    if (!a.length || !b.length) return a.concat(b);
    const x = a[a.length - 1], y = b[0], kx = Object.keys(x).filter(k => k !== "n"), ky = Object.keys(y).filter(k => k !== "n");
    if (kx.length !== ky.length || kx.some(k => x[k] !== y[k])) return a.concat(b);
    return a.slice(0, -1).concat([Object.assign({}, x, { n: x.n + y.n })], b.slice(1));
  }
  // textBox 는 글상자 t 의 판 상자다(높이 h 는 배치에서 — layText).
  const textBox = (t, h) => [t.x, t.y, t.x + t.w, t.y + h];
  // textSpec 은 글상자를 파일·중계에 실을 값만 남긴 것이다(engine.board·미리보기).
  const textSpec = t => ({ x: t.x, y: t.y, w: t.w, fs: t.fs, kind: t.kind, lang: t.lang || "", theme: t.theme || "", src: t.src, spans: t.spans || [] });

  // ---- 엔진: 판 하나를 그리고 입력을 받는다(시제품 wb.js 를 표면 안으로 옮긴 것 — 측정·HUD·토글을 뺐다).
  // 층(아래부터): stage 의 CSS 바탕(검정·흰색·격자) ← 그림 canvas(타일 없이 보기·그림이 바뀔 때마다 화면에 걸친 그림을 넣은 차례로 다시 그린다)
  //   ← base canvas(끝난 획 타일을 옮겨 그린다 — 타일에 그림은 굽지 않는다) ← live canvas(진행 중 획·예측 꼬리·지우개 표시·고른 그림의 테두리와 손잡이).
  // 보기 view = {x, y, z}: 화면 s = (판 - (x, y)) * z. 입력은 맞추지 않은 view, 그리기는 장치 픽셀에 맞춘 snap(view).
  // 획 s = { id, tool: "pen"|"hl", color(팔레트 번호), w(판 단위 기준 굵기 = 화면 굵기 / 그릴 때 배율), pts[x, y, p, …](판 좌표, 평활 없음),
  //          ox, oy(경로 원점 — 큰 좌표에서 float32 정밀도를 지키려고 경로는 이 점 기준), box, path(Path2D), joins(Path2D|null) }.
  // 타일: 512 장치 px. 배율 단계(Level)마다 따로 굽는다. 이동은 구운 타일을 옮겨 그리기만, 배율이 바뀌면 멈춘 뒤(ZOOM_SETTLE) 보이는 타일만 다시 굽는다
  // — 그동안은 이전 단계 타일을 늘려 그린다(잠깐 흐리다).
  // 그림 im = { id(넣은 차례 — 아래부터), x, y, w, h(판 단위), mime, data(base64), bytes, box, bmp(ImageBitmap|null), state: "wait"|"ok"|"bad", live }.
  //   그림 canvas 에 id 차례로 그린다(drawImages — 공간 색인 igrid 로 화면에 걸친 것만, rAF 한 번에 묶는다) — 층 차례로 늘 획 아래다. 그림이 바뀌어도
  //   획 타일은 버리지 않는다. 옮기기·크기 조절 중인 그림도 그 층의 제 차례에 지금 조작 중인 자리·크기(mode.g)로 그린다 — 조작 중에도 차례가 같다.
  //   디코드는 비동기라 준비되면 그림 층을 다시 그리고, 그때까지(또는 디코드가 안 되면) 옅은 자리 표시를 그린다.
  //   bmp 는 그 그림이 지금 판이나 되돌리기·다시 하기 더미에서 닿는 동안 든다 — 새 작업(push)이 다시 하기 더미를 비워 닿지 않게 되면 곧바로
  //   close 하고(reap), 늦게 끝난 디코드도 닿지 않는 그림이면 곧바로 close 한다. 판을 떠나면(load·destroy) 모두 close 한다.
  // cb = { change()(획·배경·그림이 바뀜), view()(보기가 바뀜), bar()(도구 막대를 다시 칠함), down()(판을 누름 — 팝오버 닫기), full()(판 상한),
  //        long()(한 획의 점 상한), edge()(좌표 범위 밖 점 — 획을 끝냄), imgFull()(그림 상한), sel(rect|null)(고른 그림의 화면 상자 — 지우기 단추 자리) }
  function engine(stage, imgC, baseC, liveC, cb) {
    const ictx = imgC.getContext("2d"), bctx = baseC.getContext("2d"), lctx = liveC.getContext("2d");
    let W = 0, H = 0, dpr = 1;
    let view = { x: 0, y: 0, z: 1 };
    let lastZoomAt = 0, bg = "dark", readOnly = false, locked = false, dead = false;
    const strokes = new Map();     // id → 획(지금 판에 있는 것)
    const grid = new C.Grid(512);
    const images = new Map();      // id → 그림(지금 판에 있는 것)
    const igrid = new C.Grid(512);
    const held = new Set();        // bmp 를 든 그림(판에 있든 되돌리기·다시 하기 더미에서 닿든 — 닿지 않게 되면 reap 이 close, 판을 떠나면 모두 close)
    let nextId = 1, undoStack = [], redoStack = [], totalPts = 0;
    let nextImg = 1, imgBytes = 0, sel = null, gen = 0, snapping = false; // sel: 고른 그림 · gen: 판을 열 때마다 — 늦은 디코드를 버린다
    const texts = new Map();       // id → 글상자(지금 판에 있는 것 — 머리 주석 「글상자」)
    const tgrid = new C.Grid(512);
    let nextText = 1, textChars = 0, tsel = null, editing = null; // tsel: 고른 글상자(sel 과 함께 고르지 않는다) · editing: 고치는 중이라 그리지 않는 글상자
    const guard = { coal: 0, pred: 0 }; // 좌표 지킴이가 버린 수(진단용)

    // ---- 그리기 도구
    const dark = () => bg === "dark";
    const colorOf = c => (c === 0 ? (dark() ? "#f2f2f2" : "#141414") : COLORS[c]);
    const hlAlpha = () => (dark() ? 0.5 : 0.35);
    const drawPts = (pts, w) => C.curve(pts, w * 0.25);

    function geom(s) {
      s.ox = s.pts[0]; s.oy = s.pts[1];
      if (s.tool === "hl") {
        s.box = C.strokeBox(s.pts, s.w / 2);
        s.path = linePath(drawPts(s.pts, s.w), s.ox, s.oy);
        s.joins = null;
      } else {
        let rmax = 0;
        for (let i = 2; i < s.pts.length; i += 3) rmax = Math.max(rmax, C.penRadius(s.w, s.pts[i]));
        s.box = C.strokeBox(s.pts, rmax * 2);
        const o = C.outline(drawPts(s.pts, s.w), s.w);
        s.path = polyPath(o.poly, s.ox, s.oy);
        s.joins = o.joins.length ? circlesPath(o.joins, s.ox, s.oy) : null;
      }
    }
    function polyPath(poly, ox, oy) {
      const p = new window.Path2D();
      if (!poly.length) return p;
      p.moveTo(poly[0] - ox, poly[1] - oy);
      for (let i = 2; i < poly.length; i += 2) p.lineTo(poly[i] - ox, poly[i + 1] - oy);
      p.closePath();
      return p;
    }
    function circlesPath(c, ox, oy) {
      const p = new window.Path2D();
      for (let i = 0; i < c.length; i += 3) { p.moveTo(c[i] - ox + c[i + 2], c[i + 1] - oy); p.arc(c[i] - ox, c[i + 1] - oy, c[i + 2], 0, Math.PI * 2); }
      return p;
    }
    function linePath(pts, ox, oy) {
      const p = new window.Path2D();
      p.moveTo(pts[0] - ox, pts[1] - oy);
      if (pts.length === 3) p.lineTo(pts[0] - ox + 0.001, pts[1] - oy);
      for (let i = 3; i < pts.length; i += 3) p.lineTo(pts[i] - ox, pts[i + 1] - oy);
      return p;
    }
    // paintImage 는 그림 im 을 판 상자 g(없으면 im 자리)에 그린다 — tx·ty 는 paint 와 같다. 준비되지 않은(디코드 전·실패) 그림은 옅은 자리 표시다.
    function paintImage(ctx, im, k, tx, ty, g) {
      g = g || im;
      ctx.setTransform(k, 0, 0, k, g.x * k + tx, g.y * k + ty);
      if (im.bmp) { ctx.drawImage(im.bmp, 0, 0, g.w, g.h); return; }
      ctx.fillStyle = dark() ? "rgba(255,255,255,.08)" : "rgba(0,0,0,.06)";
      ctx.fillRect(0, 0, g.w, g.h);
      ctx.strokeStyle = dark() ? "rgba(255,255,255,.25)" : "rgba(0,0,0,.2)";
      ctx.lineWidth = 1 / k;
      ctx.strokeRect(0, 0, g.w, g.h);
    }
    // paint 는 획을 ctx 에 그린다 — 호출자가 setTransform(k, 0, 0, k, tx, ty) 의 tx·ty 를 준다(판 원점 기준 평행 이동, 장치 px).
    function paint(ctx, s, k, tx, ty, path, joins) {
      ctx.setTransform(k, 0, 0, k, s.ox * k + tx, s.oy * k + ty);
      if (s.tool === "hl") {
        ctx.globalAlpha = hlAlpha();
        ctx.strokeStyle = colorOf(s.color);
        ctx.lineWidth = s.w; ctx.lineCap = "round"; ctx.lineJoin = "round";
        ctx.stroke(path || s.path);
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = colorOf(s.color);
        ctx.fill(path || s.path);
        const j = path ? joins : s.joins;
        if (j) ctx.fill(j);
      }
    }

    // ---- 타일 단계
    const pool = [];
    function newCanvas() {
      const c = pool.pop() || document.createElement("canvas");
      if (c.width !== TILE) { c.width = TILE; c.height = TILE; }
      return c;
    }
    function freeCanvas(c) { if (pool.length < 24) pool.push(c); else { c.width = 0; c.height = 0; } }
    class Level {
      constructor(z) { this.z = z; this.dpr = dpr; this.T = C.tileWorld(z, dpr, TILE); this.tiles = new Map(); }
      drop(key) { const t = this.tiles.get(key); if (t) { freeCanvas(t.c); this.tiles.delete(key); } }
      dropAll() { for (const t of this.tiles.values()) freeCanvas(t.c); this.tiles.clear(); }
      // dropBox 는 판 상자 b 에 걸친 타일을 버린다(지우기·되돌리기 — 보이면 다시 굽는다).
      dropBox(b) {
        for (const [k, t] of this.tiles) if (C.boxHit(C.tileBox(t.i, t.j, this.T), b)) { freeCanvas(t.c); this.tiles.delete(k); }
      }
    }
    let cur = null, prev = null, frameNo = 0, baseDirty = true;
    function bake(L, i, j) {
      const t0 = nowMs();
      const c = newCanvas(), ctx = c.getContext("2d");
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, TILE, TILE);
      const k = L.z * L.dpr, tb = C.tileBox(i, j, L.T);
      for (const s of grid.query(tb)) paint(ctx, s, k, -i * TILE, -j * TILE);
      L.tiles.set(i + "," + j, { c, i, j, used: frameNo });
      return nowMs() - t0;
    }
    // addToTiles 는 막 끝난 획을 이미 구운 타일에 덧그린다(새 획이 맨 위라 다시 굽지 않는다). 이전 단계 타일은 버린다.
    function addToTiles(s) {
      if (cur) {
        const k = cur.z * cur.dpr;
        for (const t of cur.tiles.values()) if (C.boxHit(C.tileBox(t.i, t.j, cur.T), s.box)) paint(t.c.getContext("2d"), s, k, -t.i * TILE, -t.j * TILE);
      }
      if (prev) prev.dropBox(s.box);
      baseDirty = true;
    }
    function invalidate(list) {
      if (list === "all" || list.length > 60) { if (cur) cur.dropAll(); if (prev) { prev.dropAll(); prev = null; } }
      else for (const s of list) { if (cur) cur.dropBox(s.box); if (prev) prev.dropBox(s.box); }
      baseDirty = true;
      kick();
    }

    // ---- 획 넣고 빼기·되돌리기
    function addStroke(s) { strokes.set(s.id, s); grid.insert(s); totalPts += s.pts.length / 3; }
    function removeStroke(s) { if (strokes.delete(s.id)) { grid.remove(s); totalPts -= s.pts.length / 3; } }
    // room 은 획 n 개·점 pts 개를 더해도 판 상한(wbcore LIMIT) 안인가다 — 넘는 판은 파일로 다시 읽지 못하므로 넘게 그리지 않는다.
    const room = (n, pts) => strokes.size + n <= C.LIMIT.strokes && totalPts + pts <= C.LIMIT.points;
    const ptsOf = list => list.reduce((a, s) => a + s.pts.length / 3, 0);
    // ---- 그림 넣고 빼기·옮기기(머리 주석 「그림」)
    // imgRoom 은 그림 n 개·bytes 바이트를 더해도 판 상한(wbcore LIMIT.images·imageBytes) 안인가다.
    const imgRoom = (n, bytes) => images.size + n <= C.LIMIT.images && imgBytes + bytes <= C.LIMIT.imageBytes;
    function addImg(im) { images.set(im.id, im); im.box = C.imageBox(im); igrid.insert(im); imgBytes += im.bytes; }
    function removeImg(im) { if (images.delete(im.id)) { igrid.remove(im); imgBytes -= im.bytes; if (sel === im) select(null); } }
    // imgChanged 는 그림 층을 다음 프레임에 다시 그리게 한다(획 타일은 그대로).
    function imgChanged() { imgDirty = true; kick(); }
    // setGeom 은 그림을 상자 g 로 옮긴다 — 색인을 바꾸고 그림 층을 다시 그린다.
    function setGeom(im, g) {
      if (images.has(im.id)) igrid.remove(im);
      im.x = g.x; im.y = g.y; im.w = g.w; im.h = g.h; im.box = C.imageBox(im);
      if (images.has(im.id)) igrid.insert(im);
      imgChanged();
    }
    // imgOk 는 상자 g 가 저장할 수 있는 그림 자리인가다 — 유한, w·h 가 IMG_MIN~COORD_MAX, x·y·x+w·y+h 가 ±COORD_MAX 안(옮기기·크기 조절이 지킨다).
    const imgOk = g => [g.x, g.y, g.w, g.h].every(Number.isFinite) && g.w >= C.IMG_MIN && g.h >= C.IMG_MIN && g.w <= C.COORD_MAX && g.h <= C.COORD_MAX
      && g.x >= -C.COORD_MAX && g.y >= -C.COORD_MAX && g.x + g.w <= C.COORD_MAX && g.y + g.h <= C.COORD_MAX;
    // ---- 글상자 넣고 빼기·옮기기(머리 주석 「글상자」). 높이는 배치에서 나온다(layOne — 판 배경·테마가 바뀌면 다시 잰다).
    const textRoom = (n, chars) => texts.size + n <= C.LIMIT.texts && textChars + chars <= C.LIMIT.textChars;
    function layOne(t) { t.h = layText(ictx, t, bg).h; t.box = textBox(t, t.h); }
    function addText(t) { texts.set(t.id, t); layOne(t); tgrid.insert(t); textChars += t.src.length; }
    function removeText(t) { if (texts.delete(t.id)) { tgrid.remove(t); textChars -= t.src.length; if (tsel === t) select(null); } }
    // reflow 는 글상자 t 를 다시 재고 색인을 바꾼다(원문·폭·테마가 바뀜). restyle 은 모든 글상자다(판 배경·기본 테마가 바뀜 — 색과 높이를 다시).
    function reflow(t) { const on = texts.get(t.id) === t; if (on) tgrid.remove(t); t._lay = null; layOne(t); if (on) tgrid.insert(t); imgChanged(); }
    function restyle() { for (const t of texts.values()) { tgrid.remove(t); t._lay = null; layOne(t); tgrid.insert(t); } liveDirty = true; imgChanged(); }
    function setTextGeom(t, g) { t.x = g.x; t.y = g.y; t.w = g.w; reflow(t); }
    // content 는 고치기(tedit)의 되돌릴 값이다 — 원문·조각·종류·언어·테마.
    const contentOf = t => ({ src: t.src, spans: t.spans, kind: t.kind, lang: t.lang, theme: t.theme });
    function setContent(t, c) {
      const on = texts.get(t.id) === t;
      if (on) textChars -= t.src.length;
      t.src = c.src; t.spans = c.spans; t.kind = c.kind; t.lang = c.lang; t.theme = c.theme;
      if (on) textChars += t.src.length;
      reflow(t);
    }
    const textOk = g => [g.x, g.y, g.w].every(Number.isFinite) && g.w >= C.IMG_MIN && g.w <= C.COORD_MAX
      && Math.abs(g.x) <= C.COORD_MAX && Math.abs(g.y) <= C.COORD_MAX && g.x + g.w <= C.COORD_MAX;
    // reach 는 그림 im 이 지금 판이나 되돌리기·다시 하기 더미에서 닿는가다. reap 은 닿지 않는 그림의 bmp 를 close 하고 held 에서 뺀다.
    const reach = im => images.get(im.id) === im || undoStack.some(o => o.im === im) || redoStack.some(o => o.im === im);
    function dropBmp(im) { if (im.bmp && im.bmp.close) im.bmp.close(); im.bmp = null; held.delete(im); }
    function reap() {
      const r = new Set(images.values());
      for (const list of [undoStack, redoStack]) for (const o of list) if (o.im) r.add(o.im);
      for (const im of [...held]) if (!r.has(im)) dropBmp(im);
    }
    // decode 는 그림 im 을 비동기로 디코드한다 — 준비되면 그림 층을 다시 그린다. 그사이 판을 떠났거나(gen) 그 그림이 판·더미 어디에서도 닿지 않게
    // 됐으면(reach) 곧바로 close 한다. 실패하면 자리 표시로 남긴다(본문의 data 는 그대로 — 다시 저장해도 잃지 않는다).
    function decode(im) {
      const g = gen;
      im.state = "wait";
      (im.load ? Promise.resolve().then(im.load) : decodeImage(im.mime, im.data)).then(bmp => { // load: 보기 전용 화면의 그림 원천(호스트 image(hash))
        if (dead || g !== gen || !reach(im)) { if (bmp && bmp.close) bmp.close(); return; }
        im.bmp = bmp; im.state = "ok"; held.add(im);
        imgChanged();
      }, () => { if (!dead && g === gen) im.state = "bad"; });
    }
    function closeHeld() { for (const im of [...held]) dropBmp(im); }
    // insertImage 는 준비된 그림 p = { mime, data, bytes, nat }(prepareImage)을 화면 가운데에 넣는다 — 처음 크기는 화면 px 로 긴 변 IMG_SHOW_PX
    // (원래 긴 변 nat 이 더 작으면 그것), 왼쪽 위와 폭은 격자에 맞춘다(높이는 비율대로). 넣은 뒤 고르기 도구로 바꾸고 그 그림을 고른다.
    // 읽기 전용·잠금·상한·그리기 중이면 넣지 않는다(false). iw·ih 는 인코드한 그림의 크기다(비율).
    function insertImage(p, iw, ih) {
      if (readOnly || locked || (mode && mode.kind !== "pan" && mode.kind !== "pinch")) return false; // 그리기·지우기·그림 조작 중이면 넣지 않는다
      if (!imgRoom(1, p.bytes)) { cb.imgFull(); return false; }
      const px = Math.min(IMG_SHOW_PX, p.nat || IMG_SHOW_PX), ratio = ih / iw;
      const wpx = iw >= ih ? px : px / ratio;
      const w = C.clamp(Math.max(GRID, snapG(wpx / view.z)), GRID, Math.floor(C.COORD_MAX / GRID) * GRID), h = w * ratio;
      const c = C.toWorld(view, W / 2, H / 2);
      const x = C.clamp(snapG(c.x - w / 2), -C.COORD_MAX, C.COORD_MAX - w), y = C.clamp(snapG(c.y - h / 2), -C.COORD_MAX, C.COORD_MAX - h);
      const im = { id: nextImg++, x, y, w, h, mime: p.mime, data: p.data, bytes: p.bytes, bmp: null, state: "wait" };
      addImg(im);
      decode(im);
      imgChanged();
      setTool("select");
      select(im);
      push({ t: "iadd", im });
      return true;
    }
    // insertText 는 글상자 c = { kind, lang, theme, src, spans, fs?, w? } 를 넣는다 — at 이 { x, y }(판 좌표)면 그 자리 왼쪽 위에, 없으면 화면 가운데에
    // (그림과 같이 왼쪽 위를 격자에 맞춘다). at 이 없으면(붙여넣기) 고르기 도구로 바꾸고, 어느 쪽이든 넣은 글상자를 고른다.
    // 읽기 전용·잠금·상한·그리기 중이면 넣지 않는다(null). 넣었으면 그 글상자.
    function insertText(c, at) {
      if (readOnly || locked || (mode && mode.kind !== "pan" && mode.kind !== "pinch")) return null;
      if (!c || typeof c.src !== "string" || !c.src.length || c.src.length > C.TEXT_MAX) return null;
      if (!textRoom(1, c.src.length)) { if (cb.textFull) cb.textFull(); return null; }
      const fs = C.clamp(c.fs || (c.kind === "code" ? CODE_FS_PX : TEXT_FS_PX) / view.z, C.FS_MIN, C.FS_MAX);
      const t = { id: nextText++, x: 0, y: 0, w: C.clamp(c.w || TEXT_W_PX / view.z, C.IMG_MIN, C.COORD_MAX / 2), fs, kind: c.kind || "plain", lang: c.lang || "",
        theme: c.theme || "", src: c.src, spans: c.spans || [], h: 0, box: null };
      if (at) { t.x = C.clamp(at.x, -C.COORD_MAX, C.COORD_MAX - t.w); t.y = C.clamp(at.y, -C.COORD_MAX, C.COORD_MAX); }
      else {
        layOne(t);
        const ctr = C.toWorld(view, W / 2, H / 2);
        t.x = C.clamp(snapG(ctr.x - t.w / 2), -C.COORD_MAX, C.COORD_MAX - t.w); t.y = C.clamp(snapG(ctr.y - t.h / 2), -C.COORD_MAX, C.COORD_MAX);
      }
      addText(t);
      imgChanged();
      if (!at) setTool("select");
      select(t);
      push({ t: "tadd", tx: t });
      return t;
    }
    // editText 는 글상자 t 의 내용을 c 로 바꾼다(되돌리기 한 단계 — 같으면 하지 않는다). 원문이 비면 지운다.
    function editText(t, c) {
      if (readOnly || locked || texts.get(t.id) !== t) return false;
      if (!c.src) { removeText(t); imgChanged(); push({ t: "tdel", tx: t }); return true; }
      const from = contentOf(t);
      if (from.src === c.src && from.kind === c.kind && from.lang === c.lang && from.theme === c.theme && from.spans === c.spans) return false;
      if (c.src.length > t.src.length && !textRoom(0, c.src.length - t.src.length)) { if (cb.textFull) cb.textFull(); return false; }
      const to = { src: c.src, spans: c.spans || [], kind: c.kind, lang: c.lang || "", theme: c.theme || "" };
      setContent(t, to);
      push({ t: "tedit", tx: t, from, to });
      return true;
    }
    // fillFormat 은 호스트 format 의 결과(조각·언어)를 글상자 t 에 채운다 — 원문이 그대로일 때만(그사이 고쳤으면 버린다). 되돌리기 단계를 만들지 않고,
    // 그 원문을 든 되돌리기·다시 하기 값에도 채운다(되돌렸다 다시 해도 칠한 채). 판이 바뀐 것이니 저장·중계는 부른다(cb.change·touch).
    function fillFormat(t, src, spans, lang) {
      if (t.src !== src || dead) return false;
      t.spans = spans;
      if (lang && !t.lang) t.lang = lang;
      for (const list of [undoStack, redoStack]) for (const o of list) if (o.tx === t) for (const c of [o.from, o.to]) if (c && c.src === src) { c.spans = spans; if (lang && !c.lang) c.lang = lang; }
      if (texts.get(t.id) === t) { reflow(t); touch({ tx: t }); cb.change(); }
      return true;
    }
    function setEditing(t) { editing = t || null; imgChanged(); liveDirty = true; kick(); }
    // select 는 그림이나 글상자 하나를 고른다(둘을 함께 고르지 않는다 — null 은 둘 다 푼다).
    function select(o) {
      const isT = !!o && typeof o.src === "string";
      if (isT ? tsel === o && !sel : sel === o && !tsel) return;
      sel = isT ? null : o; tsel = isT ? o : null;
      liveDirty = true; kick();
    }
    // deleteSelected 는 고른 그림·글상자를 지운다(되돌리기 한 단계).
    function deleteSelected() {
      if (readOnly || locked || mode || (!sel && !tsel)) return false;
      if (tsel) { const t = tsel; removeText(t); imgChanged(); push({ t: "tdel", tx: t }); return true; }
      const im = sel;
      removeImg(im);
      imgChanged();
      push({ t: "idel", im });
      return true;
    }
    // touch 는 작업 op 가 건드린 획·그림을 중계에 알린다(cb.touch — 표면의 중계 출구가 그 판의 바뀐 것만 다시 본다. 없으면 아무 일도 없다).
    function touch(op) { if (!cb.touch) return; if (op.tx) cb.touch("t", op.tx); else if (op.im) cb.touch("i", op.im); else for (const s of op.list) cb.touch("s", s); }
    function apply(op, dir) { // dir 1 = 하기, -1 = 되돌리기
      if (op.t === "tmove") { setTextGeom(op.tx, dir === 1 ? op.to : op.from); touch(op); return true; }
      if (op.t === "tedit") {
        const c = dir === 1 ? op.to : op.from;
        if (c.src.length > op.tx.src.length && !textRoom(0, c.src.length - op.tx.src.length)) { if (cb.textFull) cb.textFull(); return false; }
        setContent(op.tx, c); touch(op); return true;
      }
      if (op.t === "tadd" || op.t === "tdel") {
        const add = (op.t === "tadd") === (dir === 1);
        if (add) { if (!textRoom(1, op.tx.src.length)) { if (cb.textFull) cb.textFull(); return false; } addText(op.tx); } else removeText(op.tx);
        imgChanged();
        touch(op);
        return true;
      }
      if (op.t === "imove") { setGeom(op.im, dir === 1 ? op.to : op.from); touch(op); return true; }
      if (op.t === "iadd" || op.t === "idel") {
        const add = (op.t === "iadd") === (dir === 1);
        if (add) { if (!imgRoom(1, op.im.bytes)) { cb.imgFull(); return false; } addImg(op.im); } else removeImg(op.im);
        imgChanged();
        touch(op);
        return true;
      }
      const adding = (op.t === "add") === (dir === 1);
      if (adding && !room(op.list.length, ptsOf(op.list))) { cb.full(); return false; }
      for (const s of op.list) adding ? addStroke(s) : removeStroke(s);
      // 다시 하기로 돌아온 새 획은 맨 위라 덧그리고, 되돌리기로 돌아온 지운 획(옛 획)은 차례를 지키려고 그 자리 타일을 다시 굽는다
      if (adding && op.t === "add" && op.list.length <= 60) { for (const s of op.list) addToTiles(s); kick(); }
      else invalidate(op.list);
      touch(op);
      return true;
    }
    // push 는 새 작업이다 — 다시 하기 더미를 비운다. 버린 단계에 그림이 있었으면 닿지 않게 된 그림의 bmp 를 놓는다(reap). 되돌리기 더미에는 상한이 없다.
    function push(op) { const dropped = redoStack; undoStack.push(op); redoStack = []; if (dropped.some(o => o.im)) reap(); touch(op); cb.bar(); cb.change(); }
    function undo() { if (readOnly || locked || mode) return; const op = undoStack.pop(); if (!op) return; if (!apply(op, -1)) { undoStack.push(op); return; } redoStack.push(op); cb.bar(); cb.change(); }
    function redo() { if (readOnly || locked || mode) return; const op = redoStack.pop(); if (!op) return; if (!apply(op, 1)) { redoStack.push(op); return; } undoStack.push(op); cb.bar(); cb.change(); }

    // ---- 입력
    const ptrs = new Map();        // pointerId → { type, x, y, ignored }
    let mode = null;               // { kind: "draw"|"erase"|"pan"|"pinch"|"imove"|"isize", … }
    let space = false, mouse = { x: 0, y: 0 }, hover = null, overText = false;
    const touches = () => [...ptrs.entries()].filter(([, p]) => p.type === "touch" && !p.ignored);
    const drawTool = () => !readOnly && !locked && (prefs.tool === "pen" || prefs.tool === "hl" || prefs.tool === "erase");
    const selTool = () => !readOnly && !locked && prefs.tool === "select";
    const imgMode = () => !!mode && (mode.kind === "imove" || mode.kind === "isize");
    const txtMode = () => !!mode && (mode.kind === "tmove" || mode.kind === "tsize");
    const textTool = () => !readOnly && !locked && prefs.tool === "text";

    // ---- 고르기 도구(그림 — 머리 주석 「그림」)
    // hitImage 는 화면 점 (cx, cy) 아래의 맨 위 그림(나중에 넣은 것)이다.
    function hitImage(cx, cy) {
      const w = C.toWorld(view, cx, cy);
      let top = null;
      for (const im of igrid.query([w.x, w.y, w.x, w.y])) if (w.x >= im.x && w.x <= im.x + im.w && w.y >= im.y && w.y <= im.y + im.h && (!top || im.id > top.id)) top = im;
      return top;
    }
    // hitHandle 은 고른 그림의 귀 손잡이 번호다(0 왼쪽 위·1 오른쪽 위·2 오른쪽 아래·3 왼쪽 아래, 없으면 -1). 화면 px 로 잰다(확대와 무관).
    function hitHandle(cx, cy, type) {
      if (!sel) return -1;
      const a = C.toScreen(view, sel.x, sel.y), b = C.toScreen(view, sel.x + sel.w, sel.y + sel.h), r = HIT_PX[type] || HIT_PX.mouse;
      const cs = [[a.x, a.y], [b.x, a.y], [b.x, b.y], [a.x, b.y]];
      let best = -1, bd = Infinity;
      cs.forEach(([x, y], i) => { const d = Math.hypot(cx - x, cy - y); if (d <= r && d < bd) { bd = d; best = i; } });
      return best;
    }
    // hitText 는 화면 점 아래의 맨 위 글상자(나중에 넣은 것)다 — 고치는 중인 것은 뺀다.
    function hitText(cx, cy) {
      const w = C.toWorld(view, cx, cy);
      let top = null;
      for (const t of tgrid.query([w.x, w.y, w.x, w.y])) if (t !== editing && w.x >= t.x && w.x <= t.x + t.w && w.y >= t.y && w.y <= t.y + t.h && (!top || t.id > top.id)) top = t;
      return top;
    }
    // hitTextHandle 은 고른 글상자의 폭 손잡이다(4 왼쪽 가운데·5 오른쪽 가운데, 없으면 -1).
    function hitTextHandle(cx, cy, type) {
      if (!tsel) return -1;
      const a = C.toScreen(view, tsel.x, tsel.y), b = C.toScreen(view, tsel.x + tsel.w, tsel.y + tsel.h), r = HIT_PX[type] || HIT_PX.mouse, my = (a.y + b.y) / 2;
      const dl = Math.hypot(cx - a.x, cy - my), dr = Math.hypot(cx - b.x, cy - my);
      return dr <= r && dr <= dl ? 5 : dl <= r ? 4 : -1;
    }
    // onImage 는 고르기 도구에서 이 누름이 그림·글상자 조작으로 시작하는가다(손잡이나 그림·글상자 위).
    const onImage = (cx, cy, type) => hitHandle(cx, cy, type) >= 0 || hitTextHandle(cx, cy, type) >= 0 || !!hitImage(cx, cy) || !!hitText(cx, cy);
    // startSelect 는 고르기 도구의 누름이다 — 손잡이면 크기, 그림·글상자면 고르고 옮기기, 빈 곳이면 고르기를 풀고 판 이동.
    // 글상자는 그림 위에 그리므로 먼저 잡힌다(고른 그림의 귀 손잡이는 그보다 먼저).
    function startSelect(e, type) {
      const tc = hitTextHandle(e.clientX, e.clientY, type), tt = tc >= 0 ? tsel : hitHandle(e.clientX, e.clientY, type) >= 0 ? null : hitText(e.clientX, e.clientY);
      if (tt) {
        select(tt);
        mode = { kind: tc >= 0 ? "tsize" : "tmove", id: e.pointerId, type, tx: tt, c: tc, w0: C.toWorld(view, e.clientX, e.clientY), o: { x: tt.x, y: tt.y, w: tt.w }, g: null };
        return;
      }
      const c = hitHandle(e.clientX, e.clientY, type), im = c >= 0 ? sel : hitImage(e.clientX, e.clientY);
      if (!im) { select(null); startPan(e.pointerId, e.clientX, e.clientY, type); return; }
      select(im);
      mode = { kind: c >= 0 ? "isize" : "imove", id: e.pointerId, type, im, c, w0: C.toWorld(view, e.clientX, e.clientY), o: { x: im.x, y: im.y, w: im.w, h: im.h }, g: null };
    }
    // startTextPress 는 글 도구에서 글상자 위의 누름이다 — 옮기기(tmove)로 잡되 press 가 남아 있는 동안(TEXT_DRAG_PX 안)은 움직이지 않는다.
    // 문턱을 넘으면 옮기기, 넘지 않고 떼면 cb.tap(그 자리 — 고치기). 고르지는 않는다(글 도구에는 고르기 테두리가 없다).
    function startTextPress(e, type, t) {
      mode = { kind: "tmove", id: e.pointerId, type, tx: t, c: -1, w0: C.toWorld(view, e.clientX, e.clientY), o: { x: t.x, y: t.y, w: t.w }, g: null,
        press: { x: e.clientX, y: e.clientY, r: TEXT_DRAG_PX[type] || TEXT_DRAG_PX.mouse } };
    }
    // imageTo 는 옮기기·크기 조절 중의 포인터 자리다. 옮기기는 왼쪽 위가 격자(GRID)에 붙는다. 크기는 비율을 지키고 맞은편 귀를 고정한 채
    // 폭이 격자 배수가 되게 한다(맞은편 귀가 격자에 있으면 움직이는 귀의 x 가 격자에 붙는다) — 폭은 격자 한 칸 이상, 그림이 좌표 범위 안에 들 만큼까지.
    // 유효성(imgOk — 좌표·크기 범위)이 격자 최소 한 칸보다 먼저다: 고정한 귀를 둔 채 유효한 결과가 없으면(좌표 끝의 작은 그림 등) 그 움직임을
    // 적용하지 않고 직전 유효 상태(d.g, 없으면 처음 자리)를 둔다. 높이가 IMG_MIN 아래로 내려가지 않을 만큼의 폭도 하한이다(아주 납작한 그림).
    function imageTo(cx, cy) {
      const d = mode, o = d.o, w = C.toWorld(view, cx, cy), M = C.COORD_MAX;
      let g;
      if (d.kind === "imove") {
        g = { x: C.clamp(snapG(o.x + w.x - d.w0.x), -M, M - o.w), y: C.clamp(snapG(o.y + w.y - d.w0.y), -M, M - o.h), w: o.w, h: o.h };
      } else {
        const ratio = o.h / o.w, right = d.c === 1 || d.c === 2, bottom = d.c === 2 || d.c === 3;
        const ax = right ? o.x : o.x + o.w, ay = bottom ? o.y : o.y + o.h;
        const room = Math.min(right ? M - ax : ax + M, (bottom ? M - ay : ay + M) / ratio, M, M / ratio);
        // 폭은 격자 배수로 [minW, maxW] — maxW < minW 면(고정한 귀를 둔 채 들 자리가 없다) 아래 imgOk 가 그 움직임을 버린다
        let minW = Math.max(GRID, Math.ceil(C.IMG_MIN / ratio / GRID) * GRID);
        if (minW * ratio < C.IMG_MIN) minW += GRID; // 부동소수로 높이가 하한에 조금 못 미치면 한 칸 더(예: 9344×0.02 → 4672 이면 0.00999…)
        const maxW = Math.floor(room / GRID) * GRID;
        const nw = Math.min(Math.max(snapG(right ? w.x - ax : ax - w.x), minW), maxW), nh = nw * ratio;
        g = { x: right ? ax : ax - nw, y: bottom ? ay : ay - nh, w: nw, h: nh };
      }
      if (!imgOk(g)) return; // 유효하지 않은 움직임은 적용하지 않는다(직전 유효 상태를 둔다)
      const prev = d.g || o;
      if (g.x === prev.x && g.y === prev.y && g.w === prev.w && g.h === prev.h) return;
      if (!d.g) setSnapping(true); // 처음 움직일 때 옅은 격자
      d.g = g;
      imgDirty = true; liveDirty = true; kick(); // 그림 층의 제 차례에 지금 자리로, 테두리·손잡이는 live 층에
    }
    // endImage 는 옮기기·크기 조절을 끝낸다 — 바뀌었으면 되돌리기 한 단계. keep 이 거짓이거나 확정할 자리가 유효하지 않으면(imgOk) 버린다(제자리로).
    function endImage(keep) {
      const d = mode;
      mode = null;
      setSnapping(false);
      const im = d.im, g = d.g;
      imgDirty = true; liveDirty = true; kick();
      if (!keep || !g || !imgOk(g)) return;
      const from = { x: im.x, y: im.y, w: im.w, h: im.h };
      setGeom(im, g);
      push({ t: "imove", im, from, to: { x: g.x, y: g.y, w: g.w, h: g.h } });
    }
    // textTo 는 글상자 옮기기(왼쪽 위가 격자에 붙는다)·폭 바꾸기(맞은편 가장자리 고정, 폭은 글자 두 개 이상 — 격자 한 칸보다 크면 격자 배수)다.
    function textTo(cx, cy) {
      const d = mode, o = d.o, w = C.toWorld(view, cx, cy), M = C.COORD_MAX;
      if (d.press) { if (Math.hypot(cx - d.press.x, cy - d.press.y) <= d.press.r) return; d.press = null; } // 글 도구의 누름 — 문턱을 넘어야 옮긴다
      let g;
      if (d.kind === "tmove") g = { x: C.clamp(snapG(o.x + w.x - d.w0.x), -M, M - o.w), y: C.clamp(snapG(o.y + w.y - d.w0.y), -M, M), w: o.w };
      else {
        const minW = Math.max(2 * d.tx.fs, C.IMG_MIN), right = d.c === 5, ax = right ? o.x : o.x + o.w;
        let nw = right ? w.x - ax : ax - w.x;
        nw = Math.max(minW, nw >= GRID ? snapG(nw) : nw);
        g = { x: right ? ax : ax - nw, y: o.y, w: nw };
      }
      if (!textOk(g)) return;
      const prev = d.g || o;
      if (g.x === prev.x && g.y === prev.y && g.w === prev.w) return;
      if (!d.g) setSnapping(true);
      d.g = g;
      imgDirty = true; liveDirty = true; kick();
    }
    // endText 는 글상자 옮기기·폭 바꾸기를 끝낸다 — 바뀌었으면 되돌리기 한 단계(keep 이 거짓이면 제자리로).
    function endText(keep) {
      const d = mode;
      mode = null;
      setSnapping(false);
      imgDirty = true; liveDirty = true; kick();
      const t = d.tx, g = d.g;
      if (!keep || !g || !textOk(g)) return;
      const from = { x: t.x, y: t.y, w: t.w };
      setTextGeom(t, g);
      push({ t: "tmove", tx: t, from, to: { x: g.x, y: g.y, w: g.w } });
    }
    function setSnapping(on) {
      if (snapping === !!on) return;
      snapping = !!on;
      stageClass();
      if (!snapping && bg !== "grid") { stage.style.backgroundSize = ""; stage.style.backgroundPosition = ""; }
      baseDirty = true; kick();
    }

    function startTool(e, type) {
      const w = C.toWorld(view, e.clientX, e.clientY);
      if (prefs.tool === "erase") {
        mode = { kind: "erase", id: e.pointerId, type, removed: [], lx: w.x, ly: w.y };
        eraseTo(w.x, w.y);
        return;
      }
      const tool = prefs.tool;
      const s = { id: nextId++, tool, color: prefs.color[tool], w: prefs.width[tool] / view.z, pts: [] };
      mode = { kind: "draw", id: e.pointerId, type, s, lp: null, lt: 0, skipped: null, pred: null, cx: e.clientX, cy: e.clientY };
      addPoint(e.clientX, e.clientY, e.pressure, e.timeStamp, type);
      kick();
    }
    function addPoint(cx, cy, pressure, ts, type) {
      const d = mode, s = d.s, w = C.toWorld(view, cx, cy), n = s.pts.length;
      // 좌표 범위 밖(화면 밖으로 붙잡은 포인터 등) — 이 획은 여기서 끝낸다(다시 들어와도 잇지 않는다 — 떼고 다시 그어야 새 획). 첫 점이면 획을 만들지 않는다
      if (!C.inRange(w.x, w.y)) {
        if (n) finishDraw(); else { mode = null; liveDirty = true; kick(); }
        cb.edge();
        return;
      }
      if (n) {
        const lx = s.pts[n - 3], ly = s.pts[n - 2], dist = Math.hypot(w.x - lx, w.y - ly) * view.z;
        if (dist < MIN_STEP_PX) { d.skipped = { cx, cy, pressure, ts }; return; }
        d.speed = dist / Math.max(1, ts - d.lt);
      }
      let p;
      if (type === "pen" && pressure > 0) p = pressure;
      else p = C.speedPressure(d.lp, n ? d.speed : 0.3);
      s.pts.push(w.x, w.y, Math.round(p * 1000) / 1000);
      d.lp = p; d.lt = ts; d.skipped = null;
      if (s.pts.length / 3 >= STROKE_PTS) { finishDraw(); cb.long(); } // 한 획의 점 상한 — 여기서 끝낸다(다음 점부터 새 획으로 잇지 않는다)
    }
    // 좌표 지킴이: 일부 브라우저가 coalesced·predicted 사건에 엉뚱한 좌표(0,0 이나 화면 밖)를 실어 획이 화면 끝으로 튄다.
    // coalesced 점은 앞 점과 이 사건의 좌표 사이 근처에 있어야 하고, 예측 꼬리는 마지막 점에서 짧게만 뻗는다.
    function takeEvents(e) {
      const list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
      const evs = list && list.length ? list : [e];
      const px = mode.cx == null ? e.clientX : mode.cx, py = mode.cy == null ? e.clientY : mode.cy;
      const span = Math.hypot(e.clientX - px, e.clientY - py) + 24;
      let endOk = false;
      const d = mode, cut = () => mode !== d; // 점 상한으로 획이 끝났으면(addPoint) 이 사건의 나머지 점은 버린다
      for (const ev of evs) {
        const x = ev.clientX, y = ev.clientY;
        if (ev !== e && (Math.hypot(x - px, y - py) > span || Math.hypot(x - e.clientX, y - e.clientY) > span)) { guard.coal++; continue; }
        addPoint(x, y, ev.pressure, ev.timeStamp, d.type);
        if (cut()) return;
        endOk = x === e.clientX && y === e.clientY;
      }
      if (!endOk) addPoint(e.clientX, e.clientY, e.pressure, e.timeStamp, d.type); // 묶음이 이 사건의 자리에서 끝나지 않으면 그 자리를 넣는다
      if (cut()) return;
      mode.cx = e.clientX; mode.cy = e.clientY;
      mode.pred = null;
      if (mode.type === "pen" && e.getPredictedEvents) { // 예측은 펜에만 — 마우스·손가락은 쓴 자리만 그린다
        const pe = e.getPredictedEvents();
        if (pe && pe.length) {
          const pr = [], lastP = mode.lp == null ? 0.5 : mode.lp;
          for (const ev of pe) {
            if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > PRED_MAX_PX) { guard.pred++; break; }
            const w = C.toWorld(view, ev.clientX, ev.clientY);
            if (!C.inRange(w.x, w.y)) break; // 범위 밖 예측 꼬리는 그리지 않는다(그 점은 쓸 수 없다)
            pr.push(w.x, w.y, lastP);
          }
          mode.pred = pr.length ? pr : null;
        }
      }
      kick();
    }
    function finishDraw() {
      const d = mode, s = d.s;
      mode = null;
      if (d.skipped) { // 뗀 자리까지 — 거른 마지막 점을 넣는다(쓴 그대로 끝나게)
        const n = s.pts.length, w = C.toWorld(view, d.skipped.cx, d.skipped.cy);
        if (n && C.inRange(w.x, w.y) && Math.hypot(w.x - s.pts[n - 3], w.y - s.pts[n - 2]) * view.z > 0.05) s.pts.push(w.x, w.y, s.pts[n - 1]);
      }
      liveDirty = true;
      kick();
      if (!s.pts.length) return;
      if (!room(1, s.pts.length / 3)) { cb.full(); return; }
      geom(s);
      addStroke(s);
      addToTiles(s);
      push({ t: "add", list: [s] });
    }
    function cancelMode() { // 버린다(오므리기로 바뀐 한 손가락 획 등)
      if (!mode) return;
      if (mode.kind === "erase") endErase();
      if (imgMode()) { endImage(false); return; } // 그림 조작은 제자리로(오므리기·펜이 끼어듦)
      if (txtMode()) { endText(false); return; }
      mode = null; liveDirty = true; kick();
    }
    function eraseTo(x, y) {
      const d = mode, r = ERASE_PX / view.z, dx = x - d.lx, dy = y - d.ly, len = Math.hypot(dx, dy), steps = Math.max(1, Math.ceil(len / (r * 0.7)));
      for (let k = 1; k <= steps || k === 1; k++) {
        const px = d.lx + (dx * k) / steps, py = d.ly + (dy * k) / steps;
        for (const s of grid.query([px - r, py - r, px + r, py + r])) if (C.hitStroke(s, px, py, r)) { removeStroke(s); d.removed.push(s); invalidate([s]); }
        if (!len) break;
      }
      d.lx = x; d.ly = y; d.ex = x; d.ey = y;
      liveDirty = true; kick();
    }
    function endErase() { const d = mode; mode = null; if (d.removed.length) push({ t: "erase", list: d.removed }); liveDirty = true; kick(); }
    // tap 이 참이면 움직이지 않고 뗐을 때 고르기를 푼다(고르기 도구의 손가락 — 빈 곳을 톡 치기).
    function startPan(id, x, y, type, tap) { mode = { kind: "pan", id, type, lx: x, ly: y, sx: x, sy: y, tap: !!tap }; stage.classList.add("grabbing"); }
    function startPinch() {
      const t = touches().slice(0, 2);
      if (t.length < 2) return;
      const [a, b] = t.map(([, p]) => p), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      mode = { kind: "pinch", ids: t.map(([id]) => id), w0: C.toWorld(view, cx, cy), d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), z0: view.z };
    }
    function setView(v) {
      v = C.boundView(v, W, H); // 화면 전체가 좌표 범위 안이다(wbcore boundView)
      if (v.z !== view.z) lastZoomAt = nowMs();
      view = v; baseDirty = true; liveDirty = true; imgDirty = true; kick();
      cb.view();
    }
    const capture = id => { try { stage.setPointerCapture(id); } catch (err) { /* 합성 입력 */ } };

    function onDown(e) {
      e.preventDefault();
      cb.down();
      const type = e.pointerType || "mouse";
      ptrs.set(e.pointerId, { type, x: e.clientX, y: e.clientY, ignored: false });
      if (type === "pen") {
        if (mode && mode.type === "pen") return;
        if (mode && mode.kind === "draw" && mode.type === "mouse") finishDraw();
        else if (mode) cancelMode();
        for (const [, p] of ptrs) if (p.type === "touch") p.ignored = true; // 펜이 닿으면 이미 닿은 손가락(손바닥)은 뗄 때까지 무시
        stage.classList.remove("grabbing");
        const pt = textTool() ? hitText(e.clientX, e.clientY) : null;
        if (drawTool()) startTool(e, type); else if (selTool()) startSelect(e, type); else if (pt) startTextPress(e, type, pt); else startPan(e.pointerId, e.clientX, e.clientY, type);
        capture(e.pointerId);
        return;
      }
      if (type === "touch") {
        if (mode && mode.type === "pen") { ptrs.get(e.pointerId).ignored = true; return; } // 펜으로 쓰는 중의 손바닥
        const t = touches();
        if (t.length === 1) {
          // 손가락 하나는 이동 — 고르기 도구에서 그림(손잡이) 위에서 시작했을 때만 그림 조작(펜이 없는 기기를 위해)
          if (FINGER_DRAW && drawTool()) startTool(e, "touch");
          else if (selTool() && onImage(e.clientX, e.clientY, "touch")) startSelect(e, "touch");
          else if (textTool() && hitText(e.clientX, e.clientY)) startTextPress(e, "touch", hitText(e.clientX, e.clientY));
          else startPan(e.pointerId, e.clientX, e.clientY, "touch", selTool() || textTool());
        } else if (t.length === 2) {
          if (mode && mode.kind === "draw") cancelMode(); // 한 손가락 획 → 오므리기로 바뀌면 그 획은 버린다
          else if (mode && mode.kind === "erase") endErase();
          else if (imgMode() || txtMode()) cancelMode(); // 한 손가락 그림·글상자 조작 → 오므리기로 바뀌면 제자리로
          startPinch();
        } else { ptrs.get(e.pointerId).ignored = true; return; }
        capture(e.pointerId);
        return;
      }
      // mouse
      if (mode) return;
      if (e.button === 1 || (e.button === 0 && space)) startPan(e.pointerId, e.clientX, e.clientY, "mouse");
      else if (e.button === 0 && drawTool()) startTool(e, "mouse");
      else if (e.button === 0 && selTool()) startSelect(e, "mouse");
      else if (e.button === 0 && textTool() && hitText(e.clientX, e.clientY)) startTextPress(e, "mouse", hitText(e.clientX, e.clientY));
      else if (e.button === 0) startPan(e.pointerId, e.clientX, e.clientY, "mouse");
      else return;
      capture(e.pointerId);
    }
    function onMove(e) {
      if (e.pointerType === "mouse") { mouse.x = e.clientX; mouse.y = e.clientY; }
      const p = ptrs.get(e.pointerId);
      if (prefs.tool === "erase" && (!mode || mode.kind === "erase")) { hover = { x: e.clientX, y: e.clientY }; liveDirty = true; kick(); }
      if (!mode && e.pointerType !== "touch") setOverText(textTool() && !!hitText(e.clientX, e.clientY)); // 글 도구에서 글상자 위면 옮기기 커서
      if (!p || p.ignored || !mode) { if (p) { p.x = e.clientX; p.y = e.clientY; } return; }
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (mode.kind === "draw" && mode.id === e.pointerId) takeEvents(e);
      else if (mode.kind === "erase" && mode.id === e.pointerId) { const w = C.toWorld(view, e.clientX, e.clientY); eraseTo(w.x, w.y); }
      else if (mode.kind === "pan" && mode.id === e.pointerId) setView(C.panBy(view, dx, dy));
      else if (imgMode() && mode.id === e.pointerId) imageTo(e.clientX, e.clientY);
      else if (txtMode() && mode.id === e.pointerId) textTo(e.clientX, e.clientY);
      else if (mode.kind === "pinch" && mode.ids.includes(e.pointerId)) {
        const a = ptrs.get(mode.ids[0]), b = ptrs.get(mode.ids[1]);
        if (!a || !b) return;
        const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
        setView(C.anchor(mode.w0, cx, cy, mode.z0 * (d / mode.d0)));
      }
    }
    function onUp(e) {
      const p = ptrs.get(e.pointerId);
      if (!p) return;
      ptrs.delete(e.pointerId);
      if (!mode || p.ignored) return;
      if (mode.kind === "draw" && mode.id === e.pointerId) finishDraw();
      else if (mode.kind === "erase" && mode.id === e.pointerId) endErase();
      else if (mode.kind === "pan" && mode.id === e.pointerId) {
        const d = mode;
        mode = null; stage.classList.remove("grabbing");
        if (d.tap && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 6) { if (textTool() && cb.tap) cb.tap(e.clientX, e.clientY); else select(null); }
      }
      else if (imgMode() && mode.id === e.pointerId) endImage(e.type !== "pointercancel");
      else if (txtMode() && mode.id === e.pointerId) {
        if (mode.press) { mode = null; liveDirty = true; kick(); if (e.type === "pointerup" && cb.tap) cb.tap(e.clientX, e.clientY); } // 글 도구에서 움직이지 않고 뗐다 — 고치기
        else endText(e.type !== "pointercancel");
      }
      else if (mode.kind === "pinch" && mode.ids.includes(e.pointerId)) {
        mode = null;
        const rest = touches(); // 두 손가락 중 하나를 떼면 남은 손가락으로 이동을 잇는다(그리기는 새로 닿을 때만)
        if (rest.length === 1) startPan(rest[0][0], rest[0][1].x, rest[0][1].y, "touch");
        else if (rest.length >= 2) startPinch();
      }
    }
    function pointer(type, e) {
      if (type === "pointerdown") onDown(e);
      else if (type === "pointermove") onMove(e);
      else if (type === "pointerup" || type === "pointercancel" || type === "lostpointercapture") onUp(e);
    }
    function leave() { setOverText(false); if (hover) { hover = null; liveDirty = true; kick(); } }
    function setOverText(on) { if (overText !== on) { overText = on; stageClass(); } }
    function wheel(e) {
      e.preventDefault();
      let dx = e.deltaX, dy = e.deltaY;
      if (e.deltaMode === 1) { dx *= 16; dy *= 16; } else if (e.deltaMode === 2) { dx *= H; dy *= H; }
      if (e.ctrlKey || e.metaKey) { if (!gest) setView(C.zoomAt(view, e.clientX, e.clientY, view.z * Math.exp(-dy * 0.01))); }
      else setView(C.panBy(view, -dx, -dy));
    }
    // Safari(맥 트랙패드 오므리기)의 gesture 이벤트 — 손가락이 판에 닿아 있으면(iPad 오므리기) pointer 쪽이 맡는다.
    let gest = null;
    function gesture(type, e) {
      e.preventDefault();
      if (type === "gesturestart") {
        if (touches().length || [...ptrs.values()].some(p => p.type === "touch")) { gest = null; return; }
        const x = e.clientX != null ? e.clientX : mouse.x, y = e.clientY != null ? e.clientY : mouse.y;
        gest = { z0: view.z, w0: C.toWorld(view, x, y), x, y };
      } else if (type === "gesturechange") { if (gest) setView(C.anchor(gest.w0, gest.x, gest.y, gest.z0 * e.scale)); }
      else gest = null;
    }
    function setSpace(on) { space = !!on; stage.classList.toggle("grab", space); }

    // ---- 프레임
    let rafId = 0, liveDirty = true, imgDirty = true;
    function kick() { if (!rafId && !dead) rafId = raf(frame); }
    // drawImages 는 그림 층을 다시 그린다 — 화면에 걸친 그림(공간 색인)을 넣은 차례(id)로. 옮기기·크기 조절 중인 그림은 제 차례에 지금 자리(mode.g)로.
    // 자리 맞춤은 획 타일과 같다(판 원점의 평행 이동을 장치 px 로 반올림 — composite).
    function drawImages(v) {
      const k = v.z * dpr, tx = Math.round(-v.x * k), ty = Math.round(-v.y * k);
      ictx.setTransform(1, 0, 0, 1, 0, 0);
      ictx.clearRect(0, 0, imgC.width, imgC.height);
      if (!images.size) { drawTexts(k, tx, ty, [v.x, v.y, v.x + W / v.z, v.y + H / v.z]); return; }
      const vb = [v.x, v.y, v.x + W / v.z, v.y + H / v.z], d = imgMode() && mode.g ? mode : null;
      const list = igrid.query(vb);
      if (d && images.get(d.im.id) === d.im && !list.includes(d.im)) { list.push(d.im); list.sort((a, b) => a.id - b.id); }
      for (const im of list) {
        const g = d && d.im === im ? d.g : im;
        if (C.boxHit(C.imageBox(g), vb)) paintImage(ictx, im, k, tx, ty, g);
      }
      drawTexts(k, tx, ty, vb);
    }
    // drawTexts 는 그림 위에 글상자를 넣은 차례(id)로 그린다(획 타일은 그 위 층). 옮기기·폭 조절 중인 것은 지금 자리(mode.g)로, 고치는 중인 것은 그리지 않는다.
    function drawTexts(k, tx, ty, vb) {
      if (!texts.size) return;
      const d = txtMode() && mode.g ? mode : null, list = tgrid.query(vb);
      if (d && texts.get(d.tx.id) === d.tx && !list.includes(d.tx)) { list.push(d.tx); list.sort((a, b) => a.id - b.id); }
      for (const t of list) if (t !== editing) paintText(ictx, t, k, tx, ty, bg, d && d.tx === t ? d.g : null);
    }
    function visibleTiles(L, v) { return C.tilesFor(v, W, H, L.T); }
    function composite(v) {
      const k = v.z * dpr;
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      bctx.clearRect(0, 0, baseC.width, baseC.height);
      if (cur.z !== v.z) { drawScaled(cur, v); return; }
      const vis = visibleTiles(cur, v);
      let anyMissing = false;
      for (const [i, j] of vis) if (!cur.tiles.has(i + "," + j)) { anyMissing = true; break; }
      if (anyMissing && prev) drawScaled(prev, v);
      const ox = Math.round(-v.x * k), oy = Math.round(-v.y * k);
      for (const [i, j] of vis) {
        const t = cur.tiles.get(i + "," + j);
        if (!t) continue;
        t.used = frameNo;
        const x = i * TILE + ox, y = j * TILE + oy;
        if (anyMissing && prev) bctx.clearRect(x, y, TILE, TILE);
        bctx.drawImage(t.c, x, y);
      }
      if (!anyMissing && prev) { prev.dropAll(); prev = null; }
    }
    function drawScaled(L, v) {
      const k = v.z * dpr, size = TILE * k / (L.z * L.dpr);
      for (const [i, j] of visibleTiles(L, v)) {
        const t = L.tiles.get(i + "," + j);
        if (!t) continue;
        t.used = frameNo;
        bctx.drawImage(t.c, (i * L.T - v.x) * k, (j * L.T - v.y) * k, size, size);
      }
    }
    function evict() {
      const n = (cur ? cur.tiles.size : 0) + (prev ? prev.tiles.size : 0);
      if (n <= MAX_TILES) return;
      if (prev) { prev.dropAll(); prev = null; }
      if (cur.tiles.size <= MAX_TILES) return;
      const old = [...cur.tiles.entries()].sort((a, b) => a[1].used - b[1].used);
      for (let q = 0; q < old.length - MAX_TILES; q++) cur.drop(old[q][0]);
    }
    function frame() {
      rafId = 0;
      if (dead) return;
      frameNo++;
      const t0 = nowMs();
      let again = false;
      const v = C.snap(view, dpr);
      // 단계: 배율이 멈추면 새 단계
      if (!cur) cur = new Level(v.z);
      if (cur.z !== v.z) {
        if (t0 - lastZoomAt >= ZOOM_SETTLE) {
          if (prev) prev.dropAll();
          prev = cur.tiles.size ? cur : null;
          if (!prev) cur.dropAll();
          cur = new Level(v.z);
          baseDirty = true;
        } else again = true;
      }
      // 굽기
      if (cur.z === v.z) {
        const todo = visibleTiles(cur, v).filter(([i, j]) => !cur.tiles.has(i + "," + j));
        const tb = nowMs();
        let baked = 0;
        for (const [i, j] of todo) {
          bake(cur, i, j); baked++;
          if (nowMs() - tb > BAKE_BUDGET) break;
        }
        if (baked) baseDirty = true;
        if (baked < todo.length) again = true;
      }
      if (imgDirty) {
        imgDirty = false;
        drawImages(v);
      }
      if (baseDirty) {
        baseDirty = false;
        composite(v);
        evict();
        paintGrid(v);
      }
      // 진행 중 획
      if (liveDirty || (mode && mode.kind === "draw")) {
        liveDirty = false;
        drawLive(v);
      }
      if (again) kick();
    }
    function drawLive(v) {
      const k = v.z * dpr;
      lctx.setTransform(1, 0, 0, 1, 0, 0);
      lctx.clearRect(0, 0, liveC.width, liveC.height);
      if (mode && mode.kind === "draw" && mode.s.pts.length) {
        const s = mode.s, pred = mode.pred;
        s.ox = s.pts[0]; s.oy = s.pts[1];
        let path, joins = null;
        if (s.tool === "hl") path = linePath(drawPts(pred ? s.pts.concat(pred) : s.pts, s.w), s.ox, s.oy);
        else {
          const o = C.outline(drawPts(pred ? s.pts.concat(pred) : s.pts, s.w), s.w);
          path = polyPath(o.poly, s.ox, s.oy);
          if (o.joins.length) joins = circlesPath(o.joins, s.ox, s.oy);
        }
        paint(lctx, s, k, -v.x * k, -v.y * k, path, joins);
      }
      drawSel(v); // 고른 그림의 테두리·손잡이만(그림 자체는 그림 층에 — drawImages)
      const eh = mode && mode.kind === "erase" ? C.toScreen(view, mode.ex, mode.ey) : hover && prefs.tool === "erase" ? hover : null;
      if (eh) {
        lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        lctx.strokeStyle = dark() ? "rgba(255,255,255,.8)" : "rgba(0,0,0,.7)";
        lctx.lineWidth = 1.5;
        lctx.beginPath(); lctx.arc(eh.x, eh.y, ERASE_PX, 0, Math.PI * 2); lctx.stroke();
      }
    }
    // drawSel 은 고른 그림의 테두리와 네 귀 손잡이다(화면 px 크기 — 확대와 무관). cb.sel 에 화면 상자를 알린다(지우기 단추 자리).
    let selKey = "";
    function drawSel(v) {
      let r = null;
      if (sel && images.has(sel.id)) {
        const g = imgMode() && mode.im === sel && mode.g ? mode.g : sel, a = C.toScreen(v, g.x, g.y);
        r = { x: a.x, y: a.y, w: g.w * v.z, h: g.h * v.z };
        lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        lctx.strokeStyle = "#2f7cf6"; lctx.lineWidth = 1.5;
        lctx.strokeRect(r.x, r.y, r.w, r.h);
        lctx.fillStyle = "#fff";
        for (const [x, y] of [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]]) {
          lctx.fillRect(x - HANDLE_PX, y - HANDLE_PX, 2 * HANDLE_PX, 2 * HANDLE_PX);
          lctx.strokeRect(x - HANDLE_PX, y - HANDLE_PX, 2 * HANDLE_PX, 2 * HANDLE_PX);
        }
      }
      if (tsel && texts.has(tsel.id) && tsel !== editing) {
        const g = txtMode() && mode.tx === tsel && mode.g ? mode.g : tsel, a = C.toScreen(v, g.x, g.y);
        r = { x: a.x, y: a.y, w: g.w * v.z, h: tsel.h * v.z, text: true };
        lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        lctx.strokeStyle = "#2f7cf6"; lctx.lineWidth = 1.5;
        lctx.strokeRect(r.x, r.y, r.w, r.h);
        lctx.fillStyle = "#fff";
        for (const [x, y] of [[r.x, r.y + r.h / 2], [r.x + r.w, r.y + r.h / 2]]) {
          lctx.fillRect(x - HANDLE_PX, y - HANDLE_PX, 2 * HANDLE_PX, 2 * HANDLE_PX);
          lctx.strokeRect(x - HANDLE_PX, y - HANDLE_PX, 2 * HANDLE_PX, 2 * HANDLE_PX);
        }
      }
      const key = r ? [r.x, r.y, r.w, r.h].map(Math.round).join() : "";
      if (key !== selKey) { selKey = key; cb.sel(r); }
    }
    function paintGrid(v) {
      if (bg !== "grid" && !snapping) return; // 옮기기·크기 조절 동안은 바탕이 격자가 아니어도 옅은 격자(CSS .snapping)
      let g = GRID * v.z;
      while (g < 12) g *= 4;
      while (g > 160) g /= 4;
      stage.style.backgroundSize = g + "px " + g + "px";
      stage.style.backgroundPosition = (((-v.x * v.z) % g) + g) % g + "px " + ((((-v.y * v.z) % g) + g) % g) + "px";
    }

    // ---- 크기·회전
    function resize() {
      const nw = stage.clientWidth, nh = stage.clientHeight, nd = window.devicePixelRatio || 1;
      if (nw === W && nh === H && nd === dpr) return;
      const c = W ? C.toWorld(view, W / 2, H / 2) : null; // 가운데를 지킨다
      W = nw; H = nh;
      if (nd !== dpr) { dpr = nd; if (cur) cur.dropAll(); if (prev) prev.dropAll(); cur = prev = null; }
      for (const cv of [imgC, baseC, liveC]) {
        cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
        cv.style.width = W + "px"; cv.style.height = H + "px";
      }
      if (c) view = C.anchor(c, W / 2, H / 2, view.z);
      view = C.boundView(view, W, H);
      baseDirty = liveDirty = imgDirty = true;
      kick();
      if (cb.resized) cb.resized(); // 화면 크기·보기가 바뀌었다(cb.view 와 달리 사람이 옮긴 것이 아니다 — 중계·보기 전용 화면의 따라가기)
    }

    // ---- 도구·바탕
    function stageClass() {
      stage.className = "itda-wb-stage bg-" + bg + (space ? " grab" : "") + (prefs.tool === "erase" ? " erasing" : "") + (prefs.tool === "select" ? " selecting" : "") + (prefs.tool === "text" ? " texting" + (overText ? " over-text" : "") : "")
        + (snapping ? " snapping" : "") + (readOnly ? " readonly" : "") + (locked ? " locked" : "");
    }
    function setTool(t) {
      if (mode && (mode.kind === "draw" || mode.kind === "erase" || imgMode() || txtMode())) return;
      prefs.tool = t; hover = null; liveDirty = true; kick();
      if (t !== "select") select(null);
      stageClass();
      cb.bar();
    }
    function applyBg(b) {
      bg = C.BGS.includes(b) ? b : "dark";
      stageClass();
      if (bg !== "grid") { stage.style.backgroundSize = ""; stage.style.backgroundPosition = ""; }
      imgDirty = true; // 그림 자리 표시의 색도 바탕을 따른다
      restyle(); // 글상자의 기본 테마가 바탕을 따른다(어두운 판·밝은 판 — 머리 주석 「테마」)
      invalidate("all"); // 기본 펜 색·형광펜 투명도가 바탕을 따른다
    }
    function setBg(b) {
      if (readOnly || locked || b === bg) return;
      applyBg(b);
      cb.bar();
      cb.change();
    }

    // load 는 판 하나를 연다 — 획·보기·바탕을 바꾸고 되돌리기를 비운다. ro 면 읽기 전용(그리기·지우기·바탕 바꾸기 없음 — 끌기는 이동).
    // 그림은 디코드를 시작해 두고(비동기 — 준비되면 그림 층을 다시 그린다) 앞 판의 bmp 는 모두 close 한다.
    function load(b, ro) {
      mode = null; ptrs.clear(); hover = null;
      strokes.clear(); grid.clear(); totalPts = 0; nextId = 1; undoStack = []; redoStack = [];
      images.clear(); igrid.clear(); imgBytes = 0; nextImg = 1; sel = null; gen++; closeHeld(); snapping = false;
      texts.clear(); tgrid.clear(); textChars = 0; nextText = 1; tsel = null; editing = null;
      if (cur) cur.dropAll(); if (prev) prev.dropAll(); cur = prev = null;
      readOnly = !!ro;
      for (const g of b.strokes || []) {
        const s = { id: nextId++, tool: g.tool, color: g.color, w: g.w, pts: g.pts };
        geom(s);
        addStroke(s);
      }
      for (const g of b.images || []) {
        const im = { id: nextImg++, x: g.x, y: g.y, w: g.w, h: g.h, mime: g.mime, data: g.data, bytes: C.b64Bytes(g.data), bmp: null, state: "wait" };
        addImg(im);
        decode(im);
      }
      bg = C.BGS.includes(b.bg) ? b.bg : "dark"; // 글상자 높이는 판 바탕의 테마로 잰다(아래 applyBg 가 다시 잰다)
      for (const g of b.texts || []) addText(Object.assign({ id: nextText++, h: 0, box: null }, textSpec(g)));
      view = C.boundView(b.view ? { x: b.view.x, y: b.view.y, z: C.clamp(b.view.z, C.ZMIN, C.ZMAX) } : { x: 0, y: 0, z: 1 }, W, H);
      lastZoomAt = 0;
      applyBg(b.bg);
      liveDirty = true;
      cb.bar();
      kick();
    }
    // commit 은 진행 중 그리기·지우기를 거기까지 확정해 판에 넣는다(저장하고 떠나는 모든 길이 먼저 부른다 — 머리 주석 「저장 때」).
    // 이동·오므리기는 그대로 둔다. 펜이 아직 닿아 있어도 이 획은 끝났다 — 떼고 다시 대야 새 획이다.
    // 그림 옮기기·크기 조절도 거기까지 확정한다.
    function commit() {
      if (!mode) return;
      if (mode.kind === "draw") finishDraw();
      else if (mode.kind === "erase") endErase();
      else if (imgMode()) endImage(true);
      else if (txtMode()) endText(true);
    }
    // lock 은 판을 바꾸거나 닫는 동안의 잠금이다 — 진행 중 획을 확정하고, 그리기·지우기·되돌리기·배경 바꾸기를 받지 않는다(이동·확대는 된다).
    function lock(on) {
      if (on) { commit(); select(null); }
      locked = !!on; hover = null; liveDirty = true; kick();
      stageClass();
      cb.bar();
    }
    // board 는 지금 판의 획·그림·보기·바탕이다(쓴 차례·넣은 차례 — serialize 에 넘긴다). 그림의 bmp 는 미리보기용이다(serialize 는 쓰지 않는다).
    function board() {
      const list = [...strokes.values()].sort((a, b) => a.id - b.id).map(s => ({ tool: s.tool, color: s.color, w: s.w, pts: s.pts }));
      const imgs = [...images.values()].sort((a, b) => a.id - b.id).map(im => ({ x: im.x, y: im.y, w: im.w, h: im.h, mime: im.mime, data: im.data, bmp: im.bmp }));
      const txts = [...texts.values()].sort((a, b) => a.id - b.id).map(textSpec);
      return { bg, view: { x: view.x, y: view.y, z: view.z }, strokes: list, images: imgs, texts: txts };
    }
    // ---- 받은 연산(보기 전용 화면 — viewer 만 쓴다. 판은 읽기 전용으로 연다). 획·그림의 id 는 받은 그대로다 — 겹침 차례가 id 차례라(grid.query·board)
    // 되돌리기로 돌아온 획도 원래 자리에 든다. 판 상한(room·imgRoom)을 넘는 넣기는 하지 않는다(false). 없는 id 를 가리키는 잇기·옮기기는 null(어긋남).
    // 바뀐 획은 모았다가 flush 에서 그 자리 타일을 한 번에 버린다(다음 프레임에 다시 굽는다).
    let rlist = [];
    const tdropped = new Set(); // 상한이라 버린 글상자 id — 뒤따르는 ta·tg 는 어긋남이 아니라 같이 버린다
    const remote = {
      clear(b) { load({ bg: b || "dark", view, strokes: [], images: [], texts: [] }, true); rlist = []; tdropped.clear(); },
      tput(id, g) {
        const old = texts.get(id), had = old ? old.src.length : 0;
        if (!textRoom(old ? 0 : 1, g.src.length - had)) { if (old) removeText(old); tdropped.add(id); imgChanged(); return false; }
        tdropped.delete(id);
        if (old) removeText(old);
        addText(Object.assign({ id, h: 0, box: null }, textSpec(g)));
        imgChanged();
        return true;
      },
      tappend(id, src, spans) {
        const t = texts.get(id);
        if (!t) return tdropped.has(id) ? false : null;
        if (t.src.length + src.length > C.TEXT_MAX || !textRoom(0, src.length)) { removeText(t); tdropped.add(id); imgChanged(); return false; }
        let sp = (t.spans || []).slice();
        const used = sp.reduce((a, s) => a + s.n, 0);
        if (used < t.src.length && spans.length) sp = joinSpans(sp, [{ n: t.src.length - used }]); // 앞 조각이 원문 끝까지 닿지 않았으면 서식 없는 조각으로 메운다
        sp = joinSpans(sp, spans);
        setContent(t, { src: t.src + src, spans: sp, kind: t.kind, lang: t.lang, theme: t.theme });
        return true;
      },
      tgeom(id, g) { const t = texts.get(id); if (!t) return tdropped.has(id) ? false : null; t.fs = g.fs; setTextGeom(t, g); return true; },
      tdel(id) { tdropped.delete(id); const t = texts.get(id); if (t) { removeText(t); imgChanged(); } },
      put(id, tool, color, w, pts) {
        const old = strokes.get(id);
        if (old) { removeStroke(old); rlist.push(old); }
        if (!room(1, pts.length / 3)) return false;
        const s = { id, tool, color, w, pts };
        geom(s); addStroke(s); rlist.push(s);
        return true;
      },
      append(id, pts) {
        const s = strokes.get(id);
        if (!s) return null;
        if (!room(0, pts.length / 3)) return false;
        removeStroke(s); rlist.push({ box: s.box });
        s.pts = s.pts.concat(pts);
        geom(s); addStroke(s); rlist.push(s);
        return true;
      },
      del(id) { const s = strokes.get(id); if (s) { removeStroke(s); rlist.push(s); } },
      iput(id, g, mime, hash, src) {
        const old = images.get(id);
        if (old) { removeImg(old); dropBmp(old); }
        if (!imgRoom(1, 0)) { imgChanged(); return false; }
        const im = { id, x: g.x, y: g.y, w: g.w, h: g.h, mime, hash, data: null, bytes: 0, bmp: null, state: "wait", load: src };
        addImg(im); decode(im); imgChanged();
        return true;
      },
      igeom(id, g) { const im = images.get(id); if (!im) return null; setGeom(im, g); return true; },
      idel(id) { const im = images.get(id); if (im) { removeImg(im); dropBmp(im); imgChanged(); } },
      bg(b) { if (b !== bg) applyBg(b); },
      flush() { if (rlist.length) invalidate(rlist); rlist = []; },
    };
    function destroy() {
      dead = true;
      gen++; closeHeld();
      if (rafId && window.cancelAnimationFrame) window.cancelAnimationFrame(rafId);
      rafId = 0;
      if (cur) cur.dropAll(); if (prev) prev.dropAll(); cur = prev = null;
      pool.length = 0;
    }

    return {
      load, board, destroy, resize, remote, texts, insertText, editText, fillFormat, setEditing, hitText, textRoom, restyle, editing: () => editing, pointer, leave, wheel, gesture, setSpace, setTool, setBg, undo, redo, colorOf, hlAlpha, kick, frame, commit, lock,
      // busy 는 포인터를 쥔 채 판을 바꾸는 중인가다(그리기·지우기·그림 옮기기·크기 — 이동·오므리기는 아니다). 자동 저장은 이 동안 미룬다(scheduleSave·follow).
      busy: () => !!mode && (mode.kind === "draw" || mode.kind === "erase" || imgMode() || txtMode()), canUndo: () => !readOnly && !locked && undoStack.length > 0, canRedo: () => !readOnly && !locked && redoStack.length > 0,
      readOnly: () => readOnly, locked: () => locked, bg: () => bg, strokes, guard,
      images, insertImage, deleteSelected, imgRoom, gen: () => gen, selected: () => sel || tsel, select: im => select(im || null), snapping: () => snapping,
      get view() { return view; }, set view(v) { setView(v); }, get mode() { return mode; }, get size() { return { W, H, dpr }; },
      stats: () => ({ strokes: strokes.size, points: totalPts, images: images.size, imageBytes: imgBytes, texts: texts.size, textChars, undo: undoStack.length, redo: redoStack.length, tiles: (cur ? cur.tiles.size : 0) + (prev ? prev.tiles.size : 0) }),
    };
  }

  // ---- 미리보기: 판 b(parse 의 board 꼴)를 canvas 에 맞춰 그린다(목록 — 획 THUMB_MAX 개까지). 그림은 획 아래에 — layer(thumbLayer 가 그린
  // canvas)가 있으면 그것을, 없으면 그림마다 b.images[i].bmp(지금 판 — 엔진이 든 것)나 옅은 사각형을 그린다.
  // thumbFit 은 판 b 를 W × H 장치 px 에 맞추는 변환 { k, tx, ty } 다(그릴 것이 없으면 null).
  // 글상자 상자는 미리보기 ctx 로 잰다(thumbTextBox — 배치는 글상자에 캐시된다).
  const thumbTextBox = (t, bg) => textBox(t, layText(measureCtx(), t, bg).h);
  function thumbFit(b, Wd, Hd, d) {
    const list = (b.strokes || []).slice(0, THUMB_MAX), imgs = b.images || [], txts = b.texts || [];
    if (!list.length && !imgs.length && !txts.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const take = bx => { x0 = Math.min(x0, bx[0]); y0 = Math.min(y0, bx[1]); x1 = Math.max(x1, bx[2]); y1 = Math.max(y1, bx[3]); };
    for (const s of list) take(C.strokeBox(s.pts, s.w));
    for (const im of imgs) take(C.imageBox(im));
    for (const t of txts) take(thumbTextBox(t, b.bg));
    const pad = 6 * d, k = Math.min((Wd - 2 * pad) / Math.max(1e-6, x1 - x0), (Hd - 2 * pad) / Math.max(1e-6, y1 - y0), 2 * d);
    return { k, tx: (Wd - (x1 - x0) * k) / 2 - x0 * k, ty: (Hd - (y1 - y0) * k) / 2 - y0 * k };
  }
  function thumbImage(ctx, im, bmp, f, darkBg) {
    ctx.setTransform(f.k, 0, 0, f.k, f.tx, f.ty);
    if (bmp) { ctx.drawImage(bmp, im.x, im.y, im.w, im.h); return; }
    ctx.fillStyle = darkBg ? "rgba(255,255,255,.14)" : "rgba(0,0,0,.1)";
    ctx.fillRect(im.x, im.y, im.w, im.h);
  }
  // thumbLayer 는 다른 판의 그림을 하나씩 디코드해 미리보기 크기 canvas 에 그린 것이다(그린 곧바로 close — bmp 를 하나만 든다).
  // 디코드가 안 되는 그림은 옅은 사각형이다. 그림이 없으면 null.
  function thumbLayer(b) {
    const imgs = b.images || [];
    if (!imgs.length) return Promise.resolve(null);
    const d = window.devicePixelRatio || 1, layer = document.createElement("canvas");
    layer.width = Math.round(THUMB_W * d); layer.height = Math.round(THUMB_H * d);
    const ctx = layer.getContext && layer.getContext("2d"), f = thumbFit(b, layer.width, layer.height, d);
    if (!ctx || !f) return Promise.resolve(null);
    let chain = Promise.resolve();
    for (const im of imgs) {
      chain = chain.then(() => decodeImage(im.mime, im.data).then(bmp => {
        try { thumbImage(ctx, im, bmp, f, b.bg === "dark"); } finally { if (bmp && bmp.close) bmp.close(); }
      }, () => thumbImage(ctx, im, null, f, b.bg === "dark")));
    }
    return chain.then(() => layer);
  }
  function drawThumb(cv, b, layer) {
    const d = window.devicePixelRatio || 1, ctx = cv.getContext && cv.getContext("2d");
    cv.width = Math.round(THUMB_W * d); cv.height = Math.round(THUMB_H * d);
    if (!ctx) return;
    const darkBg = b.bg === "dark";
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = darkBg ? "#000" : b.bg === "grid" ? "#fbfbf7" : "#fff";
    ctx.fillRect(0, 0, cv.width, cv.height);
    const f = thumbFit(b, cv.width, cv.height, d);
    if (!f) return;
    if (layer) ctx.drawImage(layer, 0, 0);
    else for (const im of b.images || []) thumbImage(ctx, im, im.bmp || null, f, darkBg);
    for (const t of b.texts || []) paintText(ctx, t, f.k, f.tx, f.ty, b.bg); // 글상자는 그림 위·획 아래(판과 같은 층 차례)
    const list = (b.strokes || []).slice(0, THUMB_MAX);
    const color = c => (c === 0 ? (darkBg ? "#f2f2f2" : "#141414") : COLORS[c]);
    ctx.setTransform(f.k, 0, 0, f.k, f.tx, f.ty);
    for (const s of list) {
      const pts = C.curve(s.pts, s.w * 0.25);
      if (s.tool === "hl") {
        ctx.globalAlpha = darkBg ? 0.5 : 0.35;
        ctx.strokeStyle = color(s.color); ctx.lineWidth = s.w; ctx.lineCap = "round"; ctx.lineJoin = "round";
        ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
        for (let i = 3; i < pts.length; i += 3) ctx.lineTo(pts[i], pts[i + 1]);
        if (pts.length === 3) ctx.lineTo(pts[0] + 0.001, pts[1]);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else {
        const o = C.outline(pts, s.w, 6);
        ctx.fillStyle = color(s.color);
        ctx.beginPath(); ctx.moveTo(o.poly[0], o.poly[1]);
        for (let i = 2; i < o.poly.length; i += 2) ctx.lineTo(o.poly[i], o.poly[i + 1]);
        ctx.closePath(); ctx.fill();
        for (let i = 0; i < o.joins.length; i += 3) { ctx.beginPath(); ctx.arc(o.joins[i], o.joins[i + 1], o.joins[i + 2], 0, Math.PI * 2); ctx.fill(); }
      }
    }
  }

  function fmtTime(ms) {
    if (!Number.isFinite(ms)) return "";
    const d = new Date(ms), n = new Date(), p = x => (x < 10 ? "0" : "") + x;
    return (d.getFullYear() !== n.getFullYear() ? d.getFullYear() + "년 " : "") + (d.getMonth() + 1) + "월 " + d.getDate() + "일 " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  // ---- 표면
  // 창 붙잡기 단계에서 받는 사건 — 표면 안의 것은 표면이 처리하고 전파를 멈춘다(머리 주석). 키는 어디서 왔든 표면 몫이다.
  const KEY_TYPES = ["keydown", "keyup", "keypress"];
  const CAP_TYPES = ["pointerdown", "pointermove", "pointerup", "pointercancel", "lostpointercapture", "gotpointercapture", "pointerover", "pointerout",
    "pointerenter", "pointerleave", "pointerrawupdate", "mousedown", "mouseup", "mousemove", "mouseover", "mouseout", "click", "dblclick", "auxclick",
    "contextmenu", "wheel", "touchstart", "touchmove", "touchend", "touchcancel", "gesturestart", "gesturechange", "gestureend", "selectstart", "dragstart",
    "input", "change"];
  const NOT_PASSIVE = ["wheel", "touchstart", "touchmove", "gesturestart", "gesturechange", "gestureend"];

  function open(o) {
    o = o || {};
    if (S) return S.ready;
    const host = o.host || window.ItdaWhiteboardHost;
    if (!C) return Promise.reject(new Error("wbcore.js(window.ItdaWbCore)가 먼저 실려야 한다"));
    if (!host || !host.store) return Promise.reject(new Error("저장 계약(ItdaWhiteboardHost.store)이 없다"));
    if (viewers) return Promise.reject(new Error("보기 전용 화면(viewer)이 열려 있는 동안에는 표면을 열지 않는다"));
    const s = S = surface(host);
    s.ready = s.start(o.id);
    return s.ready;
  }
  function close() { return S ? S.close() : Promise.resolve(true); }
  function isOpen() { return !!S; }
  function toggle(opts) { return S ? S.close() : open(opts); }

  function surface(host) {
    const store = host.store, B = bagOf(store);
    // st.rec 은 지금 판의 기록기다(st.id 와 함께 바뀐다). st.task 는 지금 도는 시도(판 바꾸기·새 판·관리 작업·처음 열기·닫기 — 한 번에 하나).
    const st = {
      host, id: null, rec: null, name: "", extra: {}, readOnly: true, list: [], timer: 0, task: null,
      shown: false, // shown: 판을 한 번이라도 보였다(show — 그 전에는 중계가 off 다)
      closing: null, closeFailed: false, confirm: null, renaming: null, pop: "", listOpen: false, noteKind: "",
      locked: "", gone: false, thumbWait: new Map(), // gone: 지금 판이 남의 삭제(또는 늦은 삭제)로 사라졌다 — 다음 판을 연 뒤 안내한다
    };
    const sp = x => Promise.resolve().then(x); // store 함수가 값을 바로 돌려주거나 던져도 Promise 로 받는다
    // 세션 토큰: alive() 는 이 표면이 아직 열려 있는가다. 늦게 끝난 store 요청은 닫힌 세션이면 DOM·상태를 건드리지 않는다
    // (저장 결과는 기록기가 받는다). 시도 토큰: mine(t) 는 시도 t 가 아직 지금 시도인가다 — 밀려난(닫기)·기한을 넘긴 시도의 늦은 load·show·unlock 은 버린다.
    const alive = () => S === api; // teardown 이 S 를 비운다
    const mine = t => alive() && st.task === t;
    // askBy 는 store 함수 하나를 시각 at 까지 기다려 부른다(넘으면 timeout 오류로 거부). ask 는 지금부터 STORE_WAIT 까지다.
    // 기한이 이미 지났으면 부르지 않고 곧바로 거부한다(시도의 남은 단계가 기한 뒤에 요청을 내지 않게).
    const askBy = (at, name, ...a) => (nowMs() >= at ? Promise.reject(lateErr()) : within(sp(() => store[name](...a)), at));
    const ask = (name, ...a) => askBy(nowMs() + STORE_WAIT, name, ...a);
    // begin 은 시도 하나를 시작한다 — 기한은 요청한 때부터 STORE_WAIT 하나다(앞 저장 대기·save·load·create 를 합쳐). 앞 시도가 있으면 하지 않는다.
    function begin(kind) {
      if (st.task) { showNote("앞 일이 끝나지 않았습니다 — 끝난 뒤 다시 해 보세요.", "op"); return null; }
      return (st.task = { kind, at: nowMs() + STORE_WAIT });
    }
    // end 는 시도 t 를 끝낸다. 지금 판이 그사이 삭제됐으면(buried) 그 시도의 나머지 동기 처리가 끝난 뒤 다음 판으로 옮긴다(moveOn — 그때도 그 판이면).
    function end(t) {
      if (st.task !== t) return;
      st.task = null;
      if (st.rec && st.rec.gone) Promise.resolve().then(maybeMove);
    }

    // ---- DOM
    const root = el("div", "itda-wb");
    root.setAttribute("data-pr-overlay", "");
    root.setAttribute("role", "application");
    root.setAttribute("aria-label", "화이트보드");
    root.tabIndex = -1;
    const stage = root.appendChild(el("div", "itda-wb-stage bg-dark"));
    const imgC = stage.appendChild(el("canvas", "itda-wb-img"));   // 층 차례(아래부터): 그림 → 획 타일 → 진행 중·고르기 표시(엔진 머리 주석 「층」)
    const baseC = stage.appendChild(el("canvas", "itda-wb-base"));
    const liveC = stage.appendChild(el("canvas", "itda-wb-live"));
    const title = root.appendChild(el("div", "itda-wb-title"));
    const note = root.appendChild(el("div", "itda-wb-note"));
    note.hidden = true;
    note.setAttribute("role", "status");
    const busyEl = root.appendChild(el("div", "itda-wb-busy")); // 「여는 중」·「닫는 중」 — 잠근 동안(lock)
    busyEl.hidden = true;
    busyEl.setAttribute("role", "status");

    const bar = root.appendChild(el("div", "itda-wb-bar"));
    const tools = { pen: button("itda-wb-tool", "펜", "tool", "펜 (P)"), hl: button("itda-wb-tool", "형광", "tool", "형광펜 (H)"), erase: button("itda-wb-tool", "지우개", "tool", "지우개 (E)"),
      select: button("itda-wb-tool", "고르기", "tool", "고르기 — 그림·글상자 옮기기·크기 (V)"), text: button("itda-wb-tool", "글", "tool", "글상자 (T)") };
    for (const t of Object.keys(tools)) { tools[t].dataset.tool = t; bar.appendChild(tools[t]); }
    const imageBtn = bar.appendChild(button("", "그림", "image", "그림 넣기 (⌘V 로 붙여넣기도 된다)"));
    const fileIn = root.appendChild(el("input", "itda-wb-file")); // 그림 고르기(iPad 에는 ⌘V 가 없다) — 보이지 않고 「그림」 단추가 연다
    fileIn.type = "file"; fileIn.accept = "image/*"; fileIn.hidden = true; fileIn.tabIndex = -1;
    fileIn.setAttribute("aria-hidden", "true");
    const colorBtn = bar.appendChild(button("itda-wb-swbtn", null, "pop", "색"));
    colorBtn.dataset.pop = "color";
    const colorDot = colorBtn.appendChild(el("i", "itda-wb-dot"));
    const widthBtn = bar.appendChild(button("itda-wb-swbtn", null, "pop", "굵기"));
    widthBtn.dataset.pop = "width";
    const widthDot = widthBtn.appendChild(el("i", "itda-wb-wdot"));
    const undoBtn = bar.appendChild(button("", "↶", "undo", "되돌리기 (⌘Z)"));
    const redoBtn = bar.appendChild(button("", "↷", "redo", "다시 하기 (⇧⌘Z)"));
    const bgBtn = bar.appendChild(button("", "배경", "pop", "배경"));
    bgBtn.dataset.pop = "bg";
    const themeBtn = bar.appendChild(button("", "테마", "pop", "글상자 테마 — 어두운 판·밝은 판의 기본, 고른 글상자"));
    themeBtn.dataset.pop = "theme";
    bar.appendChild(button("", "판", "list", "판 목록 ([ ] 이전·다음 판)"));
    bar.appendChild(button("", "닫기", "close", "닫기 (W·Esc)"));

    const pops = {};
    for (const k of ["color", "width", "bg", "theme"]) { pops[k] = root.appendChild(el("div", "itda-wb-pop itda-wb-pop-" + k)); pops[k].hidden = true; }
    const swatchRow = pops.color.appendChild(el("div", "itda-wb-row"));
    const swatches = COLORS.map((c, i) => { const b = swatchRow.appendChild(button("itda-wb-sw", null, "color", "색 " + (i + 1))); b.dataset.i = String(i); b.appendChild(el("i")); return b; });
    const stepRow = pops.width.appendChild(el("div", "itda-wb-row"));
    const steps = [0, 1, 2].map(i => { const b = stepRow.appendChild(button("itda-wb-sw itda-wb-step", null, "width", "굵기 " + (i + 1))); b.dataset.i = String(i); b.appendChild(el("i")); return b; });
    const sliderRow = pops.width.appendChild(el("div", "itda-wb-row itda-wb-sliderrow"));
    const slider = sliderRow.appendChild(el("input", "itda-wb-slider"));
    slider.type = "range"; slider.step = "1";
    slider.setAttribute("aria-label", "굵기");
    const widthLab = sliderRow.appendChild(el("span", "itda-wb-wlab"));
    const bgRow = pops.bg.appendChild(el("div", "itda-wb-row"));
    const bgBtns = C.BGS.map(b => { const x = bgRow.appendChild(button("", BG_NAMES[b], "bg")); x.dataset.bg = b; return x; });
    // 테마 팝오버(머리 주석 「테마」): 어두운 판의 기본·밝은 판(격자 판 포함)의 기본(이 기기에 기억), 고른 글상자의 테마(「기본」 = 판을 따름)
    const themeBtns = [];
    const themeRow = (label, side, ids) => {
      const g = pops.theme.appendChild(el("div", "itda-wb-pgroup"));
      g.appendChild(el("div", "itda-wb-plab", label));
      const row = g.appendChild(el("div", "itda-wb-row"));
      for (const id of ids) { const x = row.appendChild(button("itda-wb-theme", id ? THEMES[id].name : "기본", "theme")); x.dataset.side = side; x.dataset.theme = id; themeBtns.push(x); }
      return g;
    };
    themeRow("어두운 판", "dark", THEME_IDS.filter(id => THEMES[id].dark));
    themeRow("밝은 판·격자 판", "light", THEME_IDS.filter(id => !THEMES[id].dark));
    const selTheme = themeRow("고른 글상자", "sel", [""].concat(THEME_IDS));
    // 글상자 입력 칸(머리 주석 「글상자」) — 판 위에 띄운다(표면 안 — 키는 표면이 먼저 받되 글자는 칸의 기본 동작). 빈 곳 누르기·Esc 로 끝낸다.
    const editEl = root.appendChild(el("textarea", "itda-wb-edit"));
    editEl.hidden = true;
    editEl.setAttribute("aria-label", "글상자");
    editEl.spellcheck = false;

    const imgDel = root.appendChild(button("itda-wb-imgdel itda-wb-danger", "지우기", "imgdel", "고른 그림·글상자 지우기 (Delete)")); // 고른 그림·글상자 옆
    imgDel.hidden = true;

    const listEl = root.appendChild(el("div", "itda-wb-list"));
    listEl.hidden = true;
    listEl.setAttribute("role", "dialog");
    listEl.setAttribute("aria-label", "화이트보드 목록");
    const listHead = listEl.appendChild(el("div", "itda-wb-listhead"));
    listHead.appendChild(el("span", "itda-wb-listtitle", "화이트보드"));
    listHead.appendChild(button("", "새 판", "new", "새 판 만들기"));
    listHead.appendChild(button("", "닫기", "listclose", "목록 닫기 (Esc)"));
    const items = listEl.appendChild(el("div", "itda-wb-items"));

    const eng = engine(stage, imgC, baseC, liveC, {
      change, view: () => { relayKick(); placeEdit(); }, bar: paintBar, down: closePops, // 보기만 바뀐 것은 저장을 부르지 않는다 — 다음 스냅샷에 함께 실린다(중계에는 보기 연산으로 나간다)
      touch: relayTouch, resized: relayKick,
      edge: () => showNote("판의 끝(좌표 범위)에 닿아 획을 끝냈습니다 — 안쪽에서 다시 그으세요.", "full"),
      full: () => showNote("판이 가득 찼습니다(획 " + C.LIMIT.strokes + "·점 " + C.LIMIT.points + " 상한) — 이 획은 넣지 않았습니다.", "full"),
      long: () => showNote("한 획의 점이 " + STROKE_PTS + "개에 닿아 획을 끝냈습니다 — 떼고 다시 그으세요.", "full"),
      imgFull: () => showNote("그림이 가득 찼습니다(판 하나에 " + C.LIMIT.images + "개·" + Math.round(C.LIMIT.imageBytes / 1024 / 1024) + "MB 상한) — 이 그림은 넣지 않았습니다.", "full"),
      textFull: () => showNote("글상자가 가득 찼습니다(판 하나에 " + C.LIMIT.texts + "개·글자 " + C.LIMIT.textChars + " 상한) — 넣지 않았습니다.", "full"),
      sel: r => { placeImgDel(r); if (st.pop === "theme") paintBar(); },
      tap: (x, y) => startTextAt(x, y), // 글 도구에서 손가락으로 톡 친 자리·글상자를 누르고 움직이지 않고 뗀 자리(펜·마우스도)
    });
    // placeImgDel 은 고른 그림(화면 상자 r) 오른쪽 위 옆에 「지우기」 단추를 둔다(화면 안으로 끌어 맞춘다). 고친 수 없는 판이면 숨긴다.
    function placeImgDel(r) {
      if (!r || eng.readOnly() || eng.locked()) { imgDel.hidden = true; return; }
      const { W, H } = eng.size;
      imgDel.hidden = false;
      imgDel.style.left = Math.round(C.clamp(r.x + r.w + 8, 4, Math.max(4, W - 90))) + "px";
      imgDel.style.top = Math.round(C.clamp(r.y, 4, Math.max(4, H - 110))) + "px";
    }
    // insertImage 는 그림(Blob·File)을 줄이고 인코드해(prepareImage) 지금 판의 화면 가운데에 넣는다(머리 주석 「그림」). 읽기 전용·잠금이면 넣지 않는다.
    // 준비하는 사이 판이 바뀌었거나(gen) 잠겼으면 버린다. 넣었으면 true.
    function insertImage(blob) {
      if (!blob || !alive()) return Promise.resolve(false);
      if (eng.readOnly()) { showNote("읽기 전용 판에는 그림을 넣지 않습니다.", "full"); return Promise.resolve(false); }
      if (eng.locked()) return Promise.resolve(false);
      if (!eng.imgRoom(1, 0)) { showNote("그림이 가득 찼습니다(판 하나에 " + C.LIMIT.images + "개 상한) — 이 그림은 넣지 않았습니다.", "full"); return Promise.resolve(false); }
      const g = eng.gen();
      return prepareImage(blob).then(p => {
        if (!alive() || eng.gen() !== g || eng.readOnly() || eng.locked()) return false;
        return eng.insertImage(p, p.iw, p.ih);
      }).catch(err => {
        if (alive() && eng.gen() === g) showNote(err && err.message ? err.message : IMG_READ_FAIL, "full");
        return false;
      });
    }

    // ---- 글상자 입력(머리 주석 「글상자」). st.edit = { t(고치는 글상자 — 새 글이면 null), at(새 글의 판 자리), g(그 판 — gen), fs, w }.
    // startTextAt 은 글 도구의 누름이다 — 입력 중이면 끝내고, 글상자 위면 그것을 고치고, 빈 곳이면 그 자리에 새 입력 칸을 연다.
    function startTextAt(cx, cy) {
      if (st.edit) { finishEdit(); return; }
      if (eng.readOnly() || eng.locked()) return;
      const t = eng.hitText(cx, cy);
      if (t) { beginEdit(t); return; }
      beginEdit(null, C.toWorld(eng.view, cx, cy));
    }
    // beginEdit 은 입력 칸을 띄운다 — 고치는 글상자는 그 자리·폭·글자 크기 그대로(그리지 않고 칸이 대신 보인다), 새 글은 누른 자리에서 기본 폭·크기다.
    // 서식 있는 rich 를 고치면 칸에는 원문만 보이고, 원문을 바꾸면 서식 없는 plain 이 된다(바꾸지 않으면 서식은 그대로 — finishEdit).
    function beginEdit(t, at) {
      if (eng.readOnly() || eng.locked()) return false;
      if (st.edit) finishEdit();
      const z = eng.view.z;
      const fs = t ? t.fs : TEXT_FS_PX / z, w = t ? t.w : TEXT_W_PX / z, x = t ? t.x : at.x, y = t ? t.y : at.y;
      st.edit = { t: t || null, at: at || null, g: eng.gen(), fs, w, x, y };
      eng.setEditing(t || null);
      const kind = t ? t.kind : "plain", th = themeOf(t || { theme: "" }, eng.bg());
      editEl.value = t ? t.src : "";
      placeEdit();
      editEl.style.fontFamily = kind === "code" ? FONT_MONO : FONT_BODY;
      editEl.style.color = th.fg;
      editEl.style.background = kind === "code" || (t && THEMES[t.theme]) ? th.panel : "transparent";
      editEl.hidden = false;
      fitEdit();
      if (editEl.focus) editEl.focus();
      return true;
    }
    // placeEdit 은 입력 칸을 지금 보기에 맞춘다(자리·폭·글자 크기 — 입력 중 판을 옮기거나 확대해도 칸이 글상자 자리를 따라간다).
    function placeEdit() {
      const ed = st.edit;
      if (!ed) return;
      const z = eng.view.z, a = C.toScreen(eng.view, ed.x, ed.y);
      editEl.style.left = Math.round(a.x) + "px"; editEl.style.top = Math.round(a.y) + "px";
      editEl.style.width = Math.max(40, Math.round(ed.w * z)) + "px";
      editEl.style.fontSize = (ed.fs * z).toFixed(2) + "px";
    }
    function fitEdit() { editEl.rows = Math.max(1, String(editEl.value || "").split("\n").length); }
    // finishEdit 은 입력을 끝낸다 — 새 글은 비지 않았으면 넣고(되돌리기 한 단계), 고친 글상자는 원문이 바뀌었으면 바꾼다(비면 지운다). 판이 그사이 바뀌었으면(gen) 버린다.
    // code·md 는 원문이 바뀌면 조각을 비우고 호스트 format 으로 다시 칠한다. rich·plain 은 원문이 바뀌면 plain(서식 없음)이다.
    function finishEdit() {
      const ed = st.edit;
      if (!ed) return;
      st.edit = null;
      const text = String(editEl.value || "").replace(/\r\n?/g, "\n");
      editEl.hidden = true; editEl.value = "";
      eng.setEditing(null);
      if (document.activeElement === editEl && root.focus) root.focus();
      if (!alive() || eng.gen() !== ed.g || eng.readOnly() || eng.locked()) return;
      if (text.length > C.TEXT_MAX) { showNote("글상자 하나는 " + C.TEXT_MAX + " 글자까지입니다 — 넣지 않았습니다.", "full"); return; }
      if (!ed.t) {
        if (text.trim()) eng.insertText({ kind: "plain", src: text, fs: ed.fs, w: ed.w }, ed.at);
        return;
      }
      const t = ed.t;
      if (text === t.src) return;
      const kind = t.kind === "code" || t.kind === "md" ? t.kind : "plain";
      if (eng.editText(t, { src: text.trim() ? text : "", spans: [], kind, lang: t.lang, theme: t.theme }) && text.trim()) requestFormat(t);
    }
    // cancelEdit 은 입력 칸을 넣지 않고 닫는다(판을 다시 열 때 — 앞 판의 칸).
    function cancelEdit() { if (!st.edit) return; st.edit = null; editEl.hidden = true; editEl.value = ""; eng.setEditing(null); }
    // requestFormat 은 code·md 글상자를 호스트 format(req) 으로 칠한다(머리 주석 「호스트 서식 함수」) — 없거나 실패·FORMAT_WAIT 를 넘기면 칠하지 않은 채 둔다.
    // 받은 조각은 wbcore checkSpans 로 검사한다(틀리면 버린다). 그사이 원문이 바뀌었거나 판을 떠났으면 버린다(fillFormat).
    function requestFormat(t) {
      const f = host.format;
      if (typeof f !== "function" || !(t.kind === "code" || t.kind === "md")) return Promise.resolve(false);
      const src = t.src, g = eng.gen();
      return within(sp(() => f.call(host, { kind: t.kind, lang: t.lang || "", src })), nowMs() + FORMAT_WAIT).then(res => {
        if (!alive() || eng.gen() !== g || !res) return false;
        const spans = C.checkSpans(res.spans, src.length), lang = typeof res.lang === "string" && C.LANG_RE.test(res.lang) ? res.lang : "";
        if (!spans) return false;
        return eng.fillFormat(t, src, spans, lang);
      }, () => false);
    }
    // insertClipText 는 그림 없는 클립보드의 글을 글상자로 넣는다(머리 주석 「붙여넣기」 — 판정은 clipText). 넣었으면 true.
    // 처음 폭은 가장 긴 줄이 들 만큼이다(화면 PASTE_W_MAX_PX 까지, TEXT_W_PX 이상).
    function insertClipText(dt) {
      const c = clipText(dt);
      if (!c) return false;
      if (eng.readOnly()) { showNote("읽기 전용 판에는 글을 넣지 않습니다.", "full"); return true; }
      if (eng.locked()) return true;
      if (c.src.length > C.TEXT_MAX) { showNote("붙여넣은 글이 " + C.TEXT_MAX + " 글자를 넘어 넣지 않았습니다.", "full"); return true; }
      const z = eng.view.z, fs = (c.kind === "code" ? CODE_FS_PX : TEXT_FS_PX) / z;
      let longest = 0;
      const mc = measureCtx(), mst = { size: fs, fam: c.kind === "code" ? FONT_MONO : FONT_BODY };
      for (const l of c.src.split("\n").slice(0, 400)) longest = Math.max(longest, measure(mc, mst, l.replace(/\t/g, "    ")));
      const pad = c.kind === "code" ? 1.2 * fs : 0, w = Math.min(PASTE_W_MAX_PX / z, Math.max(TEXT_W_PX / z, longest + pad + fs));
      const t = eng.insertText({ kind: c.kind, lang: c.lang, src: c.src, spans: c.spans, fs, w });
      if (t) requestFormat(t);
      return true;
    }

    // ---- 잠금: 판을 바꾸거나 닫는 동안(머리 주석 「잠금」)
    function lock(text) { finishEdit(); st.locked = text; busyEl.textContent = text; busyEl.hidden = false; root.classList.add("busy"); eng.lock(true); }
    // unlock 은 폐기된 판을 든 동안 풀지 않는다(머리 주석 「기록기」 불변식 — 그 판에 그은 것은 저장되지 않는다).
    function unlock() { if (!st.locked || (st.rec && st.rec.gone)) return; st.locked = ""; busyEl.textContent = ""; busyEl.hidden = true; root.classList.remove("busy"); eng.lock(false); }

    // ---- 안내 한 줄
    function showNote(msg, kind) { note.textContent = msg; note.hidden = false; st.noteKind = kind || ""; }
    function clearNote(kind) { if (!kind || st.noteKind === kind) { note.textContent = ""; note.hidden = true; st.noteKind = ""; } }

    // ---- 도구 막대
    const drawKind = () => (prefs.tool === "hl" ? "hl" : "pen");
    function paintBar() {
      for (const t of Object.keys(tools)) { tools[t].classList.toggle("on", prefs.tool === t); tools[t].disabled = eng.readOnly(); }
      undoBtn.disabled = !eng.canUndo();
      redoBtn.disabled = !eng.canRedo();
      bgBtn.disabled = eng.readOnly() || eng.locked();
      imageBtn.disabled = eng.readOnly() || eng.locked();
      const sx = eng.selected(), ts = sx && typeof sx.src === "string" ? sx : null;
      selTheme.hidden = !ts || eng.readOnly();
      for (const b of themeBtns) {
        const side = b.dataset.side, id = b.dataset.theme;
        b.classList.toggle("on", side === "sel" ? !!ts && (ts.theme || "") === id : themePrefs[side] === id);
      }
      const t = drawKind();
      colorDot.style.background = eng.colorOf(prefs.color[t]);
      const wd = Math.max(4, Math.min(28, t === "hl" ? prefs.width[t] * 0.6 : prefs.width[t] * 1.6));
      widthDot.style.width = widthDot.style.height = wd + "px";
      widthDot.classList.toggle("hl", t === "hl");
      swatches.forEach((b, i) => {
        b.classList.toggle("on", prefs.color[t] === i);
        const dot = b.firstElementChild;
        dot.style.background = eng.colorOf(i);
        dot.style.opacity = t === "hl" ? String(eng.hlAlpha() + 0.2) : "";
      });
      steps.forEach((b, i) => {
        const px = WIDTHS[t][i], dot = b.firstElementChild, d = Math.min(30, t === "hl" ? px * 0.7 : px * 2.2);
        b.classList.toggle("on", prefs.width[t] === px);
        dot.style.width = dot.style.height = d + "px";
      });
      slider.min = String(WIDTH_RANGE[t][0]); slider.max = String(WIDTH_RANGE[t][1]); slider.value = String(prefs.width[t]);
      widthLab.textContent = (t === "hl" ? "형광펜 " : "펜 ") + prefs.width[t] + "px";
      for (const b of bgBtns) b.classList.toggle("on", b.dataset.bg === eng.bg());
      title.textContent = st.name + (eng.readOnly() ? " · 읽기 전용" : "");
    }
    function closePops() { for (const k of Object.keys(pops)) pops[k].hidden = true; st.pop = ""; }
    function togglePop(k) { const was = st.pop === k; closePops(); if (!was) { pops[k].hidden = false; st.pop = k; paintBar(); } }

    // ---- 저장
    function change() {
      if (st.noteKind === "full") clearNote("full");
      scheduleSave();
      relayKick(); // 배경 바꾸기도 여기로 온다(머리 연산)
    }
    function scheduleSave() {
      clearTimeout(st.timer);
      // 쓰는·지우는·그림을 끄는 중(eng.busy)이면 넣지 않는다 — save 의 commit 이 진행 중 획을 끊지 않게 다시 2초 뒤로 미룬다
      // (뗀 뒤의 변경이 타이머를 새로 건다). 떠나는 길(닫기·전환·새 판·복제·삭제·숨김)은 미루지 않고 그 자리에서 확정한다.
      // 글상자 입력 중(st.edit)도 미룬다 — 자동 저장이 입력 칸을 닫지 않게(떠나는 길의 snapshot 은 입력을 확정한다)
      st.timer = setTimeout(() => { st.timer = 0; if (!alive()) return; if (eng.busy() || st.edit) scheduleSave(); else save(); }, SAVE_QUIET);
    }
    const textNow = () => C.serialize(Object.assign(eng.board(), { name: st.name, extra: st.extra }));
    // snapshot 은 진행 중 그리기·지우기를 확정하고 지금 판의 본문을 그 자리에서 기록기에 넣는다(put — 다른 대기 뒤로 미루지 않는다).
    // 돌려주는 값은 기록기 번호(0 = 넣을 것이 없다 — 읽기 전용·판 없음·이미 저장됨·삭제됨), 본문을 만들지 못하면(좌표 범위 — wbcore serialize) -1 이다
    // (그때는 저장을 멈추고 판은 엔진에 그대로 둔 채 안내한다).
    function snapshot() {
      finishEdit(); // 입력 중인 글도 판에 넣고 쓴다(떠나는 길·숨김 — 자동 저장은 입력 중에 부르지 않는다, scheduleSave)
      eng.commit();
      if (!st.rec || st.readOnly || st.rec.gone) return 0;
      let text;
      try { text = textNow(); } catch (e) { showNote(RANGE_FAIL, "save"); return -1; }
      return put(st.rec, text);
    }
    // save 는 지금 판을 기록기에 넣고 멈춘 기록기를 다시 움직인다(자동 저장 타이머·숨김). 돌려주는 Promise 는 저장이 확인되면 true.
    // at 을 주면 그 시각까지 지켜본다(시도의 기한 — 없으면 지금부터 STORE_WAIT).
    function save(at) {
      clearTimeout(st.timer); st.timer = 0;
      const n = snapshot();
      if (n <= 0) return Promise.resolve(n === 0);
      retry(st.rec);
      return follow(st.rec, n, at || nowMs() + STORE_WAIT);
    }
    // follow 는 번호 n 의 저장을 at 까지 지켜보고 표면에 알린다 — 성공이면 안내를 거두고 목록의 고친 때를 맞춘다, 실패·시간 넘김이면 안내한다.
    // 닫힌 세션·떠난 판이면 표면을 건드리지 않는다. 저장이 확인되면 true.
    function follow(r, n, at) {
      return watch(r, n, at).then(v => {
        if (!alive() || st.rec !== r) return v === "ok";
        if (v === "ok") {
          const it = st.list.find(x => x.id === r.id);
          if (it && Number.isFinite(r.modified)) { it.modified = r.modified; it.bytes = r.bytes; }
          st.closeFailed = false; // 저장이 한 번 되면 닫기 첫 실패 안내를 다시 센다
          clearNote("save");
          // 저장 중 또 바뀌었다(자동 저장 대기) — 2초를 기다리지 않고 곧바로 한 번 더. 쓰는 중(eng.busy)이면 타이머에 맡긴다(획을 끊지 않게)
          if (st.timer && !st.task && !eng.busy() && !st.edit) save();
        } else if (dirty(r)) showNote(SAVE_FAIL, "save");
        return v === "ok";
      });
    }
    // leaveBy 는 떠나는 길(전환·새 판)의 저장이다 — 잠근 뒤 그 자리에서 본문을 넣고, 시도 t 의 기한까지 그 저장이 확인되기를 기다린다(확인되면 true).
    function leaveBy(t) {
      clearTimeout(st.timer); st.timer = 0;
      const n = snapshot();
      if (n <= 0) return Promise.resolve(n === 0);
      retry(st.rec);
      return follow(st.rec, n, t.at);
    }

    // ---- 목록
    function refreshList(at) {
      return (at ? askBy(at, "list") : ask("list")).then(l => {
        if (!alive()) return st.list;
        st.list = (Array.isArray(l) ? l : []).filter(x => x && x.id != null).map(x => ({ id: x.id, name: String(x.name || ""), modified: Number(x.modified) || 0, bytes: Number(x.bytes) || 0 }));
        st.list.sort((a, b) => b.modified - a.modified);
        if (st.listOpen) paintList();
        return st.list;
      });
    }
    function paintList() {
      items.textContent = "";
      for (const it of st.list) {
        const row = items.appendChild(el("div", "itda-wb-item" + (it.id === st.id ? " on" : "")));
        row.dataset.id = String(it.id);
        const cv = row.appendChild(el("canvas", "itda-wb-thumb"));
        const meta = row.appendChild(el("div", "itda-wb-meta"));
        if (st.renaming === it.id) {
          const inp = meta.appendChild(el("input", "itda-wb-rename"));
          inp.type = "text"; inp.value = it.name; inp.setAttribute("aria-label", "판 이름");
          st.renameEl = inp;
        } else meta.appendChild(el("span", "itda-wb-iname", it.name || "(이름 없음)"));
        meta.appendChild(el("span", "itda-wb-itime", fmtTime(it.modified)));
        const acts = row.appendChild(el("div", "itda-wb-acts"));
        acts.appendChild(button("", "이름", "rename", "이름 바꾸기"));
        acts.appendChild(button("", "복제", "dup", "복제"));
        const del = acts.appendChild(button("itda-wb-danger", st.confirm === it.id ? "정말 삭제" : "삭제", "trash", "삭제"));
        del.classList.toggle("confirm", st.confirm === it.id);
        thumbFor(it, cv);
      }
      if (st.renameEl && st.renameEl.focus) { st.renameEl.focus(); if (st.renameEl.select) st.renameEl.select(); }
    }
    // 미리보기: 지금 판은 엔진의 판으로 바로 그린다. 다른 판은 본문을 읽어(저장하지 못한 본문이 있으면 그것) 작은 canvas 에 그리고, 그 canvas 만
    // 이 저장소의 캐시(B.thumbs — id+modified, 최대 THUMB_CACHE 개, 오래 쓰지 않은 것부터 버림)에 둔다 — parse 한 본문은 들지 않는다.
    // 같은 판을 기다리는 요청은 하나로 합치고(st.thumbWait), 읽기는 한 번에 하나씩 한다(thumbChain).
    let thumbChain = Promise.resolve();
    function blit(cv, src) {
      cv.width = src.width; cv.height = src.height;
      const ctx = cv.getContext && cv.getContext("2d");
      if (ctx) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(src, 0, 0); }
    }
    function thumbFor(it, cv) {
      if (it.id === st.id) { drawThumb(cv, eng.board()); return; }
      const c = B.thumbs.get(it.id);
      if (c && c.modified === it.modified) { B.thumbs.delete(it.id); B.thumbs.set(it.id, c); blit(cv, c.canvas); return; }
      let w = st.thumbWait.get(it.id);
      if (!w || w.modified !== it.modified) {
        const id = it.id, modified = it.modified;
        const job = thumbChain.then(() => {
          if (!alive() || !st.listOpen) return null;
          const r = B.recs.get(id), mem = dirty(r) ? latestText(r) : null;
          return (mem != null ? Promise.resolve(mem) : ask("load", id)).then(t => {
            const r = typeof t === "string" && t.trim() ? C.parse(t) : null;
            if (!r || !r.ok || !alive()) return null;
            return thumbLayer(r.board).then(layer => ({ r, layer }), () => ({ r, layer: null }));
          }, () => null).then(x => {
            if (!x || !alive()) return null;
            const pic = el("canvas");
            drawThumb(pic, x.r.board, x.layer);
            if (x.layer) { x.layer.width = 0; x.layer.height = 0; }
            if (mem == null) { // 저장소의 본문만 캐시한다(저장하지 못한 본문은 modified 와 맞지 않는다)
              B.thumbs.delete(id); B.thumbs.set(id, { modified, canvas: pic });
              while (B.thumbs.size > THUMB_CACHE) B.thumbs.delete(B.thumbs.keys().next().value);
            }
            return pic;
          }, () => null);
        });
        thumbChain = job.catch(() => null);
        w = { modified, job };
        st.thumbWait.set(id, w);
        const mine = w;
        job.then(() => { if (st.thumbWait.get(id) === mine) st.thumbWait.delete(id); }, () => {});
      }
      w.job.then(pic => { if (pic && alive()) blit(cv, pic); }, () => {});
    }
    function openList() { closePops(); st.listOpen = true; listEl.hidden = false; refreshList().then(() => paintList(), () => paintList()); paintList(); }
    function closeList() { st.listOpen = false; st.confirm = null; st.renaming = null; st.renameEl = null; listEl.hidden = true; items.textContent = ""; }

    // ---- 판 읽기·바꾸기
    function emptyBoard(name) { return { name: name || "", bg: "dark", view: { x: 0, y: 0, z: 1 }, strokes: [], images: [], extra: {} }; }
    const why = err => (err && err.message ? " — " + err.message : "");
    // show 는 판을 보인다 — 지금 판의 기록기를 바꾸고(연 세션 수), 이름은 목록(호스트)의 것을 먼저 쓴다(rename 뒤 본문 이름이 낡았어도 다음 저장에서 맞춘다).
    // 깨끗한 기록기면 지금 엔진의 본문을 「저장소에 있는 본문」 으로 둔다(바뀐 것 없이 떠나면 저장하지 않게). fresh 면 두지 않는다(새 판 — 곧바로 쓴다).
    function show(id, board, ro, msg, fresh) {
      if (st.rec) { st.rec.editors--; prune(st.rec); }
      st.rec = id != null ? recOf(B, id) : null;
      if (st.rec) st.rec.editors++;
      const it = st.list.find(x => x.id === id);
      st.id = id; st.name = (it && it.name) || board.name || ""; st.extra = board.extra || {}; st.readOnly = !!ro;
      st.closeFailed = false;
      if (id != null) B.lastId = id;
      cancelEdit();
      eng.load(board, ro);
      st.shown = true; relayRestart(); // 판이 보인다 — 중계는 이 판으로 reset 을 낸다
      const r = st.rec;
      if (r && !ro && !fresh && !dirty(r) && !r.running) { try { r.saved = textNow(); } catch (e) { r.saved = null; } }
      clearNote();
      if (msg) showNote(msg, "ro");
      paintBar();
    }
    // fetchBoard 는 판 id 의 본문(기록기에 저장하지 못한 본문이 있으면 그것)을 시각 at 까지 읽어 열 꼴 { board, ro, note, mem } 로 만든다.
    // load 실패·시간 넘김은 거부.
    function fetchBoard(id, at) {
      const r = B.recs.get(id), mem = dirty(r) ? latestText(r) : null;
      return (mem != null ? Promise.resolve(mem) : askBy(at, "load", id)).then(text => {
        if (typeof text === "string" && !text.trim()) { const it = st.list.find(x => x.id === id); return { board: emptyBoard(it && it.name), ro: false }; }
        const r = C.parse(typeof text === "string" ? text : "");
        if (!r.ok) return { board: emptyBoard(), ro: true, note: "이 판을 읽지 못해 읽기 전용으로 열었습니다 — " + r.error };
        return { board: r.board, ro: r.readOnly, note: r.readOnly ? "새 판 형식(v" + r.v + ")이라 읽기만 합니다." : "", mem: mem != null && !r.readOnly };
      });
    }
    // showFetched 는 읽은 판을 보인다 — 기록기에 남은 본문으로 열었으면 곧바로 다시 저장해 본다(retry — 도는 save 가 있으면 그 뒤에).
    function showFetched(id, f) {
      show(id, f.board, f.ro, f.note);
      if (f.mem && st.rec) { retry(st.rec); follow(st.rec, latest(st.rec), nowMs() + STORE_WAIT); }
    }
    // loadBoard 는 돌아갈 판이 없는 길(열기·지금 판 삭제)의 읽기다(시도 t — 그 기한까지) — 읽지 못하면 빈 판을 읽기 전용으로 보인다.
    // 기한을 넘긴 것은 그대로 거부한다(시도가 기한 정책을 따른다 — start·moveOn).
    function loadBoard(id, t) {
      return fetchBoard(id, t.at).then(f => { if (mine(t)) showFetched(id, f); },
        err => { if (err && err.timeout) throw err; if (mine(t)) show(id, emptyBoard(), true, "이 판을 불러오지 못했습니다" + why(err) + "."); });
    }
    // makeBoard 는 store.create 로 새 판을 시각 at 까지 만든다(보이지는 않는다 — showNew).
    function makeBoard(at) {
      const name = "화이트보드 " + (st.list.length + 1);
      return askBy(at, "create", name).then(r => {
        if (!r || r.id == null) throw new Error("create 가 id 를 주지 않았다");
        return { id: r.id, name };
      });
    }
    // showNew 는 만든 판을 보이고 곧바로 빈 판 본문을 쓴다(머리 주석 「저장 계약」 create). 저장·목록 읽기를 기다리는 Promise 를 돌려준다.
    // at 을 주면 그 저장·목록 읽기를 그 시각까지 기다린다(시도의 기한 — 없으면 저마다 STORE_WAIT).
    function showNew(n, at) {
      st.list.unshift({ id: n.id, name: n.name, modified: Date.now(), bytes: 0 });
      show(n.id, emptyBoard(n.name), false, "", true);
      return save(at).then(() => (alive() ? refreshList(at) : null)).catch(() => {}).then(() => { if (alive() && st.listOpen) paintList(); });
    }
    // createBoard 는 돌아갈 판이 없는 길(열기·지금 판 삭제)의 새 판이다 — create·첫 save·목록 읽기 모두 시도 t 의 기한까지.
    function createBoard(t) { return makeBoard(t.at).then(n => (mine(t) ? showNew(n, t.at) : undefined)); }
    // stay 는 판 바꾸기가 실패해 원래 판에 남을 때다 — 잠금을 풀고 안내한다(떠날 때 넣은 본문은 기록기에 있다 — 다음 변경 때 다시 저장한다).
    // 그사이 지금 판이 삭제됐으면(buried) 잠금은 풀리지 않고 실패 까닭 대신 삭제를 안내한다(end 가 다음 판으로 옮긴다).
    function stay(t, msg) {
      end(t);
      unlock();
      showNote(st.rec && st.rec.gone ? GONE + " — 다음 판을 엽니다." : msg, "op");
    }
    // switchTo 는 판 바꾸기다(머리 주석 「떠나기」) — 잠그고 그 자리에서 지금 판을 넣은 뒤, 그 저장이 확인돼야 대상을 읽는다.
    // 저장이 실패하거나, load 가 실패하거나, 요청부터 STORE_WAIT 를 넘기면 원래 판에 남는다(그 시도의 늦은 load 는 버린다).
    function switchTo(id) {
      if (id === st.id) return Promise.resolve();
      const t = begin("switch");
      if (!t) return Promise.resolve();
      lock("여는 중");
      const from = st.name;
      return leaveBy(t).then(ok => {
        if (!mine(t)) return;
        if (!ok) { stay(t, "‘" + from + "’ 을 저장하지 못해 판을 바꾸지 않았습니다 — 판은 이 화면에 그대로 있습니다."); return; }
        return fetchBoard(id, t.at).then(f => {
          if (!mine(t)) return;
          end(t);
          showFetched(id, f);
          unlock();
        }, err => { if (mine(t)) stay(t, "판을 열지 못해 원래 판으로 돌아왔습니다" + why(err) + "."); });
      });
    }
    function stepBoard(dir) {
      if (!st.list.length) return;
      const i = st.list.findIndex(x => x.id === st.id), n = st.list.length;
      const j = i < 0 ? 0 : (i + dir + n) % n;
      if (st.list[j].id !== st.id) switchTo(st.list[j].id);
    }
    // newBoard 는 새 판 만들기다 — switchTo 처럼 잠그고 지금 판의 저장을 확인한 뒤 만든다. 저장·create 가 실패하거나 요청부터 STORE_WAIT 를 넘기면
    // 원래 판에 남는다(기한 뒤 늦게 된 create 는 버린다 — 호스트에 빈 판이 남을 수 있다).
    function newBoard() {
      const t = begin("new");
      if (!t) return Promise.resolve();
      lock("여는 중");
      const from = st.name;
      return leaveBy(t).then(ok => {
        if (!mine(t)) return;
        if (!ok) { stay(t, "‘" + from + "’ 을 저장하지 못해 새 판을 만들지 않았습니다 — 판은 이 화면에 그대로 있습니다."); return; }
        return refreshList(t.at).catch(() => {}) // 새 판 이름의 번호를 맞추려는 것 — 실패해도 만든다
          .then(() => (mine(t) ? makeBoard(t.at) : null))
          .then(n => {
            if (!n || !mine(t)) return;
            end(t);
            const saved = showNew(n);
            unlock();
            return saved;
          }, err => { if (mine(t)) stay(t, "새 판을 만들지 못해 원래 판으로 돌아왔습니다" + why(err) + "."); });
      });
    }
    // manage 는 시작한 관리 요청(store.rename·duplicate·trash) 하나다 — 부르는 쪽이 판 r 의 기록기를 막아 둔 채(r.blocked) 부르고,
    // 요청이 끝나면(기한을 넘겼어도 끝날 때까지 기다려) 푼다 — 그동안 그 판의 새 save 를 내지 않는다. h.settle(ok, v) 는 요청이 끝날 때 늘(세션이 닫혔어도)
    // 막기를 풀기 전에 부른다(삭제 폐기·이름 맞추기). 시도 t 의 기한 안에 끝나면 h.ok(v)·h.fail(e), 넘기면 h.unsure() — 늦게 끝나면 h.late(ok).
    function manage(t, r, name, args, h) {
      let late = false;
      const p = sp(() => store[name](...args));
      const fin = (ok, v) => { call(h.settle, ok, v); r.blocked--; pump(r); prune(r); if (late) call(h.late, ok); };
      p.then(v => fin(true, v), e => fin(false, e));
      return within(p, t.at).then(v => h.ok(v), e => { if (e && e.timeout) { late = true; return h.unsure(); } return h.fail(e); });
    }
    const paintIfOpen = () => { if (alive() && st.listOpen) paintList(); };
    const UNSURE = "결과를 확인하지 못했습니다 — 끝날 때까지 그 판은 저장하지 않습니다(목록을 다시 열어 확인하세요).";
    // duplicate 는 복제다 — 지금 판이면 잠그고 그 자리에서 본문을 넣는다. 그 판의 기록기가 깨끗해진 뒤에만 store.duplicate 를 부른다(미저장이면 다시
    // 저장해 보고, 기한 안에 깨끗해지지 않으면 철회한다 — 뒤늦게 부르지 않는다). 옛 본문으로 사본을 만들지 않게.
    function duplicate(id) {
      const t = begin("dup");
      if (!t) return Promise.resolve();
      const current = id === st.id, it = st.list.find(x => x.id === id), name = it ? it.name : "";
      let n = 0;
      if (current) { lock("복제하는 중"); clearTimeout(st.timer); st.timer = 0; n = snapshot(); }
      const r = recOf(B, id);
      let ready = Promise.resolve(n < 0 ? "fail" : "ok");
      if (n >= 0 && dirty(r)) { retry(r); ready = watch(r, latest(r), t.at); }
      return ready.then(v => {
        if (!mine(t)) { prune(r); return; } // 닫기가 밀어냈다 — 철회
        if (v !== "ok" || dirty(r)) {
          end(t);
          if (current) unlock();
          showNote(current ? "지금 판을 저장하지 못해 복제하지 않았습니다 — 저장된 뒤 다시 해 보세요."
            : "‘" + name + "’ 의 저장하지 못한 본문을 저장하지 못해 복제하지 않았습니다.", "op");
          prune(r);
          return;
        }
        r.blocked++; // 깨끗함을 확인한 그 자리에서 막는다 — 요청이 끝날 때까지 이 판의 save 가 끼지 않는다
        return manage(t, r, "duplicate", [id], {
          ok: () => { if (!mine(t)) return; end(t); if (current) unlock(); return refreshList().catch(() => {}).then(paintIfOpen); },
          fail: () => { if (!mine(t)) return; end(t); if (current) unlock(); showNote("복제하지 못했습니다.", "op"); },
          unsure: () => { if (!mine(t)) return; end(t); if (current) unlock(); showNote("복제 " + UNSURE, "op"); },
        });
      });
    }
    // trash 는 삭제다 — 지금 판이면 잠근다(지울 판에 그리지 않게 — 진행 중 획은 확정되지만 이 판은 저장하지 않는다). 요청한 그 자리에서 그 판의 기록기를
    // 막고(새 save 를 내지 않는다), 도는 save 가 끝난 뒤에만 store.trash 를 부른다 — 기한 안에 시작하지 못하면 철회한다(뒤늦게 지우지 않는다).
    // 앞지르지 않는 까닭: 늦게 끝난 save 가 지운 판을 되살릴 수 있다. 성공하면 기록기를 폐기한다(bury — 옛 put·retry 를 받지 않는다).
    function trash(id) {
      const t = begin("trash");
      if (!t) return Promise.resolve();
      const current = id === st.id, it = st.list.find(x => x.id === id), name = it ? it.name : "";
      if (current) { lock("지우는 중"); clearTimeout(st.timer); st.timer = 0; }
      const r = recOf(B, id);
      t.trash = r; // 기한 안에 된 내 삭제는 안내 없이 다음 판으로 옮긴다(buried)
      r.blocked++;
      const back = () => { // 지우지 않았다 — 판은 그대로, 지금 판의 바뀐 것은 다시 저장한다
        end(t); st.confirm = null;
        if (current) { unlock(); scheduleSave(); }
        paintIfOpen();
      };
      return idle(r, t.at).then(v => {
        if (v !== "ok" || !mine(t)) { // 철회 — 막기를 풀고 부르지 않는다
          r.blocked--; pump(r); prune(r);
          if (mine(t)) { back(); showNote("앞 저장이 끝나지 않아 ‘" + name + "’ 을 삭제하지 않았습니다.", "op"); }
          return;
        }
        return manage(t, r, "trash", [id], {
          settle: ok => { if (ok) bury(r); },
          // 지금 판이었으면 bury 가 이미 잠그고(buried) end 가 옮긴다 — 여기서는 옮김(moveOn)을 곧바로 시작해 그 Promise 를 돌려줄 뿐이다
          ok: () => { if (!mine(t)) return; end(t); st.confirm = null; return st.rec === r ? maybeMove() : refreshList().catch(() => {}).then(paintIfOpen); },
          fail: () => { if (!mine(t)) return; back(); showNote("삭제하지 못했습니다.", "op"); },
          unsure: () => { if (!mine(t)) return; back(); showNote("‘" + name + "’ 삭제 " + UNSURE, "op"); },
          // 늦게 된 삭제 — 그 판을 보는 세션(이 세션이 아니어도)은 bury 가 알린다. 이 세션이 살아 있고 다른 판을 보고 있으면 목록만 다시 읽는다
          late: ok => { if (ok && alive() && st.rec !== r) refreshList().catch(() => {}).then(paintIfOpen); },
        });
      });
    }
    // buried 는 지금 판이 삭제됐다는 알림이다(bury — 누가 낸 삭제든, 언제 되든). 그 자리에서 진행 중 획을 확정하고 잠근다(이 판은 다시 풀지 않는다 —
    // unlock). 기한 안에 된 내 삭제(시도 t.trash)가 아니면 「삭제되었습니다」 를 안내한다. 도는 시도가 없으면 곧바로 다음 판으로 옮기고, 있으면 그 시도가
    // 끝날 때(end) 옮긴다.
    const GONE = "이 화이트보드는 삭제되었습니다";
    function buried() {
      const mineTrash = !!(st.task && st.task.trash === st.rec);
      lock(mineTrash ? "지우는 중" : GONE);
      clearTimeout(st.timer); st.timer = 0; // 잠그며 확정한 획의 자동 저장 — 폐기된 판이라 넣을 곳이 없다
      if (!mineTrash) { st.gone = true; showNote(GONE + " — 다음 판을 엽니다.", "op"); }
      if (!st.task) moveOn();
    }
    function maybeMove() { return alive() && !st.task && st.rec && st.rec.gone ? moveOn() : undefined; }
    // moveOn 은 지금 판이 삭제된 뒤다 — 남은 판 중 가장 늦은 판(없으면 새 판)을 연다(잠근 채 — 새 시도, 기한은 그때부터 STORE_WAIT 하나:
    // list·load·create·새 판의 첫 save·목록 읽기를 합쳐). 기한을 넘기면 잠근 채 「판을 열지 못했습니다」 와 목록을 보여 고르게 한다
    // (그 시도의 늦은 load·create 는 버린다). 기한 안의 list·load 실패는 예전처럼 빈 판·읽기 전용으로 보인다.
    function moveOn() {
      const t = (st.task = { kind: "next", at: nowMs() + STORE_WAIT });
      lock("여는 중");
      if (st.rec) { st.rec.editors--; prune(st.rec); }
      st.rec = null; st.id = null; // 이제부터 저장은 이 판으로 가지 않는다
      const told = !!st.gone; st.gone = false;
      return refreshList(t.at).then(() => {
        if (!mine(t)) return;
        return st.list.length ? loadBoard(st.list[0].id, t) : createBoard(t);
      }).then(() => { if (mine(t) && nowMs() >= t.at) throw lateErr(); }) // 새 판의 첫 save·목록 읽기가 기한까지 끝나지 않았다
        .catch(err => {
          if (!mine(t)) return;
          if (err && err.timeout) { // 기한을 넘겼다 — 잠근 채 목록에서 고르게 한다(고른 판이 뜨면 switchTo·newBoard 가 푼다)
            end(t);
            show(null, emptyBoard(), true, "");
            lock("판을 열지 못했습니다");
            showNote("판을 열지 못했습니다" + why(err) + " — 목록에서 열 판을 고르세요.", "op");
            if (!st.listOpen) openList();
            return;
          }
          if (st.id == null) show(null, emptyBoard(), true, "다음 판을 열지 못했습니다" + why(err) + ".");
        })
        .then(() => {
          if (!mine(t)) return paintIfOpen();
          end(t); unlock();
          if (told && !st.noteKind) showNote(GONE + " — 다음 판을 열었습니다.", "op");
          paintIfOpen();
        });
    }
    // rename 은 이름 바꾸기다 — 지금 판이면 잠근다. 요청이 끝날 때까지 그 판의 save 를 내지 않고, 되면 본문의 이름도 맞춘다(renamed — 세션이 닫혔어도).
    function rename(id, name) {
      name = String(name || "").trim();
      st.renaming = null; st.renameEl = null;
      const it = st.list.find(x => x.id === id);
      if (!name || !it || it.name === name) { paintIfOpen(); return Promise.resolve(); }
      const t = begin("rename");
      if (!t) return Promise.resolve();
      const current = id === st.id, r = recOf(B, id);
      if (current) lock("이름 바꾸는 중");
      r.blocked++;
      const done = () => { end(t); if (current) unlock(); };
      return manage(t, r, "rename", [id, name], {
        settle: ok => { if (ok) renamed(r, name); },
        ok: () => { if (!mine(t)) return; done(); it.name = name; return refreshList().catch(() => {}).then(paintIfOpen); },
        fail: () => { if (!mine(t)) return; done(); showNote("이름을 바꾸지 못했습니다.", "op"); paintIfOpen(); },
        unsure: () => { if (!mine(t)) return; done(); showNote("이름 바꾸기 " + UNSURE, "op"); paintIfOpen(); },
      });
    }

    // ---- 사건(창 붙잡기 단계 — 머리 주석)
    const isText = t => !!(t && ((t.tagName === "INPUT" && t.type === "text") || t.tagName === "TEXTAREA"));
    const inside = t => !!(t && t !== window && t !== document && root.contains(t));
    function onKey(e) {
      const t = e.target;
      if (e.type !== "keydown") {
        if (e.type === "keyup" && (e.code === "Space" || e.key === " ")) { eng.setSpace(false); if (!isText(t)) e.preventDefault(); }
        return;
      }
      if (t === editEl) { // 글상자 입력 — 글자·Enter(줄 바꿈)·⌘Z 는 칸의 기본 동작, Esc·⌘Enter 는 끝(한글 조합 중이면 조합이 먼저 받는다 — isComposing·229)
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) { e.preventDefault(); finishEdit(); }
        return;
      }
      if (isText(t) && inside(t)) { // 이름 고치기 — 글자는 기본 동작 그대로, Enter 확정·Esc 취소
        if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); const id = st.renaming; rename(id, t.value); }
        else if (e.key === "Escape") { e.preventDefault(); st.renaming = null; st.renameEl = null; paintList(); }
        return;
      }
      const code = e.code || "", k = e.key || "", mod = e.metaKey || e.ctrlKey;
      const onButton = t && t.tagName === "BUTTON" && inside(t);
      if (k === "Tab" || (onButton && (k === "Enter" || k === " "))) return; // 포커스 이동·단추 누르기는 기본 동작
      if (mod && !e.altKey && !e.shiftKey && (code === "KeyV" || k.toLowerCase() === "v")) return; // ⌘V — 기본 동작을 막으면 paste 사건이 오지 않는다(그림 넣기는 onPaste)
      e.preventDefault();
      const is = (c, ch) => code === c || k.toLowerCase() === ch;
      if (k === "Escape") { escape(); return; }
      if (code === "Space" || k === " ") { eng.setSpace(true); return; }
      if (mod && is("KeyZ", "z")) { e.shiftKey ? eng.redo() : eng.undo(); return; }
      if (mod && is("KeyY", "y")) { eng.redo(); return; }
      if (mod || e.altKey) return;
      if (is("KeyW", "w")) { close(); return; }
      if (st.listOpen) return; // 목록이 열린 동안 도구 키는 쉰다
      if (is("KeyP", "p")) eng.setTool("pen");
      else if (is("KeyH", "h")) eng.setTool("hl");
      else if (is("KeyE", "e")) eng.setTool("erase");
      else if (is("KeyV", "v")) eng.setTool("select");
      else if (is("KeyT", "t")) { if (!eng.readOnly()) eng.setTool("text"); }
      else if (k === "Delete" || k === "Backspace") eng.deleteSelected();
      else if (is("BracketLeft", "[")) stepBoard(-1);
      else if (is("BracketRight", "]")) stepBoard(1);
    }
    function escape() {
      if (eng.selected()) { eng.select(null); return; } // 고르기 풀기가 먼저
      if (st.renaming != null) { st.renaming = null; st.renameEl = null; paintList(); return; }
      if (st.confirm != null) { st.confirm = null; paintList(); return; }
      if (st.listOpen) { closeList(); return; }
      if (st.pop) { closePops(); return; }
      close();
    }
    function onClick(e, t) {
      const b = t.closest && t.closest("button");
      if (!b || !inside(b)) {
        const row = t.closest && t.closest(".itda-wb-item");
        if (row && !(t.closest && t.closest("input"))) { const id = idOf(row); if (id !== undefined) { closeList(); switchTo(id); } }
        return;
      }
      if (b.disabled) return;
      const a = b.dataset.act, row = b.closest(".itda-wb-item"), id = row ? idOf(row) : undefined;
      if (a !== "trash") st.confirm = null;
      if (a === "tool") { eng.setTool(b.dataset.tool); closePops(); }
      else if (a === "pop") togglePop(b.dataset.pop);
      else if (a === "color") { prefs.color[drawKind()] = Number(b.dataset.i); paintBar(); }
      else if (a === "width") { prefs.width[drawKind()] = WIDTHS[drawKind()][Number(b.dataset.i)]; paintBar(); }
      else if (a === "bg") eng.setBg(b.dataset.bg);
      else if (a === "theme") setTheme(b.dataset.side, b.dataset.theme || "");
      else if (a === "undo") eng.undo();
      else if (a === "redo") eng.redo();
      else if (a === "image") { closePops(); fileIn.value = ""; if (fileIn.click) fileIn.click(); } // 고르면 change(route)
      else if (a === "imgdel") eng.deleteSelected();
      else if (a === "list") { if (st.listOpen) closeList(); else openList(); }
      else if (a === "close") close();
      else if (a === "listclose") closeList();
      else if (a === "new") newBoard();
      else if (a === "rename" && id !== undefined) { st.renaming = id; paintList(); }
      else if (a === "dup" && id !== undefined) duplicate(id);
      else if (a === "trash" && id !== undefined) { if (st.confirm === id) trash(id); else { st.confirm = id; paintList(); } }
      if (b.blur) b.blur();
    }
    // setTheme 은 테마 고르기다 — dark·light 는 그 판의 기본(이 기기에 기억 — 테마를 따로 정하지 않은 글상자가 따라 바뀐다), sel 은 고른 글상자의 테마
    // (「기본」 이면 판을 따른다 — 되돌리기 한 단계).
    function setTheme(side, id) {
      if (side === "sel") {
        const t = eng.selected();
        if (t && typeof t.src === "string") eng.editText(t, { src: t.src, spans: t.spans, kind: t.kind, lang: t.lang, theme: THEMES[id] ? id : "" });
      } else if (THEMES[id] && THEMES[id].dark === (side === "dark") && themePrefs[side] !== id) {
        themePrefs[side] = id;
        themeStore({ dark: themePrefs.dark, light: themePrefs.light });
        eng.restyle();
      }
      paintBar();
    }
    const idOf = row => { const it = st.list.find(x => String(x.id) === row.dataset.id); return it ? it.id : undefined; };
    function route(e, t) {
      const type = e.type, onStage = stage.contains(t), inList = listEl.contains(t);
      if (type === "pointerdown" && st.edit && t !== editEl) { // 입력 중 다른 곳을 누르면 입력을 끝낸다 — 판을 누른 것은 그 누름을 판에 넘기지 않는다
        finishEdit();
        if (onStage) { e.preventDefault(); return; }
      }
      if (type === "pointerdown" && onStage && prefs.tool === "text" && (e.pointerType || "mouse") !== "touch" && !e.button && !eng.readOnly() && !eng.locked()) {
        closePops();
        // 글상자 위는 엔진에 넘긴다 — 끌면 옮기고, 움직이지 않고 떼면 엔진이 cb.tap 으로 고치기를 연다(startTextPress)
        if (!eng.hitText(e.clientX, e.clientY)) { e.preventDefault(); startTextAt(e.clientX, e.clientY); return; } // 글 도구: 펜·마우스로 누른 빈 자리(손가락은 톡 치기 — 엔진 cb.tap)
      }
      if (type === "dblclick" && onStage && prefs.tool === "select") { // 고르기 도구에서 두 번 누르면 그 글상자를 고친다
        e.preventDefault();
        const ht = eng.hitText(e.clientX, e.clientY);
        if (ht) beginEdit(ht);
        return;
      }
      if (type === "input" && t === editEl) { fitEdit(); return; }
      if (/^pointer(down|move|up|cancel)$|^lostpointercapture$/.test(type)) { if (onStage) eng.pointer(type, e); }
      else if (type === "pointerleave") { if (t === stage) eng.leave(); }
      else if (type === "wheel") { if (onStage) eng.wheel(e); else if (!inList) e.preventDefault(); }
      else if (type === "touchstart") { if (onStage) e.preventDefault(); }
      else if (type === "touchmove") { if (!inList) e.preventDefault(); }
      else if (/^gesture/.test(type)) eng.gesture(type, e);
      else if (type === "contextmenu" || (type === "dblclick" && t !== editEl) || type === "dragstart" || (type === "selectstart" && !isText(t))) e.preventDefault();
      else if (type === "click") onClick(e, t);
      else if (type === "change" && t === fileIn) { const f = fileIn.files && fileIn.files[0]; fileIn.value = ""; if (f) insertImage(f); }
      else if (type === "input" && t === slider) {
        const k = drawKind();
        prefs.width[k] = Number(slider.value);
        widthLab.textContent = (k === "hl" ? "형광펜 " : "펜 ") + prefs.width[k] + "px";
        for (const b of steps) b.classList.toggle("on", WIDTHS[k][Number(b.dataset.i)] === prefs.width[k]);
      }
    }
    function onCap(e) {
      if (S !== api) return;
      if (KEY_TYPES.includes(e.type)) { onKey(e); e.stopPropagation(); return; }
      const t = e.target;
      if (!inside(t) && !/^gesture/.test(e.type)) return; // 표면 밖(호스트가 더 위에 띄운 층 등)은 건드리지 않는다
      route(e, t);
      e.stopPropagation();
    }
    // 붙여넣기(⌘V) — 입력 칸(표면 안의 이름 칸이든 호스트 층의 칸이든)에 초점이 있으면 건드리지 않는다(글자 붙여넣기는 기본 동작).
    // 그 밖에는 표면 몫이다(아래 화면으로 보내지 않는다) — 클립보드의 첫 image/* 를 넣고, 그림이 없으면 아무 일도 하지 않는다.
    const isField = t => !!t && (t.tagName === "TEXTAREA" || t.isContentEditable === true
      || (t.tagName === "INPUT" && !/^(range|button|checkbox|radio|file|submit|reset|color|image)$/i.test(t.type || "")));
    function onPaste(e) {
      if (S !== api || isField(e.target) || isField(document.activeElement)) return;
      e.stopPropagation();
      const f = clipImage(e.clipboardData);
      if (f) { e.preventDefault(); insertImage(f); return; }
      if (insertClipText(e.clipboardData)) e.preventDefault(); // 그림이 없으면 글(머리 주석 「붙여넣기」)
    }
    // 숨김 저장 — 처리기 안에서 곧바로 진행 중 획을 확정하고 기록기에 넣는다(다른 대기 뒤로 미루지 않는다 — 머리 주석 「저장 때」)
    const hideSave = () => { save(); };
    const onHidden = () => { if (document.visibilityState === "hidden") hideSave(); };
    const onPageHide = () => { hideSave(); };
    const onResize = () => eng.resize();
    const onOrient = () => setTimeout(onResize, 50);
    const onBlur = () => eng.setSpace(false);
    const listeners = [];
    function listen(target, type, f, opts) { if (!target || !target.addEventListener) return; target.addEventListener(type, f, opts); listeners.push([target, type, f, opts]); }

    // ---- 열기·닫기
    let prevFocus = null;
    function start(id) {
      prevFocus = document.activeElement || null;
      for (const t of KEY_TYPES) listen(window, t, onCap, true);
      listen(window, "paste", onPaste, true);
      for (const t of CAP_TYPES) listen(window, t, onCap, NOT_PASSIVE.includes(t) ? { capture: true, passive: false } : true);
      listen(document, "visibilitychange", onHidden);
      listen(window, "pagehide", onPageHide);
      listen(window, "resize", onResize);
      listen(window, "orientationchange", onOrient);
      listen(window, "blur", onBlur);
      if (window.visualViewport) listen(window.visualViewport, "resize", onResize);
      (host.mount || document.body).appendChild(root);
      if (root.focus) root.focus();
      eng.resize();
      paintBar();
      call(host.onOpen);
      lock("여는 중"); // 첫 판이 뜰 때까지
      // 닫기가 밀어내면 늦은 load·create 는 판을 열지 않는다. 기한(요청부터 STORE_WAIT 하나 — list·load·create·새 판의 첫 save·목록 읽기를 합쳐)을
      // 넘기면 표면을 떼고 거부한다(머리 주석 open — 안내는 호스트 몫).
      const t = (st.task = { kind: "open", at: nowMs() + STORE_WAIT });
      return refreshList(t.at).then(() => {
        if (!mine(t)) return;
        const has = x => x != null && st.list.some(i => i.id === x);
        const pick = has(id) ? id : has(B.lastId) ? B.lastId : st.list.length ? st.list[0].id : null;
        return pick != null ? loadBoard(pick, t) : createBoard(t);
      }).then(() => { if (mine(t) && nowMs() >= t.at) throw lateErr(); })
        .catch(err => {
          if (err && err.timeout) throw err;
          if (mine(t) && st.id == null) show(null, emptyBoard(), true, "판 목록을 읽지 못했습니다" + why(err) + ".");
        }).then(() => { if (mine(t)) { end(t); unlock(); } return st.id; }, err => {
          if (!mine(t)) return st.id; // 닫기가 밀어냈다 — 그 닫기가 표면을 뗀다
          teardown(true);
          throw err;
        });
    }
    function teardown(failed) {
      const kept = dirty(st.rec); // 저장하지 못한 본문이 기록기에 남았다(같은 store 로 다시 열면 그것으로 연다)
      if (S === api) S = null; // 세션 토큰(alive) — 이 뒤에 끝나는 store 요청은 DOM·상태를 건드리지 않는다
      st.task = null;
      if (st.rec) { st.rec.editors--; prune(st.rec); }
      clearTimeout(st.timer); st.timer = 0;
      for (const [t, type, f, opts] of listeners) t.removeEventListener(type, f, opts);
      listeners.length = 0;
      eng.destroy();
      root.remove();
      if (prevFocus && prevFocus.focus) { try { prevFocus.focus(); } catch (e) { /* 떨어진 요소 */ } }
      call(host.onClose, failed ? { unsaved: !!kept, failed: true } : { unsaved: !!kept });
      relayKick(); // 표면이 닫혔다 — 중계는 off 를 낸다
    }
    // closeSurface 는 닫기다(머리 주석 close) — 앞 시도(전환 등)를 밀어내고(그 늦은 결과는 버린다) 잠근 뒤, 그 자리에서 지금 판을 기록기에 넣는다.
    // 기다리는 것은 그 저장의 확인 하나이고, 기한은 닫기를 요청한 때부터 STORE_WAIT 다(앞 일을 기다리지 않는다).
    function closeSurface() {
      if (st.closing) return st.closing;
      const t = (st.task = { kind: "close", at: nowMs() + STORE_WAIT });
      lock("닫는 중");
      const r = st.rec, n = snapshot();
      if (n < 0) { // 본문을 만들지 못한다 — 닫으면 판을 잃으므로 닫지 않는다(엔진에 그대로 둔다)
        end(t); unlock();
        showNote(RANGE_FAIL, "save");
        return Promise.resolve(false);
      }
      if (n > 0) retry(r);
      st.closing = (n > 0 ? watch(r, n, t.at) : Promise.resolve("ok")).then(v => {
        st.closing = null;
        if (!alive()) return true;
        // 저장됨·지운 판·시간 넘김(첫 닫기라도 — 본문은 기록기에 남는다)·두 번째 실패면 닫는다
        if (v === "ok" || r.gone || v === "timeout" || st.closeFailed) { teardown(); return true; }
        st.closeFailed = true; // 처음 거부는 닫지 않는다 — 안내를 보이고, 한 번 더 닫으면 다시 저장해 보고 또 실패하면 기록기에 남긴 채 닫는다
        end(t); unlock();
        showNote("저장하지 못해 닫지 않았습니다 — 한 번 더 닫으면 판을 이 페이지의 메모리에 남긴 채 닫습니다.", "save");
        return false;
      });
      return st.closing;
    }
    // applyName 은 다른 곳(닫힌 세션이 낸 rename 등)에서 된 이름 바꾸기를 지금 판에 맞춘다(renamed) — 진행 중 획은 건드리지 않고 끝난 획으로 넣는다.
    function applyName(name) {
      st.name = name;
      const it = st.list.find(x => x.id === st.id);
      if (it) it.name = name;
      paintBar();
      relayKick(); // 머리 연산(이름)
      if (st.readOnly || !st.rec) return;
      let text;
      try { text = textNow(); } catch (e) { return; }
      const n = put(st.rec, text);
      if (n > 0) { retry(st.rec); follow(st.rec, n, nowMs() + STORE_WAIT); }
    }

    const api = { start, close: closeSurface, root, engine: eng, state: st, save, bag: B, applyName, buried, insertImage, beginEdit, finishEdit, editEl, requestFormat };
    return api;
  }

  // ---- 중계 출구(머리 주석 「중계」). 한 번에 하나다(R). 엔진의 갈고리(touch — push·되돌리기·다시 하기)가 건드린 획·그림을 모으고, 묶음을 낼 때
  // 「보낸 것」(sent — 이 reset 뒤로 받는 쪽에 있다고 아는 획·그림·머리·보기)과 지금 엔진을 그 획·그림에 한해 견주어 연산을 만든다(합친 결과만 나간다 —
  // 넣었다 뺀 획은 나가지 않는다). 판을 다시 열면(show — 엔진 load) reset 이다. 보내는 일은 판 그리기·저장과 묶이지 않는다(타이머 뒤 — 실패는 삼킨다).
  const RELAY_MS = 100;          // 바뀐 뒤 이만큼(ms) 모아 한 번에 낸다(보기는 그사이 마지막 값만)
  const RELAY_MIN = 8 * 1024;    // 출구 묶음 상한 max 의 하한(머리 주석 「중계」)
  const RELAY_ROOM = 1024;       // 연산 하나(획·빼기 조각)의 상한은 묶음 상한에서 이만큼(묶음 머리·쉼표 여유)을 뺀 것이다
  // relayMax 는 relay 의 max 를 묶음 상한(바이트)으로 바꾼다 — 없으면(undefined) BATCH_MAX, 유한한 수면 정수로 내려 RELAY_MIN~BATCH_MAX 로 누른다.
  // 그 밖의 값(문자열·null·NaN·Infinity)은 TypeError 를 던진다.
  function relayMax(v) {
    if (v === undefined) return C.BATCH_MAX;
    if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError("ItdaWhiteboard.relay: max 는 유한한 수여야 합니다");
    return Math.min(C.BATCH_MAX, Math.max(RELAY_MIN, Math.floor(v)));
  }
  let R = null;
  const imgHash = new WeakMap(); // 그림 객체 → sha-256 hex(한 번만 센다 — 되돌리기로 돌아온 그림은 같은 객체다)
  function hashOf(im) {
    let h = imgHash.get(im);
    if (!h) imgHash.set(im, (h = C.sha256Hex(C.b64Decode(im.data))));
    return h;
  }
  function relay(o) {
    if (!o || typeof o.send !== "function") throw new TypeError("ItdaWhiteboard.relay: send 함수가 필요합니다");
    if (!C) throw new Error("wbcore.js(window.ItdaWbCore)가 먼저 실려야 한다");
    const max = relayMax(o.max); // 앞 출구를 멈추기 전에 검사한다(던져도 앞 출구는 그대로 돈다)
    if (R) stopRelay(R);
    const r = R = { send: o.send, image: typeof o.image === "function" ? o.image : null, max, stale: true, halted: false, busy: false, timer: 0, stopped: false,
      ts: new Set(), ti: new Set(), tt: new Set(), sent: null, given: new Set() };
    relayWake();
    return { stop: () => stopRelay(r), reset: () => { if (R !== r) return; r.stale = true; relayKick(); } };
  }
  function stopRelay(r) { r.stopped = true; clearTimeout(r.timer); r.timer = 0; if (R === r) R = null; }
  // relayTouch 는 엔진이 건드린 획(s)·그림(i)을 모은다. relayKick 은 바뀜 알림이다 — 실패 뒤 멈춘 출구도 여기서 다시 움직인다(「다음 변화 때 reset 부터」).
  // relayRestart 는 판을 새로 보였다는 알림이다(reset). relayWake 는 타이머를 건다(보내는 중·멈춤이면 걸지 않는다 — 보낸 뒤 다시 본다).
  function relayTouch(kind, obj) { const r = R; if (!r) return; (kind === "i" ? r.ti : kind === "t" ? r.tt : r.ts).add(obj); relayKick(); }
  function relayKick() { if (R) { R.halted = false; relayWake(); } }
  function relayRestart() { if (R) { R.stale = true; relayKick(); } }
  function relayWake() {
    const r = R;
    if (!r || r.stopped || r.busy || r.timer || r.halted) return;
    r.timer = setTimeout(() => { r.timer = 0; relayFlush(r); }, RELAY_MS);
  }
  const called = f => new Promise(ok => ok(f()));
  // relayFlush 는 지금 낼 묶음들을 만들어 차례로 보낸다 — 앞 send 가 끝나야 다음을 부른다. 그림 바이트(image)는 그 그림을 처음 가리키는 묶음보다 먼저 넘긴다.
  // send 가 "full" 이면 남은 묶음을 버리고 곧바로 reset 을 다시 낸다. 거부·던짐(image 포함)이면 남은 묶음을 버리고 멈춘다 — 다음 바뀜(relayKick) 때 reset 부터.
  function relayFlush(r) {
    if (R !== r || r.stopped || r.busy) return;
    let batches;
    try { batches = relayBatches(r); } catch (e) { r.stale = true; r.halted = true; return; } // 내부 오류 — 그리기·저장에 번지지 않게 삼킨다
    if (!batches.length) return;
    r.busy = true;
    let i = 0;
    const fail = () => { r.busy = false; r.stale = true; r.halted = true; };
    const next = () => {
      if (R !== r || r.stopped) return;
      if (i >= batches.length) { r.busy = false; relayWake(); return; }
      const b = batches[i++];
      called(() => giveImages(r, b.imgs)).then(() => (R === r && !r.stopped ? called(() => r.send(b.text)) : undefined)).then(res => {
        if (R !== r || r.stopped) return;
        if (res === "full") { r.busy = false; r.stale = true; relayWake(); return; }
        next();
      }, fail);
    };
    next();
  }
  // giveImages 는 묶음이 처음 가리키는 그림의 바이트를 호스트에 넘긴다(같은 해시는 이 출구에서 한 번만 — 실패하면 다시 넘길 수 있게 지운다).
  function giveImages(r, list) {
    if (!r.image || !list.length) return undefined;
    const ps = [];
    for (const { hash, im } of list) {
      if (r.given.has(hash) || r.stopped) continue;
      r.given.add(hash);
      ps.push(called(() => r.image(hash, C.b64Decode(im.data), im.mime)).catch(e => { r.given.delete(hash); throw e; }));
    }
    return ps.length ? Promise.all(ps) : undefined;
  }
  // relayBatches 는 지금 낼 묶음 [{ text, imgs }] 이다. 판이 보이지 않으면(표면이 닫혔거나 첫 판이 뜨기 전) off 하나(이미 냈으면 없다).
  // reset 이 필요하면(처음·판을 다시 엶·full·실패 뒤·엔진의 판이 바뀜) 판 전체, 아니면 건드린 획·그림과 머리·보기의 바뀐 것만이다.
  function relayBatches(r) {
    const s = S && S.state.shown ? S : null;
    if (!s) {
      r.ts.clear(); r.ti.clear(); r.tt.clear();
      if (r.sent && !r.sent.on && !r.stale) return [];
      r.stale = false; r.sent = { on: false };
      return [{ text: C.batchText("off", []), imgs: [] }];
    }
    const eng = s.engine, st = s.state, ops = [];
    let k = "";
    const put = (op, img) => { try { ops.push({ op: op(), img }); return true; } catch (e) { return false; } }; // 범위 밖(내부 불변식이 깨짐) — 그 연산만 뺀다
    const sendStroke = (sent, st0) => { if (put(() => C.wireStroke(st0.id, st0))) sent.strokes.set(st0.id, st0); };
    const geomKey = im => { try { return JSON.stringify(C.wireGeom(im.id, im)); } catch (e) { return ""; } };
    // 글상자: key 는 넣기 연산 전체, ck 는 내용(종류부터 끝까지) — 내용이 같고 자리·폭만 바뀌면 tg, 내용이 바뀌면 t(같은 id 를 바꾼다)
    const textKeys = t => { try { const o = C.wireText(t.id, t); return { key: JSON.stringify(o), ck: JSON.stringify(o.slice(6)), op: o }; } catch (e) { return null; } };
    const sendText = (sent, t, keys) => { const kk = keys || textKeys(t); if (kk) { ops.push({ op: kk.op }); sent.texts.set(t.id, { t, key: kk.key, ck: kk.ck }); } };
    const sendImage = (sent, im) => {
      const hash = hashOf(im);
      if (put(() => C.wireImage(im.id, im, hash), { hash, im })) sent.imgs.set(im.id, { im, key: geomKey(im) });
    };
    let sent = r.sent;
    if (r.stale || !sent || !sent.on || sent.gen !== eng.gen()) {
      k = "reset"; r.stale = false; r.ts.clear(); r.ti.clear(); r.tt.clear();
      sent = r.sent = { on: true, gen: eng.gen(), name: null, bg: null, view: "", strokes: new Map(), imgs: new Map(), texts: new Map() };
      for (const im of [...eng.images.values()].sort((a, b) => a.id - b.id)) sendImage(sent, im);
      for (const t of [...eng.texts.values()].sort((a, b) => a.id - b.id)) sendText(sent, t);
      for (const st0 of [...eng.strokes.values()].sort((a, b) => a.id - b.id)) sendStroke(sent, st0);
    } else {
      // 증분의 차례는 빼기(획 d·그림 x) → 자리 바꾸기(g) → 넣기(i·s) → 머리 → 보기다. 받는 쪽은 어느 연산 뒤에도 (보낸 것 − 뺀 것) ∪ 넣은 것의
      // 부분집합만 쥐므로 보내는 쪽 최종 상태(상한 안)보다 많아지지 않는다 — 상한에 찬 판에서 지우고 같은 구간에 그어도 넣기를 버리지 않는다.
      // 되돌리기로 같은 id 가 빠졌다 돌아오면 엔진의 같은 객체라(now·was 둘 다 참) 아무것도 나가지 않는다. 빠진 채면 d·x, 돌아온 채면 s·i 하나다.
      // 같은 id 에 다른 객체가 들었으면(was 의 획이 엔진에 없다) 빼기를 먼저 내고 넣는다 — 받는 쪽의 「같은 id 면 바꾼다」 에 기대지 않는다.
      const xs = [], ds = [], gs = []; // ops 에는 sendImage·sendStroke 가 넣기를 쌓는다 — 빼기·자리 바꾸기는 끝에 그 앞으로 끼운다
      for (const im of [...r.ti].sort((a, b) => a.id - b.id)) {
        const now = eng.images.get(im.id) === im, was = sent.imgs.get(im.id);
        if (now && (!was || was.im !== im)) { if (was) { xs.push(im.id); sent.imgs.delete(im.id); } sendImage(sent, im); }
        else if (!now && was && was.im === im) { xs.push(im.id); sent.imgs.delete(im.id); }
        else if (now && was) { const key = geomKey(im); if (key && key !== was.key) { gs.push({ op: JSON.parse(key) }); was.key = key; } }
      }
      for (const st0 of [...r.ts].sort((a, b) => a.id - b.id)) {
        const now = eng.strokes.get(st0.id) === st0, was = sent.strokes.get(st0.id);
        if (now && was !== st0) { if (was) { ds.push(st0.id); sent.strokes.delete(st0.id); } sendStroke(sent, st0); }
        else if (!now && was === st0) { ds.push(st0.id); sent.strokes.delete(st0.id); }
      }
      const txs = [];
      for (const t of [...r.tt].sort((a, b) => a.id - b.id)) {
        const now = eng.texts.get(t.id) === t, was = sent.texts.get(t.id);
        if (now && (!was || was.t !== t)) { if (was) { txs.push(t.id); sent.texts.delete(t.id); } sendText(sent, t); }
        else if (!now && was && was.t === t) { txs.push(t.id); sent.texts.delete(t.id); }
        else if (now && was) {
          const kk = textKeys(t);
          if (kk && kk.key !== was.key) {
            if (kk.ck === was.ck) { try { gs.push({ op: C.wireTextGeom(t.id, t) }); was.key = kk.key; } catch (e) { /* 범위 밖 — 빼고 다음 reset 에 */ } }
            else sendText(sent, t, kk);
          }
        }
      }
      r.ts.clear(); r.ti.clear(); r.tt.clear();
      const pre = [];
      if (ds.length) pre.push({ op: ["d", ds] });
      if (xs.length) pre.push({ op: ["x", xs] });
      if (txs.length) pre.push({ op: ["tx", txs] });
      ops.splice(0, 0, ...pre, ...gs);
    }
    const head = C.wireHead(st.name, eng.bg());
    if (head[1] !== sent.name || head[2] !== sent.bg) {
      if (k === "reset") ops.unshift({ op: head }); else ops.push({ op: head }); // reset 은 머리가 맨 앞(첫 조각에서 이름이 바로 보인다), 증분은 넣기 뒤
      sent.name = head[1]; sent.bg = head[2];
    }
    const { W, H } = eng.size, vk = JSON.stringify(C.wireView(eng.view, W, H));
    if (vk !== sent.view) { ops.push({ op: JSON.parse(vk) }); sent.view = vk; }
    if (!ops.length) return [];
    return relaySplit(k, ops, r.max);
  }
  // relaySplit 은 연산들을 max(출구의 묶음 상한 — relayMax) 안의 묶음들로 나눈다 — 첫 묶음만 k(reset 이면 나머지는 증분 ""). 한 묶음에 들지 않는 획은 s 와 a 여럿으로,
  // 긴 빼기 목록(d·x)은 같은 이름의 연산 여럿으로 나눈다(차례는 그대로 — 빼기 조각이 모두 나간 뒤에 넣기가 나간다).
  // 획·빼기 조각은 chunk(max − RELAY_ROOM) 글자 안이다.
  // 내기 전에 모든 묶음의 UTF-8 바이트를 다시 재고, 하나라도 max 를 넘으면 아무것도 내지 않고 던진다(relayFlush 가 받아 다음 바뀜 때 reset).
  function relaySplit(k, ops, max) {
    const out = [], head = C.utf8Len(C.batchText("reset", [])) + 16, chunk = max - RELAY_ROOM;
    let cur = [], imgs = [], size = head;
    const close = () => {
      const text = C.batchText(out.length ? "" : k, cur);
      if (C.utf8Len(text) > max) throw new RangeError("중계 묶음이 상한을 넘는다");
      out.push({ text, imgs }); cur = []; imgs = []; size = head;
    };
    const add = (str, img) => {
      const n = C.utf8Len(str) + 1;
      if (cur.length && size + n > max) close();
      cur.push(str); size += n;
      if (img) imgs.push(img);
    };
    const parts = op => (op[0] === "s" ? strokeParts(op, chunk) : op[0] === "d" || op[0] === "x" || op[0] === "tx" ? idParts(op, chunk) : op[0] === "t" ? textParts(op, chunk) : [JSON.stringify(op)]);
    for (const { op, img } of ops) for (const str of parts(op)) add(str, img);
    if (cur.length || !out.length) close();
    return out;
  }
  // idParts 는 빼기 연산 [이름, [id, …]] 하나를 chunk 글자 안의 조각들로 나눈다(id 는 안전한 정수라 글자는 ASCII 다).
  function idParts(op, chunk) {
    const whole = JSON.stringify(op);
    if (whole.length <= chunk) return [whole];
    const out = [], base = JSON.stringify([op[0], []]).length;
    let ids = [], len = base;
    for (const id of op[1]) {
      const n = String(id).length + (ids.length ? 1 : 0);
      if (ids.length && len + n > chunk) { out.push(JSON.stringify([op[0], ids])); ids = []; len = base; }
      len += String(id).length + (ids.length ? 1 : 0);
      ids.push(id);
    }
    if (ids.length) out.push(JSON.stringify([op[0], ids]));
    return out;
  }
  // strokeParts 는 획 연산 하나를 chunk 글자 안의 조각들(["s", …, 앞 점] 과 ["a", id, 다음 점] 여럿)로 나눈다(점은 3 개씩 끊는다 — 글자는 ASCII 다).
  function strokeParts(op, chunk) {
    const whole = JSON.stringify(op);
    if (whole.length <= chunk) return [whole];
    const p = op[5], n = p.length / 3;
    for (let parts = Math.ceil(whole.length / chunk) + 1; ; parts++) {
      const per = Math.ceil(n / parts) * 3, strs = [];
      let fits = true;
      for (let i = 0; i < p.length && fits; i += per) {
        const seg = p.slice(i, i + per), str = JSON.stringify(i === 0 ? ["s", op[1], op[2], op[3], op[4], seg] : ["a", op[1], seg]);
        if (str.length > chunk) fits = false; else strs.push(str);
      }
      if (fits) return strs;
    }
  }

  // textParts 는 글상자 연산 하나를 chunk 바이트(UTF-8) 안의 조각들(["t", …, 앞 원문, 앞 조각] 과 ["ta", id, 다음 원문, 다음 조각] 여럿)로 나눈다.
  // 원문은 서로게이트 쌍을 가르지 않는 자리에서 끊고, 조각은 그 구간으로 자른다(wbcore sliceSpans).
  function textParts(op, chunk) {
    const whole = JSON.stringify(op);
    if (C.utf8Len(whole) <= chunk) return [whole];
    const src = op[9], spans = op[10], n = src.length;
    for (let parts = Math.ceil(C.utf8Len(whole) / chunk) + 1; parts <= n + 1; parts++) {
      const per = Math.max(1, Math.ceil(n / parts)), strs = [];
      let fits = true;
      for (let a = 0; a < n && fits;) {
        let b = Math.min(n, a + per);
        if (b < n && /[\ud800-\udbff]/.test(src[b - 1])) b++;
        const piece = src.slice(a, b), sp = C.sliceSpans(spans, a, b);
        const str = JSON.stringify(a === 0 ? op.slice(0, 9).concat([piece, sp]) : ["ta", op[1], piece, sp]);
        if (C.utf8Len(str) > chunk) fits = false; else strs.push(str);
        a = b;
      }
      if (fits) return strs;
    }
    throw new RangeError("글상자 연산을 묶음 상한 안으로 나누지 못한다");
  }

  // ---- 보기 전용 화면(머리 주석 「보기 전용 화면」). store·목록·도구 막대 없이 엔진을 읽기 전용으로 쓴다 — 이동·확대와 판 이름표만.
  let viewers = 0;
  function viewer(o) {
    o = o || {};
    if (!C) throw new Error("wbcore.js(window.ItdaWbCore)가 먼저 실려야 한다");
    if (S) throw new Error("ItdaWhiteboard.viewer: 화이트보드 표면이 열려 있는 동안에는 보기 전용 화면을 열지 않는다");
    const mount = o.mount || document.body, imageFn = typeof o.image === "function" ? o.image : null;
    const root = el("div", "itda-wb itda-wb-viewer off");
    root.setAttribute("aria-label", "화이트보드(보기 전용)");
    const stage = root.appendChild(el("div", "itda-wb-stage bg-dark"));
    const imgC = stage.appendChild(el("canvas", "itda-wb-img")), baseC = stage.appendChild(el("canvas", "itda-wb-base")), liveC = stage.appendChild(el("canvas", "itda-wb-live"));
    const title = root.appendChild(el("div", "itda-wb-title"));
    title.hidden = true;
    let follow = true, setting = false, closed = false, need = true, sv = null, on = false, name = "";
    const noop = () => {};
    const eng = engine(stage, imgC, baseC, liveC, { change: noop, bar: noop, down: noop, full: noop, long: noop, edge: noop, imgFull: noop, sel: noop,
      view: () => { if (!setting && follow) { follow = false; call(o.onView, false); } }, // 사람이 옮기거나 확대했다 — 따라가기를 푼다
      resized: () => fit() });
    viewers++;
    mount.appendChild(root);
    eng.resize();
    eng.load({ bg: "dark", view: { x: 0, y: 0, z: 1 }, strokes: [], images: [], texts: [] }, true);
    // 그림 원천: 호스트 image(hash) 의 Blob(또는 바이트) → createImageBitmap. null·실패면 디코드 실패(자리 표시 — 옅은 상자)다.
    const source = (hash, mime) => () => Promise.resolve().then(() => (imageFn ? imageFn(hash) : null)).then(b => {
      if (!b) throw new Error("그림 바이트가 없다");
      const isBytes = ArrayBuffer.isView(b) || Object.prototype.toString.call(b) === "[object ArrayBuffer]";
      return window.createImageBitmap(isBytes ? new window.Blob([b], { type: mime }) : b);
    }).then(fitBitmap);
    // fit 은 따라가는 동안 강사가 보는 영역(sv)이 내 화면에 다 들어오게(비율이 달라도 잘리지 않게) 가운데 맞춘다.
    function fit() {
      if (!follow || !sv || closed) return;
      const { W, H } = eng.size;
      if (!(W > 0 && H > 0)) return;
      const rw = sv.W / sv.z, rh = sv.H / sv.z, z = C.clamp(Math.min(W / rw, H / rh), C.ZMIN, C.ZMAX);
      const cx = sv.x + rw / 2, cy = sv.y + rh / 2;
      setting = true;
      try { eng.view = { x: cx - W / 2 / z, y: cy - H / 2 / z, z }; } finally { setting = false; }
    }
    function setOn(v, nm) {
      const was = on, wasName = name;
      on = !!v; name = on ? nm : "";
      title.textContent = name; title.hidden = !name; // 받은 이름은 textContent 로만 넣는다
      root.classList.toggle("off", !on);
      if (on !== was || name !== wasName) call(o.onState, { on, name });
    }
    function clearBoard() { eng.remote.clear("dark"); sv = null; }
    // step 은 검증된 연산 하나를 적용한다 — 어긋남(없는 획에 잇기·없는 그림 옮기기)이면 false. 상한을 넘는 넣기는 버리고 계속한다.
    function step(op) {
      const rm = eng.remote;
      if (op.op === "h") { setOn(true, op.name); rm.bg(op.bg); }
      else if (op.op === "s") rm.put(op.id, op.tool, op.color, op.w, op.pts);
      else if (op.op === "a") return rm.append(op.id, op.pts) !== null;
      else if (op.op === "d") for (const id of op.ids) rm.del(id);
      else if (op.op === "i") rm.iput(op.id, op, op.mime, op.hash, source(op.hash, op.mime));
      else if (op.op === "g") return rm.igeom(op.id, op) !== null;
      else if (op.op === "x") for (const id of op.ids) rm.idel(id);
      else if (op.op === "v") { sv = { x: op.x, y: op.y, z: op.z, W: op.W, H: op.H }; fit(); }
      else if (op.op === "t") rm.tput(op.id, op);
      else if (op.op === "ta") return rm.tappend(op.id, op.src, op.spans) !== null;
      else if (op.op === "tg") return rm.tgeom(op.id, op) !== null;
      else if (op.op === "tx") for (const id of op.ids) rm.tdel(id);
      return true;
    }
    // apply 는 묶음 하나를 받는다(머리 주석 「보기 전용 화면」 — 돌려주는 값 true·false·"resync"). 예외를 밖으로 던지지 않는다.
    function apply(text) {
      if (closed) return false;
      let b;
      try { b = C.parseBatch(text); } catch (e) { b = { ok: false }; }
      if (!b.ok) { need = true; return false; }
      if (b.k === "off") { clearBoard(); setOn(false, ""); need = false; return true; }
      if (b.k !== "reset" && need) return "resync";
      let bad = false;
      try {
        if (b.k === "reset") clearBoard();
        for (const op of b.ops) if (!step(op)) { bad = true; break; }
        if (b.k === "reset" && !on) setOn(true, ""); // 머리 연산이 없는 reset 도 켜진 판이다
      } catch (e) { bad = true; }
      try { eng.remote.flush(); } catch (e) { bad = true; }
      if (bad) { need = true; return "resync"; }
      need = false;
      return true;
    }
    function setFollow(v) {
      if (closed) return;
      const was = follow;
      follow = !!v;
      if (follow) fit();
      if (follow !== was) call(o.onView, follow);
    }
    const listeners = [];
    const listen = (t, type, f, opts) => { t.addEventListener(type, f, opts); listeners.push([t, type, f, opts]); };
    for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel", "lostpointercapture"]) listen(stage, type, e => eng.pointer(type, e));
    listen(stage, "pointerleave", () => eng.leave());
    listen(stage, "wheel", e => eng.wheel(e), { passive: false });
    for (const type of ["gesturestart", "gesturechange", "gestureend"]) listen(stage, type, e => eng.gesture(type, e), { passive: false });
    for (const type of ["touchstart", "touchmove", "contextmenu"]) listen(stage, type, e => e.preventDefault(), { passive: false });
    const onResize = () => eng.resize();
    listen(window, "resize", onResize);
    if (window.visualViewport) listen(window.visualViewport, "resize", onResize);
    function close() {
      if (closed) return;
      closed = true; viewers--;
      for (const [t, type, f, opts] of listeners) t.removeEventListener(type, f, opts);
      listeners.length = 0;
      eng.destroy();
      root.remove();
    }
    return {
      apply, setFollow, following: () => follow, close,
      // debug 는 시험·진단용 손잡이다(계약 아님) — board 는 받은 판(획은 id 차례, 그림은 해시와 함께)이다.
      debug: () => ({ engine: eng, root, need: () => need, on: () => on, name: () => name, sender: () => sv,
        board: () => ({ bg: eng.bg(), strokes: eng.board().strokes, images: [...eng.images.values()].sort((a, b) => a.id - b.id).map(im => ({ id: im.id, x: im.x, y: im.y, w: im.w, h: im.h, mime: im.mime, hash: im.hash })),
          texts: eng.board().texts }) }),
    };
  }

  // unsaved 는 store 의 미저장 판 id 다(머리 주석 「unsaved」) — bags.get 으로만 본다(조회가 bag·기록기를 만들지 않는다). 판별은 dirty 그대로다.
  function unsaved(store) {
    if (store === null || (typeof store !== "object" && typeof store !== "function")) throw new TypeError("ItdaWhiteboard.unsaved: store 객체가 필요합니다");
    const B = bags.get(store), out = [];
    if (B) for (const [id, r] of B.recs) if (dirty(r)) out.push(id);
    return out;
  }

  // memoryStore 는 저장 계약(머리 주석)을 메모리로 따르는 저장소다 — 시험·데모용.
  function memoryStore() {
    const files = new Map();
    let n = 0, clock = 0;
    const tick = () => (clock = Math.max(clock + 1, Date.now()));
    const get = id => { const f = files.get(id); if (!f) throw new Error("없는 판: " + id); return f; };
    const bytes = t => (typeof window.TextEncoder === "function" ? new window.TextEncoder().encode(t).length : t.length);
    return {
      list: () => Promise.resolve([...files].map(([id, f]) => ({ id, name: f.name, modified: f.modified, bytes: bytes(f.text) }))),
      load: id => sp0(() => get(id).text),
      save: (id, text) => sp0(() => { const f = get(id); f.text = String(text); f.modified = tick(); return { modified: f.modified }; }),
      create: name => sp0(() => { const id = "wb" + ++n; files.set(id, { name: String(name || ""), text: "", modified: tick() }); return { id }; }),
      rename: (id, name) => sp0(() => { get(id).name = String(name); }),
      duplicate: id => sp0(() => { const f = get(id), nid = "wb" + ++n; files.set(nid, { name: f.name + " 사본", text: f.text, modified: tick() }); return { id: nid }; }),
      trash: id => sp0(() => { get(id); files.delete(id); }),
    };
  }
  const sp0 = f => Promise.resolve().then(f);

  window.ItdaWhiteboard = {
    open, close, isOpen, toggle, unsaved, memoryStore, relay, viewer,
    // debug 의 rec·dirty·latest·put·watch 는 지금 store 의 기록기를 들여다보는 손잡이다(시험용 — put 은 그 판의 기록기에 본문을 넣는다).
    debug: () => {
      if (!S) return null;
      const B = S.bag;
      return { engine: S.engine, state: S.state, root: S.root, save: S.save, recs: B.recs, thumbs: B.thumbs, prefs,
        rec: id => B.recs.get(id), dirty: id => dirty(B.recs.get(id)), latest: id => { const r = B.recs.get(id); return r ? latestText(r) : null; },
        put: (id, text) => put(recOf(B, id), text), watch: (id, n, ms) => watch(recOf(B, id), n, nowMs() + ms) };
    },
  };
})();
