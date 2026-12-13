import { CABLE_STATUS } from '../../core/constant/hardware';
import { SIGNAL_BASIS, STAGE_STATUS } from '../../core/constant/stages';

/** UI Kit Lozenge 색 매핑. 화면의 상태 → 색 대응은 여기서만 정의합니다. */

/** 단계·핀 점검 상태 → 색 */
export const STATUS_APPEARANCE = {
  [STAGE_STATUS.OK]: 'success',
  [STAGE_STATUS.DEGRADED]: 'moved',
  [STAGE_STATUS.FAIL]: 'removed',
  [STAGE_STATUS.SKIPPED]: 'default',
  [STAGE_STATUS.MISSING]: 'default',
  [STAGE_STATUS.UNOBSERVED]: 'default',
};

/** 신호 점검 근거 수준 → 색 */
export const BASIS_APPEARANCE = {
  [SIGNAL_BASIS.OBSERVED]: 'inprogress',
  [SIGNAL_BASIS.INFERRED]: 'new',
  [SIGNAL_BASIS.NOT_OBSERVED]: 'default',
};

/** 분석 결과 판정 → 요약 박스(SectionMessage) 모양 */
export const VERDICT_APPEARANCE = {
  issue: 'warning',
  normal: 'success',
  unknown: 'warning',
  empty: 'warning',
};

/** 케이블 판정 상태 → 색 */
export const CABLE_APPEARANCE = {
  [CABLE_STATUS.VERIFIED]: 'success',
  [CABLE_STATUS.SUSPECT]: 'moved',
  [CABLE_STATUS.OK]: 'default',
};

/** 규칙 우선순위 → 색 */
export const PRIORITY_APPEARANCE = { Highest: 'removed', High: 'removed', Medium: 'moved' };
