import Resolver from '@forge/resolver';
import {
  addEvidence,
  confirmRootCause,
  countDemoTickets,
  analyzeLog,
  createTicket,
  deleteDemoTickets,
  generateScenarioLog,
  getDecision,
  getIssueAnalysis,
  getKnownCauses,
  getSamples,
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
resolver.define('addEvidence', addEvidence);
resolver.define('getIssueAnalysis', getIssueAnalysis);
resolver.define('loadSampleAnalysis', loadSampleAnalysis);
resolver.define('recordOutcome', recordOutcome);
resolver.define('getKnownCauses', getKnownCauses);
resolver.define('confirmRootCause', confirmRootCause);
resolver.define('countDemoTickets', countDemoTickets);
resolver.define('deleteDemoTickets', deleteDemoTickets);
resolver.define('loadDemoHistory', loadDemoHistory);
resolver.define('generateScenarioLog', generateScenarioLog);
resolver.define('validateClaim', validateClaim);

export const handler = resolver.getDefinitions();
