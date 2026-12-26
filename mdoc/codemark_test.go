package mdoc

import (
	"strings"
	"testing"
)

// 코드 블록 글자 강조(itda-hyve#1173, codemark.go): 펜스 낱말 mark="…" 를 pre data-mark(JSON 문자열 배열)로 낸다. 따옴표 규칙은 title= 과 같고,
// 여러 번 쓸 수 있으며(차례 유지·같은 값 한 번), 빈 값·상한·블록에 없는 값은 경고한다. 다른 펜스 낱말(언어·파일명·{…}·dim=·src=·cols=·
// nonumber)의 가르기 결과는 mark= 가 있어도 그대로다.
func TestCodeMarkRender(t *testing.T) {
	long := strings.Repeat("가", maxCodeMarkLen+1)
	ok200 := strings.Repeat("나", maxCodeMarkLen)
	many := ""
	body := ""
	for i := range maxCodeMarks + 2 {
		v := string(rune('a' + i))
		many += " mark=" + v
		body += v
	}
	cases := []struct {
		name string
		src  string
		want []string
		not  []string
		warn []string // 경고 코드(차례대로)
	}{
		{name: "기본", src: "```bash mark=\"tracker-5c8686c7b6-vcqvd\"\nkubectl logs tracker-5c8686c7b6-vcqvd\n```\n",
			want: []string{`<pre data-line="1" data-mark="[&quot;tracker-5c8686c7b6-vcqvd&quot;]"><code class="language-bash">`}},
		{name: "작은따옴표·따옴표 없는 값·여러 값 차례", src: "```log mark='ERROR' mark=timeout mark=\"a b\"\nERROR timeout a b\n```\n",
			want: []string{`data-mark="[&quot;ERROR&quot;,&quot;timeout&quot;,&quot;a b&quot;]"`}},
		{name: "같은 값은 한 번", src: "```text mark=x mark=\"x\" mark=y\nx y\n```\n", want: []string{`data-mark="[&quot;x&quot;,&quot;y&quot;]"`}},
		{name: "이스케이프 — 따옴표·<·& 와 JSON 역슬래시", src: "```html mark='<a href=\"x\">' mark=\"a\\b&c\"\n<a href=\"x\"> a\\b&c\n```\n",
			want: []string{`data-mark="[&quot;&lt;a href=\&quot;x\&quot;&gt;&quot;,&quot;a\\b&amp;c&quot;]"`}},
		{name: "언어 없는 블록", src: "```mark=pod-1\npod-1 Running\n```\n", want: []string{`data-mark="[&quot;pod-1&quot;]"><code>pod-1`}},
		{name: "강조 없는 언어", src: "```nosuchlang mark=q\nq\n```\n", want: []string{`data-mark="[&quot;q&quot;]"><code class="language-nosuchlang">q`}},
		{name: "빈 값은 경고하고 버림", src: "```text mark=\"\" mark=\nx\n```\n", not: []string{"data-mark"}, warn: []string{WarnCodeMarkEmpty}},
		{name: "닫히지 않은 따옴표는 빈 값", src: "```text mark=\"x\nx\n```\n", not: []string{"data-mark"}, warn: []string{WarnCodeMarkEmpty}},
		{name: "200글자는 받고 넘으면 버림", src: "```text mark=\"" + ok200 + "\" mark=\"" + long + "\"\n" + ok200 + long + "\n```\n",
			want: []string{`data-mark="[&quot;` + ok200 + `&quot;]"`}, warn: []string{WarnCodeMarkTooLong}},
		{name: "16개 상한", src: "```text" + many + "\n" + body + "\n```\n", want: []string{`&quot;p&quot;]"`}, not: []string{`&quot;q&quot;`, `&quot;r&quot;`},
			warn: []string{WarnCodeMarkTooMany}},
		{name: "블록에 없는 값은 경고하고 그래도 낸다(대소문자 구분)", src: "```text mark=Error\nerror\n```\n",
			want: []string{`data-mark="[&quot;Error&quot;]"`}, warn: []string{WarnCodeMarkMissing}},
		{name: "mermaid 그림에는 없음", src: "```mermaid mark=A\ngraph TD\nA-->B\n```\n",
			want: []string{`<figure class="diagram"`}, not: []string{"data-mark"}, warn: []string{WarnCodeMarkIgnored}},
		{name: "math 수식에는 없음", src: "```math mark=x\nx^2\n```\n", not: []string{"data-mark"}, warn: []string{WarnCodeMarkIgnored}},
		{name: "mydmark= 은 낱말이 아니다", src: "```text mymark=x\nx\n```\n", not: []string{"data-mark"}},
		{name: "따옴표 값 안은 낱말이 아니다", src: "```text title=\"a mark=b\"\nb\n```\n", want: []string{`data-title="a mark=b">`}, not: []string{"data-mark"}},

		// 다른 펜스 낱말과 함께 — 각자 값 그대로
		{name: "× 줄 강조 — mark 값 안 {…} 는 강조가 아니다", src: "```go mark=\"f{1}\" {2}\nf{1}\nx\n```\n",
			want: []string{`data-hl="2" data-mark="[&quot;f{1}&quot;]"><code class="language-go">`}},
		{name: "× 줄 강조 — 따옴표 없는 값 안 {…}", src: "```go mark=a{1} {2}\na{1}\nx\n```\n", want: []string{`data-hl="2" data-mark="[&quot;a{1}&quot;]">`}},
		{name: "× 흐리기", src: "```bash dim=2 mark=\"$ ls\"\n$ ls\nout\n```\n", want: []string{`data-dim="2" data-mark="[&quot;$ ls&quot;]"><code class="language-bash">`}},
		{name: "× title= (앞뒤)", src: "```sh title=\"run.sh\" mark=echo\necho\n```\n", want: []string{`data-title="run.sh" data-mark="[&quot;echo&quot;]"><code class="language-sh">`}},
		{name: "× title= 가 mark 뒤", src: "```sh mark=echo title=run.sh\necho\n```\n", want: []string{`data-title="run.sh" data-mark="[&quot;echo&quot;]">`}},
		{name: "× mark 값 안의 title= 은 파일명이 아니다", src: "```html mark='<a title=\"x\">'\n<a title=\"x\">\n```\n",
			want: []string{`<pre data-line="1" data-mark="[&quot;&lt;a title=\&quot;x\&quot;&gt;&quot;]"><code class="language-html">`}, not: []string{"data-title"}},
		{name: "× mark 값 안 title= 뒤에 진짜 title=", src: "```html mark='<a title=\"x\">' title=\"a.html\"\n<a title=\"x\">\n```\n",
			want: []string{`data-title="a.html" data-mark=`}},
		{name: "× 줄임 언어:파일명", src: "```yaml:a.yml mark=port\nport: 1\n```\n", want: []string{`data-title="a.yml" data-mark="[&quot;port&quot;]"><code class="language-yaml">`}},
		{name: "× 첫 낱말이 mark= 면 언어 없음·파일명 짐작", src: "```mark=x title=a.py\nx = 1\n```\n", want: []string{`data-title="a.py" data-mark="[&quot;x&quot;]"><code class="language-py`}},
		{name: "× 콜론 든 mark 값을 줄임 파일명으로 읽지 않는다", src: "```mark=a:b\na:b\n```\n", want: []string{`<pre data-line="1" data-mark="[&quot;a:b&quot;]"><code>`}, not: []string{"data-title"}},
		{name: "× cols·nonumber", src: "```text cols=2 nonumber mark=b\na\nb\n```\n", want: []string{`data-cols="2" data-ln="off" data-mark="[&quot;b&quot;]">`}},
		{name: "× nonumber 가 mark 값 안이면 낱말이 아니다", src: "```text mark=\"nonumber cols=2\"\nnonumber cols=2\n```\n", not: []string{"data-ln", "data-cols"},
			want: []string{`data-mark="[&quot;nonumber cols=2&quot;]"`}},
		{name: "× dim= 이 mark 값 안이면 낱말이 아니다", src: "```text mark=\"dim=2\"\ndim=2\nx\n```\n", not: []string{"data-dim"}, want: []string{`data-mark="[&quot;dim=2&quot;]"`}},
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
		var got []string
		for _, w := range r.Warnings {
			got = append(got, w.Code)
			if w.Line != 1 {
				t.Errorf("%s: 경고 줄 %d(펜스 줄 1 이어야): %+v", c.name, w.Line, w)
			}
		}
		if strings.Join(got, ",") != strings.Join(c.warn, ",") {
			t.Errorf("%s: 경고 %v, 바람 %v: %+v", c.name, got, c.warn, r.Warnings)
		}
	}
}

