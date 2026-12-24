package mdoc

import (
	"fmt"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"
)

// 표 칸의 짧은 낱말 지키기(tablewords.go). 여기서는 어떤 표·칸에 표시를 다는지만 본다 — 실제 배치는 web/pager_words_test.go 의 대역과 브라우저가 본다.

const longCell = "이번 분기 매출 집계 기준을 출고일에서 세금계산서 발행일로 바꾸고 다시 계산해 임원 회의 전에 공유하기로 했다."

// wordMarks 는 첫 표의 data-words 값과, 쪼개도 되는 칸(data-word-break)·줄을 바꾸지 않을 칸(data-word-nowrap)의 글이다. 표시에 값이 있으면 「값:」 을 앞에 붙인다.
func wordMarks(t *testing.T, src string) (size string, broken, nowrap []string) {
	t.Helper()
	html := render(t, src).HTML
	if m := regexp.MustCompile(`<table[^>]*? data-words="([^"]*)"`).FindStringSubmatch(html); m != nil {
		size = m[1]
	}
	marked := func(name string) (out []string) {
		for _, m := range regexp.MustCompile(`(?s)<t[hd][^>]*? `+name+`="([^"]*)"[^>]*>(.*?)</t[hd]>`).FindAllStringSubmatch(html, -1) {
			v := regexp.MustCompile(`<[^>]*>`).ReplaceAllString(m[2], "")
			if m[1] != "" {
				v = m[1] + ":" + v
			}
			out = append(out, v)
		}
		return out
	}
	return size, marked("data-word-break"), marked("data-word-nowrap")
}

// tbl 은 머리와 행들로 파이프 표를 만든다.
func tbl(rows ...[]string) string {
	var b strings.Builder
	for i, r := range rows {
		b.WriteString("| " + strings.Join(r, " | ") + " |\n")
		if i == 0 {
			b.WriteString(strings.Repeat("|---", len(r)) + "|\n")
		}
	}
	return b.String()
}

