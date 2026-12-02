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
// 두 화면 발표(itda-doc#95 — onState·audience 열기·show 덮어쓰기)를, 펜만 판서(itda-doc#100 — penOnly 입력 나눔·inkHeld·발표 중 setPenOnly)를,
// 판서 입력의 터치 기본 동작 취소(itda-doc#157 — 펜·손가락 판서·도구·BLOCKED·쉬는 화면·cancelable·시작한 접촉만·같은 번호 재판정·
// 등록 옵션과 해제·취소한 레이저 누르기 뒤 별개 click 전달·클릭 억제를 그 누르기 자신의 접촉에 묶기 — 혼합 접촉과 대조군·
// 누르기 판정의 확정·클릭 억제 깃발의 주인·유한 좌표만 짝짓기)를,
// 판서 받아 그리기(itda-doc#108 — ink.js view 연산·멱등·reset·레이저, 청중 열기의 붙이기, 발표자·청중의 같은 경로)를
// 노트 표지 점(itda-doc#126 — 보이는 조건·장 넘김 따라가기·누르기·키보드·판서 펜과의 관계·청중·보드·stop)을,
// 노트·목차 닫기 단추(itda-doc#159 — 닫기·넘김/판서/머리 끌기로 새지 않음·포커스·다시 열기·청중·보드)를,
// 판서 꺼내기·되살리기(ink.js dump·load — 왕복·깨진 입력·판 불일치·상한·발표 중 되살리기·미리보기·중계 reset)를
// 가짜 DOM 위에서 node 로 돌린다(testdata/present_ink.cjs). 겹침 층의 CSS 는 TestPresentOverlayCSS 가, 실제 창 안 동작은 호스트 앱의 시험이 본다.
const presentInkCases = 892 // itda-doc#159 노트·목차 닫기 단추 29, itda-doc#157 판서 입력의 터치 기본 동작 취소 88(등록 옵션·같은 번호 재사용·레이저 클릭 억제 범위·혼합 접촉과 접촉 짝짓기 16·판정 확정과 깃발 주인·유한 좌표 30 포함), 판서 꺼내기·되살리기 37(중계 5 포함)·바뀜 알림(watch) 9,itda-hyve#1084 용어사전 밑줄의 단추 의미가 일반·청중 덱 사본·미리보기·썸네일·보드 사본에 남지 않음 9, itda-doc#126 노트 표지 점 50(포커스 받지 않기·숨을 때 포커스 풀기·레이저 커서 포함), 누르기 규칙(가장자리 넘김·분할·배경 그림 크게 보기) 32, itda-hyve#979 표지 id 가 덱 사본·미리보기·썸네일·보드 사본에 남지 않음 5, itda-hyve-ios#24 발표자 보조(다음 장 미리보기·현재 시각·onState next) 26·미리보기 그림·표 번호 6·배치된 캡션만·장별 캐시 4, itda-doc#95 두 화면 발표 32·끝 콜백 재진입 8·청중 덱 입력 7, itda-doc#100 펜만 판서 28·발표 중 바꾸기(setPenOnly) 26(떼기 놓친 같은 id 의 새 누르기 회수 포함), itda-doc#99 장 넘김 전환 101, itda-doc#105 전환 중 판서 입력 173, itda-doc#108 판서 받아 그리기 97(받는 경계·입력 예산·되풀이 입력·레이저 넘김 포함), itda-doc#158 레이저 빛줄기 43(paintLaser·laserKeep 11·발표자와 청중 같은 모양 1·합쳐진 이벤트 2·받는 쪽 laserKeep·선 거짓 4·발표자 호버·끌기·클릭 4·안 쓸 때 끝 빛 숨김 21 — 누름·뗌·호버 가만·떠남·취소·blur·청중 레이저 없음 옅어짐)

func TestPresentInk(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		if os.Getenv("ITDA_DOC_STRICT") == "1" {
			t.Fatal("node 가 없어 실행 검사를 할 수 없다 — ITDA_DOC_STRICT=1(just test·CI)은 node 가 필요하다")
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

// presentSources 는 node 실행 검사가 읽을 폴더다 — 보통은 web/ 그대로다. ITDA_DOC_TEST_OVERLAY 가 가리키는 overlay JSON 의 Replace 에
// present.js·ink.js·inkshape.js 가 있으면 셋을 임시 폴더에 바꿔 끼운 채 모아 그 폴더를 준다(뮤테이션 시험이 디스크의 원문 대신 바꿔 끼운
// 소스를 보게 — pagerSource 와 같은 약속).
func presentSources(t *testing.T) string {
	t.Helper()
	dir, _ := filepath.Abs(".")
	p := os.Getenv("ITDA_DOC_TEST_OVERLAY")
	if p == "" {
		return dir
	}
	b, err := os.ReadFile(p)
	if err != nil {
		t.Fatalf("ITDA_DOC_TEST_OVERLAY=%s 를 읽지 못함: %v", p, err)
	}
	var ov struct {
		Replace map[string]string `json:"Replace"`
	}
	if json.Unmarshal(b, &ov) != nil {
		t.Fatalf("ITDA_DOC_TEST_OVERLAY=%s 가 overlay JSON 이 아님", p)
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

// 장 넘김 전환(itda-doc#99)의 CSS 글: present.js TRANSITIONS 의 값마다(none 밖) .t-* 들어오기·나가기 규칙이 있고, 방향이 있는 전환은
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
	} {
		if !strings.Contains(string(css), w) {
			t.Errorf("present.css 에 %q 가 없다", w)
		}
	}
}

// 노트·목차 닫기 단추(present.css .pr-close — itda-doc#159)의 규칙 글: 좁은 칸에서 머리가 넘치지 않고 접히며(flex-wrap), 누르는 자리를 ::after 로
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

// 노트 표지 점(present.css .pr-note-hint — itda-doc#126)의 규칙 글: 우상단 자리, 기존 노트 점과 같은 색(#4b86f5)·빛, 꺼지면 누르기를 받지 않고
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
