package mdoc

import (
	"strings"
	"testing"
)

// 코드 블록 줄 흐리기(itda-hyve#1130, codedim.go): 펜스 낱말 dim= 를 블록 줄 수에 맞춰 정규화해 pre data-dim 으로 낸다.
// 강조 {…} 와 겹친 줄은 뺀다. 다른 속성의 따옴표 값 안은 낱말이 아니다. 언어·파일명 가르기는 그대로다.
func TestCodeDimRender(t *testing.T) {
	cases := []struct {
		name string
		src  string
		want []string
		not  []string
		warn string
	}{
		{name: "기본", src: "```bash dim=2-3\n$ ls\na\nb\n```\n",
			want: []string{`<pre data-line="1" data-dim="2-3"><code class="language-bash">`}},
		{name: "감싼 {}", src: "```bash dim={2,4}\na\nb\nc\nd\n```\n", want: []string{`data-dim="2,4"`}, not: []string{"data-hl"}},
		{name: "강조와 함께 — 겹친 줄은 강조가 이긴다", src: "```bash {1-2} dim=2-4\na\nb\nc\nd\n```\n",
			want: []string{`data-hl="1-2" data-dim="3-4">`}},
		{name: "모두 강조와 겹치면 속성 없음", src: "```bash {1-2} dim=1-2\na\nb\n```\n", want: []string{`data-hl="1-2">`}, not: []string{"data-dim"}},
		{name: "Deckset 지시어 강조와도 겹친 줄을 뺀다", src: "[.code-highlight: 1]\n\n```bash dim=1-2\na\nb\n```\n",
			want: []string{`data-hl="1" data-dim="2">`}},
		{name: "첫 낱말이면 언어 없음", src: "```dim=2\na\nb\n```\n", want: []string{`data-dim="2"><code>a`}},
		{name: "파일명과 함께", src: "```sh title=\"run.sh\" dim=2\na\nb\n```\n",
			want: []string{`data-title="run.sh" data-dim="2"><code class="language-sh">`}},
		{name: "따옴표 값 안은 낱말이 아니다", src: "```sh title=\"a dim=2\"\na\nb\n```\n",
			want: []string{`data-title="a dim=2">`}, not: []string{"data-dim"}},
		{name: "줄 수 밖은 버림", src: "```sh dim=2-9\na\nb\n```\n", want: []string{`data-dim="2"`}},
		{name: "앞 낱말이 이긴다", src: "```sh dim=1 dim=2\na\nb\n```\n", want: []string{`data-dim="1"`}},
		{name: "틀린 값은 경고", src: "```sh dim=2-,x\na\nb\n```\n", not: []string{"data-dim"}, warn: "줄 흐리기 2- x"},
		{name: "dim= 낱말 안의 {…} 는 강조가 아니라 틀린 흐리기 값", src: "```sh dim=1{2}\na\nb\n```\n", not: []string{"data-dim", "data-hl"}, warn: "줄 흐리기 1{2}"},
		{name: "dim= 뒤 공백을 둔 {…} 는 따로 강조", src: "```sh dim={1} {2}\na\nb\n```\n", want: []string{`data-hl="2" data-dim="1">`}},
		{name: "값 안 공백은 틀린 값", src: "```sh dim={1, 2}\na\nb\n```\n", not: []string{"data-dim", "data-hl"}, warn: "줄 흐리기"},
		{name: "빈 {} 도 조용히 없음", src: "```sh dim={}\na\nb\n```\n", not: []string{"data-dim"}},
		{name: "빈 값은 조용히 없음", src: "```sh dim=\na\nb\n```\n", not: []string{"data-dim"}},
		{name: "mydim= 은 낱말이 아니다", src: "```sh mydim=2\na\nb\n```\n", not: []string{"data-dim"}},
		{name: "mermaid 그림에는 없음", src: "```mermaid dim=1\ngraph TD\nA-->B\n```\n",
			want: []string{`<figure class="diagram"`}, not: []string{"data-dim"}},
	}
	for _, c := range cases {
		r := render(t, c.src)
		for _, w := range c.want {
			if !strings.Contains(r.HTML, w) {
				t.Errorf("%s: 출력에 %q 없음:\n%s", c.name, w, r.HTML)
			}
		}
		for _, n := range c.not {
			if strings.Contains(r.HTML, n) {
				t.Errorf("%s: 출력에 %q 있음:\n%s", c.name, n, r.HTML)
			}
		}
		found := false
		for _, w := range r.Warnings {
			if c.warn != "" && w.Code == WarnBadAttribute && strings.Contains(w.Message, c.warn) {
				found = true
			}
		}
		if c.warn != "" && !found {
			t.Errorf("%s: 경고 %q 없음: %+v", c.name, c.warn, r.Warnings)
		}
		if c.warn == "" && len(r.Warnings) > 0 {
			t.Errorf("%s: 뜻밖의 경고 %+v", c.name, r.Warnings)
		}
	}
}

// 흐리기는 코드 글자에 들어가지 않는다 — code 안 글자는 낱말 없는 같은 블록과 같다.
func TestCodeDimNotInCode(t *testing.T) {
	code := func(s string) string {
		h := render(t, s).HTML
		i := strings.Index(h, "<code")
		return h[i:]
	}
	if a, b := code("```bash dim=2\n$ ls\nout\n```\n"), code("```bash\n$ ls\nout\n```\n"); a != b {
		t.Fatalf("code 가 다르다:\n%s\n%s", a, b)
	}
}
