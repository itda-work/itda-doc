package mdoc

import (
	"bytes"
	"errors"
	"fmt"
	"slices"
	"sort"
	"strconv"
	"strings"

	"github.com/yuin/goldmark/ast"
	extast "github.com/yuin/goldmark/extension/ast"
	"github.com/yuin/goldmark/parser"
	"github.com/yuin/goldmark/text"
)

// 발표자 노트 :::speaker(itda-work/itda-docs#93).
//
// 발표자 노트의 글은 렌더 결과의 본문(HTML·목차·경고 글·문서 모델)에 어떤 Options 로도 들지 않는다. 변환된 AST 에서 노트를 골라 떼는 대신,
// 첫 파싱으로 발표자 노트가 차지한 줄을 알아낸 뒤 그 안쪽 줄의 글을 지운 원문을 다시 파싱해 그것만 렌더한다(mdoc.go parseLimit). goldmark 은
// 각주 정의를 문서 끝 목록으로 옮기고, 참조 정의를 문서 전역에서 찾고, 빈 줄로 목록 간격을 정한다 — 파싱 뒤에 떼면 그 하나하나를 되돌려야
// 하지만, 글이 없는 원문에서는 나올 것이 없다. 줄 수가 그대로라 줄 번호(data-line·경고)도 그대로다. 발표자 노트가 없는 문서는 한 번만 파싱한다.
//
// 글은 Options.Speaker 가 참일 때만 첫 파싱의 AST 에서 따로 그려 Result.Speaker 에 싣는다(renderSpeakers). 거짓이면 변환도 하지 않으므로
// 발표자 노트 안의 코드 블록 src 파일을 읽지 않는다(Options.ReadInclude 를 부르지 않는다).

// SpeakerNote 는 발표자 노트 하나의 글이다.
type SpeakerNote struct {
	// Line 은 여는 줄의 원문 줄(1부터)이다. 본문 HTML 의 빈 자리 `<div class="notes" data-line="N">` 의 N 과 같다. 빈 자리가 없을 때도
	// 있다 — 바깥의 슬라이드 노트를 뺐거나(Options.DropNotes), 본문에서 닿지 않는 각주 정의 안의 것이다.
	Line int `json:"line"`
	// HTML 은 노트 안쪽의 글이다(감싼 div 없음). 그 노트에서 닿는 각주는 1부터 번호를 매겨 끝에 붙는다. 빈 노트면 "".
	HTML string `json:"html"`
}

// lineCut 은 발표자 노트가 Continue 로 받은 줄 하나다 — line 은 원문 줄(1부터), start 는 조상(인용·목록 등)이 먹고 남은 글의 원문 위치.
type lineCut struct{ line, start int }

// inSpeaker 는 n(자신 포함)이 발표자 노트 안인지다.
func inSpeaker(n ast.Node) bool {
	for ; n != nil; n = n.Parent() {
		if c, ok := n.(*Container); ok && c.speaker {
			return true
		}
	}
	return false
}

// innerEnd 는 발표자 노트 n 의 안쪽 끝 줄이다(container.go Close 가 부른다). 닫는 줄로 닫혔으면 그 앞 줄이고, 아니면 닫히게 한 줄의 앞 줄 또는
// 원문의 마지막 줄이다. 원문의 마지막 줄에서 닫힐 때는 리더의 자리만으로 그 줄이 노트의 것인지 알 수 없다(끝 줄바꿈 없는 마지막 줄을 새
// 블록이 먼저 먹으면 자리가 원문 끝이다) — 노트가 그 줄을 받았거나, 그 줄에서 새로 열린 블록이 없으면(조상을 건너뛴 게으른 이어짐) 노트의 것이다.
func (st *state) innerEnd(n *Container, reader text.Reader, pc parser.Context) int {
	if n.endLine > 0 {
		return n.endLine - 1
	}
	ln, seg := reader.Position()
	line := ln + 1
	if seg.Start < len(st.src) {
		return line - 1
	}
	if k := len(n.cuts); k > 0 && n.cuts[k-1].line == line {
		return line
	}
	for _, b := range pc.OpenedBlocks() {
		if b.Node != ast.Node(n) && st.lines.line(b.Node.Pos()) == line {
			return line - 1
		}
	}
	return line
}

