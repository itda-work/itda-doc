package mdoc

import (
	"strings"
	"testing"
)

// 그림 여백(itda-markdown#180): 이미지 속성 margin·padding(축약·-x·-y·한 변)과 frontmatter image-margin·image-padding 이 정한 변만
// --fig-m*·--fig-p* 변수로 나간다 — 단독 그림은 figure 에, 가로 배치 그림은 img 에. padding 을 정한 img 에는 class img-pad.
func TestImageBox(t *testing.T) {
	const all12 = `style="--fig-mt:12pt;--fig-mr:12pt;--fig-mb:12pt;--fig-ml:12pt"`
	cases := []struct {
		name, src string
		want      []string
		not       []string
		warns     int
	}{
		// 이슈의 문법 예 다섯 줄
		{"네 변", "![](a.png){margin=12pt}\n", []string{`<figure data-line="1" ` + all12 + `>`, `<img src="a.png" alt="">`}, []string{"img-pad"}, 0},
		{"세로·가로", "![](a.png){margin-y=12pt margin-x=24pt}\n",
			[]string{`<figure data-line="1" style="--fig-mt:12pt;--fig-mr:24pt;--fig-mb:12pt;--fig-ml:24pt">`}, nil, 0},
		{"한 변", "![](a.png){margin-top=8pt margin-bottom=16pt}\n",
			[]string{`<figure data-line="1" style="--fig-mt:8pt;--fig-mb:16pt">`}, []string{"--fig-mr", "--fig-ml"}, 0},
		{"축약 2값", "![](a.png){margin=\"8pt 24pt\"}\n",
			[]string{`style="--fig-mt:8pt;--fig-mr:24pt;--fig-mb:8pt;--fig-ml:24pt"`}, nil, 0},
		{"padding", "![](a.png){padding=8pt}\n",
			[]string{`<figure data-line="1" style="--fig-pt:8pt;--fig-pr:8pt;--fig-pb:8pt;--fig-pl:8pt">`, `<img src="a.png" alt="" class="img-pad">`}, nil, 0},
		// 축약 3값·4값, 단위 없는 숫자는 px
		{"축약 3값", "![](a.png){margin='1pt 2pt 3pt'}\n", []string{`style="--fig-mt:1pt;--fig-mr:2pt;--fig-mb:3pt;--fig-ml:2pt"`}, nil, 0},
		{"축약 4값", "![](a.png){padding=\"1 2mm .5em 4rem\"}\n", []string{`style="--fig-pt:1px;--fig-pr:2mm;--fig-pb:.5em;--fig-pl:4rem"`}, nil, 0},
		// 우선순위: 한 변 > -x·-y > 축약, 적은 순서 무관
		{"한 변이 축약을 이김(뒤에 적어도)", "![](a.png){margin-left=1pt margin=12pt}\n", []string{`style="--fig-mt:12pt;--fig-mr:12pt;--fig-mb:12pt;--fig-ml:1pt"`}, nil, 0},
		{"-x 가 축약을 이김", "![](a.png){margin-x=0 margin=12pt}\n", []string{`style="--fig-mt:12pt;--fig-mr:0px;--fig-mb:12pt;--fig-ml:0px"`}, nil, 0},
		{"한 변이 -y 를 이김", "![](a.png){margin-top=2pt margin-y=9pt}\n", []string{`style="--fig-mt:2pt;--fig-mb:9pt"`}, nil, 0},
		{"같은 키 둘이면 앞의 것", "![](a.png){margin=3pt margin=9pt}\n", []string{`style="--fig-mt:3pt;--fig-mr:3pt;--fig-mb:3pt;--fig-ml:3pt"`}, []string{"9pt"}, 0},
		{"margin·padding 함께 + width", "![](a.png){width=100% margin-x=24pt padding-y=4pt}\n",
			[]string{`<figure data-line="1" style="--fig-mr:24pt;--fig-ml:24pt;--fig-pt:4pt;--fig-pb:4pt">`, `<img src="a.png" alt="" class="img-pad" style="width:100%">`}, nil, 0},
		// 틀린 값: 그 키만 버리고 경고
		{"% 는 받지 않음", "![](a.png){margin=10% padding=2pt}\n", []string{`style="--fig-pt:2pt;--fig-pr:2pt;--fig-pb:2pt;--fig-pl:2pt"`}, []string{"--fig-m"}, 1},
		{"음수", "![](a.png){margin-top=-4pt margin-bottom=4pt}\n", []string{`style="--fig-mb:4pt"`}, []string{"-4pt"}, 1},
		{"틀린 꼴", "![](a.png){margin=big}\n", []string{`<figure data-line="1">`}, []string{"--fig-"}, 1},
		{"축약 5값", "![](a.png){margin=\"1 2 3 4 5\"}\n", nil, []string{"--fig-"}, 1},
		{"축약 안 % ", "![](a.png){padding=\"4pt 5%\"}\n", nil, []string{"--fig-", "img-pad"}, 1},
		{"모르는 변 키", "![](a.png){margin-z=4pt}\n", nil, []string{"--fig-"}, 1},
		// 적용 범위
		{"YouTube 그림 블록", "![](https://youtu.be/dQw4w9WgXcQ){margin-y=20pt padding=2pt poster=p.png}\n",
			[]string{`<figure data-line="1" style="--fig-mt:20pt;--fig-mb:20pt;--fig-pt:2pt;--fig-pr:2pt;--fig-pb:2pt;--fig-pl:2pt">`, `class="img-pad"`}, nil, 0},
		{".fit 단독 그림", "![](a.png){.fit margin-y=40pt}\n", []string{`<figure data-line="1" style="--fig-mt:40pt;--fig-mb:40pt">`, `class="img-fit"`}, nil, 0},
		{"가로 배치는 그림마다 img 에", "![](a.png){.fit margin-x=4pt} [![](b.png){.fit padding=2pt}](https://e.com)\n",
			[]string{`<img src="a.png" alt="" class="img-fit" style="--fig-mr:4pt;--fig-ml:4pt">`, `<img src="b.png" alt="" class="img-fit img-pad" style="--fig-pt:2pt;--fig-pr:2pt;--fig-pb:2pt;--fig-pl:2pt">`, `class="fit-row"`}, []string{"<figure"}, 0},
		// 추가 결정 2: 분할·배경 그림도 문서 보기에서는 보통 그림 — 여백을 낸다(슬라이드 문서가 아니면 경고 없음)
		{"분할 그림(문서 보기)", "![](a.png){.left margin=4pt}\n",
			[]string{`<figure data-slide-panel="1" data-line="1" style="--fig-mt:4pt;--fig-mr:4pt;--fig-mb:4pt;--fig-ml:4pt">`, `class="img-left"`}, nil, 0},
		{"배경 그림(문서 보기)", "![](a.png){.full padding=4pt}\n",
			[]string{`style="--fig-pt:4pt;--fig-pr:4pt;--fig-pb:4pt;--fig-pl:4pt"`, `class="img-full img-pad"`}, nil, 0},
		{"글과 섞인 그림은 버림", "글 ![](a.png){margin=4pt} 글\n", []string{`<img src="a.png" alt="">`}, []string{"--fig-"}, 1},
		// 추가 결정 1: 링크 단 그림 한 줄은 단독 그림처럼 — 그 문단에 class img-box 와 변수
		{"링크 단 그림 한 줄", "[![](a.png){margin-y=4pt padding=1pt}](https://e.com)\n",
			[]string{`<p class="img-link img-box" style="--fig-mt:4pt;--fig-mb:4pt;--fig-pt:1pt;--fig-pr:1pt;--fig-pb:1pt;--fig-pl:1pt" data-line="1"><a href="https://e.com"><img src="a.png" alt="" class="img-pad"></a></p>`}, nil, 0},
		{"막은 링크의 그림 한 줄", "[![](a.png){margin=2pt}](javascript:alert(1))\n",
			[]string{`<p class="img-link img-box" style="--fig-mt:2pt;--fig-mr:2pt;--fig-mb:2pt;--fig-ml:2pt"`}, nil, 0},
		{"링크 단 그림 한 줄 .fit", "[![](a.png){.fit margin-top=6pt}](https://e.com)\n",
			[]string{`<p class="img-link img-box" style="--fig-mt:6pt"`, `class="img-fit"`}, nil, 0},
		{"링크 안에 글이 섞이면 버림", "[![](a.png){margin=4pt} 설명](https://e.com)\n", nil, []string{"--fig-", "img-box"}, 1},
		// 키가 없으면 지금과 같다
		{"키 없음", "![](a.png){width=50%}\n", []string{`<figure data-line="1">`, `<img src="a.png" alt="" style="width:50%">`}, []string{"--fig-", "img-pad"}, 0},
	}
	for _, c := range cases {
		r := render(t, c.src)
		for _, w := range c.want {
			if !strings.Contains(r.HTML, w) {
				t.Errorf("%s: %q 없음\n%s", c.name, w, r.HTML)
			}
		}
		for _, w := range c.not {
			if strings.Contains(r.HTML, w) {
				t.Errorf("%s: %q 있음\n%s", c.name, w, r.HTML)
			}
		}
		n := 0
		for _, w := range r.Warnings {
			if w.Code == WarnRemoteImage || w.Code == WarnUnsafeURL {
				continue
			}
			n++
			if w.Code != WarnBadAttribute || w.Line != 1 {
				t.Errorf("%s: 경고 %+v", c.name, w)
			}
		}
		if n != c.warns {
			t.Errorf("%s: 경고 %d개, 기대 %d: %+v", c.name, n, c.warns, r.Warnings)
		}
	}
}

