package mdoc

import (
	"fmt"
	"strings"

	"github.com/yuin/goldmark/ast"
)

// ---- 그림 여백 margin·padding (itda-markdown#180)
//
// 그림 단위는 이미지 속성 margin·padding 과 그 변 키(-x·-y·-top·-right·-bottom·-left), 문서 단위는 frontmatter
// image-margin·image-padding(CSS 축약 1~4값)이다. 값은 6장 길이 꼴(cssLength)에서 % 를 뺀 것 — CSS 의 세로 % 가 너비 기준이라
// 뜻이 어긋난다. 음수는 lengthRe 가 받지 않는다. 우선순위는 그림의 한 변 > 그림의 -x·-y > 그림의 축약 > 문서 값(변 단위로 합친다),
// 정하지 않은 변은 테마 여백 그대로다(base.css 의 var() 기본값).
//
// 출력(render.go): 단독 그림(figure — YouTube 그림 블록 포함)은 <figure style="--fig-mt:…"> 에, 링크 단 그림 한 줄은
// <p class="img-link img-box" style="--fig-mt:…"> 에(imageBoxes 가 문단 속성으로 단다), 가로 배치(p.fit-row)의 그림은
// <img style="--fig-mt:…"> 에 정한 변만 CSS 변수로 단다(m·p + t·r·b·l). padding 을 정한 그림의 img 에는 class img-pad 를 더한다 —
// base.css 가 그 img 의 padding 을 변수로 두고 종이색(--paper)을 깔며 box-sizing: border-box 로 둔다(테두리는 padding 바깥).

// boxSides 는 위·오른쪽·아래·왼쪽 차례의 CSS 길이다. "" 는 정하지 않은 변이다.
type boxSides [4]string

func (b boxSides) set() bool { return b != boxSides{} }

// over 는 b 위에 top 의 정한 변을 덮어 쓴 값이다.
func (b boxSides) over(top boxSides) boxSides {
	for i, v := range top {
		if v != "" {
			b[i] = v
		}
	}
	return b
}

// boxLength 는 여백 값 하나를 CSS 길이로 바꾼다 — 6장 길이 꼴에서 % 를 뺀 것(단위 없는 숫자는 px).
func boxLength(v string) (string, bool) {
	if strings.HasSuffix(strings.TrimSpace(v), "%") {
		return "", false
	}
	return cssLength(v)
}

// parseBoxShorthand 는 CSS 축약 1~4값(공백으로 가름)을 네 변으로 편다 — 차례와 빠진 변 채우기는 CSS 와 같다.
func parseBoxShorthand(v string) (boxSides, bool) {
	f := strings.Fields(v)
	if len(f) < 1 || len(f) > 4 {
		return boxSides{}, false
	}
	vals := make([]string, len(f))
	for i, s := range f {
		css, ok := boxLength(s)
		if !ok {
			return boxSides{}, false
		}
		vals[i] = css
	}
	switch len(vals) {
	case 1:
		return boxSides{vals[0], vals[0], vals[0], vals[0]}, true
	case 2:
		return boxSides{vals[0], vals[1], vals[0], vals[1]}, true
	case 3:
		return boxSides{vals[0], vals[1], vals[2], vals[1]}, true
	}
	return boxSides{vals[0], vals[1], vals[2], vals[3]}, true
}

// imageBoxWant 는 frontmatter image-margin·image-padding 이 틀렸을 때 경고에 적는 바라는 꼴이다.
const imageBoxWant = "길이 1~4개(숫자 + mm·cm·in·pt·pc·px·em·rem·ch, 단위 없으면 px — % ·음수 제외, 공백으로 가름)"

// normBoxShorthand 는 축약 글자를 값마다 CSS 길이로 고쳐 공백 하나로 이은 것이다(Meta.ImageMargin·ImagePadding).
func normBoxShorthand(v string) (string, bool) {
	if _, ok := parseBoxShorthand(v); !ok {
		return "", false
	}
	f := strings.Fields(v)
	for i, s := range f {
		f[i], _ = boxLength(s)
	}
	return strings.Join(f, " "), true
}

