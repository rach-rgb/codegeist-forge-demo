/** ISO 시각을 "2026-12-09 11:25" 형태로 */
export const formatDateTime = (iso) => String(iso).slice(0, 16).replace('T', ' ');
/** ISO 시각의 날짜 부분 "2026-12-09" */
export const formatDate = (iso) => String(iso).slice(0, 10);
