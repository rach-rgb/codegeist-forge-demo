// 기존 테스트는 한국어 문구를 확인하므로 withLocale 밖의 기본 언어를 한국어로 둡니다.
// (실제 앱은 요청한 사람의 로케일, 모르면 영어)
require('../src/i18n').setFallbackLocale('ko');
