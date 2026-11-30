package mdoc

import (
	"errors"
	"regexp"
	"strings"
	"unicode/utf16"
	"unicode/utf8"

	"github.com/alecthomas/chroma/v2"
	"github.com/alecthomas/chroma/v2/lexers"
	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/text"
)

// 화이트보드 글상자 칠하기(itda-hyve#1122). 화이트보드 표면(web/whiteboard.js)이 코드·md 글상자를 판 배경 테마로 칠하려고 호스트 계약
// ItdaWhiteboardHost.format(req) 으로 부르는 순수 함수다 — 파일·창·네트워크를 모른다.
//
// WbFormat(kind, lang, src) 는 원문 src 의 앞에서부터의 조각 [{ n, k }] 을 돌려준다. n 은 UTF-16 글자 수(화면의 문자열 길이와 같다), k 는 토큰 종류다 —
// 테마와 무관한 분류명이라 색은 표면이 테마 × 종류로 정한다(배경을 바꾸면 다시 칠한다).
//   - kind "code": 코드 블록 구문 강조(render.go codeBlock)와 같은 chroma 렉서로 나누고 종류는 hl-*(chroma 짧은 분류 — editorTokenKind)다.
//     lang 이 chroma 가 아는 이름이면 그 렉서, 비었거나 모르면 lexers.Analyse 로 추정한다(못 고르면 조각 없음). 돌려주는 Lang 은 쓴 렉서의 첫 별명이다.
//   - kind "md": goldmark(CommonMark)로 읽어 제목 md-h1~h6, 굵게 md-b·기울임 md-i·둘 다 md-bi, 코드 조각 md-code, 링크 글 md-link,
//     인용 md-quote, 목록 표지 md-li, 문법 표지(#·**·`·펜스 줄·[]() 등) md-mark, 펜스 코드 안은 그 언어의 hl-* 다. 원문은 바꾸지 않는다(표지도 보인다).
//
// 상한: src 는 WbFormatMaxBytes(64KB — 구문 강조 블록 상한 maxHighlightBlockBytes 와 같다) 바이트까지, lang 은 64 바이트까지(넘으면 없는 것으로 본다).
// 넘는 src·모르는 kind 는 오류다. 같은 입력은 같은 출력이다.

// WbFormatMaxBytes 는 WbFormat 이 받는 원문의 바이트 상한이다.
const WbFormatMaxBytes = maxHighlightBlockBytes

// WbSpan 은 조각 하나다 — N 은 UTF-16 글자 수(1 이상), K 는 토큰 종류(없으면 서식 없음).
type WbSpan struct {
	N int    `json:"n"`
	K string `json:"k,omitempty"`
}

// WbFormatResult 는 WbFormat 의 결과다. Lang 은 code 에서 쓴 렉서의 별명(모르면 "")이다.
type WbFormatResult struct {
	Lang  string   `json:"lang"`
	Spans []WbSpan `json:"spans"`
}

var (
	// ErrWbFormatTooLarge 는 원문이 WbFormatMaxBytes 를 넘는다는 오류다.
	ErrWbFormatTooLarge = errors.New("화이트보드 글상자: 원문이 64KB 를 넘습니다")
	// ErrWbFormatKind 는 kind 가 code·md 가 아니라는 오류다.
	ErrWbFormatKind = errors.New("화이트보드 글상자: kind 는 code·md 만 받습니다")
)

var wbLangRe = regexp.MustCompile(`^[A-Za-z0-9+#._-]{1,32}$`)

