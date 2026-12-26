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

// 기본 코드 줄 감싸기(codelines.js — itda-markdown#172, 원본은 데스크톱 itda-hyve#435 의 같은 이름 파일과 그 시험 97 사례)의 사례 수(testdata/code_lines.cjs).
// 원본 97 사례에서 쪽 나눔 흉내 2 를 실제 splitPre 3 으로 바꾸고(+1), diffKinds·isDiff 내보냄 1, 깨지는 입력(번호 끈 문서의 2줄 블록에 dim=2 만 —
// 번호 없이 2번째 줄만 흐림·textContent 불변) 6, share.js 길(pick·감싸기 줄 찾기·차례·번호 끔·번호 켬 쪽 나눔) 10 을 더했다.
// TODO·FIXME 표지(itda-hyve#1171 — markTags) 22 는 원본 시험에서 옮겼다(쪽 나눔 흉내는 실제 splitPre 로). 글자 강조(itda-hyve#1173 — markText) 24 는
// 언어 없는 블록·토큰 교차·여러 값·긴 것 우선·겹침 없음·대소문자·틀린 JSON·빈 값·200자·16개·같은 값·없는 값·raw-source·글자 불변·멱등과
// 번호·줄 강조·흐리기·줄을 넘는 값·console 프롬프트·codetag·diff 표지와 함께, 실제 splitPre 조각을 본다.
// 표지 × 글자 강조 멱등(itda-hyve#1173 리뷰 1회차 [2]) 8 은 비대상 낱말 일부·원래 표지를 mark 한 블록의 두 번째 wrap(번호 끔·켬)과 쪽 나눔 조각 다시 wrap 을 본다.
const codeLinesCases = 169

func TestCodeLines(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		if os.Getenv("ITDA_MARKDOWN_STRICT") == "1" {
			t.Fatal("node 가 없어 실행 검사를 할 수 없다 — ITDA_MARKDOWN_STRICT=1(just test·CI)은 node 가 필요하다")
		}
		t.Skip("node 가 없어 실행 검사를 건너뜀")
	}
	// 쪽 나눔 조각은 pager.js 의 실제 splitPre 로 만든다 — 함수를 떼어 넘긴다(codecopy_test.go 와 같은 자르기, 변이 시험의 overlay 도 따른다)
	pb, err := os.ReadFile(askSource(t, "pager.js"))
	if err != nil {
		t.Fatal(err)
	}
	src := string(pb)
	a := strings.Index(src, "  function splitPre(")
	z := strings.Index(src[max(a, 0):], "\n  // ---- 문단")
	if a < 0 || z < 0 {
		t.Fatal("pager.js 에서 splitPre 를 찾지 못함")
	}
	part := filepath.Join(t.TempDir(), "split.js")
	if err := os.WriteFile(part, []byte(src[a:a+z]), 0o600); err != nil {
		t.Fatal(err)
	}
	runner, _ := filepath.Abs(filepath.Join("testdata", "code_lines.cjs"))
	out, err := exec.Command(node, runner, askSource(t, "codelines.js"), part, askSource(t, "share.js")).CombinedOutput()
	if err != nil {
		t.Fatalf("실행 검사 실패: %v\n%s", err, out)
	}
	if !strings.HasSuffix(strings.TrimSpace(string(out)), fmt.Sprintf("R172 CODELINES DONE cases=%d failed=0", codeLinesCases)) {
		t.Fatalf("사례 %d 개를 모두 마치지 않았다\n%s", codeLinesCases, out)
	}
}

// codelines.js 가 모듈 FS 에 들고 공유 화면·웹 뷰어가 share.js 앞에 싣는다. 선택 제외 모양(diff 표지 .dm·console 프롬프트 .hl-gp)은
// 창 틀 몫이라 웹 뷰어의 기본을 viewer.css 에 둔다(데스크톱 itda-hyve 는 자기 app.css).
func TestCodeLinesWiring(t *testing.T) {
	js, err := fs.ReadFile(FS, "codelines.js")
	if err != nil {
		t.Fatalf("FS 에 codelines.js 가 없다: %v", err)
	}
	s := string(js)
	for _, bad := range []string{"fetch(", "XMLHttpRequest", "sendBeacon", "setAttribute(\"style\"", ".style.", "innerHTML", "eval(", "new Function", "localStorage", "sessionStorage"} {
		if strings.Contains(s, bad) {
			t.Errorf("codelines.js 에 %q", bad)
		}
	}
	if !strings.Contains(s, "root.ItdaCodeLines = { wrap, diffKinds, isDiff };") {
		t.Error("codelines.js 가 window.ItdaCodeLines(wrap·diffKinds·isDiff)를 내지 않는다")
	}
	h, _ := fs.ReadFile(FS, "share.html")
	page := string(h)
	cl, sh := strings.Index(page, `<script src="{{BASE}}/_/codelines.js"></script>`), strings.Index(page, `<script src="{{BASE}}/_/share.js"`)
	if cl < 0 || sh < 0 || cl > sh {
		t.Error("share.html 이 codelines.js 를 share.js 앞에 싣지 않는다")
	}
	if strings.Contains(page, "tablecopy.js·codelines.js") {
		t.Error("share.html 머리 주석이 codelines.js 를 아직 호스트 몫으로 적는다")
	}
	v := readText(t, "viewer/index.html")
	vl, vs := strings.Index(v, `<script src="codelines.js" defer></script>`), strings.Index(v, `<script src="share.js" defer></script>`)
	if vl < 0 || vs < 0 || vl > vs {
		t.Error("viewer/index.html 이 codelines.js 를 share.js 앞에 싣지 않는다")
	}
	b, err := os.ReadFile(filepath.Join("..", "scripts", "build-web.sh"))
	if err != nil || !strings.Contains(string(b), "web/codelines.js") {
		t.Error("scripts/build-web.sh 가 codelines.js 를 뷰어 번들에 넣지 않는다")
	}
	css := readText(t, "viewer/viewer.css")
	for _, want := range []string{
		"pre.has-dm .dm { -webkit-user-select: none; user-select: none; }",
		"pre code.language-console .hl-gp, pre code.language-shell-session .hl-gp { -webkit-user-select: none; user-select: none; }",
	} {
		if !strings.Contains(css, want) {
			t.Errorf("viewer.css 에 %q 가 없다", want)
		}
	}
	// 줄 번호·강조·흐리기·단의 모양은 문서 CSS(base.css) 몫이다 — 감싸기가 다는 표지와 이름이 맞는지 묶는다
	base := readText(t, "base.css")
	for _, want := range []string{"pre.has-ln .ln::before { content: attr(data-n);", "pre.has-hl .ln.hl {", "pre.has-dim .ln.dim { opacity: var(--code-dim-opacity); }", "pre.has-cols[data-cols] > code {",
		"pre .codetag-todo {", "pre .codetag-fixme {", "pre .codemark {"} {
		if !strings.Contains(base, want) {
			t.Errorf("base.css 에 %q 가 없다 — codelines.js 의 표지 이름과 맞춘다", want)
		}
	}
}
