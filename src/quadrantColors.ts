// 全局唯一的象限颜色与标签定义。
// 修改象限颜色 / 标签只需改这里，桌面便签、计划制定、宏大计划视图会自动同步。
export type QuadrantType =
  | 'urgent-important'
  | 'important-not-urgent'
  | 'urgent-not-important'
  | 'not-important-not-urgent';

export const QUADRANT_COLORS: Record<QuadrantType, string> = {
  'urgent-important': '#EE6A74',
  'important-not-urgent': '#eeb22f',
  'urgent-not-important': '#4BB4EA',
  'not-important-not-urgent': '#88B64D',
};

export const QUADRANT_LABELS: Record<QuadrantType, string> = {
  'urgent-important': '重要且紧急',
  'important-not-urgent': '重要不紧急',
  'urgent-not-important': '紧急不重要',
  'not-important-not-urgent': '不重要不紧急',
};
