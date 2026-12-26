package web

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// 짧은 낱말을 지키는 표(mdoc/tablewords.go 의 data-words)를 쪽 나눔기가 재어 넘치는 표의 표시만 떼는지 실제 paginate 를 레이아웃 대역 위에서 node 로
// 돌려 본다(testdata/pager_words.cjs). 소스는 askSource 로 읽는다(ITDA_MARKDOWN_TEST_OVERLAY 뮤테이션이 닿게).
const pagerWordsCases = 9

func TestPagerWords(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		if os.Getenv("ITDA_MARKDOWN_STRICT") == "1" {
			t.Fatal("node 가 없어 실행 검사를 할 수 없다 — ITDA_MARKDOWN_STRICT=1(just test·CI)은 node 가 필요하다")
		}
		t.Skip("node 가 없어 실행 검사를 건너뜀")
	}
	runner, _ := filepath.Abs(filepath.Join("testdata", "pager_words.cjs"))
	out, err := exec.Command(node, runner, askSource(t, "pager.js")).CombinedOutput()
	if err != nil {
		t.Fatalf("실행 검사 실패: %v\n%s", err, out)
	}
	if !strings.HasSuffix(strings.TrimSpace(string(out)), fmt.Sprintf("WORDS DONE cases=%d failed=0", pagerWordsCases)) {
		t.Fatalf("사례 %d 개를 모두 마치지 않았다\n%s", pagerWordsCases, out)
	}
}

// 짧은 낱말 규칙(base.css): 칸에 거는 값은 모두 :where 안이라 특이도 0(테마의 th·td 규칙이 이긴다)이고, 쪽·이어보기 단계마다 낱말 규칙과 쪼개는 칸의
// 최소 너비(긴 낱말 칸 8em, 푼 칸 5em — mdoc 의 wordBreakMin·wordRoomMin, 같은 값인지는 TestTableWordsMinMatchesCSS)·줄바꿈 금지가 짝으로 있다. 여러 낱말 칸(data-word-nowrap="line")은 쪽과 본문 폭이 다 있는 이어보기에서만 지킨다.
func TestTableWordsCSS(t *testing.T) {
	b, err := os.ReadFile(askSource(t, "base.css"))
	if err != nil {
		t.Fatal(err)
	}
	css := regexp.MustCompile(`(?s)/\*.*?\*/`).ReplaceAllString(string(b), "")
	for _, want := range []string{
		`:where(.page-body:not(.flow-view) table[data-words] :is(th, td):not([data-word-break]), .page-body table[data-words="s"] :is(th, td):not([data-word-break])) { overflow-wrap: break-word; }`,
		`:where(.page-body:not(.flow-view) table[data-words] [data-word-break], .page-body table[data-words="s"] [data-word-break]) { min-width: 8em; }`,
		`:where(.page-body:not(.flow-view) table[data-words] [data-word-break="room"], .page-body table[data-words="s"] [data-word-break="room"]) { min-width: 5em; }`,
		"@container (min-width: 33em) {\n  :where(.page-body.flow-view table[data-words=\"m\"] :is(th, td):not([data-word-break])) { overflow-wrap: break-word; }\n  :where(.page-body.flow-view table[data-words=\"m\"] [data-word-break]) { min-width: 8em; }\n  :where(.page-body.flow-view table[data-words=\"m\"] [data-word-break=\"room\"]) { min-width: 5em; }\n  :where(.page-body.flow-view table[data-words=\"m\"] [data-word-nowrap=\"\"]:not([data-word-break])) { white-space: nowrap; }\n}",
		"@container (min-width: 50em) or ((min-width: 47em) and (min-width: 740px)) {\n  :where(.page-body.flow-view table[data-words=\"l\"] :is(th, td):not([data-word-break])) { overflow-wrap: break-word; }\n  :where(.page-body.flow-view table[data-words=\"l\"] [data-word-break]) { min-width: 8em; }\n  :where(.page-body.flow-view table[data-words=\"l\"] [data-word-break=\"room\"]) { min-width: 5em; }\n  :where(.page-body.flow-view table[data-words] [data-word-nowrap]:not([data-word-break])) { white-space: nowrap; }\n}",
		`:where(.page-body:not(.flow-view) table[data-words] [data-word-nowrap]:not([data-word-break]), .page-body table[data-words="s"] [data-word-nowrap=""]:not([data-word-break])) { white-space: nowrap; }`,
		`.page-body :is(th, td)[data-word-break] { box-sizing: content-box; }`,
	} {
		if !strings.Contains(css, want) {
			t.Errorf("base.css 에 짧은 낱말 규칙이 없음: %s", want)
		}
	}
	for _, line := range strings.Split(css, "\n") {
		if s := strings.TrimSpace(line); strings.Contains(s, "data-word") && !strings.HasPrefix(s, ":where(") && !strings.Contains(s, "box-sizing") {
			t.Errorf("특이도가 0 이 아닌 짧은 낱말 규칙: %s", s)
		}
	}
}
