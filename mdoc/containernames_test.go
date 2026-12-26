package mdoc

import (
	"fmt"
	"go/ast"
	"go/constant"
	"go/importer"
	"go/token"
	"go/types"
	"io"
	"os"
	"os/exec"
	"slices"
	"strings"
	"testing"

	"github.com/itda-work/itda-markdown/mdsyntax"
)

// 코드의 문법 이름 목록은 안내서의 컨테이너 표에서 뽑은 mdsyntax/completions.json 과 차례까지 같다.
func TestContainerNamesMatchGrammar(t *testing.T) {
	var doc []string
	for _, c := range mdsyntax.Completions() {
		if c.Kind == "container" {
			doc = append(doc, c.Name)
		}
	}
	if !slices.Equal(ContainerNames(), doc) {
		t.Errorf("코드의 컨테이너 이름 %v\n안내서 표 %v", ContainerNames(), doc)
	}
}

// 렌더러가 이름으로 가려 다루는 컨테이너는 모두 문법 목록에 있다 — 새 컨테이너를 렌더러에만 더하면 여기서 실패한다.
func TestRendererContainersInGrammar(t *testing.T) {
	// 문서가 ::: {.page-break} 로 적을 수 있는 class 지만 컨테이너 이름은 아니다(slides.js groups 의 분기를 따라 본다 — transform.go)
	notContainers := []string{"page-break", "footnotes"}
	seen := rendererContainerNames(t)
	for name, at := range seen {
		if !slices.Contains(containerNames, name) && !slices.Contains(notContainers, name) {
			t.Errorf("렌더러가 컨테이너 %q 를 가려 다루는데(%s) 문법 목록(containernames.go·spec/markdown.md 6장)에 없음", name, at)
		}
	}
	for _, name := range []string{"chart", "kpi", "todos", "column", "columns", "notes", "speaker"} { // 훑기가 살아 있는지
		if seen[name] == "" {
			t.Errorf("소스에서 컨테이너 %q 를 가리는 자리를 찾지 못함 — 이 시험의 훑기가 깨졌다", name)
		}
	}
}

