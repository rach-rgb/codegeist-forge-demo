import Resolver from '@forge/resolver';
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

resolver.define('getSamples', getSamples);
resolver.define('analyzeLog', analyzeLog);
resolver.define('getDecision', getDecision);
resolver.define('createTicket', createTicket);
resolver.define('addEvidence', addEvidence);
resolver.define('getIssueAnalysis', getIssueAnalysis);
resolver.define('recordOutcome', recordOutcome);
resolver.define('loadDemoHistory', loadDemoHistory);

export const handler = resolver.getDefinitions();