// boxProps 는 그림 여백 속성 두 갈래다.
var boxProps = [2]string{"margin", "padding"}

// boxKeySuffixes 는 갈래 이름 뒤에 붙는 변 키다 — "" 는 축약.
var boxKeySuffixes = []string{"", "-x", "-y", "-top", "-right", "-bottom", "-left"}

// isBoxKey 는 key 가 그림 여백 속성 키인지다.
func isBoxKey(key string) bool {
	for _, p := range boxProps {
		for _, s := range boxKeySuffixes {
			if key == p+s {
				return true
			}
		}
	}
	return false
}

// imageBoxAttrs 는 이미지 속성의 prop(margin·padding) 키들을 읽어 네 변으로 합친다. 같은 키가 둘 이상이면 앞의 것만 본다(scale= 과 같다).
// 값이 틀리면(% ·음수·틀린 꼴) 경고하고 그 키만 버린다. 우선순위는 적은 차례와 무관하게 한 변 > -x·-y > 축약이다.
func (st *state) imageBoxAttrs(line int, a attrs, prop string) boxSides {
	seen := map[string]bool{}
	var short, axis, side boxSides
	for _, kv := range a.Data {
		key, val := kv[0], kv[1]
		if !strings.HasPrefix(key, prop) || !isBoxKey(key) || seen[key] {
			continue
		}
		seen[key] = true
		suffix := key[len(prop):]
		if suffix == "" {
			b, ok := parseBoxShorthand(val)
			if !ok {
				st.warn(line, WarnBadAttribute, fmt.Sprintf("이미지 %s %q 는 길이 1~4개(숫자 + mm·cm·in·pt·pc·px·em·rem·ch, %% ·음수 제외 — 여럿이면 따옴표)가 아니라 버림", key, clipValue(val)))
				continue
			}
			short = b
			continue
		}
		css, ok := boxLength(val)
		if !ok {
			st.warn(line, WarnBadAttribute, fmt.Sprintf("이미지 %s %q 는 길이(숫자 + mm·cm·in·pt·pc·px·em·rem·ch, %% ·음수 제외)가 아니라 버림", key, clipValue(val)))
			continue
		}
		switch suffix {
		case "-x":
			axis[1], axis[3] = css, css
		case "-y":
			axis[0], axis[2] = css, css
		case "-top":
			side[0] = css
		case "-right":
			side[1] = css
		case "-bottom":
			side[2] = css
		case "-left":
			side[3] = css
		}
	}
	return short.over(axis).over(side)
}

// 그림 여백이 놓이는 자리(imageInfo.boxAt).
const (
	boxAtFigure = "figure" // 단독 그림 — figure 에 변수를 단다
	boxAtRow    = "row"    // 가로 배치 그림 — img 에 변수를 단다
	boxAtLink   = "link"   // 링크 단 그림 한 줄(p.img-link) — 그 문단에 변수와 class img-box 를 단다(itda-markdown#180 추가 결정 1)
)

