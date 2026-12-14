# Patternflow Ensemble

[English](README.md) · [최신 앱과 공연용 파일](ensemble-next/README.md) · [공연 준비 가이드](https://engmung.github.io/patternflow-exhibition-2026/show-guide.html#ko)

Ensemble로 [Patternflow](https://github.com/engmung/Patternflow) 패널 여러 대를 연결하고 MIDI 신호를 주고받을 수 있다. 브라우저에서 음악과 화면을 함께 연주할 수도 있다.

## 큰 화면으로 즐기는 크리스마스

2026년 12월 서울디자인창업센터 네트워크 파티에서는 패널 한 대의 노브 네 개로 행사장 음악과 대형 화면을 함께 조작했다. [현장 영상 보기](https://www.instagram.com/p/Dg68BQmyeos/)

컴퓨터에서 Chrome이나 Edge로 **[Christmas Eve](https://engmung.github.io/patternflow-exhibition-2026/#christmas)**를 열고 **Play**를 누른다. 화면에서 네 번째 노브를 돌리면 트리가 반짝이고 썰매 방울 소리가 더해진다. 패널이나 Ableton Live 없이도 해볼 수 있다.

두 번째 화면을 연결했다면 **Screen**을 누르고 새 창을 그 화면으로 옮긴 뒤 **F**를 눌러 전체 화면으로 전환한다. 인터넷 없이 쓰려면 [Ensemble-Portable.zip](https://raw.githubusercontent.com/engmung/patternflow-exhibition-2026/refs/heads/studio/ensemble-projects/ensemble-next/Ensemble-Portable.zip)을 내려받아 압축을 모두 풀고 `Ensemble/Open Ensemble.html`을 연다.

## 이전 행사 기록

아래 폴더에는 각 행사에서 사용한 코드와 실행 방법을 그대로 보관했다. 최신 브라우저 앱은 [`ensemble-next/`](ensemble-next/README.md)에 있다.

| 사례 | 언제 | 무엇 | 폴더 |
|---|---|---|---|
| **안부** — 여섯 작가의 작품에서 온 패턴을 빛과 소리로 | 2026년 10월, 서울 | 시각장애 작가 여섯 명의 그룹전 한쪽에 놓인 패널 한 대. 관람객이 노브를 돌리고, 패턴마다 Ableton Live의 소리가 따로 있다. 패턴, 패널 펌웨어, 두 번째 보드(FlowLocal), Live 세트까지. | [`exhibition_2026/`](exhibition_2026/README.ko.md) · [English](exhibition_2026/README.md) |
| **앙상블** — 여러 패널을 하나처럼 | 2026년 11월, 서울디자인페스티벌 | 허브 한 대와 그 Wi-Fi에 붙은 패널 여덟 대 이상. 하나의 노브를 돌리면 나머지가 동시에, 또는 방을 건너는 물결로 따라온다. 브라우저 콘솔로 방을 2D·3D로 배치하고, 커뮤니티 패턴을 모든 패널에 넣고, Ableton Live의 음표로 부르는 장면을 담고, 쇼를 녹화하고, MIDI를 노드로 패널에 잇는다. 그때 쓴 Live 세트와 덱까지. | [`ensemble/`](ensemble/README.ko.md) · [English](ensemble/README.md) (콘솔 화면은 영어) |

### 안부에서 서울디자인페스티벌까지

안부 전시에서는 두 번째 보드인 FlowLocal이 Wi-Fi를 열고 패널 한 대의 MIDI 신호를 노트북으로 보냈다. 서울디자인페스티벌에서는 이 보드가 여러 패널을 연결하는 허브가 됐다. 각 행사 폴더는 독립적으로 빌드하고 실행할 수 있다.

## 사례를 더할 때

맨 위에 폴더 하나(행사는 `<이름>_<연도>`, 계속 자라는 것은 그냥 이름). 그 안의 README에 무엇이었는지, 폴더에 무엇이 있는지, 어떻게 돌리는지를 적는다. 그리고 위 표에 한 줄, `.gitignore`에는 그 폴더의 제목 아래에 git에서 뺄 것을 적는다.

## 라이선스

코드는 MIT, 문서·미디어·패턴·Live 세트는 CC BY-SA 4.0이다. 여섯 작가의 작품을 바탕으로 만든 패턴에는 [작가 이름](exhibition_2026/CREDITS.md)도 표기한다. 자세한 내용은 [`LICENSE.md`](LICENSE.md)에 있다.
