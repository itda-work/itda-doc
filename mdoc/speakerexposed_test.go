package mdoc

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/itda-work/itda-markdown/internal/timingtest"
)

// 본문에 나가는 발표자 노트(speakerexposed.go, itda-work/itda-docs#93).

// exposed 는 speaker-exposed 경고의 줄과, Speaker 를 켜지 않은 렌더가 본문을 내지 않는지(held)다. 옵션과 상관없이 같은 경고가 심각도 error 로
// 나고, 문구에 노트 글이 없으며, 본문을 내지 않는 결과에는 노트 글이 아무 데도 없고, Speaker 를 켠 렌더는 본문을 내는지도 본다.
func exposed(t *testing.T, src string) (lines []int, held bool) {
	t.Helper()
	var first []Warning
	for i, o := range []Options{{}, {DropNotes: true}, {Speaker: true}, {Speaker: true, DropNotes: true}} {
		var ws []Warning
		r := render(t, src, o)
		if i == 0 {
			held = withheld(r)
		}
		if withheld(r) != (held && !o.Speaker) || withheld(r) && strings.Contains(resultJSON(t, r), secret) {
			t.Errorf("%q %+v: 본문을 내지 않음=%v, 옵션 없이 %v\n%s", src, o, withheld(r), held, resultJSON(t, r))
		}
		for _, w := range r.Warnings {
			if w.Code != WarnSpeakerExposed {
				continue
			}
			ws = append(ws, w)
			if w.Severity != SeverityError || strings.Contains(w.Message, secret) {
				t.Errorf("%q %+v: %+v", src, o, w)
			}
		}
		if i == 0 {
			first = ws
		} else if !slices.Equal(ws, first) {
			t.Errorf("%q %+v: 경고 %+v, 옵션 없이 %+v", src, o, ws, first)
		}
	}
	for _, w := range first {
		lines = append(lines, w.Line)
	}
	return lines, held
}

