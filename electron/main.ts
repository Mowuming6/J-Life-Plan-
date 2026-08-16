import { app, BrowserWindow, Tray, nativeImage, Menu, dialog, ipcMain, screen, shell } from 'electron';
import path from 'path';
import fs from 'fs/promises';

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (require('electron-squirrel-startup')) {
  app.quit();
}

// 将 userData 放到应用安装目录下，让数据跟随应用（不放在 C 盘）
// 开发模式：项目根目录/userData/
// 打包后：安装目录/userData/
if (!app.isPackaged) {
  // 开发模式
  app.setPath('userData', path.join(__dirname, '..', 'userData'));
} else {
  // 打包后：exe 所在目录的 userData
  app.setPath('userData', path.join(path.dirname(app.getPath('exe')), 'userData'));
}

let mainWindow: BrowserWindow | null = null;
let widgetWindow: BrowserWindow | null = null;
let timerWindow: BrowserWindow | null = null; // Independent dedicated floating Pomodoro stopwatch timer window
let petWindow: BrowserWindow | null = null;
let petContextMenuWindow: BrowserWindow | null = null;
let lastPetTopReserve = 0;
let alertWindow: BrowserWindow | null = null; // High-priority floating alert notification window
let cachedTaskData: any = null; // Cache for task data
const firedReminderKeys = new Set<string>();
let taskReminderTimer: NodeJS.Timeout | null = null;

// ── System tray (keep app running in background like WeChat) ──
let tray: Tray | null = null;
let isQuiting = false; // 仅当从托盘菜单选择“退出”时才真正退出

const getAppRoot = () => path.join(__dirname, '..'); // dev: project root; prod: resources/app

