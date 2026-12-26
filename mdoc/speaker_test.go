package mdoc

import (
	"bytes"
	"encoding/json"
	"fmt"
	"reflect"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/yuin/goldmark/ast"
	extast "github.com/yuin/goldmark/extension/ast"
)

// 발표자 노트(itda-work/itda-docs#93, speaker.go) — 본문 결과는 노트의 안쪽 줄을 빈 줄로 바꾼 원문의 것과 바이트까지 같고, 글은 Result.Speaker
// 에만 있다.

// secret 은 시험의 발표자 노트 안쪽 줄마다 적는 표식이다. 본문 결과 어디에도 없어야 한다.
const secret = "비밀"

// speakerCase 는 원문 하나다. 「~」 로 시작하는 줄이 발표자 노트의 안쪽 줄이다. 「~빈꼴|글」 이면 비운 꼴을 직접 적은 것이고(인용 표시를 남길
// 때), 아니면 빈 줄이다. 비운 원문을 구현(maskSpeakers)과 따로 만들려고 이렇게 적는다.
type speakerCase struct {
	name, src string
	notes     int // 발표자 노트 수
}

// split 은 렌더할 원문과 안쪽 줄을 비운 원문이다.
func (c speakerCase) split() (src, blank string) {
	var a, b []string
	for _, l := range strings.Split(c.src, "\n") {
		in, ok := strings.CutPrefix(l, "~")
		if !ok {
			a, b = append(a, l), append(b, l)
			continue
		}
		if keep, text, ok := strings.Cut(in, "|"); ok && strings.Trim(keep, "> ") == "" {
			a, b = append(a, text), append(b, keep)
			continue
		}
		a, b = append(a, in), append(b, "")
	}
	return strings.Join(a, "\n"), strings.Join(b, "\n")
}