func TestSpeakerExposed(t *testing.T) {
	const note = ":::speaker\n비밀\n:::\n"
	for _, c := range []struct {
		name, src string
		want      []int
	}{
		// 열리지 않은 여는 줄 — 앞 블록에 이어진 것
		{"문단", "# 가\n\n요점\n" + note + "\n끝\n", []int{4}},
		{"목록 항목", "- 하나\n" + note, []int{2}},
		{"표", "| 가 |\n|---|\n| 나 |\n" + note, []int{4}},
		{"인용", "> 하나\n" + note, []int{2}},
		{"인용 안", "> 하나\n> :::speaker\n> 비밀\n> :::\n", []int{2}},
		{"그림", "![그림](a.png)\n" + note, []int{2}},
		{"정의 목록", "용어\n: 뜻\n" + note, []int{3}},
		{"각주 정의", "글[^a]\n\n[^a]: 각주\n" + note, []int{4}},
		{"참조 정의", "[a]: http://example.com\n" + note, []int{2}},
		{"그려지지 않는 HTML", "<div>\n:::speaker\n\n비밀\n\n:::\n</div>\n", []int{2}},
		{"닫히지 않은 코드 펜스", "```\n코드\n\n" + note, []int{4}},
		{"짝이 어긋난 인라인 코드", "`명령\n:::speaker\n비밀 `코드`\n:::\n", []int{2}},
		// 여는 줄 자체가 틀린 것
		{"뒤에 글", ":::speaker 비밀\n비밀\n:::\n", []int{1}},
		{"뒤에 주석", ":::speaker <!-- 메모 -->\n비밀\n:::\n", []int{1}},
		{"4칸", "글\n\n    :::speaker\n    비밀\n    :::\n", []int{3}},
		{"탭", "글\n\n\t:::speaker\n\t비밀\n\t:::\n", []int{3}},
		{"콜론 둘", "::speaker\n비밀\n:::\n", []int{1}},
		{"전각 콜론", "：：：speaker\n비밀\n：：：\n", []int{1}},
		{"class=", "::: {class=\"speaker\"}\n비밀\n:::\n", []int{1}},
		{"점 없음", "::: {speaker}\n비밀\n:::\n", []int{1}},
		{"떨어진 괄호", ":::{.speaker}{.b}\n비밀\n:::\n", []int{1}},
		{"따옴표", ":::speaker {time=\"3분}\n비밀\n:::\n", []int{1}},
		{"값의 빈칸", ":::speaker {title=비밀 말}\n비밀\n:::\n", []int{1}},
		{"이름 뒤 보이지 않는 글자", ":::speaker\u200b\n비밀\n:::\n", []int{1}},
		{"콜론 뒤 보이지 않는 글자", ":::\u00a0speaker\n비밀\n:::\n", []int{1}},
		{"이름의 오타", "글\n:::speakr\n비밀\n:::\n", []int{2}},
		{"대소문자", "글\n::: Speaker\n비밀\n:::\n", []int{2}},
		{"다른 이름에 붙인 것", "글\n:::box {.speaker}\n비밀\n:::\n", []int{2}},
		{"이름이 있어 이름 검사가 보지 않는 class", ":::box {.Speaker}\n비밀\n:::\n", []int{1}},
		{"문단 다음의 둘째 class", "글\n::: {.x .speakr}\n비밀\n:::\n", []int{2}},
		{"class= 의 오타", "글\n::: {class=\"speakr\"}\n비밀\n:::\n\n    ::: {class=speakr}\n    비밀\n    :::\n\n::: {class='speakr' 첫장}\n비밀\n:::\n\n::: {.x Class = \"speakr}\n비밀\n:::\n\n글\n::: {class=\"a,speakr\"}\n비밀\n:::\n", []int{2, 6, 10, 14, 19}},
		{"둘째 낱말", ":::notes speaker\n비밀\n:::\n\n::: box speaker\n비밀\n:::\n\n:::notes,speaker\n비밀\n:::\n\n:::box 제목 speakr {.x}\n비밀\n:::\n", []int{1, 5, 9, 13}},
		{"할 일·표·강조 안", "- [ ] :::speaker\n\n| :::speaker |\n|---|\n\n**:::speaker**\n", []int{1, 3, 6}},
		// 닫는 펜스를 빠뜨려 닫힌 코드 블록에 든 노트
		{"닫는 펜스를 빠뜨림", "```python\n가\n\n" + note + "\n```python\n나\n```\n\n끝\n", []int{4}},
		{"닫는 펜스를 빠뜨림 — 정보 글 없음", "```\n가\n\n" + note + "\n```\n나\n```\n\n끝\n", []int{4}},
		{"닫는 펜스를 빠뜨림 — 긴 물결표", "~~~~\n가\n\n" + note + "\n~~~~~ py `a`\n나\n~~~~~\n", []int{4}},
		{"닫는 펜스를 빠뜨림 — 뒤의 펜스는 목록 안", "```\n가\n\n" + note + "\n- ```sh\n  나\n  ```\n", []int{4}},
		{"닫는 펜스를 빠뜨림 — 인용 안", "> ```\n> 가\n>\n> :::notes {.speaker}\n> 비밀\n> :::\n>\n> ```sh\n> 나\n> ```\n", []int{4}},
		{"닫는 펜스를 빠뜨림 — 어긋난 자리는 뒤의 블록", "```\n가\n\n" + note + "\n```\n나\n```\n\n글\n\n```sh\n다\n```\n", []int{4}},
		{"목록과 함께 끝난 펜스의 닫는 줄이 코드를 엶", "- ```\n가\n```\n\n" + note + "\n- ```\n나\n```\n", []int{5}},
		// 닫히지 않은 노트
		{"목록이 먼저 끝남", "- 항목\n\n  :::speaker\n  비밀 1\n\n비밀 2\n  :::\n\n글\n", []int{3}},
		{"번호 목록이 먼저 끝남", "1. 항목\n\n   :::speaker\n   첫 말\n\n  비밀\n   :::\n2. 다음\n", []int{3}},
		{"인용이 먼저 끝남", "> :::speaker\n> 첫 말\n\n비밀\n", []int{1}},
		{"문서 끝까지", "글\n\n:::speaker\n비밀\n\n# 본문\n", []int{3}},
		{"문서 끝까지 — 인용 안", "글\n\n> :::speaker\n> 비밀\n\n", []int{3}},
		{"문서 끝까지 — 안의 상자도 열리지 않음", ":::speaker\n말할 것\n:::box\n비밀\n", []int{1, 3}},
		{"각주 정의 안에서 닫지 않음", "글[^a]\n\n[^a]: :::speaker\n    비밀\n\n끝\n", []int{3}},
		// 노트 안에서 열리지 않은 상자
		{"노트 안 문단 다음 상자", "# 가\n\n:::speaker\n말할 것\n:::box\n상자\n:::\n비밀\n:::\n\n끝\n", []int{5}},
		{"노트 안 문단 다음 노트", ":::speaker\n말할 것\n:::notes\n상자\n:::\n비밀\n:::\n", []int{3}},
		{"노트를 닫는 줄을 빠뜨림", ":::speaker\n말할 것\n:::box 제목\n상자\n:::\n비밀\n", []int{3}},
		// 짝 없는 닫는 줄
		{"안쪽 상자가 목록과 함께 끝남", ":::speaker\n- 항목\n\n  :::box\n  상자\n\n말\n:::\n비밀\n:::\n\n끝\n:::\n", []int{4}},
		{"바깥 상자까지 밀림", ":::box\n:::speaker\n말\n:::\n비밀\n:::\n:::\n\n끝\n", []int{7}},
		{"둘째 노트", note + "\n글\n\n" + note + "비밀\n:::\n", []int{11}},

		// 제목·이미지에 붙인 .speaker — 노트가 아니다
		{"제목", "# 가\n\n## 비밀 {.speaker}\n\n비밀\n", []int{3}},
		{"제목의 다른 꼴", "# 비밀 {#a .x .Speaker}\n\n비밀 {.SPEAKER}\n===\n\n## 비밀{.speaker}\n\n## 비밀 {class=\"x speaker\"}\n\n## 비밀 {.speaker 비밀}\n\n## 비밀 {#a.speaker}\n", []int{1, 3, 6, 8, 10, 12}},
		{"이미지", "글 ![비밀](a.png){.speaker}\n\n![](비밀.png){.fit .Speaker width=40%}\n\n![비밀](a.png) {.speaker}\n\n[![비밀](a.png){.speaker}](b)\n", []int{1, 3, 5, 7}},
		{"제목 안 이미지", "## ![비밀](a.png){.speaker}\n", []int{1}},
		{"목록·인용·슬라이드 노트·각주 안", "- # 비밀 {.speaker}\n\n> ![비밀](a.png){.speaker}\n\n:::notes\n## 비밀 {.speaker}\n:::\n\n글[^a]\n\n[^a]: ![비밀](a.png){.speaker}\n", []int{1, 3, 6, 11}},

		// 이름을 잘못 적어 보통 상자로 열린 것
		{"오타", ":::speakr\n비밀\n:::\n\n:::Speaker\n비밀\n:::\n\n::: SPEAKER :::\n비밀\n:::\n\n:::sepaker\n비밀\n:::\n\n:::speaker-note\n비밀\n:::\n\n:::speaker비밀\n비밀\n:::\n", []int{1, 5, 9, 13, 17, 21}},
		{"오타 — class", "::: {.speakr}\n비밀\n:::\n\n::: {.x .speakers #a}\n비밀\n:::\n\n:::notes {.speakr}\n비밀\n:::\n\n::: {class=\"x speakr\"}\n비밀\n:::\n\n::: {#a.speakr}\n비밀\n:::\n", []int{1, 5, 9, 13, 17}},
		{"오타 — 영문자가 아닌 글자", ":::speakｅr\n비밀\n:::\n\n:::ｓｐｅａｋｅｒ\n비밀\n:::\n\n:::ㄴpeaker\n비밀\n:::\n\n:::speakeㄱ\n비밀\n:::\n\n::: {.speakér}\n비밀\n:::\n\n앞\n:::ㄴpeaker\n비밀\n:::\n", []int{1, 5, 9, 13, 17, 22}},
		{"오타 — class= 의 문장 부호", "::: {class=“speakr”}\n비밀\n:::\n\n::: {class=.speakr}\n비밀\n:::\n\n::: {class=\"x,speakr\"}\n비밀\n:::\n", []int{1, 5, 9}},
		{"오타 — 감싼 블록 안", "- 가\n\n  :::speakr\n  비밀\n  :::\n\n> :::speakr\n> 비밀\n> :::\n\n:::box\n:::speakr\n비밀\n:::\n:::\n\n:::notes\n:::speakr\n비밀\n:::\n:::\n\n글[^a]\n\n[^a]: :::speakr\n    비밀\n    :::\n", []int{3, 7, 12, 18, 25}},
		{"오타 — 닫지 않음", "글\n\n:::speakr\n비밀\n", []int{3}},
		{"오타 — 제대로 쓴 노트와 함께", note + "\n:::speakr\n비밀\n:::\n", []int{5}},

		// 알리지 않는 것
		{"가깝지 않은 이름", ":::spkr\n글\n:::\n\n:::loudspeaker\n글\n:::\n\n::: {.my-speaker}\n글\n:::\n\n:::연사\n글\n:::\n\n:::ㄴㅔeaker\n글\n:::\n\n:::발표자용노트\n글\n:::\n", nil},
		{"발표자 노트 안의 이름", ":::speaker\n:::speakr\n비밀\n:::\n\n::: {.Speaker}\n비밀\n:::\n:::\n", nil},
		{"보이려고 적은 오타", "```\n:::speakr\n:::\n```\n\n<!--\n:::speakr\n:::\n-->\n\n- `:::speakr` 는 오타다\n", nil},
		{"제목·이미지의 가까운 이름과 다른 자리", "## 연사 {.speakers}\n\n## 가 {.speaker-list #speaker}\n\n## 나 \\{.speaker}\n\n## 다 `{.speaker}`\n\n## 라 {title=\"a .speaker\"}\n\n![](a.png){.speakers} ![](https://youtu.be/9Luu4itC-Zs){poster=a.speaker.jpg}\n\n`![](a.png){.speaker}`\n\n```\n# 가 {.speaker}\n```\n\nspeaker {.speaker}\n", nil},
		{"발표자 노트 안의 제목·이미지", ":::speaker\n## 비밀 {.speaker}\n\n![비밀](a.png){.speaker}\n\n글[^a]\n\n[^a]: ![비밀](a.png){.speaker}\n:::\n", nil},
		{"제대로 쓴 노트", "# 가\n" + note + "\n- 하나\n\n  :::speaker\n  비밀\n\n  :::box\n  비밀\n  :::\n  :::\n\n> :::speaker\n> 비밀\n> :::\n", nil},
		{"속성 꼴", "::: {.speaker}\n비밀\n:::\n\n:::notes {.speaker}\n비밀\n:::\n", nil},
		{"발표자 노트가 없으면 짝 없는 줄을 보지 않음", "글\n:::box\n상자\n:::\n", nil},
		{"첫 노트 앞의 짝 없는 줄", "글\n:::box\n상자\n:::\n\n" + note, nil},
		{"코드 펜스", "```markdown\n" + note + "```\n\n~~~\n글\n:::speaker\n~~~\n\n" + note + "\n```\n:::box\n:::\n```\n", nil},
		{"펜스까지 보인 코드", "````markdown\n```python\n가\n```\n\n" + note + "\n```sh\n나\n```\n````\n\n~~~\n```sh\n" + note + "```\n~~~\n", nil},
		{"닫는 줄이 바깥을 닫지 않는 안쪽 펜스", "```python\n\"\"\"\n    ```js\n    가\n    ```\n\"\"\"\n```\n\n```\n> ```js\n> 가\n> ```\n```\n\n```sh\n``` `가`\n```\n\n```\n" + note + "```\n", nil},
		{"글로 적은 이름", ":::notes `speaker` 와 견준다\n", nil},
		{"들여쓴 코드의 상자", note + "\n글\n\n    :::box\n    상자\n    :::\n", nil},
		{"노트 안 코드", ":::speaker\n```\n:::box\n```\n\n    :::box\n:::\n", nil},
		{"HTML 주석", "<!--\n" + note + "-->\n\n글 <!-- 가\n:::speaker\n나 --> 글\n", nil},
		{"인라인 코드", "- `:::speaker` 는 발표자 노트다\n- 발표자 노트는 :::speaker 로 적는다\n`:::speaker`\n", nil},
		{"다른 상자의 값", ":::chart {type=bar title=\"smart speaker\"}\n| 달 | 값 |\n|---|---|\n| 1월 | 3 |\n:::\n\n글\n:::box {title=\"a speaker\"}\n\n글\n:::box {class=\"x\" title=\"speakr\"}\n", nil},
		{"낱말", "speaker\n\nstd::speaker\n\n10::30 speaker\n\n:: loudspeaker\n", nil},
	} {
		got, held := exposed(t, c.src)
		if !slices.Equal(got, c.want) {
			t.Errorf("%s: 경고 줄 %v, 기대 %v\n%s", c.name, got, c.want, c.src)
		}
		if want := len(c.want) > 0 && !strings.HasPrefix(c.name, "문서 끝까지"); held != want { // 문서 끝까지 닫히지 않은 노트는 글이 새지 않는다
			t.Errorf("%s: 본문을 내지 않음=%v, 기대 %v\n%s", c.name, held, want, c.src)
		}
	}
}

