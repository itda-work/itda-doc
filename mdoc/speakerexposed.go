package mdoc

import (
	"bytes"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/yuin/goldmark/ast"
)

// 본문에 나가는 발표자 노트(itda-work/itda-docs#93) — speaker-exposed, 심각도 error.
//
// 발표자 노트의 글은 컨테이너가 열려 있는 줄까지만 본문에서 빠진다(speaker.go). 문법대로 읽은 결과가 저자의 뜻과 어긋나 글이 노트 밖에 놓이는
// 자리를 찾아 알린다. 그런 자리가 있으면 Options.Speaker 를 켜지 않은 렌더는 본문 대신 안내만 낸다(mdoc.go parseLimit, nesting.go withheldDoc) —
// 글이 노트 밖에 놓일 수 없는 까닭(문서 끝까지 이어진 노트 — toDocEnd)만 있으면 본문을 낸다. Speaker 를 켠 렌더(저자의 창)는 본문을 그대로 낸다.
// 찾는 것:
//
//	이름을 잘못 적은 노트  speaker 와 가까운 모르는 이름의 상자(:::speakr·:::Speaker·::: {.speakr}) — 보통 상자로 열려 글이 그대로 나간다(missedSpeaker)
//	열리지 않은 노트     여는 줄로 보이는데 발표자 노트로 열리지 않은 줄 — 문단 바로 다음 줄, 여는 줄에 붙은 글, 읽지 못한 속성, 4칸 들여쓰기 …
//	닫히지 않은 노트     닫는 줄에 닿기 전에 감싼 목록 항목·인용이 끝나거나 문서가 끝났다
//	노트 안의 상자       열리지 않았거나, 닫는 줄에 닿기 전에 감싼 블록과 함께 끝났다 — 그 상자의 닫는 줄이 노트를 닫는다
//	짝 없는 :::          노트 뒤에 아무것도 닫지 않은 닫는 줄이 남았다 — 노트가 저자의 생각보다 일찍 닫혔다
//	코드가 된 노트       닫는 펜스를 빠뜨려 닫힌 코드 블록 안에 든 여는 줄 — 문서의 펜스 짝이 어긋났을 때만(oddFence)
//	제목·이미지의 .speaker   노트가 아니다 — class 만 버리고(headings.go dropHeadingNotes, transform.go image) 그대로 그린다
//
// 여는 줄로 보이는 줄은 까닭을 가려 찾지 않고, 제 몫을 한 줄(연 줄)과 보이려고 적은 줄(닫힌 코드 펜스·HTML 주석 안)만 뺀 나머지를 모두 알린다 —
// 앞 블록의 종류마다 규칙을 적으면 빠지는 것이 생긴다. 인라인 코드 안의 줄 머리도 알린다(짝이 어긋난 ` 가 여는 줄을 코드로 삼킨다). 펜스를 둘
// 빠뜨려 짝이 다시 맞는 문서에서는 닫힌 코드 안의 노트가 보이려고 적은 것과 같아 알리지 못한다.

// colonLine 은 콜론 묶음으로 시작하는 원문 줄 하나다.
type colonLine struct {
	line int // 1부터
	kind colonKind
}

type colonKind int

const (
	colonNone    colonKind = iota
	colonClose             // ::: 만
	colonOpen              // ::: 뒤에 이름이나 {…} — 컨테이너를 열려던 줄
	colonSpeaker           // :: 바로 뒤나 ::: 뒤 어느 낱말이든 speaker(가까운 이름 포함), 또는 speaker 가 든 {…} — 발표자 노트를 열려던 줄
)

