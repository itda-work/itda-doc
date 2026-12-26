package mdoc

import (
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
)

// 경고 코드의 심각도: unknown-container·speaker-exposed 만 error, todo-left 만 info, 나머지는 이 패키지가 모르는 코드까지 warning 이다.
func TestSeverityOf(t *testing.T) {
	for _, code := range append(warnCodes(t), "unknown-theme", "호스트가-더한-코드", "") {
		want := "warning"
		switch code {
		case "unknown-container", "speaker-exposed":
			want = "error"
		case "todo-left":
			want = "info"
		}
		if got := SeverityOf(code); got != want {
			t.Errorf("%q 의 심각도 %q, 기대 %q", code, got, want)
		}
	}
}

// 안내서의 심각도 표(spec/markdown.md 9장)와 코드의 표가 같다. warning 줄은 코드를 적지 않는다(「나머지 모두」).
func TestEntryGuideSeverities(t *testing.T) {
	row := regexp.MustCompile("(?m)^\\| `([^`]+)` \\| [^|]+ \\| ([^|]+) \\|$")
	code := regexp.MustCompile("`([^`]+)`")
	doc := map[string]string{}
	var levels []string
	for _, m := range row.FindAllStringSubmatch(marked(t, readDoc(t, "markdown.md"), "severities"), -1) {
		levels = append(levels, m[1])
		names := code.FindAllStringSubmatch(m[2], -1)
		if (m[1] == SeverityWarning) != (len(names) == 0) {
			t.Errorf("심각도 %s 의 코드 칸 %q", m[1], m[2])
		}
		for _, n := range names {
			doc[n[1]] = m[1]
		}
	}
	if !slices.Equal(levels, []string{SeverityError, SeverityWarning, SeverityInfo}) {
		t.Errorf("안내서의 심각도 %v", levels)
	}
	for c, s := range doc {
		if severities[c] != s {
			t.Errorf("%s: 안내서 %s, 코드 %q", c, s, severities[c])
		}
	}
	for c, s := range severities {
		if doc[c] != s {
			t.Errorf("%s: 코드 %s, 안내서 %q", c, s, doc[c])
		}
	}
}

// 결과로 나오는 경고는 어느 길이든 심각도가 채워져 있다 — 보통 렌더, 원문으로 보이는 안전 모드, 노트 때문에 원문을 보이지 않는 안내,
// 발표자 노트 안의 경고, frontmatter 만 읽는 ResolveFrontmatter.
func TestWarningsCarrySeverity(t *testing.T) {
	deep := strings.Repeat("> ", MaxNestingDepth+3) + "깊음\n"
	srcs := []string{
		"---\ntoc-depth: 9\n---\n\n:::zzz\n가\n:::\n\n> [!TODO]\n> 남은 일\n\n<b>x</b>\n",
		"---\ntoc-depth: 9\n---\n\n" + deep,
		"---\ntoc-depth: 9\n---\n\n:::speaker\n가\n:::\n\n" + deep,
		":::speaker\n:::zzz\n가\n:::\n\n<b>x</b>\n\n> [!TODO]\n> 남은 일\n:::\n",
	}
	b, err := os.ReadFile(filepath.Join("testdata", "report.md"))
	if err != nil {
		t.Fatal(err)
	}
	srcs = append(srcs, string(b))
	seen := map[string]bool{}
	check := func(what string, ws []Warning) {
		t.Helper()
		if len(ws) == 0 {
			t.Errorf("%s: 경고가 없음 — 시험 준비가 깨졌다", what)
		}
		for _, w := range ws {
			seen[w.Severity] = true
			if w.Severity == "" || w.Severity != SeverityOf(w.Code) {
				t.Errorf("%s: %+v 의 심각도, 기대 %s", what, w, SeverityOf(w.Code))
			}
		}
	}
	for _, src := range srcs {
		check(src[:min(len(src), 40)], render(t, src, Options{ContainerNames: ContainerNames(), Speaker: true}).Warnings)
	}
	_, _, ws := ResolveFrontmatter([]byte(srcs[0]), nil)
	check("ResolveFrontmatter", ws)
	if !seen[SeverityError] || !seen[SeverityWarning] || !seen[SeverityInfo] {
		t.Errorf("견본에서 나온 심각도 %v — 셋이 다 나와야 한다", seen)
	}
}