// 발표자 노트의 이름을 잘못 적은 줄에는 speaker-exposed 하나만 난다 — unknown-container 와 함께 나지 않고, 문구는 고칠 꼴을 말하되 적은 이름을 옮기지
// 않는다. 아는 이름을 받지 않은 렌더(ContainerNames 가 nil)도 본문을 닫는다. speaker 와 가까운 이름이 테마에 있으면 그 상자라 그대로 그린다.
func TestSpeakerTypo(t *testing.T) {
	names := map[string][]string{"없음": nil, "빈 목록": {}, "문법": ContainerNames(), "테마": append(ContainerNames(), "speakers", "speaker-card")}
	for open, theme := range map[string]bool{ // 테마에 있는 이름인지
		":::speakr": false, ":::Speaker": false, ":::Speakers": false, ":::speaker_card": false, "::: {.speakr}": false, "::: {.speakr .zzz}": false,
		"::: {.speakers .speakr}": false, ":::speakers {.speakr}": false, ":::box {.speakr}": false, ":::ㄴpeaker": false, "::: {.ｓｐｅａｋｅｒ}": false,
		":::speakers": true, ":::speaker-card": true, "::: {.speakers}": true, "::: {.box .speakers}": true, ":::box {.speakers}": true, "::: {class=\"speakers\"}": true, "::: {class=.speakers}": true, "::: {#a.speakers}": true,
	} {
		for what, known := range names {
			src := "앞\n\n" + open + "\n비밀\n:::\n\n끝\n"
			fine := theme && what == "테마"
			for _, on := range []bool{false, true} {
				r := render(t, src, Options{ContainerNames: known, Speaker: on})
				var at []Warning
				for _, w := range r.Warnings {
					if w.Code == WarnSpeakerExposed || w.Code == WarnUnknownContainer {
						at = append(at, w)
					}
				}
				if withheld(r) != (!fine && !on) || strings.Contains(resultJSON(t, r), secret) == withheld(r) {
					t.Errorf("%s 아는 이름 %s Speaker=%v: 본문을 내지 않음=%v\n%s", open, what, on, withheld(r), r.HTML)
				}
				if fine {
					if len(at) != 0 {
						t.Errorf("%s 테마에 있는 이름: %+v", open, at)
					}
					continue
				}
				if len(at) != 1 || at[0].Code != WarnSpeakerExposed || at[0].Line != 3 || at[0].Severity != SeverityError || !strings.Contains(at[0].Message, ":::speaker 만") ||
					strings.Contains(at[0].Message, strings.Trim(open, ": {.}")) {
					t.Errorf("%s 아는 이름 %s Speaker=%v: %+v", open, what, on, at)
				}
			}
		}
	}
	// 테마의 상자를 열지 못한 줄도 발표자 노트로 보지 않는다. 같은 줄이 speaker 도 뜻하면 본다
	for src, want := range map[string]bool{"글\n:::speakers\n비밀\n:::\n": false, "글\n::: {.x .speakers}\n비밀\n:::\n": false, "글\n::: {class=\"speakers\"}\n비밀\n:::\n": false, ":::speakers 제목\n비밀\n:::\n": false,
		"글\n:::speakers speaker\n비밀\n:::\n": true, "글\n::: {.speakers .speakr}\n비밀\n:::\n": true, "글\n::: {class=\"speakers speakr\"}\n비밀\n:::\n": true, "글\n:::speakr\n비밀\n:::\n": true} {
		if r := render(t, src, Options{ContainerNames: names["테마"]}); withheld(r) != want || hasWarn(r, WarnSpeakerExposed) != want {
			t.Errorf("%q: 본문을 내지 않음=%v, 기대 %v %+v", src, withheld(r), want, r.Warnings)
		}
	}
	// 노트 안의 이름은 지금처럼 모르는 이름이다(글은 이미 빠졌다)
	src := ":::speaker\n:::speakr\n비밀\n:::\n:::\n\n끝\n"
	r := render(t, src, Options{ContainerNames: ContainerNames(), Speaker: true})
	if len(r.Warnings) != 1 || r.Warnings[0].Code != WarnUnknownContainer || r.Warnings[0].Line != 2 {
		t.Errorf("노트 안의 오타: %+v", r.Warnings)
	}
	if r = render(t, src, Options{ContainerNames: ContainerNames()}); withheld(r) || len(r.Warnings) != 0 || strings.Contains(r.HTML, secret) {
		t.Errorf("노트 안의 오타가 본문을 닫음: %s %+v", r.HTML, r.Warnings)
	}
}