// colonKindOf 는 줄 l 이 무엇을 하려던 줄로 보이는지다. 콜론 묶음 앞에는 글자(letter)와 ` 가 없어야 한다 — 들여쓰기·인용과 목록 표시·표의
// 칸막이·강조 표시는 지나가고, 글 가운데나 인라인 코드의 ::: 는 보지 않는다. 전각 콜론(：)도 콜론으로 친다.
func colonKindOf(l []byte) colonKind {
	n := 0
	for len(l) > 0 {
		r, w := utf8.DecodeRune(l)
		if r == ':' || r == '：' {
			n++
		} else if n >= 2 {
			break
		} else if r == '`' || unicode.IsLetter(r) {
			return colonNone
		} else {
			n = 0
		}
		l = l[w:]
	}
	if n < 2 {
		return colonNone
	}
	word := bytes.TrimLeftFunc(l, func(r rune) bool { return !isClassRune(r) && r != '`' })
	if end := bytes.IndexFunc(word, func(r rune) bool { return !isClassRune(r) }); end >= 0 {
		word = word[:end]
	}
	brace := bytes.IndexByte(l, '{')
	switch {
	case speakerWord(string(word)), brace >= 0 && speakerAttr(l[brace:]), n >= 3 && namesSpeaker(l, brace):
		return colonSpeaker
	case n >= 3 && len(bytes.TrimSpace(l)) == 0:
		return colonClose
	case n >= 3 && (len(word) > 0 || brace >= 0):
		return colonOpen
	}
	return colonNone
}

// namesSpeaker 는 ::: 뒤의 글 l 에서 {…}(brace 부터, 없으면 -1) 앞의 낱말 가운데 speaker 가 있는지다 — :::notes speaker·:::box,speaker 처럼 두 이름을
// 늘어놓은 줄은 컨테이너로 열리지 않는다. 인라인 코드로 적은 이름(`speaker`)은 글로 본다.
func namesSpeaker(l []byte, brace int) bool {
	if brace >= 0 {
		l = l[:brace]
	}
	return slices.ContainsFunc(bytes.FieldsFunc(l, func(r rune) bool { return !isClassRune(r) && r != '`' }), func(w []byte) bool { return speakerWord(string(w)) })
}

// speakerWord 는 이름 w 가 speaker 이거나 그것을 잘못 적은 것인지다(대소문자·뒤에 붙은 글자, typo.go 의 기준으로 가까운 이름). typo.go 는 ASCII 아닌 글자가
// 든 이름을 견주지 않으므로 먼저 바꾼다 — 전각 글자는 같은 ASCII 글자로, 나머지(ㄴpeaker·speakér)는 어느 글자와도 다른 한 글자(?)로. 문법의 이름
// 가운데 여기 드는 것은 speaker 하나다(containernames_test.go).
func speakerWord(w string) bool {
	const name = "speaker"
	w = strings.Map(func(r rune) rune {
		switch {
		case r >= '！' && r <= '～':
			return r - '！' + '!'
		case r >= utf8.RuneSelf:
			return '?'
		}
		return r
	}, w)
	if len(w) < len(name)-1 {
		return false
	}
	if len(w) >= len(name) && strings.EqualFold(w[:len(name)], name) {
		return true
	}
	_, near := typoSuggestIn([]string{name}, func(s string) string { return s }, w)
	return near
}

// themeWord 는 이름 w 가 부르는 쪽이 넘긴 아는 이름(Options.ContainerNames)인지다 — 테마 CSS 의 .speakers 는 저자가 뜻한 상자이지 speaker 의 오타가
// 아니다. nil 이면 문법의 이름만 아는 이름이다.
func (st *state) themeWord(w string) bool {
	return w != "speaker" && slices.Contains(st.opts.ContainerNames, w)
}

// meansSpeaker 는 컨테이너에 적은 이름 w 가 발표자 노트를 뜻한 것인지다.
func (st *state) meansSpeaker(w string) bool { return speakerWord(w) && !st.themeWord(w) }

var classWordRe = regexp.MustCompile(`[\p{L}\p{N}_-]+`)

// lineKind 는 원문 줄 l 의 colonKindOf 다. speaker 와 가까운 테마의 이름은 다른 상자의 이름으로 읽는다.
func (st *state) lineKind(l []byte) colonKind {
	k := colonKindOf(l)
	if k == colonSpeaker {
		k = colonKindOf(classWordRe.ReplaceAllFunc(l, func(w []byte) []byte {
			if speakerWord(string(w)) && st.themeWord(string(w)) {
				return []byte("box")
			}
			return w
		}))
	}
	return k
}