// 문서 단위(frontmatter image-margin·image-padding): 그림 속성이 변 단위로 앞서고, 키가 없으면 테마 여백 그대로(변수 없음).
// 틀린 값은 그 키만 버리고 frontmatter-value. 폴더 기본값(_metadata.yml)은 다른 최상위 키처럼 문서 값이 통째로 이긴다.
func TestImageBoxFrontmatter(t *testing.T) {
	cases := []struct {
		name, src string
		folder    []FolderMeta
		want      []string
		not       []string
		warnKeys  []string // frontmatter-value 경고의 키
	}{
		{"이슈 예", "---\nimage-margin: 12pt 24pt\nimage-padding: 8pt\n---\n\n![](a.png)\n", nil,
			[]string{`<figure data-line="6" style="--fig-mt:12pt;--fig-mr:24pt;--fig-mb:12pt;--fig-ml:24pt;--fig-pt:8pt;--fig-pr:8pt;--fig-pb:8pt;--fig-pl:8pt">`, `<img src="a.png" alt="" class="img-pad">`}, nil, nil},
		{"그림 속성이 변 단위로 앞섬", "---\nimage-margin: 12pt\n---\n\n![](a.png){margin-x=0}\n", nil,
			[]string{`style="--fig-mt:12pt;--fig-mr:0px;--fig-mb:12pt;--fig-ml:0px"`}, nil, nil},
		{"가로 배치에도 그림마다", "---\nimage-margin: 2pt\n---\n\n![](a.png){.fit} ![](b.png){.fit}\n", nil,
			[]string{`<img src="a.png" alt="" class="img-fit" style="--fig-mt:2pt;--fig-mr:2pt;--fig-mb:2pt;--fig-ml:2pt">`, `<img src="b.png" alt="" class="img-fit" style="--fig-mt:2pt;`}, nil, nil},
		{"대상 아닌 그림에는 경고 없이 닿지 않음", "---\nimage-padding: 4pt\n---\n\n글 ![](a.png) 글\n", nil,
			nil, []string{"--fig-", "img-pad"}, nil},
		{"분할 그림·링크 단 그림 줄에도 닿음", "---\nimage-margin: 3pt\n---\n\n![](b.png){.left}\n\n[![](c.png)](https://e.com)\n", nil,
			[]string{`<figure data-slide-panel="1" data-line="5" style="--fig-mt:3pt;`, `<p class="img-link img-box" style="--fig-mt:3pt;--fig-mr:3pt;--fig-mb:3pt;--fig-ml:3pt" data-line="7">`}, nil, nil},
		{"단위 없는 숫자는 px", "---\nimage-margin: 0 6\n---\n\n![](a.png)\n", nil,
			[]string{`style="--fig-mt:0px;--fig-mr:6px;--fig-mb:0px;--fig-ml:6px"`}, nil, nil},
		{"틀린 값", "---\nimage-margin: 10%\nimage-padding: [1, 2]\n---\n\n![](a.png)\n", nil,
			[]string{`<figure data-line="6">`}, []string{"--fig-"}, []string{"image-margin", "image-padding"}},
		{"음수", "---\nimage-margin: -2pt\n---\n\n![](a.png)\n", nil, nil, []string{"--fig-"}, []string{"image-margin"}},
		{"폴더 기본값", "![](a.png)\n", []FolderMeta{fm("_metadata.yml", "image-padding: 3pt\n")},
			[]string{`style="--fig-pt:3pt;--fig-pr:3pt;--fig-pb:3pt;--fig-pl:3pt"`}, nil, nil},
		{"문서 값이 폴더 값을 통째로 이김", "---\nimage-margin: 1pt\n---\n\n![](a.png)\n", []FolderMeta{fm("_metadata.yml", "image-margin: 9pt 9pt\n")},
			[]string{`style="--fig-mt:1pt;--fig-mr:1pt;--fig-mb:1pt;--fig-ml:1pt"`}, []string{"9pt"}, nil},
	}
	for _, c := range cases {
		r, err := Render([]byte(c.src), Options{FolderMeta: c.folder})
		if err != nil {
			t.Fatal(err)
		}
		for _, w := range c.want {
			if !strings.Contains(r.HTML, w) {
				t.Errorf("%s: %q 없음\n%s", c.name, w, r.HTML)
			}
		}
		for _, w := range c.not {
			if strings.Contains(r.HTML, w) {
				t.Errorf("%s: %q 있음\n%s", c.name, w, r.HTML)
			}
		}
		var keys []string
		for _, w := range r.Warnings {
			if w.Code != WarnFrontmatterValue {
				t.Errorf("%s: 기대하지 않은 경고 %+v", c.name, w)
				continue
			}
			keys = append(keys, w.Key)
		}
		if strings.Join(keys, ",") != strings.Join(c.warnKeys, ",") {
			t.Errorf("%s: frontmatter-value 경고 키 %v, 기대 %v", c.name, keys, c.warnKeys)
		}
	}
	// Meta 에는 CSS 길이로 고친 축약 글자가 든다(편집 화면 MetaValues 가 낸다)
	r := render(t, "---\nimage-margin: 12pt 6\nimage-padding: 0\n---\n")
	if r.Meta.ImageMargin != "12pt 6px" || r.Meta.ImagePadding != "0px" {
		t.Errorf("Meta 의 그림 여백 %q·%q", r.Meta.ImageMargin, r.Meta.ImagePadding)
	}
	if v := MetaValues(r.Meta); v["image-margin"] != "12pt 6px" || v["image-padding"] != "0px" {
		t.Errorf("MetaValues 의 그림 여백 %v", v)
	}
}

