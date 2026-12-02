import Resolver from '@forge/resolver';
import { getIssueSummary } from './handlers';

const resolver = new Resolver();

resolver.define('getIssueSummary', getIssueSummary);

export const handler = resolver.getDefinitions();
