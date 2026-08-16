// 轻量级事件总线：让主窗(App)在收到桌宠指令并写入存储后，通知对应视图(计划导图/导航)重新加载。
// 使用 window CustomEvent，跨渲染进程组件共享同一份 DOM，简单可靠。

export const PET_BUS = {
  GRANDPLAN_UPDATED: 'pet:grandplan-updated',
  NAV_UPDATED: 'pet:nav-updated',
} as const;

export function emitPetEvent(name: string): void {
  window.dispatchEvent(new CustomEvent(name));
}

export function onPetEvent(name: string, cb: () => void): () => void {
  const handler = () => cb();
  window.addEventListener(name, handler);
  return () => window.removeEventListener(name, handler);
}