// 추가 결정 2(itda-markdown#180): 슬라이드 문서에서 패널·배경 자리를 가진 그림에 그림 속성으로 여백을 적으면 슬라이드에서는 쓰지 않는다고 경고한다
// (출력은 문서 보기용으로 그대로 — 화면이 그 블록을 .page-body 밖으로 옮겨 여백 규칙이 닿지 않는다). 자리를 못 가져 제자리 .fit 이 된 그림은
// 보통 그림처럼 받는다. 문서 값만 닿은 자리 그림에는 경고하지 않는다.
func TestImageBoxSlideSlot(t *testing.T) {
	src := "---\nslides: true\nimage-margin: 1pt\n---\n\n## 가\n\n![](a.png){.left margin=8pt}\n\n## 나\n\n![](b.full.png){.full padding=2pt}\n\n## 다\n\n![](c.png){.right}\n\n![](d.png){.left margin=5pt}\n"
	r := render(t, src)
	for _, w := range []string{
		`<figure data-slide-panel="1" data-line="8" style="--fig-mt:8pt;--fig-mr:8pt;--fig-mb:8pt;--fig-ml:8pt">`,
		`<figure data-slide-bg="1" data-line="12" style="--fig-mt:1pt;--fig-mr:1pt;--fig-mb:1pt;--fig-ml:1pt;--fig-pt:2pt;`,
		`<figure data-slide-panel="1" data-line="16" style="--fig-mt:1pt;`,
		`<figure data-line="18" style="--fig-mt:5pt;--fig-mr:5pt;--fig-mb:5pt;--fig-ml:5pt">`,
	} {
		if !strings.Contains(r.HTML, w) {
			t.Errorf("%q 없음\n%s", w, r.HTML)
		}
	}
	var lines []int
	for _, w := range r.Warnings {
		if w.Code == WarnBadAttribute && strings.Contains(w.Message, "margin·padding") {
			lines = append(lines, w.Line)
		}
	}
	// 8·12 는 자리 그림 + 그림 속성, 16 은 문서 값만, 18 은 둘째 분할 그림이라 제자리 .fit(그 경고는 따로) — 여백 경고 없음
	if len(lines) != 2 || lines[0] != 8 || lines[1] != 12 {
		t.Errorf("여백 경고 줄 %v, 기대 [8 12]: %+v", lines, r.Warnings)
	}
	// 슬라이드 문서가 아니면 자리 그림이어도 경고하지 않는다(문서 보기)
	if r := render(t, "![](a.png){.left margin=8pt}\n"); len(r.Warnings) != 0 {
		t.Errorf("문서 보기의 분할 그림 여백에 경고: %+v", r.Warnings)
	}
}