// maskSpeakers 는 발표자 노트의 안쪽 줄을 빈 줄로 바꾼 원문이다. 인용 안의 노트는 줄 머리의 인용 표시(>)만 남긴다 — 그것까지 지우면 인용이
// 끊겨 닫는 줄이 노트에 닿지 않는다. 표시 없이 이어진 줄(게으른 이어짐)은 앞줄의 표시를 이어 쓴다.
func (st *state) maskSpeakers() []byte {
	out := make([]byte, 0, len(st.src))
	at := 0 // 여기까지 옮겼다
	for _, n := range st.speakers {
		open := st.lines.line(n.Pos())
		if n.innerEnd <= open {
			continue
		}
		out = append(out, st.src[at:st.lines[open]]...)
		quote, k := "", 0
		for l := open + 1; l <= n.innerEnd; l++ {
			for ; k < len(n.cuts) && n.cuts[k].line <= l; k++ {
				quote = quoteMarks(st.src[st.lines[n.cuts[k].line-1]:n.cuts[k].start])
			}
			out = append(out, quote...)
			if l < len(st.lines) {
				out = append(out, '\n')
			}
		}
		at = len(st.src)
		if n.innerEnd < len(st.lines) {
			at = st.lines[n.innerEnd]
		}
	}
	return append(out, st.src[at:]...)
}

// quoteMarks 는 줄 머리 b 에서 인용 표시와 그 자리만 남긴 글이다(표시가 없으면 ""). 표시·탭이 아닌 글자는 모두 공백이 된다.
func quoteMarks(b []byte) string {
	keep := bytes.Map(func(r rune) rune {
		if r == '>' || r == '\t' {
			return r
		}
		return ' '
	}, b)
	return strings.TrimRight(string(keep), " \t")
}

// speakerLines 는 발표자 노트의 여는 줄이다(원문 차례).
func (st *state) speakerLines() []int {
	var out []int
	for _, n := range st.speakers {
		out = append(out, st.lines.line(n.Pos()))
	}
	return out
}

// speakerLikeLines 는 발표자 노트로 적으려던 줄일 수 있는 원문 줄이다 — 「:::」 과 「speaker」(대소문자 무관)가 함께 있는 줄, 여는 줄로 보이는
// 줄(speakerexposed.go colonKindOf), speaker 가 든 {…}. 중첩 상한을 넘어 파싱 결과가 없는 문서에서 원문을 보여도 되는지 정하므로 넓게 본다: 코드
// 안의 줄이나 닫힌 뒤의 글도 센다(nesting.go withheldRaw).
func speakerLikeLines(body []byte) []int {
	var out []int
	for i, l := range bytes.Split(body, []byte("\n")) {
		brace := bytes.IndexByte(l, '{')
		if bytes.Contains(l, []byte(":::")) && bytes.Contains(bytes.ToLower(l), []byte("speaker")) || colonKindOf(l) == colonSpeaker ||
			brace >= 0 && speakerAttr(l[brace:]) {
			out = append(out, i+1)
		}
	}
	return out
}

// MaxSpeakerBytesPerDoc 는 문서 하나의 발표자 노트 HTML(SpeakerNote.HTML)의 합이다(바이트). 노트마다 쓴 각주의 정의를 따로 그리므로, 긴 정의
// 하나를 노트 여럿이 함께 쓰면 합이 원문 크기의 제곱으로 는다. 넘는 노트부터는 원문 글자로 둔다(경고 too-complex 한 번 — 원문 글자는 노트끼리
// 겹치지 않아 이 합에 세지 않는다).
const MaxSpeakerBytesPerDoc = 8 << 20

