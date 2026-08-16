import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  toggleWidgetWindow: (show: boolean) => ipcRenderer.invoke('toggle-widget-window', show),
  togglePetWindow: (show: boolean) => ipcRenderer.invoke('toggle-pet-window', show),
  movePetWindow: (x: number, y: number) => ipcRenderer.send('pet-move', { x, y }),
  setPetWindowPos: (x: number, y: number) => ipcRenderer.send('pet-set-pos', { x, y }),
  showPetContextMenu: (states: Array<{ key: string; label: string; trigger: string; duration: number }> = [], anchor?: { x: number; y: number }) => ipcRenderer.send('show-pet-context-menu', { states, anchor }),
  hidePetContextMenu: () => ipcRenderer.send('hide-pet-context-menu'),
  sendPetContextMenuAction: (action: { type: 'state' | 'close'; key?: string; duration?: number }) => ipcRenderer.send('pet-context-menu-select', action),
  onPetContextMenuAction: (callback: (action: { type: 'state' | 'close'; key?: string; duration?: number }) => void) => {
    const subscription = (_: any, action: any) => callback(action);
    ipcRenderer.on('pet-context-menu-action', subscription);
    return () => ipcRenderer.removeListener('pet-context-menu-action', subscription);
  },
  resizePetWindow: (height: number) => ipcRenderer.send('resize-pet-window', height),
  resizePetWindowTo: (width: number, height: number, topReserve: number = 0) => ipcRenderer.send('resize-pet-window-to', { width, height, topReserve }),
  getWindowPos: () => ipcRenderer.invoke('get-window-pos'),
  // Desktop pet auto-move
  setPetAutoMove: (config: Partial<{ enabled: boolean; speed: number; rangePercent: number; frequency: number; stateMove?: Record<string, boolean>; stateSpeed?: Record<string, number>; stateRangePercent?: Record<string, number>; stateFrequency?: Record<string, number> }>) =>
    ipcRenderer.send('set-pet-auto-move', config),
  getPetAutoMove: () => ipcRenderer.invoke('get-pet-auto-move'),
  setPetDragState: (dragging: boolean) => ipcRenderer.send('pet-drag-state', dragging),
  setPetClickThrough: (through: boolean) => ipcRenderer.send('set-pet-click-through', through),
  setPetState: (state: string) => ipcRenderer.send('pet-state-changed', state),
  // 跨窗口配置同步
  onPetSettingsChanged: (callback: (settings: any) => void) => {
    const subscription = (_: any, settings: any) => callback(settings);
    ipcRenderer.on('pet-settings-changed', subscription);
    return () => ipcRenderer.removeListener('pet-settings-changed', subscription);
  },
  onAppSettingsChanged: (callback: (settings: any) => void) => {
    const subscription = (_: any, settings: any) => callback(settings);
    ipcRenderer.on('app-settings-changed', subscription);
    return () => ipcRenderer.removeListener('app-settings-changed', subscription);
  },
  broadcastPetSettings: (settings: any) => ipcRenderer.send('broadcast-pet-settings', settings),
  broadcastAppSettings: (settings: any) => ipcRenderer.send('broadcast-app-settings', settings),
  onPetAutoMoveState: (callback: (data: { moving: boolean; dx: number }) => void) => {
    const subscription = (_: any, data: any) => callback(data);
    ipcRenderer.on('pet-auto-move-state', subscription);
    return () => ipcRenderer.removeListener('pet-auto-move-state', subscription);
  },
  triggerScheduleAlert: (title: string, time: string, taskDate?: string, taskId?: string) => ipcRenderer.send('trigger-schedule-alert', { title, time, taskDate, taskId }),
  onTriggerAlertMessage: (callback: (data: { title: string; time: string; taskDate?: string; taskId?: string }) => void) => {
    const subscription = (_: any, data: any) => callback(data);
    ipcRenderer.on('trigger-alert-message', subscription);
    return () => ipcRenderer.removeListener('trigger-alert-message', subscription);
  },
  navigateToTask: (taskDate?: string, taskId?: string) => ipcRenderer.send('navigate-to-task', { taskDate, taskId }),
  onShowPetReminder: (callback: (data: { title: string; time: string; taskDate?: string; taskId?: string }) => void) => {
    const subscription = (_: any, data: any) => callback(data);
    ipcRenderer.on('show-pet-reminder', subscription);
    return () => ipcRenderer.removeListener('show-pet-reminder', subscription);
  },
  syncTaskData: (data: any) => ipcRenderer.send('sync-task-data', data),
  requestTaskData: () => ipcRenderer.send('request-task-data'),
  onUpdateTaskData: (callback: (data: any) => void) => {
    const subscription = (_: any, data: any) => callback(data);
    ipcRenderer.on('update-task-data', subscription);
    return () => ipcRenderer.removeListener('update-task-data', subscription);
  },
  onWidgetWindowClosed: (callback: () => void) => {
      ipcRenderer.on('widget-window-closed', callback);
      return () => ipcRenderer.removeListener('widget-window-closed', callback);
  },
  toggleTimerWindow: (show: boolean) => ipcRenderer.invoke('toggle-timer-window', show),
  onTimerWindowClosed: (callback: () => void) => {
      ipcRenderer.on('timer-window-closed', callback);
      return () => ipcRenderer.removeListener('timer-window-closed', callback);
  },
  onPetWindowClosed: (callback: () => void) => {
      ipcRenderer.on('pet-window-closed', callback);
      return () => ipcRenderer.removeListener('pet-window-closed', callback);
  },
  resizeTimerWindowByDelta: (deltaX: number, deltaY: number) => ipcRenderer.send('resize-timer-window', deltaX, deltaY),
  setTimerAlwaysOnTop: (alwaysOnTop: boolean) => ipcRenderer.send('set-timer-always-on-top', alwaysOnTop),
  sendWidgetAction: (action: any) => ipcRenderer.send('widget-action', action),
  onWidgetAction: (callback: (action: any) => void) => {
      const subscription = (_: any, action: any) => callback(action);
      ipcRenderer.on('widget-action-received', subscription);
      return () => ipcRenderer.removeListener('widget-action-received', subscription);
  },
  // 主窗 → 桌宠：桌宠指令执行结果回传
  sendPetCommandResult: (result: any) => ipcRenderer.send('pet-command-result', result),
  onPetCommandResult: (callback: (result: any) => void) => {
      const subscription = (_: any, result: any) => callback(result);
      ipcRenderer.on('pet-command-result-received', subscription);
      return () => ipcRenderer.removeListener('pet-command-result-received', subscription);
  },
  resizeWidgetWindow: (width: number, height: number) => ipcRenderer.send('widget-resize', { width, height }),
  resizeWidgetWindowByDelta: (deltaX: number, deltaY: number) => ipcRenderer.send('resize-widget-window', deltaX, deltaY),
  setWidgetAlwaysOnTop: (alwaysOnTop: boolean) => ipcRenderer.send('set-widget-always-on-top', alwaysOnTop),
  getScreenSize: () => ipcRenderer.invoke('get-screen-size'),
  openPath: (path: string) => ipcRenderer.invoke('open-path', path),
  selectLocalPath: (mode: 'file' | 'directory' | 'both' = 'both') => ipcRenderer.invoke('select-local-path', mode),
  openExternal: (url: string) => ipcRenderer.invoke('open-external', url),
  getAutostart: () => ipcRenderer.invoke('get-autostart'),
  setAutostart: (enabled: boolean) => ipcRenderer.invoke('set-autostart', enabled),

  // File System
  getUserDataPath: () => ipcRenderer.invoke('get-user-data-path'),
  readFile: (path: string) => ipcRenderer.invoke('read-file', path),
  writeFile: (path: string, data: string) => ipcRenderer.invoke('write-file', path, data)
});