var speakerCases = []speakerCase{
	{"문단·제목·목록", "# 가\n\n글\n\n:::speaker\n~## 비밀 제목\n~\n~비밀 글\n~\n~- 비밀 항목\n:::\n\n## 나\n\n글\n", 1},
	{"속성 꼴", "# 가\n\n::: {.speaker}\n~비밀 글\n:::\n\n끝\n", 1},
	{"notes 와 겹침", "# 가\n\n:::notes {.speaker}\n~비밀 글\n:::\n\n:::speaker {.notes}\n~비밀 글\n:::\n\n끝\n", 2},
	{"다른 이름과 겹침", "# 가\n\n:::chart {.speaker type=bar}\n~| 비밀 | 값 |\n~|---|---|\n~| 비밀 | 1 |\n:::\n\n:::todos {.speaker #비밀아님}\n~> [!TODO]\n~> 비밀 할 일\n:::\n\n끝\n", 2},
	{"슬라이드 노트 안", "# 가\n\n:::notes\n노트 글\n\n:::speaker\n~비밀 글\n:::\n\n노트 끝[^n]\n:::\n\n[^n]: 노트 각주\n", 1},
	{"안에 슬라이드 노트와 발표자 노트", ":::speaker\n~비밀 가\n~\n~:::notes\n~비밀 나\n~:::\n~\n~:::speaker\n~비밀 다\n~:::\n~\n~비밀 라\n:::\n\n끝\n", 1},
	{"목록 안", "- 하나\n\n  :::speaker\n~  비밀 글\n~\n~  비밀 둘째 문단\n  :::\n\n- 둘\n", 1},
	{"목록 간격", "- 하나\n- :::speaker\n~  비밀 글\n~\n~  비밀 둘째 문단\n  :::\n- 둘\n", 1},
	{"인용 안", "> 인용\n>\n> :::speaker\n~>|> 비밀 글\n~>|>\n~>|>     비밀 코드\n> :::\n>\n> 뒤\n\n끝\n", 1},
	{"인용 안 게으른 이어짐", "> :::speaker\n~>|> 비밀 글\n~>|비밀 게으른 줄\n~>|비밀 한 줄 더\n~>|> 비밀 다시\n> :::\n> 뒤\n\n끝\n", 1},
	{"인용·목록·인용", "> - 하나\n>\n>   > :::speaker\n~>   >|>   > 비밀 글\n~>   >|>   > - 비밀 항목\n>   > :::\n>   > 뒤\n\n끝\n", 1},
	{"다단 안", ":::columns\n:::column {width=40%}\n왼쪽\n:::\n:::column\n:::speaker\n~비밀 글\n:::\n오른쪽\n:::\n:::\n", 1},
	{"정의 목록 안", "용어\n:   뜻\n\n    :::speaker\n~    비밀 글\n    :::\n\n끝\n", 1},
	{"각주 정의 안", "글[^a]\n\n[^a]: 각주\n\n    :::speaker\n~    비밀 글\n    :::\n\n    각주 끝\n\n끝\n", 1},
	{"노트에서만 닿는 각주", "글[^b]\n\n:::speaker\n~비밀 글[^s] 과 [^b] 와 [^o]\n~\n~[^s]: 비밀 각주[^t]\n~\n~[^t]: 비밀 각주의 각주\n:::\n\n글[^c]\n\n[^o]: 노트에서만 쓴 바깥 정의\n[^b]: 본문 각주\n[^c]: 본문 각주 둘\n", 1},
	{"각주는 노트에만", "글\n\n:::speaker\n~비밀[^s]\n~\n~[^s]: 비밀 각주\n:::\n", 1},
	{"본문이 노트 안 각주를 씀", "글[^s]\n\n:::speaker\n~비밀\n~\n~[^s]: 비밀 각주\n:::\n", 1},
	{"본문이 노트 안 참조 정의를 씀", "[이름] [글][이름] ![그림][이름]\n\n:::speaker\n~[이름]: https://example.com/비밀 \"비밀 제목\"\n~\n~비밀 [이름]\n:::\n\n[이름]\n", 1},
	{"같은 이름의 참조 정의", ":::speaker\n~[이름]: https://example.com/비밀\n:::\n\n[이름]\n\n[이름]: https://example.com/body\n", 1},
	{"제목 id·번호·목차", "---\nnumber-sections: true\ntoc: true\n---\n\n[TOC]\n\n# 가\n\n:::speaker\n~# 비밀 {#나}\n~\n~## 가\n:::\n\n# 나\n\n# 가\n", 1},
	{"할 일 모음", ":::todos\n:::\n\n# 할 일\n\n> [!TODO]\n> 본문 일\n\n:::speaker\n~> [!TODO]\n~> 비밀 할 일\n~\n~- [ ] 비밀 항목\n~\n~:::todos\n~:::\n:::\n\n- [ ] 본문 항목\n", 1},
	{"모음은 노트에만", "> [!TODO]\n> 본문 일\n\n:::speaker\n~비밀\n~\n~:::todos\n~:::\n:::\n", 1},
	{"슬라이드 단계", "---\nslides:\n---\n\n# 가\n\n:::speaker\n~비밀\n:::\n\n## 나\n\n글\n\n:::speaker\n~---\n~\n~# 비밀\n~\n~![비밀](a.png){.left}\n:::\n\n![](b.png){.left}\n", 2},
	{"차트·그림·수식·코드", "글\n\n:::speaker\n~:::chart {type=bar}\n~| 비밀 | 값 |\n~|---|---|\n~| 비밀 | 1 |\n~\n~Table: 비밀 차트\n~:::\n~\n~```mermaid\n~flowchart LR\n~  a[비밀] --> b[비밀]\n~```\n~\n~$$\n~\\text{비밀}\n~$$\n~\n~```go title=\"비밀.go\"\n~// 비밀\n~:::\n~```\n~\n~```js src=\"비밀.js\"\n~```\n:::\n\n```go\n// 본문\n```\n", 1},
	{"경고가 나는 글", "글\n\n:::speaker\n~<비밀 a=\"b\">비밀</비밀>\n~\n~[비밀](javascript:비밀)\n~\n~![비밀](https://example.com/비밀.png){비밀=1}\n~\n~- 가. 비밀\n~- 나. 비밀\n~\n~비밀 3~5명 10~20명\n:::\n", 1},
	{"닫지 않음", "# 가\n\n글\n\n:::speaker\n~비밀\n~\n~# 비밀 제목\n~\n~비밀 끝\n~", 1},
	{"닫지 않음·끝 줄바꿈 없음", "글\n\n:::speaker\n~비밀 끝", 1},
	{"안쪽이 닫는 줄을 가져감", "글\n\n:::speaker\n~:::box\n~비밀\n~:::\n~\n~비밀 — 저자는 본문이라고 생각한 글\n~", 1},
	{"코드가 닫는 줄을 가져감", "글\n\n:::speaker\n~```\n~비밀\n~:::\n~비밀\n~", 1},
	{"목록 안에서 닫지 않음", "- 하나\n\n  :::speaker\n~  비밀\n~비밀 게으른 줄\n- 둘\n\n끝\n", 1},
	{"목록 안에서 닫지 않음·마지막 줄이 새 블록", "- 하나\n\n  :::speaker\n~  비밀\n# 끝 제목", 1},
	{"목록 안에서 닫지 않음·마지막 줄이 게으른 줄", "- 하나\n\n  :::speaker\n~  비밀\n~비밀 게으른 끝", 1},
	{"인용 안 각주의 게으른 줄", "> 글\n>\n> :::speaker\n~>|> [^s]: 비밀\n~>|비밀 게으른 줄", 1},
	{"빈 노트", "글\n\n:::speaker\n:::\n\n:::speaker\n~\n:::\n\n:::speaker", 3},
	{"이어진 노트", ":::speaker\n~비밀 가\n:::\n:::speaker\n~비밀 나\n:::\n글\n", 2},
	{"CRLF·BOM", "\ufeff# 가\r\n\r\n:::speaker\r\n~비밀\r\n:::\r\n\r\n끝\r\n", 1},
}

// resultJSON 은 결과 전체의 글이다(본문이 아닌 칸에 샌 것도 보려고).
func resultJSON(t testing.TB, r Result) string {
	t.Helper()
	var b bytes.Buffer
	e := json.NewEncoder(&b)
	e.SetEscapeHTML(false)
	if err := e.Encode(r); err != nil {
		t.Fatal(err)
	}
	return b.String()
}

var noteSlotLine = regexp.MustCompile(`<div class="notes" data-line="\d+">`)

// sameAsBlankNotes 는 본문이 「안을 비운 원문에서 여는 줄의 이름만 speaker → notes 로 바꾼 것」 과 같은지다. 그쪽은 발표자 노트 코드(speaker.go)를 거치지
// 않으므로 비운 원문까지 같은 코드로 그려 함께 틀리는 것을 잡는다. 목록·인용 안 자리의 data-line(슬라이드 노트에는 없다)과, 노트를 세지 않는
// 슬라이드 단계(TestSlideLevel)만 다르다. got 은 Options.Speaker 를 켠 결과다(글이 드러난 문서도 본문을 견준다).
func sameAsBlankNotes(t *testing.T, got Result, blank string) {
	t.Helper()
	lines := strings.Split(string(normalize([]byte(blank))), "\n")
	for _, l := range got.SpeakerLines { // 다른 줄의 speaker 는 본문의 글이다 — 바꾸면 다른 문서가 된다
		lines[l-1] = strings.ReplaceAll(lines[l-1], "speaker", "notes")
	}
	want := render(t, strings.Join(lines, "\n"), Options{Speaker: true})
	line := func(s string) string { return noteSlotLine.ReplaceAllString(s, `<div class="notes">`) }
	if line(got.HTML) != line(want.HTML) || !reflect.DeepEqual(got.TOC, want.TOC) {
		t.Errorf("빈 슬라이드 노트로 적은 문서와 다름\n비움 %q\n얻은\n%s\n기대\n%s", blank, got.HTML, want.HTML)
	}
}

