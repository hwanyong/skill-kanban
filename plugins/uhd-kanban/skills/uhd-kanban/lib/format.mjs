// 보드 형식의 판. config.json 의 format 이고, 없으면 LEGACY_FORMAT 이다(이 키보다 먼저 만든 보드).
// 형식 2 부터 프로필 표는 profiles.v2.json 이다(root.mjs 의 profilesFile). 이름을 바꾼 것은 0.23.1 까지의 uk 가 형식 2 이상 보드에서 명시적으로 실패하게 하려는 것이다.
// 그 판들은 config.json 의 모르는 키를 검사하지 않아 format 만으로는 거부하지 않고, service: 태그를 무시한 채 claude 로 띄운다.
// profiles.json 이 없으면 그 판의 loadProject 가 project.badJson 으로 끝난다. guard 는 config.json 만 보므로(findRoot) 그 판에서도 동작한다.
// 형식 3 은 코멘트 머리 줄의 re 에 번호 목록(re=c3,c5)을 쓰고, question 코멘트의 답함을 re 로만 센다(docs/comment-delivery.md 5.4).
// 0.24.0 부터 0.41.0 까지의 uk 는 config.formatNewer 로 형식 3 보드를 읽지 않는다. 그 판들은 목록인 re 가 든 머리 줄을 머리 줄로 읽지 못한다.
// 옛 보드를 지금 형식으로 바꾸는 것은 uk migrate 다. 형식 1 · 2 보드는 지금처럼 읽는다. 형식 2 까지의 보드에서는 question 의 답함을 뒤 코멘트로 추정한다(comments.mjs 의 guessedReply).
// 메시지를 내지 않는다. root.mjs 가 이 모듈을 쓰기 때문이다.

export const BOARD_FORMAT = 3
export const LEGACY_FORMAT = 1
export const boardFormat = (config) => config.format ?? LEGACY_FORMAT

// service: 태그와 프로필 표의 services 를 쓸 수 있는 형식인가. 0.23.1 까지의 uk 가 읽지 못하는 형식에서만 쓴다(위 주석).
export const hasServices = (format) => format != LEGACY_FORMAT

// question 의 답함을 머리 줄의 re 로만 세고 re 를 쓸 수 있는 형식인가(위 주석).
const REPLY_FORMAT = 3
export const hasReplies = (format) => format >= REPLY_FORMAT
