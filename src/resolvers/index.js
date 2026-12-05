import Resolver from '@forge/resolver';
import {
  addEvidence,
  analyzeLog,
  createDemoIssue,
  createTicket,
  getDecision,
  getIssueAnalysis,
  getSamples,
  loadDemoHistory,
  loadSampleAnalysis,
  recordOutcome,
} from './handlers';

const resolver = new Resolver();

resolver.define('getSamples', getSamples);
resolver.define('analyzeLog', analyzeLog);
resolver.define('getDecision', getDecision);
resolver.define('createTicket', createTicket);
resolver.define('createDemoIssue', createDemoIssue);
resolver.define('addEvidence', addEvidence);
resolver.define('getIssueAnalysis', getIssueAnalysis);
resolver.define('loadSampleAnalysis', loadSampleAnalysis);
resolver.define('recordOutcome', recordOutcome);
resolver.define('loadDemoHistory', loadDemoHistory);

export const handler = resolver.getDefinitions();