// WbFormat 은 글상자 원문을 칠할 조각으로 나눈다(위 머리 주석).
func WbFormat(kind, lang, src string) (WbFormatResult, error) {
	if len(src) > WbFormatMaxBytes {
		return WbFormatResult{}, ErrWbFormatTooLarge
	}
	if len(lang) > 64 {
		lang = ""
	}
	if !utf8.ValidString(src) {
		src = strings.ToValidUTF8(src, "�")
	}
	kinds := make([]string, len(src))
	res := WbFormatResult{}
	switch kind {
	case "code":
		lx := wbLexer(lang, src)
		if lx == nil {
			return WbFormatResult{Spans: []WbSpan{}}, nil
		}
		res.Lang = wbLexerName(lx)
		wbTokens(lx, src, 0, len(src), kinds)
	case "md":
		wbMarkdown(src, kinds)
	default:
		return WbFormatResult{}, ErrWbFormatKind
	}
	res.Spans = wbRuns(src, kinds)
	return res, nil
}

// wbLexer 는 lang 의 렉서다 — 비었거나 모르면 원문으로 추정한다(lexers.Analyse). 못 고르면 nil.
func wbLexer(lang, src string) chroma.Lexer {
	if l := strings.ToLower(strings.TrimSpace(lang)); l != "" && highlightLanguages[l] {
		if lx := lexers.Get(l); lx != nil {
			return lx
		}
	}
	if lang != "" && highlightLanguages[strings.ToLower(lang)] {
		return nil
	}
	if strings.TrimSpace(src) == "" {
		return nil
	}
	if g := wbGuess(src); g != "" {
		if lx := lexers.Get(g); lx != nil {
			return lx
		}
	}
	return lexers.Analyse(src)
}

// wbGuessRules 는 언어 추정의 앞 단계다 — chroma lexers.Analyse 는 흔한 언어를 자주 놓쳐(Go 를 GDScript 로 보는 등) 줄 첫머리 표지로 먼저 본다.
// 차례대로 처음 맞는 것이 이긴다. 맞는 것이 없으면 lexers.Analyse.
var wbGuessRules = []struct {
	lang string
	re   *regexp.Regexp
}{
	{"python", regexp.MustCompile(`(?m)^#!.*\bpython|^\s*(def \w+\(.*\):|from [\w.]+ import |import \w+(\.\w+)*\s*$|class \w+(\(.*\))?:\s*$|if __name__ ==)`)},
	{"go", regexp.MustCompile(`(?m)^package \w+\s*$|^func (\(\w+ \*?\w+\) )?\w+\(|^import \($|:= `)},
	{"rust", regexp.MustCompile(`(?m)^\s*(fn \w+\(.*\)( -> .+)? \{|let mut |use \w+::|impl\b)`)},
	{"java", regexp.MustCompile(`(?m)^\s*(public|private|protected) (static )?(class|void|int|String)\b|System\.out\.print`)},
	{"typescript", regexp.MustCompile(`(?m)^\s*(interface \w+ \{|type \w+ = |(const|let) \w+: \w+)`)},
	{"javascript", regexp.MustCompile(`(?m)^\s*(const|let|var) \w+ = |^\s*function \w*\(|=> \{|console\.log\(|require\(|^export (default )?`)},
	{"c", regexp.MustCompile(`(?m)^#include\s*[<"]`)},
	{"sql", regexp.MustCompile(`(?im)^\s*(select .+ from |insert into |update \w+ set |create table |delete from )`)},
	{"bash", regexp.MustCompile(`(?m)^#!.*\b(ba|z)?sh\b|^\s*(echo |export \w+=|if \[ )`)},
	{"html", regexp.MustCompile(`(?i)^\s*<(!doctype html|html|div|body|head)\b`)},
	{"json", regexp.MustCompile(`^\s*[\[{]\s*"`)},
	{"css", regexp.MustCompile(`(?m)^\s*[.#]?[\w-]+\s*\{\s*$|^\s*[\w-]+:\s*[^;]+;\s*$`)},
	{"yaml", regexp.MustCompile(`(?m)^[\w-]+:\s*$|^\s*- [\w-]+:\s`)},
}

func wbGuess(src string) string {
	head := src
	if len(head) > 4096 {
		head = head[:4096]
	}
	for _, r := range wbGuessRules {
		if r.re.MatchString(head) {
			return r.lang
		}
	}
	return ""
}

