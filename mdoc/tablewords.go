package mdoc

import (
	"cmp"
	"slices"
	"strconv"
	"strings"
	"unicode"

	"github.com/yuin/goldmark/ast"
	extast "github.com/yuin/goldmark/extension/ast"
	"github.com/yuin/goldmark/util"
)

// 표 칸의 짧은 낱말 지키기. 쪽의 overflow-wrap: anywhere(web/base.css .page)는 긴 URL 이 쪽 밖으로 나가지 않게 하지만 칸의 최소 너비도 한 글자로
// 만들어, 긴 글 열 옆의 「담당자」 가 한 글자씩 세로로 쪼개졌다. 낱말마다 쪼갤지를 CSS 로는 가를 수 없어(overflow-wrap: break-word 로 두면 URL 표·
// 열 많은 표가 쪽을 넘고, max-width 로 막으면 긴 글 열까지 좁아진다 — WebKit 실측) 렌더가 표시하고 CSS 가 따른다:
//
//	table[data-words="s|m|l"]  이 표는 낱말을 쪼개지 않아도 들어간다. 값은 필요한 너비의 단계다 — 좁은 이어보기에서 어디까지 지킬지 CSS 가 고른다
//	th·td[data-word-break]     이 칸의 낱말은 쪼개도 된다(긴 낱말이 있는 칸, 표가 넘치지 않게 푼 칸)
//
// 너비는 표 글자 크기(em)로 어림한다 — 렌더는 글꼴·테마를 모른다. 쪽·슬라이드에서는 쪽 나눔기(web/pager.js fitQueueWords)가 실제로 재어 넘치는 표의
// 표시를 뗀다. 스크립트가 없는 HTML(내보내기·CLI)과 이어보기는 이 어림뿐이다. 칸 안 그림·수식의 너비는 세지 않는다.
const (
	// wordKeepMax 는 지킬 낱말의 상한이다. A4 본문의 표 너비(내장 테마 44~54em)의 약 1/5 로, 한글 11자(「개인정보보호책임자」 9자)·날짜 「2026-12-24(목)」·
	// 금액 「11,604,924원」·전화번호·영문 18자 안팎이 안에 들고 URL·전자우편·파일 경로는 밖이다.
	wordKeepMax = 10.0
	// wordBreakMin 은 쪼개도 되는 칸의 최소 너비다(base.css 의 min-width: 2em 과 같은 값) — 한 글자 폭까지 눌리지 않게.
	wordBreakMin = 2.0
	// wordTextLong 보다 긴 글(두 줄은 될 글)이 있는 열은 글 열이다. 남는 너비가 글 길이대로 가므로 낱말을 먼저 풀되, 짧은 열을 지키느라 세로로 길어져
	// 한 쪽을 넘지 않게 가장 긴 칸이 wordTextLines 줄(A4 한 쪽은 약 50줄)에 들 너비와 wordTextMin 을 남긴다.
	wordTextLong, wordTextLines, wordTextMin = 20.0, 20.0, 4.0
	// wordCellPad 는 칸 하나의 좌우 안쪽 여백과 선이다(내장 테마 1.2~1.8em).
	wordCellPad = 1.5
	// wordRoom 은 본문 폭 표에서 열 최소 너비의 합의 상한이다. 가장 좁은 내장 테마(contrast)는 44em 이지만 칸 여백도 좁다(1.2em).
	wordRoom = 45.0
	// 필요한 너비의 단계: s 는 휴대폰 폭에도, m 은 본문 폭의 2/3 쯤에도 들어간다. base.css 의 @container 문턱이 이 값에서 나왔다.
	wordRoomS, wordRoomM = 19.0, 30.0
)

// wordCol 은 표의 한 열이다. cells 는 낱말을 지킬 칸(가장 넓은 낱말이 넓은 것부터), floor 는 낱말과 상관없이 남길 너비, long 은 글 열이다.
type wordCol struct {
	cells []wordCell
	floor float64
	long  bool
}

type wordCell struct {
	n ast.Node
	w float64
}

// top 은 지킬 낱말 가운데 가장 넓은 것의 너비다.
func (c *wordCol) top() float64 {
	if len(c.cells) == 0 {
		return 0
	}
	return c.cells[0].w
}

