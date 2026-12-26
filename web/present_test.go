package web

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"
)

// 발표·판서(present.js·ink.js·inkshape.js): 판서 모형(획 추가·되돌리기·다시 실행·상한·탭 수명)·기하·바탕 밝기와 발표의 넘김·차례로 나타내기,
// 호스트 훅 계약(present.js 머리 주석 — 전체 화면·호스트 전용 앵커·키 양보 ownsKey·겹침 층, 크게 보기·코드 복사 부품이 없을 때),
// 두 화면 발표(itda-markdown#95 — onState·audience 열기·show 덮어쓰기)를, 펜만 판서(itda-markdown#100 — penOnly 입력 나눔·inkHeld·발표 중 setPenOnly)를,
// 판서 입력의 터치 기본 동작 취소(itda-markdown#157 — 펜·손가락 판서·도구·BLOCKED·쉬는 화면·cancelable·시작한 접촉만·같은 번호 재판정·
// 등록 옵션과 해제·취소한 레이저 누르기 뒤 별개 click 전달·클릭 억제를 그 누르기 자신의 접촉에 묶기 — 혼합 접촉과 대조군·
// 누르기 판정의 확정·클릭 억제 깃발의 주인·유한 좌표만 짝짓기)를,
// 판서 받아 그리기(itda-markdown#108 — ink.js view 연산·멱등·reset·레이저, 청중 열기의 붙이기, 발표자·청중의 같은 경로)를
// 노트 표지 점(itda-markdown#126 — 보이는 조건·장 넘김 따라가기·누르기·키보드·판서 펜과의 관계·청중·stop)을,
// 노트·목차 닫기 단추(itda-markdown#159 — 닫기·넘김/판서/머리 끌기로 새지 않음·포커스·다시 열기·청중)를,
// 판서 꺼내기·되살리기(ink.js dump·load — 왕복·깨진 입력·판 불일치·상한·발표 중 되살리기·미리보기·중계 reset)를
// 호스트 입력(ink.js feed — itda-markdown#182: 틀린 값·자르기·끝·버림·되돌리기와 erase 범위·취소·watch·close·dump/load/drop·상한·따로 그리는 canvas 와 포인터 동시 진행·
// 지우개 중·쉬는 화면·떼기와 다시 붙기·relay 연산 차례와 view 의 같은 그림, 리뷰 1회차 — 구멍 난 배열·getter, 진행 중 feed 획과 발표자의 c·r(장 지우기·
// 늘어나는 되돌리기·다시 실행·지우개 취소·모든 장 지우기), 포인터 획의 획 수 상한, resize·떼는 차례·되돌리기 단추, 리뷰 2회차 — 두 출처가 겹칠 때의 목록 차례
// 고정 6·씨앗 고정 무작위 엇갈림 1000판 1)를
// 가짜 DOM 위에서 node 로 돌린다(testdata/present_ink.cjs). 겹침 층의 CSS 는 TestPresentOverlayCSS 가, 실제 창 안 동작은 호스트 앱의 시험이 본다.
const presentInkCases = 1042 // itda-hyve#877 띠 위 링크(열 링크는 띠에서도 연다 — 누르기·레이저·표시, 그림·파일 링크·숨은 단계는 넘김) 21·넘긴 뒤 표시 다시 재기(rehover) 10, itda-markdown#182 호스트 입력 107(리뷰 1회차 24·2회차 7 포함), itda-markdown#162 모든 장 지우기 26(판서 없음·짧은 탭·취소 넷·지우기·중계 한 묶음·청중·되돌리기/다시 실행 한 번·묶음 뒤 따로 고친 장·길게 누르기와 click 먹기·움직임·마우스·둘째 손가락·도구), 가장자리 진해짐(edgeHover — 표시는 누르기를 받지 않는다) 6, itda-markdown#159 노트·목차 닫기 단추 28, itda-markdown#157 판서 입력의 터치 기본 동작 취소 88(등록 옵션·같은 번호 재사용·레이저 클릭 억제 범위·혼합 접촉과 접촉 짝짓기 16·판정 확정과 깃발 주인·유한 좌표 30 포함), 판서 꺼내기·되살리기 37(중계 5 포함)·바뀜 알림(watch) 9,itda-hyve#1084 용어사전 밑줄의 단추 의미가 일반·청중 덱 사본·미리보기·썸네일에 남지 않음 8, itda-markdown#126 노트 표지 점 48(포커스 받지 않기·숨을 때 포커스 풀기·레이저 커서 포함), 누르기 규칙(가장자리 넘김·분할·배경 그림 크게 보기) 29, itda-hyve#979 표지 id 가 덱 사본·미리보기·썸네일에 남지 않음 4, itda-hyve-ios#24 발표자 보조(다음 장 미리보기·현재 시각·onState next) 25·미리보기 그림·표 번호 6·배치된 캡션만·장별 캐시 4, itda-markdown#95 두 화면 발표 32·끝 콜백 재진입 8·청중 덱 입력 7, itda-markdown#100 펜만 판서 28·발표 중 바꾸기(setPenOnly) 25(떼기 놓친 같은 id 의 새 누르기 회수 포함), itda-markdown#99 장 넘김 전환 101, itda-markdown#105 전환 중 판서 입력 173, itda-markdown#108 판서 받아 그리기 97(받는 경계·입력 예산·되풀이 입력·레이저 넘김 포함), itda-markdown#158 레이저 빛줄기 43(paintLaser·laserKeep 11·발표자와 청중 같은 모양 1·합쳐진 이벤트 2·받는 쪽 laserKeep·선 거짓 4·발표자 호버·끌기·클릭 4·안 쓸 때 끝 빛 숨김 21 — 누름·뗌·호버 가만·떠남·취소·blur·청중 레이저 없음 옅어짐)