func wbLexerName(lx chroma.Lexer) string {
	cfg := lx.Config()
	if cfg == nil {
		return ""
	}
	for _, a := range cfg.Aliases {
		if wbLangRe.MatchString(a) {
			return a
		}
	}
	if n := strings.ToLower(cfg.Name); wbLangRe.MatchString(n) {
		return n
	}
	return ""
}

// wbTokens 는 src[from:to] 를 렉서 lx 로 나눠 kinds 의 그 구간에 hl-* 를 적는다. 토큰 글자가 원문과 어긋나면(렉서가 줄 끝을 더하는 등) 거기서 멈춘다.
func wbTokens(lx chroma.Lexer, src string, from, to int, kinds []string) {
	part := src[from:to]
	it, err := lx.Tokenise(nil, part)
	if err != nil {
		return
	}
	pos := 0
	for _, tok := range it.Tokens() {
		v := tok.Value
		if v == "" {
			continue
		}
		if pos+len(v) > len(part) || part[pos:pos+len(v)] != v {
			return
		}
		if k := editorTokenKind(tok.Type); k != "" {
			for i := 0; i < len(v); i++ {
				kinds[from+pos+i] = k
			}
		}
		pos += len(v)
	}
}

// wbRuns 는 바이트마다의 종류를 UTF-16 글자 수 조각으로 묶는다(같은 종류가 이어지면 하나로).
func wbRuns(src string, kinds []string) []WbSpan {
	out := []WbSpan{}
	for i, r := range src {
		n := 1
		if utf16.RuneLen(r) == 2 {
			n = 2
		}
		k := kinds[i]
		if len(out) > 0 && out[len(out)-1].K == k {
			out[len(out)-1].N += n
		} else {
			out = append(out, WbSpan{N: n, K: k})
		}
	}
	for len(out) > 0 && out[len(out)-1].K == "" { // 끝의 서식 없는 조각은 없어도 같다
		out = out[:len(out)-1]
	}
	return out
}

