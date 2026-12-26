package page

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/itda-work/itda-markdown/mdoc"
)

// 발표자 노트(mdoc/speaker.go)의 글은 렌더 옵션 Speaker 를 켰을 때만 View.Speaker 에 있고(끄면 json 에 칸 자체가 없다), 여는 줄(SpeakerLines)은 늘
// 있으나 json 에는 없다.
func TestRenderViewOptsSpeaker(t *testing.T) {
	src := []byte("# 가\n\n:::speaker\n비밀[^a]\n\n[^a]: 비밀 각주\n:::\n\n끝\n")
	for _, on := range []bool{false, true} {
		v := RenderViewOpts(src, "", builtin(t), "", mdoc.Options{Speaker: on})
		if v.Error != "" || !slices.Equal(v.SpeakerLines, []int{3}) {
			t.Fatalf("Speaker=%v: 오류 %q 줄 %v", on, v.Error, v.SpeakerLines)
		}
		b, err := json.Marshal(v)
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(string(b), `"speaker":[{"line":3,"html":"`) != on || strings.Contains(string(b), "비밀") != on || strings.Contains(string(b), "SpeakerLines") {
			t.Errorf("Speaker=%v: json %s", on, b)
		}
		var keys map[string]json.RawMessage
		if err := json.Unmarshal(b, &keys); err != nil {
			t.Fatal(err)
		}
		if _, has := keys["speaker"]; has != on {
			t.Errorf("Speaker=%v: json 에 speaker 칸이 있음=%v", on, has)
		}
		v.Speaker = nil
		if b, _ = json.Marshal(v); strings.Contains(string(b), "비밀") {
			t.Errorf("Speaker=%v: speaker 밖 칸에 노트 글 %s", on, b)
		}
	}
}

// 사용자 테마의 CSS 가 쓰는 speaker 와 가까운 이름(.speakers)은 그 테마를 읽어 들인 묶음의 어느 렌더에서도 보통 상자다. 읽어 들이지 않은 묶음에서는
// 발표자 노트의 오타라 Speaker 를 켜지 않은 렌더가 본문을 내지 않는다.
func TestSpeakerNearThemeWord(t *testing.T) {
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "acme"), 0o755); err != nil {
		t.Fatal(err)
	}
	for n, s := range map[string]string{"theme.json": `{"extends":"classic"}`, "theme.css": ".speakers { color: red }\n"} {
		if err := os.WriteFile(filepath.Join(dir, "acme", n), []byte(s), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	with, err := LoadCheckThemes(dir)
	if err != nil {
		t.Fatal(err)
	}
	src := []byte("# 가\n\n:::speakers\n연사 소개\n:::\n")
	for _, c := range []struct {
		ts    *Themes
		known bool
	}{{with, true}, {builtin(t), false}} {
		for _, o := range []mdoc.Options{{}, {DropNotes: true}, {Speaker: true}} {
			v := RenderViewOpts(src, "", c.ts, "", o)
			if got := strings.Contains(v.HTML, `<div class="speakers"`); got != (c.known || o.Speaker) || got == strings.Contains(v.HTML, mdoc.ExposedNotice) {
				t.Errorf("아는 이름=%v %+v: %s", c.known, o, v.HTML)
			}
			if bad := len(v.Warnings) == 1 && v.Warnings[0].Code == mdoc.WarnSpeakerExposed && v.Warnings[0].Line == 3; bad == c.known || c.known && len(v.Warnings) != 0 {
				t.Errorf("아는 이름=%v %+v: 경고 %+v", c.known, o, v.Warnings)
			}
		}
		if r, err := Check(src, "", c.ts); err != nil || (len(r.Warnings) == 0) != c.known {
			t.Errorf("아는 이름=%v: 검사 %v %+v", c.known, err, r.Warnings)
		}
	}
}

// 본문에 나가는 발표자 노트는 검사(Check)와 묶기·공유가 쓰는 렌더 모두에서 심각도 error 이고, 그 렌더의 View 에는 본문 대신 안내만 있다
// (mdoc/speakerexposed.go).
func TestSpeakerExposedIsError(t *testing.T) {
	src := []byte("# 가\n\n요점\n:::speaker\n비밀 글\n:::\n\n끝\n")
	r, err := Check(src, "", builtin(t))
	if err != nil {
		t.Fatal(err)
	}
	if len(r.Warnings) != 1 || r.Warnings[0].Code != mdoc.WarnSpeakerExposed || r.Warnings[0].Line != 4 || r.Warnings[0].Severity != mdoc.SeverityError {
		t.Errorf("검사 결과 %+v", r.Warnings)
	}
	for _, drop := range []bool{false, true} {
		v := RenderViewOpts(src, "", builtin(t), "", mdoc.Options{DropNotes: drop})
		if b, _ := json.Marshal(v); strings.Contains(string(b), "비밀") || strings.Contains(string(b), "요점") || !strings.Contains(v.HTML, mdoc.ExposedNotice) || len(v.TOC) != 0 {
			t.Errorf("DropNotes=%v: 본문이 나감 %s", drop, b)
		}
		ws := v.Warnings
		if len(ws) != 1 || ws[0].Code != mdoc.WarnSpeakerExposed || ws[0].Severity != mdoc.SeverityError {
			t.Errorf("DropNotes=%v: 경고 %+v", drop, ws)
		}
	}
	if v := RenderViewOpts(src, "", builtin(t), "", mdoc.Options{Speaker: true}); !strings.Contains(v.HTML, "비밀 글") || len(v.TOC) != 1 {
		t.Errorf("저자의 창에 본문이 없음: %s", v.HTML)
	}
}
