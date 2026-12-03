import Resolver from '@forge/resolver';
import { analyzeLog, createTicket, getIssueAnalysis, getSamples } from './handlers';

const resolver = new Resolver();

resolver.define('getSamples', getSamples);
resolver.define('analyzeLog', analyzeLog);
resolver.define('createTicket', createTicket);
resolver.define('getIssueAnalysis', getIssueAnalysis);

export const handler = resolver.getDefinitions();