// rendererContainerNames 는 이 패키지가 컨테이너의 이름이나 class 와 견주는 글자 → 자리(함수 이름)다. 보는 꼴은
//   - Container.Name 을 상수와 견주는 ==·!=·switch
//   - slices.Contains(컨테이너의 class 목록, 상수) — classes()·topClasses() 의 결과나 그것을 담은 변수, Container.Attrs.Classes
//   - containerParser 메서드 안의 attrs.has(상수), 그리고 Container.Attrs.has(상수)
//
// Container.Name 을 그 밖의 꼴로 읽으면(맵 열쇠·함수 인자 등) 무엇과 견주는지 알 수 없으므로 실패한다 — 이름으로 가리지 않는 함수만 봐준다.
func rendererContainerNames(t *testing.T) map[string]string {
	t.Helper()
	noDecision := []string{"classes", "Dump", "checkContainerName", "label"} // class 목록·디버그 출력·경고 문구
	fset := token.NewFileSet()
	files := pkgFilesIn(t, fset)
	info := &types.Info{Selections: map[*ast.SelectorExpr]*types.Selection{}, Types: map[ast.Expr]types.TypeAndValue{},
		Defs: map[*ast.Ident]types.Object{}, Uses: map[*ast.Ident]types.Object{}}
	conf := types.Config{Importer: importer.ForCompiler(fset, "gc", exportData(t))}
	pkg, err := conf.Check("mdoc", fset, files, info)
	if err != nil {
		t.Fatal(err) // 형식을 모르는 자리가 있으면 훑기가 조용히 놓친다
	}
	containerT := pkg.Scope().Lookup("Container").Type()
	isContainer := func(ty types.Type) bool {
		if p, ok := ty.(*types.Pointer); ok {
			ty = p.Elem()
		}
		return types.Identical(ty, containerT)
	}
	field := func(e ast.Expr, name string) bool { // e 가 Container 의 칸·메서드 name 인지
		s, ok := ast.Unparen(e).(*ast.SelectorExpr)
		return ok && s.Sel.Name == name && info.Selections[s] != nil && isContainer(info.Selections[s].Recv())
	}
	out := map[string]string{}
	for _, f := range files {
		for _, d := range f.Decls {
			fn, ok := d.(*ast.FuncDecl)
			if !ok || fn.Body == nil {
				continue
			}
			parserMethod := fn.Recv != nil && strings.Contains(types.ExprString(fn.Recv.List[0].Type), "containerParser")
			add := func(e ast.Expr) bool {
				v := info.Types[e].Value
				if v == nil || v.Kind() != constant.String {
					return false
				}
				if s := constant.StringVal(v); s != "" {
					out[s] = fn.Name.Name
				}
				return true
			}
			classVars := map[types.Object]bool{}
			var classList func(e ast.Expr) bool
			classList = func(e ast.Expr) bool {
				switch x := ast.Unparen(e).(type) {
				case *ast.CallExpr:
					s, ok := x.Fun.(*ast.SelectorExpr)
					return ok && (field(s, "classes") || s.Sel.Name == "topClasses")
				case *ast.Ident:
					return classVars[info.Uses[x]]
				case *ast.SelectorExpr:
					return x.Sel.Name == "Classes" && field(x.X, "Attrs")
				}
				return false
			}
			read := map[ast.Expr]bool{} // 무엇과 견주는지 안 Container.Name, 또는 넣는 자리
			ast.Inspect(fn.Body, func(n ast.Node) bool {
				switch x := n.(type) {
				case *ast.AssignStmt:
					for i, l := range x.Lhs {
						read[l] = true
						if id, ok := l.(*ast.Ident); ok && len(x.Lhs) == len(x.Rhs) && classList(x.Rhs[i]) {
							if o := info.Defs[id]; o != nil {
								classVars[o] = true
							}
						}
					}
				case *ast.BinaryExpr:
					if x.Op != token.EQL && x.Op != token.NEQ {
						break
					}
					for _, p := range [][2]ast.Expr{{x.X, x.Y}, {x.Y, x.X}} {
						if field(p[0], "Name") && add(p[1]) {
							read[p[0]] = true
						}
					}
				case *ast.SwitchStmt:
					if x.Tag == nil || !field(x.Tag, "Name") {
						break
					}
					read[x.Tag] = true
					for _, c := range x.Body.List {
						for _, e := range c.(*ast.CaseClause).List {
							if !add(e) {
								t.Errorf("%s: 컨테이너 이름을 상수가 아닌 %s 와 견줌", fn.Name.Name, types.ExprString(e))
							}
						}
					}
				case *ast.CallExpr:
					s, ok := x.Fun.(*ast.SelectorExpr)
					switch {
					case !ok:
					case types.ExprString(s) == "slices.Contains" && len(x.Args) == 2 && classList(x.Args[0]):
						if !add(x.Args[1]) && !slices.Contains(noDecision, fn.Name.Name) {
							t.Errorf("%s: 컨테이너의 class 를 상수가 아닌 %s 와 견줌", fn.Name.Name, types.ExprString(x.Args[1]))
						}
					case s.Sel.Name == "has" && len(x.Args) == 1 && (parserMethod || field(s.X, "Attrs")):
						add(x.Args[0])
					}
				case *ast.SelectorExpr:
					if field(x, "Name") && !read[x] && !slices.Contains(noDecision, fn.Name.Name) {
						t.Errorf("%s: Container.Name 을 이 시험이 읽지 못하는 꼴로 씀 — 상수와 견주는 ==·!=·switch 로 쓰거나, 이름으로 가리지 않는 함수면 noDecision 에 더한다", fn.Name.Name)
					}
				}
				return true
			})
		}
	}
	return out
}

// exportData 는 이 패키지가 가져오는 패키지의 컴파일 결과를 여는 함수다(go list -export — 시험을 빌드하며 만든 캐시를 쓴다).
func exportData(t *testing.T) importer.Lookup {
	t.Helper()
	b, err := exec.Command("go", "list", "-export", "-deps", "-f", "{{.ImportPath}}\t{{.Export}}", ".").Output()
	if err != nil {
		t.Fatalf("go list -export: %v", err)
	}
	files := map[string]string{}
	for _, l := range strings.Split(string(b), "\n") {
		if p, f, ok := strings.Cut(l, "\t"); ok {
			files[p] = f
		}
	}
	return func(path string) (io.ReadCloser, error) { return os.Open(files[path]) }
}