func TestTableWords(t *testing.T) {
	url := "https://www.example.com/very/long/path/that/never/ends"
	columns := func(n int, body string) string {
		return "::::columns\n" + strings.Repeat(":::column\n"+body+":::\n", n) + "::::\n"
	}
	wide := func(n int, word string) string {
		head, row := make([]string, n), make([]string, n)
		for i := range head {
			head[i], row[i] = fmt.Sprint(i+1, "월"), word
		}
		return tbl(head, row)
	}
	minutes := tbl([]string{"구분", "담당자", "내용", "참석자"}, []string{"회의", "홍길동", longCell, "김철수, 이영희"})
	five := tbl([]string{"구분", "담당자", "참석자", "기한", "내용"}, []string{"회의", "홍길동", "김영희", "12월 24일", longCell})
	for _, c := range []struct {
		name, src, size string
		broken          []string
	}{
		{"짧은 열과 긴 글 열", minutes, "s", nil},
		{"긴 URL 칸만 쪼갠다", tbl([]string{"구분", "담당자", "주소"}, []string{"안내", "홍길동", url}, []string{"메일", "김영희", "없음"}), "s", []string{url}},
		{"한글 긴 낱말", tbl([]string{"이름", "값"}, []string{strings.Repeat("가나다라", 4), "1"}), "s", []string{strings.Repeat("가나다라", 4)}},
		// 상한 안의 가장 긴 낱말들 — 직함·날짜·금액은 지키고, 줄을 바꿀 자리(<br>)가 있으면 그 사이만 본다
		{"상한 안", tbl([]string{"직함", "날짜", "금액"}, []string{"개인정보보호책임자", "2026-12-24(목)", "11,604,924원"}), "m", nil},
		{"<br> 로 나눈 이름", tbl([]string{"참석자", "값"}, []string{"김철수부장<br>이영희과장<br>박민수대리", "1"}), "s", nil},
		{"글자 참조는 풀어서 잰다", tbl([]string{"가", "값"}, []string{"가&nbsp;나&nbsp;다&amp;라", "1"}), "s", nil},
		// 줄바꿈 없는 빈칸(U+00A0)은 낱말을 나누지 않는다
		{"줄바꿈 없는 빈칸", tbl([]string{"가", "값"}, []string{"가나다라마바&nbsp;사아자차카타파하", "1"}), "s", []string{"가나다라마바\u00a0사아자차카타파하"}},
		{"열 10개", tbl([]string{"번호", "구분", "담당자", "부서명", "시작일", "종료일", "상태", "우선도", "예산", "내용"},
			[]string{"1", "개발", "홍길동", "연구소", "3월 2일", "4월 9일", "진행중", "높음", "1,200", longCell}), "l", nil},
		// 넘치면 글 열의 낱말부터 푼다 — 그보다 넓은 합계 금액이 쪼개지지 않는다
		{"글 열부터 푼다", tbl([]string{"지점", "1분기", "2분기", "3분기", "4분기", "합계", "설명"},
			[]string{"서울", "1,234,567", "2,345,678", "3,456,789", "4,567,890", "11,604,924", "개인정보보호책임자에게 알리고 다시 계산해 임원 회의 전에 공유하기로 했다."}), "l",
			[]string{"room:개인정보보호책임자에게 알리고 다시 계산해 임원 회의 전에 공유하기로 했다."}},
		// 짧은 열뿐이어서 넘치면 가장 넓은 열부터
		{"가장 넓은 열을 푼다", tbl([]string{"가", "나", "다", "라", "마", "바", "사"}, []string{"1", "1,234,567", "11,604,924원", "1,234,567", "1,234,567", "1,234,567", "1,234,567"}), "l", []string{"room:11,604,924원"}},
		// 일정표: 기간(긴 낱말)은 날짜 하나씩 두 줄에 들 너비(wordBreakMin)를 셈에 넣는다
		{"네 열 일정표의 단계", tbl([]string{"번호", "내용", "상태", "기간"}, []string{"1", longCell, "진행중", "2027.1.4.(월)~2027.3.12.(금)"}), "m", []string{"2027.1.4.(월)~2027.3.12.(금)"}},
		{"일정표의 기간", tbl([]string{"번호", "내용", "담당 부서", "상태", "기간"}, []string{"1", longCell, "문화관광과", "진행중", "2027.1.4.(월)~2027.3.12.(금)"}), "m", []string{"2027.1.4.(월)~2027.3.12.(금)"}},
		{"담당자·예산까지 든 일정표", tbl([]string{"번호", "내용", "담당자", "예산", "상태", "기간"}, []string{"1", longCell, "김철수(팀장)", "12,000,000원", "진행중", "2027-04-05~2027-06-30"}), "l", []string{"2027-04-05~2027-06-30"}},
		// 예산표: 푼 열도 wordRoomMin 을 차지하므로, 합계만 잘게 부수는 대신 필요한 만큼 앞 분기까지 푼다. 그래도 안 들어가면 그대로 둔다
		{"예산표", tbl([]string{"사업명", "1분기", "2분기", "3분기", "4분기", "합계"}, []string{"서울점", "610,697,000원", "480,594,000원", "855,923,000원", "330,655,000원", "2,277,869,000원"}), "l",
			[]string{"room:330,655,000원", "room:2,277,869,000원"}},
		{"설명이 붙은 예산표", tbl([]string{"사업명", "1분기", "2분기", "3분기", "4분기", "합계", "설명"}, []string{"서울점", "610,697,000원", "480,594,000원", "855,923,000원", "330,655,000원", "2,277,869,000원", longCell}), "l",
			[]string{"room:610,697,000원", "room:480,594,000원", "room:855,923,000원", "room:330,655,000원", "room:2,277,869,000원"}},
		{"푼 너비로도 안 들어가는 예산표", wide(8, "2,277,869,000원"), "", nil},
		{"열이 아주 많으면 그대로 둔다", wide(14, "123,456"), "", nil},
		{"열이 많아도 짧으면 지킨다", wide(12, "1"), "l", nil},
		// 다단 칸 안은 제 몫으로 본다 — 두 단의 5열 표는 짧은 낱말이 남고, 네 단이면 자리가 없다
		{"두 단", columns(2, minutes), "l", nil},
		{"두 단의 5열", columns(2, five), "l", nil},
		{"네 단의 5열", columns(4, five), "", nil},
		{"단 너비 30%", "::::columns\n:::column{width=30%}\n" + five + ":::\n:::column\n가\n:::\n::::\n", "", nil},
		{"단 너비 80%", "::::columns\n:::column{width=80%}\n" + five + ":::\n:::column\n가\n:::\n::::\n", "m", nil},
	} {
		t.Run(c.name, func(t *testing.T) {
			size, broken, _ := wordMarks(t, c.src)
			if size != c.size || strings.Join(uniq(broken), "|") != strings.Join(c.broken, "|") {
				t.Errorf("data-words %q(기대 %q), 쪼개는 칸 %q(기대 %q)", size, c.size, broken, c.broken)
			}
		})
	}
}