// TestSpeakerBlankInvariant 는 계약의 불변식이다: 발표자 노트의 안쪽 줄을 빈 줄로 바꾼 원문과 결과가 같다. Speaker 가 거짓이면 결과의 모든 칸이,
// 참이면 HTML·TOC·SlideLevel 이 같다. 글이 드러난 문서(speakerexposed.go)는 Speaker 가 거짓이면 안내뿐이라 참인 결과로 본문을 견준다.
func TestSpeakerBlankInvariant(t *testing.T) {
	for _, c := range speakerCases {
		t.Run(c.name, func(t *testing.T) {
			src, blank := c.split()
			for _, drop := range []bool{false, true} {
				want := render(t, blank, Options{DropNotes: drop})
				if strings.Contains(resultJSON(t, want), secret) {
					t.Fatalf("시험의 비운 원문에 표식이 있음: %q", blank)
				}
				got := render(t, src, Options{DropNotes: drop})
				if !reflect.DeepEqual(got, want) {
					t.Errorf("DropNotes=%v: 비운 원문과 다름\n얻은 %s\n기대 %s", drop, resultJSON(t, got), resultJSON(t, want))
				}
				if len(got.SpeakerLines) != c.notes {
					t.Errorf("DropNotes=%v: 발표자 노트 %v, 기대 %d개", drop, got.SpeakerLines, c.notes)
				}
				if bad := noteAttrs(t, got.HTML); len(bad) > 0 {
					t.Errorf("DropNotes=%v: 노트 자리 속성 %v", drop, bad)
				}
				with := render(t, src, Options{DropNotes: drop, Speaker: true})
				if !drop {
					sameAsBlankNotes(t, with, blank)
				}
				if withheld(got) {
					want = render(t, blank, Options{DropNotes: drop, Speaker: true})
				}
				if with.HTML != want.HTML || !reflect.DeepEqual(with.TOC, want.TOC) || with.SlideLevel != want.SlideLevel || with.TOCPlaced != want.TOCPlaced {
					t.Errorf("DropNotes=%v Speaker: 본문이 달라짐\n%s", drop, with.HTML)
				}
				if len(with.Speaker) != c.notes {
					t.Errorf("DropNotes=%v Speaker: 노트 %d개, 기대 %d개", drop, len(with.Speaker), c.notes)
				}
				for i, s := range with.Speaker {
					if s.Line != with.SpeakerLines[i] {
						t.Errorf("노트 %d 의 줄 %d, SpeakerLines %v", i, s.Line, with.SpeakerLines)
					}
				}
				with.Speaker = nil
				if j := resultJSON(t, with); strings.Contains(j, secret) {
					t.Errorf("DropNotes=%v Speaker: 노트 밖 칸에 노트 글\n%s", drop, j)
				}
			}
		})
	}
}

// TestSpeakerText 는 발표자 노트의 표식 줄이 모두 그 노트의 글에 있는지다 — 본문에서 뺀 것이 사라지지 않는다.
func TestSpeakerText(t *testing.T) {
	for _, c := range speakerCases {
		switch c.name {
		case "차트·그림·수식·코드", "경고가 나는 글": // 표식이 버린 HTML·속성에도 있다 — TestSpeakerRich·TestSpeakerWarnings 가 본다
			continue
		case "같은 이름의 참조 정의", "본문이 노트 안 참조 정의를 씀", "본문이 노트 안 각주를 씀", "인용 안 각주의 게으른 줄": // 노트가 쓰지 않은 정의·주소의 표식은 그려지지 않는다
			continue
		}
		src, _ := c.split()
		all := ""
		for _, s := range render(t, src, Options{Speaker: true}).Speaker {
			all += s.HTML
		}
		if got, want := strings.Count(all, secret), strings.Count(src, secret); got < want-strings.Count(src, "#비밀아님") {
			t.Errorf("%s: 노트 글의 표식 %d개, 원문은 %d개\n%s", c.name, got, want, all)
		}
	}
}

// TestSpeakerSlot 은 빈 자리다: DropNotes 가 슬라이드 노트에 남기는 것과 같은 div 이고, 목록·인용 안에 든 것도 data-line 이 있다.
func TestSpeakerSlot(t *testing.T) {
	r := render(t, "글\n\n:::speaker\n비밀\n:::\n\n> - 가\n>\n>   :::speaker\n>   비밀\n>   :::\n")
	same := render(t, "글\n\n:::notes\n비밀\n:::\n", Options{DropNotes: true})
	if want := "<div class=\"notes\" data-line=\"3\">\n</div>\n"; !strings.Contains(r.HTML, want) || !strings.Contains(same.HTML, want) {
		t.Errorf("빈 자리가 다름\n%s\n%s", r.HTML, same.HTML)
	}
	if !strings.Contains(r.HTML, `<div class="notes" data-line="9">`) || !slices.Equal(r.SpeakerLines, []int{3, 9}) {
		t.Errorf("목록·인용 안 자리의 줄: %v\n%s", r.SpeakerLines, r.HTML)
	}
}