var errSpeakerFull = errors.New("발표자 노트 HTML 의 합이 상한을 넘음")

// capWriter 는 left 바이트까지만 받는다 — 노트 하나가 상한을 넘겨도 그만큼 쌓지 않는다.
type capWriter struct {
	buf  bytes.Buffer
	left int
}

func (w *capWriter) Write(p []byte) (int, error) {
	if len(p) > w.left {
		return 0, errSpeakerFull
	}
	w.left -= len(p)
	return w.buf.Write(p)
}

// renderSpeakers 는 첫 파싱의 AST 에서 발표자 노트만 남겨 변환하고 노트마다 HTML 을 그린다. st 는 첫 파싱의 state, main 은 본문을 다 그린
// state 다 — 노트 안 [TOC]·:::todos 는 본문의 목차·할 일을 보이고, 노트 안 제목·컨테이너의 id 는 본문이 쓴 id 를 비킨다. 수식·그림·코드 강조의
// 문서당 상한은 본문과 따로 센다. 경고와 편집기 토큰은 st 에 모인다(speakerWarnings·speakerTokens 가 걸러 낸다).
func (st *state) renderSpeakers(doc *ast.Document, main *state, mainDoc ast.Node) ([]SpeakerNote, error) {
	st.speakerPass = true
	st.reserved = main.usedIDs(mainDoc)
	list, _ := doc.LastChild().(*extast.FootnoteList)
	if list != nil {
		doc.RemoveChild(doc, list)
	}
	for _, n := range st.speakers {
		n.Parent().RemoveChild(n.Parent(), n)
	}
	doc.RemoveChildren(doc)
	for _, n := range st.speakers {
		doc.AppendChild(doc, n)
	}
	fn := newSpeakerFootnotes(doc, list)
	st.transform(doc)
	st.toc, st.todos = main.toc, main.todos

	out := make([]SpeakerNote, 0, len(st.speakers))
	left, full := MaxSpeakerBytesPerDoc, false
	for _, n := range st.speakers {
		note := SpeakerNote{Line: st.lines.line(n.Pos())}
		if !full {
			html, err := st.renderSpeaker(n, note.Line, fn, left)
			if full = errors.Is(err, errSpeakerFull); full {
				main.warn(note.Line, WarnTooComplex, fmt.Sprintf("발표자 노트를 그린 글의 합이 %dMB 를 넘어 이 노트부터는 원문 글자로 둠", MaxSpeakerBytesPerDoc>>20))
			} else if err != nil {
				return nil, err
			}
			note.HTML = html
			left -= len(html)
		}
		if full {
			note.HTML = st.rawSpeaker(n)
		}
		out = append(out, note)
	}
	return out, nil
}

// renderSpeaker 는 발표자 노트 하나의 HTML 이다. left 바이트를 넘으면 errSpeakerFull.
func (st *state) renderSpeaker(n *Container, line int, fn *speakerFootnotes, left int) (string, error) {
	st.footnotePrefix = []byte("sn" + strconv.Itoa(line) + "-")
	w := capWriter{left: left}
	notes := fn.number(n)
	for c := n.FirstChild(); c != nil; c = c.NextSibling() {
		if err := st.md.Renderer().Render(&w, st.src, c); err != nil {
			return "", err
		}
	}
	if notes != nil {
		if err := st.md.Renderer().Render(&w, st.src, notes); err != nil {
			return "", err
		}
	}
	return w.buf.String(), nil
}

// rawSpeaker 는 발표자 노트의 안쪽 줄을 원문 글자로 둔 HTML 이다(상한을 넘은 노트).
func (st *state) rawSpeaker(n *Container) string {
	open, end := st.lines.line(n.Pos()), len(st.src)
	if n.innerEnd <= open {
		return ""
	}
	if n.innerEnd < len(st.lines) {
		end = st.lines[n.innerEnd]
	}
	return `<pre class="raw-source"><code>` + string(escapeRaw(st.src[st.lines[open]:end])) + "</code></pre>\n"
}

