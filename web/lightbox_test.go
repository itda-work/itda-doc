package web

import (
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// 기본 크게 보기 부품(lightbox.js — itda-markdown#174, 원본은 데스크톱 itda-hyve 의 같은 이름 파일과 그 캡션 시험 24 사례)의 사례 수.
// testdata/lightbox.cjs: 원본 24 사례 그대로 + 크기 규칙(창 90%·원본/쪽 크기·root 상자)·닫힘(페이드 뒤 비움·다시 열기)·relayout·표(카드·껍데기·번호·3배 상한·
// 쪽 배율)·SVG(viewBox·카드 여백)·스크롤 막대 35 사례.
const (
	lightboxCases        = 59
	lightboxPresentCases = 41
)

func needNodeStrict(t *testing.T) string {
	t.Helper()
	node, err := exec.LookPath("node")
	if err != nil {
		if os.Getenv("ITDA_MARKDOWN_STRICT") == "1" {
			t.Fatal("node 가 없어 실행 검사를 할 수 없다 — ITDA_MARKDOWN_STRICT=1(just test·CI)은 node 가 필요하다")
		}
		t.Skip("node 가 없어 실행 검사를 건너뜀")
	}
	return node
}

func TestLightbox(t *testing.T) {
	node := needNodeStrict(t)
	runner, _ := filepath.Abs(filepath.Join("testdata", "lightbox.cjs"))
	out, err := exec.Command(node, runner, askSource(t, "lightbox.js")).CombinedOutput()
	if err != nil {
		t.Fatalf("실행 검사 실패: %v\n%s", err, out)
	}
	if !strings.HasSuffix(strings.TrimSpace(string(out)), fmt.Sprintf("R174 LIGHTBOX DONE cases=%d failed=0", lightboxCases)) {
		t.Fatalf("사례 %d 개를 모두 마치지 않았다\n%s", lightboxCases, out)
	}
}

// 실제 발표(present.js·ink.js·inkshape.js)와 함께 싣는다 — 그림·표 누르기 → 열림(onState lightbox 참), 열린 동안 누르기·탭 → 닫기만, 장 넘김 → 닫힘,
// 가장자리 넘김 띠가 먼저, 손가락 탭·레이저 탭의 길, 키, 펜만 판서의 손가락, 부품이 없는 화면(404).
func TestLightboxPresent(t *testing.T) {
	node := needNodeStrict(t)
	runner, _ := filepath.Abs(filepath.Join("testdata", "lightbox_present.cjs"))
	out, err := exec.Command(node, runner, presentSources(t), askSource(t, "lightbox.js")).CombinedOutput()
	if err != nil {
		t.Fatalf("실행 검사 실패: %v\n%s", err, out)
	}
	if !strings.HasSuffix(strings.TrimSpace(string(out)), fmt.Sprintf("R174 LIGHTBOX PRESENT DONE cases=%d failed=0", lightboxPresentCases)) {
		t.Fatalf("사례 %d 개를 모두 마치지 않았다\n%s", lightboxPresentCases, out)
	}
}

// lightbox.js 가 모듈 FS 에 들고 공유 화면·웹 뷰어가 share.js 앞에 싣는다. 공유 화면은 EXT_HEAD 앞이다(확장이 다시 실으면 그것이 이긴다).
// 모양은 창 틀 몫이라 웹 뷰어의 기본을 viewer.css 에 둔다(데스크톱 itda-hyve 는 자기 app.css).
func TestLightboxWiring(t *testing.T) {
	js, err := fs.ReadFile(FS, "lightbox.js")
	if err != nil {
		t.Fatalf("FS 에 lightbox.js 가 없다: %v", err)
	}
	s := string(js)
	for _, bad := range []string{"fetch(", "XMLHttpRequest", "sendBeacon", "innerHTML", "eval(", "new Function", "localStorage", "sessionStorage"} {
		if strings.Contains(s, bad) {
			t.Errorf("lightbox.js 에 %q", bad)
		}
	}
	if !strings.Contains(s, "window.ItdaLightbox = { create, SEL, FILL, TABLE_MAX };") {
		t.Error("lightbox.js 가 window.ItdaLightbox(create·SEL·FILL·TABLE_MAX)를 내지 않는다")
	}
	h, _ := fs.ReadFile(FS, "share.html")
	page := string(h)
	tag := `<script src="{{BASE}}/_/lightbox.js"></script>`
	lb, sh, ext := strings.Index(page, tag), strings.Index(page, `<script src="{{BASE}}/_/share.js"`), strings.Index(page, "\n{{EXT_HEAD}}")
	if lb < 0 || sh < 0 || ext < 0 || lb > sh || lb > ext {
		t.Errorf("share.html 이 lightbox.js 를 EXT_HEAD·share.js 앞에 싣지 않는다(lightbox %d, EXT_HEAD %d, share %d)", lb, ext, sh)
	}
	if strings.Count(page, "/_/lightbox.js") != 1 {
		t.Errorf("share.html 의 lightbox.js 는 한 번: %d", strings.Count(page, "/_/lightbox.js"))
	}
	v := readText(t, "viewer/index.html")
	vl, vs := strings.Index(v, `<script src="lightbox.js" defer></script>`), strings.Index(v, `<script src="share.js" defer></script>`)
	if vl < 0 || vs < 0 || vl > vs {
		t.Error("viewer/index.html 이 lightbox.js 를 share.js 앞에 싣지 않는다")
	}
	b, err := os.ReadFile(filepath.Join("..", "scripts", "build-web.sh"))
	if err != nil || !strings.Contains(string(b), "web/lightbox.js") {
		t.Error("scripts/build-web.sh 가 lightbox.js 를 뷰어 번들에 넣지 않는다")
	}
	sj := readText(t, "share.js")
	if strings.Contains(sj, "뷰어에는 없다") {
		t.Error("share.js 주석이 크게 보기 부품을 아직 「뷰어에는 없다」 로 적는다")
	}
	// 부품이 다는 표지(.lb·.lb-on·.lb-img·.lb-fig·.lb-cap·.lb-page·.lb-shell)와 share.js 의 닫기 단추(.lb-close)·present.js 의 zoomTarget 커서 규칙
	css := readText(t, "viewer/viewer.css")
	for _, want := range []string{
		".lb { position: absolute; inset: 0; z-index: 10;",
		"body > .lb { position: fixed; z-index: 45; outline: none; }",
		".lb-on > .lb { opacity: 1; visibility: visible;",
		".lb .lb-img { display: block;",
		".lb .lb-fig { display: flex;",
		".lb .lb-cap { box-sizing: border-box; margin-top: 10px;", // lightbox.js CAP_GAP 과 같다
		".lb.lb .lb-page.lb-page { position: relative;",
		".lb.lb .lb-page.lb-page .lb-shell {",
		".lb-close { position: fixed; z-index: 46;",
		"@media print { .lb-close, body > .lb { display: none !important; } }",
		".pr-deck .page.pr-cur .page-body :is(img, table, svg.chart-svg, svg.diagram-svg)",
	} {
		if !strings.Contains(css, want) {
			t.Errorf("viewer.css 에 %q 가 없다", want)
		}
	}
	if !strings.Contains(s, "CAP_GAP = 10") {
		t.Error("lightbox.js CAP_GAP 이 viewer.css .lb-cap margin-top(10px)과 다르다")
	}
	// 데스크톱 전용 규칙(미리보기 단추·Wails 끌기·데스크톱 앵커 예외)은 옮기지 않는다 — 주석의 이름은 괜찮다
	for _, bad := range []string{`[href^="#hyve-syntax:"]`, "--wails-draggable:", ".lb-btn {", ".lb-btn,"} {
		if strings.Contains(css, bad) {
			t.Errorf("viewer.css 에 데스크톱 전용 규칙 %q", bad)
		}
	}
}