// 글이 드러난 문서를 Speaker 없이 렌더한 결과다: 본문·목차·슬라이드 단계·편집기 토큰·문서 모델이 없고, 머리말과 경고(줄·코드)는 남는다.
func TestSpeakerExposedWithheld(t *testing.T) {
	src := "---\ntitle: 제목\ntoc: maybe\n---\n\n[TOC]\n\n# 가\n\n요점\n:::speaker\n비밀[비밀](javascript:비밀)\n\n```go\n비밀\n```\n\n<비밀 b>\n:::\n\n:::speaker\n비밀\n:::\n"
	on, err := Parse([]byte(src), Options{Speaker: true})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(on.HTML, secret) || len(on.TOC) != 1 || on.Root() == nil {
		t.Fatalf("Speaker 를 켠 렌더가 본문을 내지 않음\n%s", on.HTML)
	}
	for _, drop := range []bool{false, true} {
		d, err := Parse([]byte(src), Options{DropNotes: drop})
		if err != nil {
			t.Fatal(err)
		}
		if !withheld(d.Result) || d.TOC != nil || d.TOCPlaced || d.SlideLevel != 0 || d.EditorTokens != nil || d.Speaker != nil || d.Meta.Title != "제목" {
			t.Errorf("DropNotes=%v: %s", drop, resultJSON(t, d.Result))
		}
		if d.Root() != nil || d.Source() != nil || !slices.Equal(d.RawLines(), []string{ExposedNotice}) {
			t.Errorf("DropNotes=%v: 문서 모델이 열림 %q %q", drop, d.Source(), d.RawLines())
		}
		if !slices.Equal(d.SpeakerLines, on.SpeakerLines) || len(d.SpeakerLines) != 1 {
			t.Errorf("DropNotes=%v: 노트 줄 %v, Speaker 를 켜면 %v", drop, d.SpeakerLines, on.SpeakerLines)
		}
		at := func(ws []Warning) (out []string) {
			for _, w := range ws {
				out = append(out, fmt.Sprintf("%d %s %s", w.Line, w.Code, w.Severity))
			}
			return out
		}
		if got, want := at(d.Warnings), at(on.Warnings); !slices.Equal(got, want) || len(want) != 3 {
			t.Errorf("DropNotes=%v: 경고 %v, Speaker 를 켜면 %v", drop, got, want)
		}
		if strings.Contains(resultJSON(t, d.Result), secret) {
			t.Errorf("DropNotes=%v: 노트 글이 남음 %s", drop, resultJSON(t, d.Result))
		}
	}
	if strings.Contains(ExposedNotice, "노트") { // 문서를 보는 사람이 읽는 글이다
		t.Errorf("안내가 노트를 말함: %s", ExposedNotice)
	}
}

