/** 화면이 서버 함수를 부르는 이름. 화면의 invoke 와 resolvers/index.js 의 define 이 같은 값을 씁니다. */

export const INVOKE = {
  GET_SAMPLES: 'getSamples',
  ANALYZE_LOG: 'analyzeLog',
  GET_DECISION: 'getDecision',
  CREATE_TICKET: 'createTicket',
  ADD_EVIDENCE: 'addEvidence',
  GET_ISSUE_ANALYSIS: 'getIssueAnalysis',
  LOAD_SAMPLE_ANALYSIS: 'loadSampleAnalysis',
  ANALYZE_ISSUE_LOG: 'analyzeIssueLog',
  RECORD_OUTCOME: 'recordOutcome',
  GET_KNOWN_CAUSES: 'getKnownCauses',
  CONFIRM_ROOT_CAUSE: 'confirmRootCause',
  COUNT_DEMO_TICKETS: 'countDemoTickets',
  DELETE_DEMO_TICKETS: 'deleteDemoTickets',
  LOAD_DEMO_HISTORY: 'loadDemoHistory',
  GENERATE_SCENARIO_LOG: 'generateScenarioLog',
  VALIDATE_CLAIM: 'validateClaim',
};