// wbMarkdown 은 md 원문의 바이트마다 종류를 적는다(머리 주석 「md」) — 바깥 블록이 먼저, 안쪽 인라인이 나중에 덮는다.
func wbMarkdown(src string, kinds []string) {
	b := []byte(src)
	doc := goldmark.New().Parser().Parse(text.NewReader(b))
	set := func(from, to int, k string) {
		from, to = max(from, 0), min(to, len(kinds))
		for i := from; i < to; i++ {
			kinds[i] = k
		}
	}
	lineStart := func(i int) int {
		for i > 0 && b[i-1] != '\n' {
			i--
		}
		return i
	}
	lineEnd := func(i int) int {
		for i < len(b) && b[i] != '\n' {
			i++
		}
		return i
	}
	emph := 0
	_ = ast.Walk(doc, func(n ast.Node, entering bool) (ast.WalkStatus, error) {
		if e, ok := n.(*ast.Emphasis); ok && !entering {
			emph -= e.Level
			return ast.WalkContinue, nil
		}
		if !entering {
			return ast.WalkContinue, nil
		}
		switch v := n.(type) {
		case *ast.Blockquote:
			// 인용 안 블록들의 줄 — 줄 앞 > 표지는 md-mark, 나머지는 md-quote
			_ = ast.Walk(v, func(c ast.Node, in bool) (ast.WalkStatus, error) {
				if in && c.Type() == ast.TypeBlock {
					for i := 0; i < c.Lines().Len(); i++ {
						seg := c.Lines().At(i)
						ls := lineStart(seg.Start)
						set(ls, seg.Start, "md-mark")
						set(seg.Start, lineEnd(seg.Start), "md-quote")
					}
				}
				return ast.WalkContinue, nil
			})
		case *ast.ListItem:
			if fc := v.FirstChild(); fc != nil && fc.Lines().Len() > 0 {
				st := fc.Lines().At(0).Start
				ls := lineStart(st)
				for ls < st && (b[ls] == ' ' || b[ls] == '\t' || b[ls] == '>') {
					ls++
				}
				set(ls, st, "md-li")
			}
		case *ast.Heading:
			k := "md-h" + string(rune('0'+v.Level))
			if v.Lines().Len() > 0 {
				seg := v.Lines().At(0)
				ls := lineStart(seg.Start)
				set(ls, lineEnd(seg.Start), k)
				set(ls, seg.Start, "md-mark")
				if e := lineEnd(seg.Start); seg.Stop < e { // 닫는 # 표지
					set(seg.Stop, e, "md-mark")
				}
			}
		case *ast.FencedCodeBlock:
			lines := v.Lines()
			var open int = -1
			if v.Info != nil {
				open = lineStart(v.Info.Segment.Start)
			} else if lines.Len() > 0 && lines.At(0).Start > 0 {
				open = lineStart(lines.At(0).Start - 1)
			}
			if open >= 0 {
				set(open, lineEnd(open), "md-mark")
			}
			if lines.Len() > 0 {
				from, to := lines.At(0).Start, lines.At(lines.Len()-1).Stop
				if c := lineStart(min(to, len(b))); to < len(b) && c == to { // 닫는 펜스 줄(마지막 내용 줄 다음 줄)
					set(c, lineEnd(c), "md-mark")
				}
				lang := ""
				if v.Info != nil {
					lang = strings.Fields(string(v.Info.Segment.Value(b)) + " ")[0]
				}
				if l := strings.ToLower(lang); l != "" && highlightLanguages[l] {
					if lx := lexers.Get(l); lx != nil {
						contiguous := true
						for i := 1; i < lines.Len(); i++ {
							if lines.At(i).Start != lines.At(i-1).Stop {
								contiguous = false
							}
						}
						if contiguous {
							wbTokens(lx, src, from, to, kinds)
						}
					}
				}
			}
		case *ast.Emphasis:
			emph += v.Level
			from, to, ok := wbInline(v, b)
			if ok {
				k := "md-i"
				if v.Level >= 2 {
					k = "md-b"
				}
				if emph >= 3 {
					k = "md-bi"
				}
				set(from, to, k)
				set(from-v.Level, from, "md-mark")
				set(to, to+v.Level, "md-mark")
			}
		case *ast.CodeSpan:
			from, to, ok := wbInline(v, b)
			if ok {
				set(from, to, "md-code")
				l, r := from, to
				for l > 0 && b[l-1] == '`' {
					l--
				}
				for r < len(b) && b[r] == '`' {
					r++
				}
				set(l, from, "md-mark")
				set(to, r, "md-mark")
			}
		case *ast.Link:
			from, to, ok := wbInline(v, b)
			if ok {
				set(from, to, "md-link")
				if from > 0 && b[from-1] == '[' {
					set(from-1, from, "md-mark")
				}
				if to+1 < len(b) && b[to] == ']' && b[to+1] == '(' {
					e := to + 2
					for e < len(b) && b[e] != ')' && b[e] != '\n' {
						e++
					}
					if e < len(b) && b[e] == ')' {
						set(to, e+1, "md-mark")
					}
				}
			}
		}
		return ast.WalkContinue, nil
	})
}

// wbInline 은 인라인 노드 n 의 글 범위(첫 자손 글의 시작 ~ 마지막 자손 글의 끝, 바이트)다.
func wbInline(n ast.Node, b []byte) (from, to int, ok bool) {
	from, to = -1, -1
	_ = ast.Walk(n, func(c ast.Node, in bool) (ast.WalkStatus, error) {
		if !in {
			return ast.WalkContinue, nil
		}
		if t, isText := c.(*ast.Text); isText {
			if from < 0 {
				from = t.Segment.Start
			}
			to = t.Segment.Stop
		}
		return ast.WalkContinue, nil
	})
	if from < 0 || to < from || to > len(b) {
		return 0, 0, false
	}
	return from, to, true
}
