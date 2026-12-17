// 터미널은 ESC · BEL · C1(CSI 는 U+009B) 같은 제어 문자를 글자가 아니라 명령으로 해석한다. 읽은 값이 터미널 명령이 되지 않게 거른다.
// 카드 값은 값 규칙(lib/card-fields.mjs · lib/comments.mjs)이 hasControl · hasOutputControl 로 걸러 readBoard 가 뺀다. 출력하는 쪽은 다시 거르지 않는다.
// strip* 는 거르는 함수가 없는 출처(message-log · claude agents --json 의 name 등)의 값을 출력할 때 쓴다(lib/commands/flow.mjs).

const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g
const CONTROL_EXCEPT_TAB_NEWLINE = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g

export const hasControl = (text) => text.search(CONTROL) >= 0

// 여러 줄 값(코멘트 본문)에 탭 · 개행 밖의 제어 문자가 있는가.
export const hasOutputControl = (text) => text.search(CONTROL_EXCEPT_TAB_NEWLINE) >= 0

// 제목처럼 한 줄로 그리는 값. 개행과 탭도 뺀다.
export const stripControl = (text) => text.replace(CONTROL, '')

// 여러 줄 출력. 개행과 탭은 출력 형식에 쓰므로 남긴다.
export const stripOutputControl = (text) => text.replace(CONTROL_EXCEPT_TAB_NEWLINE, '')
