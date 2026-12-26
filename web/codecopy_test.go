package web

import (
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// 기본 코드 복사 단추(codecopy.js — itda-markdown#160)의 셸 명령 고르기·단추 달기·조각 잇기·누르기(click·Alt·길게 누르기)·클립보드 길·
// 누름 전파 막기 사례 수(testdata/code_copy.cjs). 1회차 리뷰 수정분: 줄 번호 없는 중첩 pre 의 실제 splitPre 조각 잇기·빈 프롬프트·
// 길게 누르기 뒤 새 탭·발표 중 상태 칸·검은 화면·판서 뒤 click·대체 복사의 포커스·선택 되돌리기.
// 2회차: 쓰기 직전 자격 검사·잡아 둔 발표 root·같은 입력 같은 표지·거꾸로 고른 선택.
// 3회차: 지금 조작할 수 있는 단추(copyable 표)·요청 번호·대체 textarea 자리와 알릴 발표 따로·실제 분리·글 노드 선택 끝점.
// 실기 확인 뒤(2026-12-02): 터치·펜 탭은 click 경로(떼는 때 복사하지 않음·단추로 온 click 이 복사·체크 아이콘·단추 옆 click 은 먹지 않음) 7.
// itda-hyve#1148 규칙 통일(2026-12-02): 빈·공백뿐 프롬프트·끝 빈 줄 떼기·hyve 대조 입력 다섯·contextmenu 막기 범위(터치 누르기 중·길게 누른 뒤 1초) 15.
// 쓰기 연결·문구(2026-12-02 — itda-hyve-ios#91): setWriter(탭·Alt·길게 — 문턱에서 떼기 전 복사·떼기와 click 먹기·문턱 전 뗌·문턱 뒤 움직임,
// 뗀 뒤 0.8초 넘은 click, false·Promise false·throw·reject·undefined 실패, Promise true, 풀기·함수 아님), 쓰기 없음의 눌림 확정 모양·취소,
// 실패 까닭(코드 글) 24.
// 단순화(2026-12-02 사용자 결정 — 2회차 리뷰 P2-4·P3): Promise 쓰기의 호출 차례·최신 요청만 알림 2, 같은 환경의 동결된 Error(throw·reject) 2 — 4.
// 터미널에 입력(setDraft — itda-markdown#168, 1차 이름 「터미널 초안에 담기」): 없음·명령 블록에만·단추 꼴·복사 단추 하나·code 글자·멱등·새 arm·풀기·함수 아님,
// 넘긴 글(명령·copyPlan 과 같음·이음과 여러 명령·Alt·길게 누르기)·알림·아이콘, 결과 8 가지, 연타·늦은 실패·늦은 성공 3, 복사와 따로 1,
// 누름 2, 발표 중·#present 안·발표 뒤 3, 쪽 나눔·노트 조각 3 — 36.
// 2차(itda-markdown#168 — 사용자 결정 2026-12-03, 프롬프트 없는 한 줄 셸 블록): 한 줄·아님 표 22, oneLine 1, $ 블록 그대로 1, 조각 2 — 26.
// 3차(사용자 결정 2026-12-03 — 앱 확인 대화상자, 답 값 true·"cancel"·그 밖): cancel·Promise cancel 2, 비슷한 글은 실패 3,
// 취소가 앞 × 를 거둠·남은 타이머 2, 취소와 최신만 알림 2 — 9.
// 5차(사용자 결정 2026-12-03 — 발표 중에도 단추): 「#present 안에 달지 않음」 1 을 빼고, 덱·노트에 닮 1, 덱 넘김·상태 칸 1, 노트 1, 실패 상태 칸 1,
// 취소 알림 없음 1, 자격 없음(지난 장·닫힌 노트·검은 화면·한눈에 보기·청중) 5, 검은 화면 위 노트 1, 발표 안 mousedown 1, 풀기·다시 걸기 2 — +13.
const codeCopyCases = 273

// 실제 present.js 와 함께 싣는 시험(testdata/code_copy_present.cjs) 사례 수 — 길게 누른 채 장 넘김·노트 접기·한눈에 보기·검은 화면(3회차),
// 발표 중 가장자리 띠 안 단추의 터치·펜 탭(손가락·펜·레이저·펜만 판서 — 복사 한 번·체크 아이콘·상태 칸·넘김 없음) 4,
// 앱 쓰기(setWriter)가 걸린 발표의 길게 누르기(손가락·펜 — 문턱 복사·뒤 중복·넘김 없음)·탭 5,
// 1회차 리뷰 수정(단추에 닿은 누르기는 복사만 — 둘레 없음): 길게·Alt × 도구 꺼짐·레이저·펜만 판서 6, 노트 단추 1, 단추를 빗나간 가장자리 대조 2 — 9.
// 단순화(2026-12-02 사용자 결정 — 복사는 단추가 직접 받은 입력으로만, 창 붙잡기 onStray·own 을 걷었다): 받아들이는 깨지는 입력 ② 대조
// (호환 사건이 단추 밖 — 길게 × 세 도구·탭·노트·앱 쓰기·앱 링크, 반대 방향 click 만 단추) 8, 받아들임 P1-2(문턱 뒤 움직임·리모컨 다음·노트 접기) 3,
// 2회차 P1 둘째 손가락 2, 주 포인터 하나(다른 종류 주 포인터·둘째 손가락 시작·button 2·떼기 놓친 같은 id) 4, P2-1 키보드 활성화 2,
// P2-2 남은 펜 누르기 깃발 2, P2-3 문턱 전 자격 상실(공개 단계·청중 화면과 대조·쓰기 없음의 눌림 모양) 5, 창 blur 1 — 27.
// 터미널에 입력(itda-markdown#168 — 5차, 사용자 결정 2026-12-03: 발표 덱·노트에도 단다): 덱 사본·노트에 있음·가려진 원문 안 넘김 2,
// 가장자리 띠 안 탭(손가락·펜·레이저·펜만 판서 — 한 번·체크·상태 칸·넘김 없음) 4, 지난 장·새 장·다시 만든 노트·열린 노트·접은 노트·실패 상태 칸·
// 검은 화면 덱·검은 화면 위 노트·풀기 9, 청중 화면 2 — 17.
const codeCopyPresentCases = 83

func TestCodeCopy(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		if os.Getenv("ITDA_MARKDOWN_STRICT") == "1" {
			t.Fatal("node 가 없어 실행 검사를 할 수 없다 — ITDA_MARKDOWN_STRICT=1(just test·CI)은 node 가 필요하다")
		}
		t.Skip("node 가 없어 실행 검사를 건너뜀")
	}
	// 줄 번호 없는 중첩 pre 의 조각 잇기를 실제 splitPre 로 본다 — pager.js 에서 함수를 떼어 넘긴다(pager_test.go 와 같은 자르기, 변이 시험의 overlay 도 따른다)
	pb, err := os.ReadFile(askSource(t, "pager.js"))
	if err != nil {
		t.Fatal(err)
	}
	src := string(pb)
	a := strings.Index(src, "  function splitPre(")
	z := strings.Index(src[max(a, 0):], "\n  // ---- 문단")
	if a < 0 || z < 0 {
		t.Fatal("pager.js 에서 splitPre 를 찾지 못함")
	}
	part := filepath.Join(t.TempDir(), "split.js")
	if err := os.WriteFile(part, []byte(src[a:a+z]), 0o600); err != nil {
		t.Fatal(err)
	}
	runner, _ := filepath.Abs(filepath.Join("testdata", "code_copy.cjs"))
	out, err := exec.Command(node, runner, askSource(t, "codecopy.js"), part).CombinedOutput()
	if err != nil {
		t.Fatalf("실행 검사 실패: %v\n%s", err, out)
	}
	if !strings.HasSuffix(strings.TrimSpace(string(out)), fmt.Sprintf("R160 CODECOPY DONE cases=%d failed=0", codeCopyCases)) {
		t.Fatalf("사례 %d 개를 모두 마치지 않았다\n%s", codeCopyCases, out)
	}
	// 브리프의 단독 명령(node web/testdata/code_copy.cjs web/codecopy.js — 둘째 인자 없음)도 같은 폴더 pager.js 에서 splitPre 를 떼어 끝까지 돈다.
	// overlay 사본 폴더에는 pager.js 가 없으므로 저장소의 codecopy.js 로 돈다(변이는 위 실행이 본다).
	own, _ := filepath.Abs("codecopy.js")
	out, err = exec.Command(node, runner, own).CombinedOutput()
	if err != nil || !strings.HasSuffix(strings.TrimSpace(string(out)), fmt.Sprintf("R160 CODECOPY DONE cases=%d failed=0", codeCopyCases)) {
		t.Fatalf("둘째 인자 없는 단독 실행이 끝나지 않았다: %v\n%s", err, out)
	}
}