// TestSpeakerRich 는 SpeakerNote.HTML 이 노트 안의 제목·그림·각주·수식·차트·mermaid·코드·모음·목차를 그리는지다.
func TestSpeakerRich(t *testing.T) {
	src := "[TOC]\n\n# 가\n\n글[^b]\n\n> [!TODO]\n> 본문 일\n\n" +
		":::speaker {.x}\n## 가\n\n:::box {#가}\n상자\n:::\n\n둘째[^s] 첫째[^b] 다시[^s] $x^2$ [바깥][ref]\n\n![설명](a.png \"캡션\"){width=40%}\n\n" +
		":::chart {type=bar}\n| 달 | 값 |\n|---|---|\n| 1월 | 3 |\n:::\n\n```mermaid\nflowchart LR\n  a --> b\n```\n\n```go\nvar x int\n```\n\n" +
		"[TOC]\n\n:::todos\n:::\n\n:::notes\n안쪽 노트\n:::\n\n[^s]: 노트 각주[^u]\n\n[^u]: 각주의 각주\n:::\n\n" +
		":::speaker\n셋째[^b]\n:::\n\n[^b]: 본문 각주\n\n[ref]: https://example.com/ref \"제목\"\n"
	r := render(t, src, Options{Speaker: true, LocalImagePrefix: "/_doc/"})
	if len(r.Speaker) != 2 {
		t.Fatalf("노트 %d개", len(r.Speaker))
	}
	one, two := r.Speaker[0].HTML, r.Speaker[1].HTML
	for _, want := range []string{
		`<h2 id="가-1">가</h2>`,        // 본문 제목 id 를 비킨다
		`<div class="box" id="가-2">`, // 컨테이너 id 도
		`<sup id="sn10-fnref:1"><a href="#sn10-fn:1" class="footnote-ref" role="doc-noteref">1</a></sup> 첫째<sup id="sn10-fnref:2">`,
		`<sup id="sn10-fnref1:1"><a href="#sn10-fn:1"`,
		`<li id="sn10-fn:1">` + "\n" + `<p>노트 각주<sup id="sn10-fnref:3">`,
		`<a href="#sn10-fnref:1" class="footnote-backref" role="doc-backlink">&#x21a9;&#xfe0e;</a>&#160;<a href="#sn10-fnref1:1"`,
		`<li id="sn10-fn:2">` + "\n" + `<p>본문 각주`,
		`<li id="sn10-fn:3">` + "\n" + `<p>각주의 각주`,
		`<math>`,
		`<a href="https://example.com/ref" title="제목">바깥</a>`,
		`<img src="/_doc/a.png" alt="설명" style="width:40%">`, `<figcaption>캡션</figcaption>`,
		`<svg`, `<figure class="diagram"`, `<code class="language-go"><span class="hl-kd">var</span>`,
		`<nav class="toc" role="doc-toc"`, `<a href="#가">가</a>`,
		`<nav class="todos">`, `<span class="todos-text">본문 일</span>`,
		`<p>안쪽 노트</p>`,
	} {
		if !strings.Contains(one, want) {
			t.Errorf("첫 노트에 %q 가 없음\n%s", want, one)
		}
	}
	if strings.Contains(one, `class="notes"`) || strings.Contains(one, `href="#"`) {
		t.Errorf("안쪽 노트 상자나 빈 링크가 남음\n%s", one)
	}
	if want := "<p>셋째<sup id=\"sn50-fnref:1\"><a href=\"#sn50-fn:1\" class=\"footnote-ref\" role=\"doc-noteref\">1</a></sup></p>\n<div class=\"footnotes\" role=\"doc-endnotes\">\n<hr>\n<ol>\n<li id=\"sn50-fn:1\">\n<p>본문 각주&#160;<a href=\"#sn50-fnref:1\" class=\"footnote-backref\" role=\"doc-backlink\">&#x21a9;&#xfe0e;</a></p>\n</li>\n</ol>\n</div>\n"; two != want {
		t.Errorf("둘째 노트\n%s\n기대\n%s", two, want)
	}
	// 본문과 모든 노트의 id 가 겹치지 않는다
	ids := map[string]int{}
	for _, m := range regexp.MustCompile(` id="([^"]+)"`).FindAllStringSubmatch(r.HTML+one+two, -1) {
		if ids[m[1]]++; ids[m[1]] > 1 && !strings.Contains(m[1], "arrow") {
			t.Errorf("id %q 가 겹침", m[1])
		}
	}
}

// TestSpeakerInclude 는 발표자 노트 안 코드 블록의 src 파일을 글을 실을 때만 읽는지다.
func TestSpeakerInclude(t *testing.T) {
	src := "```js src=\"body.js\"\n```\n\n:::speaker\n```js src=\"speaker.js\"\n```\n:::\n"
	for _, on := range []bool{false, true} {
		var read []string
		r := render(t, src, Options{Speaker: on, ReadInclude: func(rel string) ([]byte, error) {
			read = append(read, rel)
			return []byte("let " + strings.TrimSuffix(rel, ".js") + "\n"), nil
		}})
		want := []string{"body.js"}
		if on {
			want = append(want, "speaker.js")
			if !strings.Contains(r.Speaker[0].HTML, "speaker") {
				t.Errorf("노트 안 src 가 비었음: %s", r.Speaker[0].HTML)
			}
		}
		if !slices.Equal(read, want) {
			t.Errorf("Speaker=%v: 읽은 파일 %v, 기대 %v", on, read, want)
		}
	}
}

