package web

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// 장마다의 노트 줄(slides.js build 의 noteLines — itda-docs#93)과 노트 칸의 발표자 노트 구역(placeNotes 의 speaker): 빈 자리, 빈 자리만 든 노트, 목록·인용·다단·각주·머리표·노트
// 안의 자리, 「(계속)」 장, 이어 만들기(memo)로 그대로 쓴 장의 밀린 줄, 장 안에 남은 자리에 data-line 이 없는 것, 칸 안의 차례와 빈 칸 흡수. 가짜 DOM 위에서 실제 slides.js·pager.js·incr.js 를
// node 로 돌린다(testdata/note_lines.cjs). 소스는 askSource 로 읽는다(ITDA_MARKDOWN_TEST_OVERLAY 뮤테이션이 닿게).
const noteLinesCases = 47

func TestSlideNoteLines(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		if os.Getenv("ITDA_MARKDOWN_STRICT") == "1" {
			t.Fatal("node 가 없어 실행 검사를 할 수 없다 — ITDA_MARKDOWN_STRICT=1(just test·CI)은 node 가 필요하다")
		}
		t.Skip("node 가 없어 실행 검사를 건너뜀")
	}
	runner, _ := filepath.Abs(filepath.Join("testdata", "note_lines.cjs"))
	out, err := exec.Command(node, runner, askSource(t, "slides.js"), askSource(t, "pager.js"), askSource(t, "incr.js")).CombinedOutput()
	if err != nil {
		t.Fatalf("실행 검사 실패: %v\n%s", err, out)
	}
	if !strings.HasSuffix(strings.TrimSpace(string(out)), fmt.Sprintf("NOTELINES DONE cases=%d failed=0", noteLinesCases)) {
		t.Fatalf("사례 %d 개를 모두 마치지 않았다\n%s", noteLinesCases, out)
	}
}

// 공유 보는 화면·웹 뷰어·발표 화면은 발표자 노트를 받는 길이 없고(speaker 라는 이름이 없다), 그 화면들이 보이는 노트는 슬라이드 노트라고 부른다.
func TestSpeakerNotesStayInHost(t *testing.T) {
	for _, name := range []string{"share.html", "share.js", "share.css", "present.js", "present.css", "viewer/index.html", "viewer/viewer.js", "viewer/itda-markdown.js", "viewer/viewer.css"} {
		s := readText(t, filepath.FromSlash(name))
		for _, bad := range []string{"speaker", "발표자 노트"} {
			if strings.Contains(s, bad) {
				t.Errorf("%s 에 %q 가 있음", name, bad)
			}
		}
	}
	if !strings.Contains(readText(t, "present.js"), `el("span", "pr-notes-title", "슬라이드 노트")`) {
		t.Error("발표 노트 칸의 제목이 「슬라이드 노트」 가 아님")
	}
}