// 기존 펜스 가르기와 충돌 없음: mark= 낱말을 지운 info 와 parseCodeInfo 결과(언어·파일명·줄 강조·흐리기·src·nonumber)가 같다.
func TestCodeMarkParseUnchanged(t *testing.T) {
	cases := []struct{ with, without string }{
		{`go {1,3} mark="x"`, `go {1,3}`},
		{`go mark="{2}" {1}`, `go {1}`},
		{`bash mark=a dim=2-3`, `bash dim=2-3`},
		{`bash dim={2} mark='b c'`, `bash dim={2}`},
		{`yaml title="a b.yml" mark=port`, `yaml title="a b.yml"`},
		{`mark=x title=c.yml`, `title=c.yml`},
		{`yaml:c.yml mark=x`, `yaml:c.yml`},
		{`ps1 src="./a.ps1" mark="Get-Item"`, `ps1 src="./a.ps1"`},
		{`mark="x" src=./a.py`, `src=./a.py`},
		{`text cols=3 nonumber mark=q`, `text cols=3 nonumber`},
		{`python fit scale=0.8 mark=q`, `python fit scale=0.8`},
		// 리뷰 1회차 [1]: mark 값 안의 짝 없는 따옴표가 뒤 title=·{…} 를 먹지 않는다
		{`text mark='a title="x' title="a.txt"`, `text title="a.txt"`},
		{`text mark='a title="x' {2} title="a.txt"`, `text {2} title="a.txt"`},
		{`text mark='title="x' title="a.txt"`, `text title="a.txt"`},
	}
	for _, c := range cases {
		a, b := parseCodeInfo([]byte(c.with)), parseCodeInfo([]byte(c.without))
		if !a.hasMark {
			t.Errorf("%q: mark= 를 못 찾음", c.with)
		}
		a.marks, a.hasMark = nil, false
		if a.lang == "" && b.lang != "" && strings.HasPrefix(c.with, "mark=") {
			// 첫 낱말이 mark= 면 언어가 없다 — 견줄 것은 그 밖이다
			b.lang = ""
		}
		if a.lang != b.lang || a.title != b.title || a.hl != b.hl || a.hasHL != b.hasHL || a.dim != b.dim || a.hasDim != b.hasDim ||
			a.src != b.src || a.hasSrc != b.hasSrc || a.noNumber != b.noNumber || a.fit != b.fit {
			t.Errorf("%q 와 %q 의 가르기가 다르다:\n%+v\n%+v", c.with, c.without, a, b)
		}
	}
}

