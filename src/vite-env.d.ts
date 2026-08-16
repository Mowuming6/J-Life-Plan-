/// <reference types="vite/client" />

declare module '*.svg' {
  const src: string;
  export default src;
}

declare global {
  interface Window {
    electronAPI?: {
      // Widget window
      toggleWidgetWindow: (show: boolean) => Promise<void>;
      toggleTimerWindow: (show: boolean) => Promise<void>;
      onTimerWindowClosed: (callback: () => void) => () => void;
      onPetWindowClosed: (callback: () => void) => () => void;
      resizeTimerWindowByDelta: (deltaX: number, deltaY: number) => void;
      setTimerAlwaysOnTop: (alwaysOnTop: boolean) => void;
      togglePetWindow: (show: boolean) => Promise<void>;
      movePetWindow: (x: number, y: number) => void;
      setPetWindowPos: (x: number, y: number) => void;
      showPetContextMenu: (states?: Array<{ key: string; label: string; trigger: string; duration: number }>, anchor?: { x: number; y: number }, theme?: { cardBg?: string; borderColor?: string; textColor?: string; hoverBg?: string; divider?: string }) => void;
      hidePetContextMenu: () => void;
      sendPetContextMenuAction: (action: { type: 'state' | 'close'; key?: string; duration?: number }) => void;
      onPetContextMenuAction: (callback: (action: { type: 'state' | 'close'; key?: string; duration?: number }) => void) => () => void;
      resizePetWindow: (height: number) => void;
      resizePetWindowTo: (width: number, height: number, topReserve?: number) => void;
      getWindowPos: () => Promise<{ x: number; y: number }>;
      // Desktop pet auto-move
      setPetAutoMove: (config: Partial<{ enabled: boolean; speed: number; rangePercent: number; frequency: number; stateMove?: Record<string, boolean>; stateSpeed?: Record<string, number>; stateRangePercent?: Record<string, number>; stateFrequency?: Record<string, number> }>) => void;
      getPetAutoMove: () => Promise<{ enabled: boolean; speed: number; rangePercent: number; frequency: number; stateMove?: Record<string, boolean>; stateSpeed?: Record<string, number>; stateRangePercent?: Record<string, number>; stateFrequency?: Record<string, number> }>;
      setPetDragState: (dragging: boolean) => void;
      setPetClickThrough: (through: boolean) => void;
      setPetState: (state: string) => void;
      onPetAutoMoveState: (callback: (data: { moving: boolean; dx: number }) => void) => () => void;
      triggerScheduleAlert: (title: string, time: string, taskDate?: string, taskId?: string) => void;
      onTriggerAlertMessage: (callback: (data: { title: string; time: string; taskDate?: string; taskId?: string }) => void) => () => void;
      navigateToTask: (taskDate?: string, taskId?: string) => void;
      onShowPetReminder: (callback: (data: { title: string; time: string; taskDate?: string; taskId?: string }) => void) => () => void;
      syncTaskData: (data: any) => void;
      requestTaskData: () => void;
      onUpdateTaskData: (callback: (data: any) => void) => () => void;

      // Renderer <-> main sync
      onWidgetWindowClosed: (callback: () => void) => () => void;
      sendWidgetAction: (action: any) => void;
      onWidgetAction: (callback: (action: any) => void) => () => void;

      // Widget window resize
      resizeWidgetWindow: (width: number, height: number) => void;
      resizeWidgetWindowByDelta: (deltaX: number, deltaY: number) => void;
      setWidgetAlwaysOnTop: (alwaysOnTop: boolean) => void;

      // OS integrations
      getScreenSize: () => Promise<{ width: number; height: number }>;
      openPath: (path: string) => Promise<{ success: boolean; error?: string }>;
      selectLocalPath: (mode?: 'file' | 'directory' | 'both') => Promise<{ success: boolean; canceled?: boolean; path?: string; error?: string }>;
      openExternal: (url: string) => Promise<void>;
      getAutostart: () => Promise<boolean>;
      setAutostart: (enabled: boolean) => Promise<void>;

      // 跨窗口配置同步
  onPetSettingsChanged: (callback: (settings: any) => void) => () => void;
  onAppSettingsChanged: (callback: (settings: any) => void) => () => void;
  broadcastPetSettings: (settings: any) => void;
  broadcastAppSettings: (settings: any) => void;

  // File system
      getUserDataPath: () => Promise<string>;
      readFile: (path: string) => Promise<{ success: boolean; data: string | null; error?: string }>;
      writeFile: (path: string, data: string) => Promise<{ success: boolean; error?: string }>;
      // 主窗 → 桌宠：桌宠指令执行结果回传
      sendPetCommandResult: (result: any) => void;
      onPetCommandResult: (callback: (result: any) => void) => (() => void) | void;
    };
  }
}

export {};
