package mdoc

import (
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/yuin/goldmark/ast"
)

// 코드 블록 줄 흐리기(itda-hyve#1130): 펜스 줄에 흐릴 줄을 적으면 pre 에 data-dim 속성(정규화한 목록 "2-5,8")을 달고
// 화면(codelines.js — 줄 span 에 dim 클래스, base.css 불투명도)이 그 줄을 연하게 그린다. 명령과 출력 결과를 한 블록에
// 보일 때 명령을 띠로 강조하는 대신 출력을 한 단계 물리는 용도다.
//
//	```bash dim=2-5     ```bash dim={2-5,8}     ```bash {1} dim=3-9     ```dim=2-     (마지막은 틀린 값 — 경고)
//
// 값은 줄 강조 {…}(codehl.go)와 같은 번호·범위 목록이고 정규화도 같다(normalizeHL — 블록 줄 수·maxCodeHLLine 밖은 버린다).
// 낱말 규칙은 cols=(codecols.go fenceAttrWords)와 같다 — 따옴표 없는 낱말만, 다른 속성의 따옴표 값 안(title="a dim=2")은
// 낱말이 아니다. 값 안에 공백을 두지 않는다(쉼표로 가른다). 감싼 {} 는 벗긴다(Expressive Code 의 ins={…} 꼴). 같은 낱말이
// 여럿이면 앞의 것이 이긴다. 빈 값(dim=·dim={})은 흐리기 없음이고 경고하지 않는다. dim= 낱말 안의 {…}(dim=1{2})는 줄 강조 낱말이
// 아니라 흐리기 값 글자다(hlProtected — 틀린 값으로 경고). 같은 줄이 강조에도 있으면 강조가 이긴다(그 줄은 흐리지 않는다). 흐리기도 속성값일 뿐 코드
// 글자(textContent·복사·검색)에 들어가지 않는다. 다른 뷰어는 이 낱말을 무시한다.

// codeDimPrefix 는 펜스 낱말 이름(= 까지)이다.
const codeDimPrefix = "dim="

// codeDimWord 는 info string(줄 강조 {…} 를 뗀 나머지)의 첫 dim= 낱말 값(감싼 {} 를 벗긴 것)과 낱말이 있었는지를 돌려준다.
func codeDimWord(info string) (spec string, found bool) {
	words := fenceAttrWords(info, codeDimPrefix)
	if len(words) == 0 {
		return "", false
	}
	v := words[0][len(codeDimPrefix):]
	if strings.HasPrefix(v, "{") && strings.HasSuffix(v, "}") && len(v) >= 2 {
		v = v[1 : len(v)-1]
	}
	return v, true
}

// codeDimRanges 는 info string 원문에서 dim= 낱말들의 범위([시작, 끝) 바이트)다 — 줄 강조 찾기(codehl.go hlProtected)가 그 안의 {…} 를
// 떼지 않게 한다. 낱말 경계·따옴표 건너뛰기는 fenceAttrWords 와 같다(dim= 낱말은 다음 공백까지, 다른 낱말의 따옴표 구간은 통째로 지나간다).
func codeDimRanges(s string) [][2]int {
	var out [][2]int
	i := 0
	for i < len(s) {
		r, sz := utf8.DecodeRuneInString(s[i:])
		if unicode.IsSpace(r) {
			i += sz
			continue
		}
		dim := strings.HasPrefix(s[i:], codeDimPrefix)
		start := i
		for i < len(s) {
			if c := s[i]; !dim && (c == '"' || c == '\'') {
				j := strings.IndexByte(s[i+1:], c)
				if j < 0 {
					return out // 닫히지 않은 따옴표 — 줄 끝까지가 그 속성의 값이다
				}
				i += j + 2
				continue
			}
			r2, sz2 := utf8.DecodeRuneInString(s[i:])
			if unicode.IsSpace(r2) {
				break
			}
			i += sz2
		}
		if dim {
			out = append(out, [2]int{start, i})
		}
	}
	return out
}

// codeDim 은 펜스 코드 블록의 줄 흐리기 목록(정규화한 "2-5,8", 없으면 "")이다. hl 은 같은 블록의 정규화한 강조 목록 —
// 겹친 줄은 뺀다. 읽지 못한 낱말은 경고하고 버린다. n 은 블록의 내용 줄 수다(src 블록은 불러온 파일의 줄 수).
func (r *htmlRenderer) codeDim(node ast.Node, info codeInfo, n int, hl string) string {
	fc, ok := node.(*ast.FencedCodeBlock)
	if !ok || !info.hasDim {
		return ""
	}
	out, bad := normalizeHL(info.dim, n, false)
	if len(bad) > 0 {
		r.st.warn(r.st.lines.line(fc.Pos()), WarnBadAttribute, fmt.Sprintf("코드 줄 흐리기 %s 를 읽지 못해 버림(번호 또는 a-b 범위, a ≤ b — 쉼표로 가르고 공백 없이)", strings.Join(bad, " ")))
	}
	if out == "" || hl == "" {
		return out
	}
	limit := min(n, maxCodeHLLine)
	dim := marksOf(out, limit)
	for k, on := range marksOf(hl, limit) {
		if on {
			dim[k] = false
		}
	}
	return hlRanges(dim)
}

// marksOf 는 정규화한 목록("1,3-5")을 1부터의 표시로 되돌린다.
func marksOf(list string, limit int) []bool {
	marks := make([]bool, limit+1)
	for _, w := range strings.Split(list, ",") {
		if a, b, ok := hlRange(w); ok {
			for k := a; k <= min(b, limit); k++ {
				marks[k] = true
			}
		}
	}
	return marks
}
