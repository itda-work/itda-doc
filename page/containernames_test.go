package page

import (
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/itda-work/itda-markdown/mdoc"
)

func TestCSSClassNames(t *testing.T) {
	for _, c := range []struct {
		name, css string
		want      []string
	}{
		{"선택자", ".a, p.b > .c:not(.d)::before { color: red }\n.e-f_g .h1{}", []string{"a", "b", "c", "d", "e-f_g", "h1"}},
		{"이름 하나로 붙은 class", ".page.slide .k-title{}", []string{"page", "slide", "k-title"}},
		{"한글", ".배포제한 { }", []string{"배포제한"}},
		{"값의 소수점", ".a { margin: .5em 1.5em; width: calc(1.2em + .3em); font: 1em/1.4 x.y }", []string{"a"}},
		{"주석", "/* .x { } */ .a /* .y */ .b { /* .z{} */ } /* .끝", []string{"a", "b"}},
		{"글자열", `.a::before { content: ".x{} .y {" } .b[title=".z"] { content: '.w {' } .c {}`, []string{"a", "b", "c"}},
		{"글자열 안 따옴표·주석 표시", `.a { content: "\".x{" } .b { content: "/*" } .c { content: '*/' }`, []string{"a", "b", "c"}},
		{"주석 안 따옴표", "/* it's .x{} */ .a { } /* ' */ .b { }", []string{"a", "b"}},
		{"url()", ".a { background: url(img/.x{.y) } .b { background: URL( ../f.z.woff2 ) } .c { src: url(\"a.x{\") }", []string{"a", "b", "c"}},
		{"@media 안", "@media (min-width: 1.5em) { .a { } @supports (x: .y) { .b { } } }", []string{"a", "b"}},
		{"@scope·@import", "@import url(a.x.css);\n@scope (.page) { .a { } }", []string{"a"}},
		{"CSS 중첩", ".a { color: red; .b & { } &.c { margin: .1em; } }", []string{"a", "b", "c"}},
		{"@keyframes 의 %", "@keyframes k { 0% { } 12.5% { top: .5em } }", nil},
		{"이스케이프한 이름은 뺌", `.a\:b { } .\31 0 { } .c { }`, []string{"c"}},
		{"선택자가 아닌 점", "body { } a[href$=x] { }", nil},
	} {
		if got := cssClassNames(c.css); !slices.Equal(got, c.want) {
			t.Errorf("%s: %q, 기대 %q", c.name, got, c.want)
		}
	}
}

// themeWords 는 문법에도 base.css 에도 없고 내장 테마의 CSS 에만 있는 이름이다.
var themeWords = []string{"quest", "dialog", "eyebrow"}

// 아는 이름은 문서가 고른 테마와 상관없이 묶음의 모든 테마에서 모은다 — 테마에만 있는 이름은 어느 테마로 그려도 경고가 없다.
func TestThemeWordsKnownInEveryTheme(t *testing.T) {
	ts := builtin(t)
	for _, w := range themeWords {
		if slices.Contains(mdoc.ContainerNames(), w) || slices.Contains(baseClassNames(), w) {
			t.Errorf("%s 는 테마에만 있는 이름이 아님 — 시험 준비가 깨졌다", w)
		}
	}
	src := []byte(":::quest\n가\n:::\n\n:::dialog\n나\n:::\n\n:::eyebrow\n머리표\n:::\n\n## 다\n\n:::zzz\n라\n:::\n")
	for _, n := range ts.order {
		v := RenderViewOpts(src, "", ts, n, mdoc.Options{})
		if len(v.Warnings) != 1 || v.Warnings[0].Code != mdoc.WarnUnknownContainer || v.Warnings[0].Line != 15 || v.Theme != n {
			t.Errorf("테마 %s: 경고 %+v — 15줄의 zzz 하나여야 한다", v.Theme, v.Warnings)
		}
	}
}

// base.css 만 쓰는 이름도 안다 — 쪽 나눔(::: {.page-break})이 그렇다.
func TestBaseCSSWordsKnown(t *testing.T) {
	ts := builtin(t)
	for _, n := range ts.order {
		if slices.Contains(cssClassNames(ts.byName[n].CSS), "page-break") {
			t.Errorf("page-break 를 테마 %s 도 씀 — 시험 준비가 깨졌다", n)
		}
	}
	r, err := Check([]byte("가\n\n::: {.page-break}\n:::\n\n나\n"), "", ts)
	if err != nil || len(r.Warnings) != 0 {
		t.Errorf("%v %+v", err, r.Warnings)
	}
}

