# uhd-kanban: Claude Code 용 마크다운 칸반 보드

[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](plugins/uhd-kanban/LICENSE)
[![Plugin version](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fhwanyong%2Fskill-kanban%2Fmain%2Fplugins%2Fuhd-kanban%2F.claude-plugin%2Fplugin.json&query=%24.version&label=plugin&color=blue)](plugins/uhd-kanban/.claude-plugin/plugin.json)
[![Claude Code 2.1.312+](https://img.shields.io/badge/Claude%20Code-2.1.312%2B-D97757)](https://github.com/anthropics/claude-code)
[![Node.js 21+](https://img.shields.io/badge/node-%3E%3D21-339933?logo=node.js&logoColor=white)](https://nodejs.org)

[English](README.md) | 한국어

**uhd-kanban** 은 프로젝트마다 칸반 보드를 `kanban/` 디렉터리의 마크다운 파일로 운영하는 Claude Code 플러그인이다. 메인 세션이 요청을 카드로 나누고, 카드마다 백그라운드 세션(`claude --bg`)을 하나씩 띄워 맡기고, 결과를 검토한다. Claude Code 의 pane 이 milestone 마다 소속 카드의 열과 카드 세션이 도는지를 보인다.

플러그인 말고는 설치하는 것이 없다. Docker · 서버 · 데이터베이스 · npm 패키지를 쓰지 않는다. 보드는 `uk check` 가 검사하는 정해진 형식의 마크다운 · JSON 파일이고, 명령은 Node.js 내장 모듈만 쓴다.

<img src="docs/images/board-monitor-hero.png" width="640" alt="가상의 카드 82장으로 시작하는 보드의 Claude Code 안 uhd-kanban 보드 모니터 pane 이 닷새 동안 바뀌는 장면이다. 머리 줄과 범례 아래에 그래프 4줄(처리량 · 유입 · 활동 sparkline 과 in-progress 마지막 활동)이 있고, 그 아래 k1 결제 화면 12/25 · 약 11일, k2 검색 5/14 · 약 32일, k3 월간 보고서 0/6 · 7일 처리 0, 소속 없음 20/37 · 약 30일 행이 막대와 함께 있다. 첫 프레임의 처리량 줄은 오늘 2 · 7일 47, 유입 줄은 오늘 4 · 7일 41 · 순증 -6 이고, in-progress 마지막 활동 줄의 맨 앞은 k430 3일 이다. pane 아래 줄에 단계를 적었다. 1일차 uk new: k3 막대 끝에 카드 3장이 나타나 0/9 가 되고 유입이 오늘 7 이 된다. uk run: 그 3장이 k3 막대의 in-progress 자리에 초록 애니메이션 칸으로 옮겨지고 k3 머리 줄 기호가 빈 원에서 초록 음영 글자로 바뀐다. 세션 2개가 멈춘다: 칸 2개가 빨강 재시작 대기 · 이어 가기 대기 기호로 바뀐다. uk recover: 그 2칸이 노랑 다시 뜨는 중 기호를 거쳐 초록으로 돌아오고 활동 줄의 마지막 막대가 높아진다. 세션 3개가 끝나 회색 체크 표시가 되고, uk move 로 in-review 를 거쳐 done 으로 옮겨져 k3 이 3/9 · 약 14일, 처리량이 오늘 5 가 된다. uk run k430: 소속 없음 행의 세션 없음 칸이 초록으로 바뀐다. 2일차부터 5일차는 배속으로 하루가 한 단계다. sparkline 이 날마다 한 칸씩 왼쪽으로 옮겨지고 k1 이 14/25 · 약 8일 에서 20/25 · 약 3일 로, 순증이 -26 까지 바뀐다. 5일차: k2 가 14/14 가 된 뒤 uk move k2 done 으로 k2 행이 없어지고 머리 줄이 카드 79개 · milestone 2개 가 된다. 이미지는 반복된다.">

*가상의 카드로 만든 보드다. 시험용 `board` 출력으로 Claude Code 세션의 pane 을 캡처했고 카드 세션은 실행하지 않았다. 캡처용 사본은 보드를 0.3초마다 다시 읽게 고쳤다. 재생은 2배속이고, 단계마다 설명을 읽는 1.2초 동안에도 세션 상태 애니메이션이 같은 배속으로 이어진다. pane 아래 줄은 단계를 적은 것이고 pane 의 일부가 아니다. pane 은 milestone 제목 · 카드 수 · 세션 상태를 보이고 작업 카드의 제목은 보이지 않는다. 같은 장면의 GIF 판: [`board-monitor-hero.gif`](docs/images/board-monitor-hero.gif).*

## 목차

- [uhd-kanban 의 기능](#uhd-kanban-의-기능)
- [플러그인 구성](#플러그인-구성)
- [빠른 시작](#빠른-시작)
- [언어](#언어)
- [보드 형식](#보드-형식)
- [보드 파일 배치](#보드-파일-배치)
- [카드 세션에 작업 맡기기](#카드-세션에-작업-맡기기)
- [Claude Code 가 아닌 서비스로 카드 돌리기](#claude-code-가-아닌-서비스로-카드-돌리기)
- [명령](#명령)
- [보드 모니터 pane](#보드-모니터-pane)
- [세션 흐름 pane](#세션-흐름-pane)
- [필요한 것](#필요한-것)
- [사용 주의사항](#사용-주의사항)
- [자주 묻는 질문](#자주-묻는-질문)
- [출처](#출처)
- [라이선스](#라이선스)

## uhd-kanban 의 기능

| 기능 | 하는 일 |
|---|---|
| 일반 파일 | 카드 하나가 `.md` 파일 하나다. 열은 디렉터리 이름이, 열 안의 순서는 파일 이름 앞의 순서 번호가 갖는다. 그래서 `ls` · `git diff` · 아무 편집기로나 보드를 읽는다. Docker · 서버 · 데이터베이스 · 계정 · npm 패키지가 없다. 명령은 Node.js 내장 모듈(`node:fs` · `node:child_process` 등)만 import 한다. |
| 다른 서비스 | `service:agy` · `service:codex` · `service:claude-peer` 태그를 단 카드는 Claude Code 가 아닌 서비스로 돈다. 실행기(peer-bridge 의 `pbridge` · `claude-peer`)가 띄우고, uk 는 실행기가 낸 세션 상태로 판정한다. `service:@<route>` 카드는 프로필 표에 적어 둔 후보 가운데 `pbridge doctor` 가 일을 받을 수 있다고 판정한 첫 후보로 띄운다. |
| 위임 | 메인 세션은 코드를 고치지 않는다. 카드마다 `claude --bg` 세션이 따로 돌고 그 세션은 카드 본문만 프롬프트로 받으므로, 메인 세션의 문맥에 구현 과정이 쌓이지 않는다. |
| 편집 확인 | 메인 세션이 Edit · Write · NotebookEdit 로 프로젝트 파일을 고치려 하면 훅이 사용자에게 확인 창을 띄운다. `bypassPermissions` 를 포함한 모든 권한 모드에서 뜬다. |
| 의존성 · 동시 실행 상한 | `depends_on` 에 적은 카드가 끝나기 전에는 카드를 시작하지 않는다. `run.max_parallel`(기본 3)이 동시에 도는 카드 세션 수를 제한한다. |
| 이어 가기 | `uk recover` 가 멈췄거나 데몬이 다시 띄운 카드 세션을 이어 가고 새 session id 를 카드에 적는다. |
| 보드 모니터 | pane 이 milestone 마다 행 하나를 그려 소속 카드 하나를 한 칸으로 그리고, in-progress 열의 칸을 세션 상태에 따라 애니메이션으로 그리며, 카드가 생성 · 삭제 · 이동되면 재배치를 재생한다. 행은 클릭이나 키보드로 접는다. 범례 아래에 날짜별 처리량 · 유입, 시간별 활동 코멘트 수, in-progress 카드의 마지막 활동 시각을 그리고, milestone 마다 예상 일수를 적는다. 기본 갱신 주기는 60초다. |
| 세션 흐름 | 두 번째 pane 이 milestone 묶음 하나의 카드를 `depends_on` 에 따라 노드와 선으로 그리고, 카드 세션 상태 · 노드 상세 · 세션 사이 메시지를 보인다. pane-grid 칸에는 보드 모니터와 따로 둔다. |

## 플러그인 구성

| 구성 | 경로 | 하는 일 |
|---|---|---|
| 스킬 `uhd-kanban` | [`plugins/uhd-kanban/skills/uhd-kanban/`](plugins/uhd-kanban/skills/uhd-kanban/SKILL.md) | 카드 만들기 · 열 옮기기 · 순서 바꾸기 · 코멘트 · 아카이브. 카드를 `claude --bg` 세션이나 실행기(`pbridge` · `claude-peer`)로 실행하기. 멈춘 세션 이어 가기 |
| 스킬 `delegate` | [`plugins/uhd-kanban/skills/delegate/`](plugins/uhd-kanban/skills/delegate/SKILL.md) | 보드가 있는 프로젝트의 메인 세션이 지킬 규칙. 작업을 카드로 나누고, `uk run` 으로 맡기고, 결과를 검토하고, 카드를 옮긴다 |
| hooks 모듈 | [`plugins/uhd-kanban/hooks/register.tsx`](plugins/uhd-kanban/hooks/register.tsx) | `uk board --json` 이 보드를 찾으면 보드 모니터 pane 을 열고(찾는 차례는 「하위 디렉터리나 프로젝트 밖에서 부르면 어느 보드를 쓰는가?」), `/kanban-board` · `/kanban-flow` 명령을 등록하고, Edit · Write · NotebookEdit 앞에서 `uk guard` 를 실행하고, 턴이 끝날 때와 `monitor.interval_seconds` 마다 `uk inbox --pull` 을 실행해 이 세션 앞으로 온 코멘트의 번호와 읽을 명령을 다음 입력으로 넣고, SendMessage 로 보낸 메시지를 `uk message-log` 로 적는다 |

## 빠른 시작

1. Claude Code 안에서 이 저장소의 마켓플레이스로 플러그인을 설치한다.

   ```
   /plugin marketplace add hwanyong/skill-kanban
   /plugin install uhd-kanban@skill-kanban
   ```

2. 프로젝트 루트에 보드를 만든다. Claude 에게 uhd-kanban 보드를 만들어 달라고 하거나 직접 실행한다.

   ```sh
   node ~/.claude/plugins/cache/skill-kanban/uhd-kanban/<버전>/skills/uhd-kanban/bin/uhd-kanban.mjs init --locale ko
   ```

   `.uhd-kanban/config.json` · `.uhd-kanban/profiles.json` · `kanban/` 이 생긴다. 이미 있으면 바꾸지 않고 종료 코드 1 로 끝난다.

3. 프로젝트 루트에서 `claude` 를 한 번 열어 workspace trust 대화 상자를 수락한다. `claude --bg` 는 상위 디렉터리의 trust 를 물려받지 않으므로, 수락하기 전에는 `uk run` 이 `Workspace not trusted` 로 실패한다.

4. 메인 세션에 작업을 맡긴다. `delegate` 스킬에 따라 메인 세션이 작업을 카드로 나누고 `uk run` 으로 띄운 뒤 카드 id · 결과 · 남은 결정을 보고한다.

내려받은 폴더로 설치하려면 `claude plugin marketplace add <폴더>` 뒤 `claude plugin install uhd-kanban@skill-kanban` 을 실행한다. 이때 Claude Code 는 그 폴더를 직접 읽으므로, 고친 뒤 `/reload-plugins` 로 다시 읽는다.

## 언어

보드마다 언어가 하나이고 `.uhd-kanban/config.json` 의 `locale`(`ko` · `en`)이 정한다. 명령 출력 · 카드 세션에 주는 프롬프트 · 보드 모니터 pane 의 글이 이 언어를 따른다. `uk init --locale ko|en` 이 이 값을 적는다. `--locale` 이 없으면 `init` 은 그때의 `LC_ALL` · `LC_MESSAGES` · `LANG` 으로 정한다(`ko` 로 시작하면 `ko`, 나머지는 `en`). `locale` 이 없는 보드는 실행할 때마다 그 변수를 따른다.

카드 파일에 적는 값은 언어와 무관하다. status · type · 코멘트 kind 는 `progress` · `question` · `result` 같은 영어 id 다. 한국어 보드는 kind 를 `progress(진행)` 처럼 보인다.

0.4.0 까지 만든 보드는 코멘트 kind 를 한국어 낱말로 적었다. `uk check` 가 이것을 알리고 `uk migrate` 가 바꾼다.

```sh
uk migrate --dry-run   # 바꿀 것을 출력한다
uk migrate             # comments.kinds 를 바꾸고 "locale": "ko" 를 넣고, 모든 카드의 코멘트 머리 줄을 바꾼다
```

바뀌는 것은 `### c<n> [<kind>]` 머리 줄과 `config.json` 의 두 줄뿐이다. 다시 실행하면 아무것도 바꾸지 않는다. `uk comment --kind` · `uk inbox --kind` 는 이전 한국어 낱말 14개(`lib/kinds.mjs`)도 받아 id 로 적으므로, migrate 전에 띄운 카드 세션도 그대로 동작한다.

## 보드 형식

`.uhd-kanban/config.json` 의 `format` 이 보드 형식이다. 0.43.0 부터의 `uk init` 은 `"format": 4` 를 적고 프로필 표를 `.uhd-kanban/profiles.json` 에 만든다. 0.42.0 이 만든 보드는 형식 3, 0.24.0 부터 0.41.0 까지 만든 보드는 형식 2 이고, 0.23.1 까지 만든 보드는 `format` 이 없는 형식 1 이다.

판이 바뀌어도 최신 형식이 기존 파일 이름을 쓴다. 판 이름이 붙은 `profiles.v2.json` 은 지난 형식(2 · 3)의 프로필 표 이름이다. 옛 uk 가 새 형식 보드를 읽지 않게 하는 것은 파일 이름이 아니라 `config.json` 의 `format` 이다.

| 항목 | 형식 1 | 형식 2 | 형식 3 | 형식 4 |
|---|---|---|---|---|
| 프로필 표 | `.uhd-kanban/profiles.json` | `.uhd-kanban/profiles.v2.json`(`services` 표가 있다) | 형식 2 와 같다 | `.uhd-kanban/profiles.json`(`services` 표가 있다) |
| `service:` 태그 | 받지 않는다. `uk new` 는 카드를 쓰지 않고 종료 코드 1 로 끝난다 | 받는다 | 받는다 | 받는다 |
| `question` 의 답함 | 같은 카드의 뒤 코멘트로 추정한다 | 형식 1 과 같다 | 같은 카드의 뒤 코멘트 머리 줄의 `re` 에 그 번호가 있을 때만 답함이다 | 형식 3 과 같다 |
| `uk comment --re` | 코멘트만 쓰고 `re` 는 적지 않는다 | 형식 1 과 같다 | `re` 를 적는다 | 형식 3 과 같다 |
| 0.23.1 까지의 uk | 읽는다 | `profiles.json` 이 없어 종료 코드 1 로 끝난다 | 형식 2 와 같다 | `format` 을 보지 않고 읽는다. `service:` 태그를 무시한다 |
| 0.24.0 부터 0.41.0 까지의 uk | 읽는다 | 읽는다 | 이 판보다 새 형식이라고 출력하고 종료 코드 1 로 끝난다 | 형식 3 과 같다 |
| 0.42.0 의 uk | 읽는다 | 읽는다 | 읽는다 | 이 판보다 새 형식이라고 출력하고 종료 코드 1 로 끝난다 |

```sh
uk migrate --dry-run   # 바꿀 것을 출력한다
uk migrate             # 형식 2 · 3 은 profiles.v2.json 을 profiles.json 으로 옮긴다. 프로필 표에 services 표가 없으면 더한다. 형식 2 까지는 답함으로 센 question 의 번호를 re 에 적는다. implemented · decided 열을 done 에, planned · active 열을 open 에 합친다. config.json 에 "format": 4 를 적는다
```

`uk migrate` 는 카드 → 프로필 표 → `config.json` 차례로 바꾸므로 중간에 멈춰도 다시 실행하면 이어서 끝난다. 끝난 보드에서 다시 실행하면 아무것도 바꾸지 않는다. 형식 2 까지의 보드를 바꿀 때는 0.41.0 까지의 `uk inbox` 가 답함으로 센 `question` 마다, 답으로 본 뒤 코멘트의 `re` 에 그 번호를 적는다. 그래서 바꾼 뒤에도 답하지 않은 질문 목록이 같다. 2026-12-17 보드 사본 여섯 개에서, 바꾸기 전 0.41.0 과 바꾼 뒤 0.42.0 의 `uk inbox <이름> --kind question` 이 받는 이름 18개 모두에서 같은 항목을 냈다. 0.43.0 의 `uk migrate` 로 형식 4 로 바꾼 보드 사본 아홉 개(형식 1 · 2 · 3 각 세 개)에서도 같았다. 2026-12-21 보드 사본 여섯 개(카드 2,328개)에서 0.46.0 의 `uk migrate` 는 `implemented` 열의 카드 16개를 `done` 열로 옮기고 카드 12개의 `status_history` 에서 `implemented` 를 바꿨으며, 바꾼 뒤 `uk check` 의 위반은 0개였다. 같은 날 같은 사본 여섯 개에서 0.47.0 의 `uk migrate` 는 `decided` 열의 카드 34개를 `done` 열로 옮기고 카드 19개의 `status_history` 에서 `decided` 를 바꿨으며, 바꾼 뒤 `uk check` 의 위반은 0개였다. 0.46.0 의 migrate 를 하지 않은 사본에서는 두 열을 한 번에 합쳤고 `done` 열의 순서 번호가 겹치지 않았다. 두 이름의 프로필 표(`profiles.json` · `profiles.v2.json`)가 함께 있으면 uk 의 명령이 그 형식이 쓰지 않는 쪽을 지우라고 출력하고 종료 코드 1 로 끝난다. 어느 것이 표인지 정할 수 없고, 형식 2 · 3 보드에 `profiles.json` 이 있으면 0.23.1 까지의 uk 가 그 보드를 읽어 `service:` 태그를 무시하고 `claude --bg` 로 띄우기 때문이다.

## 보드 파일 배치

![uhd-kanban 이 보드를 저장하는 방식을 카드 24장인 데모 보드의 파일로 그린 그림. 왼쪽: sample-app 의 파일 트리. .uhd-kanban/config.json 은 locale · 열 6개 · run · archive · monitor 설정을, .uhd-kanban/profiles.json 은 model: 태그를 claude --model 값으로 바꾸는 표를 갖는다. kanban/ 아래 열 디렉터리는 1-to-do(카드 7장) · 2-in-progress(3장) · 3-in-review(2장) · 4-done(10장) · 6-open(1장) · 8-cancelled(1장)다. 열 디렉터리는 카드가 있는 동안만 있다. 오른쪽 위: 경로 kanban/2-in-progress/0030-k2-Add-login-form-validation.md 를 열 디렉터리 2-in-progress(status in-progress) · 열 안의 순서 0030 · 카드 id k2 · 제목 Add-login-form-validation 으로 나눴다. 오른쪽 아래: 그 파일 29줄. 1~13줄은 YAML frontmatter(id · type · title · priority · tags · depends_on · collection · created_at · updated_at · session · session_started_at)이고 uk 명령만 .uhd-kanban/lock/ 디렉터리를 잡은 채 파일 이름 · 디렉터리와 함께 바꾼다. collection 은 카드가 속한 milestone 의 id 목록이다. 15줄은 본문이고 uk run 이 카드 세션의 프롬프트에 넣는다. 17~29줄은 ## Comments 이고 블록 세 개가 있다. c1 [assign] 은 uk run 이 남긴 기록, c2 [question] 은 카드 세션의 질문, c3 [answer] 는 사용자의 답이다.](docs/images/board-storage.png)

*`uk` 명령으로 만든 데모 보드의 파일로 그린 그림. 트리와 파일 내용은 디스크의 파일 그대로이고, 보기 폭보다 긴 줄은 … 로 끝냈다. 카드 세션은 띄우지 않았다. `uk run` 은 세션 목록만 파일에 적는 `claude` 스텁(stub: 실제 프로그램 대신 정해진 값만 내는 스크립트)으로 실행했고, c2 · c3 은 `uk comment` 로 적었다. 그림은 0.23.1 까지의 형식 1 보드라 프로필 표가 `profiles.json` 이다.*

| 경로 | 내용 |
|---|---|
| `.uhd-kanban/config.json` | 열 · type 마다 처음 둘 열 · 순서 번호 · 의존성 규칙 · 코멘트 kind · 아카이브 규칙 · `run` 설정 · `monitor` 설정 |
| `.uhd-kanban/profiles.json` | `model:` 태그의 프로필 이름을 `claude --model` 값으로 바꾸는 표(`models`)와, `service:` 태그 카드의 서비스마다 `model:` · `effort:` 가 받는 값(`services`). 형식 2 · 3 보드는 `profiles.v2.json` 이다([보드 형식](#보드-형식)) |
| `kanban/<n>-<status>/<순서 번호>-k<id>-<제목>.md` | 열 안의 카드. 예: `kanban/1-to-do/0010-k457-로그인-오류-재현.md` |
| `kanban/archived/<YYYY-MM>/<YYYY-MM-DD>-k<id>-<제목>.md` | 아카이브한 카드. 날짜는 그 카드가 마지막 열에 들어간 날짜(`status_history` 의 마지막 항목, 그 키가 없는 옛 카드는 `completed_at`)다 |

카드는 YAML frontmatter · 본문 · `## Comments` 절로 이루어진다. `uk run` 은 본문을 카드 세션의 프롬프트로 쓴다. `collection` 은 카드가 속한 milestone 의 id 목록이고 [보드 모니터 pane](#보드-모니터-pane) 의 행을 정한다.

```markdown
---
id: 457
type: task
title: 로그인 오류 재현
priority: high
tags: [model:deep, effort:high]
depends_on: [455]
collection: [450]
created_at: 2026-10-29T08:00:00Z
updated_at: 2026-10-29T09:10:00Z
status_history: [2026-10-29T08:00:00Z to-do, 2026-10-29T09:00:00Z in-progress]
---

목표 · 고칠 파일이나 범위 · 하지 않을 것 · 끝난 판정.

## Comments

### c1 [assign] from=user to=k457 at=2026-10-29T09:00:00Z

claude --bg 로 시작했다. session=… model=opus(model:deep) effort=high
```

frontmatter · 파일 이름 · 디렉터리는 명령으로만 바꾼다. 명령은 잠금(`.uhd-kanban/lock/` 디렉터리) 안에서 파일 이름과 frontmatter 를 함께 바꾼다. 카드 본문을 직접 고쳤으면 `uk check` 를 실행한다.

### `uk check` 가 검사하는 것

형식이 정해져 있으므로 카드 파일은 `uk check` 하나로 검사한다. 보드를 바꾸는 명령도 먼저 같은 검사를 하고, 규칙 위반이 있으면 아무것도 바꾸지 않는다. 예외는 `uk set` 하나다. 위반이 모두 그 카드의 것이면, 쓴 뒤 그 카드의 위반이 줄고 새 위반이 없을 때만 쓴다. 지원을 뺀 `service:` 태그를 `--remove-tag` 로 빼는 것이 그 예다. `uk set` 이 바꾸지 않는 필드(시각 · `session` · `session_*` · `commits`)의 값 위반은 카드 파일에서 직접 고친다.

frontmatter 값 규칙(아래 표의 「frontmatter 값」 줄)에 걸린 값은 위반이 있는 보드를 읽는 명령(`uk board` · `uk flow` · `uk inbox`)이 그 필드만 빼고 읽는다. 카드는 보드에 그대로 보인다. uk 가 카드를 쓸 때도 이 규칙에 걸리는 값은 쓰지 않는다(`lib/card-fields.mjs`). 「코멘트」 줄의 규칙에 걸린 코멘트도 같은 명령이 그 코멘트만 빼고 읽는다(`lib/comments.mjs` 의 `checkComments`).

| 대상 | 규칙 |
|---|---|
| 파일 이름 | `<순서 번호>-k<id>-<제목>.md`. 순서 번호는 `order.width` 자리(기본 4)이고 한 열 안에 한 번만 나온다 |
| 파일 이름과 frontmatter | `id` 가 파일 이름의 `k<id>` 와 같고, 파일 이름의 제목 부분이 `title` 과 같다 |
| 디렉터리 | `kanban/` 아래 디렉터리 · 파일은 모두 `config.json` 의 `columns` 에 있는 열이거나 `archive.dir`(기본 `archived/`)이다 |
| 열과 `type` | 카드의 `type` 이 그 열의 `types` 에 있다 |
| 카드 id | 카드 id 하나가 보드의 한 곳에만 있다 |
| frontmatter 값 | `id` 는 정수다. `title` 은 비지 않았고 제어 문자가 없다. `priority` 는 정해진 값이다. `tags` · `commits` 는 제어 문자가 없는 문자열 목록이다. `depends_on` · `collection` 은 카드 id 목록이다. `session` 은 session id(UUID)다. `type` · `session_host` · `session_executor` · `session_service` · `session_model` · `session_effort` 는 제어 문자가 없는 문자열이다. `created_at` · `updated_at` · `completed_at` · `session_started_at` 은 시각 문자열이다 |
| 코멘트 | `### c<n> [kind]` 의 kind 가 `config.json` 의 `comments.kinds` 에 있다. `from` · `to` 의 이름은 비지 않았고 공백 · `,` · `=` · `[` · `]` · 제어 문자가 없다. `at` 은 시각 문자열이다. 머리 줄에 `re=c<n>[,c<n>…]` 이 있으면 그 번호는 그 코멘트보다 앞 코멘트의 번호이고, 작은 것부터 겹치지 않게 적는다. 본문에는 탭 · 개행 밖의 제어 문자가 없다 |
| `status_history` | 항목이 `<ISO 8601 UTC> <status>` 형식이고 시각 차례이며, 마지막 항목이 지금 열(아카이브한 카드는 `archive.columns` 의 열)이다. 마지막 항목이 다르면 명령을 거치지 않고 파일을 옮긴 것이다 |

### 기본 열

카드가 지나는 열과, 카드를 다음 열로 옮기는 쪽 · 조건을 그린 그림이다. 상자의 세 줄은 `status` · 뜻 · 디렉터리이고, 왼쪽 띠는 보드 모니터 pane 의 열 색이다. 그림은 `node tools/card-flow-image.mjs` 가 `plugins/uhd-kanban/skills/uhd-kanban/templates/config.json` 의 열과 `plugins/uhd-kanban/hooks/frames.ts` 의 열 색으로 만든다.

<img src="docs/images/card-flow.png" width="800" alt="uhd-kanban 의 기본 열과 카드 이동을 그린 흐름도. 위는 task · bug · decision, 아래는 milestone 이다. 상자마다 status, 뜻, 디렉터리 세 줄이 있다. task · bug · decision: uk new 가 to-do(시작하지 않은 일, 1-to-do)에 만든다. uk run 이 depends_on 을 확인한 뒤 in-progress(카드 세션이 작업 중, 2-in-progress)로 옮긴다. 카드 세션이 [result] 를 남긴 뒤 in-review(메인 세션의 검토 대기, 3-in-review)로 옮긴다. 메인 세션이 검토한 뒤 done(끝난 일, 4-done)으로 옮긴다. 점선 상자: task · bug 는 uk merge 로 브랜치를 합친 뒤, decision 은 반영 task 카드를 만든 뒤(그 카드의 depends_on 에 이 decision)다. uk archive 가 7일 지난 카드를 archived(아카이브한 카드, kanban/archived)로 옮긴다. in-review 에서 in-progress 로 돌아가는 화살표는 uk recover --force(고칠 것이 있을 때)다. to-do · in-progress · in-review 에서 메인 세션이 하지 않기로 하면 cancelled(하지 않기로 한 일, 8-cancelled)로 옮긴다. milestone: uk new 가 open(열린 milestone, 6-open)에 만든다. 점선 상자: 진행은 소속 카드의 열로 계산한다. 시작 전은 소속 카드가 0장이거나 모두 to-do, 진행 중은 시작 전도 모두 끝남도 아닌 때, 모두 끝남은 소속 카드가 모두 done · cancelled 인 때다. 메인 세션이 목표를 마친 뒤 done(닫은 milestone, 4-done)으로 옮긴다. 점선 상자: 끝나지 않은 소속 카드가 있으면 uk move 가 옮기지 않고(--force 도) 카드마다 uk set 명령을 낸다. uk archive 가 7일 지난 milestone 을 archived 로 옮긴다. 상자 왼쪽 띠의 색은 to-do 파랑, in-progress 노랑, in-review 보라, done 청록, open 분홍, cancelled 초록이고 archived 는 띠가 없다.">

| 디렉터리 | `status` | 둘 수 있는 type | 뜻 |
|---|---|---|---|
| `1-to-do` | `to-do` | task · bug · decision | 아직 시작하지 않은 일 |
| `2-in-progress` | `in-progress` | task · bug · decision | 카드 세션이 진행 중인 일 |
| `3-in-review` | `in-review` | task · bug · decision | 카드 세션이 결과를 남기고 메인 세션의 검토를 기다리는 일 |
| `4-done` | `done` | task · bug · decision · milestone | 끝난 일 |
| `6-open` | `open` | milestone | 열린 milestone. 진행 정도는 소속 카드의 열에서 계산한다 |
| `8-cancelled` | `cancelled` | task · bug · decision | 하지 않기로 한 일 |

디렉터리 번호 5 · 7 · 9 는 비어 있다. 0.46.0 까지 있던 `5-decided`, 0.45.0 까지 있던 `7-implemented`, 0.47.0 까지 있던 `9-active` 의 번호이고, 기존 보드의 `8-cancelled` 디렉터리 이름을 바꾸지 않으려고 비워 둔다. `6-open` 은 0.47.0 까지 있던 `6-planned` 의 번호를 쓴다. 그 열이 남은 보드는 `uk check` 가 알리고 `uk migrate` 가 합친다(`implemented` · `decided` 는 `done` 에, `planned` · `active` 는 새로 만드는 `6-open` 에).

| type | 열의 차례 |
|---|---|
| task · bug · decision | `to-do` → `in-progress` → `in-review` → `done`. 그만두면 `cancelled`. decision 은 메인 세션이 `in-review` 에서 결정을 검토하고 반영 카드를 만든 뒤 `done` 으로 옮긴다. 반영 카드는 `depends_on` 에 그 decision 을 적고, decision 이 `done` 이 된 뒤에 띄울 수 있다 |
| milestone | `open` → `done`. 메인 세션이 목표를 마친 milestone 을 `done` 으로 닫는다. 끝나지 않은 소속 작업 카드가 있으면 `uk move` 가 `--force` 로도 닫지 않고 카드마다 소속에서 빼는 `uk set` 명령을 낸다 |

milestone 의 진행 정도는 열로 저장하지 않는다. `uk board` 가 소속 작업 카드(아카이브 포함)의 열에서 `시작 전`(모두 처음 열에 있다) · `진행 중` · `모두 끝남` 을 계산한다. 0.47.0 까지는 `planned` · `active` 열로 저장했고, 소속 카드의 열과 어긋날 수 있었다.

### 열 · type 추가하기

`.uhd-kanban/config.json` 의 `columns` 에 줄을 더하면 기본 열 사이에 새 열을 넣거나, 새 type 과 그 type 만 지나는 열을 만들 수 있다. 열을 더하는 `uk` 명령은 없으므로 `config.json` 을 고친 뒤 `uk check` 로 검사한다. 열 차례(`uk board` 출력과 보드 모니터 pane 의 열 색)는 `columns` 의 차례다. 디렉터리 앞 번호는 차례를 정하지 않고 파일 목록의 정렬에만 쓰인다.

예: `in-review` 와 `done` 사이에 `qa` 열을 넣는다.

```json
    { "dir": "3-in-review", "status": "in-review", "types": ["task", "bug", "decision"] },
    { "dir": "35-qa", "status": "qa", "types": ["task", "bug"] },
    { "dir": "4-done", "status": "done", "types": ["task", "bug", "decision", "milestone"] },
```

`uk` 가 카드를 옮기는 때는 두 가지다. `uk run` 이 `run.status` 열(기본 `in-progress`)로 옮기고, 카드 세션이 `[result]` 를 남긴 뒤 `run.finish` 에 적힌 그 type 의 열(기본 `in-review`)로 옮긴다. 나머지 이동은 메인 세션이나 사용자가 `uk move` 로 한다. `uk move` 는 열 차례를 검사하지 않으므로(`to-do` 에서 `done` 으로 바로 옮길 수 있다) 새 열을 언제 지나는지는 아래 표대로 정한다.

| 정할 것 | 적는 곳 |
|---|---|
| 카드 세션이 `[result]` 뒤 새 열로 옮긴다 | `run.finish` 의 그 type 값을 새 열의 `status` 로 바꾼다(예: `"task": "qa"`) |
| 메인 세션이 새 열에서 할 일과 다음 열로 옮길 때 | 프로젝트의 `CLAUDE.md`. 메인 세션의 이동 규칙(`plugins/uhd-kanban/skills/delegate/SKILL.md` 의 「열 옮기기」 절)은 기본 열과 기본 type 만 다룬다 |
| `depends_on` 의 카드가 끝나기 전에는 새 열에 넣지 않는다 | `dependencies.gate` 에 새 열의 `status` 를 더한다 |
| 새 열을 끝난 열로 센다(이 열의 카드를 `depends_on` 에 둔 카드가 `dependencies.gate` 열로 갈 수 있고, milestone 진행의 「모두 끝남」에 든다) | `dependencies.resolved` 에 더한다. 아카이브하려면 `archive.columns` 에도 더한다 |

새 type 은 그 type 이 지날 열마다 `types` 에 이름을 더하고 `initial` 에 처음 열을 적는다. `initial` 에 없는 type 은 `uk new` 에 `--status` 를 줘야 한다. `uk run` 으로 띄우려면 `run.status` 열이 그 type 을 받아야 하고, `run.finish` 에 그 type 이 없으면 카드 세션은 `[result]` 뒤 카드를 옮기지 않는다.

예: 기본 열과 따로 `draft` → `published` 만 지나는 `doc` type. `columns` 에 두 줄을 더하고 `initial` · `dependencies` 를 고친다.

```json
    { "dir": "5-draft", "status": "draft", "types": ["doc"] },
    { "dir": "7-published", "status": "published", "types": ["doc"] }
```

```json
  "initial": { "task": "to-do", "bug": "to-do", "decision": "to-do", "milestone": "open", "doc": "draft" },
  "dependencies": { "gate": ["in-progress", "in-review", "done"], "resolved": ["done", "published"], "abandoned": ["cancelled"] },
```

`doc` 카드는 `in-progress` 열에 들어갈 수 없으므로 `uk run` 이 띄우지 않는다. 다른 작업 카드처럼 milestone 에 속할 수 있고 보드 모니터 pane 의 막대에 칸으로 나온다.

| 할 수 없는 것 | 이유 |
|---|---|
| `status` 이름 `implemented` · `decided` · `planned` · `active` | 0.46.0 ~ 0.48.0 에서 없앤 열의 이름이다. 이 이름의 열은 `uk check` 가 알리고 `uk migrate` 가 `done` · `open` 에 합친다 |
| 카드를 묶는 새 type | `--collection` 으로 카드를 묶는 type 은 `milestone` 하나다(`plugins/uhd-kanban/skills/uhd-kanban/lib/project.mjs` 의 `COLLECTION_TYPE`) |
| 열 10개 이상에 서로 다른 색 | 보드 모니터 pane 의 열 색은 9가지(`plugins/uhd-kanban/hooks/frames.ts` 의 `COLUMN_COLORS`)이고, 열 10번째부터 처음 색을 다시 쓴다 |

## 카드 세션에 작업 맡기기

`uk run k457` 이 하는 일은 네 가지다.

1. 카드의 `model:<프로필>` 태그를 `profiles.json` 의 `models` 로 `--model` 값으로 바꾸고, `effort:<값>` 태그를 `--effort` 로 넘긴다.
2. `uk move` 와 같은 의존성 검사를 거쳐 카드를 `run.status` 열(`in-progress`)로 옮긴다.
3. 프로젝트 루트에서 `claude --bg --dangerously-skip-permissions -n k457 --model … <프롬프트>` 를 실행한다. 프롬프트는 카드 본문 뒤에 카드 파일을 읽는 명령(`uk show k457`), `progress` · `question` · `result` 코멘트를 남기는 명령, 결과 뒤에 카드를 옮기는 명령을 붙인 것이다. 띄우기 전에 그 카드 세션 앞으로 남긴 코멘트가 있으면 그 번호와 읽을 명령(`uk inbox k457 --refs …`)도 붙인다.
4. 카드에 `session` · `session_started_at` · `session_host` 를 적고 `assign` 코멘트를 남긴다.

카드 세션은 확인 창에 답할 사람이 없으므로 권한 확인 없이 돈다. 카드 세션은 모두 같은 작업 트리에서 돌기 때문에, 같은 파일 · 같은 생성물 · 같은 장치를 다루는 카드는 `depends_on` 으로 차례를 정한다.

| 태그 | `--model` |
|---|---|
| `model:top` | `fable` |
| `model:deep` | `opus` |
| `model:standard` | `sonnet` |
| `model:fast` | `haiku` |
| `model:user` | 없음. 사람이 하는 카드이고 `uk run` 이 띄우지 않는다 |

카드 세션은 코멘트로 보고한다. `uk comment` 는 코멘트를 덧붙이고, `uk inbox` 는 그 세션 앞으로 온 `question` 중 답하지 않은 것을 출력한다(다른 kind 는 `--kind` · `--all` 로 읽는다). 답함은 `question` 에만 있다. `question` 에 답하는 코멘트는 `uk comment --re c<번호>` 로 그 질문을 가리키고, 형식 3 이상 보드에서는 이렇게 가리킨 질문만 답함이 된다. `uk comment` 는 받는 세션에 메시지를 보내지 않는다. 받는 세션이 보드에서 코멘트를 가져간다.

`progress` · `question` · `result` 는 `--to` 가 무엇이든(`user` 여도) 메인 세션이 받는다. 받는 세션이 코멘트를 가져가는 때는 세션 종류마다 다르다.

| 받는 세션 | 가져가는 때 | 실행하는 명령 |
|---|---|---|
| Claude Code 세션(메인 세션 · Claude Code 카드 세션 · 그 밖의 이름 있는 세션) | 보드 모니터 mod 가 턴이 끝날 때, 그리고 턴이 돌지 않는 동안 `monitor.interval_seconds`(보드가 없는 세션은 60초)마다 | `uk inbox --pull` |
| 실행기 카드 세션(`service:` 태그) | 실행기가 턴이 끝날 때마다 | `uk inbox k<id> --turn` |
| 아직 띄우지 않은 카드 세션 | `uk run` · `uk recover` 가 띄울 때 프롬프트 끝에 | - |
| peer-bridge 피어인 메인 | `uk comment` 가 코멘트를 쓴 직후 | `pbridge send` |

세션에는 코멘트의 번호와 읽을 명령(`uk inbox <받는 이름> --refs k<id>:c<n>,…`)만 들어가고, 세션은 그 명령으로 코멘트 글을 읽는다. 보드 모니터 mod 가 넣는 글은 사용자 자리의 user 메시지로 들어가므로(2026-12-17 Claude Code 2.1.351 에서 `The uhd-kanban plugin sent a message:` 로 시작했다) 다른 세션이 쓴 글을 넣지 않는다. 받는 이름마다 전달한 코멘트 번호를 `.uhd-kanban/delivered.json` 에 적어 같은 코멘트를 두 번 넣지 않는다. `user` 는 세션이 아니라 가져가지 않고, 메인 세션이 사용자에게 넘긴다. 받지 못할 받는 이름(`claude agents --json` 에도 보드의 카드 세션 이름에도 없는 이름, 메인 세션이 등록되지 않은 보드의 `main`)에는 `uk comment` 가 `# <이름>: <이유>` 줄을 낸다.

`k<id>` · `main` · `user` 가 아닌 받는 이름은 `uk comment` 가 그 보드의 루트와 함께 `<Claude 설정 디렉터리>/uhd-kanban/recipients.json` 에 적는다. 그래서 그 이름의 세션이 보드 밖 디렉터리(예: 홈 디렉터리)에서 돌아도 `uk inbox --pull` 이 그 보드를 읽는다. 읽을 명령에는 보드 루트 대신 그 루트의 SHA-256 앞 12자리를 `--board-key <key>` 로 붙인다. 디렉터리 이름에는 공백을 포함한 아무 글자나 들 수 있어, 경로를 적으면 검사하지 않은 글이 사용자 자리에 들어가기 때문이다(0.40.0 이 그랬다). 읽을 명령은 첫 줄에 그 보드의 루트를 출력한다.

카드 세션이 보고하는 곳은 역할 이름 `main` 이다. `main` 이 가리키는 세션 이름은 `.uhd-kanban/main.json` 한 곳에 있고, 메인 세션은 받는 이름 `main` 으로 코멘트를 가져간다. 메인 세션의 대화가 길어지면 새 세션을 다른 이름으로 열고 그 세션에서 `uk main --set` 을 실행한다. 이미 돌고 있는 카드 세션의 보고도 그 뒤로는 새 세션 앞으로 나온다.

## Claude Code 가 아닌 서비스로 카드 돌리기

카드에 `service:<서비스>` 태그를 달면 `uk run` 이 그 카드를 Claude Code 가 아닌 서비스로 띄운다. 띄우고 상태를 읽는 것은 따로 설치하는 실행기(executor: 카드 세션을 띄우고 그 상태를 `cards --json` 으로 내는 CLI)가 한다. uk 는 실행기의 CLI 와 그 CLI 가 낸 파일만 쓰고 실행기의 모듈을 불러오지 않는다. 실행기가 `PATH` 에 없으면 그 카드의 `uk run` 은 종료 코드 1 로 끝나고 다른 실행기로 대신 띄우지 않는다.

| 태그 | 서비스 | 실행기 | 띄우는 명령 |
|---|---|---|---|
| `service:agy` | Google Antigravity(`agy`) | peer-bridge | `pbridge card launch --service agy` |
| `service:codex` | Codex CLI | peer-bridge | `pbridge card launch --service codex` |
| `service:claude-peer` | claude-peer(Anthropic Messages API 를 직접 부르는 에이전트) | claude-peer | `claude-peer card` |

- **태그.** `model:` · `effort:` 태그는 `.uhd-kanban/profiles.json` 의 `services.<서비스>` 표로 검사하고 그 값을 `--model` · `--effort` 로 넘긴다. codex 의 uk 프로필(`models` 의 키)은 `{ "model": "<값>", "provider": "<id>", "profile": "<codex 프로필 이름>" }` 처럼 codex 의 model provider 와 codex 프로필(`codex exec -p`, `$CODEX_HOME` 의 프로필 파일)을 함께 적을 수 있다. `profile` 을 적은 보드는 peer-bridge 0.11.0 이상이 필요하다(`pbridge card launch --profile`). 그 프로필 파일이 있는지는 uk 가 보지 않고 pbridge 가 띄우기 전에 종료 코드 2 로 알린다. 새 보드의 `services` 표에서 `models` 는 모든 서비스가 비어 있고 `effort` 는 claude-peer · agy 만 값이 있다. 모델 이름은 계정마다 달라서 보드마다 적는다. `model:` 태그가 없으면 서비스의 기본 모델로 띄운다.
- **다른 컴퓨터에서 실행.** `service:agy` · `service:codex` 카드에 `on:<컴퓨터>` 태그를 달면 `pbridge remote add` 로 등록한 그 컴퓨터에서 띄운다(`pbridge card launch --on`). 원격 카드를 받는 pbridge 가 필요하다(0.11.11 에는 없다). 보드 폴더와 uk 가 두 컴퓨터에 같은 경로로 있어야 한다. 연결이 끊긴 동안 그 세션은 `unknown` 이고 `uk run` 은 카드를 다시 띄우지 않는다.
- **코멘트 전달.** 실행기는 턴이 끝날 때마다 `uk inbox k<id> --turn` 을 실행해 그 카드 세션 앞으로 온 새 코멘트의 번호와 읽을 명령을 다음 턴의 입력으로 넘긴다. 코멘트 글은 세션이 그 명령으로 읽는다. 넘길 것이 없으면 기다리고, 카드가 `run.status` 열을 떠났으면 세션을 끝낸다.
- **보고.** 카드 세션의 `uk comment` 는 Claude Code 카드처럼 코멘트를 카드에 덧붙이고, 받는 세션이 그 코멘트를 가져간다(메인 세션이면 보드 모니터 mod 의 `uk inbox --pull`). 0.39.0 까지는 그 세션의 `uk comment` 가 `.uhd-kanban/outbox/` 에 적고 메인 세션의 mod 가 꺼냈다. 메인이 Claude Code 세션이 아니라 peer-bridge 피어(예: `claude-peer serve` 의 `custom:shooter-main`)이면 그 프로젝트에서 `uk main --set custom:shooter-main --peer-bridge` 로 등록한다. 그 피어에는 보드 모니터 mod 가 없으므로, 그 뒤로 메인 앞 코멘트는 `uk comment` 가 `pbridge send` 로 바로 알린다(코멘트 번호와 `inbox main --board <보드 루트>` 명령만 보낸다). 반대로 메인 세션이 그 카드 앞으로 남긴 코멘트는 다음 `--turn` 으로 넘어간다.
- **env.** `run.env` 는 권한 0600 인 JSON 파일로 써서 `--env-json` 으로 넘기고 띄운 뒤 지운다. `run.settings` 와 프로필의 `settings`(Claude Code settings 파일)는 쓰지 않는다.
- **이어 가기.** `uk recover` 는 실행기의 `cards --json --all` 항목으로 판정하고 `--resume` 으로 이어 간다. 서비스가 세션을 만들기 전에 끝난 pbridge 세션(예: 서비스 CLI 의 인증 실패)은 이어 가지 못하므로 `uk run k<id>` 로 새로 띄우라고 출력한다.

2026-12-11 에 peer-bridge `2f1f697` 로 codex 카드를 실제로 띄워 확인했다. 세션이 본문의 일을 하고 `progress` · `result` 코멘트를 남긴 뒤 카드를 `in-review` 로 옮기자 실행기가 세션을 끝냈다. 그날 agy 는 사용 한도로 실패하는 것까지만 확인했다. 실행기와 uk 사이의 약속(세션 항목 · state · 대화 기록 · between-turns 종료 코드 · env)은 [`docs/executor-contract.md`](docs/executor-contract.md) 에 있다.

### 후보를 적어 두고 띄울 때 고르기: routes

`profiles.json` 의 `routes` 에 서비스 · 모델 후보를 차례대로 적고 카드에 `service:@<route 이름>` 태그를 달면, `uk run` 이 띄울 때 후보마다 `pbridge doctor` 로 그 CLI 가 지금 일을 받을 수 있는지 보고 첫 후보로 띄운다. 형식 2 이상 보드에서만 쓴다.

```json
"routes": {
  "fast": [
    { "service": "agy", "model": "flash", "effort": "high" },
    { "service": "codex", "model": "local" },
    { "model": "standard" }
  ]
}
```

- **후보.** `service` 는 `agy` · `codex` 이고, 없으면 Claude Code 후보다. `claude-peer` 는 `pbridge doctor` 에 runtime 이 없어 받지 않는다. `model` 은 필수이고 그 후보 표의 uk 프로필 이름이다(Claude Code 후보는 `models`, 서비스 후보는 `services.<서비스>.models`). `effort` 는 없어도 되고, 있으면 `effort:` 태그와 같은 표로 검사한다. route 이름은 프로필 이름과 같은 글자(영소문자 · 숫자 · `-`)이고 후보 목록은 비지 않는다. 어긋나면 `uk check` 와 보드를 읽는 명령이 종료 코드 1 로 알린다.
- **태그.** route 카드에는 `model:` · `effort:` · `ultracode` 태그를 달지 않는다. 고른 후보가 그 값을 정한다. 프로필 표에 없는 route 를 가리키는 태그도 위반이다.
- **고르기.** doctor 결과가 `ok` 면 고르고, `warn`(agy 의 model group 일부가 막힘)이면 그 후보의 모델이 막히지 않은 group 에 있을 때만 고르고, `blocked` · `missing` · `error` 면 넘어간다. 고를 후보가 없으면 `uk run` 은 후보마다 이유 한 줄을 내고 종료 코드 1 로 끝난다. doctor 자체가 실패하면(`pbridge` 가 `PATH` 에 없음 · 제한 시간 안에 끝나지 않음 · 종료 코드가 0 · 1 이 아님 · 판이 맞지 않는 출력) 다음 후보로 넘어가지 않고 종료 코드 1 로 끝난다. `uk run --dry-run` 도 후보마다 doctor 를 실행해 고른 후보 · 넘어간 후보와 띄우기 명령을 낸다.
- **기록.** 고른 후보의 uk 프로필 · effort 를 카드의 `session_model` · `session_effort` 에 적고, `[assign]` 코멘트에 넘어간 후보와 이유를 함께 적는다. `uk recover` 는 다시 고르지 않고 그 기록으로 이어 간다.
- 새 보드의 `profiles.json` 템플릿에는 `routes` 가 없다. 쓰는 보드에서 더한다. doctor 에 넘기는 인자 · 판정 규칙 · 한계(codex 프로필, `claude --bg` 세션의 settings 우선순위)는 [`docs/executor-contract.md`](docs/executor-contract.md) 8절에 있다.

## 명령

스킬 문서에서 `uk` 는 `node <스킬 폴더>/bin/uhd-kanban.mjs` 를 줄여 적은 것이다. 대개 사용자가 직접 입력하지 않고 Claude 가 스킬에 따라 실행한다. 카드는 `k457` 또는 `457` 로 가리킨다.

| 명령 | 하는 일 |
|---|---|
| `uk init` | `.uhd-kanban/` 과 `kanban/` 을 만든다. `--locale ko\|en` 이 보드의 언어를 정한다. `--id-start <k id>` 는 첫 카드 번호를 정한다(`config.json` 의 `ids.start`, 기본 1). 다른 보드와 겹치면 거절한다 |
| `uk check` | 설정과 모든 카드를 검증한다. 파일은 바꾸지 않는다 |
| `uk new` | 카드를 만든다 |
| `uk move` | 의존성을 검사하고 카드를 다른 열로 옮긴다 |
| `uk order` | 같은 열 안에서 카드의 자리를 바꾼다 |
| `uk renumber` | 한 열의 순서 번호를 다시 매긴다 |
| `uk set` | 제목 · 우선순위 · 태그 · `depends_on` · `collection` 을 바꾼다 |
| `uk archive` | `archive.columns`(기본 `done`)의 열에 들어간 뒤 `archive.after_days`(기본 7)일이 지난 카드를 `kanban/archived/` 로 옮긴다. `cancelled` 도 `archive.columns` 에 넣을 수 있다. 그래도 그래프의 끝난 카드로 세지 않고, 그 카드를 기다리는 카드는 아카이브 전처럼 막힌다 |
| `uk comment` | 코멘트를 덧붙인다. 받는 세션에 보내지 않고, 받지 못할 받는 이름에는 `#` 줄을 출력한다. `--re c<번호>` 는 그 코멘트가 답하는 `question` 을 머리 줄에 적는다(형식 3 이상) |
| `uk message-log` | stdin 의 메시지 하나를 `.uhd-kanban/message-log/` 에 적는다. 보드 모니터 mod 의 `session.send` 훅이 부른다 |
| `uk inbox` | 한 세션 앞으로 온 `question` 중 답하지 않은 것을 출력한다. `--kind` 는 그 kind 의 코멘트를, `--all` 은 모든 kind 의 코멘트와 답한 질문 · 아카이브한 카드까지 출력한다. `--pull` · `--turn` 은 그 받는 이름에 아직 전달하지 않은 코멘트의 번호와 읽을 명령을 출력하고 그 보드의 `.uhd-kanban/delivered.json` 에 기록한다. `--pull` 은 보드 모니터 mod 가, `--turn` 은 실행기가 턴 사이에 실행한다. `--board <보드 루트>` · `--board-key <key>` 는 다른 보드를 읽는다 |
| `uk main` | 카드 세션이 보고하는 메인 세션을 출력하거나 `--set` 으로 등록한다. `--peer-bridge` 는 peer-bridge 피어를 메인으로 등록한다 |
| `uk run` | 카드를 `claude --bg` 세션으로 띄운다. `service:` 태그 카드는 그 실행기로 띄운다. route 카드(`service:@<route>`)는 후보를 고른 뒤 그 후보로 띄운다 |
| `uk merge` | 검토한 카드 세션의 worktree 브랜치를 지금 브랜치에 fast-forward 로 합친다. 실행기 카드는 브랜치 `worktree-k<id>-…` 로 worktree 를 찾고, 여럿이면 `--worktree` 로 고른다 |
| `uk recover` | 멈춘 카드 세션을 그 카드를 띄운 실행기로 이어 간다(Claude Code 카드는 `claude --bg --resume`) |
| `uk guard` | 그 세션이 그 파일을 고쳐도 되는지 판정한다(훅이 쓴다) |
| `uk show` | 카드 파일 하나를 그대로 출력한다. 카드 세션은 카드 파일을 경로 대신 이 명령으로 읽는다 |
| `uk board` | 열마다 카드 수, 세션 상태, milestone 마다 끝난 수 / 전체 수를 출력한다(pane 이 쓴다) |
| `uk flow` | milestone 묶음 · 카드 · `depends_on` · 카드 세션 · 세션 사이 메시지를 출력한다(세션 흐름 pane 이 쓴다) |
| `uk migrate` | 옛 보드를 형식 4 로 바꾼다. 형식 2 · 3 보드는 `profiles.v2.json` 을 `profiles.json` 으로 옮긴다. 형식 2 까지의 보드는 답함으로 센 `question` 의 번호를 답으로 본 코멘트의 `re` 에 적는다. 0.4.0 까지 만든 보드는 kind 를 영어 id 로 바꾸고 `locale` 을 넣는다. 0.39.0 까지 쓰던 전달 파일(`.uhd-kanban/` 의 `outbox/` · `delivered/` · `turns/`)은 기록을 `delivered.json` 에 옮기고 지운다. 0.45.0 까지의 열 `implemented` 와 0.46.0 까지의 열 `decided` 는 `done` 에, 0.47.0 까지의 milestone 열 `planned` · `active` 는 새로 만드는 `open`(`6-open`)에 합친다. 그 열의 카드를 합칠 열로 옮기고 모든 카드의 `status_history` 에서 그 status 를 합칠 열의 status 로 바꾼다. `run.finish` 의 `decided` 는 `in-review` 로 바꾼다 |
| `uk locale` | 지금 디렉터리에서 쓸 언어를 출력한다(pane 이 쓴다) |
| `uk skill` | Antigravity · Codex 가 함께 읽는 `uhd-kanban` 스킬(`SKILL.md` 와 실행 스크립트 `scripts/uk.mjs`)을 설치 · 갱신 · 제거한다. 기본 경로는 `~/.agents/skills/uhd-kanban` 이다. 이 명령이 쓰지 않은 파일은 덮어쓰거나 지우지 않는다 |

종료 코드는 `0` 성공 · `1` 규칙 위반이나 실행 실패(내용은 stderr) · `2` 사용법 오류 · `3` 부른 디렉터리 위에 보드가 없음이다. `4` 는 `uk inbox --turn` 만 내고, 카드가 `run.status` 열을 떠나 실행기가 세션을 끝낼 때다. `5` 는 이름 없이 실행한 `uk inbox --pull` 만 내고, 이 세션이 `claude agents --json` 에 이름으로 없을 때다. 명령이 받지 않는 플래그 · 인자는 실행 전에 `2` 로 거절하고 아무것도 바꾸지 않는다. `--help` · `-h` 는 어느 명령에서나 사용법만 낸다. 전체 옵션은 [`SKILL.md`](plugins/uhd-kanban/skills/uhd-kanban/SKILL.md#명령) 에 있다.

[보드 파일 배치](#보드-파일-배치) 그림의 데모 보드에서 `locale` 을 `ko` 로 바꿔 `uk board` 를 실행한 출력:

```
1-to-do 7개
2-in-progress 3개 (세션: none 2 · resume 1)
3-in-review 2개
4-done 10개
8-cancelled 1개
k1 v1.0 release (진행 중) 7/17
소속 없음 4/6
```

수는 작업 카드만 센다. `6-open` 은 milestone 만 받는 열이라 나오지 않는다. milestone 줄의 괄호는 소속 카드의 열에서 계산한 진행 정도다. 이 보드의 k2 는 세션을 실제로 띄우지 않았으므로 판정이 `resume` 이다.

## 보드 모니터 pane

![작업 카드 24장 · milestone 2개인 데모 보드의 보드 모니터 pane. 머리 줄과 범례 아래에 행이 3개 있고 행마다 접기 기호 ▾ 가 있다. k1 행은 머리 줄 기호가 노란 점자 글자이고 끝난 수 / 전체 수가 2/9 이며, 막대는 왼쪽부터 done 칸 2개, in-review 칸 1개, in-progress 칸 3개(초록 음영 블록, 노란 점자 글자, 회색 체크 표시), to-do 칸 3개다. k2 행은 기호가 빈 원이고 제목이 흐리며 0/3 이고 to-do 칸이 3개다. 소속 없음 행은 기호가 빨간 화살표이고 4/12 이며 막대는 done 칸 4개, in-review 칸 1개, in-progress 칸 2개(빨간 화살표, 빨간 빗금), to-do 칸 5개다.](docs/images/board-monitor-demo.png)

*가상의 작업 카드 24장으로 만든 시험용 `board` 출력을 캡처했다. 세션 상태를 여러 가지 보이려고 만든 출력이고, [보드 파일 배치](#보드-파일-배치) 의 데모 보드와는 다른 보드다.*

pane 은 `uk board --json` 이 보드를 찾으면 열린다. 세션 디렉터리 위의 보드가 먼저이고, 없으면 이 세션을 메인 세션으로 등록한 보드, 그다음 이 세션을 띄운 디렉터리 위의 보드다(「하위 디렉터리나 프로젝트 밖에서 부르면 어느 보드를 쓰는가?」, `plugins/uhd-kanban/skills/uhd-kanban/lib/root.mjs` 의 `findCallerRootOrNull`). 닫힌 pane 은 `/kanban-board` 로 다시 연다. `/kanban-board k785` 처럼 카드 번호를 주면 pane 을 연 뒤 그 카드를 고른다. 맨 위 줄은 시각 · 작업 카드 수 · 열린 milestone 수 · 갱신 주기이고, 그 아래는 카드 번호 입력 칸, 그 아래는 열의 색과 세션 상태의 범례다. 입력 칸에 `k785` · `785` 를 넣으면 그 카드를 고른다(pane 에 키보드를 옮기는 키는 ctrl+x tab). 고른 카드는 막대의 그 칸이 `◆` 로 바뀌고(접은 행이면 머리 줄 끝에 `◆ k<id>`) 아래에 상세가 열린다. 번호 형식이 아닌 글, 막대 머리 줄의 milestone 번호(고르지 않는다), 찾는 범위(작업 카드와 막대 머리 줄의 milestone) 밖의 번호, 막대에 칸이 없는 아카이브 카드는 입력 칸 아래 한 줄에 알리고, 빈 글은 선택을 지운다. 그 아래에 열린 milestone 마다 행 하나(swimlane: 소속으로 묶은 가로 행)가 있고, `collection` 이 빈 카드는 마지막 `소속 없음` 행에 든다. 행의 차례는 시작한 milestone(`진행 중` · `모두 끝남`) → `시작 전` milestone → `소속 없음` 이고, 같은 진행 정도 안에서는 `6-open` 안의 차례다.

| 행의 부분 | 보이는 것 |
|---|---|
| 머리 줄 기호 | `진행 중` 은 `●`, `시작 전` 은 `○`, `모두 끝남` 은 `✓`. 소속 카드의 세션 상태가 `restart` · `unknown` · `pending` · `live` · `resume` 중 하나이면 이 차례로 앞선 상태의 글자로 바뀐다 |
| 접기 기호 | `▾` 는 막대를 펼친 행, `▸` 는 접은 행이다 |
| 제목 | `k<id>` 와 milestone 제목. `시작 전` 행과 `소속 없음` 행은 흐리게 그린다. 작업 카드의 제목은 보이지 않는다 |
| 오른쪽 수 | 끝난 카드 수 / 소속 카드 수. 아카이브한 카드를 포함해 센다. 끝난 카드는 `dependencies.resolved` 와 `dependencies.abandoned` 의 열에 있는 카드다. 그 뒤의 `약 n일` 은 예상 일수다([그래프 줄](#그래프-줄)) |
| 막대 | 소속 작업 카드 하나가 한 칸이고 pane 폭에서 줄을 바꾼다. 칸의 색은 카드의 열이고, 왼쪽부터 끝난 열(`done` · `cancelled`) → `in-review` → `in-progress` → `to-do` 차례다. `in-progress` 안에서는 세션이 끝난 카드 → 세션이 live 인 카드 → 나머지 카드 차례라서, 막대가 `to-do` 에서 `done` 까지 진행 차례로 이어진다 |

- milestone 의 소속은 작업 카드의 `collection` 이다. 여러 milestone 에 속한 카드는 행마다 칸이 있다.
- `done` 으로 옮긴 milestone 은 행을 그리지 않는다. 그 milestone 에만 속한 카드는 어느 행에도 들지 않고 맨 위 범례의 열별 카드 수에는 남는다. 그래서 끝나지 않은 소속 카드가 있는 milestone 은 `uk move` 가 닫지 않고, `uk new --collection` · `uk set --add-collection` 은 열린 milestone 만 받는다. 0.47.0 까지 닫은 milestone 에만 속한 끝나지 않은 카드는 `uk check` 가 알린다.
- 머리 줄의 `▾ k<id>` 를 클릭하면 그 행의 막대를 접고, 다시 클릭하면 편다. 키보드로는 `ctrl+x tab` 으로 pane 에 포커스를 옮긴 뒤 `Tab` 으로 고르고 `Enter` 로 누른다. 접어도 머리 줄 기호의 애니메이션과 오른쪽 수는 그대로다. 접은 행의 목록은 세션 디렉터리마다 저장되어 세션을 다시 시작해도 유지된다.
- 막대 칸에 포인터를 올리면 그 카드의 hover 툴팁(제목 전문 · 마지막 `progress` 첫 줄 · 시각)이 나온다. 포인터를 툴팁으로 옮겨 `상세` 를 누르면 pane 맨 아래에 그 카드의 상세가 나오고, 다시 누르면 닫힌다. 상세는 [세션 흐름 pane](#세션-흐름-pane) 의 노드 상세와 같다. 툴팁 · 상세의 값은 `uk flow --json` 이 내므로, 보드 모니터가 열려 있으면 그 명령도 같은 주기로 실행한다(2026-11-27 poieve 보드에서 4.9초 · 2.0 MB).
- 칸을 바로 누르게 하지 않은 이유: `Raster` 는 칸마다 누르는 것을 받지 않으므로 막대를 칸마다 `Button` 으로 그려야 한다. 그렇게 그린 판은 `live` · `pending` · `restart` 카드가 움직이는 동안 250 ms 마다 pane 전체를 다시 그렸고, 같은 세션에서 번갈아 잰 `claude` 프로세스 CPU 가 7.55–9.85% 로 지금 방식(2.70–3.35%)의 2.3–3.6배였다(2026-11-27, Claude Code 2.1.332, tmux 120×60, 카드 30장, 20초씩 3회).
- 열린 milestone 의 소속 카드가 모두 끝나면 `uk check` 가 stderr 로 알리고 옮기지 않는다. 목표를 마쳤는지는 메인 세션이 정한다.

| in-progress 칸 | 범례 | 세션 상태 | 다시 그리는 간격 |
|---|---|---|---|
| 초록 `░▒▓█▓▒`. 카드마다 한 글자씩 어긋난다 | `돈다` | `live`: 실행 중이다 | 250 ms |
| 노랑 `⠋⠙⠸⠴⠦⠇` | `다시 뜨는 중` | `pending`: 데몬이 세션을 다시 띄우는 중이다 | 250 ms |
| 빨강 `↻`. 글자색과 배경색이 프레임마다 바뀐다 | `재시작 대기` | `restart`: 다시 뜬 세션이 idle 이고 대화 기록의 마지막 줄이 user 줄이거나 결과 없는 도구 호출이다. `uk recover` 가 stop 한 뒤 이어 간다 | 250 ms |
| 빨강 `▨` | `이어 가기 대기` | `resume`: 세션이 멈췄다(재부팅 뒤의 `state failed` 포함). `uk recover` 로 이어 간다 | - |
| 회색 `✓` | `끝남` | `done`: 끝났다. 프로세스 없이 `state blocked`(사람의 확인을 기다리며 턴을 끝냈다)인 세션도 여기다 | - |
| 노랑 `?` | `모르는 state` | `unknown`: 프로세스가 없고 uhd-kanban 이 모르는 `state` 이거나, 다른 컴퓨터에서 띄운 세션이라 도는지 확인하지 못한다. `uk recover` 가 그 값을 출력하고 이어 가지 않는다. `run.max_parallel` 자리는 차지한다 | - |
| 열의 색 `▒` | `세션 없음` | `none`: 카드에 세션이 없다 | - |

갱신 주기는 `config.json` 의 `monitor.interval_seconds` 다(10 이상의 정수, 기본 60). 0.8.0 에서 `monitor.cell` 키를 없앴다. 기존 `config.json` 에 남아 있으면 오류 없이 무시한다.

pane 높이에 들어가지 않는 행은 스크롤한다. `uk board` 는 소속을 읽으려고 아카이브까지 모든 카드 파일을 연다. 카드 파일 1,372개인 보드에서 `uk board --json` 은 5회 실행에 회당 1.00–1.46초 걸렸다(0.10.0, SMB 공유 위의 저장소).

![Claude Code 안의 uhd-kanban 보드 모니터 pane. 머리 줄에 카드 552개 · milestone 6개 · 60초마다가 있고, 그 아래 카드 번호 입력 칸과 범례가 있다. 범례의 열별 카드 수는 to-do 211 · in-progress 2 · in-review 0 · done 291 · cancelled 48 이다. 범례 아래 그래프 4줄이 있다. 처리량 줄은 sparkline 뒤에 오늘 29 · 7일 43, 유입 줄은 오늘 0 · 7일 0 · 순증 -43, 활동 줄은 1시간 0 · 마지막 22일 전, 넷째 줄은 in-progress 마지막 활동: k844 23일 · k1538 22일 이다. 행은 차례대로 k594 목표 1 782/796 · 약 7일, k1278 목표 2 141/168 · 약 38일, k1279 목표 3 29/140 · 7일 처리 0, k7 목표 4 130/186 · 약 40일, k8 목표 5 1/2 · 7일 처리 0, k6 목표 6 2/3 · 7일 처리 0, 소속 없음 1/1 이다. milestone 행 6개는 모두 진행 중이라 머리 줄 기호가 ● 이고, k594 만 소속 카드의 세션 상태가 이어 가기 대기라 빨간 빗금 글자다. k594 의 막대는 다섯 줄이고 왼쪽부터 done 칸 · cancelled 칸 · in-progress 칸 2개(회색 체크 표시, 빨간 빗금) · to-do 칸 차례다. 소속 없음 행은 소속 카드가 아카이브한 카드 하나뿐이라 막대가 없다.](docs/images/board-monitor-real-board.png)

*실제 프로젝트 보드(작업 카드 552장, 소속 카드는 아카이브 포함 수)의 사본을 0.48.0 의 `uk migrate` 로 바꾼 뒤, tmux 안에서 띄운 Claude Code 의 pane 을 캡처했다(2026-12-21). milestone 제목은 가상의 값으로 바꿨다.*

### 그래프 줄

범례 아래, 행 위에 그래프 4줄이 있다. sparkline(글자 한 칸에 값 하나를 `▁▂▃▄▅▆▇█` 높이로 그린 작은 그래프)은 왼쪽이 오래된 값이고, pane 폭에서 이름과 요약을 뺀 칸 수만큼 최근 값부터 그린다. 값이 0 인 칸은 흐린 `▁` 다. 처리량과 유입은 같은 높이 기준을 쓴다.

| 줄 | 한 칸 | 세는 것 | 오른쪽 요약 |
|---|---|---|---|
| `처리량` | 하루(이 Mac 의 시간대) | `completed_at` 이 그날인 작업 카드. `completed_at` 은 `archive.columns` 가운데 `dependencies.resolved` 인 열(`done`)에 들어갈 때만 적히므로 `cancelled` 로 끝난 카드는 세지 않는다 | 오늘 수 · 최근 7일 합 |
| `유입` | 하루 | `created_at` 이 그날인 작업 카드 | 오늘 수 · 최근 7일 합 · 순증(7일 유입 합 - 7일 처리 합) |
| `활동` | 1시간(최근 24시간) | 보드 열에 있는 작업 카드의 `progress` · `result` · `done-evidence` 코멘트 | 최근 1시간 수 · 마지막 활동 코멘트 뒤로 지난 시간 |
| `in-progress 마지막 활동` | 카드 하나 | `run.status` 열의 카드마다 활동 코멘트와 `session_started_at` 중 늦은 시각 뒤로 지난 시간. 오래된 카드부터 적는다 | - |

milestone 머리 줄의 `약 n일` 은 남은 소속 카드 수 × 7 ÷ 최근 7일에 `completed_at` 이 적힌 소속 카드 수를 올림한 값이다. 그 7일에 끝난 소속 카드가 없으면 `7일 처리 0` 을 적는다. 남은 수는 끝난 열 전부로 세고 속도는 `completed_at` 만 세므로, `cancelled` 로 끝나는 카드가 많은 milestone 은 실제보다 길게 나온다. 앞으로 더해질 카드는 계산에 들어가지 않는다.

값은 `uk board --json` 의 `metrics` 와 행마다의 `recent_finished` 이고 세는 규칙은 `lib/metrics.mjs`, 글자로 바꾸는 규칙은 `hooks/charts.ts` 가 갖는다.

### 재배치

![카드가 바뀌는 동안의 데모 보드. k1 행에서 to-do 칸 하나가 점자 글자를 거쳐 사라지고, in-progress 칸 하나가 사라진다. 남은 칸이 밀린 뒤 in-review 칸과 to-do 칸에 새 카드가 나타난다. 그동안 in-progress 칸과 소속 없음 행의 칸 애니메이션은 계속된다.](docs/images/board-monitor-transition.png)

*k1 행에서 카드 한 장 삭제 · 한 장 생성 · 한 장을 in-progress 에서 in-review 로 이동. pane 을 50 ms 마다 캡처했다.*

`uk board --json` 을 다시 읽어 카드가 생성 · 삭제 · 이동되었거나 milestone 의 열이 바뀐 것을 찾으면 새 보드를 그리기 전에 재배치를 한 번 재생한다. 프레임 간격은 100 ms 이고 재배치 하나는 최대 23프레임(2.3초)이다.

| 단계 | 프레임 수 | 그리는 것 |
|---|---|---|
| 사라짐 | 0 또는 8 | 삭제된 카드의 칸이 `▓▒░⠿⠶⠒⠂` 차례로 바뀌고 색이 회색에 가까워진 뒤 비워진다 |
| 밀림 | 0–8 | 남는 카드가 새 자리로 옮겨진다. 앞으로 밀리는 카드는 앞 카드부터, 뒤로 밀리는 카드는 뒤 카드부터 옮겨지므로 칸이 겹치지 않고 빈칸은 옛 자리와 새 자리 사이만 지난다. 옮길 카드가 8장보다 많으면 한 프레임에 여러 장이 옮겨진다 |
| 나타남 | 0 또는 7 | 새 카드의 칸이 같은 글자를 거꾸로 거친다 |

- 머리 줄의 수는 재배치가 시작될 때 새 값으로 바뀐다.
- 이동한 카드는 옛 행의 삭제와 새 행의 생성으로 재생한다. 같은 행 안에서 차례가 바뀐 카드도 같고, 막대 안의 차례를 유지하는 카드 중 가장 많은 수만 밀린다.
- milestone 의 열이 바뀌면 그 머리 줄을 8프레임 반전한다. 새 보드에 없는 행은 옛 자리에 둔 채 칸이 사라진 뒤 없앤다.
- 세션 상태만 바뀐 카드는 재배치 없이 다시 그린다.
- 세션이 시작된 뒤의 첫 읽기는 재생하지 않는다. 변경은 다음 읽기에서 찾으므로 최대 `monitor.interval_seconds` 늦다.
- 재배치 중에 온 변경은 재생하던 재배치의 마지막 상태에서 새 재배치를 시작한다.

### 애니메이션 사례

아래 이미지는 APNG(animated PNG. 프레임이 여러 장 든 PNG 파일이고 브라우저가 재생한다)이고, 열이 `to-do` · `in-progress` · `in-review` · `done` 인 가상의 보드에서 행만 담았다. 프레임은 tmux 창에서 실행한 Claude Code 세션의 pane 을 50 ms 마다 캡처했고, 시험 사본은 보드를 1초마다 다시 읽게 고쳤다. 세션 상태 사례는 한 주기를 반복한다. 나머지 사례는 첫 프레임을 1초, 마지막 프레임을 1.5초 표시한다. `animation-start` 를 뺀 나머지 재배치 사례는 `in-progress` 카드에 세션이 없어 재배치만 바뀐다.

#### `live`

`in-progress` 카드 8장. 한 주기는 250 ms 프레임 6장이다.

<img src="docs/images/animation-live.png" width="500" alt="k1 Checkout 행(7/34)과 k2 Search 행(0/5). k1 막대의 초록 칸 8개가 옅은 음영, 중간 음영, 짙은 음영, 전체 블록 글자를 차례로 거쳐 되돌아오고 카드마다 글자 한 개씩 어긋난다. k1 머리 줄 기호도 같은 글자로 바뀐다. 나머지 칸은 바뀌지 않는다.">

#### `pending`

`in-progress` 카드 8장. 한 주기는 250 ms 프레임 6장이다.

<img src="docs/images/animation-pending.png" width="500" alt="k1 Checkout 행(7/34)과 k2 Search 행(0/5). k1 막대의 노란 점자 글자 8개와 머리 줄 기호가 함께 회전한다. 나머지 칸은 바뀌지 않는다.">

#### `restart`

`in-progress` 카드 8장. 한 주기는 250 ms 프레임 2장이다.

<img src="docs/images/animation-restart.png" width="500" alt="k1 Checkout 행(7/34)과 k2 Search 행(0/5). k1 막대의 빨간 화살표 글자 8개와 머리 줄 기호가 프레임마다 글자색과 배경색을 맞바꾼다. 나머지 칸은 바뀌지 않는다.">

#### 세션 상태 6가지

`in-progress` 카드 12장, 상태마다 2장. `live` · `pending` · `restart` 는 바뀌고 `resume` · `done` · `none` 은 그대로다. 머리 줄 기호는 `restart` 다.

<img src="docs/images/animation-mixed.png" width="500" alt="k1 Checkout 행(7/38)과 k2 Search 행(0/5). k1 막대에 live, pending, restart, resume, done, none 칸이 2개씩 모두 12개 있다. live, pending, restart 칸은 바뀌고 resume, done, none 칸은 바뀌지 않는다. k1 머리 줄 기호는 빨간 화살표다.">

#### 삭제

k1 의 `to-do` 6번째 카드를 삭제했다. 전체 수가 34 에서 33 으로 바뀐다.

<img src="docs/images/animation-delete.png" width="500" alt="k1 머리 줄의 수가 7/34 에서 7/33 으로 바뀐다. to-do 칸 하나가 음영과 점자 글자를 거쳐 비워지고, 빈칸 뒤의 to-do 칸 8개가 한 칸씩 앞으로 옮겨진다.">

#### 생성

k1 의 `to-do` 6번째 자리에 카드를 생성했다. 전체 수가 34 에서 35 로 바뀐다.

<img src="docs/images/animation-create.png" width="500" alt="k1 머리 줄의 수가 7/34 에서 7/35 로 바뀐다. 마지막 to-do 칸부터 9개가 한 칸씩 뒤로 옮겨져 빈칸이 생기고, 새 카드가 점자와 음영 글자를 거쳐 나타난다.">

#### 같은 행에서 열 이동

k1 의 `to-do` 4번째 카드를 `in-progress` 의 2번째 자리로 옮겼다. 전체 수는 그대로다.

<img src="docs/images/animation-move.png" width="500" alt="k1 막대의 파란 to-do 칸 하나가 사라진다. 그 칸과 in-progress 2번째 자리 사이의 칸이 한 칸씩 뒤로 옮겨지고, 같은 카드가 in-progress 의 색으로 나타난다. 머리 줄의 수는 7/34 그대로다.">

#### 행 사이 이동

k1 의 `to-do` 4번째 카드를 k2 의 `to-do` 2번째 자리로 옮겼다. 카드의 `collection` 이 바뀐 경우다.

<img src="docs/images/animation-lane-move.png" width="500" alt="k1 머리 줄의 수가 7/34 에서 7/33 으로, k2 머리 줄의 수가 0/5 에서 0/6 으로 바뀐다. k1 막대의 to-do 칸 하나가 사라지고 뒤의 칸이 앞으로 옮겨진다. k2 막대의 뒤 칸이 뒤로 옮겨진 뒤 2번째 자리에 카드가 나타난다.">

#### 같은 열 차례 변경

k1 의 `to-do` 마지막 카드를 첫 자리로 옮겼다.

<img src="docs/images/animation-reorder.png" width="500" alt="k1 막대의 마지막 칸이 사라지고, 다른 to-do 칸 13개가 뒤로 옮겨져 첫 to-do 자리가 비고, 그 카드가 그 자리에 나타난다. 머리 줄의 수는 7/34 그대로다.">

#### 긴 막대에서 삭제

k1 의 `to-do` 카드 200장 중 3번째를 삭제했다. 카드 197장을 8프레임에 옮기므로 한 프레임에 여러 장이 옮겨진다.

<img src="docs/images/animation-long.png" width="500" alt="k1 막대가 4행이다. 머리 줄의 수가 7/220 에서 7/219 로 바뀐다. to-do 칸 하나가 사라지고 빈칸이 8프레임 동안 막대 끝쪽으로 옮겨지며 프레임마다 카드 여러 장이 앞으로 옮겨진다.">

#### milestone 시작

k2 의 첫 카드를 `in-progress` 로 옮겨 k2 의 진행 정도가 `시작 전` 에서 `진행 중` 으로 바뀐 상태다. `live` 세션이 있다.

<img src="docs/images/animation-start.png" width="500" alt="k2 머리 줄이 8프레임 반전되고 흐리던 제목이 밝아지며, 기호가 빈 원에서 초록 음영 글자로 바뀐다. k2 막대의 첫 to-do 칸이 사라지고 칸이 옮겨진 뒤 in-progress 칸으로 나타난다.">

#### milestone 완료

k2 의 소속 카드 5장이 끝났고 k2 를 `done` 으로 옮겼다. k2 행이 없어지고 `소속 없음` 행의 수는 3/11 그대로다.

<img src="docs/images/animation-finish.png" width="500" alt="k1 Checkout, k2 Search(5/5), 소속 없음(3/11) 행이 있다. k2 의 done 칸 5개가 사라진 뒤 k2 행이 없어진다. 소속 없음 행의 칸과 수 3/11 은 그대로다.">

#### 행 접기

`▾ k1` 을 클릭해 k1 행을 접고, 약 2초 뒤 `▸ k1` 을 클릭해 폈다. 머리 줄의 수는 그대로다.

<img src="docs/images/animation-collapse.png" width="500" alt="k1 Checkout 행(7/34)과 k2 Search 행(0/5). k1 머리 줄의 접기 기호가 ▾ 에서 ▸ 로 바뀌고 k1 막대가 없어져 k2 행이 그 자리로 옮겨진다. 다음 프레임에서 기호가 ▾ 로 돌아오고 막대가 다시 나타난다. 머리 줄의 수는 바뀌지 않는다.">

### 애니메이션 재생 조건

`Raster` 는 칸 격자를 그리고 render 훅을 실행하지 않고 다시 그리는(`$.ui.blit`) Claude Code 요소다. 터미널 surface 에만 있다. 행마다 머리 줄 기호와 막대가 각각 `Raster` 이고, 프레임에서 바뀐 `Raster` 만 다시 그린다. 접은 행에는 머리 줄 기호의 `Raster` 만 있다.

| 상황 | 그리는 요소 | 타이머 |
|---|---|---|
| 터미널, pane 이 512열 이하이고 막대가 256행 이하 | `Raster` | 재배치 중 100 ms, `live` · `pending` · `restart` 카드가 있으면 250 ms, 그 밖에는 없다 |
| 터미널, pane 이 512열을 넘거나 막대가 256행을 넘는다 | `Text`. 첫 프레임으로 고정한다 | 없다 |
| 데스크톱 · VS Code · 모바일 surface | `Text`. 첫 프레임으로 고정한다 | 없다 |
| pane 이 다른 탭 뒤에 있다 | 다시 그리지 않는다 | 1초마다 다시 표시되었는지 확인한다 |
| pane 을 닫았다 | - | 없다 |

데스크톱 · VS Code · 모바일 행은 그 앱에서 확인하지 않았다. 색은 고정 RGB 값이므로 light 테마에서도 칸의 어두운 배경색은 그대로다.

아래 값은 Mac Studio(`Mac17,14`)에서 Claude Code 2.1.312 를 200×50 tmux 창으로 실행해 작업 카드 557장 · 행 9개인 보드의 `uk board --json` 출력으로 쟀다. CPU 는 `ps -o cputime=` 의 증가량을 잰 시간으로 나눈 값이고, 출력량은 `tmux pipe-pane` 이 받은 바이트 수다. 터미널 앱 자체의 CPU 는 포함되지 않는다.

| 상태 | 잰 시간 | `claude` 프로세스 CPU | 터미널로 보낸 출력량 |
|---|---|---|---|
| 타이머 꺼짐 | 30초 | 0.50% | 10 B/s |
| 250 ms 간격(`live` 카드 3장) | 30초 2회 | 2.10%, 2.20% | 852 B/s, 854 B/s |
| 재배치를 쉬지 않고 재생. 시험용 `board` 출력이 1초마다 카드 차례를 바꾸고 갱신 주기를 1초로 낮췄다(`config.json` 의 하한은 10초다) | 30초 | 5.50% | 1672 B/s |

세션 두 개를 나란히 15분 동안 실행했을 때, 250 ms 간격으로 다시 그린 세션은 CPU 2.05% 를 썼고 RSS(프로세스 상주 메모리)가 438 MB 에서 486 MB 로 늘었다. 타이머가 꺼진 세션은 CPU 0.43% 를 썼고 RSS 가 426 MB 에서 449 MB 로 늘었다. 15분보다 긴 실행은 재지 않았다.

## 세션 흐름 pane

보드 모니터와 따로 여는 두 번째 pane 이다. milestone 묶음 하나의 카드를 `depends_on` 에 따라 노드와 선으로 그리고, 카드 세션의 상태와 세션 사이의 메시지를 함께 보인다. `/kanban-flow` 로 연다. 세션이 시작될 때 저절로 열리지는 않는다. 값은 `uk flow --json` 이 내고, pane 이 열려 있을 때만 `monitor.interval_seconds` 마다 다시 읽는다.

| 줄 | 그리는 것 |
|---|---|
| 머리 줄 | 갱신 시각 · 메인 세션 이름 · 도는 카드 세션 수 / `run.max_parallel`, 고른 묶음의 진행 정도 · 첫 세션 시작부터 지난 날수 · 끝난 수 / 전체 수. 묶음을 고르지 않았으면 처음 `진행 중` 묶음을 고른다. `depends_on` 에 순환이 있으면 `순환 k1 → k6 → k1` 줄이 더 나온다 |
| 조작 줄 | `‹` · `›` 묶음 고르기, `↓` · `→` 세로 · 가로 배치, `−` · `+` 1줄 노드 · 3줄 노드. 고른 Button 은 반전한다 |
| 노드와 선 | 카드 하나가 노드 하나다. 테두리 색은 열의 색이고 상태 기호는 보드 모니터와 같다. 3줄 노드가 pane 폭을 넘으면 1줄 노드로, 1줄 노드로도 넘는 묶음은 `k1 → k2, k3` 꼴의 목록 줄로 그린다 |
| 노드 상세 | 노드를 누르면 나온다. 열 · 세션 판정 · 커밋 수, 시작 · 마지막 활동 시각, 앞 카드(`depends_on`) · 뒤 카드, 마지막 `result`(없으면 `progress`) 코멘트의 모든 줄, 대화 기록 경로. 줄을 자르지 않고 pane 폭에서 줄을 바꾼다. 코멘트 본문은 `uk flow` 가 1000자에서 자른 값이다. `열기` 는 카드 파일을 운영체제의 기본 앱으로, `위치 보기` 는 파일 관리자에서 그 파일을 고른 채 연다. macOS 는 `open` · `open -R`, Windows 는 `explorer.exe <경로>` · `explorer.exe /select,<경로>`(셸을 거치지 않는다), WSL 은 `wslpath -w` 로 바꾼 경로에 `explorer.exe`, Linux 는 `xdg-open` 과 freedesktop `FileManager1.ShowItems`(받지 않는 파일 관리자면 `xdg-open` 으로 폴더만 연다)다. 실패하면 그 명령의 stderr 가 상세 아래에 나온다. hosted 서버에서 도는 세션에서는 열지 않는다. 2026-11-27 macOS 만 확인했고 Windows · WSL · Linux 는 실행해 보지 않았다 세션 판정이 `resume` · `restart` 이면 `uk recover k<id>` Button 이 있고, 누르면 그 명령의 종료 코드와 출력 마지막 줄이 아래에 나온다 |
| 최근 메시지 | 고른 노드가 없을 때 나온다. 카드 코멘트와 세션 사이 메시지를 시각 차례로 합친 최근 10개 |
| hover 툴팁 | 노드 위에 포인터를 두면 카드 제목 전문 · 마지막 `progress` 첫 줄 · 시각이 나온다 |

고른 묶음 · 배치 방향 · 노드 크기 · 고른 카드는 보드마다 저장되어 `/reload-plugins` 뒤에도 남는다.

세션 사이 메시지는 보낸 쪽이 적는다. 이 플러그인이 켜진 세션에서 모델이 SendMessage 도구로 보낸 메시지가 전달되면, `session.send` 훅이 `uk message-log` 로 `.uhd-kanban/message-log/<보낸 session id>.jsonl` 에 `{ at, to, text }` 한 줄을 더한다. 전달되지 않은 메시지와 모델이 보내지 않은 메시지(`origin.kind` 가 `model` 이 아닌 것)는 적지 않는다. 받는 세션의 `session.receive` 에는 보낸 세션의 id 가 없어서(2026-11-20, Claude Code 2.1.329) 받는 쪽에서는 적지 않는다. `uk flow` 가 읽을 때 session id 를 세션 이름(`k<id>` · 메인 세션 이름 · `claude agents --json` 의 `name`)으로 바꾼다.

### pane-grid 칸에 두기

[pane-grid](https://github.com/hwanyong/pane-grid) 0.6.0 이상이 있으면 두 pane 을 다른 칸에 따로 둘 수 있다.

| pane | member id | 칸에 두는 명령 |
|---|---|---|
| 보드 모니터 | `uhd-kanban` | `/grid place uhd-kanban <칸>` |
| 세션 흐름 | `uhd-kanban.flow` | `/grid place uhd-kanban.flow <칸>` |

칸에 두면 그 pane 의 자기 pane 은 닫힌다. 빈 칸의 고르기 목록에도 두 member id 가 따로 나온다. 세션 흐름 칸은 `hovers:` 를 선언하므로, 다른 칸이 활성이어도 그 칸의 노드 위에서 툴팁이 나온다. 그동안 그 칸의 제목 줄만 칸을 활성으로 바꾸는 영역으로 남는다.

설계와 확인 기록은 [`docs/session-flow-view.md`](docs/session-flow-view.md) 에 있다.

## 필요한 것

- Claude Code 2.1.312 이상(hooks 모듈 API 를 이 판에서 확인했다)
- `PATH` 에 있는 Node.js 21 이상(`Object.groupBy`)
- `service:` 태그 카드를 띄울 때만: 그 실행기. agy · codex 는 peer-bridge 0.9.0 이상(`pbridge card` 가 있는 `pbridge`, codex 프로필에 `profile` 을 적은 보드는 0.11.0 이상)과 그 서비스의 CLI, claude-peer 는 `claude-peer card` 가 있는 `claude-peer`(claude-peer 0.2.1 이상. npm 에 올라간 판 중 `card` 명령이 처음 든 것이 0.2.1 이다)
- route 카드(`service:@<route>`)를 띄울 때만: `PATH` 에 있는 peer-bridge 0.11.0 이상의 `pbridge`(`pbridge doctor` 가 `schema_version` 1 을 내는 판). 서비스 카드의 요구 판은 위 줄과 같다
- 메인을 peer-bridge 피어로 등록할 때만(`uk main --set <handle> --peer-bridge`): 카드 세션과 메인 세션이 쓰는 `PATH` 에 있는 `pbridge`(peer-bridge 0.9.0 으로 확인했다)
- 그 밖에 설치할 것은 없다. Docker · 데이터베이스 · npm 패키지를 쓰지 않는다. `git` 은 프로젝트가 git 저장소일 때만 쓴다(git 이 추적하는 카드를 옮기면 git 색인에도 그 이동을 적는다).
- macOS 에서 개발했다. Windows 는 2026-12-17 에 Windows 11 ARM64(Node.js 26.10.0 · Git for Windows 2.56.1 · peer-bridge 0.11.6)에서 Claude Code 대신 npm 으로 설치한 시험용 `claude` 명령으로 확인했다. 확인한 것은 `uk` 명령 21가지(`recover` · `migrate` 는 `--dry-run` 만), 한 보드와 서로 다른 보드 여덟 개에서 동시에 실행한 `uk comment` 여덟 개, Claude Code 카드의 `uk run`, route 카드의 `uk run --dry-run` 이다. Windows 에서 확인하지 않은 것: 보드 모니터 mod 와 세션 흐름 pane, 실제 `claude --bg` 세션, 서비스 카드(agy · codex · claude-peer), x64 Windows. Linux 는 확인하지 않았다.
- Windows 에서 npm 으로 설치한 `claude` · `pbridge` · `claude-peer` 는 `<이름>.cmd` 파일이다. uk 는 그 `.cmd` 의 마지막 줄에 적힌 스크립트를 읽어 `cmd.exe` 를 거치지 않고 Node.js 로 실행하므로, 카드 본문의 `& | < > % ^` 가 그대로 프로그램에 전달된다(`lib/spawn-target.mjs`). npm 이 만들지 않은 `.cmd` · `.bat` 는 실행하지 않는다.

## 사용 주의사항

- **카드 제목에 제어 문자가 있으면 보드를 바꾸는 명령이 멈춘다.** 어느 카드든 `title` 에 제어 문자가 있으면 `uk check` 가 위반으로 알리고, 보드를 바꾸는 명령은 실행을 거절한다. 위반이 그 카드의 것뿐이면 `uk set <id> --title <새 제목>` 으로 고친다. 다른 카드에도 위반이 있으면 그 카드의 frontmatter 에서 `title` 을 직접 고치고 `uk check` 를 다시 실행한다. 파일 이름의 제목 부분은 `title` 과 같아야 한다.
- **그런 제목을 실제 pane 화면으로는 시험하지 않았다.** 값 규칙에 걸린 `title` 은 uk 가 읽을 때 빼므로 `uk board --json` · `uk flow --json` 의 그 카드 제목은 null 이고, pane 은 제목 자리를 비워 그린다. 시험한 것은 JSON 출력까지다.
- **`.uhd-kanban/main.json` 은 이 Mac 의 세션 이름이다.** uk 가 `.uhd-kanban/.gitignore` 를 만들어 `main.json` · `lock/` · `lock.new-*` · `lock.old-*` · `lock.break-*` · `outbox/` · `message-log/` · `delivered.json` · `delivered.json.*.tmp` · `delivered/` · `turns/` 를 추적에서 뺀다(프로젝트의 `.gitignore` 는 고치지 않는다). 그 파일이 없거나 내용이 다르면 다음 uk 실행이 다시 쓴다. 다른 컴퓨터에서 받은 `main.json` 은 그 컴퓨터에 없는 세션을 가리키므로 추적하지 않는다. 0.39.0 까지 쓰던 `outbox/` 에 남은 파일은 0.40.0 의 uk 가 읽지 않는다.
- **처리되지 않은 예외는 거르지 않는다.** 명령이 stdout · stderr 로 쓰는 출력에서는 제어 문자를 뺀다. 명령이 처리되지 않은 예외로 끝나면 Node.js 가 그 필터를 거치지 않고 오류를 stderr 로 내므로, 오류 메시지의 제어 문자가 그대로 나간다.

## 자주 묻는 질문

### uhd-kanban 은 무엇인가?

칸반 보드를 프로젝트 안의 마크다운 파일로 저장하고, Claude Code 메인 세션이 카드마다 백그라운드 세션을 하나씩 띄워 맡기게 하는 Claude Code 플러그인이다. 스킬 두 개(`uhd-kanban` · `delegate`)와 보드 모니터 pane 을 그리는 hooks 모듈이 들어 있다.

### Docker · 서버 · 데이터베이스 · 계정이 필요한가?

필요하지 않다. 보드는 `kanban/` 디렉터리와 `.uhd-kanban/` 설정이고, 명령은 그 파일을 읽고 쓰는 Node.js 스크립트다. Node.js 내장 모듈만 import 하므로 `npm install` 도 컨테이너도 없다.

### 호스팅 이슈 트래커와 무엇이 다른가?

보드가 저장소 안에 있으므로 카드가 코드와 함께 버전 관리되고, Claude 세션이 파일 명령으로 카드를 읽고 쓴다. 호스팅 트래커는 카드를 저장소 밖에 두고 API 와 계정이 있어야 한다.

### 카드 세션은 동시에 몇 개까지 도는가?

기본 3개다. `.uhd-kanban/config.json` 의 `run.max_parallel` 에 다른 양의 정수를 적거나, 제한을 없애려면 `-1` 을 적는다. 상한에 차면 `uk run` 이 카드를 띄우지 않고 종료 코드 1 로 끝난다.

### 카드 세션에 환경 변수를 넣을 수 있는가?

`.uhd-kanban/config.json` 의 `run.env` 에 이름 → 문자열 값 객체를 적는다(예: `"env": { "MY_TOOL_MODE": "off" }`). `uk run` 과 `uk recover` 가 띄우는 카드 세션의 Bash 도구와 훅에 그 값이 들어간다. `uk run` 을 실행한 셸의 환경 변수는 카드 세션에 전달되지 않는다.

### 로컬 LLM 이나 다른 gateway 로 카드 세션을 띄울 수 있는가?

메인 세션을 띄운 Claude Code settings 파일의 경로를 `.uhd-kanban/config.json` 의 `run.settings`(보드의 모든 카드) 나 `.uhd-kanban/profiles.json` 의 `models.<프로필>.settings`(그 `model:` 태그를 단 카드)에 적는다(예: `"settings": "~/.claude/profiles/strata.json"`). `uk run` 과 `uk recover` 가 그 파일의 내용에 `run.env` 를 덮어 `claude --settings` 로 넘긴다. 그 JSON 에는 `worktree.baseRef` 가 늘 들어가고 기본값은 `head` 다. 카드 세션의 worktree 가 원격 기본 브랜치가 아니라 로컬 HEAD 에서 시작한다. 메인 세션의 셸에 `ANTHROPIC_BASE_URL` 같은 gateway 변수가 있는데 카드 세션이 읽을 settings 에 gateway 가 없으면 `uk run` 이 띄우지 않고 종료 코드 1 로 끝난다. 그대로 띄우면 Claude Code 가 「No LLM gateway」로 세션을 끝낸다.

### 카드를 직접 고쳐도 되는가?

카드 본문(`## Comments` 앞)은 직접 고치고 `uk check` 를 실행한다. frontmatter · 파일 이름 · 열은 `uk new` · `uk set` · `uk move` · `uk order` 로 바꾸고, 코멘트는 `uk comment` 로 남긴다.

### 열이나 type 을 더할 수 있는가?

있다. `.uhd-kanban/config.json` 의 `columns` 에 줄을 더해 기본 열 사이에 열을 넣거나, 새 type 과 그 type 만 지나는 열을 만든다. 방법과 할 수 없는 것은 [열 · type 추가하기](#열--type-추가하기) 에 있다.

### 카드 세션이 멈추면 어떻게 되는가?

`uk board` 와 pane 이 멈춤으로 표시한다. `uk recover` 가 `claude --bg --resume` 으로 이어 가고, 새 session id 를 카드에 적고, `assign` 코멘트를 남긴다. Mac 을 재부팅해 세션이 `state failed` 로 남은 카드도 같다. 세션이 worktree 에서 일했으면 그 worktree 에서 이어 간다. 검토에서 돌아온 카드는 `uk recover --force k<id>` 로 이어 간다.

### 세션이 끝났는데 카드가 왜 `done` 으로 옮겨지지 않는가?

pane 의 `끝남` 은 세션 상태이고 `done` 은 카드의 열이다. 도구는 세션이 끝났다는 이유로 카드를 옮기지 않는다. 카드 세션은 `run.finish` 의 열(기본값은 task · bug · decision 모두 `in-review`)로 카드를 옮기고 끝난다. 옮기지 않고 끝났으면 메인 세션이 결과 코멘트를 보고 정한다. 작업이 남았으면 `uk recover --force k<id>` 로 이어 가고, 다른 카드가 끝나야 할 수 있는 작업이면 `uk set --add-depends` 로 `depends_on` 을 적고 `to-do` 로 돌린다.

### 메인 세션을 새 세션으로 바꾸면 카드 세션의 보고는 어디로 가는가?

새 세션에서 `uk main --set` 을 실행한 뒤로는 새 세션이 가져간다. 카드 프롬프트와 코멘트에는 역할 이름 `main` 이 적히고, 메인 세션은 받는 이름 `main` 으로 코멘트를 가져가므로 전달 기록(`.uhd-kanban/delivered.json` 의 `main`)도 새 세션이 이어 쓴다. 옛 세션이 이미 받은 코멘트는 새 세션에 다시 오지 않는다. 0.8.1 까지 띄운 카드 세션은 프롬프트에 그때의 세션 이름이 적혀 있어 옛 이름 앞으로 보고한다.

### git worktree 에서도 쓸 수 있는가?

쓸 수 있다. git worktree 안에서 명령을 부르면 주 worktree 의 보드를 쓰므로 카드 id 와 순서 번호가 한 벌로 유지된다.

### 하위 디렉터리나 프로젝트 밖에서 부르면 어느 보드를 쓰는가?

`uk` 는 cwd 에서 상위 디렉터리로 올라가며 `.uhd-kanban/config.json` 이 있는 첫 디렉터리를 쓴다. 그래서 프로젝트의 하위 디렉터리에서 불러도 같은 보드를 쓴다. cwd 위에 보드가 없으면 `uk` 를 부른 Claude Code 세션(`CLAUDE_CODE_SESSION_ID`)으로 두 가지를 차례로 찾는다.

1. 그 세션을 메인 세션으로 등록한 보드(`.uhd-kanban/main.json` 의 `session`). 메인 세션이 `/cd` 로 보드 밖의 디렉터리로 옮겨도 자기 보드를 쓴다. 이 Mac 에서 쓴 보드의 루트 목록은 `~/.claude/uhd-kanban/boards.json`(`CLAUDE_CONFIG_DIR` 이 있으면 그 아래)에 있고, 보드에서 명령을 실행할 때마다 채운다.
2. 그 세션을 띄운 디렉터리(`claude agents --json` 의 `cwd`) 위의 보드. 세션이 Bash 에서 `$CLAUDE_JOB_DIR/tmp` 로 `cd` 한 뒤 `uk` 를 불러도 그 세션의 보드를 쓴다.

둘 다 없으면 종료 코드 3 으로 끝난다. 예: 여러 프로젝트를 담은 디렉터리에서 띄웠고 어느 보드의 메인 세션도 아닌 세션. 보드 모니터 pane 은 같은 순서로 찾고, 찾지 못하면 그 사실을 칸에 적고 다음 turn 에 다시 찾는다.

보드는 겹치지 않게 만든다. `uk init` 은 다른 보드 안, 바로 아래 디렉터리에 보드가 있는 디렉터리, 홈 디렉터리에서 거절한다. 이미 겹친 보드는 `uk check` 가 stderr 에 알린다.

### 직접 하라고 하면 메인 세션이 파일을 고칠 수 있는가?

고칠 수 있다. 편집 확인 훅은 거절하지 않고 확인 창을 띄운다. 그 요청에서 확인 창을 허용하면 된다.

## 출처

[mattjoyce/kanban-skill](https://github.com/mattjoyce/kanban-skill)(커밋 b86a6ec, Apache-2.0)을 참고해 Node.js ESM 으로 새로 작성했다.

## 라이선스

[MIT](plugins/uhd-kanban/LICENSE)