// 리뷰 1회차 [1](itda-hyve#1173): title= 매치는 mark= 범위를 뺀 글에서 구하고 titleWord·hlProtected 가 같은 목록을 쓴다. 정상 title 값 안의
// mark 처럼 보이는 글자(따옴표 구간)는 그대로 파일명이고 그 안 {…} 도 보호한다.
func TestCodeMarkQuoteBoundary(t *testing.T) {
	cases := []struct {
		info, title, hl string
		marks           []string
	}{
		{`text mark='a title="x' title="a.txt"`, "a.txt", "", []string{`a title="x`}},
		{`text mark='a title="x' {2} title="a.txt"`, "a.txt", "2", []string{`a title="x`}},
		{`text mark='title="x' title="a.txt"`, "a.txt", "", []string{`title="x`}},
		{`text title="a mark=b {1}" {2}`, "a mark=b {1}", "2", nil},
		{`text title='a mark="b {1}' {2}`, `a mark="b {1}`, "2", nil},
	}
	for _, c := range cases {
		ci := parseCodeInfo([]byte(c.info))
		if ci.title != c.title || ci.hl != c.hl || strings.Join(ci.marks, "|") != strings.Join(c.marks, "|") {
			t.Errorf("%q: title %q hl %q marks %q, 바람 %q %q %q", c.info, ci.title, ci.hl, ci.marks, c.title, c.hl, c.marks)
		}
	}
}

// src= 블록은 불러온 글자로 블록에 없는 값을 본다.
func TestCodeMarkSrc(t *testing.T) {
	fs := &fakeFS{files: map[string][]byte{"a.sh": []byte("echo hello\n")}}
	r := codeSrcRender(t, "```sh src=a.sh mark=hello mark=nope\n```\n", fs)
	if !strings.Contains(r.HTML, `data-mark="[&quot;hello&quot;,&quot;nope&quot;]"`) {
		t.Fatalf("src 블록 data-mark:\n%s", r.HTML)
	}
	if len(r.Warnings) != 1 || r.Warnings[0].Code != WarnCodeMarkMissing || !strings.Contains(r.Warnings[0].Message, "`nope`") {
		t.Fatalf("경고 %+v", r.Warnings)
	}
}

// 글자 강조는 코드 글자에 들어가지 않는다 — code 안 글자는 낱말 없는 같은 블록과 같다(언어 있음·없음).
func TestCodeMarkNotInCode(t *testing.T) {
	code := func(s string) string {
		h := render(t, s).HTML
		i := strings.Index(h, "<code")
		return h[i:]
	}
	for _, c := range [][2]string{
		{"```bash mark=ls\n$ ls\nout\n```\n", "```bash\n$ ls\nout\n```\n"},
		{"```mark=ls\n$ ls\n```\n", "```\n$ ls\n```\n"},
	} {
		if a, b := code(c[0]), code(c[1]); a != b {
			t.Fatalf("code 가 다르다:\n%s\n%s", a, b)
		}
	}
}
