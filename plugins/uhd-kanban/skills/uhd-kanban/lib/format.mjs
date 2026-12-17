// 보드 형식의 판. config.json 의 format 이고, 없으면 LEGACY_FORMAT 이다(이 키보다 먼저 만든 보드).
// 형식 2(0.24.0)는 프로필 표에 services 를 더했고, 0.23.1 까지의 uk 가 그 보드에서 명시적으로 실패하게 하려고 표의 이름을 profiles.v2.json 으로 바꿨다.
// 형식 3(0.42.0)은 코멘트 머리 줄의 re 에 번호 목록(re=c3,c5)을 쓰고, question 코멘트의 답함을 re 로만 센다(docs/comment-delivery.md 5.4).
// 형식 4(0.43.0)는 프로필 표를 다시 profiles.json 에 둔다. 판이 바뀌어도 최신 형식이 기존 이름을 쓰고, 지난 형식(2 · 3)의 표만 판 이름 profiles.v2.json 을 갖는다
// (2026-12-17 사용자 결정, docs/card-values.md 5.4). 옛 uk 를 막는 것은 파일 이름이 아니라 config.json 의 format 이다. 0.24.0 부터의 uk 는 자기가 읽는 것보다
// 새 형식의 보드를 config.formatNewer 로 읽지 않는다. 0.23.1 까지의 uk 는 format 을 보지 않아 형식 4 보드의 profiles.json 을 읽고 service: 태그를 무시한다.
// 옛 보드를 지금 형식으로 바꾸는 것은 uk migrate 다. 형식 1 ~ 3 보드는 지금처럼 읽는다. 형식 2 까지의 보드에서는 question 의 답함을 뒤 코멘트로 추정한다(comments.mjs 의 guessedReply).
// 메시지를 내지 않는다. root.mjs 가 이 모듈을 쓰기 때문이다.

export const BOARD_FORMAT = 4
export const LEGACY_FORMAT = 1
export const boardFormat = (config) => config.format ?? LEGACY_FORMAT

// service: 태그와 프로필 표의 services 를 쓸 수 있는 형식인가. 형식 2 부터다(위 주석).
export const hasServices = (format) => format != LEGACY_FORMAT

// question 의 답함을 머리 줄의 re 로만 세고 re 를 쓸 수 있는 형식인가(위 주석).
const REPLY_FORMAT = 3
export const hasReplies = (format) => format >= REPLY_FORMAT

// 프로필 표가 지난 이름 profiles.v2.json 인 형식(위 주석, root.mjs 의 profilesFile).
const V2_PROFILES_FORMATS = [2, 3]
export const hasV2Profiles = (format) => V2_PROFILES_FORMATS.includes(format)