// TestSpeakerWarnings 는 발표자 노트 안 경고다 — Speaker 를 켰을 때만 줄 번호·코드로 나오고 문구에 원문 조각이 없다.
func TestSpeakerWarnings(t *testing.T) {
	src := "<div>본문</div>\n\n:::speaker\n<비밀>글\n\n<div>비밀</div>\n\n[비밀](javascript:비밀) ![비밀](https://example.com/비밀.png)\n\n" +
		"![비밀](a.png){비밀=1}\n\n```js src=\"비밀.js\"\n```\n\n```go mark=\"비밀\"\nx\n```\n\n:::비밀\n글\n\n    :::\n:::\n:::\n"
	off := render(t, src)
	if len(off.Warnings) != 1 || off.Warnings[0].Code != WarnRawHTML || off.Warnings[0].Line != 1 {
		t.Fatalf("Speaker 를 끈 경고: %+v", off.Warnings)
	}
	on := render(t, src, Options{Speaker: true})
	var got []string
	for _, w := range on.Warnings {
		got = append(got, fmt.Sprintf("%d %s", w.Line, w.Code))
		if j, _ := json.Marshal(w); strings.Contains(string(j), secret) {
			t.Errorf("경고에 노트 글: %s", j)
		}
	}
	for _, want := range []string{"1 raw-html", "6 raw-html", "8 unsafe-url", "8 remote-image", "10 bad-attribute", "12 code-src-unchecked", "15 code-mark-missing"} {
		if !slices.Contains(got, want) {
			t.Errorf("경고 %q 가 없음: %v", want, got)
		}
	}
	// 노트가 닫히지 않았으면 여는 줄에 하나, 들여쓴 닫는 줄은 고칠 내용과 함께
	r := render(t, "글\n\n:::speaker\n- 비밀\n\n    :::\n", Options{Speaker: true})
	if len(r.Warnings) != 2 || r.Warnings[0].Code != WarnSpeakerExposed || r.Warnings[0].Line != 3 || r.Warnings[1].Code != WarnIndentedClose || r.Warnings[1].Fix == nil {
		t.Errorf("닫히지 않은 노트의 경고: %+v", r.Warnings)
	}
}

// 경고 코드마다 발표자 노트 안에서 쓸 문구가 있다. frontmatter 와 문서 전체의 경고는 노트 안 줄에 나지 않고, speaker-exposed 는 speakerWarnings 를
// 거치지 않는다(처음부터 원문 조각이 없다).
func TestSpeakerWarnTexts(t *testing.T) {
	outside := []string{WarnFrontmatterInvalid, WarnFrontmatterValue, WarnFrontmatterTypo, WarnFolderSlidesUnused, WarnTodoLeft, WarnSpeakerExposed}
	for _, c := range warnCodes(t) {
		if _, ok := speakerWarnText[c]; ok == slices.Contains(outside, c) {
			t.Errorf("경고 코드 %s: 발표자 노트 안의 문구(speakerWarnText) 있음=%v", c, ok)
		}
	}
}

// TestSpeakerWithheldRaw 는 중첩 상한을 넘은 문서다 — 발표자 노트로 볼 만한 줄이 있으면 DropNotes 와 상관없이 원문 대신 안내를 낸다.
func TestSpeakerWithheldRaw(t *testing.T) {
	deep := strings.Repeat("> ", MaxNestingDepth+1) + "깊음\n"
	for _, open := range []string{":::speaker", "::: {.speaker}", "> :::  speaker {.x}", "    ::: { .Speaker }", ":::box {.a .speaker}", "~~~\n:::speaker\n~~~",
		":::speakr", "::: {.a .speakr}", "::speaker", "：：：speaker", "## 제목 {.speaker}", "![](a.png){.Speaker}"} {
		src := []byte("---\ntitle: 제목\n---\n\n글\n\n" + open + "\n비밀\n:::\n\n" + deep)
		for _, o := range []Options{{}, {DropNotes: true}, {Speaker: true}} {
			d, err := Parse(src, o)
			if err != nil {
				t.Fatal(err)
			}
			if d.HTML != `<p class="raw-withheld">`+WithheldNotice+"</p>\n" || !slices.Equal(d.RawLines(), []string{WithheldNotice}) || d.Source() != nil {
				t.Errorf("%q %+v: 원문이 나감\n%s\n%q\n%q", open, o, d.HTML, d.RawLines(), d.Source())
			}
			if len(d.SpeakerLines) != 1 || d.Speaker != nil || strings.Contains(resultJSON(t, d.Result), secret) {
				t.Errorf("%q %+v: 줄 %v 글 %v", open, o, d.SpeakerLines, d.Speaker)
			}
		}
	}
	r := render(t, ":::notes\n글\n:::\n\n"+deep)
	if !strings.Contains(r.HTML, "raw-source") || r.SpeakerLines != nil {
		t.Errorf("발표자 노트가 없는 문서까지 가림: %s", r.HTML)
	}
}

// TestSpeakerBytesPerDoc 은 노트 HTML 의 합의 상한이다: 긴 각주 하나를 노트 여럿이 함께 쓰면 상한까지만 그리고, 그 뒤 노트는 원문 글자로 두며 경고는
// 한 번이다. 노트 하나가 혼자 상한을 넘겨도 같다.
func TestSpeakerBytesPerDoc(t *testing.T) {
	long := strings.Repeat("가나다 ", 10_000) // 100KB
	src := "본문\n\n" + strings.Repeat(":::speaker\n글[^a] <&\n:::\n\n", 200) + "> :::speaker\n> 끝\n> :::\n\n[^a]: " + long + "\n"
	sum := func(r Result) (n int) {
		for _, s := range r.Speaker {
			n += len(s.HTML)
		}
		return n
	}
	r := render(t, src, Options{Speaker: true})
	drawn := 0
	for drawn < len(r.Speaker) && strings.Contains(r.Speaker[drawn].HTML, long[:len(long)-1]) {
		drawn++
	}
	size := len(r.Speaker[0].HTML)
	if len(r.Speaker) != 201 || drawn < MaxSpeakerBytesPerDoc/size-1 || drawn > MaxSpeakerBytesPerDoc/size || sum(r) > MaxSpeakerBytesPerDoc+len(src) {
		t.Fatalf("노트 %d개, 그린 것 %d개(하나 %d바이트), 합 %d", len(r.Speaker), drawn, size, sum(r))
	}
	for i, s := range r.Speaker[drawn:] {
		want := "<pre class=\"raw-source\"><code>글[^a] &lt;&amp;\n</code></pre>\n"
		if drawn+i == 200 {
			want = "<pre class=\"raw-source\"><code>&gt; 끝\n</code></pre>\n"
		}
		if s.HTML != want {
			t.Fatalf("노트 %d: %.200q, 기대 %q", drawn+i, s.HTML, want)
		}
	}
	if len(r.Warnings) != 1 || r.Warnings[0].Code != WarnTooComplex || r.Warnings[0].Line != r.Speaker[drawn].Line {
		t.Errorf("경고 %+v, 상한을 넘은 노트의 줄 %d", r.Warnings, r.Speaker[drawn].Line)
	}
	if off := render(t, src); off.HTML != r.HTML || len(off.Warnings) != 0 {
		t.Errorf("Speaker 를 끄면 달라짐: %+v", off.Warnings)
	}

	one := strings.Repeat("# "+long[:300]+"\n", 200) + "\n:::speaker\n" + strings.Repeat("[TOC]\n\n", 200) + ":::\n"
	r = render(t, one, Options{Speaker: true})
	if len(r.Speaker) != 1 || !strings.HasPrefix(r.Speaker[0].HTML, "<pre class=\"raw-source\"><code>[TOC]\n") || len(r.Warnings) != 1 || r.Warnings[0].Code != WarnTooComplex {
		t.Errorf("혼자 상한을 넘는 노트: %d바이트 %+v", sum(r), r.Warnings)
	}
}