// imageBoxes 는 그림마다 여백이 놓일 자리를 정하고 문서 값(frontmatter image-margin·image-padding)과 변 단위로 합친다.
// 그림 배치 판정(slideSplits — 패널·배경 후보가 제자리 .fit 으로 바뀐 뒤)과 가로 배치 판정(fitRow)·링크 단 그림 판정(imgLink) 뒤에 부른다.
//   - 단독 그림(Figure 의 이미지 — YouTube 그림 블록 포함)·링크 단 그림 한 줄(p.img-link)·가로 배치(p.fit-row 의 그림, 그림 하나만 감싼
//     링크 포함)만 받는다. 글과 섞인 그림은 대상이 아니라 그림 속성을 경고하고 버린다. 문서 값은 그런 그림에 경고 없이 닿지 않는다.
//   - 분할·배경 그림(.left·.right·.full)도 문서 보기(A4·이어보기)에서는 보통 그림이라 받는다(추가 결정 2). 슬라이드의 패널·배경 자리를
//     가진 그림(slot)은 화면이 그 블록을 .page-body 밖(.slide-panel·.slide-bg)으로 옮겨 base.css 의 여백 규칙이 닿지 않는다 — 슬라이드
//     문서(frontmatter slides:)에서 그림 속성으로 여백을 적었으면 슬라이드에서는 쓰지 않는다고 경고한다(출력은 그대로 둔다).
func (st *state) imageBoxes(doc ast.Node) {
	docM, _ := parseBoxShorthand(st.meta.ImageMargin)
	docP, _ := parseBoxShorthand(st.meta.ImagePadding)
	_ = ast.Walk(doc, func(n ast.Node, entering bool) (ast.WalkStatus, error) {
		img, ok := n.(*ast.Image)
		if !entering || !ok {
			return ast.WalkContinue, nil
		}
		info := st.images[img]
		if info == nil || inImage(img) {
			return ast.WalkSkipChildren, nil
		}
		own := info.margin.set() || info.padding.set()
		at, p := st.boxPlace(img)
		switch {
		case at == "" && own:
			st.warn(st.lines.line(img.Pos()), WarnBadAttribute, "그림 margin·padding 은 그림 하나뿐인 줄(단독 그림·링크 단 그림)과 가로 배치 그림에만 — 글과 섞인 그림이라 버림")
		case info.slot && own && st.meta.Slides != nil:
			st.warn(st.lines.line(img.Pos()), WarnBadAttribute, "슬라이드의 분할 패널·배경 자리(.left·.right·.full)에서는 margin·padding 을 쓰지 않음 — 문서 보기에서만 씀")
		}
		if at == "" {
			info.margin, info.padding = boxSides{}, boxSides{}
			return ast.WalkSkipChildren, nil
		}
		info.margin, info.padding = docM.over(info.margin), docP.over(info.padding)
		if info.margin.set() || info.padding.set() {
			info.boxAt = at
			if at == boxAtLink {
				// 링크 단 그림 한 줄: 문단이 그림의 상자다. class img-box 는 base.css 가 문단 여백을 변수로 바꾸는 표지(키 없는 img-link 는 지금 그대로)
				p.SetAttributeString("class", []byte("img-link img-box"))
				p.SetAttributeString("style", []byte(info.boxStyle()))
			}
		}
		return ast.WalkSkipChildren, nil
	})
}

// boxPlace 는 그림 여백이 놓일 자리다 — 단독 그림이면 boxAtFigure, 링크 단 그림 한 줄이면 boxAtLink(그 문단과 함께), 가로 배치 그림이면
// boxAtRow, 그 밖이면 "".
func (st *state) boxPlace(img *ast.Image) (string, *ast.Paragraph) {
	par := img.Parent()
	if _, ok := par.(*Figure); ok {
		return boxAtFigure, nil
	}
	if l, ok := par.(*ast.Link); ok && st.soleChild(l) == ast.Node(img) {
		par = l.Parent()
	}
	p, ok := par.(*ast.Paragraph)
	if !ok {
		return "", nil
	}
	c, _ := p.AttributeString("class")
	switch b, _ := c.([]byte); string(b) {
	case "fit-row":
		return boxAtRow, nil
	case "img-link":
		return boxAtLink, p
	}
	return "", nil
}

// boxStyle 은 정한 변만 CSS 변수로 적은 style 값이다(--fig-mt·--fig-mr·--fig-mb·--fig-ml·--fig-pt·…). 값은 boxLength 를 통과한 숫자+단위뿐이다.
func (info *imageInfo) boxStyle() string {
	var sb strings.Builder
	for i, b := range [2]boxSides{info.margin, info.padding} {
		for j, v := range b {
			if v == "" {
				continue
			}
			if sb.Len() > 0 {
				sb.WriteByte(';')
			}
			sb.WriteString("--fig-")
			sb.WriteByte("mp"[i])
			sb.WriteByte("trbl"[j])
			sb.WriteByte(':')
			sb.WriteString(v)
		}
	}
	return sb.String()
}

// figureImage 는 그림(Figure)의 이미지다 — 캡션을 뺀 자식 가운데 첫 이미지.
func figureImage(f *Figure) *ast.Image {
	for c := f.FirstChild(); c != nil; c = c.NextSibling() {
		if img, ok := c.(*ast.Image); ok {
			return img
		}
	}
	return nil
}
