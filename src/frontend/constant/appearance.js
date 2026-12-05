import { CABLE_STATUS } from '../../core/constant/hardware';
import { STAGE_STATUS } from '../../core/constant/stages';

/** UI Kit Lozenge 색 매핑. 화면의 상태 → 색 대응은 여기서만 정의합니다. */

/** 단계·핀 점검 상태 → 색 */
export const STATUS_APPEARANCE = {
  [STAGE_STATUS.OK]: 'success',
  [STAGE_STATUS.DEGRADED]: 'moved',
  [STAGE_STATUS.FAIL]: 'removed',
  [STAGE_STATUS.SKIPPED]: 'default',
  [STAGE_STATUS.MISSING]: 'default',
};

/** 호환성 매트릭스 행 상태 → 색 */
export const MATRIX_APPEARANCE = {
  ok: 'success',
  warn: 'moved',
  fail: 'removed',
};

/** 케이블 판정 상태 → 색 */
export const CABLE_APPEARANCE = {
  [CABLE_STATUS.VERIFIED]: 'success',
  [CABLE_STATUS.SUSPECT]: 'moved',
  [CABLE_STATUS.OK]: 'default',
};

/** 규칙 우선순위 → 색 */
export const PRIORITY_APPEARANCE = { Highest: 'removed', High: 'removed', Medium: 'moved' };

/** 케이스 트래커 단계 상태 → 색 */
export const CASE_STAGE_APPEARANCE = {
  done: 'success',
  warn: 'moved',
  pending: 'default',
};