// TestSpeakerDoc 은 문서 모델(HTML 말고 다른 출력이 쓰는 입구)에도 글이 없는지다.
func TestSpeakerDoc(t *testing.T) {
	for _, c := range speakerCases {
		src, _ := c.split()
		d, err := Parse([]byte(src), Options{Speaker: true})
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(string(d.Source()), secret) && c.name != "다른 이름과 겹침" { // 그 문서는 여는 줄의 id 에 표식이 있다
			t.Errorf("%s: Source 에 노트 글\n%s", c.name, d.Source())
		}
		if a, b := bytes.Count(d.Source(), []byte("\n")), strings.Count(string(normalize([]byte(src))), "\n"); a != b {
			t.Errorf("%s: 줄 수 %d, 원문 %d", c.name, a, b)
		}
		_ = ast.Walk(d.Root(), func(n ast.Node, entering bool) (ast.WalkStatus, error) {
			if entering && strings.Contains(d.Text(n), secret) {
				t.Errorf("%s: 문서 모델에 노트 글 %q", c.name, d.Text(n))
			}
			if s, ok := n.(*Container); ok && entering && s.speaker && s.HasChildren() {
				t.Errorf("%s: 발표자 노트 노드에 자식이 있음", c.name)
			}
			return ast.WalkContinue, nil
		})
	}
}

// TestSpeakerEditorTokens 는 편집기 코드 토큰이다 — 글을 실을 때는 같은 문서를 슬라이드 노트로 적은 것과 같고, 아니면 노트 안 것이 없다.
func TestSpeakerEditorTokens(t *testing.T) {
	src := "```go\nvar a int\n```\n\n:::speaker\n```go\nvar b int\n```\n:::\n\n```go\nvar c int\n```\n"
	lines := func(r Result) (out []int) {
		for _, b := range r.EditorTokens {
			out = append(out, b.Line)
		}
		slices.Sort(out)
		return out
	}
	if got := lines(render(t, src)); !slices.Equal(got, []int{1, 11}) {
		t.Errorf("Speaker 를 끈 토큰 줄 %v", got)
	}
	on := render(t, src, Options{Speaker: true}).EditorTokens
	want := render(t, strings.Replace(src, "speaker", "notes", 1)).EditorTokens
	slices.SortFunc(on, func(a, b EditorCodeBlock) int { return a.Line - b.Line })
	if !reflect.DeepEqual(on, want) {
		t.Errorf("토큰 %+v\n기대 %+v", on, want)
	}
}

// TestSpeakerNotesAt 은 칸 안 편집이 쓰는 자리 찾기다.
func TestSpeakerNotesAt(t *testing.T) {
	src := "글\n\n:::speaker\n가\n\n:::notes\n나\n:::\n\n다\n:::\n\n::: {.speaker .x}\n라\n:::\n"
	for line, want := range map[int]Notes{
		3:  {Open: 3, Close: 11, InnerStart: 4, InnerEnd: 10, Inner: "가\n\n:::notes\n나\n:::\n\n다"},
		7:  {Open: 6, Close: 8, InnerStart: 7, InnerEnd: 7, Inner: "나"},
		10: {Open: 3, Close: 11, InnerStart: 4, InnerEnd: 10, Inner: "가\n\n:::notes\n나\n:::\n\n다"},
		13: {Open: 13, Close: 15, InnerStart: 14, InnerEnd: 14, Inner: "라"},
	} {
		if got, ok := NotesAt([]byte(src), line); !ok || got != want {
			t.Errorf("%d줄: %+v %v, 기대 %+v", line, got, ok, want)
		}
	}
	if _, ok := NotesAt([]byte(src), 1); ok {
		t.Error("노트 밖 줄에서 찾음")
	}
}

// speakerFrames 는 발표자 노트를 여는 자리다 — open 은 여는 줄까지, line 은 안쪽 줄마다 앞에 붙는 글, end 는 닫는 줄이다.
var speakerFrames = []struct{ open, line, end string }{
	{":::speaker\n", "", ":::\n"},
	{"> 인용\n>\n> :::speaker\n", "> ", "> :::\n"},
	{"- 항목\n\n  :::speaker\n", "  ", "  :::\n"},
	{"> - > :::speaker\n", ">   > ", ">   > :::\n"},
	{":::columns\n:::column\n:::speaker\n", "", ":::\n:::\n:::\n"},
	{":::notes\n:::speaker\n", "", ":::\n:::\n"},
	{"글[^q]\n\n[^q]: 각주\n\n    ::: {.speaker}\n", "    ", "    :::\n"},
	{":::speaker\n", "", ""}, // 닫지 않음
	{"> :::speaker\n", "> ", ""},
}