// usedIDs 는 렌더한 본문이 쓴 제목·컨테이너·할 일 id 다.
func (st *state) usedIDs(doc ast.Node) map[string]bool {
	ids := map[string]bool{}
	for id := range st.reserved {
		ids[id] = true
	}
	for _, info := range st.headings {
		ids[info.id] = true
	}
	_ = ast.Walk(doc, func(n ast.Node, entering bool) (ast.WalkStatus, error) {
		if c, ok := n.(*Container); ok && entering && c.Attrs.ID != "" {
			ids[c.Attrs.ID] = true
		}
		return ast.WalkContinue, nil
	})
	return ids
}

// speakerFootnotes 는 발표자 노트마다 따로 매기는 각주다. goldmark 은 각주 번호를 문서 전체에서 매기고 정의를 문서 끝 목록 하나에 모으므로,
// 노트 하나를 그릴 때마다 그 노트에서 닿는 정의만 모아 1부터 다시 매긴다. 같은 정의를 두 노트가 쓰면 두 번 그린다.
type speakerFootnotes struct {
	def map[*extast.FootnoteLink]*extast.Footnote
}

// newSpeakerFootnotes 는 참조마다 정의를 적어 두고, 발표자 노트에서 닿지 않는 정의를 뺀 목록을 doc 끝에 붙인다(변환이 정의 안도 보게).
func newSpeakerFootnotes(doc ast.Node, list *extast.FootnoteList) *speakerFootnotes {
	f := &speakerFootnotes{def: map[*extast.FootnoteLink]*extast.Footnote{}}
	if list == nil {
		return f
	}
	byIndex := map[int]*extast.Footnote{}
	for c := list.FirstChild(); c != nil; c = c.NextSibling() {
		if d, ok := c.(*extast.Footnote); ok {
			byIndex[d.Index] = d
		}
	}
	for _, root := range []ast.Node{doc, list} {
		for _, l := range footnoteLinks(root) {
			f.def[l] = byIndex[l.Index]
		}
	}
	_, reached := f.reach(doc)
	list.RemoveChildren(list)
	for _, d := range reached {
		list.AppendChild(list, d)
	}
	if len(reached) > 0 {
		doc.AppendChild(doc, list)
	}
	return f
}

// footnoteLinks 는 n 안의 각주 참조다(문서 차례).
func footnoteLinks(n ast.Node) []*extast.FootnoteLink {
	var out []*extast.FootnoteLink
	_ = ast.Walk(n, func(n ast.Node, entering bool) (ast.WalkStatus, error) {
		if l, ok := n.(*extast.FootnoteLink); ok && entering {
			out = append(out, l)
		}
		return ast.WalkContinue, nil
	})
	return out
}

// reach 는 root 의 참조와, 거기서 정의를 거쳐 닿는 참조·정의를 만난 차례로 모은다(정의는 한 번씩이라 순환해도 끝난다).
func (f *speakerFootnotes) reach(root ast.Node) (links []*extast.FootnoteLink, defs []*extast.Footnote) {
	links = footnoteLinks(root)
	for i := 0; i < len(links); i++ {
		if d := f.def[links[i]]; d != nil && !slices.Contains(defs, d) {
			defs = append(defs, d)
			links = append(links, footnoteLinks(d)...)
		}
	}
	return links, defs
}

