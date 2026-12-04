import Resolver from '@forge/resolver';
import { withLocale } from '../i18n';
import {
  addEvidence,
  analyzeLog,
  createTicket,
  getDecision,
  getIssueAnalysis,
  getSamples,
  loadDemoHistory,
  recordOutcome,
} from './handlers';

const resolver = new Resolver();

/**
 * 모든 리졸버를 요청한 사람의 언어로 실행합니다.
 * 화면이 보낸 payload.locale 을 먼저 쓰고, 없으면 Forge context 의 locale (모르면 영어).
 */
const localized = (fn) => (request) =>
  withLocale(request.payload?.locale ?? request.context?.locale, () => fn(request));

resolver.define('getSamples', localized(getSamples));
resolver.define('analyzeLog', localized(analyzeLog));
resolver.define('getDecision', localized(getDecision));
resolver.define('createTicket', localized(createTicket));
resolver.define('addEvidence', localized(addEvidence));
resolver.define('getIssueAnalysis', localized(getIssueAnalysis));
resolver.define('recordOutcome', localized(recordOutcome));
resolver.define('loadDemoHistory', localized(loadDemoHistory));

export const handler = resolver.getDefinitions();