// withheld 는 본문 대신 안내만 있는 결과인지다(글이 드러난 문서 — nesting.go ExposedNotice).
func withheld(r Result) bool { return r.HTML == `<p class="raw-withheld">`+ExposedNotice+"</p>\n" }

// dropExposed 는 speaker-exposed 경고를 뺀 결과다. 노트 안에서 열리지 않은 상자도 알리므로(speakerexposed.go) 비운 원문과 견줄 때는 뺀다 — 문구에는
// 줄 번호뿐이다.
func dropExposed(r Result) Result {
	r.Warnings = slices.DeleteFunc(slices.Clone(r.Warnings), func(w Warning) bool { return w.Code == WarnSpeakerExposed })
	if len(r.Warnings) == 0 {
		r.Warnings = nil
	}
	return r
}

// checkSpeakerDoc 은 아무 원문에나 성립해야 하는 것이다: 결과가 안쪽 줄을 비운 원문의 것과 같고(speaker-exposed 경고만 빼고), Speaker 를 끈 결과는 본문이
// 같거나(경고가 없으면 늘) 본문 대신 안내다.
func checkSpeakerDoc(t *testing.T, src string) {
	t.Helper()
	for _, drop := range []bool{false, true} {
		d, err := Parse([]byte(src), Options{DropNotes: drop, Speaker: true})
		if err != nil {
			t.Fatal(err)
		}
		if len(d.SpeakerLines) == 0 || d.Root() == nil {
			return
		}
		checkSpeakerMask(t, src, d)
		// Source 는 frontmatter 자리도 빈 줄이다 — 원문의 frontmatter 를 다시 붙여 비운 원문을 만든다
		blank := string(d.Source())
		if d.Meta.Present {
			norm := normalize([]byte(src))
			_, end, _ := splitFrontmatter(norm)
			skip := bytes.Count(norm[:end], []byte("\n"))
			blank = string(norm[:end]) + strings.Join(strings.SplitAfter(blank, "\n")[skip:], "")
		}
		again := render(t, blank, Options{DropNotes: drop, Speaker: true})
		if again.HTML != d.HTML || !reflect.DeepEqual(again.TOC, d.TOC) || again.SlideLevel != d.SlideLevel || !slices.Equal(again.SpeakerLines, d.SpeakerLines) || len(d.Speaker) != len(d.SpeakerLines) {
			t.Fatalf("DropNotes=%v: 비운 원문과 다름\n원문 %q\n비움 %q\n얻은 %s\n기대 %s", drop, src, blank, resultJSON(t, d.Result), resultJSON(t, again))
		}
		if !drop {
			sameAsBlankNotes(t, d.Result, blank)
		}
		off := render(t, src, Options{DropNotes: drop})
		if withheld(off) {
			if !hasWarn(off, WarnSpeakerExposed) {
				t.Fatalf("DropNotes=%v: 경고 없이 본문을 내지 않음\n원문 %q", drop, src)
			}
			continue
		}
		if off.HTML != d.HTML {
			t.Fatalf("DropNotes=%v: Speaker 를 끄니 본문이 달라짐\n원문 %q\n%s\n%s", drop, src, off.HTML, d.HTML)
		}
		if blankOff := render(t, blank, Options{DropNotes: drop}); !withheld(blankOff) && !reflect.DeepEqual(dropExposed(blankOff), dropExposed(off)) {
			t.Fatalf("DropNotes=%v: 비운 원문과 다름(Speaker 를 끔)\n원문 %q\n비움 %q\n얻은 %s\n기대 %s", drop, src, blank, resultJSON(t, off), resultJSON(t, blankOff))
		}
	}
}

// speakerOutline 은 원문을 파싱한 블록 가운데 발표자 노트 밖의 것(종류와 시작 줄 — 노트 자신도 넣는다)과, 노트 밖·안 블록이 가진 원문 줄이다.
// 각주 정의는 파서가 원래 자리에서 떼어 옮기므로 보지 않는다. 목록 간격만 다른 문단(TextBlock)은 문단으로 친다.
func speakerOutline(src []byte) (blocks []string, out, in map[int]bool) {
	st := newState(src, Meta{}, Options{})
	doc, _ := st.parseGuarded(src)
	out, in = map[int]bool{}, map[int]bool{}
	_ = ast.Walk(doc, func(n ast.Node, entering bool) (ast.WalkStatus, error) {
		if !entering || n == doc {
			return ast.WalkContinue, nil
		}
		if n.Type() != ast.TypeBlock || n.Kind() == extast.KindFootnoteList {
			return ast.WalkSkipChildren, nil
		}
		inside := inSpeaker(n.Parent())
		for i := range n.Lines().Len() {
			if s := n.Lines().At(i); s.Start >= 0 && s.Start < s.Stop && s.Stop <= len(src) {
				map[bool]map[int]bool{false: out, true: in}[inside][st.lines.line(s.Start)] = true
			}
		}
		if !inside {
			blocks = append(blocks, fmt.Sprintf("%s@%d", strings.Replace(n.Kind().String(), "TextBlock", "Paragraph", 1), st.blockLine(n)))
		}
		return ast.WalkContinue, nil
	})
	return blocks, out, in
}

