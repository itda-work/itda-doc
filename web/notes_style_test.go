package web

import (
	"regexp"
	"strings"
	"testing"
)

// 노트 글의 서식(itda-markdown#176): 웹 뷰어·iOS 처럼 viewer.css 를 창 틀로 거는 호스트에서도 노트 글(문서 보기 .sn-body·발표 노트 칸
// .pr-notes-body)의 표·코드·인용이 서식을 갖는지, 발표 노트 칸의 어두운 색(present.css)을 덮지 않는지 본다.
func TestViewerNotesStyle(t *testing.T) {
	css := readText(t, "viewer/viewer.css")
	for _, want := range []string{
		// 표 — 넓은 표는 칸 안에서 가로로 굴린다
		".sn-body table, .pr-notes-body table { border-collapse: collapse; margin: 0.4em 0 0.8em; font-size: 0.92em; max-width: 100%; display: block; overflow-x: auto; }",
		".sn-body :is(th, td), .pr-notes-body :is(th, td) { border: 1px solid #d5d9e0;",
		".sn-body th { background: #eef1f5; font-weight: 600; }",
		// 코드·인용·가로줄·목록·.box
		".sn-body pre, .pr-notes-body pre { font-family: var(--font-mono, ui-monospace, monospace);",
		".sn-body pre code, .pr-notes-body pre code { background: none; padding: 0; font-size: inherit; }",
		".sn-body code, .pr-notes-body code {",
		".sn-body blockquote, .pr-notes-body blockquote { margin: 0.4em 0 0.8em; padding: 0.1em 0 0.1em 0.9em; border-left: 3px solid #cfd5dd;",
		".sn-body hr, .pr-notes-body hr { border: 0; border-top: 1px solid #d5d9e0;",
		".sn-body ul, .sn-body ol, .pr-notes-body ul, .pr-notes-body ol { padding-left: 1.3em;",
		".sn-body .box, .pr-notes-body .box {",
		".sn-body a, .pr-notes-body a { color: #2463d1;",
		// 노트 칸 자체 — 오른쪽 칸은 글만 굴리고, 손잡이·「노트 없음」 칸이 모양을 갖는다
		"#pages.notes-right ~ #notes .slide-note { overflow: hidden; display: flex; flex-direction: column; }",
		"#pages.notes-right ~ #notes .slide-note .sn-body { flex: 1 1 auto; min-height: 0; overflow: auto; }",
		".slide-note[hidden] { display: none !important; }",
		"#pages.notes-right ~ #notes .sn-grip { display: block; }",
		".slide-note.sn-empty { background: transparent; border-style: dashed; }",
	} {
		if !strings.Contains(css, want) {
			t.Errorf("viewer.css 에 %q 가 없다", want)
		}
	}

	// 발표 노트 칸의 어두운 색은 present.css 몫이다 — viewer.css 는 그 위(뒤)에 실리지 않으므로 같은 특이도면 present.css 가 이긴다.
	// viewer.css 의 .pr-notes-body 규칙이 그보다 센 선택자(id·!important)를 쓰거나 th 배경을 직접 칠하면 어두운 바탕에 밝은 칸이 뜬다.
	rule := regexp.MustCompile(`(?s)([^{}]*\.pr-notes-body[^{}]*)\{([^}]*)\}`)
	bare := regexp.MustCompile(`(?s)/\*.*?\*/`).ReplaceAllString(css, "")
	for _, m := range rule.FindAllStringSubmatch(bare, -1) {
		sel, body := m[1], m[2]
		if strings.Contains(body, "!important") {
			t.Errorf("viewer.css 의 노트 칸 규칙이 !important 를 쓴다: %s", strings.TrimSpace(sel))
		}
		for s := range strings.SplitSeq(sel, ",") {
			if strings.Contains(s, ".pr-notes-body") && strings.Contains(s, "#") {
				t.Errorf("viewer.css 의 노트 칸 규칙이 id 선택자를 쓴다: %s", strings.TrimSpace(s))
			}
		}
	}
	if regexp.MustCompile(`\.pr-notes-body th\s*\{`).MatchString(css) {
		t.Error("viewer.css 가 발표 노트 칸의 th 를 직접 칠한다 — 어두운 바탕 색은 present.css 몫이다")
	}

	// present.css 는 어두운 바탕 색만 준다 — 테두리 굵기·꼴은 창 틀(viewer.css)의 :is(th, td) 규칙에서 온다
	pc := readText(t, "present.css")
	for _, want := range []string{
		".pr-notes-body th { background: #232832; font-weight: 600; }",
		".pr-notes-body :is(th, td), .pr-notes-body hr { border-color: #39404b; }",
	} {
		if !strings.Contains(pc, want) {
			t.Errorf("present.css 에 %q 가 없다 — viewer.css 의 노트 칸 규칙과 짝을 다시 확인할 것", want)
		}
	}
}