// 같은 표를 여러 단에 넣은 사례의 겹친 칸을 한 번만 센다.
func uniq(s []string) (out []string) {
	for _, x := range s {
		if !strings.Contains("|"+strings.Join(out, "|")+"|", "|"+x+"|") {
			out = append(out, x)
		}
	}
	return out
}

// 짧은 열을 지키느라 글 열이 너무 좁아지면(가장 긴 칸이 wordTextLines 줄을 넘으면) 짧은 열을 푼다 — 칸이 한 쪽보다 길어지지 않게.
func TestTableWordsKeepsTextRoom(t *testing.T) {
	head := []string{"번호", "구분", "담당자", "부서명", "시작일", "종료일", "상태", "예산", "내용"}
	row := []string{"1", "개발", "김철수(팀장)", "연구소", "3월 2일", "4월 9일", "진행중", "12,000,000원", ""}
	marks := func(n int) (string, int) {
		row[8] = strings.Repeat(longCell+" ", n)
		size, broken, _ := wordMarks(t, tbl(head, row))
		return size, len(broken)
	}
	if size, n := marks(1); size != "l" || n != 0 {
		t.Errorf("한 번: data-words %q, 푼 칸 %d — 모두 지켜야 한다", size, n)
	}
	if size, n := marks(3); size != "l" || n != 1 {
		t.Errorf("세 번: data-words %q, 푼 칸 %d — 글 열 자리를 내느라 가장 넓은 예산 칸을 풀어야 한다", size, n)
	}
	if size, _ := marks(8); size != "" {
		t.Errorf("여덟 번: data-words %q — 글 열이 폭을 다 쓰면 표시하지 않는다", size)
	}
}

// 줄을 바꾸지 않을 칸: 지키는 칸 가운데 낱말 안에 WebKit 이 줄을 바꾸는 자리(쉼표·괄호·가운뎃점·빗금)가 있는 칸만, 줄마다 한 낱말이면 늘, 여러 낱말이 든
// 짧은 칸은 자리가 남을 때(값 line) 단다. 안쪽 링크·강조·코드는 글만 본다.
func TestTableWordsNowrap(t *testing.T) {
	money := []string{"1,234,567원", "2,345,678원", "3,456,789원"}
	for _, c := range []struct {
		name, src, size string
		nowrap          []string
	}{
		{"금액·날짜·이름", tbl([]string{"구분", "예산", "기한", "책임자", "내용"}, []string{"개발", "12,000,000원", "2026-12-24(목)", "김철수(팀장)", longCell}), "l",
			[]string{"12,000,000원", "2026-12-24(목)", "김철수(팀장)"}},
		{"빗금·가운뎃점", tbl([]string{"지점", "조직", "주기"}, []string{"서울/부산", "연구·개발", "1/4분기"}), "s", []string{"서울/부산", "연구·개발", "1/4분기"}},
		// 낱말 안에 문장부호가 없으면(끝에만 있어도) 달지 않는다 — 공백에서만 줄이 바뀐다
		{"막을 까닭이 없는 칸", tbl([]string{"구분", "이름", "상태"}, []string{"3월 2일", "홍길동, 김영희", "완료."}), "s", nil},
		{"긴 글 칸", tbl([]string{"구분", "내용"}, []string{"개발", longCell + "(끝)"}), "s", nil},
		{"긴 낱말 칸", tbl([]string{"구분", "주소"}, []string{"개발", "https://www.example.com/very/long/path"}), "s", nil},
		{"링크·강조·코드", tbl([]string{"가", "나", "다", "라"}, []string{"**12,000**원", "[서울/부산](https://example.com)", "*김철수(팀장)*", "`a,b`"}), "m",
			[]string{"12,000원", "서울/부산", "김철수(팀장)", "a,b"}},
		{"<br> 로 나눈 줄마다 한 낱말", tbl([]string{"참석자", "값"}, []string{"김철수(팀장)<br>이영희(과장)", "1"}), "s", []string{"김철수(팀장)이영희(과장)"}},
		{"그림이 든 칸", tbl([]string{"화면", "값"}, []string{"![](a.png)12,000원", "1"}), "s", nil},
		// 한 줄로 두면 19em 을 넘지만 단계는 s 그대로다 — 좁은 이어보기에서 짧은 낱말까지 잃지 않게
		{"여러 낱말이 든 짧은 칸", tbl([]string{"예산", "기한", "내용"}, []string{"약 3,000원", "12월 24일(목)", longCell}), "s", []string{"line:약 3,000원", "line:12월 24일(목)"}},
		{"여러 낱말이 든 긴 칸", tbl([]string{"참석자", "값"}, []string{"김철수(팀장), 이영희(과장)", "1"}), "s", nil},
		{"글 열의 여러 낱말 칸", tbl([]string{"구분", "내용"}, []string{"개발", longCell}, []string{"운영", "약 3,000원"}), "s", nil}, // 글 열은 남는 너비를 받으니 자리를 따로 잡지 않는다
		// 본문 폭에 자리가 없으면 여러 낱말 칸은 그대로 두고 한 낱말 칸만 지킨다
		{"자리가 없는 여러 낱말 칸", tbl(append([]string{"가", "나", "다", "예산"}, "설명"), append(money, "예산 12,000,000원", strings.Repeat(longCell+" ", 5))), "l", money},
		// 자리 때문에 푼 칸에도 단다 — 쪽 나눔기가 되살리면 쓴다(base.css 는 data-word-break 가 있으면 쓰지 않는다)
		{"자리 때문에 푼 칸", tbl([]string{"가", "나", "다", "라", "마", "바"}, append(money, "11,604,924원", "4,567,890원", "5,678,901원")), "l",
			append(money, "11,604,924원", "4,567,890원", "5,678,901원")},
	} {
		t.Run(c.name, func(t *testing.T) {
			size, _, nowrap := wordMarks(t, c.src)
			if size != c.size || strings.Join(nowrap, "|") != strings.Join(c.nowrap, "|") {
				t.Errorf("data-words %q(기대 %q), 줄을 바꾸지 않는 칸 %q(기대 %q)", size, c.size, nowrap, c.nowrap)
			}
		})
	}
}