var (
	// quotedAttrRe 는 key="값" 이다. class 말고는 값의 speaker 가 노트를 뜻하지 않는다(title="smart speaker").
	quotedAttrRe  = regexp.MustCompile(`([\p{L}\p{N}_-]+)\s*=\s*(?:"[^"]*"|'[^']*')`)
	speakerAttrRe = regexp.MustCompile(`(?i)class\s*=[^}]*speaker`)
	// classValueRe 는 {…} 안의 class= 와 그 뒤다 — 따옴표를 빠뜨렸거나 닫지 않았을 수 있어 값의 끝을 가리지 않는다.
	classValueRe = regexp.MustCompile(`(?i)class\s*=[^}]*`)
	// attrWordRe 는 {…} 안의 .class 와 점을 빠뜨린 낱말이다.
	attrWordRe = regexp.MustCompile(`[{.\s][\p{L}\p{N}_-]+`)
	// speakerClassRe 는 읽지 못한 {…} 안의 class speaker 다(speakerClass).
	speakerClassRe = regexp.MustCompile(`(?i)(?:\.|class\s*=\s*["']?(?:[^"'}]*\s)?)speaker(?:[^\p{L}\p{N}_-]|$)`)
)

// withoutValues 는 {…} 글 s 에서 class 말고의 key="값" 을 뺀 것이다.
func withoutValues(s []byte) []byte {
	return quotedAttrRe.ReplaceAllFunc(s, func(m []byte) []byte {
		if len(m) > 5 && strings.EqualFold(string(m[:5]), "class") {
			return m
		}
		return nil
	})
}

// speakerAttr 는 {…} 로 시작하는 글 s 가 speaker(가까운 이름 포함)를 class 로 붙이려던 것인지다 — {.speaker}·{class="speaker"}·점을 빠뜨린 {speaker}.
func speakerAttr(s []byte) bool {
	s = withoutValues(s)
	return speakerAttrRe.Match(s) ||
		slices.ContainsFunc(attrWordRe.FindAll(s, -1), func(w []byte) bool { return speakerWord(string(w[1:])) }) ||
		slices.ContainsFunc(classWordRe.FindAll(bytes.Join(classValueRe.FindAll(s, -1), []byte(" ")), -1), func(w []byte) bool { return speakerWord(string(w)) })
}

// missedSpeaker 는 보통 상자로 열린 컨테이너 n 이 발표자 노트로 적으려던 것인지다 — 이름이나 class 가 speaker 의 오타이거나(meansSpeaker), 속성이
// 틀렸다: class="speaker" 는 class 가 아니라 data-class 로 나가고, {#id.speaker} 는 통째로 id 다. class= 의 값은 낱말마다 본다(class=“speakr”·class=.speakr).
func (st *state) missedSpeaker(n *Container) bool {
	if n.speaker {
		return false
	}
	class, _ := n.Attrs.get("class")
	return slices.ContainsFunc(n.classes(), st.meansSpeaker) ||
		slices.ContainsFunc(strings.Split(n.Attrs.ID, ".")[1:], st.meansSpeaker) ||
		slices.ContainsFunc(classWordRe.FindAllString(class, -1), func(c string) bool {
			return st.meansSpeaker(c) || strings.Contains(strings.ToLower(c), "speaker") && !st.themeWord(c)
		})
}

// 원문 줄의 쓰임(lineUses) — 겹칠 수 있다.
const (
	lineDone  = 1 << iota // 컨테이너를 열거나 닫은 줄(노트를 뜻한 보통 상자는 missedSpeaker 가 알린다), HTML 주석 안의 줄
	lineCode              // 들여쓴 코드나 닫히지 않은 코드 펜스 안의 줄 — 노트를 여는 줄이 저자의 뜻과 달리 들 수 있는 코드다
	lineFence             // 닫힌 코드 펜스 안의 줄 — 문서의 펜스 짝이 맞으면(oddFence) 보이려고 적은 줄이다
)

// speakerExposed 는 본문에 나가는 발표자 노트의 경고와, 그 가운데 글이 노트 밖에 놓였을 수 있는 것이 있는지(leaks)다. doc 은 노트의 글을 지우기 전
// 원문을 파싱한 것이고(mdoc.go parseLimit), 변환 전에 부른다. 문구에 원문 조각을 넣지 않는다.
func (st *state) speakerExposed(doc ast.Node) (warns []Warning, leaks bool) {
	warns, leaks = st.exposedNotes(doc)
	if attrs := st.exposedAttrs(doc); len(attrs) > 0 {
		warns, leaks = append(warns, attrs...), true
	}
	return warns, leaks
}