// checkSpeakerMask 는 비운 원문(d.Source)을 파싱한 AST 로 확인한다: 노트 안 블록이 가진 줄은 인용 표시 말고는 비었고, 노트 밖 블록이 가진 줄은
// 원문 그대로이며, 노트 밖 블록의 종류·줄이 원문을 파싱한 것과 같다.
func checkSpeakerMask(t *testing.T, src string, d *Doc) {
	t.Helper()
	norm := normalize([]byte(src))
	_, body, _, _ := parseFrontmatter(norm, nil)
	blocks, out, in := speakerOutline(body)
	a, b := strings.Split(string(body), "\n"), strings.Split(string(d.Source()), "\n")
	if len(a) != len(b) {
		t.Fatalf("줄 수 %d, 원문 %d: %q", len(b), len(a), src)
	}
	for l := range in {
		if strings.Trim(b[l-1], "> \t") != "" {
			t.Fatalf("%d줄이 노트 안인데 남음 %q\n원문 %q", l, b[l-1], src)
		}
	}
	for l := range out {
		if a[l-1] != b[l-1] {
			t.Fatalf("%d줄이 노트 밖인데 바뀜 %q → %q\n원문 %q", l, a[l-1], b[l-1], src)
		}
	}
	if again, _, _ := speakerOutline(d.Source()); !slices.Equal(again, blocks) {
		t.Fatalf("노트 밖 구조가 달라짐\n%v\n%v\n원문 %q\n비움 %q", again, blocks, src, d.Source())
	}
}

// FuzzSpeaker 는 앞뒤 글과 노트의 글을 아무렇게나 바꿔도 (1) 안쪽 줄을 비운 원문과 결과가 같고 (2) 노트 안쪽 줄마다 적은 표식이 본문 결과와
// 문서 모델의 원문에 없으며 (3) 노트로 열리지 않아 표식이 본문에 나갈 문서면 경고가 나고 Speaker 를 끈 결과에는 표식이 없는지 본다.
func FuzzSpeaker(f *testing.F) {
	for i, c := range speakerCases {
		src, _ := c.split()
		f.Add(src, "글", "뒤", uint8(i))
	}
	f.Add("- a\n\n  b", "게으른\n- x\n\n      code", "- c", uint8(2))
	f.Add("[^a]\n\n[^a]: x", "[^b]: y\n\n[r]: /u \"t\"", "[r] [^b]", uint8(1))
	f.Add("```", "글", "```\n", uint8(0))
	f.Add("<div>", "$$\nx", "</div>", uint8(4))
	f.Add("speaker $speaker0$ [^speaker]\n\n[^speaker]: speaker", "x", "`speaker` $speaker$", uint8(0)) // 본문의 speaker — 견줄 때 여는 줄만 바꾼다
	f.Add("---\nslides:\n---\n# 가", "# 나 {#가}\n\n---", "# 가\n\n[TOC]", uint8(5))
	f.Fuzz(func(t *testing.T, before, inner, after string, frame uint8) {
		if len(before)+len(inner)+len(after) > 4<<10 {
			return
		}
		const mark = "SECRETMARK"
		clean := func(s string) string {
			return strings.ReplaceAll(strings.NewReplacer("\r\n", "\n", "\r", "\n").Replace(s), mark, "")
		}
		before, after = clean(before), clean(after)
		checkSpeakerDoc(t, before)
		fr := speakerFrames[int(frame)%len(speakerFrames)]
		// 안쪽 글에서 ::: 를 빼면 노트를 일찍 닫을 줄이 없다 — 모든 줄이 안쪽 줄이라 줄마다 표식을 단다
		var b strings.Builder
		b.WriteString(before + "\n\n" + fr.open)
		opened := strings.Count(b.String(), "\n") // 여는 줄 번호
		for l := range strings.SplitSeq(strings.ReplaceAll(clean(inner), ":::", ""), "\n") {
			b.WriteString(fr.line + mark + l + " " + mark + "\n")
		}
		src := b.String() + fr.end + after
		checkSpeakerDoc(t, src)
		d, err := Parse([]byte(src), Options{Speaker: true})
		if err != nil {
			t.Fatal(err)
		}
		// 노트 글이 본문에 나가면 speaker-exposed 가 나고 Speaker 를 끈 결과에는 없다. 닫힌 코드 펜스·HTML 주석 안의 줄은 알리지 않으므로 그것이
		// 있을 수 있는 원문은 보지 않는다
		if d.Root() != nil && !strings.Contains(src, "```") && !strings.Contains(src, "~~~") && !strings.Contains(src, "<!--") {
			if strings.Contains(d.HTML, mark) && !hasWarn(d.Result, WarnSpeakerExposed) {
				t.Fatalf("노트 글이 경고 없이 나감\n원문 %q\n%s", src, d.HTML)
			}
			if off := resultJSON(t, render(t, src)); strings.Contains(off, mark) {
				t.Fatalf("Speaker 를 끈 결과에 노트 글\n원문 %q\n%s", src, off)
			}
		}
		// 앞 글에 따라 여는 줄이 노트가 아닐 수 있다(코드·수식·HTML·frontmatter 안) — 그때는 표식이 본문이다
		if d.Root() != nil && !slices.ContainsFunc(d.SpeakerLines, func(l int) bool { return l <= opened }) {
			return
		}
		if d.Root() != nil && !slices.Contains(d.SpeakerLines, opened) && !insideSpeaker(src, opened) {
			return
		}
		if off := render(t, src); strings.Contains(resultJSON(t, off), mark) || strings.Contains(string(d.Source()), mark) {
			t.Fatalf("노트 글이 나감\n원문 %q\n%s\n%q", src, resultJSON(t, off), d.Source())
		}
		d.Speaker = nil
		if strings.Contains(resultJSON(t, d.Result), mark) {
			t.Fatalf("Speaker 를 켜니 노트 밖 칸에 노트 글\n원문 %q\n%s", src, resultJSON(t, d.Result))
		}
	})
}

// insideSpeaker 는 line 줄이 앞에서 연 발표자 노트의 안쪽인지다.
func insideSpeaker(src string, line int) bool {
	body := normalize([]byte(src))
	meta, body, _, _ := parseFrontmatter(body, nil)
	st := newState(body, meta, Options{})
	if _, over := st.parseGuarded(body); over > 0 {
		return false
	}
	return st.inSpeakerLines(line)
}
