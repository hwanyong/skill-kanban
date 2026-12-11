// 보드 형식의 판. config.json 의 format 이고, 없으면 LEGACY_FORMAT 이다(이 키보다 먼저 만든 보드).
// 형식 2 의 프로필 표는 profiles.v2.json 이다(root.mjs 의 profilesFile). 이름을 바꾼 것은 0.23.1 까지의 uk 가 형식 2 보드에서 명시적으로 실패하게 하려는 것이다.
// 그 판들은 config.json 의 모르는 키를 검사하지 않아 format 만으로는 거부하지 않고, service: 태그를 무시한 채 claude 로 띄운다.
// profiles.json 이 없으면 그 판의 loadProject 가 project.badJson 으로 끝난다. guard 는 config.json 만 보므로(findRoot) 그 판에서도 동작한다.
// 옛 보드를 형식 2 로 바꾸는 것은 uk migrate 다. 형식 1 보드는 지금처럼 읽는다.
// 메시지를 내지 않는다. root.mjs 가 이 모듈을 쓰기 때문이다.

export const BOARD_FORMAT = 2
export const LEGACY_FORMAT = 1
export const boardFormat = (config) => config.format ?? LEGACY_FORMAT

// service: 태그와 프로필 표의 services 를 쓸 수 있는 형식인가. 0.23.1 까지의 uk 가 읽지 못하는 형식에서만 쓴다(위 주석).
export const hasServices = (format) => format != LEGACY_FORMAT