func TestPresentInk(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		if os.Getenv("ITDA_MARKDOWN_STRICT") == "1" {
			t.Fatal("node 가 없어 실행 검사를 할 수 없다 — ITDA_MARKDOWN_STRICT=1(just test·CI)은 node 가 필요하다")
		}
		t.Skip("node 가 없어 실행 검사를 건너뜀")
	}
	dir := presentSources(t)
	runner, _ := filepath.Abs(filepath.Join("testdata", "present_ink.cjs"))
	out, err := exec.Command(node, runner, dir).CombinedOutput()
	if err != nil {
		t.Fatalf("실행 검사 실패: %v\n%s", err, out)
	}
	if !strings.HasSuffix(strings.TrimSpace(string(out)), fmt.Sprintf("PRESENT INK DONE cases=%d failed=0", presentInkCases)) {
		t.Fatalf("사례 %d 개를 모두 마치지 않았다\n%s", presentInkCases, out)
	}
}

// 집어 확대·돋보기(itda-markdown#161 — present.js 머리 주석 「집어 확대·돋보기」)를 가짜 DOM 위에서 node 로 돌린다(testdata/present_zoom.cjs):
// 두 손가락 집기의 배율·옮김·한도·놓을 때 되돌림 20, 확대 중 한 손가락·마우스는 옮기기(넘기지 않음)·터치 기본 동작 취소 14, 원래 크기로(장 넘김·단추·키) 13,
// Ctrl+휠·gesture·받지 않는 자리와 때·setZoom·발표 끝 24, 판서 도구가 켜진 채 집기(획이 남지 않음·좌표·손바닥·레이저 클릭) 13, 펜만 판서 5,
// 돋보기(켜고 끄기·자리·사본·집기로 지름) 28·펜만 판서의 손가락 3, 청중으로 가는 보기 상태(z·m)와 청중 화면의 따라가기 22·받는 쪽(view)의 범위 10,
// 리뷰 1회차 37: 펜 획 중 손바닥(덱 자리·좌표열 견줌) 2, 진행 중인 집기·옮기기·gesture 끝내기 10, 무대 밖 손가락 3, 휠·gesture 전파 5, 돋보기 자리 5,
// 미디어 없는 사본 5, 청중 돋보기 사본의 판서(늦게 붙음·떠 있는 동안)와 높이가 다른 화면 7.
// 리뷰 2회차 30: 단계 대상인 미디어의 자리표시자 4, 덱 안 단추 위 Ctrl+휠·단추 누르기 5, 그림에서 시작한 끌기 2, 끝까지 오므리기 4,
// 돋보기를 누른 채 원래 크기로·맞춤 바뀜 9, 판서 중의 0·Esc 6.
// 리뷰 3회차 41(진행 중인 입력이 있는 동안의 상태 바뀜 — 펜을 뗀 뒤 남은 손바닥 1 포함): 획 도중의 휠·Ctrl+휠·gesture(좌표열 견줌) 10, 지우개·돋보기를 누른 동안 3, 레이저를 누른 채
// 0·호스트 setZoom 7, 떠 있는 레이저 점과 확대·옮김·맞춤 바뀜 6, 원래 크기에서의 resetZoom 1, 돋보기·획을 누른 채 맞춤 바뀜 6, 옮기던·집던·그리던 중 화이트보드 7.
// 실기 확인 뒤(2026-12-02) 22: 돋보기 중 빠른 좌·우 밀기(문턱 경계·느린 이동·비스듬함·마우스·집기·청중 보기 상태) 13,
// 코드 복사 단추 누르기 9. 돋보기 자리(창 가운데 = 누른 자리)는 위 사례의 값을 바꿨다.
// 1회차 리뷰 수정 +5: 밀기 시간을 입력 시각(timeStamp)으로 — 처리 시각과 따로 준 4, 복사 단추 둘레를 걷어내고 다시 쓴 누르기(단추 탭·길게·Alt ×
// 도구 꺼짐·레이저·펜만 판서 3, 노트 단추 1, 빗나간 가장자리 대조 2, 검은 화면 1, 미공개 단계 단추 3) 10 — 9 를 바꿔 +1.
// 단순화(2회차 리뷰 P3) +5: 입력 시각 0 을 쓰기·음수 차·한쪽만 timeStamp 는 밀기 아님과 대조.
// 가짜 DOM 은 붙잡기 단계(위 → 대상) 뒤 거품 단계로 리스너를 부른다 — 호스트 요소가 거품을 멈추는 경우의 차례를 본다.
// 실제 터치(touch-action·기본 동작 취소)와 그리기는 미검증이다 — 호스트 앱의 실기 확인이 본다.
const presentZoomCases = 292

func TestPresentZoom(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		if os.Getenv("ITDA_MARKDOWN_STRICT") == "1" {
			t.Fatal("node 가 없어 실행 검사를 할 수 없다 — ITDA_MARKDOWN_STRICT=1(just test·CI)은 node 가 필요하다")
		}
		t.Skip("node 가 없어 실행 검사를 건너뜀")
	}
	dir := presentSources(t)
	runner, _ := filepath.Abs(filepath.Join("testdata", "present_zoom.cjs"))
	out, err := exec.Command(node, runner, dir).CombinedOutput()
	if err != nil {
		t.Fatalf("실행 검사 실패: %v\n%s", err, out)
	}
	if !strings.HasSuffix(strings.TrimSpace(string(out)), fmt.Sprintf("PRESENT ZOOM DONE cases=%d failed=0", presentZoomCases)) {
		t.Fatalf("사례 %d 개를 모두 마치지 않았다\n%s", presentZoomCases, out)
	}
}

