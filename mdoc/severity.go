package mdoc

// 경고의 심각도(Warning.Severity). 받는 쪽이 무엇을 할지 — 묶기가 거부할지, 화면이 어떻게 보일지 — 가르는 값이고 렌더는 그대로다.
const (
	SeverityError   = "error"   // 저자의 뜻과 다르게 나간다 — 게시 묶기가 거부할 일
	SeverityWarning = "warning" // 버리거나 글자로 둔 곳이 있다
	SeverityInfo    = "info"    // 안내다 — 고치지 않아도 된다
)

// severities 는 코드 → 심각도의 하나뿐인 표다. 여기 없는 코드는 warning 이다. 안내서의 심각도 표(spec/markdown.md 9장)와 시험이 묶는다.
var severities = map[string]string{
	WarnUnknownContainer: SeverityError,
	WarnSpeakerExposed:   SeverityError,
	WarnTodoLeft:         SeverityInfo,
}

// SeverityOf 는 경고 코드의 심각도다. 이 패키지 밖에서 더하는 코드(page 의 unknown-theme, 호스트 앱의 코드)도 받는다.
func SeverityOf(code string) string {
	if s, ok := severities[code]; ok {
		return s
	}
	return SeverityWarning
}

// withSeverity 는 경고마다 심각도를 채운다. 경고를 만드는 자리마다 적지 않고 결과를 내보내는 곳(parseLimit·ResolveFrontmatter)에서 한 번 부른다.
func withSeverity(ws []Warning) []Warning {
	for i := range ws {
		ws[i].Severity = SeverityOf(ws[i].Code)
	}
	return ws
}