// YouTube 그림 블록의 padding(1회차 리뷰 [2]): 대표 그림을 불러오는 경로(poster·원격 그림 켬)는 img 에 img-pad, 자리표시(poster 없음·원격 그림 끔)는
// img 가 숨고 링크가 상자를 그리므로 링크에 yt-pad 만 — 둘에 겹쳐 달지 않는다. margin 만 정한 자리표시는 yt-pad 가 없다.
func TestImageBoxYouTubePadding(t *testing.T) {
	const yt = "https://youtu.be/dQw4w9WgXcQ"
	cases := []struct {
		name, src string
		remote    bool
		want, not []string
	}{
		{"자리표시", "![](" + yt + "){padding=8pt}\n", false,
			[]string{`<a class="yt yt-ph yt-pad"`, `style="--fig-pt:8pt;--fig-pr:8pt;--fig-pb:8pt;--fig-pl:8pt"`}, []string{"img-pad"}},
		{"자리표시 .fit", "![](" + yt + "){.fit padding-x=4pt}\n", false,
			[]string{`<a class="yt yt-ph yt-pad"`, `class="img-fit">`}, []string{"img-pad"}},
		{"자리표시 margin 만", "![](" + yt + "){margin=8pt}\n", false,
			[]string{`<a class="yt yt-ph"`, `style="--fig-mt:8pt;`}, []string{"yt-pad", "img-pad"}},
		{"poster", "![](" + yt + "){padding=8pt poster=p.png}\n", false,
			[]string{`<a class="yt"`, `class="img-pad"`}, []string{"yt-ph", "yt-pad"}},
		{"원격 그림 켬", "![](" + yt + "){padding=8pt}\n", true,
			[]string{`<a class="yt"`, `class="img-pad"`}, []string{"yt-ph", "yt-pad"}},
		{"문서 값", "---\nimage-padding: 3pt\n---\n\n![](" + yt + ")\n", false,
			[]string{`<a class="yt yt-ph yt-pad"`}, []string{"img-pad"}},
	}
	for _, c := range cases {
		r := render(t, c.src, Options{AllowRemoteImages: c.remote})
		for _, w := range c.want {
			if !strings.Contains(r.HTML, w) {
				t.Errorf("%s: %q 없음\n%s", c.name, w, r.HTML)
			}
		}
		for _, w := range c.not {
			if strings.Contains(r.HTML, w) {
				t.Errorf("%s: %q 있음\n%s", c.name, w, r.HTML)
			}
		}
	}
}

