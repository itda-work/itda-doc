package mdoc

import (
	"slices"

	"github.com/yuin/goldmark/ast"
)

// 이 패키지가 더하는 AST 노드. 모두 렌더러(render.go)가 그린다.

// Container 는 ::: 로 연 블록이다(1.5). 안은 보통의 마크다운이다.
type Container struct {
	ast.BaseBlock
	Name  string
	Attrs attrs
	Width string // column 의 width — 길이 형식을 통과한 CSS 값
	// closed 는 닫는 줄로 닫혔는지다. 거짓이면 문서(또는 바깥 블록) 끝에서 닫힌 것이다.
	closed bool
	// closeNext 는 넘긴 닫는 줄을 표시로 받아(container.go Open) 다음 줄에서 닫힌다는 것이다.
	closeNext bool
	// endLine 은 닫는 줄의 원문 줄(1부터)이다. 닫는 줄로 닫히지 않았으면 0 — 블록 범위 읽기(TopBlockAt)와 발표자 노트의 안쪽 줄(speaker.go)이 쓴다.
	endLine int
	// speaker 는 발표자 노트(:::speaker·{.speaker})인지다. 여는 줄에서 정하고(container.go Open), 노트 정리(transform.go notes)가 이름을
	// notes 로 바꾼 뒤에도 남는다. innerEnd·cuts 는 발표자 노트만 채운다 — 안쪽 끝 줄과 Continue 가 받은 줄마다의 자리(speaker.go).
	speaker  bool
	innerEnd int
	cuts     []lineCut
}

var KindContainer = ast.NewNodeKind("Container")

// classes 는 컨테이너 div 에 붙는 class 다 — 이름, 그다음 속성의 class. 렌더(render.go container)와 노트 판정(transform.go
// notes)이 같은 값을 쓴다.
func (n *Container) classes() []string {
	var cs []string
	if n.Name != "" {
		cs = append(cs, n.Name)
	}
	return append(cs, n.Attrs.Classes...)
}

// isNote 는 노트인지다 — 슬라이드 노트(class notes)와 발표자 노트(class speaker). 노트 판정은 모두 이 함수로 한다(transform.go notes·
// headings.go inNotes·todos.go·refscope.go nearestNotes·notes_at.go). 둘이 겹치면 발표자 노트다(speaker 칸).
func (n *Container) isNote() bool { return n.speaker || slices.Contains(n.classes(), "notes") }

// label 은 컨테이너 n 을 경고 문구에 쓰는 이름이다. 발표자 노트의 여는 줄에 적은 다른 이름과, 노트의 이름을 잘못 적은 것(:::speaker첫말 — missedSpeaker)은
// 옮기지 않는다.
func (st *state) label(n *Container) string {
	switch {
	case n.speaker:
		return "speaker"
	case n.Name == "", st.missedSpeaker(n):
		return "{…}"
	}
	return n.Name
}

func (n *Container) Kind() ast.NodeKind { return KindContainer }
func (n *Container) Dump(src []byte, level int) {
	ast.DumpHelper(n, src, level, map[string]string{"Name": n.Name}, nil)
}

// Alert 는 GFM 알림 > [!NOTE] 이다(1.6). 원래 blockquote 의 자식을 그대로 가진다 — 표시 줄에 제목이 있으면 그 앞에
// AlertHeading 하나가 온다.
type Alert struct {
	ast.BaseBlock
	AlertType string // note · tip · important · warning · caution · todo · question
}

var KindAlert = ast.NewNodeKind("Alert")

func (n *Alert) Kind() ast.NodeKind { return KindAlert }
func (n *Alert) Dump(src []byte, level int) {
	ast.DumpHelper(n, src, level, map[string]string{"Type": n.AlertType}, nil)
}

// AlertHeading 은 알림 표시와 같은 줄에 적은 제목이다(> [!NOTE] 제목 — itda-markdown#169). Alert 의 첫 자식이고, 자식은 그 줄의
// 인라인이다(서식이 산다). 제목이 없는 알림에는 이 노드가 없다. 종류 이름(참고·팁 …)은 여기 들지 않는다 — 렌더가 붙인다.
type AlertHeading struct{ ast.BaseBlock }

var KindAlertHeading = ast.NewNodeKind("AlertHeading")

func (n *AlertHeading) Kind() ast.NodeKind         { return KindAlertHeading }
func (n *AlertHeading) Dump(src []byte, level int) { ast.DumpHelper(n, src, level, nil, nil) }