const createTray = () => {
  if (tray) return;
  const root = getAppRoot();
  const img = nativeImage.createFromPath(path.join(root, 'public/app-icon.png'));
  // Windows 托盘需要小尺寸位图；先转成带 alpha 的位图再缩放更清晰
  if (!img.isEmpty()) {
    const resizedImg = img.resize({ width: 16, height: 16 });
    tray = new Tray(resizedImg);
  } else {
    tray = new Tray(img);
  }
  tray.setToolTip('J人养成计划');
  const contextMenu = Menu.buildFromTemplate([
    {
      label: '显示主窗口',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        isQuiting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(contextMenu);
  // 单击托盘图标：主窗可见则最小化到托盘，否则恢复
  tray.on('click', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });
};

// ── Desktop pet auto-move engine (driven from the main process where we can setBounds directly) ──
interface PetMoveConfig {
  enabled: boolean;      // 是否允许桌宠自动在桌面移动（总开关）
  speed: number;         // 每帧移动像素（越大越快）— 作为全局 fallback
  rangePercent: number;  // 可到达范围占桌面工作区的百分比（100 = 全桌面）— 作为全局 fallback
  frequency: number;     // 移动频率 1-100 — 作为全局 fallback
  stateMove?: Record<string, boolean>; // 各状态是否允许移动（按状态拆分）
  stateSpeed?: Record<string, number>; // 各状态的移动速度（按状态拆分，px/帧）
  stateRangePercent?: Record<string, number>; // 各状态的移动范围（按状态拆分，%）
  stateFrequency?: Record<string, number>; // 各状态的移动频率（按状态拆分，1-100）
}
let petMoveConfig: PetMoveConfig = { enabled: false, speed: 3, rangePercent: 100, frequency: 40 };
let petMoveTimer: NodeJS.Timeout | null = null;
let petMoveTarget: { x: number; y: number } | null = null; // 当前随机目标点
let petMoveRestUntil = 0;   // 休息到该时间戳前不移动
let petDragging = false;    // 用户正在拖拽时暂停自动移动，避免抖动
// 桌宠是否正处于自动移动中：移动期间开启点击穿透，避免透明窗口挡住桌面（不挡桌面）
let petAutoMoving = false;
// 范围矩形的中心：在“开启移动/改动配置”那一刻以宠物当前位置为锚点固定下来，
// 这样宠物被锁死在以它自身为中心的 pct% 屏幕矩形内（而非屏幕中心）。
let petMoveOrigin: { x: number; y: number } | null = null;
// 渲染端上报的当前宠物状态（动画对应的状态 key），用于按状态决定是否自动移动
let petCurrentState: string | null = null;
// 清洗配置，确保所有字段都是有限数字，避免任何 NaN 传播到 setBounds 导致主进程崩溃。
const sanitizePetMoveConfig = (cfg: any): PetMoveConfig => ({
  enabled: !!cfg.enabled,
  speed: Number.isFinite(cfg.speed) ? cfg.speed : 3,
  rangePercent: Number.isFinite(cfg.rangePercent) ? cfg.rangePercent : 100,
  frequency: Number.isFinite(cfg.frequency) ? cfg.frequency : 40,
  stateMove: (cfg.stateMove && typeof cfg.stateMove === 'object') ? (cfg.stateMove as Record<string, boolean>) : undefined,
  stateSpeed: (cfg.stateSpeed && typeof cfg.stateSpeed === 'object') ? (cfg.stateSpeed as Record<string, number>) : undefined,
  stateRangePercent: (cfg.stateRangePercent && typeof cfg.stateRangePercent === 'object') ? (cfg.stateRangePercent as Record<string, number>) : undefined,
  stateFrequency: (cfg.stateFrequency && typeof cfg.stateFrequency === 'object') ? (cfg.stateFrequency as Record<string, number>) : undefined,
});

const getDevServerUrl = () => {
  const raw = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
  return raw.endsWith('/') ? raw.slice(0, -1) : raw;
};

const createWindow = () => {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    icon: path.join(getAppRoot(), 'public/app-icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  if (process.env.NODE_ENV === 'development') {
    mainWindow.loadURL(getDevServerUrl());
    // mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  // 启动时只设置一次初始缩放为 100%，之后不再强制设置。
  // 关键：不要监听 did-finish-load 去强制 setZoomFactor，否则 Ctrl+R 刷新后
  // 缩放会被强制改回，而 Ctrl+0 重置为 100%，导致 Ctrl+R 和 Ctrl+0 大小不一致。
  // 去掉强制设置后：
  //  - Ctrl+R 刷新：Chromium 会保留当前缩放，刷新后仍为 100%；
  //  - Ctrl+0 重置：原生重置为 100%；
  //  - Ctrl+ / Ctrl- 缩放：原生行为，仍然可用。
  // 三者最终都是 100%，页面大小完全一致。
  mainWindow.webContents.setZoomFactor(1.0);

  // Open all external links in the system default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const appUrl = process.env.NODE_ENV === 'development' ? getDevServerUrl() : 'file://';
    if (!url.startsWith(appUrl)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  // 关闭主窗口时不退出，而是隐藏到系统托盘（微信式后台常驻）
  mainWindow.on('close', (event) => {
    if (!isQuiting) {
      event.preventDefault();
      mainWindow?.hide();
      return;
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (widgetWindow) widgetWindow.close();
    if (timerWindow) timerWindow.close();
    if (petWindow) petWindow.close();
    if (alertWindow) alertWindow.close();
  });
};

const createTimerWindow = () => {
  if (timerWindow) return;

  const { width } = screen.getPrimaryDisplay().workAreaSize;

  timerWindow = new BrowserWindow({
    width: 280,
    height: 180,
    x: 40,
    y: 200,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  // Ensure timer window stays on top of ALL windows
  timerWindow.setAlwaysOnTop(true, 'floating');

  if (process.env.NODE_ENV === 'development') {
    timerWindow.loadURL(`${getDevServerUrl()}/#timer`);
  } else {
    timerWindow.loadFile(path.join(__dirname, '../dist/index.html'), { hash: 'timer' });
  }

  // Initial Sync
  timerWindow.webContents.on('did-finish-load', () => {
      if (cachedTaskData && timerWindow) {
          timerWindow.webContents.send('update-task-data', cachedTaskData);
      }
  });

  timerWindow.on('closed', () => {
    timerWindow = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('timer-window-closed');
    }
  });
};

const createPetWindow = () => {
  if (petWindow) return;

  const { width, height } = screen.getPrimaryDisplay().workAreaSize;

  petWindow = new BrowserWindow({
    width: 250,
    height: 300,
    x: width - 300,
    y: height - 350,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  // Ensure pet window stays on top of ALL windows, including other always-on-top windows
  petWindow.setAlwaysOnTop(true, 'floating');

  if (process.env.NODE_ENV === 'development') {
    petWindow.loadURL(`${getDevServerUrl()}/#pet`);
  } else {
    petWindow.loadFile(path.join(__dirname, '../dist/index.html'), { hash: 'pet' });
  }

  // Initial Sync
  petWindow.webContents.on('did-finish-load', () => {
      setPetClickThrough(true);
      if (cachedTaskData && petWindow) {
          petWindow.webContents.send('update-task-data', cachedTaskData);
      }
  });

  petWindow.on('closed', () => {
    if (petContextMenuWindow && !petContextMenuWindow.isDestroyed()) petContextMenuWindow.close();
    petContextMenuWindow = null;
    petWindow = null;
    lastPetTopReserve = 0;
    petDragging = false;
    stopPetAutoMove();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('pet-window-closed');
    }
  });
};

// Stop the auto-move loop and clear its transient state.
const stopPetAutoMove = () => {
  if (petMoveTimer) {
    clearInterval(petMoveTimer);
    petMoveTimer = null;
  }
  petMoveTarget = null;
  petMoveRestUntil = 0;
  setPetClickThrough(true);
};

// 切换桌宠窗口的点击穿透：自动移动时开启（不挡桌面），拖拽/静止时关闭（可交互）。
const setPetClickThrough = (through: boolean) => {
  if (!petWindow || petWindow.isDestroyed()) return;
  // 拖拽中绝不穿透，否则拖拽无法捕获鼠标事件
  if (through && petDragging) return;
  try {
    petWindow.setIgnoreMouseEvents(through, { forward: true });
    petAutoMoving = through;
  } catch {
    /* ignore */
  }
};

// One animation step: walk the pet window toward a random target, picking a new
// random target (random direction + random distance) whenever it arrives, then
// resting for a while based on the configured frequency.
const petAutoMoveTick = () => {
  if (!petWindow || petWindow.isDestroyed() || petDragging) return;
  // 按当前状态拦截：该状态未开启移动则本帧不移动（未配置的状态默认允许）
  const stateMove = petMoveConfig.stateMove;
  if (stateMove && petCurrentState != null && stateMove[petCurrentState] === false) {
    petMoveTarget = null;
    return;
  }
  const now = Date.now();
  if (now < petMoveRestUntil) return;

  const bounds = petWindow.getBounds();
  // 防御：bounds 任一字段非有限数字时直接跳过本帧，避免把 NaN 喂给 setBounds 崩进程
  if (!bounds || !Number.isFinite(bounds.x) || !Number.isFinite(bounds.y) ||
      !Number.isFinite(bounds.width) || !Number.isFinite(bounds.height)) return;
  const { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize;
  // 按当前状态取独立参数，fallback 到全局值
  const curState = petCurrentState;
  const getSpeed = (): number => {
    if (curState && petMoveConfig.stateSpeed && Number.isFinite(petMoveConfig.stateSpeed[curState])) return petMoveConfig.stateSpeed[curState];
    return Number.isFinite(petMoveConfig.speed) ? petMoveConfig.speed : 3;
  };
  const getRangePercent = (): number => {
    if (curState && petMoveConfig.stateRangePercent && Number.isFinite(petMoveConfig.stateRangePercent[curState])) return petMoveConfig.stateRangePercent[curState];
    return Number.isFinite(petMoveConfig.rangePercent) ? petMoveConfig.rangePercent : 100;
  };
  const getFrequency = (): number => {
    if (curState && petMoveConfig.stateFrequency && Number.isFinite(petMoveConfig.stateFrequency[curState])) return petMoveConfig.stateFrequency[curState];
    return Number.isFinite(petMoveConfig.frequency) ? petMoveConfig.frequency : 40;
  };
  // 局部兜底，确保后续计算绝不出现 NaN
  const speed = getSpeed();
  const rangePercent = getRangePercent();
  const frequency = getFrequency();
  // 范围矩形：以宠物当前位置(petMoveOrigin)为中心、大小为 rangePercent% 屏幕，
  // 锚点固定后把宠物锁死在该矩形内；矩形越界时整体平移夹回屏幕工作区。
  const pct = Math.max(10, Math.min(100, rangePercent)) / 100;
  const rangeW = sw * pct;
  const rangeH = sh * pct;
  const ocx = petMoveOrigin ? petMoveOrigin.x : (bounds.x + bounds.width / 2);
  const ocy = petMoveOrigin ? petMoveOrigin.y : (bounds.y + bounds.height / 2);
  let minX = Math.round(ocx - rangeW / 2);
  let maxX = Math.round(minX + rangeW - bounds.width);
  let minY = Math.round(ocy - rangeH / 2);
  let maxY = Math.round(minY + rangeH - bounds.height);
  // 夹到屏幕工作区：先把越界的一侧整体平移回来，再兜底防止 minX>maxX
  if (minX < 0) { maxX -= minX; minX = 0; }
  if (maxX > sw - bounds.width) { minX -= (maxX - (sw - bounds.width)); maxX = sw - bounds.width; }
  if (minX < 0) minX = 0;
  if (maxX < minX) maxX = minX;
  if (minY < 0) { maxY -= minY; minY = 0; }
  if (maxY > sh - bounds.height) { minY -= (maxY - (sh - bounds.height)); maxY = sh - bounds.height; }
  if (minY < 0) minY = 0;
  if (maxY < minY) maxY = minY;

  // Pick a new random target when we don't have one.
  if (!petMoveTarget) {
    const angle = Math.random() * Math.PI * 2;              // random direction
    const spanShort = Math.min(maxX - minX, maxY - minY);
    const maxDist = Math.max(120, spanShort * 0.45);        // keep hops reasonable
    const dist = 60 + Math.random() * Math.max(1, maxDist - 60); // random distance
    // Pick a target from the current position, then clamp it strictly inside the
    // reachable range so the pet never overshoots the boundary.
    const tx = Math.min(maxX, Math.max(minX, bounds.x + Math.cos(angle) * dist));
    const ty = Math.min(maxY, Math.max(minY, bounds.y + Math.sin(angle) * dist));
    petMoveTarget = { x: Math.round(tx), y: Math.round(ty) };
    petWindow.webContents.send('pet-auto-move-state', { moving: true, dx: petMoveTarget.x - bounds.x });
  }

  const dx = petMoveTarget.x - bounds.x;
  const dy = petMoveTarget.y - bounds.y;
  const remain = Math.hypot(dx, dy);
  const step = Math.max(1, speed);

  // 兜底：任何坐标非有限数字时回退到当前位置，绝不把 NaN 传给 setBounds
  const safeX = (v: number) => (Number.isFinite(v) ? Math.round(v) : Math.round(bounds.x));
  const safeY = (v: number) => (Number.isFinite(v) ? Math.round(v) : Math.round(bounds.y));

  if (remain <= step) {
    petWindow.setBounds({ x: safeX(petMoveTarget.x), y: safeY(petMoveTarget.y), width: bounds.width, height: bounds.height });
    petMoveTarget = null;
    setPetClickThrough(false); // 到达目标，恢复可交互，不再挡桌面区域
    petWindow.webContents.send('pet-auto-move-state', { moving: false, dx: 0 });
    // 频率→休息时长：幂次曲线，低频段大幅拉长间隔，区分度更直观
    // freq=100→~0.5s, freq=40→~2s, freq=10→~16s, freq=4→~60s, freq=1→~8min
    const freq = Math.max(1, Math.min(100, frequency));
    const speedFactor = Math.max(1, speed) / 3;
    const restMs = Math.round(500 * Math.pow(100 / freq, 1.5)) / speedFactor;
    petMoveRestUntil = now + restMs + Math.random() * (restMs * 0.2);
  } else {
    const nx = safeX(bounds.x + (dx / remain) * step);
    const ny = safeY(bounds.y + (dy / remain) * step);
    setPetClickThrough(true); // 移动过程中开启穿透，避免透明窗口挡住桌面
    petWindow.setBounds({ x: nx, y: ny, width: bounds.width, height: bounds.height });
  }
};

// (Re)start the loop according to the latest config.
const applyPetAutoMove = () => {
  stopPetAutoMove();
  if (petWindow && !petWindow.isDestroyed()) {
    const b = petWindow.getBounds();
    petMoveOrigin = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    petMoveTimer = setInterval(petAutoMoveTick, 33);
  }
};

const createAlertWindow = (planTitle: string, planTime: string, taskDate?: string, taskId?: string) => {
  // 弹窗保持显示直到用户点击跳转或点击关闭按钮：
  // 已有弹窗时直接更新内容复用，不关闭重建（避免被另一个轮询顶掉导致"弹窗自动消失"）
  if (alertWindow && !alertWindow.isDestroyed()) {
    alertWindow.webContents.send('trigger-alert-message', { title: planTitle, time: planTime, taskDate, taskId });
    return;
  }

  const display = screen.getPrimaryDisplay();
  const { width, height } = display.workAreaSize;
  //提醒弹窗大小
  const alertWidth = 200;
  const alertHeight = 60;

  alertWindow = new BrowserWindow({
    width: alertWidth,
    height: alertHeight,
    x: display.workArea.x + width - alertWidth - 20,
    y: display.workArea.y + height - alertHeight - 20,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    focusable: false, // 不抢焦点：用户切到应用主界面操作时，弹窗不受焦点变化影响，保持显示
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  // Load alert template in development or production
  if (process.env.NODE_ENV === 'development') {
    alertWindow.loadURL(`${getDevServerUrl()}/#alert`);
  } else {
    alertWindow.loadFile(path.join(__dirname, '../dist/index.html'), { hash: 'alert' });
  }

  alertWindow.webContents.on('did-finish-load', () => {
    if (alertWindow) {
      alertWindow.webContents.send('trigger-alert-message', { title: planTitle, time: planTime, taskDate, taskId });
    }
  });

  // 加载失败（dev server 未就绪 / 生产 index.html 缺失）：直接销毁窗口，不留透明空壳挡桌面点击
  alertWindow.webContents.on('did-fail-load', (_event, _errorCode, _errorDescription) => {
    if (alertWindow && !alertWindow.isDestroyed()) {
      alertWindow.destroy();
    }
  });

  alertWindow.on('closed', () => {
    alertWindow = null;
  });
};

const checkTaskReminders = () => {
  if (!cachedTaskData?.tasks || !Array.isArray(cachedTaskData.tasks)) return;

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const currentMinutesOfDay = now.getHours() * 60 + now.getMinutes();

  cachedTaskData.tasks.forEach((task: any) => {
    if (!task?.startTime || task.completed || !task.isReminderEnabled) return;
    const [hour, minute] = String(task.startTime).split(':').map(Number);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) return;

    const reminderDate = task.date || todayStr;
    // 只处理今天的任务
    if (reminderDate !== todayStr) return;

    const taskMinutesOfDay = hour * 60 + minute;
    const alertAdvance = Number.isFinite(Number(task.reminderAdvanceMinutes)) ? Number(task.reminderAdvanceMinutes) : 10;
    const reminderMinutesOfDay = taskMinutesOfDay - alertAdvance;
    const alertKey = `${task.id}_${reminderDate}_${task.startTime}`;

    // 触发条件：提醒时间已到（允许提醒时间已过），且任务开始不超过4小时，且本次启动内未触发过
    const reminderTimePassed = currentMinutesOfDay >= reminderMinutesOfDay;
    const notTooStale = currentMinutesOfDay < taskMinutesOfDay + 240;
    if (!reminderTimePassed || !notTooStale || firedReminderKeys.has(alertKey)) return;
    firedReminderKeys.add(alertKey);

    const timeText = `${task.startTime}${task.endTime ? '-' + task.endTime : ''}`;
    const payload = { title: task.title || '任务提醒', time: timeText, taskDate: reminderDate, taskId: task.id };

    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.webContents.send('show-pet-reminder', payload);
      return;
    }

    createAlertWindow(payload.title, payload.time, payload.taskDate, payload.taskId);
  });
};

const startTaskReminderScheduler = () => {
  if (taskReminderTimer) return;
  checkTaskReminders();
  taskReminderTimer = setInterval(checkTaskReminders, 30000);
};

const createWidgetWindow = () => {
  if (widgetWindow) return;

  const { width } = screen.getPrimaryDisplay().workAreaSize;

  widgetWindow = new BrowserWindow({
    width: 280,
    height: 320,
    minWidth: 120,
    minHeight: 120,
    x: width - 350,
    y: 100,
    frame: false,
    transparent: true, /* Revert back to true for stable transparent window with CSS backdrop filters! */
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  if (process.env.NODE_ENV === 'development') {
    widgetWindow.loadURL(`${getDevServerUrl()}/#widget`);
  } else {
    widgetWindow.loadFile(path.join(__dirname, '../dist/index.html'), { hash: 'widget' });
  }

  // Initial Sync
  widgetWindow.webContents.on('did-finish-load', () => {
      if (cachedTaskData && widgetWindow) {
          widgetWindow.webContents.send('update-task-data', cachedTaskData);
      }
  });

  widgetWindow.on('closed', () => {
    widgetWindow = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('widget-window-closed');
    }
  });
};

app.whenReady().then(() => {
  ipcMain.handle('get-autostart', () => {
    return app.getLoginItemSettings().openAtLogin;
  });

  ipcMain.handle('set-autostart', (_event, enabled: boolean) => {
    app.setLoginItemSettings({ openAtLogin: enabled });
  });

  ipcMain.handle('toggle-pet-window', (event, show) => {
    if (show) {
      if (!petWindow) createPetWindow();
    } else {
      if (petWindow) petWindow.close();
    }
  });

  ipcMain.on('pet-move', (event, { x, y }) => {
    if (petWindow && !petWindow.isDestroyed()) {
      const bounds = petWindow.getBounds();
      petWindow.setBounds({ x: bounds.x + x, y: bounds.y + y, width: bounds.width, height: bounds.height });
    }
  });

  // Set pet window to absolute screen position (for reliable drag positioning)
  ipcMain.on('pet-set-pos', (_event, { x, y }: { x: number; y: number }) => {
    if (petWindow && !petWindow.isDestroyed()) {
      const bounds = petWindow.getBounds();
      const safeX = Number.isFinite(x) ? Math.round(x) : bounds.x;
      const safeY = Number.isFinite(y) ? Math.round(y) : bounds.y;
      petWindow.setBounds({ x: safeX, y: safeY, width: bounds.width, height: bounds.height });
    }
  });

  ipcMain.on('resize-pet-window', (event, height: number) => {
    if (petWindow && !petWindow.isDestroyed()) {
      const bounds = petWindow.getBounds();
      petWindow.setBounds({ x: bounds.x, y: bounds.y, width: bounds.width, height });
    }
  });

  // Resize pet window to specific width+height. Only top reserve grows upward; bottom/chat reserve grows downward.
  ipcMain.on('resize-pet-window-to', (_event, { width, height, topReserve = 0 }: { width: number; height: number; topReserve?: number }) => {
    if (petWindow && !petWindow.isDestroyed()) {
      const bounds = petWindow.getBounds();
      const newWidth = Math.max(100, Math.round(width));
      const newHeight = Math.max(100, Math.round(height));
      const newTopReserve = Math.max(0, Math.round(topReserve));
      // Keep the pet's real screen position stable:
      // - horizontal width grows from center, so bubble can extend left/right;
      // - only newly-added top reserve moves the window upward for bubbles;
      // - chat/input height grows downward, so it must NOT move the window up.
      const newX = Math.round(bounds.x + (bounds.width - newWidth) / 2);
      const newY = bounds.y - (newTopReserve - lastPetTopReserve);
      lastPetTopReserve = newTopReserve;
      petWindow.setBounds({ x: newX, y: newY, width: newWidth, height: newHeight });
    }
  });

  ipcMain.on('show-pet-context-menu', (event, payload: { states?: Array<{ key: string; label: string; trigger: string; duration: number }>; anchor?: { x: number; y: number }; theme?: { cardBg?: string; borderColor?: string; textColor?: string; hoverBg?: string; divider?: string } } = {}) => {
    const sourceWindow = BrowserWindow.fromWebContents(event.sender) || petWindow;
    if (!sourceWindow || sourceWindow.isDestroyed()) return;

    if (petContextMenuWindow && !petContextMenuWindow.isDestroyed()) {
      petContextMenuWindow.close();
    }

    const states = payload.states || [];
    const sourceBounds = sourceWindow.getBounds();
    const display = screen.getDisplayMatching(sourceBounds).workArea;
    const menuWidth = 120;
    const visibleStateCount = Math.min(states.length, 6);
    // 给透明窗口四周留出阴影/边框空间，避免菜单底部被窗口裁掉。
    const menuHeight = Math.min(220, 64 + visibleStateCount * 18);
    // 菜单锚到宠物本体右侧，而不是透明窗口右边；否则窗口随气泡/输入栏/素材比例变化时会忽远忽近。
    const anchor = payload.anchor;
    const rawX = sourceBounds.x + Math.round(anchor?.x ?? sourceBounds.width) + 2;
    const rawY = sourceBounds.y + Math.round((anchor?.y ?? sourceBounds.height / 2) - menuHeight / 2);
    const x = Math.max(display.x, Math.min(display.x + display.width - menuWidth, Math.round(rawX)));
    const y = Math.max(display.y, Math.min(display.y + display.height - menuHeight, Math.round(rawY)));

    const safeStates = JSON.stringify(states).replace(/</g, '\\u003c');
    // 菜单主题：跟随主窗口全局色(白天/黑夜),背景与气泡框 --card-bg 保持一致
    const theme = payload.theme || {};
    const sanitize = (v?: string, fallback = '') => v ? String(v).replace(/[;{}]/g, '').trim() : fallback;
    const menuThemeVars =
      `--menu-card-bg: ${sanitize(theme.cardBg, 'rgba(255,255,255,0.7)')};` +
      `--menu-border-color: ${sanitize(theme.borderColor, 'rgba(148,163,184,0.54)')};` +
      `--menu-text-color: ${sanitize(theme.textColor, '#243142')};` +
      `--menu-hover-bg: ${sanitize(theme.hoverBg, 'rgba(127,127,127,0.16)')};` +
      `--menu-divider: ${sanitize(theme.divider, 'rgba(0,0,0,0.08)')};`;
    // 字体基路径：dev 用项目 src/assets/fonts，打包用 resources/fonts
    const fontBase = (app.isPackaged
      ? path.join(process.resourcesPath, 'fonts')
      : path.join(app.getAppPath(), 'src', 'assets', 'fonts'));
    const fontUrl = (f: string) => 'file://' + path.join(fontBase, f).replace(/\\/g, '/');
    const html = `<!doctype html>
<html><head><meta charset="utf-8" />

<style>
  :root { --urgent-red: #EE6A74; ${menuThemeVars} }
  @font-face { font-family: 'FZQingYin'; src: url('${fontUrl('FZFWQingYinTiJWD.TTF')}') format('truetype'); font-weight: 400; font-style: normal; }
  @font-face { font-family: 'FZQingYin'; src: url('${fontUrl('FZFWQingYinTiJWB.TTF')}') format('truetype'); font-weight: 500; font-style: normal; }
  @font-face { font-family: 'FZQingYin'; src: url('${fontUrl('FZFWQingYinTiJWE.TTF')}') format('truetype'); font-weight: 700; font-style: normal; }
  * { box-sizing: border-box; }
  html, body { margin: 0; width: 100%; height: 100%; background: transparent; overflow: hidden; font-family: 'FZQingYin', -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif; }
  .menu { width: calc(100% - 16px); margin: 8px; max-height: calc(100vh - 16px); padding: 4px; border-radius: 6px; background: var(--menu-card-bg); border: 1px solid var(--menu-border-color); box-shadow: none; color: var(--menu-text-color); font-size: 7.7px; user-select: none; }
  .title { padding: 2px 5px 4px; font-size: 7px; font-weight: 700; opacity: .55; }
  .items { max-height: 122px; overflow-y: auto; }
  .item { display: flex; align-items: center; justify-content: space-between; gap: 5px; width: 100%; border: 0; background: transparent; color: inherit; border-radius: 7px; padding: 4px 5px; font: inherit; text-align: left; cursor: pointer; }
  .item:hover { background: var(--menu-hover-bg); }
  .item span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .trigger { opacity: .45; white-space: nowrap; }
  .divider { height: 1px; background: var(--menu-divider); margin: 3px 2px; }
  .close { color: var(--urgent-red); font-weight: 700; }
  .close:hover { background: var(--urgent-red); color: #fff; }
  ::-webkit-scrollbar { width: 4px; } ::-webkit-scrollbar-thumb { background: rgba(127,127,127,.4); border-radius: 2px; } ::-webkit-scrollbar-track { background: transparent; }
</style></head>
<body>
  <div class="menu">
    <div class="title">切换状态</div>
    <div class="items" id="items"></div>
    <div class="divider"></div>
    <button class="item close" id="close">关闭宠物</button>
  </div>
<script>
  const states = ${safeStates};
  const items = document.getElementById('items');
  states.forEach(s => {
    const btn = document.createElement('button');
    btn.className = 'item';
    btn.innerHTML = '<span>' + s.label + '</span><span class="trigger">' + (s.trigger || '') + '</span>';
    btn.addEventListener('click', () => window.electronAPI?.sendPetContextMenuAction?.({ type: 'state', key: s.key, duration: s.duration }));
    items.appendChild(btn);
  });
  document.getElementById('close').addEventListener('click', () => window.electronAPI?.sendPetContextMenuAction?.({ type: 'close' }));
</script>
</body></html>`;

    petContextMenuWindow = new BrowserWindow({
      width: menuWidth,
      height: menuHeight,
      x,
      y,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      alwaysOnTop: true,
      resizable: false,
      skipTaskbar: true,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        nodeIntegration: false,
        contextIsolation: true,
      },
    });
    petContextMenuWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    petContextMenuWindow.on('blur', () => {
      if (petContextMenuWindow && !petContextMenuWindow.isDestroyed()) petContextMenuWindow.close();
    });
    petContextMenuWindow.on('closed', () => { petContextMenuWindow = null; });
  });

  ipcMain.on('hide-pet-context-menu', () => {
    if (petContextMenuWindow && !petContextMenuWindow.isDestroyed()) petContextMenuWindow.close();
    petContextMenuWindow = null;
  });

  ipcMain.on('pet-context-menu-select', (_event, action: { type: 'state' | 'close'; key?: string; duration?: number }) => {
    if (petContextMenuWindow && !petContextMenuWindow.isDestroyed()) petContextMenuWindow.close();
    petContextMenuWindow = null;
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.webContents.send('pet-context-menu-action', action);
    }
  });

  // ── Desktop pet auto-move IPC ──
  ipcMain.on('set-pet-auto-move', (_event, cfg: Partial<PetMoveConfig>) => {
    petMoveConfig = sanitizePetMoveConfig({ ...petMoveConfig, ...(cfg || {}) });
    applyPetAutoMove();
  });

  // 渲染端上报当前宠物状态，用于按状态决定是否自动移动
  ipcMain.on('pet-state-changed', (_event, state: unknown) => {
    petCurrentState = typeof state === 'string' ? state : null;
  });

  ipcMain.handle('get-pet-auto-move', () => petMoveConfig);

  ipcMain.on('set-pet-click-through', (_event, through: boolean) => {
    setPetClickThrough(!!through);
  });

  // Pause auto-move while the user is dragging the pet by hand.
  ipcMain.on('pet-drag-state', (_event, dragging: boolean) => {
    petDragging = !!dragging;
    if (petDragging) {
      petMoveTarget = null;
      setPetClickThrough(false); // 拖拽中必须能接收鼠标事件，关闭穿透
    }
    else if (petWindow && !petWindow.isDestroyed() && petMoveConfig.enabled) {
      // 松手后以宠物当前（被拖到的新）位置重新锚定范围矩形中心
      const b = petWindow.getBounds();
      petMoveOrigin = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }
  });

  ipcMain.handle('get-window-pos', () => {
    if (petWindow && !petWindow.isDestroyed()) {
        const bounds = petWindow.getBounds();
        return { x: bounds.x, y: bounds.y };
    }
    return { x: 0, y: 0 };
  });

  ipcMain.on('trigger-schedule-alert', (event, { title, time, taskDate, taskId }) => {
    // Spawns alwaysOnTop alert popup window in bottom-right corner
    createAlertWindow(title, time, taskDate, taskId);
  });

  ipcMain.on('navigate-to-task', (_event, { taskDate, taskId }: { taskDate?: string; taskId?: string }) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
      mainWindow.webContents.send('widget-action-received', { type: 'open-task-date', taskDate, taskId });
    }
  });

  ipcMain.handle('toggle-widget-window', (event, show) => {
    if (show) {
      if (!widgetWindow) createWidgetWindow();
    } else {
      if (widgetWindow) widgetWindow.close();
    }
  });

  ipcMain.handle('toggle-timer-window', (event, show) => {
    if (show) {
      if (!timerWindow) createTimerWindow();
    } else {
      if (timerWindow) timerWindow.close();
    }
  });

  ipcMain.on('sync-task-data', (event, data) => {
    cachedTaskData = data; // Update cache
    if (widgetWindow && !widgetWindow.isDestroyed()) {
      widgetWindow.webContents.send('update-task-data', data);
    }
    if (timerWindow && !timerWindow.isDestroyed()) {
      timerWindow.webContents.send('update-task-data', data);
    }
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.webContents.send('update-task-data', data);
    }
    checkTaskReminders();
  });

  startTaskReminderScheduler();

  ipcMain.on('request-task-data', (event) => {
      if (cachedTaskData && event.sender) {
          event.sender.send('update-task-data', cachedTaskData);
      }
  });

  // Widget sync back to main (e.g. task completion)
  ipcMain.on('widget-action', (event, action) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('widget-action-received', action);
      }
  });

  // 主窗 → 桌宠：桌宠指令执行结果回传
  ipcMain.on('pet-command-result', (event, result) => {
      if (petWindow && !petWindow.isDestroyed()) {
          petWindow.webContents.send('pet-command-result-received', result);
      }
  });

  // 跨窗口配置同步：广播宠物设置变化到所有窗口
  ipcMain.on('broadcast-pet-settings', (_event, settings) => {
      const windows = [mainWindow, petWindow, timerWindow, widgetWindow];
      windows.forEach(win => {
          if (win && !win.isDestroyed()) {
              win.webContents.send('pet-settings-changed', settings);
          }
      });
  });

  // 跨窗口配置同步：广播应用设置变化到所有窗口
  ipcMain.on('broadcast-app-settings', (_event, settings) => {
      const windows = [mainWindow, petWindow, timerWindow, widgetWindow];
      windows.forEach(win => {
          if (win && !win.isDestroyed()) {
              win.webContents.send('app-settings-changed', settings);
          }
      });
  });

  // Handle widget resize with exact dimensions
  ipcMain.on('widget-resize', (event, { width, height }) => {
    if (widgetWindow && !widgetWindow.isDestroyed()) {
      const bounds = widgetWindow.getBounds();
      widgetWindow.setBounds({
        x: bounds.x,
        y: bounds.y,
        width: Math.max(120, width),
        height: Math.max(120, height)
      });
    }
  });

  // Handle widget resize by delta
  ipcMain.on('resize-widget-window', (event, deltaX, deltaY) => {
    if (widgetWindow && !widgetWindow.isDestroyed()) {
      const bounds = widgetWindow.getBounds();
      const newWidth = Math.max(120, bounds.width + deltaX);
      const newHeight = Math.max(120, bounds.height + deltaY);

      widgetWindow.setBounds({
        x: bounds.x,
        y: bounds.y,
        width: newWidth,
        height: newHeight
      });
    }
  });

  // Handle timer resize by delta
  ipcMain.on('resize-timer-window', (event, deltaX, deltaY) => {
    if (timerWindow && !timerWindow.isDestroyed()) {
      const bounds = timerWindow.getBounds();
      const newWidth = Math.max(160, bounds.width + deltaX);
      const newHeight = Math.max(120, bounds.height + deltaY);

      timerWindow.setBounds({
        x: bounds.x,
        y: bounds.y,
        width: newWidth,
        height: newHeight
      });
    }
  });

  // Handle widget always on top toggle
  ipcMain.on('set-widget-always-on-top', (event, alwaysOnTop) => {
    if (widgetWindow && !widgetWindow.isDestroyed()) {
      widgetWindow.setAlwaysOnTop(alwaysOnTop);
    }
  });

  // Handle timer always on top toggle
  ipcMain.on('set-timer-always-on-top', (event, alwaysOnTop) => {
    if (timerWindow && !timerWindow.isDestroyed()) {
      timerWindow.setAlwaysOnTop(alwaysOnTop);
    }
  });

  // Get screen size
  ipcMain.handle('get-screen-size', () => {
    const { width, height } = screen.getPrimaryDisplay().workAreaSize;
    return { width, height };
  });

  // Open URL in default browser
  ipcMain.handle('open-external', async (_event, url: string) => {
    await shell.openExternal(url);
  });

  // Open Path (File or Folder) — 用系统默认程序直接打开
  ipcMain.handle('open-path', async (event, targetPath) => {
    try {
        await shell.openPath(targetPath);
        return { success: true };
    } catch (error) {
        console.error('Failed to open path:', error);
        return { success: false, error: String(error) };
    }
  });

  ipcMain.handle('select-local-path', async (_event, mode: 'file' | 'directory' | 'both' = 'both') => {
    try {
      const properties: Array<'openFile' | 'openDirectory'> = mode === 'file'
        ? ['openFile']
        : mode === 'directory'
          ? ['openDirectory']
          : ['openFile', 'openDirectory'];
      const options = {
        title: '选择本地文件或文件夹',
        properties,
      } as const;
      const result = mainWindow
        ? await dialog.showOpenDialog(mainWindow, options)
        : await dialog.showOpenDialog(options);
      if (result.canceled || result.filePaths.length === 0) {
        return { success: true, canceled: true };
      }
      return { success: true, canceled: false, path: result.filePaths[0] };
    } catch (error) {
      console.error('Failed to select local path:', error);
      return { success: false, error: String(error) };
    }
  });

  // --- File System Operations ---

  ipcMain.handle('get-user-data-path', async () => {
    const userDataPath = app.getPath('userData');
    // 确保目录存在
    try {
      await fs.mkdir(userDataPath, { recursive: true });
    } catch (error) {
      console.error('Failed to create userData directory:', error);
    }

    // 迁移旧数据：检查新目录是否为空，如果是，则从旧的 AppData 位置迁移
    try {
      const files = await fs.readdir(userDataPath);
      if (files.length === 0) {
        // 新目录为空，尝试从旧位置迁移
        const oldPath = path.join(process.env.APPDATA || '', 'J人养成计划');
        if (oldPath !== userDataPath) {
          try {
            await fs.access(oldPath);
            // 旧位置存在，复制数据文件
            const oldFiles = await fs.readdir(oldPath);
            for (const file of oldFiles) {
              if (file.endsWith('.json')) {
                const src = path.join(oldPath, file);
                const dest = path.join(userDataPath, file);
                await fs.copyFile(src, dest);
              }
            }
            console.log('Data migrated from old AppData location');
          } catch {
            // 旧位置不存在，跳过迁移
          }
        }
      }
    } catch (error) {
      console.error('Migration check failed:', error);
    }

    return userDataPath;
  });

  ipcMain.handle('read-file', async (event, filePath) => {
    try {
      const data = await fs.readFile(filePath, 'utf-8');
      return { success: true, data };
    } catch (error: any) {
      if (error.code === 'ENOENT') {
        return { success: true, data: null };
      }
      console.error('Failed to read file:', error);
      return { success: false, error: String(error) };
    }
  });

  ipcMain.handle('write-file', async (event, filePath, data) => {
    try {
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(filePath, data, 'utf-8');
      return { success: true };
    } catch (error) {
      console.error('Failed to write file:', error);
      return { success: false, error: String(error) };
    }
  });

  createWindow();
  createTray();

  // 退出前销毁托盘，避免残留
  app.on('before-quit', () => {
    isQuiting = true;
    if (tray) {
      tray.destroy();
      tray = null;
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// 托盘常驻：所有窗口关闭后不自动退出，保持后台运行
app.on('window-all-closed', () => {
  // 不调用 app.quit()，由系统在托盘中保持运行
});