// 제목·이미지의 .speaker 는 class 로도 남지 않고, 이미지의 다른 속성은 그대로 읽는다. 발표자 노트 안에서는 버린 속성으로 알린다.
func TestSpeakerAttrDropped(t *testing.T) {
	src := "## 가 {.Speaker .x}\n\n![설명](a.png){.speaker width=40%}\n"
	r := render(t, src, Options{Speaker: true})
	if strings.Contains(strings.ToLower(r.HTML), "speaker") || !strings.Contains(r.HTML, `<h2 id="가" class="x"`) || !strings.Contains(r.HTML, `width:40%`) || len(r.Warnings) != 2 {
		t.Errorf("%s\n%+v", r.HTML, r.Warnings)
	}
	r = render(t, ":::speaker\n"+src+":::\n", Options{Speaker: true})
	if len(r.Warnings) != 2 || r.Warnings[0].Code != WarnBadAttribute || r.Warnings[0].Line != 2 || r.Warnings[1].Code != WarnBadAttribute || r.Warnings[1].Line != 4 || strings.Contains(strings.ToLower(r.Speaker[0].HTML), "speaker") {
		t.Errorf("노트 안: %s\n%+v", r.Speaker[0].HTML, r.Warnings)
	}
}

// 발표자 노트의 여는 줄에 적은 글은 어느 경고에도 없다 — 노트가 열렸든 아니든, Speaker 를 켰든 아니든.
func TestSpeakerOpenLineText(t *testing.T) {
	for _, src := range []string{
		":::비밀 {.speaker}\n글\n:::\n",                                // 이름
		":::비밀 {.speaker}\n글\n",                                     // 닫지 않음
		":::speaker\n:::비밀 {.speaker}\n글\n",                         // 노트 안
		":::speaker\n- 가\n\n  :::비밀 {.speaker}\n  글\n\n      :::\n", // 노트 안, 들여쓴 닫는 줄
		":::column {.speaker width=비밀}\n글\n:::\n",                   // 길이
		":::speaker {비밀}\n글\n:::\n",                                 // 읽지 못한 속성
		"::: {.speaker 비밀=1}\n글\n:::\n",
		"::: {class=\"speakr\" 비밀}\n글\n:::\n",
		":::speaker {#비밀 .비밀 a=비밀}\n글\n:::\n",
		":::speaker비밀\n글\n",                      // 이름에 붙여 적은 글, 닫지 않음
		":::speaker비밀\n- 가\n\n      :::\n",       // 들여쓴 닫는 줄
		":::speakr\n:::speaker비밀\n글\n:::\n:::\n", // 오타 안
	} {
		for _, o := range []Options{{ContainerNames: ContainerNames()}, {Speaker: true, ContainerNames: ContainerNames()}} {
			r := render(t, src, o)
			if len(r.Warnings) == 0 {
				t.Errorf("%q: 경고가 없음", src)
			}
			for _, w := range r.Warnings {
				if j, _ := json.Marshal(w); strings.Contains(string(j), secret) {
					t.Errorf("%q Speaker=%v: %s", src, o.Speaker, j)
				}
			}
			for _, w := range firstParseWarnings(src, o) { // 노트 안의 것은 밖으로 내기 전에 문구를 바꾸지만(speakerWarnings) 처음부터 싣지 않는다
				if strings.Contains(w.Message, secret) {
					t.Errorf("%q: 파싱 경고 %+v", src, w)
				}
			}
		}
	}
	// 발표자 노트가 아니면 무엇이 틀렸는지 그대로 말한다
	for src, want := range map[string]string{":::column {width=넓게}\n:::\n": `"넓게"`, ":::box {넓게}\n:::\n": `"넓게"`, ":::넓게\n글\n": ":::넓게 가 닫히지"} {
		if r := render(t, src); len(r.Warnings) != 1 || !strings.Contains(r.Warnings[0].Message, want) {
			t.Errorf("%q: %+v", src, r.Warnings)
		}
	}
}