// toDocEnd 는 발표자 노트 n 이 닫히지 않고 문서 끝까지 이어졌는지다 — 여는 줄 뒤가 모두 노트라 본문에 나갈 글이 없다.
func (st *state) toDocEnd(n *Container) bool {
	return !n.closed && (n.innerEnd >= len(st.lines) || len(bytes.TrimSpace(st.src[st.lines[n.innerEnd]:])) == 0)
}

// exposedNotes 는 speakerExposed 가운데 ::: 줄에서 찾는 것이다.
func (st *state) exposedNotes(doc ast.Node) (out []Warning, leaks bool) {
	warn := func(line int, leak bool, msg string) {
		out = append(out, Warning{Line: line, Code: WarnSpeakerExposed, Message: msg})
		leaks = leaks || leak
	}
	for _, n := range st.speakers {
		switch {
		case n.closed:
		case st.toDocEnd(n):
			warn(st.lines.line(n.Pos()), false, "발표자 노트가 닫히지 않아 문서 끝까지 노트로 읽힘 — 닫는 ::: 줄을 넣는다")
		default:
			warn(st.lines.line(n.Pos()), true, "발표자 노트가 닫는 ::: 에 닿기 전에 감싼 블록과 함께 끝나 뒤의 글이 본문에 나감 — 안쪽 줄과 닫는 ::: 를 여는 줄과 같은 칸까지 들여쓴다(인용 안이면 줄마다 >)")
		}
	}

	for _, c := range st.opened {
		line := st.lines.line(c.Pos())
		note := st.speakerBefore(line)
		inside := note != nil && line <= note.innerEnd
		switch {
		case !inside && st.missedSpeaker(c):
			warn(line, true, "발표자 노트의 이름이나 속성을 잘못 적어 보통 상자로 열림 — 글이 본문에 나간다. 여는 줄에 :::speaker 만 적는다(발표자 노트가 아니면 speaker 와 더 다른 이름을 쓴다)")
		case inside && !c.closed && note.closed:
			warn(line, true, fmt.Sprintf("발표자 노트(%d줄) 안의 ::: 상자가 닫는 ::: 에 닿기 전에 감싼 블록과 함께 끝남 — 노트를 닫은 %d줄의 ::: 가 이 상자의 것이면 그 뒤의 글이 본문에 나간다. 상자의 닫는 ::: 를 여는 줄과 같은 칸에 둔다", st.lines.line(note.Pos()), note.endLine))
		}
	}

	var cands []colonLine
	for i, start := range st.lines {
		end := len(st.src)
		if i+1 < len(st.lines) {
			end = st.lines[i+1]
		}
		l := st.src[start:end]
		if !bytes.Contains(l, []byte("::")) && !bytes.Contains(l, []byte("：")) {
			continue
		}
		if k := st.lineKind(l); k == colonSpeaker || k != colonNone && len(st.speakers) > 0 {
			cands = append(cands, colonLine{i + 1, k})
		}
	}
	if len(cands) == 0 {
		return out, leaks
	}
	use, odd := st.lineUses(doc)
	stray := 0
	for _, c := range cands {
		note := st.speakerBefore(c.line)
		inside := note != nil && c.line <= note.innerEnd
		u := use[c.line]
		code := u&(lineCode|lineFence) != 0
		switch {
		case u&lineDone != 0, u&lineFence != 0 && odd == 0:
		case inside && c.kind != colonClose && !code:
			warn(c.line, !st.toDocEnd(note), fmt.Sprintf("발표자 노트(%d줄) 안에서 ::: 상자가 열리지 않음 — 그 상자의 닫는 ::: 가 노트를 먼저 닫아 뒤의 글이 본문에 나갈 수 있다. 상자 앞에 빈 줄을 두고 여는 줄에는 이름과 {…} 만 적는다", st.lines.line(note.Pos())))
		case inside:
		case c.kind == colonSpeaker && u&lineFence != 0:
			warn(c.line, true, fmt.Sprintf("발표자 노트를 여는 줄이 코드 블록 안에 있고 문서의 코드 펜스 짝이 %d줄에서 어긋남 — 앞에서 닫는 펜스를 빠뜨렸으면 노트의 글이 코드로 본문에 나간다. 빠진 닫는 펜스를 넣는다(펜스까지 보이려는 코드 블록이면 바깥 펜스를 안의 것보다 길게 적는다)", odd))
		case c.kind == colonSpeaker:
			warn(c.line, true, "발표자 노트로 열리지 않아 글이 본문에 나감 — 앞에 빈 줄을 두고, 4칸 이상 들여쓰지 않고, 한 줄에 :::speaker 만 적는다(문법을 보이려는 줄이면 ``` 코드 블록에 넣는다)")
		case c.kind == colonClose && !code && stray == 0 && note != nil:
			stray = c.line
		}
	}
	if stray > 0 && len(out) == 0 { // 까닭을 짚은 것이 있으면 짝 없는 줄은 그 결과다. 여럿이면 첫 줄만 — 고친 뒤 다시 그리면 남은 것이 드러난다
		note := st.speakerBefore(stray)
		warn(stray, true, fmt.Sprintf("짝 없는 ::: — 앞의 발표자 노트(%d줄)가 %d줄에서 닫혔다. 이 줄에서 닫으려던 것이면 그 사이의 글이 본문에 나간다", st.lines.line(note.Pos()), note.endLine))
	}
	return out, leaks
}