// 집어 확대·돋보기의 CSS 글(가짜 DOM 은 CSS 를 그리지 않아 규칙 글을 본다): 무대는 touch-action: none 이고,
// 「원래 크기」 단추는 확대 중(pr-zoom-on)에만 보이며, 돋보기 창은 둥글게 자르고 누르기를 받지 않고, 창 안 덱도 아직 숨은 단계를 숨긴다.
func TestPresentZoomCSS(t *testing.T) {
	b, err := fs.ReadFile(FS, "present.css")
	if err != nil {
		t.Fatal(err)
	}
	css := string(b)
	for _, want := range []string{
		"#present .pr-stage { touch-action: none; }",
		"#present.pr-zoom-on:not(.pr-grid-on, .lb-on, .pr-black-on) .pr-zoom-reset { display: block; }",
		"#present.pr-zoom-on .pr-edge { display: none; }",
		".pr-loupe-deck [data-step].pr-pending { visibility: hidden; opacity: 0; }",
		".pr-loupe-deck li[data-step].pr-pending { visibility: inherit; opacity: 0.3; }",
		// 확대 중 덱의 링크·YouTube 블록·플레이어·틀은 누르기를 받지 않는다 — 창 붙잡기 단계에서 그것들을 먼저 받는 호스트 처리기가 누르기를 가져가지 않게(리뷰 1회차).
		// 선택자가 덱 안으로 한정돼 노트 칸의 링크는 그대로다
		"#present.pr-zoom-on .pr-deck :is(a, .yt-play, iframe) { pointer-events: none; }",
		// 돋보기 사본의 미디어 자리표시자는 원본이 숨은(hidden) 것이면 함께 숨는다 — 자리표시자의 display 가 UA 의 [hidden] 을 이기므로 다시 건다(리뷰 2회차)
		".pr-loupe-media[hidden] { display: none; }",
	} {
		if !strings.Contains(css, want) {
			t.Errorf("present.css 에 %q 가 없다", want)
		}
	}
	rule := func(sel string) string {
		i := strings.Index(css, "\n"+sel+" {")
		if i < 0 {
			t.Fatalf("present.css 에 %s 규칙이 없다", sel)
		}
		j := strings.Index(css[i:], "}")
		return css[i : i+j]
	}
	if r := rule(".pr-zoom-reset"); !strings.Contains(r, "display: none;") {
		t.Errorf(".pr-zoom-reset 은 기본으로 숨는다: %s", r)
	}
	for _, want := range []string{"overflow: hidden;", "border-radius: 50%;", "pointer-events: none;"} {
		if r := rule(".pr-loupe"); !strings.Contains(r, want) {
			t.Errorf(".pr-loupe 규칙에 %q 가 없다: %s", want, r)
		}
	}
}

// 터치 기기의 판서 막대 표적(itda-work/itda-hyve-ios#90 — 사용자 결정 2026-12-02): 마우스 올리기가 없는 화면(@media (hover: none))에서 판서 막대의
// 단추 표적은 가로·세로 44px 이상이다. 글·굵기 단추는 상자를 44px 로, 색 표본은 20px 그림 둘레 12px 여백을 가상 요소로 덮는다(20 + 12×2 = 44).
// 가짜 DOM 은 CSS 를 그리지 않아 규칙 글을 본다. 규칙은 미디어 묶음 안에만 있어야 한다 — 마우스 화면의 막대는 지금 크기 그대로다.
func TestPresentInkBarTouchTargetCSS(t *testing.T) {
	b, err := fs.ReadFile(FS, "present.css")
	if err != nil {
		t.Fatal(err)
	}
	css := string(b)
	const head = "@media (hover: none) {\n"
	i := strings.Index(css, head)
	if i < 0 {
		t.Fatal("present.css 에 @media (hover: none) 묶음이 없다")
	}
	j := strings.Index(css[i:], "\n}\n")
	if j < 0 {
		t.Fatal("@media (hover: none) 묶음이 닫히지 않는다")
	}
	block := css[i : i+j]
	for _, want := range []string{
		".pr-ink-bar button { height: 44px; min-width: 44px; }",
		".pr-ink-bar .pr-ink-w { width: 44px; }",
		".pr-ink-bar .pr-ink-sw { position: relative; min-width: 0; margin: 12px; }",
		".pr-ink-bar .pr-ink-sw::after { content: \"\"; position: absolute; inset: -12px; }",
	} {
		if !strings.Contains(block, want) {
			t.Errorf("@media (hover: none) 에 %q 가 없다:\n%s", want, block)
		}
	}
	// 색 표본 그림은 20px 그대로(마우스 화면 규칙) — 표적 = 20 + 여백 12 × 2 = 44
	if !strings.Contains(css, ".pr-ink-bar .pr-ink-sw { width: 20px; height: 20px;") {
		t.Error("색 표본 그림이 20px 가 아니다 — 여백 12px 와 더해 44px 가 되지 않는다")
	}
	if strings.Count(css, "inset: -12px;") != 1 || strings.Index(css, "inset: -12px;") < i {
		t.Error("색 표본의 넓힌 표적은 @media (hover: none) 안에만 있어야 한다")
	}
}