// unknown 은 아는 이름 known 으로 그린 src 의 unknown-container 경고를 「줄 문구」로 모은 것이다.
func unknown(t *testing.T, src string, opts Options) []string {
	t.Helper()
	var out []string
	for _, w := range render(t, src, opts).Warnings {
		if w.Code == WarnUnknownContainer {
			out = append(out, fmt.Sprintf("%d %s", w.Line, w.Message))
		}
	}
	return out
}

func TestUnknownContainer(t *testing.T) {
	known := append(ContainerNames(), "quest", "page-break")
	const plain = "문법에도 테마에도 없어 모양 없는 상자로 그림"
	for _, c := range []struct {
		name, src string
		want      []string
	}{
		{"문법의 이름", ":::box\n가\n:::\n\n:::notes\n나\n:::\n", nil},
		{"넘겨받은 이름", ":::quest\n가\n:::\n", nil},
		{"모르는 이름", "앞\n\n:::zzz\n가\n:::\n", []string{"3 :::zzz 는 모르는 컨테이너 이름 — " + plain}},
		{"노트 이름의 오타", ":::note\n가\n:::\n\n:::Notes\n나\n:::\n", []string{
			"1 :::note 는 모르는 컨테이너 이름 — notes 의 오타?", "5 :::Notes 는 모르는 컨테이너 이름 — notes 의 오타?"}},
		{"speaker 와 가깝지 않은 이름", ":::spkr\n가\n:::\n\n:::loudspeaker\n나\n:::\n", []string{
			"1 :::spkr 는 모르는 컨테이너 이름 — " + plain, "5 :::loudspeaker 는 모르는 컨테이너 이름 — " + plain}},
		{"한글 이름", ":::노트\n가\n:::\n", []string{"1 :::노트 는 모르는 컨테이너 이름 — " + plain}},
		{"이름이 있으면 class 는 보지 않음", ":::box {.zzz}\n가\n:::\n", nil},
		{"모르는 이름에 아는 class", ":::zzz {.box}\n가\n:::\n", []string{"1 :::zzz 는 모르는 컨테이너 이름 — " + plain}},
		{"이름이 없으면 class 마다", "::: {.box .zzz .notez}\n가\n:::\n", []string{
			"1 ::: {.zzz} 는 모르는 컨테이너 이름 — " + plain, "1 ::: {.notez} 는 모르는 컨테이너 이름 — notes 의 오타?"}},
		{"아는 class 만", "::: {.page-break}\n:::\n\n::: {#id}\n가\n:::\n", nil},
		{"목록·인용·컨테이너 안", ":::box\n- :::zzz\n  가\n  :::\n\n> :::yyy\n> 나\n> :::\n:::\n", []string{
			"2 :::zzz 는 모르는 컨테이너 이름 — " + plain, "6 :::yyy 는 모르는 컨테이너 이름 — " + plain}},
		{"슬라이드 노트 안", ":::notes\n::::zzz\n가\n::::\n:::\n", []string{"2 :::zzz 는 모르는 컨테이너 이름 — " + plain}},
		{"펜스 코드", "```\n:::zzz\n가\n:::\n```\n\n~~~markdown\n:::speakr\n:::\n~~~\n", nil},
		{"들여쓴 코드", "    :::zzz\n    가\n    :::\n", nil},
		{"인라인 코드", "`:::zzz` 와\n`:::speakr` 는\n\n`\n:::zzz\n`\n", nil},
		{"HTML 주석", "<!-- :::zzz -->\n\n<!--\n:::speakr\n가\n:::\n-->\n\n글 <!-- :::zzz --> 글\n", nil},
		{"문단 사이는 컨테이너가 아님", "글\n:::zzz\n", nil},
	} {
		t.Run(c.name, func(t *testing.T) {
			if got := unknown(t, c.src, Options{ContainerNames: known}); !slices.Equal(got, c.want) {
				t.Errorf("경고 %q\n기대 %q", got, c.want)
			}
			if got := unknown(t, c.src, Options{}); got != nil { // 아는 이름을 받지 않으면 검사하지 않는다
				t.Errorf("이름을 넘기지 않았는데 경고 %q", got)
			}
			// 경고만 더할 뿐 렌더는 그대로다
			if a, b := render(t, c.src), render(t, c.src, Options{ContainerNames: known}); a.HTML != b.HTML {
				t.Errorf("이름 검사가 HTML 을 바꿈\n%s\n%s", a.HTML, b.HTML)
			}
		})
	}
	// 빈 목록은 넘긴 것이다 — 모든 이름을 모른다
	if got := unknown(t, ":::box\n가\n:::\n", Options{ContainerNames: []string{}}); len(got) != 1 {
		t.Errorf("빈 목록: %q", got)
	}
}

