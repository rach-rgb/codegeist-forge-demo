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
  analyzeIssueLog,
  recordOutcome,
  validateClaim,
} from './handlers';
import { INVOKE } from '../core/constant/invoke';

const resolver = new Resolver();

resolver.define(INVOKE.GET_SAMPLES, getSamples);
resolver.define(INVOKE.ANALYZE_LOG, analyzeLog);
resolver.define(INVOKE.GET_DECISION, getDecision);
resolver.define(INVOKE.CREATE_TICKET, createTicket);
resolver.define(INVOKE.ADD_EVIDENCE, addEvidence);
resolver.define(INVOKE.GET_ISSUE_ANALYSIS, getIssueAnalysis);
resolver.define(INVOKE.LOAD_SAMPLE_ANALYSIS, loadSampleAnalysis);
resolver.define(INVOKE.ANALYZE_ISSUE_LOG, analyzeIssueLog);
resolver.define(INVOKE.RECORD_OUTCOME, recordOutcome);
resolver.define(INVOKE.GET_KNOWN_CAUSES, getKnownCauses);
resolver.define(INVOKE.CONFIRM_ROOT_CAUSE, confirmRootCause);
resolver.define(INVOKE.COUNT_DEMO_TICKETS, countDemoTickets);
resolver.define(INVOKE.DELETE_DEMO_TICKETS, deleteDemoTickets);
resolver.define(INVOKE.LOAD_DEMO_HISTORY, loadDemoHistory);
resolver.define(INVOKE.GENERATE_SCENARIO_LOG, generateScenarioLog);
resolver.define(INVOKE.VALIDATE_CLAIM, validateClaim);

export const handler = resolver.getDefinitions();