// 판서 막대의 자리(itda-work/itda-hyve-ios#90 리뷰 1회차): 무대(붙인 목차·노트 칸 사이) 위 가운데. 왼쪽·오른쪽을 무대 끝 12px 안에 걸고
// fit-content·margin auto 로 가운데 둔다 — left: 50% + translateX 면 줄바꿈 너비가 화면 절반이 되고 붙인 노트 칸 아래로 들어간다.
// 실제 배치(세로·가로, 칸 붙임)의 누르기는 itda-hyve-ios E2E(LoupeButtonE2ETests)가 elementFromPoint 로 본다. 여기서는 규칙 글을 본다.
// 터치(@media (hover: none))의 단추 행은 한 줄 + 가로 굴림이고(세로로 자라지 않는다 — 아래 조작과 겹치지 않게), 노트 표지 점이 보이는 동안
// 막대는 위 행 오른쪽 점 칸을 비운다(마우스 화면도). 규칙은 선택자로 찾고 공백을 하나로 접어 본다 — 서식만 바뀌어도 시험은 그대로다.
func TestPresentInkBarPlacementCSS(t *testing.T) {
	b, err := fs.ReadFile(FS, "present.css")
	if err != nil {
		t.Fatal(err)
	}
	css := strings.Join(strings.Fields(string(b)), " ")
	bar := cssRuleBody(t, css, ".pr-ink-bar")
	for _, want := range []string{"position: absolute;", "top: 12px;", "left: var(--ink-l);", "right: var(--ink-r);", "width: fit-content;",
		"max-width: calc(100% - var(--ink-l) - var(--ink-r));", "box-sizing: border-box;", "margin: 0 auto;", "flex-direction: column;"} {
		if !strings.Contains(bar, want) {
			t.Errorf(".pr-ink-bar 에 %q 가 없다: %s", want, bar)
		}
	}
	if strings.Contains(bar, "translateX") || strings.Contains(bar, "left: 50%") {
		t.Error("판서 막대를 left: 50% + translateX 로 두면 줄바꿈 너비가 화면 절반이 된다")
	}
	for sel, want := range map[string]string{
		"#present.pr-toc-on.pr-toc-dock .pr-ink-bar": "--ink-l: calc(var(--pr-toc-w, 22%) + 12px);",
		"#present.pr-notes-on.pr-dock .pr-ink-bar":   "--ink-r: calc(var(--pr-notes-w, 34%) + 12px);",
		"#present.pr-hint-on .pr-ink-bar":            "--ink-r: 46px;",
	} {
		if body := cssRuleBody(t, css, sel); !strings.Contains(body, want) {
			t.Errorf("%s 에 %q 가 없다: %s", sel, want, body)
		}
	}
	i := strings.Index(css, "@media (hover: none) {")
	if i < 0 {
		t.Fatal("present.css 에 @media (hover: none) 묶음이 없다")
	}
	row := cssRuleBody(t, css[i:], ".pr-ink-row")
	for _, want := range []string{"flex-wrap: nowrap;", "justify-content: flex-start;", "overflow-x: auto;", "touch-action: pan-x;"} {
		if !strings.Contains(row, want) {
			t.Errorf("터치 .pr-ink-row 에 %q 가 없다: %s", want, row)
		}
	}
	if body := cssRuleBody(t, css[i:], ".pr-ink-row > *"); !strings.Contains(body, "flex-shrink: 0;") {
		t.Errorf("터치 단추는 줄이지 않는다(flex-shrink: 0): %s", body)
	}
}

// cssRuleBody 는 공백을 접은 css 에서 선택자 sel 의 첫 규칙 몸통({ } 안)을 준다. 없거나 닫히지 않으면 시험을 끝낸다.
func cssRuleBody(t *testing.T, css, sel string) string {
	t.Helper()
	// 선택자 전체가 sel 인 규칙만 — 앞이 규칙 끝(})·주석 끝(*/)·묶음 시작({)이어야 한다(더 긴 선택자의 끝부분과 헷갈리지 않게)
	i, from := -1, 0
	for {
		k := strings.Index(css[from:], sel+" {")
		if k < 0 {
			break
		}
		k += from
		if pre := strings.TrimRight(css[:k], " "); pre == "" || strings.HasSuffix(pre, "}") || strings.HasSuffix(pre, "*/") || strings.HasSuffix(pre, "{") {
			i = k
			break
		}
		from = k + 1
	}
	if i < 0 {
		t.Fatalf("present.css 에 %q 규칙이 없다", sel)
	}
	i += len(sel) + 2
	j := strings.Index(css[i:], "}")
	if j < 0 {
		t.Fatalf("%q 규칙이 닫히지 않는다", sel)
	}
	return css[i : i+j]
}

