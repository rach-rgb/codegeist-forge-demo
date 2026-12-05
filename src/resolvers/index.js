import Resolver from '@forge/resolver';
import {
  addEvidence,
  countDemoTickets,
  analyzeLog,
  createDemoIssue,
  createTicket,
  generateScenarioLog,
  getDecision,
  getIssueAnalysis,
  getSamples,
  getTrackedCases,
  loadDemoHistory,
  loadSampleAnalysis,
  recordOutcome,
  validateClaim,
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
resolver.define('countDemoTickets', countDemoTickets);
resolver.define('loadDemoHistory', loadDemoHistory);
resolver.define('generateScenarioLog', generateScenarioLog);
resolver.define('validateClaim', validateClaim);
resolver.define('getTrackedCases', getTrackedCases);

export const handler = resolver.getDefinitions();