// 코드 복사 단추를 실제 발표(present.js — 장을 넘겨도 지난 장 DOM 을 남기고, 노트를 접어도 DOM 을 남긴다)와 함께 싣는다.
// 발표 소스는 presentSources(overlay 를 따른다), codecopy.js 는 askSource 로 읽는다 — 변이 시험이 둘 다에 닿는다.
func TestCodeCopyPresent(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		if os.Getenv("ITDA_MARKDOWN_STRICT") == "1" {
			t.Fatal("node 가 없어 실행 검사를 할 수 없다 — ITDA_MARKDOWN_STRICT=1(just test·CI)은 node 가 필요하다")
		}
		t.Skip("node 가 없어 실행 검사를 건너뜀")
	}
	runner, _ := filepath.Abs(filepath.Join("testdata", "code_copy_present.cjs"))
	out, err := exec.Command(node, runner, presentSources(t), askSource(t, "codecopy.js")).CombinedOutput()
	if err != nil {
		t.Fatalf("실행 검사 실패: %v\n%s", err, out)
	}
	if !strings.HasSuffix(strings.TrimSpace(string(out)), fmt.Sprintf("R160 CODECOPY PRESENT DONE cases=%d failed=0", codeCopyPresentCases)) {
		t.Fatalf("사례 %d 개를 모두 마치지 않았다\n%s", codeCopyPresentCases, out)
	}
}

