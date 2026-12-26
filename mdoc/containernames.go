package mdoc

import "slices"

// ::: 컨테이너의 이름 검사(itda-work/itda-docs#92). 모르는 이름도 <div class="이름"> 으로 나가 안의 글이 그대로 보이므로, 노트 이름의 오타
// (:::note)는 감추려던 글을 본문에 낸다. 그래서 unknown-container 의 심각도는 error 다(severity.go). 발표자 노트의 오타(:::speakr)는 이 검사가 아니라
// speaker-exposed 가 알리고 본문을 닫는다(speakerexposed.go) — 아는 이름을 받지 않은 렌더에서도 그렇다.
//
// 이 패키지는 테마를 모른다. 아는 이름은 부르는 쪽이 Options.ContainerNames 로 넘긴다 — page 는 문법의 이름(ContainerNames)에 base.css 와 테마
// CSS 의 class 이름을 더해 넘긴다(page/containernames.go).

// containerNames 는 문법의 컨테이너 이름이다 — 안내서의 컨테이너 표(spec/markdown.md 6장)와 같은 차례. 표에서 뽑은 mdsyntax/completions.json 과
// 같은지, 이 패키지가 이름으로 가려 다루는 컨테이너가 모두 여기 있는지는 시험이 본다(containernames_test.go).
var containerNames = []string{
	"center", "right", "columns", "column", "box", "lead", "keep", "signature", "approval", "chart", "kpi",
	"incremental", "nonincremental", "notes", "speaker", "decisions", "actions", "steps", "result", "todos",
}

// ContainerNames 는 문법의 ::: 컨테이너 이름이다(안내서 표 차례).
func ContainerNames() []string { return slices.Clone(containerNames) }

// checkContainerName 은 여는 줄 line 의 컨테이너 n 이 아는 이름인지 본다(container.go Open). 이름이 있으면 이름만, 이름 없이 {.a .b} 만 있으면
// 그 class 를 모두 본다. 파서가 연 컨테이너만 지나므로 코드·HTML 주석 안의 ::: 는 보지 않는다. 발표자 노트의 여는 줄(이름을 잘못 적은 것 포함)이면 문구에 이름을
// 옮기지 않는다 — 그 줄에 적은 글은 다른 경고에도 옮기지 않는다(container.go Open 의 bad-attribute, nodes.go label, transform.go notes).
func (st *state) checkContainerName(n *Container, line int) {
	known := st.opts.ContainerNames
	if known == nil {
		return
	}
	open, end, names := "::: {.", "}", n.Attrs.Classes
	if n.Name != "" {
		open, end, names = ":::", "", []string{n.Name}
	}
	quiet := n.speaker || st.missedSpeaker(n)
	for _, name := range names {
		if slices.Contains(known, name) {
			continue
		}
		if quiet {
			st.warn(line, WarnUnknownContainer, "발표자 노트의 여는 줄에 모르는 컨테이너 이름이 있음 — speaker 만 적는다")
			continue
		}
		st.warn(line, WarnUnknownContainer, open+name+end+" 는 모르는 컨테이너 이름 — "+st.containerNameHint(name))
	}
}

// dropExposedNames 는 speaker-exposed 가 난 줄의 unknown-container 를 뺀 ws 다 — 같은 줄을 두 번 알리지 않는다.
func dropExposedNames(ws []Warning) []Warning {
	exposed := map[int]bool{}
	for _, w := range ws {
		if w.Code == WarnSpeakerExposed {
			exposed[w.Line] = true
		}
	}
	return slices.DeleteFunc(ws, func(w Warning) bool { return w.Code == WarnUnknownContainer && exposed[w.Line] })
}

// maxNameHints 는 한 문서에서 가까운 이름을 찾아 보는 모르는 이름의 수다. 이름 하나를 아는 이름 수백 개와 견주므로 서로 다른 모르는 이름이 끝없이
// 이어지는 글에서 렌더가 느려지지 않게 한다. 넘는 이름은 경고만 내고 짚지 않는다.
const maxNameHints = 100

// containerNameHint 는 모르는 이름 name 의 경고에 붙일 말이다 — 가까운 이름(typo.go 의 기준)이 있으면 그 이름.
func (st *state) containerNameHint(name string) string {
	hint, ok := st.nameHints[name]
	if ok {
		return hint
	}
	hint = "문법에도 테마에도 없어 모양 없는 상자로 그림"
	if len(st.nameHints) >= maxNameHints {
		return hint
	}
	if s, ok := typoSuggestIn(st.opts.ContainerNames, func(s string) string { return s }, name); ok {
		hint = s + " 의 오타?"
	}
	st.nameHints[name] = hint
	return hint
}
