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
//	th·td[data-word-break]     이 칸의 낱말은 쪼개도 된다. 값이 비면 긴 낱말이 있는 칸, "room" 이면 자리가 모자랄 것 같아 푼 칸이다
//	th·td[data-word-nowrap]    이 칸은 <br> 말고는 줄을 바꾸지 않는다(data-word-break 가 함께 있으면 그쪽이 이긴다). 값이 비면 줄마다 한 낱말인 칸,
//	                           "line" 이면 여러 낱말이 든 짧은 칸이다 — 자리를 더 쓰므로 이어보기는 본문 폭이 다 있을 때만 지킨다
//
// data-word-nowrap 이 따로 있는 까닭: WebKit 은 한글이 섞인 글에서 word-break: keep-all 이어도 쉼표·괄호·가운뎃점·빗금 따위의 뒤에서 줄을 바꿔, 지키는
// 칸의 「12,000,000원」 이 「12,/000,/000원」 이 됐다(CSS 의 line-break 값으로는 막지 못한다 — 실측). 낱말 안에 그런 자리가 있는 칸 가운데 줄마다 한
// 낱말인 칸은 늘, 여러 낱말이 든 칸은 가장 긴 줄도 wordKeepMax 안이고 본문 폭에 자리가 남을 때만 단다(「예산 12,000,000원」·「12월 24일(목)」).
// 한계: 그 밖의 여러 낱말 칸(「김철수(팀장), 이영희(과장)」)에서는 낱말이 문장부호 뒤에서 나뉜다 — 낱말마다 표시하려면 칸 글을 요소로 감싸야 해서 하지 않았다.
//
// 너비는 표 글자 크기(em)로 어림한다 — 렌더는 글꼴·테마를 모른다. 쪽·슬라이드에서는 쪽 나눔기(web/pager.js fitQueueWords)가 실제로 재어, 자리가 있으면
// "room" 칸도 지키고 넘치는 표는 표시를 뗀다. 스크립트가 없는 HTML(내보내기·CLI)과 이어보기는 이 어림뿐이다. 칸 안 그림·수식의 너비는 세지 않는다.
const (
	// wordKeepMax 는 지킬 낱말의 상한이다. A4 본문의 표 너비(내장 테마 44~54em)의 약 1/5 로, 한글 11자(「개인정보보호책임자」 9자)·날짜 「2026-12-24(목)」·
	// 금액 「11,604,924원」·전화번호·영문 18자 안팎이 안에 들고 URL·전자우편·파일 경로는 밖이다.
	wordKeepMax = 10.0
	// wordBreakMin·wordRoomMin 은 쪼개도 되는 칸의 최소 너비다(긴 낱말 칸·자리 때문에 푼 칸 — base.css 의 min-width 와 같은 값). 이웃 짧은 열을 지키느라
	// 이 칸이 표시가 없을 때보다 더 잘게 쪼개지지 않게, 낱말이 두 줄에 들 너비로 둔다: 날짜 범위 「2027.1.4.(월)~2027.3.12.(금)」 은 「~」 앞뒤가 8em 안이고,
	// 푼 칸의 낱말은 wordKeepMax 안이라 그 절반이다. 2em 일 때는 3줄이던 날짜 범위가 9줄이 됐다(WebKit 실측).
	wordBreakMin, wordRoomMin = 8.0, wordKeepMax / 2
	// wordTextLong 보다 긴 글(두 줄은 될 글)이 있는 열은 글 열이다. 남는 너비가 글 길이대로 가므로 낱말을 먼저 풀되, 짧은 열을 지키느라 세로로 길어져
	// 한 쪽을 넘지 않게 가장 긴 칸이 wordTextLines 줄(A4 한 쪽은 약 50줄)에 들 너비와 wordTextMin 을 남긴다.
	wordTextLong, wordTextLines, wordTextMin = 20.0, 20.0, 4.0
	// wordCellPad 는 칸 하나의 좌우 안쪽 여백과 선이다(내장 테마 1.2~1.8em).
	wordCellPad = 1.5
	// wordCodeEm·wordCodePad 는 코드 글자 하나(고정폭 — base.css 의 0.88em × 글자 너비 0.6)와 코드 상자 좌우 여백(6pt)의 너비다.
	wordCodeEm, wordCodePad = 0.55, 0.6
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

// wordCell 의 word 는 칸에서 가장 넓은 낱말, line 은 가장 긴 줄(<br> 사이)의 너비다. cut 은 낱말 안에 WebKit 이 줄을 바꿀 수 있는 자리가 있는지다.
type wordCell struct {
	n          ast.Node
	word, line float64
	cut        bool
}

// top 은 지킬 낱말 가운데 가장 넓은 것의 너비다.
func (c *wordCol) top() float64 {
	if len(c.cells) == 0 {
		return 0
	}
	return c.cells[0].word
}

// tableWords 는 표 하나에 위 표시를 단다. 상한을 넘는 낱말이 있는 칸은 쪼개도 되는 칸으로 두고, 열 최소 너비의 합이 놓인 자리를 넘으면 글 열부터, 그다음
// 가장 넓은 열부터(같으면 뒤 열부터) 그 열에서 가장 넓은 칸을 풀어 들어갈 때까지 줄인다. 푼 열도 wordRoomMin 은 차지한다. 다 풀어도 안 들어가면(열이 아주 많은
// 표, 긴 낱말 열이 여럿인 표) 아무것도 달지 않는다 — 표시가 없으면 화면이 글 길이대로 나누므로 어느 칸도 전보다 잘게 부서지지 않는다.
// 남는 자리는 여러 낱말이 든 짧은 칸을 한 줄로 두는 데 쓴다. 단계(s·m·l)는 그 전에 정한다 — 단계가 올라가면 좁은 이어보기에서 짧은 낱말까지 잃는다.
func (st *state) tableWords(t *extast.Table) {
	cols := make([]wordCol, len(t.Alignments))
	var long, freed []wordCell // 긴 낱말이 있는 칸, 자리 때문에 푼 칸
	for r := t.FirstChild(); r != nil; r = r.NextSibling() {
		for i, n := range cells(r) {
			if i >= len(cols) {
				break
			}
			c := &cols[i]
			x, all := st.cellWidths(n)
			if all > wordTextLong {
				c.long, c.floor = true, max(c.floor, wordTextMin, all/wordTextLines)
			}
			if x.word > wordKeepMax {
				long, c.floor = append(long, x), max(c.floor, wordBreakMin)
			} else {
				c.cells = append(c.cells, x)
			}
		}
	}
	for _, c := range cols {
		slices.SortStableFunc(c.cells, func(a, b wordCell) int { return cmp.Compare(b.word, a.word) })
	}
	room, need := st.tableRoom(t), 0.0
	for {
		need = 0
		var next *wordCol // 다음에 풀 열
		for i := range cols {
			c := &cols[i]
			need += max(c.top(), c.floor) + wordCellPad
			if c.top() > max(c.floor, wordRoomMin) && (next == nil || c.long && !next.long || c.long == next.long && c.top() >= next.top()) {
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
			freed = append(freed, next.cells[0])
		}
		next.floor = max(next.floor, wordRoomMin)
	}
	size := "l"
	switch full := need * wordRoom / room; { // 다단 칸 안의 표는 본문 폭으로 고쳐 단계를 정한다
	case full <= wordRoomS:
		size = "s"
	case full <= wordRoomM:
		size = "m"
	}
	t.SetAttributeString("data-words", []byte(size))
	for _, x := range long {
		x.n.SetAttributeString("data-word-break", []byte(""))
	}
	for _, x := range freed {
		x.n.SetAttributeString("data-word-break", []byte("room"))
		x.nowrap(0) // 쪽 나눔기가 되살리면 쓴다
	}
	for i := range cols {
		c, wide := &cols[i], 0.0
		if !c.long {
			for _, x := range c.cells {
				if x.cut && x.line <= wordKeepMax {
					wide = max(wide, x.line)
				}
			}
		}
		more := max(0, wide-max(c.top(), c.floor))
		if need+more > room {
			more, wide = 0, 0
		}
		need += more
		for _, x := range c.cells {
			x.nowrap(wide)
		}
	}
}

// nowrap 은 낱말 안에서 줄이 바뀔 수 있는 칸에 줄바꿈을 막는 표시를 단다 — 줄마다 한 낱말이거나 가장 긴 줄이 wide 안일 때만.
func (x wordCell) nowrap(wide float64) {
	switch {
	case !x.cut:
	case x.line == x.word:
		x.n.SetAttributeString("data-word-nowrap", []byte(""))
	case x.line <= wide:
		x.n.SetAttributeString("data-word-nowrap", []byte("line"))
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

// cellWidths 는 칸의 낱말·줄 너비와 칸 글 전체의 너비다. 낱말은 공백과 <br> 사이다 — word-break: keep-all 이라 한글도 공백에서 줄이 바뀐다. 그림·수식이
// 든 칸은 그 너비를 모르므로 줄을 바꾸지 않을 칸(cut)으로 보지 않는다.
func (st *state) cellWidths(cell ast.Node) (x wordCell, all float64) {
	x.n = cell
	w, line, mark, inline := 0.0, 0.0, false, false // mark 는 바로 앞 글자가 낱말 안의 문장부호·기호인지
	grow := func(em float64) {
		w, line, all = w+em, line+em, all+em
		x.word, x.line = max(x.word, w), max(x.line, line)
	}
	add := func(s []byte, code bool) {
		for _, r := range string(s) {
			em := runeEm(r)
			if code && tableWidth.RuneWidth(r) < 2 {
				em = wordCodeEm
			}
			if r != '\u00a0' && unicode.IsSpace(r) || r == '\u200b' {
				w, line, all, mark = 0, line+em, all+em, false
				continue
			}
			x.cut = x.cut || mark
			mark = !unicode.In(r, unicode.L, unicode.M, unicode.N, unicode.Zs)
			grow(em)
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
			add(v, c.IsRaw())
		case *ast.String:
			add(c.Value, false)
		case *ast.AutoLink:
			add(c.Label(st.src), false)
		case *ast.CodeSpan:
			grow(wordCodePad)
		case *ast.RawHTML:
			if st.rawOK[c] == "<br>" {
				w, line, mark = 0, 0, false
			}
		case *ast.Image, *MathInline:
			w, inline = 0, true
			return ast.WalkSkipChildren, nil
		}
		return ast.WalkContinue, nil
	})
	x.cut = x.cut && !inline
	return x, all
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
