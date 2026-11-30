package mdoc

import (
	"errors"
	"strings"
	"testing"
	"unicode/utf16"
)

// wbKindAt 은 조각 spans 에서 UTF-16 글자 자리 i 의 종류다(조각 밖이면 "").
func wbKindAt(spans []WbSpan, i int) string {
	at := 0
	for _, s := range spans {
		if i < at+s.N {
			return s.K
		}
		at += s.N
	}
	return ""
}

// wbKindOf 는 원문 src 에서 글 sub 가 처음 나오는 자리의 종류다(UTF-16 자리로 바꿔 본다).
func wbKindOf(t *testing.T, src string, spans []WbSpan, sub string) string {
	t.Helper()
	b := strings.Index(src, sub)
	if b < 0 {
		t.Fatalf("%q 에 %q 가 없다", src, sub)
	}
	return wbKindAt(spans, len(utf16.Encode([]rune(src[:b]))))
}

func wbSum(spans []WbSpan) int {
	n := 0
	for _, s := range spans {
		n += s.N
	}
	return n
}

// 화이트보드 글상자 칠하기(itda-hyve#1122): code 는 chroma 토큰 종류(hl-*), md 는 md-* 와 펜스 안 hl-*, 조각 길이는 UTF-16, 상한·kind 오류.
func TestWbFormatCode(t *testing.T) {
	src := "func main() {\n\t// 주석 😀\n\treturn \"글\"\n}\n"
	r, err := WbFormat("code", "go", src)
	if err != nil {
		t.Fatal(err)
	}
	if r.Lang != "go" {
		t.Errorf("Lang = %q", r.Lang)
	}
	if k := wbKindOf(t, src, r.Spans, "func"); k != "hl-kd" && !strings.HasPrefix(k, "hl-k") {
		t.Errorf("func 의 종류 = %q", k)
	}
	if k := wbKindOf(t, src, r.Spans, "// 주석"); !strings.HasPrefix(k, "hl-c") {
		t.Errorf("주석 종류 = %q", k)
	}
	if k := wbKindOf(t, src, r.Spans, "\"글\""); !strings.HasPrefix(k, "hl-s") {
		t.Errorf("문자열 종류 = %q", k)
	}
	if n := len(utf16.Encode([]rune(src))); wbSum(r.Spans) > n {
		t.Errorf("조각 길이 합 %d 가 원문 UTF-16 길이 %d 를 넘는다", wbSum(r.Spans), n)
	}
	for _, s := range r.Spans {
		if s.N < 1 {
			t.Errorf("빈 조각 %+v", s)
		}
	}
	// 언어 추정 — lang 이 비면 lexers.Analyse
	py := "#!/usr/bin/env python\nimport os\ndef f(x):\n    return x\n"
	r2, err := WbFormat("code", "", py)
	if err != nil || r2.Lang == "" || len(r2.Spans) == 0 {
		t.Errorf("추정 실패: %+v %v", r2, err)
	}
	// 모르는 언어는 칠하지 않는다
	r3, err := WbFormat("code", "no-such-lang", "a b c")
	if err != nil || len(r3.Spans) != 0 || r3.Lang != "" {
		t.Errorf("모르는 언어: %+v %v", r3, err)
	}
}

func TestWbFormatMarkdown(t *testing.T) {
	src := "# 제목\n\n본문 **굵게** 와 *기울임* 과 `code` 와 [링크](https://x.y)\n\n> 인용\n\n- 항목\n\n```go\nvar a = 1\n```\n"
	r, err := WbFormat("md", "", src)
	if err != nil {
		t.Fatal(err)
	}
	for sub, want := range map[string]string{"제목": "md-h1", "# ": "md-mark", "굵게": "md-b", "**굵게": "md-mark", "기울임": "md-i", "code": "md-code",
		"링크": "md-link", "인용": "md-quote", "- ": "md-li", "```go": "md-mark", "본문": ""} {
		if k := wbKindOf(t, src, r.Spans, sub); k != want {
			t.Errorf("%q 의 종류 = %q, 바란 것 %q", sub, k, want)
		}
	}
	if k := wbKindOf(t, src, r.Spans, "var"); !strings.HasPrefix(k, "hl-k") {
		t.Errorf("펜스 안 var 종류 = %q", k)
	}
	if k := wbKindAt(r.Spans, len(utf16.Encode([]rune(src)))-2); k != "md-mark" {
		t.Errorf("닫는 펜스 종류 = %q", k)
	}
	if wbSum(r.Spans) > len(utf16.Encode([]rune(src))) {
		t.Error("조각 길이 합이 원문을 넘는다")
	}
}

func TestWbFormatLimits(t *testing.T) {
	if _, err := WbFormat("code", "go", strings.Repeat("x", WbFormatMaxBytes+1)); !errors.Is(err, ErrWbFormatTooLarge) {
		t.Errorf("상한 넘는 원문: %v", err)
	}
	if _, err := WbFormat("code", "go", strings.Repeat("x", WbFormatMaxBytes)); err != nil {
		t.Errorf("상한 안 원문: %v", err)
	}
	if _, err := WbFormat("rich", "", "a"); !errors.Is(err, ErrWbFormatKind) {
		t.Errorf("모르는 kind: %v", err)
	}
	if r, err := WbFormat("md", strings.Repeat("g", 65), "# a"); err != nil || len(r.Spans) == 0 {
		t.Errorf("긴 lang 은 없는 것으로: %+v %v", r, err)
	}
	// 같은 입력은 같은 출력
	a, _ := WbFormat("md", "", "# a\n**b**")
	b, _ := WbFormat("md", "", "# a\n**b**")
	if len(a.Spans) != len(b.Spans) {
		t.Error("같은 입력의 출력이 다르다")
	}
}