// codecopy.js 가 모듈 FS 에 들고 공유 화면·웹 뷰어가 share.js 앞에 싣는다. 모양은 웹 뷰어 창 틀(viewer.css)에 있고 화면에서만이다.
// 조각 잇기가 기대는 splitPre 의 표지(뒷조각 cont·조각마다 data-body-line)와 발표의 숨김·누르기 제외도 묶는다.
func TestCodeCopyWiring(t *testing.T) {
	js, err := fs.ReadFile(FS, "codecopy.js")
	if err != nil {
		t.Fatalf("FS 에 codecopy.js 가 없다: %v", err)
	}
	s := string(js)
	for _, bad := range []string{"fetch(", "XMLHttpRequest", "sendBeacon", "setAttribute(\"style\"", "eval(", "new Function", "localStorage", "sessionStorage"} {
		if strings.Contains(s, bad) {
			t.Errorf("codecopy.js 에 %q", bad)
		}
	}
	h, _ := fs.ReadFile(FS, "share.html")
	page := string(h)
	cc, sh := strings.Index(page, `<script src="{{BASE}}/_/codecopy.js"></script>`), strings.Index(page, `<script src="{{BASE}}/_/share.js"`)
	if cc < 0 || sh < 0 || cc > sh {
		t.Error("share.html 이 codecopy.js 를 share.js 앞에 싣지 않는다")
	}
	v := readText(t, "viewer/index.html")
	vc, vs := strings.Index(v, `<script src="codecopy.js" defer></script>`), strings.Index(v, `<script src="share.js" defer></script>`)
	if vc < 0 || vs < 0 || vc > vs {
		t.Error("viewer/index.html 이 codecopy.js 를 share.js 앞에 싣지 않는다")
	}
	b, err := os.ReadFile(filepath.Join("..", "scripts", "build-web.sh"))
	if err != nil || !strings.Contains(string(b), "web/codecopy.js") {
		t.Error("scripts/build-web.sh 가 codecopy.js 를 뷰어 번들에 넣지 않는다")
	}
	css := readText(t, "viewer/viewer.css")
	for _, want := range []string{
		"@media screen {\n  :where(.page-body, .sn-body, .pr-notes-body) pre { position: relative; }",
		"-webkit-touch-callout: none; -webkit-user-select: none; user-select: none;",
		"@media screen and (hover: none) {\n  button.itda-codecopy { opacity: .8; }",
		".pr-static button.itda-codecopy, #side-thumbs button.itda-codecopy { display: none; }",
		".paste-dlg, button.itda-codecopy { display: none !important; }",
		// 길게 누르기 문턱을 넘긴 단추(codecopy.js HELD — 호스트 쓰기가 없을 때 「뗄 때 전체를 복사한다」)
		"button.itda-codecopy.held { opacity: 1;",
	} {
		if !strings.Contains(css, want) {
			t.Errorf("viewer.css 에 %q 가 없다", want)
		}
	}
	p := readText(t, "pager.js")
	for _, want := range []string{`if (cont) { c.removeAttribute("id"); c.classList.add("cont"); }`, `p.setAttribute("data-body-line", String(base + from));`} {
		if !strings.Contains(p, want) {
			t.Errorf("pager.js 의 조각 표지 %q 가 바뀌었다 — codecopy.js sameBlock 을 맞춘다", want)
		}
	}
	pc := readText(t, "present.css")
	for _, want := range []string{
		"#present.pr-audience .pr-deck .itda-codecopy { display: none !important; }", // 청중 화면
		"#present.pr-black-on .pr-deck .itda-codecopy { display: none !important; }", // 검은 화면 — 덮개가 누르기를 통과시킨다
		"#present .itda-codecopy-status { position: absolute;",                       // 발표 중 알림 칸
		"pointer-events: none; box-shadow",
		"#present .itda-codecopy-status[hidden] { display: none; }",
	} {
		if !strings.Contains(pc, want) {
			t.Errorf("present.css 에 %q 가 없다", want)
		}
	}
	if !strings.Contains(p, `if (splitOf) { p.setAttribute("data-split-of", splitOf); p.setAttribute("data-split-at", String(splitAt + from)); }`) {
		t.Error("pager.js splitPre 가 줄 번호 없는 pre 조각에 블록 표지(data-split-of 지문·data-split-at 상대 줄)를 달지 않는다")
	}
	if strings.Contains(p, "splitPre.seq") {
		t.Error("pager.js 블록 표지가 호출 차례 번호에 기대면 같은 입력에서 값이 달라진다(데스크톱 비교기 — 2회차 리뷰)")
	}
	if !strings.Contains(readText(t, "ink.js"), ".itda-codecopy") {
		t.Error("ink.js BLOCKED 에 .itda-codecopy 가 없다")
	}
	// 터미널에 입력 단추(itda-markdown#168): 모양·인쇄 숨김·썸네일·축소본 숨김·발표 노트 칸 색, 판서·넘김·확대 제외.
	// 5차(사용자 결정 2026-12-03): 발표 덱·노트에도 단다 — 발표·발표 중 숨김과 덱 복제에서 떼기는 없다(청중·검은 화면은 present.css)
	for _, want := range []string{
		"button.itda-codedraft { position: absolute; top: 2px; right: 44px;",
		".pr-static button.itda-codedraft, #side-thumbs button.itda-codedraft { display: none; }",
		":where(.page-body, .sn-body, .pr-notes-body) pre:hover > button.itda-codedraft,",
		".pr-notes-body pre button.itda-codedraft { color: #9aa3b0; }",
		".pr-notes-body pre button.itda-codedraft.copied { color: #8fdfb2; }",
		".pr-notes-body pre button.itda-codedraft.failed { color: #ff9b9b; }",
		"button.itda-codedraft::after { content: \"\"; position: absolute; inset: -6px; }",
		"  button.itda-codedraft { display: none !important; }", // 인쇄
	} {
		if !strings.Contains(css, want) {
			t.Errorf("viewer.css 에 %q 가 없다", want)
		}
	}
	for _, gone := range []string{"#present button.itda-codedraft", "body.presenting button.itda-codedraft"} {
		if strings.Contains(css, gone) {
			t.Errorf("viewer.css 에 발표 숨김 %q 가 남았다(5차 — 발표 중에도 단추)", gone)
		}
	}
	for _, want := range []string{
		"#present.pr-audience .pr-deck .itda-codedraft, #present.pr-black-on .pr-deck .itda-codedraft { display: none !important; }",
		".itda-codedraft, .itda-codedraft *,", // 가장자리 커서 예외
	} {
		if !strings.Contains(pc, want) {
			t.Errorf("present.css 에 %q 가 없다", want)
		}
	}
	if !strings.Contains(readText(t, "ink.js"), ".itda-codecopy, .itda-codedraft,") {
		t.Error("ink.js BLOCKED 에 .itda-codedraft 가 없다")
	}
	pj := readText(t, "present.js")
	for _, want := range []string{
		`.pr-zoom-reset, .itda-codecopy, .itda-codedraft, .itda-codetitle";`, // NOT_STAGE
		`.pr-lightbox, .itda-codecopy, .itda-codedraft, .itda-codetitle";`,   // Z_BLOCKED
		`.itda-section-ask, .itda-codecopy, .itda-codedraft")) x.remove();`,  // 돋보기 사본
		`.itda-section-ask, .itda-codecopy, .itda-codedraft";`,               // 다음 장 미리보기 NEXT_DROP
	} {
		if !strings.Contains(pj, want) {
			t.Errorf("present.js 에 %q 가 없다", want)
		}
	}
	if strings.Contains(pj, `".ink-preview, .itda-codedraft"`) {
		t.Error("present.js 가 덱 복제에서 .itda-codedraft 를 뗀다(5차 — 발표 덱에도 단추)")
	}
}
