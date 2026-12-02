import Resolver from '@forge/resolver';
import { getIssueSummary, getMyGraphWork, getRelatedPages } from './handlers';

const resolver = new Resolver();

resolver.define('getIssueSummary', getIssueSummary);
resolver.define('getRelatedPages', getRelatedPages);
resolver.define('getMyGraphWork', getMyGraphWork);

export const handler = resolver.getDefinitions();