// presentSources 는 node 실행 검사가 읽을 폴더다 — 보통은 web/ 그대로다. ITDA_MARKDOWN_TEST_OVERLAY 가 가리키는 overlay JSON 의 Replace 에
// present.js·ink.js·inkshape.js 가 있으면 셋을 임시 폴더에 바꿔 끼운 채 모아 그 폴더를 준다(뮤테이션 시험이 디스크의 원문 대신 바꿔 끼운
// 소스를 보게 — pagerSource 와 같은 약속).
func presentSources(t *testing.T) string {
	t.Helper()
	dir, _ := filepath.Abs(".")
	p := os.Getenv("ITDA_MARKDOWN_TEST_OVERLAY")
	if p == "" {
		return dir
	}
	b, err := os.ReadFile(p)
	if err != nil {
		t.Fatalf("ITDA_MARKDOWN_TEST_OVERLAY=%s 를 읽지 못함: %v", p, err)
	}
	var ov struct {
		Replace map[string]string `json:"Replace"`
	}
	if json.Unmarshal(b, &ov) != nil {
		t.Fatalf("ITDA_MARKDOWN_TEST_OVERLAY=%s 가 overlay JSON 이 아님", p)
	}
	tmp := t.TempDir()
	for _, name := range []string{"present.js", "ink.js", "inkshape.js", "ask.js"} {
		src := filepath.Join(dir, name)
		if r, ok := ov.Replace[src]; ok {
			src = r
		} else if r, ok := ov.Replace[name]; ok {
			src = r
		}
		c, err := os.ReadFile(src)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(tmp, name), c, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return tmp
}

// 발표·판서는 FS 에 들고, 특정 앱의 창 API·이름을 부르지 않는다 — 창 틀은 호스트 훅(window.ItdaPresentHost)으로만 만난다.
func TestPresentInkFS(t *testing.T) {
	bad := regexp.MustCompile(`window\.go\b|window\.runtime\b|(?i:hyve)|(?i:wails)`)
	for _, name := range []string{"present.js", "ink.js", "inkshape.js", "present.css"} {
		b, err := fs.ReadFile(FS, name)
		if err != nil {
			t.Fatalf("FS 에 %s 가 없다: %v", name, err)
		}
		if m := bad.FindString(string(b)); m != "" {
			t.Errorf("%s 에 %q — 창 틀은 호스트 훅으로만 만난다", name, m)
		}
	}
	src, _ := fs.ReadFile(FS, "present.js")
	if !strings.Contains(string(src), "window.ItdaPresent = {") {
		t.Error("present.js 의 전역이 window.ItdaPresent 가 아니다")
	}
}

// 장 넘김 전환(itda-markdown#99)의 CSS 글: present.js TRANSITIONS 의 값마다(none 밖) .t-* 들어오기·나가기 규칙이 있고, 방향이 있는 전환은
// 뒤로(pr-back) 규칙도 있다. 전환 keyframes 는 transform·opacity 만 움직이고(합성기 — clip-path·filter·크기·자리 속성 없음), 나가는 장의
// 움직임은 지연 포함 OUT_MS 안에 끝난다(그 뒤 pr-out 이 떨어져 장이 숨는다 — 끝나기 전에 숨으면 중간 모습에서 툭 사라진다).
// 가짜 DOM 은 CSS 를 그리지 않아 규칙 글을 본다. 실제 그리기(120Hz·저사양)는 미검증이다.
func TestPresentTransitionsCSS(t *testing.T) {
	cssB, err := fs.ReadFile(FS, "present.css")
	if err != nil {
		t.Fatal(err)
	}
	jsB, err := fs.ReadFile(FS, "present.js")
	if err != nil {
		t.Fatal(err)
	}
	css, js := string(cssB), string(jsB)
	m := regexp.MustCompile(`const TRANSITIONS = \[([^\]]*)\], OUT_MS = (\d+);`).FindStringSubmatch(js)
	if m == nil {
		t.Fatal("present.js 에 TRANSITIONS·OUT_MS 가 없다")
	}
	var names []string
	for q := range strings.SplitSeq(m[1], ",") {
		names = append(names, strings.Trim(strings.TrimSpace(q), `"`))
	}
	if strings.Join(names, "·") != "none·fade·slide·zoom·push·cover" {
		t.Errorf("TRANSITIONS %v — mdoc 스키마(slides.transition)와 같은 값·차례여야 한다", names)
	}
	var outMs float64
	fmt.Sscan(m[2], &outMs)
	if !strings.Contains(js, "}, OUT_MS));") {
		t.Error("나가는 장 정리 타이머가 OUT_MS 를 쓰지 않는다")
	}
	directional := map[string]bool{"slide": true, "zoom": true, "push": true}
	for _, n := range names[1:] {
		pre := ".t-" + n + " .pr-deck .page."
		if !strings.Contains(css, pre+"pr-in {") {
			t.Errorf("%s: 들어오는 장 규칙이 없다", n)
		}
		if directional[n] {
			for _, r := range []string{"pr-in.pr-back {", "pr-out {", "pr-out.pr-back {"} {
				if !strings.Contains(css, pre+r) {
					t.Errorf("%s: %s 규칙이 없다", n, r)
				}
			}
		}
	}
	// cover: 앞으로는 새 장이 덮고(옛 장 제자리), 뒤로는 옛 장을 위 층에 올려 걷어낸다
	for _, want := range []string{
		".t-cover .pr-deck .page.pr-in.pr-back { animation: none; }",
		".t-cover .pr-deck .page.pr-out.pr-back { z-index: 3; animation: pr-cover-out-back ",
		".t-push .pr-deck, .t-cover .pr-deck { overflow: hidden; }",
	} {
		if !strings.Contains(css, want) {
			t.Errorf("present.css 에 %q 가 없다", want)
		}
	}
	// 동작 줄이기(리뷰 1회차 [1]): 발표 중에 켜면 루트에 t-cover 등이 남는다 — 미디어 규칙이 움직임을 끄고 나가는 장을 곧바로 숨겨야
	// cover 뒤로(z-index 3)의 나가는 장이 OUT_MS 동안 새 장을 가리지 않는다. 이 숨김은 pr-out 의 visible 규칙(!important 아님)을 이긴다
	rm := regexp.MustCompile(`(?s)@media \(prefers-reduced-motion: reduce\) \{(.*?)\n\}`).FindStringSubmatch(css)
	if rm == nil {
		t.Fatal("present.css 에 여러 줄 prefers-reduced-motion 규칙이 없다")
	}
	for _, want := range []string{
		"#present *, #present .page { animation: none !important; transition: none !important; }",
		"#present .pr-deck .page.pr-out { visibility: hidden !important; }",
	} {
		if !strings.Contains(rm[1], want) {
			t.Errorf("동작 줄이기 규칙에 %q 가 없다", want)
		}
	}
	if regexp.MustCompile(`\.pr-out[^{]*\{[^}]*visibility: visible !important`).MatchString(css) {
		t.Error("나가는 장의 visible 이 !important 라 동작 줄이기 숨김을 이긴다")
	}
	// keyframes: transform·opacity 만
	kf := regexp.MustCompile(`@keyframes (pr-(?:fade|slide|zoom|push|cover)[\w-]*) \{(.*)\}\n`)
	prop := regexp.MustCompile(`([a-z-]+)\s*:`)
	seen := 0
	for _, k := range kf.FindAllStringSubmatch(css, -1) {
		seen++
		for _, p := range prop.FindAllStringSubmatch(k[2], -1) {
			if p[1] != "transform" && p[1] != "opacity" {
				t.Errorf("@keyframes %s 가 %s 를 움직인다 — transform·opacity 만", k[1], p[1])
			}
		}
	}
	if seen < 14 {
		t.Errorf("전환 keyframes %d 개만 찾았다", seen)
	}
	// 나가는 장의 움직임 길이(지연 포함) ≤ OUT_MS
	out := regexp.MustCompile(`\.t-(\w+) \.pr-deck \.page\.pr-out(?:\.pr-back)? \{[^}]*animation: [\w-]+ ([\d.]+)s[^;]*?(?: ([\d.]+)s)? both;`)
	outs := out.FindAllStringSubmatch(css, -1)
	if len(outs) < 5 { // fade·slide·zoom·push 의 pr-out, cover 의 pr-out.pr-back(뒤로 규칙은 animation-name 만 바꿔 길이를 물려받는다)
		t.Errorf("나가는 장 규칙 %d 개만 찾았다", len(outs))
	}
	for _, o := range outs {
		var d, delay float64
		fmt.Sscan(o[2], &d)
		if o[3] != "" {
			fmt.Sscan(o[3], &delay)
		}
		if (d+delay)*1000 > outMs {
			t.Errorf("%s 나가는 장 %gs+%gs 가 OUT_MS %gms 를 넘는다: %s", o[1], d, delay, outMs, o[0])
		}
	}
}

// 다음 장 미리보기의 카운터(present.js NEXT_COUNTERS — 1회차 리뷰 [1])는 base.css 에서 장을 넘어 이어지는 카운터와 짝이 맞는다: 쪽 상자 조상(.pages)의
// counter-reset 이름 모두가 NEXT_COUNTERS 에 있고, 이름마다 선택자가 base.css 의 `<선택자>::before { counter-increment: <이름> }` 선택자와 글자 그대로 같다.
// base.css 에 장을 넘는 카운터를 더하거나 증가 선택자를 바꾸면 여기서 실패한다 — present.js 상수도 함께 고친다.
func TestPresentCountersCSS(t *testing.T) {
	css, err := fs.ReadFile(FS, "base.css")
	if err != nil {
		t.Fatal(err)
	}
	js, err := fs.ReadFile(FS, "present.js")
	if err != nil {
		t.Fatal(err)
	}
	reset := regexp.MustCompile(`(?m)^\.pages \{ counter-reset: ([^;]+); \}`).FindSubmatch(css)
	if reset == nil {
		t.Fatal("base.css 에 .pages { counter-reset: … } 가 없다")
	}
	inc := map[string]string{}
	for _, m := range regexp.MustCompile(`(?m)^([^{}\n]+)::before \{[^}]*counter-increment: (\w+)`).FindAllSubmatch(css, -1) {
		inc[string(m[2])] = strings.TrimSpace(string(m[1]))
	}
	decl := regexp.MustCompile(`const NEXT_COUNTERS = \[(.*)\];`).FindSubmatch(js)
	if decl == nil {
		t.Fatal("present.js 에 NEXT_COUNTERS 가 없다")
	}
	got := map[string]string{}
	for _, m := range regexp.MustCompile(`\["(\w+)", "([^"]+)"\]`).FindAllSubmatch(decl[1], -1) {
		got[string(m[1])] = string(m[2])
	}
	names := strings.Fields(string(reset[1]))
	if len(got) != len(names) {
		t.Errorf("NEXT_COUNTERS %v 와 .pages 의 카운터 %v 의 수가 다르다", got, names)
	}
	for _, n := range names {
		if inc[n] == "" {
			t.Errorf("base.css 에 %s 의 증가 규칙이 없다", n)
		} else if got[n] != inc[n] {
			t.Errorf("카운터 %s: NEXT_COUNTERS 선택자 %q ≠ base.css 증가 선택자 %q", n, got[n], inc[n])
		}
	}
}

// 이어보기의 그림·표 번호: 쪽 상자(.page.page-flow)의 container-type 이 스타일을 가둬 .pages 의 카운터가 닿지 않으므로 본문이 같은 이름들을 다시 연다 —
// .pages 에 카운터를 더하고 여기를 잊으면 이어보기에서만 그 번호가 캡션마다 1 이 된다.
func TestFlowCountersCSS(t *testing.T) {
	css, err := os.ReadFile(askSource(t, "base.css"))
	if err != nil {
		t.Fatal(err)
	}
	names := func(selector string) string {
		m := regexp.MustCompile(`(?m)^` + regexp.QuoteMeta(selector) + ` \{(?:[^}]*;)? counter-reset: ([^;}]+);`).FindSubmatch(css)
		if m == nil {
			t.Fatalf("base.css 의 %s 에 counter-reset 이 없다", selector)
		}
		return string(m[1])
	}
	if pages, flow := names(".pages"), names(".page.page-flow > .page-body"); flow != pages {
		t.Errorf("이어보기 본문의 카운터 %q ≠ .pages 의 카운터 %q", flow, pages)
	}
}

// 겹침 층([data-pr-overlay] — present.js 머리 주석 「호스트 계약」)의 CSS: body.presenting 숨김에서 빠지고 #present(z-index 100) 위에 놓이며,
// 가림 클래스(pr-overlay-hidden — present.js syncOverlay) 동안 층과 그 자손이 모두 가려지고(display 는 바꾸지 않는다), #present 의 커서 숨김을 물려받지 않는다. 가짜 DOM 은 CSS 를 그리지 않아 규칙 글을 본다.
func TestPresentOverlayCSS(t *testing.T) {
	b, err := fs.ReadFile(FS, "present.css")
	if err != nil {
		t.Fatal(err)
	}
	css := string(b)
	for _, want := range []string{
		"body.presenting > :not(#present):not([data-pr-overlay]) { visibility: hidden !important; }",
		"body.presenting > [data-pr-overlay] { z-index: 101; }",
		"body.presenting.pr-overlay-hidden [data-pr-overlay], body.presenting.pr-overlay-hidden [data-pr-overlay] * { visibility: hidden !important; }",
		"#present.pr-idle [data-pr-overlay] { cursor: auto; }",
		"#present { position: fixed; inset: 0; z-index: 100;",
		// 청중 열기(present.js 「두 화면 발표」)는 커서 깨우기가 없어 늘 숨기고, 겹침 층은 되살린다
		"#present.pr-audience { cursor: none; }",
		"#present.pr-audience [data-pr-overlay] { cursor: auto; }",
		// 청중 열기의 덱 사본 입력 부품(섹션 묻기 단추·코드 복사 단추)은 마우스 올림·포커스로도 드러나지 않는다
		"#present .itda-section-ask, #present.pr-audience .pr-deck .itda-codecopy { display: none !important; }",
	} {
		if !strings.Contains(css, want) {
			t.Errorf("present.css 에 %q 가 없다", want)
		}
	}
	if strings.Contains(css, "body.presenting > :not(#present) {") {
		t.Error("present.css 의 발표 숨김이 겹침 층까지 가린다")
	}
}

// 가장자리 넘김의 표시(present.css .pr-edge)는 present.js 의 판정 폭(EDGE_FRAC·EDGE_MIN·EDGE_MAX — edgeAt)과 같은 폭이고, 판서 도구·검은 화면·
// 크게 보기·한눈에 보기에서는 없고, 커서를 숨긴 동안(pr-idle)은 커서도 숨는다. 실제 그리기는 호스트 앱의 시험이 본다.
func TestPresentEdgeCSS(t *testing.T) {
	js, _ := fs.ReadFile(FS, "present.js")
	css, _ := fs.ReadFile(FS, "present.css")
	m := regexp.MustCompile(`const EDGE_FRAC = ([0-9.]+), EDGE_MIN = (\d+), EDGE_MAX = (\d+);`).FindStringSubmatch(string(js))
	if m == nil {
		t.Fatal("present.js 에 EDGE_FRAC·EDGE_MIN·EDGE_MAX 상수가 없다")
	}
	var frac float64
	fmt.Sscan(m[1], &frac)
	want := fmt.Sprintf("width: clamp(%spx, %s%%, %spx)", m[2], strconv.FormatFloat(math.Round(frac*10000)/100, 'f', -1, 64), m[3])
	for _, w := range []string{
		want,
		".pr-edge-prev { left: 0; }",
		".pr-edge-next { right: 0; }",
		"#present.pr-idle .pr-edge { opacity: 0; cursor: none; }",
		"#present:is(.pr-ink-on, .pr-black-on, .lb-on, .pr-grid-on) .pr-edge { display: none; }",
		// 표시는 누르기를 받지 않는다 — 덱 위 층이라 받으면 띠 안의 코드 복사 단추·링크를 덮는다(실기 2026-12-02 — 탭 대상이 모두 .pr-edge).
		// 가짜 DOM 은 누른 자리로 대상을 정하지 않아 이 덮개를 실행 시험으로 잡지 못한다 — 규칙 글로 묶는다
		"justify-content: center;\n  pointer-events: none;",
		// 진해짐·화살표 커서는 present.js edgeHover 의 root 클래스로 한다
		"#present.pr-edge-at-prev:not(.pr-idle) .pr-edge-prev, #present.pr-edge-at-next:not(.pr-idle) .pr-edge-next { opacity: 0.4; }",
		"#present:is(.pr-edge-at-prev, .pr-edge-at-next):not(.pr-idle, .pr-ink-on, .pr-black-on, .lb-on, .pr-grid-on, .pr-zoom-on) .pr-stage\n  :not(.itda-codecopy, .itda-codecopy *, .itda-codedraft, .itda-codedraft *, .itda-codetitle, .itda-codetitle *) { cursor: default; }",
	} {
		if !strings.Contains(string(css), w) {
			t.Errorf("present.css 에 %q 가 없다", w)
		}
	}
	// .pr-edge 규칙 안에서 pointer-events 를 다시 켜거나, :hover 로 되돌리면(누르기를 받아야 :hover 가 선다) 덮개가 돌아온다
	for _, bad := range []string{".pr-edge:hover", "pr-edge-next { pointer-events", "pr-edge-prev { pointer-events", ".pr-edge { pointer-events: auto"} {
		if strings.Contains(string(css), bad) {
			t.Errorf("present.css 에 %q — 가장자리 표시가 누르기를 받으면 띠 안 단추를 덮는다", bad)
		}
	}
	if !strings.Contains(string(js), `root.addEventListener("mousemove", edgeHover);`) {
		t.Error("present.js 가 mousemove 에 edgeHover 를 걸지 않는다 — 가장자리 표시가 진해지지 않는다")
	}
}

// 노트·목차 닫기 단추(present.css .pr-close — itda-markdown#159)의 규칙 글: 좁은 칸에서 머리가 넘치지 않고 접히며(flex-wrap), 누르는 자리를 ::after 로
// 넓히고, 목차 머리의 왼쪽 몰기(margin-right: auto)는 고정 단추에만 걸린다(닫기 단추까지 걸리면 빈자리를 나눠 가져 단추가 가운데로 온다).
// 실제 너비에서 넘치지 않는지는 호스트 앱의 화면에서 본다(미검증).
func TestPresentPanelCloseCSS(t *testing.T) {
	b, _ := fs.ReadFile(FS, "present.css")
	css := string(b)
	for _, w := range []string{
		".pr-notes-head { display: flex; flex-wrap: wrap;",
		".pr-toc-head { flex: none; display: flex; flex-wrap: wrap;",
		".pr-close::after { content: \"\"; position: absolute; inset: -10px -8px; }",
		".pr-toc-head .pr-toc-dock-btn { margin-right: auto; }",
	} {
		if !strings.Contains(css, w) {
			t.Errorf("present.css 에 %q 가 없다", w)
		}
	}
	if strings.Contains(css, ".pr-toc-head button { margin-right: auto;") {
		t.Error("목차 머리의 모든 단추에 margin-right: auto 가 걸린다 — 닫기 단추가 머리 끝에 붙지 않는다")
	}
}

// 노트 표지 점(present.css .pr-note-hint — itda-markdown#126)의 규칙 글: 우상단 자리, 기존 노트 점과 같은 색(#4b86f5)·빛, 꺼지면 누르기를 받지 않고
// 켜지면(.on) 전환으로 나타나 숨쉬기 animation 이 돈다, 동작 줄이기 규칙(#present *)이 그 animation·transition 을 끈다, 커서 숨김(pr-idle)에서 점을
// 숨기는 규칙이 없다. 실제 그리기·움직임은 호스트 앱의 화면 시험이 본다(미검증).
func TestPresentNoteHintCSS(t *testing.T) {
	b, _ := fs.ReadFile(FS, "present.css")
	css := string(b)
	rule := func(sel string) string {
		i := strings.Index(css, "\n"+sel+" {")
		if i < 0 {
			t.Fatalf("present.css 에 %s 규칙이 없다", sel)
		}
		j := strings.Index(css[i:], "}")
		return css[i : i+j]
	}
	base, dot, on := rule(".pr-note-hint"), rule(".pr-note-hint::before"), rule(".pr-note-hint.on")
	for _, w := range []string{"position: absolute;", "top: 12px;", "right: 12px;", "opacity: 0;", "transform: scale(0.4);", "visibility: hidden;", "pointer-events: none;", "transition: opacity"} {
		if !strings.Contains(base, w) {
			t.Errorf(".pr-note-hint 에 %q 가 없다", w)
		}
	}
	for _, w := range []string{"width: 9px;", "height: 9px;", "background: #4b86f5;", "box-shadow: 0 0 6px 1px rgba(75, 134, 245"} {
		if !strings.Contains(dot, w) {
			t.Errorf(".pr-note-hint::before 에 %q 가 없다", w)
		}
	}
	for _, w := range []string{"opacity: 1;", "visibility: visible;", "pointer-events: auto;", "animation: pr-hint-breathe"} {
		if !strings.Contains(on, w) {
			t.Errorf(".pr-note-hint.on 에 %q 가 없다", w)
		}
	}
	// 검은 화면에서는 사라지기 전환 없이 곧바로 숨는다(덮개보다 위층이라 0.6초 동안 검은 화면 위에 남지 않게 — 리뷰 [3])
	if !strings.Contains(css, "\n#present.pr-black-on .pr-note-hint { transition: none; }") {
		t.Error("present.css 에 검은 화면의 표지 점 곧바로 숨기 규칙(#present.pr-black-on .pr-note-hint { transition: none; })이 없다")
	}
	if !strings.Contains(css, "@keyframes pr-hint-breathe {") {
		t.Error("present.css 에 숨쉬기 keyframes(pr-hint-breathe)가 없다")
	}
	if !regexp.MustCompile(`@media \(prefers-reduced-motion: reduce\) \{\s*#present \*, #present \.page \{ animation: none !important; transition: none !important; \}`).MatchString(css) {
		t.Error("동작 줄이기 규칙이 #present 안 animation·transition 을 모두 끄지 않는다 — 표지 점의 숨쉬기가 남는다")
	}
	if regexp.MustCompile(`(?m)^[^\n{/]*pr-idle[^\n{]*\.pr-note-hint[^\n{]*\{[^}]*(opacity: 0|display: none|visibility: hidden)`).MatchString(css) {
		t.Error("커서 숨김(pr-idle)에서 표지 점을 숨기는 규칙이 있다 — 점은 늘 보여야 한다")
	}
}