// 1회차 리뷰 3절 — 지금 동작을 고정한다(spec/markdown.md 7장 「그림 여백」에 적음):
//   - 따옴표 없는 여러 값(margin=8pt 24pt)은 둘째 값이 속성 토큰이 아니라 parseAttrs 가 {…} 전체를 읽지 못한다 — 속성 전체가 글자로 남고
//     「이미지 속성을 읽지 못해 글자로 둠」 경고(키 하나만 버리는 값 오류와 다른 길)
//   - 키는 대소문자를 가리지 않는다(parseAttrs 가 소문자로) — MARGIN-X·Padding 도 받는다
//   - 단위는 소문자만(lengthRe) — 4PT 는 틀린 값으로 그 키만 버린다. frontmatter 값도 같고, frontmatter 키는 대소문자를 가린다(Image-Margin 은
//     모르는 키 — frontmatter-typo)
func TestImageBoxSpelling(t *testing.T) {
	r := render(t, "![](a.png){margin=8pt 24pt}\n")
	if !strings.Contains(r.HTML, `<p data-line="1"><img src="a.png" alt="">{margin=8pt 24pt}</p>`) || strings.Contains(r.HTML, "--fig-") {
		t.Errorf("따옴표 없는 여러 값: 속성 전체가 글자로 남지 않음\n%s", r.HTML)
	}
	if len(r.Warnings) != 1 || r.Warnings[0].Code != WarnBadAttribute || !strings.Contains(r.Warnings[0].Message, "이미지 속성을 읽지 못해 글자로 둠") {
		t.Errorf("따옴표 없는 여러 값 경고 %+v", r.Warnings)
	}
	r = render(t, "![](a.png){MARGIN-X=4pt Padding=2pt}\n")
	if !strings.Contains(r.HTML, `style="--fig-mr:4pt;--fig-ml:4pt;--fig-pt:2pt;--fig-pr:2pt;--fig-pb:2pt;--fig-pl:2pt"`) || len(r.Warnings) != 0 {
		t.Errorf("대문자 키: %+v\n%s", r.Warnings, r.HTML)
	}
	r = render(t, "![](a.png){margin=4PT padding=1Px margin-top=2pt}\n")
	if !strings.Contains(r.HTML, `<figure data-line="1" style="--fig-mt:2pt">`) || len(r.Warnings) != 2 {
		t.Errorf("대문자 단위: %+v\n%s", r.Warnings, r.HTML)
	}
	r = render(t, "---\nimage-margin: 4PT\nImage-Padding: 2pt\n---\n\n![](a.png)\n")
	var codes []string
	for _, w := range r.Warnings {
		codes = append(codes, w.Code+":"+w.Key)
	}
	if strings.Contains(r.HTML, "--fig-") || strings.Join(codes, ",") != WarnFrontmatterTypo+":Image-Padding,"+WarnFrontmatterValue+":image-margin" &&
		strings.Join(codes, ",") != WarnFrontmatterValue+":image-margin,"+WarnFrontmatterTypo+":Image-Padding" {
		t.Errorf("frontmatter 대문자: %v\n%s", codes, r.HTML)
	}
}

// 키가 하나도 없는 문서에는 그림 여백 출력이 없다 — 그림 배치 시험(imageplace_test.go)의 문서들과 같은 꼴이 지금 출력 그대로다.
func TestImageBoxAbsent(t *testing.T) {
	src := "![가](a.png \"캡션\")\n\n![](a.png){.fit} ![](b.png){.fit}\n\n![](a.png){.left}\n\n글 ![](c.png) 글\n\n![](https://youtu.be/dQw4w9WgXcQ)\n\n[![](d.png)](https://e.com)\n"
	r := render(t, src)
	for _, bad := range []string{"--fig-", "img-pad", "img-box", "style="} {
		if strings.Contains(r.HTML, bad) {
			t.Errorf("키 없는 문서에 %q\n%s", bad, r.HTML)
		}
	}
}