// number 는 노트 n 의 참조와 정의에 1부터 번호를 매기고, 정의의 되돌림 링크를 이 노트의 참조로 다시 단 목록을 돌려준다(각주가 없으면 nil).
func (f *speakerFootnotes) number(n ast.Node) *extast.FootnoteList {
	links, defs := f.reach(n)
	if len(defs) == 0 {
		return nil
	}
	refs := map[*extast.Footnote]int{}
	for _, l := range links {
		d := f.def[l]
		l.Index = slices.Index(defs, d) + 1
		l.RefIndex = refs[d]
		refs[d]++
	}
	for _, l := range links {
		l.RefCount = refs[f.def[l]]
	}
	list := extast.NewFootnoteList()
	list.Count = len(defs)
	for i, d := range defs {
		d.Index = i + 1
		var old []ast.Node
		_ = ast.Walk(d, func(n ast.Node, entering bool) (ast.WalkStatus, error) {
			if _, ok := n.(*extast.FootnoteBacklink); ok && entering {
				old = append(old, n)
			}
			return ast.WalkContinue, nil
		})
		var at ast.Node = d // 되돌림 링크가 있던 자리 — goldmark 이 마지막 문단 끝(없으면 정의 끝)에 달았다
		if len(old) > 0 {
			at = old[0].Parent()
		}
		for _, b := range old {
			b.Parent().RemoveChild(b.Parent(), b)
		}
		for r := range refs[d] {
			b := extast.NewFootnoteBacklink(d.Index)
			b.RefCount, b.RefIndex = refs[d], r
			at.AppendChild(at, b)
		}
		list.AppendChild(list, d)
	}
	return list
}

// speakerBefore 는 원문 줄 line 앞에서 연 발표자 노트 가운데 마지막 것이다(없으면 nil). 노트는 원문 차례이고 겹치지 않는다(가장 바깥 것만 모은다 —
// container.go Open).
func (st *state) speakerBefore(line int) *Container {
	i := sort.Search(len(st.speakers), func(i int) bool { return st.lines.line(st.speakers[i].Pos()) >= line })
	if i == 0 {
		return nil
	}
	return st.speakers[i-1]
}

// inSpeakerLines 는 원문 줄 line 이 발표자 노트의 안쪽 줄인지다. 경고·코드 블록마다 부르므로 노트를 모두 훑지 않는다.
func (st *state) inSpeakerLines(line int) bool {
	n := st.speakerBefore(line)
	return n != nil && line <= n.innerEnd
}

// speakerWarnings 는 발표자 노트 안쪽 줄의 경고다. 문구는 코드마다 정한 글(speakerWarnText)로 바꾼다 — 원래 문구에는 원문 조각(막은 주소·버린
// HTML·이름)이 들 수 있다. Fix 는 indented-close 뿐이고 바꿀 줄의 공백과 ::: 만 담는다(indentclose.go).
func (st *state) speakerWarnings() []Warning {
	type key struct {
		line int
		code string
	}
	var out []Warning
	seen := map[key]bool{} // 두 노트가 함께 쓰는 각주는 두 번 그린다
	for _, w := range st.warns {
		if k := (key{w.Line, w.Code}); seen[k] || !st.inSpeakerLines(w.Line) {
			continue
		} else {
			seen[k] = true
		}
		msg, ok := speakerWarnText[w.Code]
		if !ok {
			msg = "확인할 곳이 있음(" + w.Code + ")"
		}
		out = append(out, Warning{Line: w.Line, Code: w.Code, Message: "발표자 노트 안 — " + msg, Fix: w.Fix})
	}
	return out
}

// plainWarnings 는 문구를 원문 조각이 없는 것으로 바꾼 ws 다(노트 글이 본문에 드러난 문서 — mdoc.go parseLimit). 줄·코드·Fix 는 그대로다.
// speakerWarnText 에 없는 코드의 문구에는 본문의 글이 없다(speaker_test.go TestSpeakerWarnTexts).
func plainWarnings(ws []Warning) []Warning {
	out := slices.Clone(ws)
	for i := range out {
		if msg, ok := speakerWarnText[out[i].Code]; ok {
			out[i].Message = msg
		}
	}
	return out
}

// speakerTokens 는 발표자 노트 안쪽 코드 블록의 편집기 토큰이다(줄마다 하나).
func (st *state) speakerTokens() []EditorCodeBlock {
	var out []EditorCodeBlock
	seen := map[int]bool{}
	for _, b := range st.editorTokens {
		if !seen[b.Line] && st.inSpeakerLines(b.Line) {
			seen[b.Line] = true
			out = append(out, b)
		}
	}
	return out
}

