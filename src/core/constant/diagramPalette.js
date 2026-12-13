import { STAGE_STATUS } from './stages';

/** 단계 그림(SVG)의 상태별 색. 문구는 STATUS_TEXT 에서 가져옵니다. */
export const STATUS_PALETTE = {
  [STAGE_STATUS.OK]: { bg: '#DCFFF1', border: '#1F845A', text: '#164B35', dash: '' },
  [STAGE_STATUS.DEGRADED]: { bg: '#FFF7D6', border: '#B65C02', text: '#5F3811', dash: '' },
  [STAGE_STATUS.FAIL]: { bg: '#FFECEB', border: '#C9372C', text: '#5D1F1A', dash: '' },
  [STAGE_STATUS.SKIPPED]: { bg: '#F1F2F4', border: '#758195', text: '#44546F', dash: '4 3' },
  [STAGE_STATUS.MISSING]: { bg: '#F7F8F9', border: '#8590A2', text: '#626F86', dash: '4 3' },
  [STAGE_STATUS.UNOBSERVED]: { bg: '#FFFFFF', border: '#B3B9C4', text: '#626F86', dash: '2 3' },
};

/** 단계 사이 화살표 색 */
export const ARROW_COLOR = '#758195';

/** 판정 게이트 흐름 그림(SVG)의 색 */
export const GATE_FLOW_PALETTE = {
  filled: { bg: '#E9F2FF', border: '#357DE8', text: '#09326C', label: '#0C66E4' },
  empty: { bg: '#F7F8F9', border: '#8590A2', text: '#44546F', label: '#44546F' },
  result: { bg: '#FFFFFF', border: '#0C66E4', text: '#09326C', label: '#0C66E4' },
  highlight: '#0C66E4',
  surface: { bg: '#FFFFFF', border: '#DCDFE4' },
};