// firstParseWarnings 는 노트를 비우기 전 원문을 파싱하며 낸 경고다.
func firstParseWarnings(src string, o Options) []Warning {
	st := newState([]byte(src), Meta{}, o)
	st.parseGuarded([]byte(src))
	return st.warns
}

// 노트 글이 본문에 나가면 반드시 speaker-exposed 가 난다 — 앞 블록·여는 줄·안쪽 글·닫는 줄·감싼 블록을 모두 곱해 본다. 저자의 뜻은 늘 「표식은
// 노트 안」 이다. 제대로 쓴 조합에서는 나지 않는다. 본문은 Speaker 를 켠 렌더로 보고, 끈 렌더의 결과에는 표식이 아무 데도 없어야 한다.
func TestSpeakerNeverLeaksSilently(t *testing.T) {
	befores := []string{"", "글\n\n", "글\n", "# 제목\n", "- 항목\n", "- 항목\n\n", "1. 항목\n", "> 인용\n", "| 가 |\n|---|\n| 나 |\n", "![그림](a.png)\n", "용어\n: 뜻\n",
		"[^a]: 각주\n", "글[^a]\n\n[^a]: 각주\n", "[r]: /u\n", "---\n", "***\n", "$$\nx\n$$\n", "$$\nx\n", "```\nx\n```\n", "```\nx\n", "<div>\n", "<div>\n\n", "    코드\n", "`가\n", ":::box\n가\n:::\n", ":::box\n", "글 \\\n"}
	opens := []string{":::speaker", "::: speaker :::", "::::speaker", "::: {.speaker}", ":::box {.speaker}", ":::speaker {.x}", "   :::speaker", // 연다
		":::speaker 첫 장", ":::speaker <!-- 가 -->", "    :::speaker", "\t:::speaker", "::speaker", "::: {class=speaker}", "::: {class='x speaker'}", ":::speaker {a=\"b}", ":::speaker {a=b c}",
		":::{.speaker}{.b}", ":::speaker\u200b", ":::\u00a0speaker", ":::speaker.", ":::speaker,", ":::**speaker**", "::: {#a.speaker}", "::: {.box,.speaker}", ":::notes speaker",
		":::speakr", ":::Speaker", "::: {.x .speakr}", ":::box {.speakr}", "::: {class=\"speakr\"}", "::: {class=speakr 첫장}"} // 이름의 오타 — 앞의 다섯은 보통 상자로 열린다
	good := opens[:7]
	inners := []string{"S\n", "S\n\nS\n", "- S\n\n  S\n", ":::box\nS\n:::\nS\n", "가\n:::box\nS\n:::\nS\n", "가\n:::notes\nS\n:::\nS\n", "- 가\n:::box\nS\n:::\n\nS\n", "가\n:::box 제목\nS\n:::\nS\n",
		"- 가\n\n  :::box\n  S\n\nS\n:::\nS\n", "```\n:::\nS\n```\nS\n", "S\n```sh\nS\n```\nS\n", "가\n    :::box\n:::\nS\n", "<div>\n:::box\nS\n:::\nS\n", "    :::box\n    S\n    :::\nS\n", "S\n    :::\nS\n"}
	closes := []string{":::\n", "", "    :::\n", ":::\u200b\n"}
	frames := []struct{ first, rest string }{{"", ""}, {"- ", "  "}, {"> ", "> "}, {"1. ", "  "}, {"- ", ""}} // 뒤의 둘은 들여쓰기가 모자란다
	const mark = "SECRETMARK"
	n, leaks := 0, 0
	for _, b := range befores {
		end := "\n끝\n"
		if b == "```\nx\n" { // 닫는 펜스를 빠뜨렸고 뒤에 짝이 맞는 코드 블록이 있다
			end = "\n```sh\nx\n```\n"
		}
		for _, o := range opens {
			for ii, in := range inners {
				for _, c := range closes {
					for fi, f := range frames {
						body := b + o + "\n" + strings.ReplaceAll(in, "S", mark) + c
						lines := strings.Split(strings.TrimSuffix(body, "\n"), "\n")
						for i, l := range lines {
							if i == 0 {
								lines[i] = f.first + l
							} else if l != "" || f.rest == "> " {
								lines[i] = f.rest + l
							}
						}
						src := strings.Join(lines, "\n") + "\n" + end
						r := render(t, src, Options{Speaker: true})
						n++
						warned := hasWarn(r, WarnSpeakerExposed)
						if warned { // 경고가 없으면 두 렌더의 본문이 같다(FuzzSpeaker)
							if off := resultJSON(t, render(t, src)); strings.Contains(off, mark) {
								t.Fatalf("Speaker 를 끈 결과에 노트 글\n%s\n%s", src, off)
							}
						}
						leak := strings.Contains(r.HTML, mark)
						if leak {
							leaks++
						}
						if leak && !warned {
							t.Fatalf("노트 글이 경고 없이 나감\n%s\n%s\n%+v", src, r.HTML, r.Warnings)
						}
						if (leak || warned) && (b == "글\n\n" || b == "# 제목\n") && slices.Contains(good, o) && ii < 4 && c == ":::\n" && fi < 3 {
							t.Fatalf("제대로 쓴 노트가 나가거나 경고가 남\n%s\n%s\n%+v", src, r.HTML, r.Warnings)
						}
					}
				}
			}
		}
	}
	t.Logf("원문 %d개, 글이 나간 것 %d개", n, leaks)
	if leaks < n/10 {
		t.Errorf("글이 나간 원문이 %d/%d개뿐 — 조합이 틀렸다", leaks, n)
	}
}