var (
	// 제목 끝의 {…} 와 이미지 바로 뒤의 {…}. 속성으로 읽히는 자리(headings.go headingAttrRe·transform.go image)보다 넓다 — 제목에 붙여 적은 것,
	// 이미지에서 띄어 적은 것은 글자로 보이지만 노트로 적으려던 것이다. 이스케이프(\{)한 것은 글자로 적은 것이라 보지 않는다.
	headingBraceRe = regexp.MustCompile(`(?:^|[^\\])\{([^{}]*)\}[ \t]*$`)
	imageBraceRe   = regexp.MustCompile(`^[ \t]*\{([^{}\n]*)\}`)
)

// speakerClass 는 제목·이미지의 {…} 안쪽 글 s 가 class speaker 를 붙이려던 것인지다 — .speaker 와 class="speaker", 앞에 붙여 적은 #id.speaker.
// 대소문자는 가리지 않는다. 가까운 이름(.speakers)은 아니다 — 제목·이미지의 class 는 테마의 것일 수 있다.
func speakerClass(s []byte) bool {
	a, err := parseAttrs(string(s))
	if err != nil {
		return speakerClassRe.Match(withoutValues(s))
	}
	v, _ := a.get("class")
	return slices.ContainsFunc(append(strings.Fields(v), a.Classes...), func(c string) bool { return strings.EqualFold(c, "speaker") }) ||
		speakerClassRe.MatchString(a.ID)
}

// exposedAttrs 는 발표자 노트 밖의 제목·이미지에 붙은 {.speaker} 의 경고다(줄마다 하나).
func (st *state) exposedAttrs(doc ast.Node) []Warning {
	if !bytes.Contains(bytes.ToLower(st.src), []byte("speaker")) {
		return nil
	}
	var out []Warning
	last := 0
	_ = ast.Walk(doc, func(n ast.Node, entering bool) (ast.WalkStatus, error) {
		if !entering {
			return ast.WalkContinue, nil
		}
		var m [][]byte
		msg := ""
		switch n := n.(type) {
		case *ast.Heading:
			if k := n.Lines().Len(); k > 0 {
				seg := n.Lines().At(k - 1)
				m = headingBraceRe.FindSubmatch(seg.Value(st.src))
				msg = "제목의 .speaker 는 발표자 노트가 아니라 제목과 뒤의 글이 본문에 나감 — 글을 :::speaker 와 ::: 로 감싼다"
			}
		case *ast.Image:
			if t, ok := n.NextSibling().(*ast.Text); ok {
				m = imageBraceRe.FindSubmatch(st.src[t.Segment.Start:])
				msg = "이미지의 .speaker 는 발표자 노트가 아니라 그림이 본문에 나감 — 그림을 :::speaker 와 ::: 로 감싼다"
			}
		}
		if m == nil || !speakerClass(m[1]) {
			return ast.WalkContinue, nil
		}
		if line := st.lines.line(n.Pos()); line != last && !st.inSpeakerLines(line) {
			last = line
			out = append(out, Warning{Line: line, Code: WarnSpeakerExposed, Message: msg})
		}
		return ast.WalkContinue, nil
	})
	return out
}