// Heading 은 알림의 제목 노드다(없으면 nil).
func (n *Alert) Heading() *AlertHeading {
	h, _ := n.FirstChild().(*AlertHeading)
	return h
}

// Figure 는 이미지 하나만 있는 문단이다(1.7). 자식은 원래 문단의 인라인이고, 그림 바로 다음의
// Figure: 문단이 FigureCaption 자식으로 옮겨 온다(아래).
type Figure struct {
	ast.BaseBlock
	Caption string // 이미지 title. FigureCaption 자식이 없을 때만 figcaption 이 된다
}

var KindFigure = ast.NewNodeKind("Figure")

func (n *Figure) Kind() ast.NodeKind         { return KindFigure }
func (n *Figure) Dump(src []byte, level int) { ast.DumpHelper(n, src, level, nil, nil) }

// FigureCaption 은 그림 바로 다음의 Figure: 문단이다(1.7, itda-hyve#466). 그림의 마지막 자식으로 옮겨
// <figcaption> 이 된다 — 인라인 서식을 살리는 것은 TableCaption 과 같은 꼴이다.
type FigureCaption struct{ ast.BaseBlock }

var KindFigureCaption = ast.NewNodeKind("FigureCaption")

func (n *FigureCaption) Kind() ast.NodeKind         { return KindFigureCaption }
func (n *FigureCaption) Dump(src []byte, level int) { ast.DumpHelper(n, src, level, nil, nil) }

// PageBreak 는 쪽 나눔이다(1.4). 세 가지 표기가 모두 이것이 된다.
type PageBreak struct{ ast.BaseBlock }

var KindPageBreak = ast.NewNodeKind("PageBreak")

func (n *PageBreak) Kind() ast.NodeKind         { return KindPageBreak }
func (n *PageBreak) Dump(src []byte, level int) { ast.DumpHelper(n, src, level, nil, nil) }

// TOCNav 는 [TOC] 자리다(1.8). 그릴 때 목차를 채운다.
type TOCNav struct{ ast.BaseBlock }

var KindTOCNav = ast.NewNodeKind("TOCNav")

func (n *TOCNav) Kind() ast.NodeKind         { return KindTOCNav }
func (n *TOCNav) Dump(src []byte, level int) { ast.DumpHelper(n, src, level, nil, nil) }

// TodosNav 는 빈 :::todos 자리다(itda-markdown#74, todos.go). 그릴 때 남은 할 일 모음을 채운다.
type TodosNav struct{ ast.BaseBlock }

var KindTodosNav = ast.NewNodeKind("TodosNav")

func (n *TodosNav) Kind() ast.NodeKind         { return KindTodosNav }
func (n *TodosNav) Dump(src []byte, level int) { ast.DumpHelper(n, src, level, nil, nil) }

// TableCaption 은 표 바로 다음의 Table: 문단이다(1.7). 표의 첫 자식으로 옮겨 <caption> 이 된다.
type TableCaption struct{ ast.BaseBlock }

var KindTableCaption = ast.NewNodeKind("TableCaption")

func (n *TableCaption) Kind() ast.NodeKind         { return KindTableCaption }
func (n *TableCaption) Dump(src []byte, level int) { ast.DumpHelper(n, src, level, nil, nil) }

// Pause 는 한 줄 문단 ". . ." 이다(1.12, Pandoc 의 멈춤). 발표에서는 그 자리에서 멈추고(다음 누름에 뒤가 나타난다),
// 문서(A4)에서는 사라진다(화면이 쪽 나눔 전에 뺀다 — 숨김 클래스만으로는 쪽 맨 위 여백 규칙이 어긋난다).
type Pause struct{ ast.BaseBlock }

var KindPause = ast.NewNodeKind("Pause")

func (n *Pause) Kind() ast.NodeKind         { return KindPause }
func (n *Pause) Dump(src []byte, level int) { ast.DumpHelper(n, src, level, nil, nil) }

// Mark 는 형광펜 ==글== 이다(itda-hyve#992, cjk.go cjkMarkParser). raw <mark>글</mark> 과 같은 <mark>…</mark> 로 그린다.
// 자식은 감싼 인라인이다. raw <mark> 는 이 노드가 아니라 짝 맞춘 RawHTML 둘로 남는다(Doc.RawTag).
type Mark struct{ ast.BaseInline }

var KindMark = ast.NewNodeKind("Mark")

func (n *Mark) Kind() ast.NodeKind         { return KindMark }
func (n *Mark) Dump(src []byte, level int) { ast.DumpHelper(n, src, level, nil, nil) }
