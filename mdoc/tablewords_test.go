package mdoc

import (
	"fmt"
	"regexp"
	"strings"
	"testing"
)

// 표 칸의 짧은 낱말 지키기(tablewords.go). 여기서는 어떤 표·칸에 표시를 다는지만 본다 — 실제 배치는 web/pager_words_test.go 의 대역과 브라우저가 본다.

const longCell = "이번 분기 매출 집계 기준을 출고일에서 세금계산서 발행일로 바꾸고 다시 계산해 임원 회의 전에 공유하기로 했다."

// wordMarks 는 첫 표의 data-words 값과 쪼개도 되는 칸(data-word-break)의 글이다.
func wordMarks(t *testing.T, src string) (size string, broken []string) {
	t.Helper()
	html := render(t, src).HTML
	if m := regexp.MustCompile(`<table[^>]*? data-words="([^"]*)"`).FindStringSubmatch(html); m != nil {
		size = m[1]
	}
	for _, m := range regexp.MustCompile(`(?s)<t[hd][^>]*? data-word-break=""[^>]*>(.*?)</t[hd]>`).FindAllStringSubmatch(html, -1) {
		broken = append(broken, regexp.MustCompile(`<[^>]*>`).ReplaceAllString(m[1], ""))
	}
	return size, broken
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
			[]string{"서울점", "1,234,567", "2,345,678", "3,456,789", "4,567,890", "11,604,924", "이번 분기 세금계산서를 기준으로 다시 계산해 임원 회의 전에 공유하기로 했다."}), "l",
			[]string{"이번 분기 세금계산서를 기준으로 다시 계산해 임원 회의 전에 공유하기로 했다."}},
		// 짧은 열뿐이어서 넘치면 가장 넓은 열부터
		{"가장 넓은 열을 푼다", tbl([]string{"가", "나", "다", "라", "마", "바", "사"}, []string{"1,234,567", "1,234,567", "11,604,924", "1,234,567", "1,234,567", "1,234,567", "1,234,567"}), "l", []string{"11,604,924"}},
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
			size, broken := wordMarks(t, c.src)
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
	head := []string{"번호", "구분", "담당자", "부서명", "시작일", "종료일", "상태", "우선도", "예산", "내용"}
	row := []string{"1", "개발", "홍길동", "연구소", "3월 2일", "4월 9일", "진행중", "높음", "1,200", ""}
	marks := func(n int) (string, int) {
		row[9] = strings.Repeat(longCell+" ", n)
		size, broken := wordMarks(t, tbl(head, row))
		return size, len(broken)
	}
	if size, n := marks(1); size != "l" || n != 0 {
		t.Errorf("한 번: data-words %q, 푼 칸 %d — 모두 지켜야 한다", size, n)
	}
	if size, n := marks(4); size != "l" || n < 2 {
		t.Errorf("네 번: data-words %q, 푼 칸 %d — 글 열 자리를 내느라 짧은 칸을 풀어야 한다", size, n)
	}
	if size, _ := marks(8); size != "" {
		t.Errorf("여덟 번: data-words %q — 글 열이 폭을 다 쓰면 표시하지 않는다", size)
	}
}
