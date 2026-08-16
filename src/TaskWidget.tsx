import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { format, parseISO } from 'date-fns';
import { Layout, Pin, Monitor, Sun, Moon, List, LayoutGrid, Calendar, CalendarClock } from 'lucide-react';
import './styles/TaskWidget.css';
import { QUADRANT_COLORS, QUADRANT_LABELS } from './quadrantColors';
import arrowDownIcon from './assets/icon/general/arrow-down-01-stroke-rounded.svg';
import wCheckmarkIcon from './assets/icon/sche/checkmark-circle-03-stroke-rounded.svg';
import * as petStorage from './utils/petStorage';

const SvgIcon = ({ src, size = 16, style }: { src: string; size?: number; style?: React.CSSProperties }) => (
  <span style={{
    display: 'inline-block', flexShrink: 0,
    width: `${size}px`, height: `${size}px`,
    backgroundColor: 'currentColor',
    WebkitMaskImage: `url(${src})`, maskImage: `url(${src})`,
    WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
    WebkitMaskSize: 'contain', maskSize: 'contain',
    WebkitMaskPosition: 'center', maskPosition: 'center',
    verticalAlign: 'middle',
    ...style,
  }} />
);

interface Task {
    id: string;
    title: string;
    icon?: string;
    quadrant: 'urgent-important' | 'urgent-not-important' | 'important-not-urgent' | 'not-important-not-urgent';
    completed: boolean;
    date: string;
    startTime?: string;
    endTime?: string;
    repeat?: any;
    parentId?: string;
    subTasks?: { id: string; title: string; completed: boolean }[];
}

// Adaptive ring chart — fills its container via viewBox SVG
const MiniRingChart = ({ percentage, color = '#000000', label, fontSize }: { percentage: number; color?: string; label?: string | number; fontSize?: string }) => {
  const R = 10;
  const C = 14;
  const STROKE = 1.2;
  const circ = 2 * Math.PI * R;
  const offset = circ * (1 - Math.max(0, Math.min(100, percentage)) / 100);
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <svg viewBox="0 0 28 28" width="100%" height="100%" style={{ display: 'block', transform: 'rotate(-90deg)', opacity: 0.5 }}>
        <circle cx={C} cy={C} r={R} stroke="rgba(0,0,0,0.06)" strokeWidth={STROKE} fill="none" />
        <circle cx={C} cy={C} r={R} stroke={color} strokeWidth={STROKE} fill="none"
          strokeDasharray={circ} strokeDashoffset={offset} strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 0.5s ease' }}
        />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ fontSize: fontSize ?? 'clamp(6px, min(4cqw, 4vh), 8px)', fontWeight: 'normal', color: 'var(--text-color, #333)', lineHeight: 1 }}>
          {label}
        </span>
      </div>
    </div>
  );
};

