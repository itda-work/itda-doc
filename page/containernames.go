package page

import (
	"regexp"
	"slices"
	"strings"
	"sync"

	"github.com/itda-work/itda-markdown/mdoc"
	"github.com/itda-work/itda-markdown/web"
)

// 아는 ::: 컨테이너 이름(itda-work/itda-docs#92). 문법의 이름, 문서 기본 모양(web/base.css), 테마 묶음의 모든 테마 CSS 가 선택자로 쓰는 class 를
// 합친 것이다. 문서가 고른 테마의 것만 보지 않는다 — 테마를 바꿔 볼 때마다 경고가 달라지지 않게. 검사는 mdoc 이 한다(mdoc/containernames.go).

// ContainerNames 는 이 묶음에서 아는 이름이다 — 호스트 앱이 그리는 테마 묶음과 다른 묶음의 이름으로 검사할 때 mdoc.Options.ContainerNames 로 넘긴다.
func (ts *Themes) ContainerNames() []string { return slices.Clone(ts.containerNames()) }

// containerNames 는 이 묶음에서 아는 이름이다(문법의 이름이 앞). 묶음마다 처음 부를 때 한 번만 뽑는다. 받은 쪽은 고치지 않는다.
func (ts *Themes) containerNames() []string {
	ts.namesOnce.Do(func() {
		seen := map[string]bool{}
		add := func(names []string) {
			for _, n := range names {
				if !seen[n] {
					seen[n] = true
					ts.names = append(ts.names, n)
				}
			}
		}
		add(mdoc.ContainerNames())
		add(baseClassNames())
		for _, n := range ts.order {
			add(cssClassNames(ts.byName[n].CSS))
		}
	})
	return ts.names
}

// baseClassNames 는 base.css 의 class 이름이다 — 바이너리에 든 파일이라 테마 묶음을 다시 읽어도 다시 뽑지 않는다.
var baseClassNames = sync.OnceValue(func() []string { return cssClassNames(string(web.BaseCSS)) })

var (
	// 점이 class 가 아닌 자리: 주석·글자열·따옴표 없는 url(…). 왼쪽부터 먼저 만난 것이 이긴다(글자열 안의 /* 는 글자다).
	cssOpaqueRe = regexp.MustCompile(`(?is)/\*.*?(?:\*/|\z)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|url\([^)"']*\)`)
	// 규칙의 머리: { 바로 앞, 그 앞의 { } ; 다음부터. 선언(값에 0.5em 이 있다)은 ; 나 } 로 끝나 걸리지 않는다. 안쪽 규칙(@media·CSS 중첩)도 걸린다.
	cssPreludeRe = regexp.MustCompile(`[^{};]*\{`)
	cssClassRe   = regexp.MustCompile(`\.((?:[\p{L}\p{N}_-]|\\.)+)`)
)

// cssClassNames 는 css 의 규칙이 선택자로 쓰는 class 이름이다(나온 차례, 겹칠 수 있다). 이스케이프(\)를 쓴 이름은 뺀다 — ::: 이름에 쓸 수 없는
// 글자가 든 것이다.
func cssClassNames(css string) []string {
	var out []string
	for _, pre := range cssPreludeRe.FindAllString(cssOpaqueRe.ReplaceAllString(css, " "), -1) {
		if strings.HasPrefix(strings.TrimSpace(pre), "@") {
			continue // @media 등의 조건 — 안의 규칙은 따로 걸린다
		}
		for _, m := range cssClassRe.FindAllStringSubmatch(pre, -1) {
			if name := m[1]; !strings.Contains(name, `\`) && (name[0] < '0' || name[0] > '9') { // 12.5% { (@keyframes) 는 class 가 아니다
				out = append(out, name)
			}
		}
	}
	return out
}