// 아는 이름 가운데 speaker·notes 와 가까운(mdoc/typo.go 의 기준) 다른 이름이 없다 — 있으면 노트 이름을 그 이름으로 잘못 적어도 경고가 없다.
// 「의 오타?」 가 붙거나 발표자 노트의 오타(speaker-exposed)로 알리는지로 가까움을 본다.
func TestKnownNamesNotNearNotes(t *testing.T) {
	notes := []string{"speaker", "notes"}
	near := func(name string) bool {
		r, err := mdoc.Render([]byte(":::"+name+"\n:::\n"), mdoc.Options{ContainerNames: notes})
		if err != nil {
			t.Fatal(err)
		}
		return len(r.Warnings) > 0 && (r.Warnings[0].Code == mdoc.WarnSpeakerExposed || strings.HasSuffix(r.Warnings[0].Message, " 의 오타?"))
	}
	for _, n := range []string{"speakr", "note", "Notes"} { // 판정이 살아 있는지
		if !near(n) {
			t.Errorf("%s 를 가깝다고 보지 않음 — 시험 준비가 깨졌다", n)
		}
	}
	for _, n := range builtin(t).containerNames() {
		if !slices.Contains(notes, n) && near(n) {
			t.Errorf("아는 이름 %q 가 speaker·notes 와 가까움 — 오타를 잡지 못한다. CSS 의 이름을 바꾼다", n)
		}
	}
}

// 아는 이름은 테마 묶음마다 한 번만 뽑는다. 문법의 이름이 앞이고 겹치지 않는다.
func TestContainerNamesOncePerThemes(t *testing.T) {
	ts := builtin(t)
	a := ts.containerNames()
	grammar := mdoc.ContainerNames()
	if len(a) < 100 || !slices.Equal(a[:len(grammar)], grammar) {
		t.Fatalf("아는 이름 %d 개, 앞 %v", len(a), a[:min(len(a), len(grammar))])
	}
	if s := slices.Sorted(slices.Values(a)); len(slices.Compact(s)) != len(a) {
		t.Error("겹친 이름이 있음")
	}
	ts.byName[ts.order[0]].CSS += "\n.later-word { }"
	if b := ts.containerNames(); &a[0] != &b[0] || slices.Contains(b, "later-word") {
		t.Error("같은 묶음에서 다시 뽑음")
	}
	if slices.Contains(builtin(t).containerNames(), "later-word") {
		t.Error("다른 묶음의 이름이 섞임")
	}
}

// 사용자 테마의 CSS 가 쓰는 이름은 그 테마를 읽어 들인 묶음에서만 안다.
func TestUserThemeWordKnown(t *testing.T) {
	src, err := os.ReadFile(filepath.Join("..", "themes", "samples", "acme", "template.md"))
	if err != nil {
		t.Fatal(err)
	}
	with, err := LoadCheckThemes(filepath.Join("..", "themes", "samples"))
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct {
		ts   *Themes
		want bool
	}{{with, false}, {builtin(t), true}} {
		r, err := Check(src, "", c.ts)
		if err != nil {
			t.Fatal(err)
		}
		if got := slices.ContainsFunc(r.Warnings, func(w CheckWarning) bool { return w.Code == mdoc.WarnUnknownContainer }); got != c.want {
			t.Errorf("acme 견본의 :::confidential 경고 %v, 기대 %v: %+v", got, c.want, r.Warnings)
		}
	}
	// 그리는 묶음에 없는 테마라도 그 이름을 넘기면(ContainerNames) 이름은 안다 — 테마는 여전히 모른다
	names := with.ContainerNames()
	v := RenderViewOpts(src, "", builtin(t), "", mdoc.Options{ContainerNames: names})
	if len(v.Warnings) != 1 || v.Warnings[0].Code != WarnUnknownTheme {
		t.Errorf("acme 의 이름을 넘긴 렌더의 경고 %+v", v.Warnings)
	}
	if names[0] = "바꿈"; with.containerNames()[0] == "바꿈" {
		t.Error("넘겨받은 목록을 고치자 묶음의 것이 바뀜")
	}
}