var (
	// fenceOpenRe 는 코드 블록 안의 줄이 정보 글(언어 등)이 있는 여는 펜스로 보이는지다 — 목록 표시는 지나간다. 정보 글이 없는 펜스는 닫는 줄이라 안에 없다.
	fenceOpenRe = regexp.MustCompile("^( *(?:(?:[-*+]|[0-9][.)]) +)?)(`{3,}|~{3,})[ \t]*([^ \t\r\n].*)")
	fenceRunRe  = regexp.MustCompile("`{3,}|~{3,}")
)

// oddFence 는 코드 펜스 n 에서 드러난, 문서의 펜스 짝이 어긋난 줄이다(없으면 0). 닫히지 않았으면 그 여는 줄이고, 닫혔으면 안에 있는 여는 펜스 —
// 제 닫는 줄이 n 을 닫을 만큼 길고 덜 들여쓴 것 — 의 줄이다. 어느 쪽이든 앞의 어디선가 닫는 줄이 빠져 여는 줄과 닫는 줄이 뒤바뀌었을 수 있다.
func (st *state) oddFence(n *ast.FencedCodeBlock) int {
	if st.fenceCloses[n] == 0 {
		return st.lines.line(n.Pos())
	}
	open := fenceRunRe.Find(st.src[st.lines[st.lines.line(n.Pos())-1]:])
	for i := range n.Lines().Len() {
		seg := n.Lines().At(i)
		m := fenceOpenRe.FindSubmatch(seg.Value(st.src))
		if m != nil && len(m[1]) <= 3 && m[2][0] == open[0] && len(m[2]) >= len(open) && (open[0] != '`' || !bytes.Contains(m[3], []byte("`"))) {
			return st.lines.line(seg.Start)
		}
	}
	return 0
}

// lineUses 는 원문 줄(1부터)마다의 쓰임과, 코드 펜스의 짝이 어긋난 첫 줄(oddFence, 없으면 0)이다.
func (st *state) lineUses(doc ast.Node) (use []uint8, odd int) {
	use = make([]uint8, len(st.lines)+2)
	for _, c := range st.opened {
		use[st.lines.line(c.Pos())] |= lineDone
		use[c.endLine] |= lineDone // 닫는 줄이 없으면 0 — 쓰지 않는 자리다
	}
	mark := func(n ast.Node, u uint8) {
		for i := range n.Lines().Len() {
			use[st.lines.line(n.Lines().At(i).Start)] |= u
		}
	}
	_ = ast.Walk(doc, func(n ast.Node, entering bool) (ast.WalkStatus, error) {
		if !entering {
			return ast.WalkContinue, nil
		}
		switch n := n.(type) {
		case *ast.FencedCodeBlock:
			if st.fenceCloses[n] > 0 {
				mark(n, lineFence)
			} else {
				mark(n, lineCode)
			}
			if l := st.oddFence(n); l > 0 && (odd == 0 || l < odd) {
				odd = l
			}
		case *ast.CodeBlock:
			mark(n, lineCode)
		case *ast.HTMLBlock:
			if n.HTMLBlockType == ast.HTMLBlockType2 { // <!-- … --> — 닫지 않으면 문서 끝까지다. 어느 쪽이든 그려지지 않는다
				mark(n, lineDone)
			}
		case *ast.RawHTML:
			if strings.HasPrefix(st.rawValue(n), "<!--") {
				for i := 1; i < n.Segments.Len(); i++ { // 첫 줄은 주석 앞의 글이 있다
					use[st.lines.line(n.Segments.At(i).Start)] |= lineDone
				}
			}
		}
		return ast.WalkContinue, nil
	})
	return use, odd
}