// 발표자 노트를 그리는 시간도 노트 수에 비례한다 — 노트마다 경고·코드·수식이 있어도(경고마다 모든 노트를 훑으면 노트 2만 개에서 6초다).
func TestSpeakerLinear(t *testing.T) {
	for name, unit := range map[string]string{
		"경고가 있는 노트":    ":::speaker\n<b x>a\n:::\n",
		"코드가 있는 노트":    ":::speaker\n```\nx\n```\n:::\n",
		"열리지 않은 노트":    "글\n:::speaker\n글\n:::\n\n",
		"노트 안 안 열린 상자": ":::speaker\n글\n:::box\n글\n:::\n글\n:::\n\n",
	} {
		gen := repeatTo(unit)
		timingtest.AssertDoubling(t, name, []int{64_000, 128_000, 256_000, 512_000}, func(size int) func() {
			src := []byte(gen(size))
			return func() {
				if _, err := Render(src, Options{Speaker: true}); err != nil {
					t.Fatal(err)
				}
			}
		}, timingtest.Doubling{Reps: 2, Slack: 5 * time.Millisecond, Limit: time.Second})
	}
	// 겹친 줄을 한 번만 세는 것도 그대로다 — 두 노트가 함께 쓰는 각주 안의 경고·코드
	src := ":::speaker\n글[^a]\n:::\n\n:::speaker\n글[^a]\n\n[^a]: 각주 $\\zzz$\n\n    ```go\n    x\n    ```\n:::\n"
	r := render(t, src, Options{Speaker: true})
	var got []string
	for _, w := range r.Warnings {
		got = append(got, fmt.Sprintf("%d %s", w.Line, w.Code))
	}
	if !slices.Equal(got, []string{"8 math"}) || len(r.EditorTokens) != 1 {
		t.Errorf("경고 %v 토큰 %+v", got, r.EditorTokens)
	}
}