// Check 는 모르는 이름을 error 로, 남은 할 일을 info 로, 나머지를 warning 으로 싣는다. 지금까지의 칸(code·line·message)은 그대로고 severity 가 뒤에 붙는다.
// 코드·HTML 주석 안의 :::이름 은 보지 않는다.
func TestCheckSeverity(t *testing.T) {
	src := "---\ntheme: 없는테마\n---\n\n:::note\n가\n:::\n\n> [!TODO]\n> 남은 일\n\n```\n:::zzz\n:::\n```\n\n`:::zzz`\n\n<!--\n:::zzz\n-->\n\n    :::zzz\n\n글\n:::zzz\n"
	r, err := Check([]byte(src), "", builtin(t))
	if err != nil {
		t.Fatal(err)
	}
	b, err := json.Marshal(r.Warnings)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{
		`{"code":"unknown-container","line":5,"message":":::note 는 모르는 컨테이너 이름 — notes 의 오타?","severity":"error"}`,
		`{"code":"todo-left","line":9,"message":"`, `"severity":"info"}`,
		`{"code":"unknown-theme","line":0,"message":"모르는 테마 \"없는테마\" — `, `"severity":"warning"}`,
	} {
		if !strings.Contains(string(b), want) {
			t.Errorf("%s 가 없음: %s", want, b)
		}
	}
	if len(r.Warnings) != 3 {
		t.Errorf("경고 %d 개, 기대 3: %s", len(r.Warnings), b)
	}
}

// 쓸 수 없는 테마의 경고도 심각도가 있다.
func TestBrokenThemeSeverity(t *testing.T) {
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "broken"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "broken", "theme.json"), []byte("{"), 0o644); err != nil {
		t.Fatal(err)
	}
	ts, err := LoadCheckThemes(dir)
	if err != nil {
		t.Fatal(err)
	}
	r, err := Check([]byte("---\ntheme: broken\n---\n\n글\n"), "", ts)
	if err != nil {
		t.Fatal(err)
	}
	if len(r.Warnings) != 1 || r.Warnings[0].Code != WarnUnknownTheme || r.Warnings[0].Severity != mdoc.SeverityWarning {
		t.Errorf("경고 %+v", r.Warnings)
	}
}

// Check 는 발표자 노트 안의 모르는 이름도 알린다 — 노트의 글(이름 포함)은 결과에 없다. 렌더 옵션 Speaker 를 끈 화면에는 나오지 않는다.
func TestCheckInsideSpeaker(t *testing.T) {
	src := []byte(":::speaker\n::::sekret\nsekret\n::::\n:::\n")
	r, err := Check(src, "", builtin(t))
	if err != nil {
		t.Fatal(err)
	}
	want := []CheckWarning{{Code: mdoc.WarnUnknownContainer, Line: 2, Message: "발표자 노트 안 — 모르는 컨테이너 이름", Severity: mdoc.SeverityError}}
	if !slices.Equal(r.Warnings, want) {
		t.Errorf("경고 %+v, 기대 %+v", r.Warnings, want)
	}
	if b, err := json.Marshal(r); err != nil || strings.Contains(string(b), "sekret") {
		t.Errorf("검사 결과에 노트 글: %v %s", err, b)
	}
	if v := RenderViewOpts(src, "", builtin(t), "", mdoc.Options{}); len(v.Warnings) != 0 {
		t.Errorf("Speaker 를 끈 렌더의 경고 %+v", v.Warnings)
	}
}

// 명세의 글과 예제(spec/*.md·견본·내장 테마의 견본)에는 모르는 이름이 없다. 일부러 틀린 예는 코드 블록·인라인 코드 안에만 있다.
func TestSpecHasNoUnknownContainer(t *testing.T) {
	ts := builtin(t)
	n := 0
	for _, dir := range []string{"../spec", "../themes"} {
		err := filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() || !strings.HasSuffix(p, ".md") || strings.Contains(filepath.ToSlash(p), "themes/samples/") {
				return err
			}
			src, err := os.ReadFile(p)
			if err != nil {
				return err
			}
			n++
			docs := []string{string(src)}
			docs = append(docs, markdownBlocks(string(src))...)
			for _, doc := range docs {
				r, err := Check([]byte(doc), "", ts)
				if err != nil {
					return err
				}
				for _, w := range r.Warnings {
					if w.Code == mdoc.WarnUnknownContainer && !strings.Contains(doc, ":::confidential") { // 회사 테마의 자기 어휘 예(spec/themes.md 5장)
						t.Errorf("%s: %+v\n%.200s", p, w, doc)
					}
				}
			}
			return nil
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	if n < 5 {
		t.Errorf("md 를 %d 개만 봄", n)
	}
}

// markdownBlocks 는 g 의 ```markdown(백틱 셋 이상) 블록의 안이다.
func markdownBlocks(g string) []string {
	var out []string
	lines := strings.Split(g, "\n")
	for i := 0; i < len(lines); i++ {
		fence, ok := strings.CutSuffix(lines[i], "markdown")
		if !ok || len(fence) < 3 || strings.Trim(fence, "`") != "" {
			continue
		}
		var body []string
		for i++; i < len(lines) && lines[i] != fence; i++ {
			body = append(body, lines[i])
		}
		out = append(out, strings.Join(body, "\n")+"\n")
	}
	return out
}