// 문법의 이름 가운데 speakerWord 에 드는 것은 speaker 하나다 — 더하는 이름이 여기 걸리면 그 상자를 쓴 문서의 본문이 닫힌다(speakerexposed.go).
func TestGrammarNamesNotNearSpeaker(t *testing.T) {
	if got := slices.DeleteFunc(ContainerNames(), func(n string) bool { return !speakerWord(n) }); !slices.Equal(got, []string{"speaker"}) {
		t.Errorf("speaker 를 뜻한 것으로 읽는 문법의 이름 %q", got)
	}
}

// 발표자 노트 안의 모르는 이름은 Options.Speaker 를 켰을 때만, 노트의 글(이름) 없이 나온다. 본문 결과는 노트 안을 비운 문서와 같다.
func TestUnknownContainerInSpeaker(t *testing.T) {
	const src = "# 가\n\n:::speaker\n::::sekret\n안\n::::\n\n::: {.sekret2}\n안\n:::\n:::\n\n:::zzz\n나\n:::\n"
	const blank = "# 가\n\n:::speaker\n\n\n\n\n\n\n\n:::\n\n:::zzz\n나\n:::\n"
	opts := Options{ContainerNames: ContainerNames()}
	got := render(t, src, opts)
	sameAsBlankNotes(t, got, blank)
	if a, b := resultJSON(t, got), resultJSON(t, render(t, blank, opts)); a != b {
		t.Errorf("비운 문서와 결과가 다름\n%s\n%s", a, b)
	}
	opts.Speaker = true
	warns := unknown(t, src, opts)
	want := []string{"4 발표자 노트 안 — 모르는 컨테이너 이름", "8 발표자 노트 안 — 모르는 컨테이너 이름",
		"13 :::zzz 는 모르는 컨테이너 이름 — 문법에도 테마에도 없어 모양 없는 상자로 그림"}
	slices.Sort(warns)
	slices.Sort(want)
	if !slices.Equal(warns, want) {
		t.Errorf("경고 %q\n기대 %q", warns, want)
	}
	// 여는 줄의 다른 이름도 옮기지 않는다
	for _, src := range []string{":::sekret {.speaker}\n가\n:::\n", "::: {.speaker .sekret}\n가\n:::\n"} {
		for _, on := range []bool{false, true} {
			got := unknown(t, src, Options{ContainerNames: ContainerNames(), Speaker: on})
			if len(got) != 1 || strings.Contains(got[0], "sekret") {
				t.Errorf("%q Speaker=%v: 경고 %q", src, on, got)
			}
		}
	}
}

// 가까운 이름 찾기는 문서마다 서로 다른 이름 maxNameHints 개까지다. 넘는 이름도 경고는 난다. 같은 이름은 다시 세지 않는다.
func TestUnknownContainerHintLimit(t *testing.T) {
	var b strings.Builder
	for i := range maxNameHints - 1 {
		fmt.Fprintf(&b, ":::zz%d\n:::\n\n", i)
	}
	b.WriteString(strings.Repeat(":::note\n:::\n\n", 3) + ":::notez\n:::\n")
	got := unknown(t, b.String(), Options{ContainerNames: ContainerNames()})
	if len(got) != maxNameHints+3 {
		t.Fatalf("경고 %d 개, 기대 %d", len(got), maxNameHints+3)
	}
	for _, w := range got[maxNameHints-1 : maxNameHints+2] {
		if !strings.HasSuffix(w, "notes 의 오타?") {
			t.Errorf("상한 안의 이름을 짚지 않음: %s", w)
		}
	}
	if last := got[len(got)-1]; !strings.Contains(last, ":::notez") || strings.Contains(last, "오타") {
		t.Errorf("상한을 넘은 이름: %s", last)
	}
}