// tableWords 는 표 하나에 위 표시를 단다. 상한을 넘는 낱말이 있는 칸은 쪼개도 되는 칸으로 두고, 열 최소 너비의 합이 놓인 자리를 넘으면 글 열부터, 그다음
// 가장 넓은 열부터(같으면 뒤 열부터) 그 열에서 가장 넓은 칸을 풀어 들어갈 때까지 줄인다. 다 풀어도 안 들어가면(열이 아주 많은 표) 아무것도 달지 않는다.
func (st *state) tableWords(t *extast.Table) {
	cols := make([]wordCol, len(t.Alignments))
	var broken []ast.Node
	for r := t.FirstChild(); r != nil; r = r.NextSibling() {
		for i, n := range cells(r) {
			if i >= len(cols) {
				break
			}
			c := &cols[i]
			word, all := st.cellWidths(n)
			if all > wordTextLong {
				c.long, c.floor = true, max(c.floor, wordTextMin, all/wordTextLines)
			}
			if word > wordKeepMax {
				broken, c.floor = append(broken, n), max(c.floor, wordBreakMin)
			} else {
				c.cells = append(c.cells, wordCell{n, word})
			}
		}
	}
	for _, c := range cols {
		slices.SortStableFunc(c.cells, func(a, b wordCell) int { return cmp.Compare(b.w, a.w) })
	}
	room, need := st.tableRoom(t), 0.0
	for {
		need = 0
		var next *wordCol // 다음에 풀 열
		for i := range cols {
			c := &cols[i]
			need += max(c.top(), c.floor) + wordCellPad
			if c.top() > max(c.floor, wordBreakMin) && (next == nil || c.long && !next.long || c.long == next.long && c.top() >= next.top()) {
				next = c
			}
		}
		if need <= room {
			break
		}
		if next == nil {
			return
		}
		for top := next.top(); len(next.cells) > 0 && next.top() == top; next.cells = next.cells[1:] {
			broken = append(broken, next.cells[0].n)
		}
		next.floor = max(next.floor, wordBreakMin)
	}
	size := "l"
	switch full := need * wordRoom / room; { // 다단 칸 안의 표는 본문 폭으로 고쳐 단계를 정한다
	case full <= wordRoomS:
		size = "s"
	case full <= wordRoomM:
		size = "m"
	}
	t.SetAttributeString("data-words", []byte(size))
	for _, n := range broken {
		n.SetAttributeString("data-word-break", []byte(""))
	}
}

// tableRoom 은 표가 놓인 자리의 너비 어림이다. 본문 폭에서 다단 칸은 제 몫(width 의 % 또는 칸 수로 나눈 것)에서 단 사이의 몫을, 목록·인용·상자는 들여쓰기를 뺀다.
func (st *state) tableRoom(n ast.Node) float64 {
	p := n.Parent()
	if p == nil {
		return wordRoom
	}
	room := st.tableRoom(p)
	switch p := p.(type) {
	case *ast.ListItem, *ast.Blockquote, *Alert:
		return room - 2
	case *Container:
		if slices.Contains(p.classes(), "columns") {
			return room
		}
		if !isColumn(p) {
			return room - 2
		}
		if v, ok := strings.CutSuffix(p.Width, "%"); ok {
			if pct, err := strconv.ParseFloat(v, 64); err == nil {
				return room*min(pct, 100)/100 - 1
			}
		}
		count := 0
		for c := p.Parent().FirstChild(); c != nil; c = c.NextSibling() {
			if c, ok := c.(*Container); ok && isColumn(c) {
				count++
			}
		}
		return room/float64(count) - 1
	}
	return room
}

func isColumn(c *Container) bool { return slices.Contains(c.classes(), "column") }

// cellWidths 는 칸에서 가장 넓은 낱말의 너비와 칸 글 전체의 너비다. 낱말은 공백과 <br> 사이다 — word-break: keep-all 이라 한글도 공백에서 줄이 바뀐다.
func (st *state) cellWidths(cell ast.Node) (word, all float64) {
	w := 0.0
	add := func(s []byte) {
		for _, r := range string(s) {
			em := runeEm(r)
			all += em
			if r != '\u00a0' && unicode.IsSpace(r) || r == '\u200b' {
				w = 0
				continue
			}
			w += em
			word = max(word, w)
		}
	}
	_ = ast.Walk(cell, func(c ast.Node, entering bool) (ast.WalkStatus, error) {
		if !entering {
			return ast.WalkContinue, nil
		}
		switch c := c.(type) {
		case *ast.Text:
			v := c.Segment.Value(st.src)
			if !c.IsRaw() {
				v = util.ResolveEntityNames(util.ResolveNumericReferences(util.UnescapePunctuations(v)))
			}
			add(v)
		case *ast.String:
			add(c.Value)
		case *ast.AutoLink:
			add(c.Label(st.src))
		case *ast.RawHTML:
			if st.rawOK[c] == "<br>" {
				w = 0
			}
		case *ast.Image, *MathInline:
			w = 0
			return ast.WalkSkipChildren, nil
		}
		return ast.WalkContinue, nil
	})
	return word, all
}

// runeEm 은 글자 하나의 너비 어림(em)이다. Pretendard 실측(한글 0.86, 굵은 숫자 0.66, 소문자 평균 0.54, 대문자 평균 0.67, W 1.0)보다 조금 넉넉하다.
func runeEm(r rune) float64 {
	switch {
	case unicode.Is(unicode.Mn, r):
		return 0
	case tableWidth.RuneWidth(r) == 2:
		return 0.88
	case strings.ContainsRune("mwMW@%", r):
		return 0.95
	case strings.ContainsRune(" ,.:;'!|·()[]/-", r):
		return 0.4
	case unicode.IsUpper(r):
		return 0.68
	case unicode.IsDigit(r):
		return 0.65
	}
	return 0.55
}
