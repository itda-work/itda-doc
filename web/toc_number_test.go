package web

import (
	"fmt"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// 공유 보기 목차의 구역 번호·쪽 번호(itda-hyve#1125): share.js 의 tocMark(제목 번호가 없을 때만 구역 .ss-num·쪽 번호는 .page 의 data-page —
// 이어보기·0쪽 표지는 없음)와 tocDecorate(가짜 DOM 의 목차에 달기·다시 불러도 겹치지 않음·꼴을 바꾸면 다시 맞춤)를 node 로 돌린다
// (testdata/toc_number.cjs). 소스는 askSource 로 읽는다(ITDA_MARKDOWN_TEST_OVERLAY 뮤테이션이 닿게). render 가 본문을 바꿔 끼운 뒤 부르는 연결과
// 실제 배치(쪽 번호가 오른쪽 끝)는 미검증(브라우저로 본다).
const tocNumberCases = 22

func TestShareTocNumber(t *testing.T) {
	node := needNode(t)
	runner, _ := filepath.Abs(filepath.Join("testdata", "toc_number.cjs"))
	out, err := exec.Command(node, runner, askSource(t, "pager.js"), askSource(t, "slides.js"), askSource(t, "share.js")).CombinedOutput()
	if err != nil {
		t.Fatalf("실행 검사 실패: %v\n%s", err, out)
	}
	if !strings.HasSuffix(strings.TrimSpace(string(out)), fmt.Sprintf("TOCNUMBER DONE cases=%d failed=0", tocNumberCases)) {
		t.Fatalf("사례 %d 개를 모두 마치지 않았다\n%s", tocNumberCases, out)
	}
}
