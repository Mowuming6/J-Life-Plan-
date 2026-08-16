import React, { useState, useEffect, useRef } from 'react';
import { Timer, Pin, Monitor, Sun, Moon } from 'lucide-react';
import './styles/TaskWidget.css';
import * as petStorage from './utils/petStorage';

const TimerWidget: React.FC = () => {
  // Timer States (Pomodoro)
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(1500); // Default 25 mins Pomodoro
  const [timerMode, setTimerMode] = useState<'countdown' | 'stopwatch'>('countdown');
  const timerRef = useRef<any>(null);
  const [editingSegment, setEditingSegment] = useState<'h' | 'm' | 's' | null>(null); // Double click edit segment: 'h' | 'm' | 's' | null

  // Hover state — 仅当鼠标位于悬浮窗上方 20% 区域时才显示隐藏栏
  const [isHovered, setIsHovered] = useState(false);
  useEffect(() => {
      const onMove = (e: MouseEvent) => {
          const h = window.innerHeight;
          // 鼠标在窗口内且位于顶部 20% 区域时显示隐藏栏
          setIsHovered(e.clientY < h * 0.2);
      };
      const onLeave = () => setIsHovered(false);
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseleave', onLeave);
      return () => {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseleave', onLeave);
      };
  }, []);

  // Independent Theme State for Timer
  const [timerTheme, setTimerTheme] = useState<'light' | 'dark'>(() => {
      return (localStorage.getItem('timer_theme') as 'light' | 'dark') || 'light';
  });

  // Pin State (Always on Top vs Desktop Mode)
  const [isPinned, setIsPinned] = useState<boolean>(() => {
      const saved = localStorage.getItem('timer_pinned');
      return saved === null ? true : saved === 'true';
  });

  // 整窗不透明度（与便签悬浮窗共享，存 petStorage）
  const [winOpacity, setWinOpacity] = useState<number>(1);

  // 从文件存储加载应用设置
  useEffect(() => {
    petStorage.loadAppSettings().then(settings => {
      setWinOpacity(settings.floatWinOpacity);
    });

    // 监听来自其他窗口的设置变化（同步）
    const cleanup = window.electronAPI?.onAppSettingsChanged((settings) => {
      if (settings.floatWinOpacity !== undefined) setWinOpacity(settings.floatWinOpacity);
    });

    return () => cleanup?.();
  }, []);
  const [opacityDropdownOpen, setOpacityDropdownOpen] = useState(false);

  useEffect(() => {
      // Apply theme variables
      const root = document.documentElement;
      if (timerTheme === 'dark') {
          root.classList.add('dark-mode');
      } else {
          root.classList.remove('dark-mode');
      }
      localStorage.setItem('timer_theme', timerTheme);
  }, [timerTheme]);

  useEffect(() => {
      // Sync Pinned state to Electron Main Process
      window.electronAPI?.setTimerAlwaysOnTop(isPinned);
      localStorage.setItem('timer_pinned', isPinned ? 'true' : 'false');
  }, [isPinned]);

  useEffect(() => {
      // 应用整窗不透明度到根元素 CSS 变量（两悬浮窗共享）
      document.documentElement.style.setProperty('--win-opacity', String(winOpacity));
      petStorage.saveAppSettings({ floatWinOpacity: winOpacity });
      window.electronAPI?.broadcastAppSettings({ floatWinOpacity: winOpacity });
  }, [winOpacity]);

  // Drag States and Refs
  const [isDraggingTime, setIsDraggingTime] = useState(false);
  const dragStartY = useRef(0);
  const dragStartSeconds = useRef(0);
  const initialCountdownSeconds = useRef(1500); // Record the configured countdown target

  // 计时数字字号：跟随「窗口」实际宽度自适应（而非视口 vw），缩小窗口时数字可缩得更小
  const [timerNumFontSize, setTimerNumFontSize] = useState(48);
  useEffect(() => {
    const root = document.getElementById('root') || document.documentElement;
    const apply = (w: number) => {
      // 基于窗口宽度：下限 14px（缩到很小也能看清），上限 72px
      const size = Math.max(14, Math.min(72, w * 0.16));
      setTimerNumFontSize(size);
    };
    apply(root.clientWidth);
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? root.clientWidth;
      apply(w);
    });
    ro.observe(root);
    return () => ro.disconnect();
  }, []);

  // Log completed focus session to petStorage
  const logFocusSession = async (minutes: number) => {
      try {
          const settings = await petStorage.loadAppSettings();
          const history = settings.focusHistory || [];
          history.push({
              date: new Date().toISOString().split('T')[0], // yyyy-MM-dd
              duration: minutes
          });
          await petStorage.saveAppSettings({ focusHistory: history });
          window.electronAPI?.broadcastAppSettings({ focusHistory: history });
      } catch (e) {
          console.error('Failed to log focus session', e);
      }
  };

  useEffect(() => {
      // Pomodoro Ticking Loop
      if (isTimerRunning) {
          timerRef.current = setInterval(() => {
              setTimerSeconds((prev) => {
                  if (timerMode === 'stopwatch') {
                      return prev + 1; // Infinite stopwatch upwards
                  } else {
                      // Countdown downwards
                      if (prev <= 1) {
                          setIsTimerRunning(false);
                          clearInterval(timerRef.current!);

                          // Log completed focus session!
                          const completedMinutes = Math.round(initialCountdownSeconds.current / 60) || 25;
                          logFocusSession(completedMinutes);

                          // Spawns standard OS/top level alwaysOnTop alert notification!
                          window.electronAPI?.triggerScheduleAlert('🍅 番茄钟专注结束！', '该起来活动一下眼睛和身体啦！');
                          return initialCountdownSeconds.current; // Reset to user configured target!
                      }
                      return prev - 1;
                  }
              });
          }, 1000);
      } else {
          if (timerRef.current) clearInterval(timerRef.current);
      }

      return () => {
          if (timerRef.current) clearInterval(timerRef.current);
      };
  }, [isTimerRunning, timerMode]);

  // Global window listeners for mouse/touch movements during dragging
  useEffect(() => {
      const handleGlobalMouseMove = (e: MouseEvent) => {
          if (!isDraggingTime) return;
          const deltaY = dragStartY.current - e.clientY; // Positive when moving UP
          const deltaMinutes = Math.round(deltaY / 8);
          const newSeconds = Math.max(60, Math.min(10800, dragStartSeconds.current + deltaMinutes * 60)); // 1 min to 180 mins
          setTimerSeconds(newSeconds);
          initialCountdownSeconds.current = newSeconds;
      };

      const handleGlobalTouchMove = (e: TouchEvent) => {
          if (!isDraggingTime || !e.touches || !e.touches[0]) return;
          const deltaY = dragStartY.current - e.touches[0].clientY;
          const deltaMinutes = Math.round(deltaY / 8);
          const newSeconds = Math.max(60, Math.min(10800, dragStartSeconds.current + deltaMinutes * 60));
          setTimerSeconds(newSeconds);
          initialCountdownSeconds.current = newSeconds;
      };

      const handleGlobalMouseUp = () => {
          if (isDraggingTime) {
              setIsDraggingTime(false);
          }
      };

      if (isDraggingTime) {
          window.addEventListener('mousemove', handleGlobalMouseMove);
          window.addEventListener('mouseup', handleGlobalMouseUp);
          window.addEventListener('touchmove', handleGlobalTouchMove, { passive: false });
          window.addEventListener('touchend', handleGlobalMouseUp);
      }

      return () => {
          window.removeEventListener('mousemove', handleGlobalMouseMove);
          window.removeEventListener('mouseup', handleGlobalMouseUp);
          window.removeEventListener('touchmove', handleGlobalTouchMove);
          window.removeEventListener('touchend', handleGlobalMouseUp);
      };
  }, [isDraggingTime]);

  const handleDragStart = (clientY: number) => {
      if (isTimerRunning || timerMode !== 'countdown') return;
      setIsDraggingTime(true);
      dragStartY.current = clientY;
      dragStartSeconds.current = timerSeconds;
  };

  const handleWheel = (e: React.WheelEvent) => {
      if (isTimerRunning || timerMode !== 'countdown') return;
      e.preventDefault();
      const deltaMinutes = e.deltaY < 0 ? 1 : -1;
      const newSeconds = Math.max(60, Math.min(10800, timerSeconds + deltaMinutes * 60)); // 1 min to 180 mins
      setTimerSeconds(newSeconds);
      initialCountdownSeconds.current = newSeconds;
  };


  const handleEnd = () => {
      setIsTimerRunning(false);

      let elapsedSeconds = 0;
      if (timerMode === 'countdown') {
          elapsedSeconds = initialCountdownSeconds.current - timerSeconds;
      } else {
          elapsedSeconds = timerSeconds;
      }

      const elapsedMinutes = Math.round(elapsedSeconds / 60);
      if (elapsedMinutes >= 1) {
          logFocusSession(elapsedMinutes);
          alert(`🎉 恭喜！您成功完成了 ${elapsedMinutes} 分钟的专注，已为您记录入库！`);
      } else {
          // 时间过短（含未开始/刚点结束）：必须给出反馈，否则用户以为“结束”没反应
          alert(`⏱️ 专注时间过短（仅 ${elapsedSeconds} 秒），未达到记录标准，已为您重置计时器。`);
      }

      setTimerSeconds(timerMode === 'countdown' ? initialCountdownSeconds.current : 0);
  };

  const toggleTimer = () => {
      if (!isTimerRunning) {
          initialCountdownSeconds.current = timerSeconds;
      }
      setIsTimerRunning(!isTimerRunning);
  };

  // Resize handles mounted on #root so they sit at the actual window boundary
  useEffect(() => {
      const root = document.getElementById('root');
      if (!root) return;

      const rightHandle = document.createElement('div');
      rightHandle.className = 'resize-handle-right';
      root.appendChild(rightHandle);

      const bottomHandle = document.createElement('div');
      bottomHandle.className = 'resize-handle-bottom';
      root.appendChild(bottomHandle);

      const cornerHandle = document.createElement('div');
      cornerHandle.className = 'resize-handle-corner';
      root.appendChild(cornerHandle);

      let isResizing = false;
      let resizeType: 'right' | 'bottom' | 'corner' = 'right';
      let startX = 0;
      let startY = 0;

      const startResize = (e: MouseEvent, type: 'right' | 'bottom' | 'corner') => {
          e.preventDefault();
          e.stopPropagation();
          startX = e.clientX;
          startY = e.clientY;
          resizeType = type;
          isResizing = true;
          document.addEventListener('mousemove', doResize);
          document.addEventListener('mouseup', stopResize);
          document.body.style.cursor = type === 'right' ? 'ew-resize' :
                                       type === 'bottom' ? 'ns-resize' : 'nwse-resize';
      };

      const doResize = (e: MouseEvent) => {
          if (!isResizing) return;
          const deltaX = e.clientX - startX;
          const deltaY = e.clientY - startY;
          let resizeDeltaX = 0;
          let resizeDeltaY = 0;
          if (resizeType === 'right' || resizeType === 'corner') resizeDeltaX = deltaX;
          if (resizeType === 'bottom' || resizeType === 'corner') resizeDeltaY = deltaY;
          window.electronAPI?.resizeTimerWindowByDelta(resizeDeltaX, resizeDeltaY);
          startX = e.clientX;
          startY = e.clientY;
      };

      const stopResize = () => {
          isResizing = false;
          document.body.style.cursor = '';
          document.removeEventListener('mousemove', doResize);
          document.removeEventListener('mouseup', stopResize);
      };

      rightHandle.addEventListener('mousedown', (e) => startResize(e, 'right'));
      bottomHandle.addEventListener('mousedown', (e) => startResize(e, 'bottom'));
      cornerHandle.addEventListener('mousedown', (e) => startResize(e, 'corner'));

      return () => {
          if (root.contains(rightHandle)) root.removeChild(rightHandle);
          if (root.contains(bottomHandle)) root.removeChild(bottomHandle);
          if (root.contains(cornerHandle)) root.removeChild(cornerHandle);
          document.removeEventListener('mousemove', doResize);
          document.removeEventListener('mouseup', stopResize);
          document.body.style.cursor = '';
      };
  }, []);

  return (
    <div className="widget-container timer-widget" style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
        {/* HOVER-ONLY: header + mode selector — fades in on mouse-over */}
        <div className={`timer-top-controls${(isHovered || opacityDropdownOpen) ? ' hovered' : ''}${opacityDropdownOpen ? ' dropdown-open' : ''}`}>
            <div className="widget-header" style={{ padding: '6px 10px' }}>
                <span className="drag-region" style={{ fontWeight: 'bold', fontSize: '12px' }}>
                    <Timer size={13} style={{ marginRight: 4, verticalAlign: 'middle' }} />专注计时器
                </span>
                <div className="header-controls">
                    <button
                        className="view-toggle-btn"
                        onClick={() => setIsPinned(!isPinned)}
                        title={isPinned ? '当前模式: 悬浮在所有页面最上方（置顶），点击切换为贴在桌面背景上' : '当前模式: 贴在桌面背景上，点击切换为悬浮在所有页面最上方（置顶）'}
                        style={{ fontSize: '11px', marginRight: '2px' }}
                    >
                        {isPinned ? <Pin size={13} /> : <Monitor size={13} />}
                    </button>
                    <button
                        className="view-toggle-btn"
                        onClick={() => setTimerTheme(timerTheme === 'light' ? 'dark' : 'light')}
                        title={`当前模式: ${timerTheme === 'light' ? '白天' : '黑夜'}，点击切换`}
                        style={{ fontSize: '11px', marginRight: '2px' }}
                    >
                        {timerTheme === 'light' ? <Sun size={13} /> : <Moon size={13} />}
                    </button>
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                        <button
                            className="view-toggle-btn"
                            title="整窗不透明度"
                            onClick={(e) => { e.stopPropagation(); setOpacityDropdownOpen(o => !o); }}
                            style={{ fontSize: '11px', marginRight: '2px' }}
                        >
                            <span style={{ opacity: 0.7, fontSize: '13px', lineHeight: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', height: '13px', width: '13px', transform: 'translateY(1px)' }}>◐</span>
                        </button>
                        {opacityDropdownOpen && (
                            <>
                                <div style={{ position: 'fixed', inset: 0, zIndex: 200 }} onClick={() => setOpacityDropdownOpen(false)} />
                                <div
                                    className="view-dropdown-menu"
                                    style={{ position: 'absolute', top: 'calc(100% + 4px)', right: 0, minWidth: 140 }}
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', padding: '4px 6px 8px' }}>整窗不透明度</div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '0 6px 6px' }}>
                                        <input
                                            type="range"
                                            className="opacity-range"
                                            min={0.2}
                                            max={1}
                                            step={0.05}
                                            value={winOpacity}
                                            onChange={(e) => setWinOpacity(parseFloat(e.target.value))}
                                            style={{ flex: 1, height: '3px', cursor: 'pointer', '--value': `${((winOpacity - 0.2) / 0.8) * 100}%` } as React.CSSProperties}
                                        />
                                        <span style={{ fontSize: '11px', color: 'var(--text-color)', minWidth: 34, textAlign: 'right' }}>{Math.round(winOpacity * 100)}%</span>
                                    </div>
                                </div>
                            </>
                        )}
                    </div>

                    <button className="close-btn" style={{ fontSize: '11px' }} onClick={() => window.close()}>×</button>
                </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', padding: '3px 10px 5px', background: 'var(--card-bg)' }}>
                <div style={{ display: 'flex', gap: '4px', background: 'var(--hover-bg)', padding: '2px', borderRadius: '7px' }}>
                    <button
                        onClick={() => {
                            setIsTimerRunning(false);
                            setTimerMode('countdown');
                            setTimerSeconds(1500);
                            initialCountdownSeconds.current = 1500;
                        }}
                        style={{
                            padding: '2px 10px',
                            border: 'none',
                            background: timerMode === 'countdown' ? 'var(--card-bg)' : 'transparent',
                            color: timerMode === 'countdown' ? 'var(--primary-color)' : 'var(--text-secondary)',
                            fontSize: '10px',
                            fontWeight: 'bold',
                            borderRadius: '5px',
                            cursor: 'pointer'
                        }}
                    >
                        番茄倒计时
                    </button>
                    <button
                        onClick={() => {
                            setIsTimerRunning(false);
                            setTimerMode('stopwatch');
                            setTimerSeconds(0);
                        }}
                        style={{
                            padding: '2px 10px',
                            border: 'none',
                            background: timerMode === 'stopwatch' ? 'var(--card-bg)' : 'transparent',
                            color: timerMode === 'stopwatch' ? 'var(--primary-color)' : 'var(--text-secondary)',
                            fontSize: '10px',
                            fontWeight: 'bold',
                            borderRadius: '5px',
                            cursor: 'pointer'
                        }}
                    >
                        专注正计时
                    </button>
                </div>
            </div>
        </div>

        {/* ALWAYS VISIBLE: adaptive timer digits + action buttons */}
        <div className="timer-body">
            {(() => {
                const h = Math.floor(timerSeconds / 3600);
                const m = Math.floor((timerSeconds % 3600) / 60);
                const s = timerSeconds % 60;
                const pad = (num: number) => `${num < 10 ? '0' : ''}${num}`;

                const segmentInputStyle: React.CSSProperties = {
                    width: '2.5ch',
                    fontSize: '1em',
                    textAlign: 'center',
                    fontWeight: 'bold',
                    background: 'var(--hover-bg)',
                    color: 'var(--text-color)',
                    border: '1.5px solid var(--primary-color, #000000)',
                    borderRadius: '6px',
                    fontFamily: 'monospace',
                    outline: 'none',
                    padding: '2px',
                    boxSizing: 'border-box',
                    margin: '0 2px'
                };

                // Show hours only if h > 0, OR if we are in countdown mode and not running (so users can set hours!)
                const showHours = h > 0 || (timerMode === 'countdown' && !isTimerRunning);

                return (
                    <div
                        onWheel={handleWheel}
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: `${timerNumFontSize}px`,
                            fontWeight: 800,
                            letterSpacing: '-1px',
                            fontFamily: 'monospace',
                            textShadow: '0 4px 10px rgba(0,0,0,0.1)',
                            cursor: (!isTimerRunning && timerMode === 'countdown') ? 'ns-resize' : 'default',
                            userSelect: 'none',
                        }}
                    >
                        {/* Hours segment */}
                        {showHours && (
                            <>
                                {editingSegment === 'h' ? (
                                    <input
                                        type="number"
                                        min="0"
                                        max="99"
                                        defaultValue={h}
                                        autoFocus
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                                const val = parseInt((e.target as HTMLInputElement).value);
                                                if (!isNaN(val) && val >= 0 && val <= 99) {
                                                    const newSecs = val * 3600 + m * 60 + s;
                                                    setTimerSeconds(newSecs);
                                                    initialCountdownSeconds.current = newSecs;
                                                }
                                                setEditingSegment(null);
                                            } else if (e.key === 'Escape') {
                                                setEditingSegment(null);
                                            }
                                        }}
                                        onBlur={(e) => {
                                            const val = parseInt(e.target.value);
                                            if (!isNaN(val) && val >= 0 && val <= 99) {
                                                const newSecs = val * 3600 + m * 60 + s;
                                                setTimerSeconds(newSecs);
                                                initialCountdownSeconds.current = newSecs;
                                            }
                                            setEditingSegment(null);
                                        }}
                                        style={segmentInputStyle}
                                    />
                                ) : (
                                    <span
                                        onDoubleClick={() => {
                                            if (!isTimerRunning && timerMode === 'countdown') {
                                                setEditingSegment('h');
                                            }
                                        }}
                                        title={(!isTimerRunning && timerMode === 'countdown') ? "双击编辑小时数" : undefined}
                                        style={{ cursor: (!isTimerRunning && timerMode === 'countdown') ? 'pointer' : 'default' }}
                                    >
                                        {pad(h)}
                                    </span>
                                )}
                                <span style={{ margin: '0 2px', fontSize: '0.72em', opacity: 0.8 }}>:</span>
                            </>
                        )}

                        {/* Minutes segment */}
                        {editingSegment === 'm' ? (
                            <input
                                type="number"
                                min="0"
                                max="59"
                                defaultValue={m}
                                autoFocus
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        const val = parseInt((e.target as HTMLInputElement).value);
                                        if (!isNaN(val) && val >= 0 && val <= 59) {
                                            const newSecs = h * 3600 + val * 60 + s;
                                            setTimerSeconds(newSecs);
                                            initialCountdownSeconds.current = newSecs;
                                        }
                                        setEditingSegment(null);
                                    } else if (e.key === 'Escape') {
                                        setEditingSegment(null);
                                    }
                                }}
                                onBlur={(e) => {
                                    const val = parseInt(e.target.value);
                                    if (!isNaN(val) && val >= 0 && val <= 59) {
                                        const newSecs = h * 3600 + val * 60 + s;
                                        setTimerSeconds(newSecs);
                                        initialCountdownSeconds.current = newSecs;
                                    }
                                    setEditingSegment(null);
                                }}
                                style={segmentInputStyle}
                            />
                        ) : (
                            <span
                                onMouseDown={(e) => {
                                    if (e.detail === 1) {
                                        handleDragStart(e.clientY);
                                    }
                                }}
                                onTouchStart={(e) => {
                                    if (e.touches && e.touches[0]) {
                                        handleDragStart(e.touches[0].clientY);
                                    }
                                }}
                                onDoubleClick={() => {
                                    if (!isTimerRunning && timerMode === 'countdown') {
                                        setEditingSegment('m');
                                    }
                                }}
                                title={(!isTimerRunning && timerMode === 'countdown') ? "双击编辑分钟数 / 上下拉动增减" : undefined}
                                style={{ cursor: (!isTimerRunning && timerMode === 'countdown') ? 'pointer' : 'default' }}
                            >
                                {pad(m)}
                            </span>
                        )}

                        <span style={{ margin: '0 2px', fontSize: '0.72em', opacity: 0.8 }}>:</span>

                        {/* Seconds segment */}
                        {editingSegment === 's' ? (
                            <input
                                type="number"
                                min="0"
                                max="59"
                                defaultValue={s}
                                autoFocus
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        const val = parseInt((e.target as HTMLInputElement).value);
                                        if (!isNaN(val) && val >= 0 && val <= 59) {
                                            const newSecs = h * 3600 + m * 60 + val;
                                            setTimerSeconds(newSecs);
                                            initialCountdownSeconds.current = newSecs;
                                        }
                                        setEditingSegment(null);
                                    } else if (e.key === 'Escape') {
                                        setEditingSegment(null);
                                    }
                                }}
                                onBlur={(e) => {
                                    const val = parseInt(e.target.value);
                                    if (!isNaN(val) && val >= 0 && val <= 59) {
                                        const newSecs = h * 3600 + m * 60 + val;
                                        setTimerSeconds(newSecs);
                                        initialCountdownSeconds.current = newSecs;
                                    }
                                    setEditingSegment(null);
                                }}
                                style={segmentInputStyle}
                            />
                        ) : (
                            <span
                                onDoubleClick={() => {
                                    if (!isTimerRunning && timerMode === 'countdown') {
                                        setEditingSegment('s');
                                    }
                                }}
                                title={(!isTimerRunning && timerMode === 'countdown') ? "双击编辑秒数" : undefined}
                                style={{ cursor: (!isTimerRunning && timerMode === 'countdown') ? 'pointer' : 'default' }}
                            >
                                {pad(s)}
                            </span>
                        )}
                    </div>
                );
            })()}

            <div style={{ display: 'flex', gap: '6px', width: '100%' }}>
                <button
                    onClick={toggleTimer}
                    style={{
                        flex: 1,
                        padding: '4px 0',
                        borderRadius: '7px',
                        border: 'none',
                        background: isTimerRunning ? '#ffebee' : 'var(--primary-color, #000000)',
                        color: isTimerRunning ? 'white' : 'var(--on-ink, #ffffff)',
                        fontWeight: 'bold',
                        cursor: 'pointer',
                        fontSize: '10px',
                        transition: 'all 0.2s',
                        height: '26px',
                        boxSizing: 'border-box',
                        textAlign: 'center'
                    }}
                >
                    {isTimerRunning ? '暂停' : '开始'}
                </button>
                <button
                    onClick={handleEnd}
                    style={{
                        flex: 1,
                        padding: '4px 0',
                        borderRadius: '7px',
                        border: '1.5px solid var(--accent-color, #ef4444)',
                        background: 'rgba(239, 68, 68, 0.1)',
                        color: 'var(--accent-color, #ef4444)',
                        fontWeight: 'bold',
                        cursor: 'pointer',
                        fontSize: '10px',
                        transition: 'all 0.2s',
                        height: '26px',
                        boxSizing: 'border-box',
                        textAlign: 'center'
                    }}
                    title="手动结束并保存已专注的时长"
                >
                    结束
                </button>
            </div>
        </div>
    </div>
  );
};

export default TimerWidget;