// speakerWarnText 는 발표자 노트 안 경고의 문구다. 원문 조각을 넣지 않는다.
var speakerWarnText = map[string]string{
	WarnRawHTML:           "렌더하지 않은 HTML",
	WarnUnsafeURL:         "막은 링크·이미지 주소",
	WarnRemoteImage:       "불러오지 않은 원격 이미지",
	WarnBadAttribute:      "쓰지 않는 {…} 속성을 버리거나 글자로 둠",
	WarnUnclosedContainer: "::: 가 닫히지 않아 감싼 블록 끝에서 닫음",
	WarnUnknownContainer:  "모르는 컨테이너 이름",
	WarnDuplicateID:       "id 가 다른 id 와 겹침",
	WarnTooComplex:        "강조·링크 표시가 너무 많아 글자로 둠",
	WarnMath:              "그리지 않은 수식이 있거나 수식의 글이 빠짐",
	WarnDiagram:           "그리지 않은 그림이 있거나 그림에서 쓰지 않은 줄이 있음",
	WarnChart:             "그리지 못한 차트(표로 둠)이거나 차트에서 쓰지 않은 값이 있음",
	WarnTildeRange:        "범위로 보이는 ~ 가 취소선이 됨",
	WarnDateList:          "줄 머리 날짜가 번호 목록이 됨",
	WarnListMarker:        "목록 항목에 기호·항목 번호를 글자로 적음",
	WarnIndentedClose:     "::: 가 4칸 이상 들여써져 닫는 줄로 읽히지 않음 — 들여쓰기를 여는 ::: 와 같은 칸으로 줄이고 앞에 빈 줄을 둔다",
	WarnKPIAmbiguous:      ":::kpi 안에 정의 목록과 3열 표가 함께 있음",
	WarnTodosBody:         ":::todos 는 빈 컨테이너로 씁니다 — 보통 상자로 그림",
	WarnNoteRefScope:      "참조의 정의가 다른 노트 안에만 있어 쓰지 않음",
	WarnFigureNoDesc:      "그림에 설명이 없음",

	WarnCodeSrcUnchecked:   "문서 경로를 몰라 코드 블록의 src 를 확인하지 못함",
	WarnCodeSrcMissing:     "코드 블록의 src 파일이 없거나 읽지 못함",
	WarnCodeSrcOutside:     "코드 블록의 src 가 문서 폴더 밖을 가리킴",
	WarnCodeSrcHidden:      "코드 블록의 src 경로에 숨긴 이름이 있음",
	WarnCodeSrcLink:        "코드 블록의 src 가 심볼릭 링크를 거침",
	WarnCodeSrcExt:         "코드 블록의 src 가 불러올 수 없는 확장자임",
	WarnCodeSrcTooLarge:    "코드 블록의 src 파일이 너무 큼",
	WarnCodeSrcNotUTF8:     "코드 블록의 src 파일이 UTF-8 글이 아님",
	WarnCodeSrcNotAllowed:  "코드 블록의 src 가 강의의 files: 에 없음",
	WarnCodeSrcUncommitted: "코드 블록의 src 파일이 커밋에 없음",
	WarnCodeSrcIgnored:     "코드 블록의 src 와 블록 안 글 가운데 하나만 씀",
	WarnCodeSrcEOL:         "코드 블록의 src 파일에 줄 끝이 섞여 있음",
	WarnCodeMarkEmpty:      "코드 블록의 mark= 값이 비어 버림",
	WarnCodeMarkTooLong:    "코드 블록의 mark= 값이 너무 길어 버림",
	WarnCodeMarkTooMany:    "코드 블록의 mark= 값이 너무 많아 뒤의 것을 버림",
	WarnCodeMarkMissing:    "코드 블록의 mark= 값이 코드에 없음",
	WarnCodeMarkIgnored:    "그림·수식 블록의 mark= 는 쓰지 않음",
}