const TaskWidget: React.FC = () => {
    const [tasks, setTasks] = useState<Task[]>([]);
    const taskListRef = useRef<HTMLDivElement>(null);
    const quadrantViewRef = useRef<HTMLDivElement>(null);
    const prevPositions = useRef<Map<string, number>>(new Map());
    const [selectedDate, setSelectedDate] = useState<string>(format(new Date(), 'yyyy-MM-dd'));
    const [viewMode, setViewMode] = useState<'list' | 'quadrant' | 'month' | 'schedule' | 'combo'>('list');
    const [comboLeftMode, setComboLeftMode] = useState<'list' | 'quadrant' | 'schedule'>('list');
    const [isComboModeDropdownOpen, setIsComboModeDropdownOpen] = useState(false);
    const [isViewDropdownOpen, setIsViewDropdownOpen] = useState(false);
    const [dropdownPos, setDropdownPos] = useState({ top: 0, right: 0 });
    const viewDropdownBtnRef = useRef<HTMLButtonElement>(null);
    const [comboSplitRatio, setComboSplitRatio] = useState(0.55);
    const [comboCalSide, setComboCalSide] = useState<'left' | 'right'>('right');
    const [isDraggingDivider, setIsDraggingDivider] = useState(false);
    const comboContainerRef = useRef<HTMLDivElement>(null);
    const scheduleScrollRef = useRef<HTMLDivElement>(null);

    // Schedule view: resizable split + subtask expand state
    const [scheduleSplitRatio, setScheduleSplitRatio] = useState(0.68);
    const [scheduleSplitDragging, setScheduleSplitDragging] = useState(false);
    const scheduleContainerRef = useRef<HTMLDivElement>(null);
    const [expandedWidgetTaskIds, setExpandedWidgetTaskIds] = useState<Set<string>>(new Set());

    // Month cursor + picker state for the "月历" view
    const [monthCursor, setMonthCursor] = useState<Date>(() => new Date());
    const [monthPickerOpen, setMonthPickerOpen] = useState(false);
    const [monthPickerYear, setMonthPickerYear] = useState<number>(() => new Date().getFullYear());

    // Month cursor + picker state for the combo view's mini calendar
    const [comboCursor, setComboCursor] = useState<Date>(() => new Date());
    const [comboPickerOpen, setComboPickerOpen] = useState(false);
    const [comboPickerYear, setComboPickerYear] = useState<number>(() => new Date().getFullYear());

    useEffect(() => {
        if (!scheduleSplitDragging) return;
        const handleMove = (e: MouseEvent) => {
            const el = scheduleContainerRef.current;
            if (!el) return;
            const rect = el.getBoundingClientRect();
            const ratio = (e.clientX - rect.left) / rect.width;
            setScheduleSplitRatio(Math.max(0.35, Math.min(0.85, ratio)));
        };
        const handleUp = () => setScheduleSplitDragging(false);
        document.addEventListener('mousemove', handleMove);
        document.addEventListener('mouseup', handleUp);
        return () => {
            document.removeEventListener('mousemove', handleMove);
            document.removeEventListener('mouseup', handleUp);
        };
    }, [scheduleSplitDragging]);

    const handleWidgetAsideDrop = (e: React.DragEvent, targetId: string) => {
        e.preventDefault();
        e.stopPropagation();
        const draggedId = e.dataTransfer.getData('taskId');
        if (!draggedId || draggedId === targetId) return;
        setTasks(prev => {
            const arr = [...prev];
            const from = arr.findIndex(t => t.id === draggedId);
            if (from === -1) return prev;
            const moved = { ...arr[from] };
            delete moved.startTime;
            delete moved.endTime;
            arr.splice(from, 1);
            let to = arr.findIndex(t => t.id === targetId);
            if (to === -1) to = arr.length;
            arr.splice(to, 0, moved);
            return arr;
        });
    };


    // Independent Widget Theme State
    const [widgetTheme, setWidgetTheme] = useState<'light' | 'dark'>(() => {
        return (localStorage.getItem('widget_theme') as 'light' | 'dark') || 'light';
    });

    // Pin State (Always on Top vs Desktop Mode)
    const [isPinned, setIsPinned] = useState<boolean>(() => {
        const saved = localStorage.getItem('widget_pinned');
        return saved === null ? true : saved === 'true'; // Default true (legacy behavior)
    });

  // 整窗不透明度（与计时器悬浮窗共享，存 petStorage）
  const [winOpacity, setWinOpacity] = useState<number>(1);
  const [opacityDropdownOpen, setOpacityDropdownOpen] = useState(false);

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




    useEffect(() => {
        // Apply independent widget theme
        const root = document.documentElement;
        if (widgetTheme === 'dark') {
            root.classList.add('dark-mode');
        } else {
            root.classList.remove('dark-mode');
        }
        localStorage.setItem('widget_theme', widgetTheme);
    }, [widgetTheme]);

    useEffect(() => {
        // Sync Pinned state to Electron Main Process
        window.electronAPI?.setWidgetAlwaysOnTop(isPinned);
        localStorage.setItem('widget_pinned', isPinned ? 'true' : 'false');
    }, [isPinned]);

    useEffect(() => {
        // 应用整窗不透明度到根元素 CSS 变量（两悬浮窗共享）
        document.documentElement.style.setProperty('--win-opacity', String(winOpacity));
        petStorage.saveAppSettings({ floatWinOpacity: winOpacity });
        window.electronAPI?.broadcastAppSettings({ floatWinOpacity: winOpacity });
    }, [winOpacity]);

    useEffect(() => {
        if (!isViewDropdownOpen) return;
        const handleClick = () => setIsViewDropdownOpen(false);
        document.addEventListener('click', handleClick);
        return () => document.removeEventListener('click', handleClick);
    }, [isViewDropdownOpen]);

    useEffect(() => {
        if (!isDraggingDivider) return;
        const handleMove = (e: MouseEvent) => {
            if (!comboContainerRef.current) return;
            const rect = comboContainerRef.current.getBoundingClientRect();
            const ratio = Math.max(0.28, Math.min(0.72, (e.clientX - rect.left) / rect.width));
            // When cal is on the left, dragging right shrinks task list → invert
            setComboSplitRatio(comboCalSide === 'left' ? 1 - ratio : ratio);
        };
        const handleUp = () => setIsDraggingDivider(false);
        document.addEventListener('mousemove', handleMove);
        document.addEventListener('mouseup', handleUp);
        return () => {
            document.removeEventListener('mousemove', handleMove);
            document.removeEventListener('mouseup', handleUp);
        };
    }, [isDraggingDivider, comboCalSide]);

    useEffect(() => {
        if (viewMode !== 'schedule') return;
        const raf = requestAnimationFrame(() => {
            if (!scheduleScrollRef.current) return;
            const now = new Date();
            const scrollTo = Math.max(0, (now.getHours() - 1.5) * 44);
            scheduleScrollRef.current.scrollTop = scrollTo;
        });
        return () => cancelAnimationFrame(raf);
    }, [viewMode, selectedDate]);

    useEffect(() => {
        // Initial sync listener
        const cleanup = window.electronAPI?.onUpdateTaskData((data) => {
            if (data && data.tasks) {
                setTasks(data.tasks);
            }
        });

        // Request data initially
        window.electronAPI?.requestTaskData();

        // Add right-click menu for closing widget
        const handleContextMenu = (e: MouseEvent) => {
            e.preventDefault();
            if (window.confirm('确定要关闭任务挂件吗？')) {
                window.electronAPI?.toggleWidgetWindow(false);
            }
        };

        window.addEventListener('contextmenu', handleContextMenu);

        return () => {
            cleanup && cleanup();
            window.removeEventListener('contextmenu', handleContextMenu);
        };
    }, []);

    const capturePositions = () => {
        const container = taskListRef.current ?? quadrantViewRef.current;
        if (!container) return;
        const map = new Map<string, number>();
        container.querySelectorAll<HTMLElement>('[data-task-id]').forEach(el => {
            map.set(el.dataset.taskId!, el.getBoundingClientRect().top);
        });
        prevPositions.current = map;
    };

    useLayoutEffect(() => {
        const container = taskListRef.current ?? quadrantViewRef.current;
        if (!container || prevPositions.current.size === 0) return;
        const els = container.querySelectorAll<HTMLElement>('[data-task-id]');
        els.forEach(el => {
            const prev = prevPositions.current.get(el.dataset.taskId!);
            if (prev === undefined) return;
            const delta = prev - el.getBoundingClientRect().top;
            if (delta === 0) return;
            el.style.transition = 'none';
            el.style.transform = `translateY(${delta}px)`;
        });
        prevPositions.current = new Map();
        requestAnimationFrame(() => requestAnimationFrame(() => {
            els.forEach(el => {
                el.style.transition = 'transform 0.38s cubic-bezier(0.4, 0, 0.2, 1)';
                el.style.transform = '';
            });
        }));
    });

    const toggleTask = (task: Task) => {
        window.electronAPI?.sendWidgetAction({ type: 'toggle-task', taskId: task.id });
        capturePositions();
        setTasks(prev => prev.map(t => t.id === task.id ? { ...t, completed: !t.completed } : t));
    };

    const displayTasksForSelectedDate = tasks.filter(t => t.date === selectedDate || t.id.includes(selectedDate));

    const sortedTasks = [...displayTasksForSelectedDate].sort((a, b) => {
        if (a.completed === b.completed) return 0;
        return a.completed ? 1 : -1;
    });

    const renderTaskItem = (task: Task) => (
        <div key={task.id} data-task-id={task.id} className={`widget-task ${task.completed ? 'completed' : ''}`}>
            <span
                onClick={() => toggleTask(task)}
                style={{ cursor: 'pointer', flexShrink: 0, display: 'inline-flex', alignItems: 'center' }}
            >
                {task.completed
                    ? <SvgIcon src={wCheckmarkIcon} size={14} style={{ width: 'clamp(10px, 3.6vw, 14px)', height: 'clamp(10px, 3.6vw, 14px)', color: QUADRANT_COLORS[task.quadrant] }} />
                    : <span style={{ width: 'clamp(9px, 3.2vw, 12px)', height: 'clamp(9px, 3.2vw, 12px)', borderRadius: '50%', border: `1.5px solid ${QUADRANT_COLORS[task.quadrant]}`, display: 'inline-block', flexShrink: 0 }} />
                }
            </span>
            <span
                className="widget-task-text"
                style={{ color: task.completed ? '#999' : QUADRANT_COLORS[task.quadrant] }}
            >
                {task.icon} {task.title}
            </span>
        </div>
    );

    // View-mode icons with consistent stroke weight (lucide, strokeWidth=2)
    const getViewIcon = (mode: string) => {
        const sw = 2;
        switch (mode) {
            case 'list': return <List size={13} strokeWidth={sw} />;
            case 'quadrant': return <LayoutGrid size={13} strokeWidth={sw} />;
            case 'month': return <Calendar size={13} strokeWidth={sw} />;
            case 'schedule': return <CalendarClock size={13} strokeWidth={sw} />;
            case 'combo': return <Layout size={13} strokeWidth={sw} />;
            default: return <List size={13} strokeWidth={sw} />;
        }
    };

    // Shared date navigation (used by list / quadrant / schedule top bars)
    const navigateDate = (delta: number) => {
        const d = new Date(parseISO(selectedDate));
        d.setDate(d.getDate() + delta);
        setSelectedDate(format(d, 'yyyy-MM-dd'));
    };
    const renderDateNav = () => {
        const selDate = parseISO(selectedDate);
        const todayStr = format(new Date(), 'yyyy-MM-dd');
        const isToday = selectedDate === todayStr;
        const DAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];
        return (
            <div className="schedule-day-nav">
                <button className="schedule-nav-btn" onClick={() => navigateDate(-1)}>‹</button>
                <span className="schedule-nav-date">
                    {isToday ? '今天' : format(selDate, 'M月d日')}
                    <span style={{ marginLeft: '4px', opacity: 0.55, fontSize: '10px' }}>周{DAY_LABELS[selDate.getDay()]}</span>
                </span>
                <button className="schedule-nav-btn" onClick={() => navigateDate(1)}>›</button>
            </div>
        );
    };

    const renderList = () => (
        <>
            {renderDateNav()}
            <div className="widget-list" ref={taskListRef}>
                {sortedTasks.length === 0 ? (
                    <div className="empty-widget">暂无计划</div>
                ) : (
                    sortedTasks.map(renderTaskItem)
                )}
            </div>
        </>
    );

    const renderQuadrantView = () => {
        const grouped = sortedTasks.reduce((acc, task) => {
            if (!acc[task.quadrant]) acc[task.quadrant] = [];
            acc[task.quadrant].push(task);
            return acc;
        }, {} as Record<string, Task[]>);

        const quadrants: Array<keyof typeof QUADRANT_LABELS> = [
            'urgent-not-important', 'urgent-important', 'important-not-urgent', 'not-important-not-urgent'
        ];

        return (
            <>
            {renderDateNav()}
            <div className="widget-list quadrant-view" ref={quadrantViewRef}>
                {quadrants.map(q => {
                    const qTasks = grouped[q] || [];
                    return (
                        <div key={q} className={`quadrant-group ${q}`}>
                            <div className="quadrant-title" style={{ color: QUADRANT_COLORS[q] }}>
                                {QUADRANT_LABELS[q]}
                            </div>
                            <div className="quadrant-items">
                                {qTasks.length > 0 ? (
                                    qTasks.map(renderTaskItem)
                                ) : (
                                    <div className="empty-quadrant-text">无</div>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
            </>
        );
    };

    const renderMonthView = () => {
        const year = monthCursor.getFullYear();
        const month = monthCursor.getMonth();
        const firstDay = new Date(year, month, 1);
        const lastDay = new Date(year, month + 1, 0);
        const startDate = new Date(firstDay);
        startDate.setDate(startDate.getDate() - ((startDate.getDay() + 6) % 7));

        const days: { date: Date; isCurrentMonth: boolean; tasks: Task[] }[] = [];
        for (let i = 0; i < 42; i++) {
            const d = new Date(startDate);
            d.setDate(d.getDate() + i);
            const dateStr = format(d, 'yyyy-MM-dd');
            const dayTasks = tasks.filter(t => t.date === dateStr || t.id.includes(dateStr));
            days.push({
                date: d,
                isCurrentMonth: d.getMonth() === month,
                tasks: dayTasks
            });
            if (d > lastDay && d.getDay() === 0) break;
        }

        const monthLabel = format(monthCursor, 'yyyy年M月');
        const now = new Date();
        const todayM = now.getMonth();
        const todayY = now.getFullYear();

        const monthPicker = monthPickerOpen && (
            <>
                <div style={{ position: 'fixed', inset: 0, zIndex: 199 }} onClick={() => setMonthPickerOpen(false)} />
                <div className="month-picker-pop" style={{
                    position: 'absolute', top: '100%', left: '50%', transform: 'translateX(-50%)',
                    marginTop: 6, zIndex: 200, background: 'var(--card-bg)', border: '1px solid var(--border-color)',
                    borderRadius: 10, padding: 10, boxShadow: 'var(--popup-shadow)',
                    width: 'min(280px, calc(100% - 12px))',
                    containerType: 'inline-size',
                    backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)',
                }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2.7cqw' }}>
                        <button className="schedule-nav-btn" onClick={() => setMonthPickerYear(p => p - 1)}>‹</button>
                        <span style={{ fontSize: '5cqw', fontWeight: 700, color: 'var(--text-color)' }}>{monthPickerYear}年</span>
                        <button className="schedule-nav-btn" onClick={() => setMonthPickerYear(p => p + 1)}>›</button>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1.8cqw' }}>
                        {Array.from({ length: 12 }, (_, i) => i + 1).map(m => {
                            const active = year === monthPickerYear && month === m - 1;
                            const isNow = todayY === monthPickerYear && todayM === m - 1;
                            return (
                                <button
                                    key={m}
                                    onClick={() => { setMonthCursor(new Date(monthPickerYear, m - 1, 1)); setMonthPickerOpen(false); }}
                                    style={{
                                        padding: '1.8cqw 0', fontSize: '4.5cqw', fontWeight: 600, cursor: 'pointer',
                                        border: '1px solid var(--border-color)', borderRadius: '1.8cqw',
                                        background: active ? 'var(--primary-color, #3b82f6)' : 'transparent',
                                        color: active ? 'var(--card-bg)' : 'var(--text-color)',
                                        outline: isNow && !active ? '1px dashed var(--ink)' : 'none',
                                        outlineOffset: -1,
                                    }}
                                >{m}月</button>
                            );
                        })}
                    </div>
                </div>
            </>
        );

        return (
            <div className="widget-list month-view">
                <div className="month-view-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, position: 'relative' }}>
                    <button className="schedule-nav-btn" onClick={() => setMonthCursor(d => new Date(d.getFullYear(), d.getMonth() - 1, 1))}>‹</button>
                    <span
                        onClick={() => { setMonthPickerYear(monthCursor.getFullYear()); setMonthPickerOpen(o => !o); }}
                        style={{ cursor: 'pointer', userSelect: 'none' }}
                        title="点击切换年月"
                    >
                        {monthLabel}
                    </span>
                    <button className="schedule-nav-btn" onClick={() => setMonthCursor(d => new Date(d.getFullYear(), d.getMonth() + 1, 1))}>›</button>
                    {monthPicker}
                </div>
                {/* Weekday header row — fixed height */}
                <div className="month-view-weekdays">
                    {['一', '二', '三', '四', '五', '六', '日'].map(d => (
                        <div key={d} className="month-view-weekday">{d}</div>
                    ))}
                </div>
                {/* Date rows — stretch to fill remaining height */}
                <div className="month-view-dates">
                    {days.map((day, i) => {
                        const isToday = format(day.date, 'yyyy-MM-dd') === format(now, 'yyyy-MM-dd');
                        const isSelected = format(day.date, 'yyyy-MM-dd') === selectedDate;
                        const completedCount = day.tasks.filter(t => t.completed).length;
                        const totalCount = day.tasks.length;
                        const ratio = totalCount > 0 ? (completedCount / totalCount) * 100 : 0;
                        return (
                            <div
                                key={i}
                                className={`month-view-day ${!day.isCurrentMonth ? 'other-month' : ''} ${isToday ? 'today' : ''} ${isSelected && !isToday ? 'selected' : ''}`}
                                onClick={() => { setSelectedDate(format(day.date, 'yyyy-MM-dd')); }}
                                onDoubleClick={() => { setSelectedDate(format(day.date, 'yyyy-MM-dd')); setViewMode('list'); }}
                                style={{ cursor: 'pointer' }}
                                title={`${format(day.date, 'M月d日')}: ${completedCount}/${totalCount}`}
                            >
                                {totalCount > 0
                                    ? <div style={{ width: 'min(calc(100% - 4px), 40px)', maxHeight: 'calc(100% - 10px)', aspectRatio: '1', flexShrink: 0 }}>
                                          <MiniRingChart percentage={ratio} color="var(--primary-color, #000000)" label={format(day.date, 'd')} fontSize="clamp(6px, min(5cqw, 5vh), 12px)" />
                                      </div>
                                    : <span className="month-view-day-num">{format(day.date, 'd')}</span>
                                }
                                <div style={{ display: 'flex', gap: '1px', marginTop: '3px', justifyContent: 'center', minHeight: '3px', flexShrink: 0 }}>
                                    {day.tasks.slice(0, 3).map((t, idx) => (
                                        <div key={idx} style={{ width: 'clamp(2px, min(0.9cqw, 1vh), 3.5px)', height: 'clamp(2px, min(0.9cqw, 1vh), 3.5px)', borderRadius: '50%', background: QUADRANT_COLORS[t.quadrant], opacity: t.completed ? 0.35 : 1, flexShrink: 0 }} />
                                    ))}
                                    {day.tasks.length > 3 && <div style={{ fontSize: 'clamp(4px, min(3.5cqw, 3.5vh), 7px)', lineHeight: '3px', color: 'var(--text-secondary)' }}>+</div>}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        );
    };

    const renderScheduleView = (compact = false) => {
        const HOUR_HEIGHT = compact ? 28 : 44;
        const TOTAL_HEIGHT = 24 * HOUR_HEIGHT;
        const todayStr = format(new Date(), 'yyyy-MM-dd');
        const isToday = selectedDate === todayStr;
        const now = new Date();
        const currentHour = now.getHours() + now.getMinutes() / 60;
        const selDate = parseISO(selectedDate);

        const selTasks = tasks.filter(t => t.date === selectedDate || t.id.includes(selectedDate));
        const scheduled = selTasks.filter(t => t.startTime && t.endTime);
        const unscheduled = selTasks.filter(t => !t.startTime || !t.endTime);

        const axisWidth = compact ? 26 : 36;
        const hourStep = compact ? 6 : 3;
        const hourLabels: number[] = [];
        for (let h = 0; h < 24; h += hourStep) hourLabels.push(h);

        const navigate = (delta: number) => {
            const d = new Date(selDate);
            d.setDate(d.getDate() + delta);
            setSelectedDate(format(d, 'yyyy-MM-dd'));
        };

        const DAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

        const renderAsideItem = (t: Task, compact: boolean) => {
            const color = QUADRANT_COLORS[t.quadrant];
            const subTasks = t.subTasks || [];
            const completedSubs = subTasks.filter(s => s.completed).length;
            const totalSubs = subTasks.length;
            const isExpanded = expandedWidgetTaskIds.has(t.id);
            return (
                <div
                    key={t.id}
                    className={`schedule-aside-item${t.completed ? ' completed' : ''}${isExpanded ? ' expanded' : ''}`}
                    draggable
                    onDragStart={(e) => { e.dataTransfer.setData('taskId', t.id); e.dataTransfer.effectAllowed = 'move'; }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => handleWidgetAsideDrop(e, t.id)}
                    style={{ padding: compact ? '3px 2px' : undefined, gap: 'var(--ws-gap)', flexDirection: 'column', alignItems: 'stretch' }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', gap: compact ? 3 : 4, width: '100%' }}>
                        <span onClick={() => toggleTask(t)} style={{ cursor: 'pointer', flexShrink: 0 }}>
                            {t.completed
                                ? <SvgIcon src={wCheckmarkIcon} size={10} style={{ width: 'var(--ws-check)', height: 'var(--ws-check)', color }} />
                                : <span style={{ width: 'var(--ws-check)', height: 'var(--ws-check)', borderRadius: '50%', border: `1.5px solid ${color}`, display: 'inline-block' }} />
                            }
                        </span>
                        <span style={{ fontSize: compact ? 'clamp(8px, 2.2vw, 10px)' : 'clamp(9px, 2.5vw, 12px)' }}>{t.icon}</span>
                        <span className="schedule-aside-title" style={{ fontSize: compact ? 'clamp(8px, 2.2vw, 10px)' : 'clamp(9px, 2.5vw, 12px)', color: 'var(--text-color)', textDecoration: t.completed ? 'line-through' : 'none' }}>
                            {t.title}
                        </span>
                        {totalSubs > 0 && (
                            <span
                                onClick={(e) => { e.stopPropagation(); setExpandedWidgetTaskIds(prev => { const n = new Set(prev); if (n.has(t.id)) n.delete(t.id); else n.add(t.id); return n; }); }}
                                style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 'calc(var(--ws-gap) * 0.5)', fontSize: compact ? 'clamp(7px, 1.6vw, 9px)' : 'clamp(9px, 2.2vw, 11px)', fontWeight: 700, background: completedSubs === totalSubs ? 'rgba(148,163,184,0.18)' : `${color}22`, color: completedSubs === totalSubs ? 'var(--text-color)' : color, padding: '1px 4px', borderRadius: 6, cursor: 'pointer', userSelect: 'none', flexShrink: 0, whiteSpace: 'nowrap' }}
                                title="查看子计划"
                            >
                                <span>{completedSubs}/{totalSubs}</span>
                                <SvgIcon src={arrowDownIcon} size={8} style={{ width: 'calc(var(--ws-check) * 0.6)', height: 'calc(var(--ws-check) * 0.6)', transform: isExpanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
                            </span>
                        )}
                    </div>
                    {isExpanded && totalSubs > 0 && (
                        <div style={{ marginTop: 4, borderTop: '1px dashed var(--border-color)', paddingTop: 4, display: 'flex', flexDirection: 'column', gap: 2 }}>
                            {subTasks.map(st => (
                                <div key={st.id} style={{ display: 'flex', alignItems: 'center', gap: 'var(--ws-gap)', padding: '1px 2px', borderRadius: 4 }} onMouseEnter={e => e.currentTarget.style.background = 'var(--hover-bg)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                                    <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                        {st.completed
                                            ? <SvgIcon src={wCheckmarkIcon} size={9} style={{ width: 'calc(var(--ws-check) * 0.8)', height: 'calc(var(--ws-check) * 0.8)', color }} />
                                            : <span style={{ width: 'calc(var(--ws-check) * 0.8)', height: 'calc(var(--ws-check) * 0.8)', borderRadius: '50%', border: `1.5px solid ${color}`, display: 'inline-block' }} />
                                        }
                                    </span>
                                    <span style={{ fontSize: compact ? 'clamp(7px, 1.8vw, 9px)' : 'clamp(9px, 2.5vw, 11px)', color: st.completed ? 'var(--text-color)' : color, textDecoration: st.completed ? 'line-through' : 'none', opacity: st.completed ? 0.6 : 1, wordBreak: 'break-word' }}>{st.title}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            );
        };

        const timelinePanel = (
            <div ref={compact ? undefined : scheduleScrollRef} className="schedule-timeline-scroll" style={{ flex: scheduleSplitRatio, minWidth: 0 }}>
                <div style={{ position: 'relative', height: TOTAL_HEIGHT, display: 'flex' }}>
                    {/* Left: time axis */}
                    <div style={{ width: axisWidth, flexShrink: 0, position: 'relative' }}>
                        {hourLabels.map(h => (
                            <div key={h} style={{
                                position: 'absolute',
                                top: h * HOUR_HEIGHT - 5,
                                right: 2,
                                fontSize: compact ? '7px' : '8px',
                                fontWeight: 600,
                                color: 'var(--text-secondary)',
                                lineHeight: 1,
                                userSelect: 'none',
                                whiteSpace: 'nowrap',
                            }}>
                                {compact ? String(h) : `${String(h).padStart(2, '0')}:00`}
                            </div>
                        ))}
                    </div>

                    {/* Right: cards area */}
                    <div style={{ flex: 1, position: 'relative', borderLeft: '1px solid var(--border-color)' }}>
                        {/* Hour grid lines */}
                        {Array.from({ length: 24 }, (_, h) => (
                            <div key={h} style={{
                                position: 'absolute',
                                top: h * HOUR_HEIGHT,
                                left: 0, right: 0, height: 1,
                                background: 'var(--border-color)',
                                opacity: h % hourStep === 0 ? 0.7 : 0.25,
                            }} />
                        ))}

                        {/* Current time indicator */}
                        {isToday && (
                            <div style={{
                                position: 'absolute',
                                top: currentHour * HOUR_HEIGHT,
                                left: 0, right: 0, height: 2,
                                background: 'var(--current-time-line, #111111)', zIndex: 4, pointerEvents: 'none',
                            }}>
                                <div style={{ position: 'absolute', left: -2, top: -3, width: 7, height: 7, borderRadius: '50%', background: 'var(--current-time-line, #111111)' }} />
                            </div>
                        )}

                        {/* Scheduled task cards */}
                        {scheduled.map(t => {
                            const [sh, sm] = t.startTime!.split(':').map(Number);
                            const [eh, em] = t.endTime!.split(':').map(Number);
                            const top = (sh + sm / 60) * HOUR_HEIGHT;
                            const height = Math.max(compact ? 12 : 18, (eh + em / 60 - sh - sm / 60) * HOUR_HEIGHT);
                            const color = QUADRANT_COLORS[t.quadrant];
                            const subTasks = t.subTasks || [];
                            const completedSubs = subTasks.filter(s => s.completed).length;
                            const totalSubs = subTasks.length;
                            const isCardExpanded = expandedWidgetTaskIds.has(t.id);
                            return (
                                <div key={t.id} style={{
                                    position: 'absolute', top, height,
                                    left: 2, right: 2,
                                    borderLeft: `3px solid ${color}`,
                                    background: `${color}22`,
                                    borderRadius: '3px',
                                    padding: '1px 3px',
                                    overflow: isCardExpanded ? 'visible' : 'hidden',
                                    cursor: 'pointer',
                                    boxSizing: 'border-box',
                                    display: 'flex', alignItems: 'flex-start', gap: '3px',
                                    zIndex: isCardExpanded ? 50 : 2,
                                    opacity: t.completed ? 0.45 : 1,
                                }} title={`${t.startTime}–${t.endTime} ${t.title}`}>
                                    <span
                                        onClick={e => { e.stopPropagation(); toggleTask(t); }}
                                        style={{ cursor: 'pointer', flexShrink: 0, display: 'inline-flex', alignItems: 'center', marginTop: '2px' }}
                                    >
                                        {t.completed
                                            ? <SvgIcon src={wCheckmarkIcon} size={8} style={{ width: 'calc(var(--ws-check) * 0.85)', height: 'calc(var(--ws-check) * 0.85)', color }} />
                                            : <span style={{ width: 'calc(var(--ws-check) * 0.85)', height: 'calc(var(--ws-check) * 0.85)', borderRadius: '50%', border: `1.5px solid ${color}`, display: 'inline-block', flexShrink: 0 }} />
                                        }
                                    </span>
                                    <div style={{ flex: 1, overflow: 'hidden', minWidth: 0 }}>
                                        <span style={{ fontSize: compact ? 'clamp(6px, 1.8vw, 7px)' : 'clamp(7px, 2vw, 9px)', fontWeight: 700, color, display: 'block', lineHeight: 1.2 }}>{t.startTime}–{t.endTime}</span>
                                        {height > (compact ? 20 : 26) && (
                                            <span style={{ fontSize: compact ? 'clamp(7px, 2vw, 9px)' : 'clamp(9px, 2.5vw, 11px)', color: 'var(--text-color)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block', lineHeight: 1.2 }}>
                                                {t.icon} {t.title}
                                            </span>
                                        )}
                                        {totalSubs > 0 && (
                                            <span
                                                onClick={(e) => { e.stopPropagation(); setExpandedWidgetTaskIds(prev => { const n = new Set(prev); if (n.has(t.id)) n.delete(t.id); else n.add(t.id); return n; }); }}
                                                style={{ display: 'inline-flex', alignItems: 'center', gap: 'calc(var(--ws-gap) * 0.5)', fontSize: compact ? 'clamp(6px, 1.5vw, 8px)' : 'clamp(8px, 2vw, 10px)', fontWeight: 700, background: completedSubs === totalSubs ? 'rgba(148,163,184,0.18)' : `${color}33`, color: completedSubs === totalSubs ? '#94a3b8' : color, padding: '0 4px', borderRadius: 5, marginLeft: 3, cursor: 'pointer', userSelect: 'none', flexShrink: 0, whiteSpace: 'nowrap' }}
                                                title="查看子计划"
                                            >
                                                <span>{completedSubs}/{totalSubs}</span>
                                                <SvgIcon src={arrowDownIcon} size={8} style={{ width: 'calc(var(--ws-check) * 0.6)', height: 'calc(var(--ws-check) * 0.6)', transform: isCardExpanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
                                            </span>
                                        )}
                                    </div>
                                    {isCardExpanded && totalSubs > 0 && (
                                        <div className="schedule-card-subtasks-popover" onClick={e => e.stopPropagation()}>
                                            {subTasks.map(st => (
                                                <div key={st.id} style={{ display: 'flex', alignItems: 'center', gap: 'var(--ws-gap)', padding: '2px 4px', borderRadius: 4 }} onMouseEnter={e => e.currentTarget.style.background = 'var(--hover-bg)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                                                    <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                                        {st.completed
                                                            ? <SvgIcon src={wCheckmarkIcon} size={10} style={{ width: 'calc(var(--ws-check) * 0.85)', height: 'calc(var(--ws-check) * 0.85)', color }} />
                                                            : <span style={{ width: 'calc(var(--ws-check) * 0.85)', height: 'calc(var(--ws-check) * 0.85)', borderRadius: '50%', border: `1.5px solid ${color}`, display: 'inline-block' }} />
                                                        }
                                                    </span>
                                                    <span style={{ fontSize: compact ? 'clamp(8px, 1.8vw, 10px)' : 'clamp(9px, 2.5vw, 12px)', color: st.completed ? 'var(--text-color)' : color, textDecoration: st.completed ? 'line-through' : 'none', opacity: st.completed ? 0.6 : 1, wordBreak: 'break-word' }}>{st.title}</span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>
        );

        if (compact) {
            return (
                <div ref={scheduleContainerRef} style={{ display: 'flex', height: '100%', overflow: 'hidden' }}>
                    {timelinePanel}
                    <div className="schedule-split-divider" onMouseDown={(e) => { e.preventDefault(); setScheduleSplitDragging(true); }} title="拖拽调整宽度" />
                    {/* Compact 待分配时段 sidebar */}
                    <div className="schedule-aside schedule-aside-compact" style={{ flex: 1 - scheduleSplitRatio, width: 'auto', minWidth: 0 }}>
                        <div className="schedule-aside-header">待分配</div>
                        <div className="schedule-aside-list">
                            {unscheduled.length === 0 ? (
                                <div style={{ fontSize: '9px', color: 'var(--text-secondary)', padding: '4px 2px', fontStyle: 'italic' }}>暂无</div>
                            ) : unscheduled.map(t => renderAsideItem(t, true))}
                        </div>
                    </div>
                </div>
            );
        }

        return (
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
                {/* Day navigation */}
                <div className="schedule-day-nav">
                    <button className="schedule-nav-btn" onClick={() => navigate(-1)}>‹</button>
                    <span className="schedule-nav-date">
                        {isToday ? '今天' : format(selDate, 'M月d日')}
                        <span style={{ marginLeft: '4px', opacity: 0.55, fontSize: '10px' }}>周{DAY_LABELS[selDate.getDay()]}</span>
                    </span>
                    <button className="schedule-nav-btn" onClick={() => navigate(1)}>›</button>
                </div>

                {/* Main area: timeline left + unscheduled sidebar right */}
                <div ref={scheduleContainerRef} style={{ display: 'flex', flex: 1, minHeight: 0 }}>
                    {timelinePanel}
                    <div className="schedule-split-divider" onMouseDown={(e) => { e.preventDefault(); setScheduleSplitDragging(true); }} title="拖拽调整宽度" />

                    {/* 待分配时段 sidebar */}
                    <div className="schedule-aside" style={{ flex: 1 - scheduleSplitRatio, width: 'auto', minWidth: 0 }}>
                        <div className="schedule-aside-header">待分配时段</div>
                        <div className="schedule-aside-list">
                            {unscheduled.length === 0 ? (
                                <div style={{ fontSize: '10px', color: 'var(--text-secondary)', padding: '6px 4px', fontStyle: 'italic' }}>暂无待分配</div>
                            ) : unscheduled.map(t => renderAsideItem(t, false))}
                        </div>
                    </div>
                </div>
            </div>
        );
    };

    const renderComboView = () => {
        const today = new Date();
        const todayStr = format(today, 'yyyy-MM-dd');
        const year = comboCursor.getFullYear();
        const month = comboCursor.getMonth();
        const firstDay = new Date(year, month, 1);
        const lastDay = new Date(year, month + 1, 0);
        const startCal = new Date(firstDay);
        startCal.setDate(firstDay.getDate() - ((firstDay.getDay() + 6) % 7));

        const calDays: { date: Date; isCurrentMonth: boolean; tasks: Task[] }[] = [];
        for (let i = 0; i < 42; i++) {
            const d = new Date(startCal);
            d.setDate(startCal.getDate() + i);
            const ds = format(d, 'yyyy-MM-dd');
            const dayTasks = tasks.filter(t => t.date === ds || t.id.includes(ds));
            calDays.push({ date: d, isCurrentMonth: d.getMonth() === month, tasks: dayTasks });
            if (d > lastDay && d.getDay() === 0) break;
        }

        const selTasks = tasks.filter(t => t.date === selectedDate || t.id.includes(selectedDate));
        const sorted = [...selTasks].sort((a, b) => a.completed === b.completed ? 0 : a.completed ? 1 : -1);
        const grouped = sorted.reduce((acc, t) => { (acc[t.quadrant] = acc[t.quadrant] || []).push(t); return acc; }, {} as Record<string, Task[]>);

        const handleSwap = () => {
            setComboCalSide(prev => prev === 'right' ? 'left' : 'right');
            setComboSplitRatio(prev => 1 - prev);
        };

        const comboQuadrantIsGrid = window.innerWidth * comboSplitRatio >= 360;

        const COMBO_MODES: { key: 'list' | 'quadrant' | 'schedule'; icon: React.ReactNode; label: string }[] = [
            { key: 'list', icon: getViewIcon('list'), label: '列表' },
            { key: 'quadrant', icon: getViewIcon('quadrant'), label: '象限' },
            { key: 'schedule', icon: getViewIcon('schedule'), label: '日程' },
        ];
        const curMode = COMBO_MODES.find(m => m.key === comboLeftMode)!;

        const taskListPanel = (
            <div className="combo-left" style={{ width: `${comboSplitRatio * 100}%` }}>
                {/* Header: dropdown mode selector + swap */}
                <div className="combo-header-bar">
                    <div className="combo-mode-selector" style={{ position: 'relative', flex: 1, minWidth: 0 }}>
                        <button
                            className="combo-mode-btn"
                            onClick={e => { e.stopPropagation(); setIsComboModeDropdownOpen(o => !o); }}
                        >
                            {curMode.icon}
                            <span className="combo-mode-label">{curMode.label}</span>
                            <span style={{ fontSize: '8px', opacity: 0.6, flexShrink: 0 }}>▾</span>
                        </button>
                        {isComboModeDropdownOpen && (
                            <>
                                <div style={{ position: 'fixed', inset: 0, zIndex: 200 }} onClick={() => setIsComboModeDropdownOpen(false)} />
                                <div className="combo-mode-dropdown">
                                    {COMBO_MODES.map(m => (
                                        <button
                                            key={m.key}
                                            className={`combo-mode-option${comboLeftMode === m.key ? ' active' : ''}`}
                                            onClick={e => { e.stopPropagation(); setComboLeftMode(m.key); setIsComboModeDropdownOpen(false); }}
                                        >
                                            {m.icon}
                                            {m.label}
                                        </button>
                                    ))}
                                    <div className="combo-dropdown-divider" />
                                    <button
                                        className="combo-mode-option"
                                        onClick={e => { e.stopPropagation(); handleSwap(); setIsComboModeDropdownOpen(false); }}
                                    >
                                        <span style={{ fontSize: '11px', flexShrink: 0 }}>⇄</span>
                                        {comboCalSide === 'right' ? '月历移左侧' : '月历移右侧'}
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
                <div className="combo-left-content" style={{
                    padding: (comboLeftMode === 'schedule' || (comboLeftMode === 'quadrant' && comboQuadrantIsGrid)) ? '0' : undefined,
                    overflow: (comboLeftMode === 'schedule' || (comboLeftMode === 'quadrant' && comboQuadrantIsGrid)) ? 'hidden' : undefined,
                }}>
                    {comboLeftMode === 'list' && (
                        sorted.length === 0
                            ? <div className="empty-widget">暂无计划</div>
                            : sorted.map(renderTaskItem)
                    )}
                    {comboLeftMode === 'quadrant' && (
                        <div className={`quadrant-view${comboQuadrantIsGrid ? ' combo-grid' : ''}`}>
                            {sorted.length === 0 && (
                                <div className="empty-widget" style={comboQuadrantIsGrid ? { gridColumn: '1 / -1' } : {}}>暂无计划</div>
                            )}
                            {(['urgent-not-important', 'urgent-important', 'important-not-urgent', 'not-important-not-urgent'] as const).map(q => {
                                const qt = grouped[q] || [];
                                return (
                                    <div key={q} className={`quadrant-group ${q}`}>
                                        <div className="quadrant-title" style={{ color: QUADRANT_COLORS[q], fontSize: '10px', marginBottom: '2px' }}>{QUADRANT_LABELS[q]}</div>
                                        <div className="quadrant-items">
                                            {qt.length > 0 ? qt.map(renderTaskItem) : <div className="empty-quadrant-text">无</div>}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                    {comboLeftMode === 'schedule' && renderScheduleView(true)}
                </div>
            </div>
        );

        const calPanel = (
            <div className="combo-right">
                <div className="combo-cal-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, position: 'relative' }}>
                    <button className="schedule-nav-btn" onClick={() => setComboCursor(d => new Date(d.getFullYear(), d.getMonth() - 1, 1))}>‹</button>
                    <span
                        onClick={() => { setComboPickerYear(comboCursor.getFullYear()); setComboPickerOpen(o => !o); }}
                        style={{ cursor: 'pointer', userSelect: 'none' }}
                        title="点击切换年月"
                    >
                        {format(comboCursor, 'yyyy年M月')}
                    </span>
                    <button className="schedule-nav-btn" onClick={() => setComboCursor(d => new Date(d.getFullYear(), d.getMonth() + 1, 1))}>›</button>
                    {comboPickerOpen && (
                        <>
                            <div style={{ position: 'fixed', inset: 0, zIndex: 399 }} onClick={() => setComboPickerOpen(false)} />
                            <div className="combo-picker-pop" style={{
                                position: 'absolute', top: '100%', left: '50%', transform: 'translateX(-50%)',
                                marginTop: 5, zIndex: 400, background: 'var(--card-bg)', border: '1px solid var(--border-color)',
                                borderRadius: 10, padding: 9, boxShadow: 'var(--popup-shadow)',
                                width: 'min(220px, calc(100% - 12px))',
                                containerType: 'inline-size',
                                backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)',
                            }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3cqw' }}>
                                    <button className="schedule-nav-btn" onClick={() => setComboPickerYear(p => p - 1)}>‹</button>
                                    <span style={{ fontSize: '6cqw', fontWeight: 700, color: 'var(--text-color)' }}>{comboPickerYear}年</span>
                                    <button className="schedule-nav-btn" onClick={() => setComboPickerYear(p => p + 1)}>›</button>
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '2cqw' }}>
                                    {Array.from({ length: 12 }, (_, i) => i + 1).map(m => {
                                        const active = comboCursor.getFullYear() === comboPickerYear && comboCursor.getMonth() === m - 1;
                                        return (
                                            <button
                                                key={m}
                                                onClick={() => { setComboCursor(new Date(comboPickerYear, m - 1, 1)); setComboPickerOpen(false); }}
                                                style={{
                                                    padding: '2cqw 0', fontSize: '5cqw', fontWeight: 600, cursor: 'pointer',
                                                    border: '1px solid var(--border-color)', borderRadius: '2cqw',
                                                    background: active ? 'var(--primary-color, #3b82f6)' : 'transparent',
                                                    color: active ? 'var(--card-bg)' : 'var(--text-color)',
                                                }}
                                            >{m}月</button>
                                        );
                                    })}
                                </div>
                            </div>
                        </>
                    )}
                </div>
                <div className="combo-cal-weekdays">
                    {['一', '二', '三', '四', '五', '六', '日'].map(l => <div key={l} className="combo-cal-weekday">{l}</div>)}
                </div>
                <div className="combo-cal-dates">
                    {calDays.map((day, i) => {
                        const ds = format(day.date, 'yyyy-MM-dd');
                        const isToday = ds === todayStr;
                        const isSelected = ds === selectedDate;
                        const completed = day.tasks.filter(t => t.completed).length;
                        const total = day.tasks.length;
                        return (
                            <div
                                key={i}
                                className={`combo-cal-day${!day.isCurrentMonth ? ' other-month' : ''}${isToday ? ' today' : ''}${isSelected && !isToday ? ' selected' : ''}`}
                                onClick={() => setSelectedDate(ds)}
                                title={`${format(day.date, 'M月d日')}: ${completed}/${total}`}
                            >
                                {total > 0
                                    ? <div style={{ width: 'min(calc(100% - 4px), 40px)', maxHeight: 'calc(100% - 10px)', aspectRatio: '1', flexShrink: 0 }}>
                                          <MiniRingChart percentage={(completed / total) * 100} color="var(--primary-color, #000000)" label={format(day.date, 'd')} fontSize="clamp(6px, min(5cqw, 5vh), 12px)" />
                                      </div>
                                    : <span className="combo-cal-day-num">{format(day.date, 'd')}</span>
                                }
                                <div style={{ display: 'flex', gap: '1px', marginTop: '3px', justifyContent: 'center', minHeight: '3px', flexShrink: 0 }}>
                                    {day.tasks.slice(0, 3).map((t, idx) => (
                                        <div key={idx} style={{ width: 'clamp(2px, min(0.9cqw, 1vh), 3.5px)', height: 'clamp(2px, min(0.9cqw, 1vh), 3.5px)', borderRadius: '50%', background: QUADRANT_COLORS[t.quadrant], opacity: t.completed ? 0.35 : 1, flexShrink: 0 }} />
                                    ))}
                                    {day.tasks.length > 3 && <div style={{ fontSize: 'clamp(4px, min(3.5cqw, 3.5vh), 7px)', lineHeight: '3px', color: 'var(--text-secondary)' }}>+</div>}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        );

        const dividerEl = (
            <div
                className={`combo-divider${isDraggingDivider ? ' dragging' : ''}`}
                onMouseDown={(e) => { e.preventDefault(); setIsDraggingDivider(true); }}
            />
        );

        return (
            <div className="combo-view" ref={comboContainerRef}>
                {comboCalSide === 'right' ? taskListPanel : calPanel}
                {dividerEl}
                {comboCalSide === 'right' ? calPanel : taskListPanel}
            </div>
        );
    };

    // Resize handles mounted on #root so they sit at the actual window boundary (not 8px inside)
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

            if (resizeType === 'right' || resizeType === 'corner') {
                resizeDeltaX = deltaX;
            }
            if (resizeType === 'bottom' || resizeType === 'corner') {
                resizeDeltaY = deltaY;
            }

            window.electronAPI?.resizeWidgetWindowByDelta(resizeDeltaX, resizeDeltaY);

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
        <div className="widget-container">
            <div className="widget-header">
                <span className="drag-region">
                    {(() => {
                        const activeCount = displayTasksForSelectedDate.filter(t => !t.completed).length;
                        return `${format(parseISO(selectedDate), 'M月d日')} 计划 (${activeCount})`;
                    })()}
                </span>
                <div className="header-controls">
                    <div className={`header-hover-controls${(isViewDropdownOpen || opacityDropdownOpen) ? ' dropdown-open' : ''}`}>
                        {/* Pin Mode Toggle Button */}
                        <button
                            className="view-toggle-btn"
                            onClick={() => setIsPinned(!isPinned)}
                            title={isPinned ? '当前模式: 悬浮在所有页面最上方（置顶），点击切换为贴在桌面背景上' : '当前模式: 贴在桌面背景上，点击切换为悬浮在所有页面最上方（置顶）'}
                            style={{ fontSize: '11px', marginRight: '2px' }}
                        >
                            {isPinned ? <Pin size={13} strokeWidth={2} /> : <Monitor size={13} strokeWidth={2} />}
                        </button>

                        {/* Independent Theme Toggle Button */}
                        <button
                            className="view-toggle-btn"
                            onClick={() => setWidgetTheme(widgetTheme === 'light' ? 'dark' : 'light')}
                            title={`当前模式: ${widgetTheme === 'light' ? '白天' : '黑夜'}，点击切换`}
                            style={{ fontSize: '11px', marginRight: '2px' }}
                        >
                            {widgetTheme === 'light' ? <Sun size={13} strokeWidth={2} /> : <Moon size={13} strokeWidth={2} />}
                        </button>

                        {/* View Mode Dropdown */}
                        <button
                            ref={viewDropdownBtnRef}
                            className="view-toggle-btn"
                            onClick={(e) => {
                                e.stopPropagation();
                                if (viewDropdownBtnRef.current) {
                                    const rect = viewDropdownBtnRef.current.getBoundingClientRect();
                                    setDropdownPos({ top: rect.bottom + 4, right: window.innerWidth - rect.right });
                                }
                                setIsViewDropdownOpen(prev => !prev);
                            }}
                            title="选择视图模式"
                            style={{ fontSize: '13px' }}
                        >
                            {getViewIcon(viewMode)}
                        </button>
                        {isViewDropdownOpen && (
                            <div
                                className="view-dropdown-menu"
                                style={{ position: 'fixed', top: dropdownPos.top, right: dropdownPos.right }}
                                onClick={(e) => e.stopPropagation()}
                            >
                                {([
                                    { value: 'list' as const, icon: getViewIcon('list'), label: '列表' },
                                    { value: 'quadrant' as const, icon: getViewIcon('quadrant'), label: '象限' },
                                    { value: 'month' as const, icon: getViewIcon('month'), label: '月历' },
                                    { value: 'schedule' as const, icon: getViewIcon('schedule'), label: '日程表' },
                                    { value: 'combo' as const, icon: getViewIcon('combo'), label: '自由组合' },
                                ]).map(opt => (
                                    <div
                                        key={opt.value}
                                        className={`view-dropdown-item${viewMode === opt.value ? ' active' : ''}`}
                                        onClick={() => {
                                            setViewMode(opt.value);
                                            setIsViewDropdownOpen(false);
                                        }}
                                    >
                                        {opt.icon} {opt.label}
                                    </div>
                                ))}
                            </div>
                        )}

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

                        <button className="close-btn" style={{ fontSize: '11px' }} onClick={() => window.electronAPI?.toggleWidgetWindow(false)}>×</button>
                    </div>
                </div>
            </div>
            {viewMode === 'list' ? renderList() : viewMode === 'quadrant' ? renderQuadrantView() : viewMode === 'month' ? renderMonthView() : viewMode === 'schedule' ? renderScheduleView() : viewMode === 'combo' ? renderComboView() : null}
        </div>
    );
};

export default TaskWidget;
