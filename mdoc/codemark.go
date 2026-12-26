package mdoc

import (
	"encoding/json"
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/yuin/goldmark/ast"
)

// 코드 블록 글자 강조(itda-hyve#1173): 펜스 줄에 mark="글자" 를 적으면 pre 에 data-mark 속성(JSON 문자열 배열)을 달고 화면
// (codelines.js — 그 글자 구간을 span.codemark 로 감싼다, base.css 형광펜 바탕)이 블록 안의 같은 글자를 칠한다. 줄 강조 {…}·흐리기
// dim= 가 줄 단위라면 이것은 한 줄 안의 낱말 단위다 — 로그의 pod 이름·명령의 인자처럼 긴 줄에서 한 군데를 가리킬 때 쓴다.
//
//	```bash mark="tracker-5c8686c7b6-vcqvd"     ```log mark='ERROR' mark="timeout"     ```text mark=pod-1
//
// 표기는 Expressive Code 의 펜스 속성 mark="…" 관례다(줄 강조 {1,3-5} 가 Docusaurus·VitePress 관례인 것과 같은 근거). 따옴표 규칙은
// title= 과 같다 — "…"·'…'(공백을 품을 수 있다)·따옴표 없는 값(공백·따옴표 앞까지). 낱말 경계·다른 낱말의 따옴표 값 건너뛰기는
// src=(codetitle.go srcWord)와 같다(title="a mark=b" 안은 낱말이 아니다). 여러 번 쓸 수 있고 적은 차례를 지키며 같은 값은 한 번만
// 낸다. 값 안의 {…} 는 줄 강조가 아니고(hlProtected), 값 안의 title=… 은 파일명이 아니다(titleWord).
//
// 상한: 블록당 maxCodeMarks 개, 값 하나 1~maxCodeMarkLen 글자(룬). 넘는 것·빈 값은 경고하고 버린다. 블록 코드 글자(src= 블록이면
// 불러온 글자)에 대소문자 구분 그대로 일치하는 곳이 없는 값은 경고한다(오타 알림 — 값은 그래도 낸다). 그림이 된 mermaid·수식에는
// 내지 않고 경고한다(그리지 못해 코드로 남으면 보통 코드 블록처럼 낸다). 강조도 속성값일 뿐 코드 글자(textContent·복사·검색)에
// 들어가지 않는다. 다른 뷰어는 이 낱말을 무시한다.

// codeMarkPrefix 는 펜스 낱말 이름(= 까지)이다.
const codeMarkPrefix = "mark="

const (
	// maxCodeMarks 는 블록 하나의 mark= 값 상한이다(같은 값을 한 번으로 센 뒤). 화면(codelines.js MAX_MARKS)과 같은 값.
	maxCodeMarks = 16
	// maxCodeMarkLen 은 mark= 값 하나의 길이 상한이다(룬). 화면(codelines.js MAX_MARK_LEN — 코드 포인트)과 같은 값.
	maxCodeMarkLen = 200
)

// codeMarkWord 는 info string 의 mark= 낱말 하나다. rng 는 낱말 전체(mark= 부터 값 끝 — 닫는 따옴표 포함)의 원문 범위다.
type codeMarkWord struct {
	val string
	rng [2]int
}

// codeMarkWords 는 info string 의 mark= 낱말을 원문 차례로 돌려준다. 따옴표가 닫히지 않으면 그 낱말은 빈 값이고 범위는 줄 끝까지다
// (srcWord 와 같다 — 줄 끝까지가 그 속성의 값이다).
func codeMarkWords(s string) []codeMarkWord {
	var out []codeMarkWord
	i := 0
	for i < len(s) {
		r, sz := utf8.DecodeRuneInString(s[i:])
		if unicode.IsSpace(r) {
			i += sz
			continue
		}
		if strings.HasPrefix(s[i:], codeMarkPrefix) {
			start := i
			j := i + len(codeMarkPrefix)
			if j < len(s) && (s[j] == '"' || s[j] == '\'') {
				q := s[j]
				k := strings.IndexByte(s[j+1:], q)
				if k < 0 {
					return append(out, codeMarkWord{rng: [2]int{start, len(s)}})
				}
				out = append(out, codeMarkWord{val: s[j+1 : j+1+k], rng: [2]int{start, j + 2 + k}})
				i = j + 2 + k
				continue
			}
			k := j
			for k < len(s) {
				r2, sz2 := utf8.DecodeRuneInString(s[k:])
				if unicode.IsSpace(r2) || r2 == '"' || r2 == '\'' {
					break
				}
				k += sz2
			}
			out = append(out, codeMarkWord{val: s[j:k], rng: [2]int{start, k}})
			i = k
			continue
		}
		for i < len(s) { // 그 밖의 낱말 — 따옴표 구간을 통째로 지나간다
			if c := s[i]; c == '"' || c == '\'' {
				if j := strings.IndexByte(s[i+1:], c); j >= 0 {
					i += j + 2
					continue
				}
				return out // 닫히지 않은 따옴표 — 줄 끝까지가 그 속성의 값이다
			}
			r2, sz2 := utf8.DecodeRuneInString(s[i:])
			if unicode.IsSpace(r2) {
				break
			}
			i += sz2
		}
	}
	return out
}

