package page

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"

	"github.com/itda-work/itda-doc/mdoc"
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