// 코드는 고정폭 글자와 상자 여백으로 잰다 — 「GET/POST」 같은 코드 열이 많은 표가 이어보기에서 본문보다 넓어지지 않게.
func TestTableWordsCodeWidth(t *testing.T) {
	st := func(src string) float64 {
		s := newState([]byte(src), Meta{}, Options{})
		doc, _ := s.parseGuarded([]byte(src))
		x, _ := s.cellWidths(doc.FirstChild())
		return x.word
	}
	if got, want := st("`iiWW`"), 4*wordCodeEm+wordCodePad; math.Abs(got-want) > 1e-9 {
		t.Errorf("코드 너비 %v, 기대 %v", got, want)
	}
	if got, want := st("`가나`"), 2*runeEm('가')+wordCodePad; math.Abs(got-want) > 1e-9 {
		t.Errorf("한글 코드 너비 %v, 기대 %v", got, want)
	}
}

// 쪼개도 되는 칸의 최소 너비는 어림(wordBreakMin·wordRoomMin)과 base.css 의 min-width 가 같다 — 어긋나면 어림이 들어간다고 본 표가 이어보기에서 넘치거나,
// 칸이 어림보다 눌려 날짜 범위·합계가 잘게 부서진다. 쪽·이어보기 두 단계(33em·50em)의 세 자리에 짝으로 있다.
func TestTableWordsMinMatchesCSS(t *testing.T) {
	path, err := filepath.Abs(filepath.Join("..", "web", "base.css"))
	if err != nil {
		t.Fatal(err)
	}
	if p, ok := overlayReplace(t)[path]; ok {
		path = p
	}
	css, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string]float64{`[data-word-break]`: wordBreakMin, `[data-word-break="room"]`: wordRoomMin} {
		ms := regexp.MustCompile(regexp.QuoteMeta(name)+`\) \{ min-width: ([\d.]+)em; \}`).FindAllSubmatch(css, -1)
		if len(ms) != 3 {
			t.Errorf("base.css 의 %s 최소 너비 규칙이 %d 곳 — 3곳이어야 한다", name, len(ms))
		}
		for _, m := range ms {
			if got, _ := strconv.ParseFloat(string(m[1]), 64); got != want {
				t.Errorf("base.css 의 %s 최소 너비 %vem ≠ 어림 %vem", name, got, want)
			}
		}
	}
	if wordRoomMin*2 < wordKeepMax {
		t.Errorf("푼 칸의 최소 너비 %vem 의 두 줄에 지킬 낱말의 상한 %vem 이 들지 않는다", wordRoomMin, wordKeepMax)
	}
}