// codeMarkRanges 는 info string 원문에서 mark= 낱말들의 범위([시작, 끝) 바이트)다 — 줄 강조 찾기(codehl.go hlProtected)가 그 안의 {…} 를,
// 파일명 찾기(codetitle.go titleWord)가 그 안의 title= 을 낱말로 보지 않게 한다.
func codeMarkRanges(s string) [][2]int {
	ws := codeMarkWords(s)
	out := make([][2]int, len(ws))
	for k, w := range ws {
		out[k] = w.rng
	}
	return out
}

// codeMarkValues 는 info string(줄 강조 {…} 를 뗀 나머지)의 mark= 값을 적은 차례로 돌려준다(정리 전 — 빈 값·상한은 codeMarks 가 본다).
// found 는 낱말이 하나라도 있었는지다.
func codeMarkValues(info string) (vals []string, found bool) {
	ws := codeMarkWords(info)
	for _, w := range ws {
		vals = append(vals, w.val)
	}
	return vals, len(ws) > 0
}

// codeMarks 는 펜스 코드 블록의 data-mark 값(JSON 문자열 배열, 없으면 "")이다. 빈 값·길이 상한·개수 상한은 경고하고 버리고, 코드 글자 text 에
// 없는 값은 경고만 한다. 펜스 줄 번호로 경고한다.
func (r *htmlRenderer) codeMarks(node ast.Node, info codeInfo, text string) string {
	fc, ok := node.(*ast.FencedCodeBlock)
	if !ok || !info.hasMark {
		return ""
	}
	line := r.st.lines.line(fc.Pos())
	var out []string
	seen := map[string]bool{}
	empty, over := 0, 0
	var long []string
	for _, v := range info.marks {
		switch {
		case v == "":
			empty++
		case utf8.RuneCountInString(v) > maxCodeMarkLen:
			long = append(long, shortMark(v))
		case seen[v]:
		case len(out) >= maxCodeMarks:
			over++
		default:
			seen[v] = true
			out = append(out, v)
		}
	}
	if empty > 0 {
		r.st.warn(line, WarnCodeMarkEmpty, fmt.Sprintf("코드 글자 강조 mark= 의 빈 값 %d개를 버림 — 칠할 글자를 따옴표 안에 적습니다(`mark=\"글자\"`)", empty))
	}
	for _, v := range long {
		r.st.warn(line, WarnCodeMarkTooLong, fmt.Sprintf("코드 글자 강조 `%s` 가 %d글자를 넘어 버림", v, maxCodeMarkLen))
	}
	if over > 0 {
		r.st.warn(line, WarnCodeMarkTooMany, fmt.Sprintf("코드 글자 강조 mark= 가 블록당 %d개를 넘어 뒤의 %d개를 버림", maxCodeMarks, over))
	}
	for _, v := range out {
		if !strings.Contains(text, v) {
			r.st.warn(line, WarnCodeMarkMissing, fmt.Sprintf("코드 글자 강조 `%s` 가 블록 안에 없음 — 대소문자·공백까지 코드 글자와 같게 적습니다", shortMark(v)))
		}
	}
	if len(out) == 0 {
		return ""
	}
	var b strings.Builder
	enc := json.NewEncoder(&b)
	enc.SetEscapeHTML(false) // 속성값으로 쓸 때 attr 가 HTML 이스케이프한다 — JSON 안은 글자 그대로
	if enc.Encode(out) != nil {
		return ""
	}
	return strings.TrimSuffix(b.String(), "\n")
}

// shortMark 는 경고 문구에 넣을 mark= 값이다 — 40글자(룬)를 넘으면 앞 40글자와 「…」, 줄바꿈·` 는 공백·' 로 바꾼다(문구의 `…` 짝을 깨지 않게).
func shortMark(v string) string {
	v = strings.Map(func(r rune) rune {
		switch {
		case r == '`':
			return '\''
		case unicode.IsControl(r):
			return ' '
		}
		return r
	}, v)
	if rs := []rune(v); len(rs) > 40 {
		return string(rs[:40]) + "…"
	}
	return v
}

// codeMarkIgnored 는 그림이 된 mermaid·수식 블록의 mark= 를 경고한다(data-mark 는 내지 않는다).
func (st *state) codeMarkIgnored(fc *ast.FencedCodeBlock, info codeInfo) {
	if info.hasMark {
		st.warn(st.lines.line(fc.Pos()), WarnCodeMarkIgnored, fmt.Sprintf("%s 블록은 그림으로 그려 mark= 를 쓰지 않음", info.lang))
	}
}
