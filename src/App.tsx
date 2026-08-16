import React, { useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import * as echarts from 'echarts';
import { format, addDays, startOfWeek, addWeeks, isSameDay, parseISO, startOfDay, isAfter, startOfMonth, endOfMonth, endOfWeek, eachDayOfInterval, startOfYear, endOfYear, isSameMonth } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { GrandPlanView } from './GrandPlanView';
import BianqianIcon from './components/BianqianIcon';
import DeleteConfirmModal from './components/DeleteConfirmModal';
import { NavigationView } from './NavigationView';
import { KnowledgeGraph } from './KnowledgeGraph';
import { storage } from './utils/storage';
import * as petStorage from './utils/petStorage';
import { PET_BUS, emitPetEvent, onPetEvent } from './petBus';
import { QUADRANT_COLORS, QUADRANT_LABELS } from './quadrantColors';
import { tooltipBoxStyle } from './tooltipStyle';
// Pet state icons
import petCatIcon from './assets/icon/epet/cat-stroke-rounded.svg';
import petSleepIcon from './assets/icon/epet/sleeping-stroke-rounded.svg';
import petWinkIcon from './assets/icon/epet/winking-stroke-rounded.svg';
import petGlassIcon from './assets/icon/epet/sunglasses-stroke-rounded.svg';
import petLookIcon from './assets/icon/epet/look-top-stroke-rounded.svg';
import petHappyIcon from './assets/icon/epet/happy-01-stroke-rounded.svg';
import petRelievedIcon from './assets/icon/epet/relieved-01-stroke-rounded.svg';
import petChatIcon from './assets/icon/epet/chat-stroke-rounded.svg';
import petSmileIcon from './assets/icon/epet/smile-stroke-rounded.svg';
import petInLoveIcon from './assets/icon/epet/in-love-stroke-rounded.svg';
import petMonocleIcon from './assets/icon/epet/monocle-01-stroke-rounded.svg';
import petAiBrainIcon from './assets/icon/epet/ai-brain-02-stroke-rounded.svg';
import petStarFaceIcon from './assets/icon/epet/star-face-stroke-rounded.svg';
import petRelieved2Icon from './assets/icon/epet/relieved-02-stroke-rounded.svg';
// Quadrant icons
import qFireIcon from './assets/icon/sche/fire-02-stroke-rounded.svg';
import qBookIcon from './assets/icon/sche/important-book-stroke-rounded.svg';
import qAirplaneIcon from './assets/icon/sche/airplane-01-stroke-rounded.svg';
import qCoffeeIcon from './assets/icon/sche/coffee-02-stroke-rounded.svg';
import goalIcon from './assets/icon/mind/goal-stroke-rounded.svg';
import discoverIcon from './assets/icon/navi/discover-circle-stroke-rounded.svg';
import squareArrowLeftIcon from './assets/icon/general/square-arrow-left-01-stroke-rounded.svg';
import squareArrowRightIcon from './assets/icon/general/square-arrow-right-01-stroke-rounded.svg';
import arrowDownIcon from './assets/icon/general/arrow-down-01-stroke-rounded.svg';
import calendar02Icon from './assets/icon/sche/calendar-02-stroke-rounded.svg';
import stickyNoteIcon from './assets/icon/sche/sticky-note-01-stroke-rounded.svg';
import delete02Icon from './assets/icon/general/delete-02-stroke-rounded.svg';
import analyticsIcon from './assets/icon/sche/analytics-01-stroke-rounded.svg';
import alarmClockCheckIcon from './assets/icon/sche/alarm-clock-check-stroke-rounded.svg';
import checkmarkCircle03Icon from './assets/icon/sche/checkmark-circle-03-stroke-rounded.svg';
import timelineListIcon from './assets/icon/sche/timeline-list-stroke-rounded.svg';
import {
  CalendarDays, Target, Compass, Settings,
  Palette, Bot, Plug, Sparkles, MessageSquare, MessageCircle,
  Trash2, Pencil, Copy, Save, Upload, Download, Eye, EyeOff,
  Link2, CheckCircle2, XCircle, Circle, Loader2,
  BarChart2, MapPin, Calendar, TrendingUp, Lightbulb,
  Sun, Moon, Bell, Clock, Repeat,
  ChevronLeft, ChevronRight, ChevronUp,
  Play, Square,
  MousePointerClick, Move, Inbox, FolderPlus, Tag, LayoutGrid,
} from 'lucide-react';
import './styles/App.css';

// 内置桌面宠物默认动画 GIF（按状态名称对应）
import gifIdle from './assets/pet-gifs/待机.gif';
import gifCurious from './assets/pet-gifs/好奇.gif';
import gifHappy from './assets/pet-gifs/开心.gif';
import gifBored from './assets/pet-gifs/喝咖啡.gif';
import gifInteractive from './assets/pet-gifs/互动.gif';
import gifSleeping from './assets/pet-gifs/睡觉.gif';
import gifRemind from './assets/pet-gifs/提醒.gif';
import gifDragged from './assets/pet-gifs/拖拽.gif';

// 状态键 -> 内置默认 GIF 资源（用户未自定义时回退到此）
const DEFAULT_PET_GIFS: Record<string, string> = {
  idle: gifIdle,
  curious: gifCurious,
  happy: gifHappy,
  bored: gifBored,
  interactive: gifInteractive,
  sleeping: gifSleeping,
  remind: gifRemind,
  dragged: gifDragged,
};

// --- SVG Icon helper (inherits currentColor via CSS mask) ---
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

const PET_STATE_ICONS: Record<string, string> = {
  idle:        petCatIcon,
  sleeping:    petSleepIcon,
  interactive: petWinkIcon,
  dragged:     petLookIcon,
  curious:     petMonocleIcon,
  happy:       petInLoveIcon,
  bored:       petRelievedIcon,
  remind:      petChatIcon,
};

const EPET_PICKER_ICONS: Array<{ src: string; label: string }> = [
  { src: petCatIcon,      label: '猫咪' },
  { src: petHappyIcon,    label: '开心' },
  { src: petInLoveIcon,   label: '恋爱' },
  { src: petMonocleIcon,  label: '好奇' },
  { src: petSleepIcon,    label: '睡觉' },
  { src: petWinkIcon,     label: '眨眼' },
  { src: petGlassIcon,    label: '酷' },
  { src: petLookIcon,     label: '望' },
  { src: petRelievedIcon, label: '放松' },
  { src: petRelieved2Icon,label: '安心' },
  { src: petChatIcon,     label: '聊天' },
  { src: petSmileIcon,    label: '微笑' },
  { src: petStarFaceIcon, label: '星眼' },
  { src: petAiBrainIcon,  label: '思考' },
];

const isEmojiIcon = (v: string) =>
  v.length <= 4 && !v.startsWith('/') && !v.startsWith('data:') && !v.startsWith('.');

const TaskIcon = ({ icon, size = 15, color, style }: { icon?: string; size?: number; color?: string; style?: React.CSSProperties }) => {
  const resolvedIcon = icon || '📝';
  if (isEmojiIcon(resolvedIcon)) {
    return <span style={{ fontSize: `${size}px`, lineHeight: 1, color, ...style }}>{resolvedIcon}</span>;
  }
  return <SvgIcon src={resolvedIcon} size={size} style={{ color, ...style }} />;
};

// --- Interfaces ---

interface RepeatRule {
  type: 'daily' | 'weekly' | 'workday' | 'custom-day' | 'custom-week' | 'none';
  interval?: number;
  endDate?: string;
}

interface SubTask {
  id: string;
  title: string;
  completed: boolean;
}

interface _NodeStyle { backgroundColor?: string; borderColor?: string; textColor?: string; bgOpacity?: number; borderOpacity?: number; textOpacity?: number; }

interface Task {
  id: string;
  title: string;
  icon?: string;
  quadrant:
    | 'urgent-important'
    | 'urgent-not-important'
    | 'important-not-urgent'
    | 'not-important-not-urgent';
  completed: boolean;
  date: string;
  repeat?: RepeatRule;
  parentId?: string;
  deleted?: boolean; // 重复任务被"删除当天/时间段"时生成的占位 override，用于隐藏该日实例
  startTime?: string; // e.g. "08:30"
  endTime?: string;   // e.g. "10:00"
  isReminderEnabled?: boolean; // Individual task reminder toggle
  reminderAdvanceMinutes?: number; // Task specific advance minutes (10, 30, 60)
  tags?: string[];
  linkedGoal?: { key?: string; planId: string; nodeId: string; barId?: string; label: string; nodeStyle?: _NodeStyle };
  subTasks?: SubTask[];
}

const PRESET_ICONS = [
  '📝',
  '📚',
  '💼',
  '🏋️',
  '🛒',
  '🏠',
  '🎮',
  '✈️',
  '💊',
  '🎉',
  '💡',
  '💻',
  '🎨',
  '🎵',
  '🍳',
];



const DEFAULT_QUADRANT_ICONS: Record<Task['quadrant'], string> = {
  'urgent-important': qFireIcon,
  'important-not-urgent': qBookIcon,
  'urgent-not-important': qAirplaneIcon,
  'not-important-not-urgent': qCoffeeIcon,
};

// --- Helper Components ---

const RingChart = ({
  percentage,
  size = 24,
  strokeWidth = 3,
  color = '#2ecc71',
  textColor = '#333',
  label,
}: {
  percentage: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  textColor?: string;
  label?: string | number;
}) => {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percentage / 100) * circumference;
  const fontSize = Math.max(8, size * 0.45);

  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <svg width={size} height={size} style={{ display: 'block', transform: 'rotate(-90deg)' }}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="rgba(0,0,0,0.05)"
          strokeWidth={strokeWidth}
          fill="none"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 0.5s ease' }}
        />
      </svg>
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: `${fontSize}px`,
          fontWeight: 'bold',
          color: textColor,
        }}
      >
        {label !== undefined ? label : Math.round(percentage)}
      </div>
    </div>
  );
};

const DonutChart = ({ data }: { data: { label: string; value: number; color: string }[] }) => {
  const chartRef = useRef<HTMLDivElement>(null);
  const chartInstance = useRef<echarts.ECharts | null>(null);

  const isDark = document.documentElement.getAttribute('data-theme') === 'dark' || localStorage.getItem('theme') === 'dark';
  const total = data.reduce((sum, item) => sum + item.value, 0);

  useEffect(() => {
    if (!chartRef.current) return;

    if (!chartInstance.current) {
      chartInstance.current = echarts.init(chartRef.current);
    }

    const chart = chartInstance.current;
    const textColor = isDark ? '#cbd5e1' : '#334155';

    const option: echarts.EChartsOption = {
      tooltip: {
        trigger: 'item',
        formatter: '{b}: {c} ({d}%)',
        backgroundColor: isDark ? '#1e293b' : '#ffffff',
        borderColor: isDark ? '#334155' : '#e2e8f0',
        textStyle: {
          color: textColor,
          fontSize: 11,
          fontFamily: 'inherit'
        }
      },
      legend: [
        {
          orient: 'horizontal',
          left: 'center',
          bottom: 22,
          itemWidth: 8,
          itemHeight: 8,
          itemGap: 30, // Large gap to separate them
          data: ['重要且紧急', '重要不紧急'],
          textStyle: {
            color: textColor,
            fontSize: 9,
            fontWeight: 'bold',
            fontFamily: 'inherit'
          }
        },
        {
          orient: 'horizontal',
          left: 'center',
          bottom: 0,
          itemWidth: 8,
          itemHeight: 8,
          itemGap: 30, // Large gap to separate them
          data: ['紧急不重要', '不重要不紧急'],
          textStyle: {
            color: textColor,
            fontSize: 9,
            fontWeight: 'bold',
            fontFamily: 'inherit'
          }
        }
      ],
      series: [
        {
          name: '象限分布',
          type: 'pie',
          radius: ['45%', '70%'],
          center: ['50%', '35%'], // Shifted slightly more upwards to give ample space for the two rows of legends
          avoidLabelOverlap: false,
          label: {
            show: true,
            position: 'center',
            formatter: () => `总数\n${total}`,
            fontSize: 11,
            fontWeight: 'bold',
            color: textColor,
            lineHeight: 14
          },
          emphasis: {
            label: {
              show: true,
              fontSize: 13,
              fontWeight: 'bold'
            }
          },
          labelLine: {
            show: false
          },
          data: data.map((item) => ({
            value: item.value,
            name: item.label,
            itemStyle: {
              color: item.color
            }
          }))
        }
      ]
    };

    chart.setOption(option);

    const handleResize = () => {
      chart.resize();
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, [data, isDark, total]);

  if (total === 0) return <div className="no-data-chart">暂无数据</div>;

  return (
    <div
      ref={chartRef}
      style={{
        width: '100%',
        height: '100%',
        boxSizing: 'border-box'
      }}
    />
  );
};

interface StackedDayData {
  date: string;
  ui: number;   // urgent-important
  inu: number;  // important-not-urgent
  uni: number;  // urgent-not-important
  ninu: number; // not-important-not-urgent
}

const StackedBarChart = ({ data }: { data: StackedDayData[] }) => {
  const chartRef = useRef<HTMLDivElement>(null);
  const chartInstance = useRef<echarts.ECharts | null>(null);

  // Check if dark theme is active
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark' || localStorage.getItem('theme') === 'dark';

  useEffect(() => {
    if (!chartRef.current) return;

    if (!chartInstance.current) {
      chartInstance.current = echarts.init(chartRef.current);
    }

    const chart = chartInstance.current;

    const dates = data.map((d) => d.date);
    const uiData = data.map((d) => d.ui);
    const inuData = data.map((d) => d.inu);
    const uniData = data.map((d) => d.uni);
    const ninuData = data.map((d) => d.ninu);

    const textColor = isDark ? '#cbd5e1' : '#334155';
    const splitLineColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';

    const option: echarts.EChartsOption = {
      tooltip: {
        trigger: 'axis',
        axisPointer: {
          type: 'shadow'
        },
        backgroundColor: isDark ? '#1e293b' : '#ffffff',
        borderColor: isDark ? '#334155' : '#e2e8f0',
        textStyle: {
          color: textColor,
          fontSize: 11,
          fontFamily: 'inherit'
        }
      },
      legend: {
        data: ['重要且紧急', '重要不紧急', '紧急不重要', '不重要不紧急'],
        textStyle: {
          color: textColor,
          fontSize: 9,
          fontWeight: 'bold',
          fontFamily: 'inherit'
        },
        top: 0,
        itemWidth: 12,
        itemHeight: 12,
        itemGap: 10
      },
      grid: {
        left: '2%',
        right: '2%',
        bottom: '2%',
        top: '30px',
        containLabel: true
      },
      xAxis: {
        type: 'category',
        data: dates,
        axisLine: {
          lineStyle: {
            color: isDark ? '#475569' : '#cbd5e1'
          }
        },
        axisLabel: {
          color: textColor,
          fontSize: 9,
          fontWeight: 'bold',
          fontFamily: 'inherit',
          interval: data.length > 15 ? Math.ceil(data.length / 10) : 0
        }
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        axisLine: {
          show: false
        },
        axisLabel: {
          color: textColor,
          fontSize: 9,
          fontFamily: 'inherit'
        },
        splitLine: {
          lineStyle: {
            color: splitLineColor,
            type: 'dashed'
          }
        }
      },
      series: [
        {
          name: '不重要不紧急',
          type: 'bar',
          stack: 'total',
          data: ninuData,
          itemStyle: {
            color: QUADRANT_COLORS['not-important-not-urgent']
          },
          barWidth: '40%'
        },
        {
          name: '紧急不重要',
          type: 'bar',
          stack: 'total',
          data: uniData,
          itemStyle: {
            color: QUADRANT_COLORS['urgent-not-important']
          },
          barWidth: '40%'
        },
        {
          name: '重要不紧急',
          type: 'bar',
          stack: 'total',
          data: inuData,
          itemStyle: {
            color: QUADRANT_COLORS['important-not-urgent']
          },
          barWidth: '40%'
        },
        {
          name: '重要且紧急',
          type: 'bar',
          stack: 'total',
          data: uiData,
          itemStyle: {
            color: QUADRANT_COLORS['urgent-important'],
            borderRadius: [4, 4, 0, 0]
          },
          barWidth: '40%',
          label: {
            show: false // We show details on hover tooltip for cleaner look
          }
        }
      ]
    };

    chart.setOption(option);

    const handleResize = () => {
      chart.resize();
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, [data, isDark]);

  return (
    <div
      ref={chartRef}
      style={{
        width: '100%',
        height: '100%',
        minHeight: '160px',
        boxSizing: 'border-box'
      }}
    />
  );
};

// --- Plan reading types (for goal linkage) ---
interface _PlanNode {
  id: string;
  content: string;
  style?: _NodeStyle;
  children: _PlanNode[];
  timelinePos?: number;
  timelineX?: number;
  ganttBars?: Array<{ id: string; start: number; end: number; text?: string }>;
  ganttColumns?: string[];
  ganttRowOrder?: string[];
  isGanttRow?: boolean;
  tableBars?: Array<{ id: string; start: number; end: number; text?: string }>;
  tableColumns?: string[];
  tableCells?: string[];
  tableRowOrder?: string[];
  isTableRow?: boolean;
}
interface _GrandPlan { id: string; title: string; type?: 'tree' | 'timeline' | 'timeline-axis' | 'gantt' | 'table'; timelineLayout?: 'horizontal' | 'vertical'; root: _PlanNode; }
interface GoalNodeOption {
  key: string;
  planId: string;
  nodeId: string;
  barId?: string;
  label: string;
  depth: number;
  nodeStyle?: _NodeStyle;
  children: GoalNodeOption[];
  selectable?: boolean;
}


// --- Year Completion Heatmap ---
const YearHeatmap = ({ tasks, statsRange, statsCustomStart, statsCustomEnd }: {
  tasks: Task[];
  statsRange: 'week' | 'month' | 'year' | 'custom';
  statsCustomStart: string;
  statsCustomEnd: string;
}) => {
  const isDark = document.documentElement.classList.contains('dark-mode');

  // Format a yyyy-MM-dd string into a Chinese "年/月/日 周X" label for tooltips
  const formatDateLabel = (ds: string): string => {
    const dt = parseISO(ds);
    const weekday = ['日', '一', '二', '三', '四', '五', '六'][dt.getDay()];
    return `${dt.getFullYear()}年${dt.getMonth() + 1}月${dt.getDate()}日 周${weekday}`;
  };

  // Custom hover tooltip (follows the cursor) showing the date + completion info
  const [hoverTip, setHoverTip] = useState<{ x: number; y: number; text: string } | null>(null);

  // Compute range based on statsRange
  let rangeStart: Date, rangeEnd: Date;
  if (statsRange === 'week') {
    rangeStart = startOfWeek(new Date(), { weekStartsOn: 1 });
    rangeEnd = endOfWeek(new Date(), { weekStartsOn: 1 });
  } else if (statsRange === 'month') {
    rangeStart = startOfMonth(new Date());
    rangeEnd = endOfMonth(new Date());
  } else if (statsRange === 'year') {
    rangeStart = startOfYear(new Date());
    rangeEnd = endOfYear(new Date());
  } else {
    rangeStart = parseISO(statsCustomStart);
    rangeEnd = parseISO(statsCustomEnd);
  }

  const rangeStartStr = format(rangeStart, 'yyyy-MM-dd');
  const rangeEndStr = format(rangeEnd, 'yyyy-MM-dd');

  const dayDataMap = useMemo(() => {
    const map: Record<string, { total: number; completed: number }> = {};
    tasks.forEach(t => {
      if (!t.date || t.id.startsWith('virtual-')) return;
      if (!map[t.date]) map[t.date] = { total: 0, completed: 0 };
      map[t.date].total++;
      if (t.completed) map[t.date].completed++;
    });
    return map;
  }, [tasks]);

  const emptyColor = isDark ? '#2d3748' : '#ebedf0';

  const getColor = (dateStr: string, inRange: boolean): string => {
    if (!inRange) return 'transparent';
    const d = dayDataMap[dateStr];
    if (!d) return emptyColor;
    const r = d.completed / d.total;
    if (r >= 0.7) return '#EE6A74';
    if (r >= 0.3) return '#fda44a';
    return '#fdd9a0';
  };

  const gap = statsRange === 'week' ? 4 : statsRange === 'month' ? 3 : 2;

  // Render Helper for a single Monthly block (7 columns: Mon-Sun)
  const renderMonthBlock = (mStart: Date, mEnd: Date, label: string) => {
    const gStart = startOfWeek(mStart, { weekStartsOn: 1 });
    const gEnd = endOfWeek(mEnd, { weekStartsOn: 1 });
    const totalDays = Math.round((gEnd.getTime() - gStart.getTime()) / 86400000) + 1;

    const allDates = Array.from({ length: totalDays }, (_, i) => {
      const d = new Date(gStart.getTime() + i * 86400000);
      const ds = format(d, 'yyyy-MM-dd');
      // Only color dates that fall within both the custom date range and the current month!
      const inRange = ds >= rangeStartStr && ds <= rangeEndStr && ds >= format(mStart, 'yyyy-MM-dd') && ds <= format(mEnd, 'yyyy-MM-dd');
      return { ds, inRange };
    });

    return (
          <div style={{ background: isDark ? 'rgba(255, 255, 255, 0.02)' : 'rgba(0, 0, 0, 0.02)', padding: '8px 10px', borderRadius: '10px', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <div style={{ fontSize: '11px', fontWeight: 'bold', color: 'var(--text-color)' }}>{label}</div>

        {/* Horizontal Days Header (7 Columns) */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          gap: `${gap}px`,
          width: '100%',
        }}>
          {['一','二','三','四','五','六','日'].map(d => (
            <div key={`lbl-${d}`} style={{
              textAlign: 'center',
              fontSize: '8px',
              color: 'var(--text-secondary)',
              fontWeight: 700,
            }}>
              {d}
            </div>
          ))}
        </div>

        {/* Date cells grid (7 Columns, row-by-row) */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          gap: `${gap}px`,
          width: '100%',
        }}>
          {allDates.map(({ ds, inRange }, i) => {
            const color = getColor(ds, inRange);
            const dd = dayDataMap[ds];
            const tip = inRange ? (dd ? `${formatDateLabel(ds)}\n${dd.completed}/${dd.total} 完成` : `${formatDateLabel(ds)}\n无任务`) : '';
            return (
              <div
                key={i}
                title={tip}
                onMouseEnter={(e) => tip && setHoverTip({ x: e.clientX, y: e.clientY, text: tip })}
                onMouseLeave={() => setHoverTip(null)}
                style={{
                  width: '100%',
                  aspectRatio: '1',
                  borderRadius: 2,
                  backgroundColor: color,
                  cursor: inRange && dd ? 'pointer' : 'default',
                }}
              />
            );
          })}
        </div>
      </div>
    );
  };

  // Check if we need to render multiple spanned months (Year view or Custom view spanning months)
  const isSpanned = statsRange === 'year' || (
    statsRange === 'custom' && (
      rangeStart.getFullYear() !== rangeEnd.getFullYear() ||
      rangeStart.getMonth() !== rangeEnd.getMonth()
    )
  );

  if (isSpanned) {
    const months: { start: Date; end: Date; label: string }[] = [];
    if (statsRange === 'year') {
      const currentYear = new Date().getFullYear();
      for (let i = 0; i < 12; i++) {
        const start = new Date(currentYear, i, 1);
        const end = endOfMonth(start);
        months.push({ start, end, label: `${i + 1}月` });
      }
    } else {
      // Custom range crossing month boundaries!
      const current = new Date(rangeStart.getFullYear(), rangeStart.getMonth(), 1);
      const last = new Date(rangeEnd.getFullYear(), rangeEnd.getMonth(), 1);
      while (current <= last) {
        const start = new Date(current.getFullYear(), current.getMonth(), 1);
        const end = endOfMonth(start);
        const label = `${start.getFullYear() !== new Date().getFullYear() ? start.getFullYear() + '年' : ''}${start.getMonth() + 1}月`;
        months.push({ start, end, label });
        current.setMonth(current.getMonth() + 1);
      }
    }

    return (
      <div style={{ width: '100%', paddingBottom: 4, display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
          gap: '12px',
          width: '100%',
        }}>
          {months.map(({ start, end, label }) => (
            <div key={label}>
              {renderMonthBlock(start, end, label)}
            </div>
          ))}
        </div>
        {/* Legend */}
        <div style={{ display: 'flex', gap: 14, marginTop: 4, flexWrap: 'nowrap', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          {([
            [emptyColor, '无任务'],
            ['#fdd9a0', '低 0–30%'],
            ['#fda44a', '中 30–70%'],
            ['#EE6A74', '高 70–100%'],
          ] as [string, string][]).map(([color, label]) => (
            <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, color: 'var(--text-secondary)', whiteSpace: 'nowrap', flexShrink: 0 }}>
              <div style={{ width: 10, height: 10, borderRadius: 2, background: color, flexShrink: 0 }} />
              {label}
            </div>
          ))}
        </div>
        {hoverTip && (
          <div style={{ ...tooltipBoxStyle(isDark), left: hoverTip.x + 12, top: hoverTip.y + 12 }}>
            {hoverTip.text}
          </div>
        )}
      </div>
    );
  }

  // Else render Single Block for Week, Month, or Custom within the same month
  const gStart = statsRange === 'week' ? rangeStart : startOfWeek(rangeStart, { weekStartsOn: 1 });
  const gEnd = statsRange === 'week' ? rangeEnd : endOfWeek(rangeEnd, { weekStartsOn: 1 });
  const totalDays = statsRange === 'week' ? 7 : Math.round((gEnd.getTime() - gStart.getTime()) / 86400000) + 1;

  const allDates = Array.from({ length: totalDays }, (_, i) => {
    const d = new Date(gStart.getTime() + i * 86400000);
    const ds = format(d, 'yyyy-MM-dd');
    const inRange = ds >= rangeStartStr && ds <= rangeEndStr;
    return { ds, inRange };
  });

  const maxContainerWidth = statsRange === 'week' ? '240px' : '260px';

  return (
    <div style={{ width: '100%', maxWidth: maxContainerWidth, margin: '0 auto', paddingBottom: 4 }}>
      <div style={{ width: '100%', background: isDark ? 'rgba(255, 255, 255, 0.02)' : 'rgba(0, 0, 0, 0.02)', padding: '12px 14px', borderRadius: '12px', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '8px' }}>

        {/* Title/Header if it is Custom view or Month view */}
        {statsRange !== 'week' && (
          <div style={{ fontSize: '11px', fontWeight: 'bold', color: 'var(--text-color)', marginBottom: '2px' }}>
            {statsRange === 'month' ? `${rangeStart.getMonth() + 1}月计划完成热力图` : '自定义时间范围热力图'}
          </div>
        )}

        {/* Horizontal Days Header (7 Columns) */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          gap: `${gap}px`,
          width: '100%',
          marginBottom: '2px',
        }}>
          {['一','二','三','四','五','六','日'].map(d => (
            <div key={`lbl-${d}`} style={{
              textAlign: 'center',
              fontSize: '9px',
              color: 'var(--text-secondary)',
              fontWeight: 700,
            }}>
              {d}
            </div>
          ))}
        </div>

        {/* Date cells grid (7 Columns, row-by-row) */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          gap: `${gap}px`,
          width: '100%',
        }}>
          {allDates.map(({ ds, inRange }, i) => {
            const color = getColor(ds, inRange);
            const dd = dayDataMap[ds];
            const tip = inRange ? (dd ? `${formatDateLabel(ds)}\n${dd.completed}/${dd.total} 完成` : `${formatDateLabel(ds)}\n无任务`) : '';
            return (
              <div
                key={i}
                title={tip}
                onMouseEnter={(e) => tip && setHoverTip({ x: e.clientX, y: e.clientY, text: tip })}
                onMouseLeave={() => setHoverTip(null)}
                style={{
                  width: '100%',
                  aspectRatio: '1',
                  borderRadius: 2,
                  backgroundColor: color,
                  cursor: inRange && dd ? 'pointer' : 'default',
                }}
              />
            );
          })}
        </div>
      </div>
      {/* Legend */}
      <div style={{ display: 'flex', gap: 14, marginTop: 8, flexWrap: 'nowrap', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {([
          [emptyColor, '无任务'],
          ['#fdd9a0', '低 0–30%'],
          ['#fda44a', '中 30–70%'],
          ['#EE6A74', '高 70–100%'],
        ] as [string, string][]).map(([color, label]) => (
          <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, color: 'var(--text-secondary)', whiteSpace: 'nowrap', flexShrink: 0 }}>
            <div style={{ width: 10, height: 10, borderRadius: 2, background: color, flexShrink: 0 }} />
            {label}
          </div>
        ))}
      </div>
      {hoverTip && (
        <div style={{ ...tooltipBoxStyle(isDark), left: hoverTip.x + 12, top: hoverTip.y + 12 }}>
          {hoverTip.text}
        </div>
      )}
    </div>
  );
};

interface PetStateConfig {
  probability: number;
  triggerMethod: string;
  moveEnabled: boolean;  // 该状态下是否允许桌宠自动移动（按状态拆分）
  moveSpeed: number;       // 移动速度 px/帧（按状态拆分）
  moveRangePercent: number; // 移动范围占桌面百分比（按状态拆分）
  moveFrequency: number;   // 移动频率 1-100（按状态拆分）
  duration: number;
  cooldown: number;
  renderScalePercent: number;
  dialogues: string[];
  taskCompletion: { enabled: boolean; threshold: number; comparison: 'above' | 'below'; mode: 'rate' | 'count'; countN: number };
}
type PetStateConfigs = Record<string, PetStateConfig>;

const DEFAULT_PET_STATE_CONFIGS: PetStateConfigs = {
  idle:        { probability: 60, triggerMethod: 'auto',     duration: 1, cooldown: 5000, renderScalePercent: 100, dialogues: [], taskCompletion: { enabled: false, threshold: 80, comparison: 'above', mode: 'rate', countN: 1 }, moveEnabled: true,  moveSpeed: 1, moveRangePercent: 30, moveFrequency: 40 },
  sleeping:    { probability: 10,  triggerMethod: 'auto',     duration: 1, cooldown: 5000, renderScalePercent: 100, dialogues: [], taskCompletion: { enabled: false, threshold: 80, comparison: 'above', mode: 'rate', countN: 1 }, moveEnabled: false, moveSpeed: 1, moveRangePercent: 30,  moveFrequency: 10 },
  interactive: { probability: 50,  triggerMethod: 'click',    duration: 1, cooldown: 5000, renderScalePercent: 100, dialogues: [], taskCompletion: { enabled: false, threshold: 80, comparison: 'above', mode: 'rate', countN: 1 }, moveEnabled: false, moveSpeed: 1, moveRangePercent: 30, moveFrequency: 10 },
  dragged:     { probability: 100, triggerMethod: 'drag',     duration: 1, cooldown: 5000, renderScalePercent: 100, dialogues: [], taskCompletion: { enabled: false, threshold: 80, comparison: 'above', mode: 'rate', countN: 1 }, moveEnabled: false, moveSpeed: 1, moveRangePercent: 30, moveFrequency: 10 },
  curious:     { probability: 20,  triggerMethod: 'auto',     duration: 1, cooldown: 5000, renderScalePercent: 100, dialogues: [], taskCompletion: { enabled: false, threshold: 80, comparison: 'above', mode: 'rate', countN: 1 }, moveEnabled: false,  moveSpeed: 1, moveRangePercent: 30,  moveFrequency: 10 },
  happy:       { probability: 30,  triggerMethod: 'task-complete',     duration: 1, cooldown: 5000, renderScalePercent: 100, dialogues: [], taskCompletion: { enabled: true,  threshold: 80, comparison: 'above', mode: 'rate', countN: 1 }, moveEnabled: false,  moveSpeed: 1, moveRangePercent: 30, moveFrequency: 10 },
  bored:       { probability: 10,  triggerMethod: 'auto',     duration: 1, cooldown: 5000, renderScalePercent: 100, dialogues: [], taskCompletion: { enabled: false,  threshold: 20, comparison: 'below', mode: 'rate', countN: 1 }, moveEnabled: false,  moveSpeed: 1, moveRangePercent: 30,  moveFrequency: 10 },
  remind:      { probability: 100, triggerMethod: 'reminder', duration: 1, cooldown: 5000, renderScalePercent: 100, dialogues: [], taskCompletion: { enabled: false, threshold: 80, comparison: 'above', mode: 'rate', countN: 1 }, moveEnabled: false, moveSpeed: 1, moveRangePercent: 30, moveFrequency: 10 },
};

const AICompanionPetView = () => {
  const [activePetTab, setActivePetTab] = useState<'appearance' | 'ai-config' | 'knowledge'>('appearance');

  const [customStates, setCustomStates] = useState<Array<{key: string; label: string; icon?: string}>>([]);

  // Load custom states from file storage on mount
  useEffect(() => {
    const loadCustom = async () => {
      const saved = await petStorage.loadCustomStates<Array<{key: string; label: string; icon?: string}>>();
      if (saved && saved.length > 0) {
        setCustomStates(saved);
      }
    };
    loadCustom();
  }, []);

  const [petImages, setPetImages] = useState<Record<string, string>>(() => {
    const imgs: Record<string, string> = {};
    // 先填内置默认 GIF（按状态名对应）
    Object.assign(imgs, DEFAULT_PET_GIFS);
    return imgs;
  });

  // Load custom pet images from file storage on mount
  useEffect(() => {
    const loadImages = async () => {
      const allStateKeys = ['idle', 'sleeping', 'interactive', 'dragged', 'curious', 'happy', 'bored', 'remind'];
      try {
        const custom = await petStorage.loadCustomStates<Array<{key: string}>>();
        if (custom) {
          allStateKeys.push(...custom.map(c => c.key));
        }
      } catch {}
      // 逐个状态加载自定义图片
      const loaded = await petStorage.loadAllCustomPetImages(allStateKeys);
      setPetImages(prev => ({
        ...prev,
        ...loaded,
        // 填充未加载的内置默认 GIF
        ...Object.fromEntries(
          allStateKeys.filter(k => !loaded[k]).map(k => [k, DEFAULT_PET_GIFS[k] || ''])
        ),
      }));
    };
    loadImages();
  }, []);

  const [selectedState, setSelectedState] = useState<string>('idle');

  const [isPetFloatingActive, setIsPetFloatingActive] = useState(false);

  // 宠物形象删除确认弹窗状态（统一计划制定弹窗样式）
  const [petDelete, setPetDelete] = useState<{ title: string; message: string; onConfirm: () => void } | null>(null);

  // 右键浮窗关闭时同步按钮状态
  useEffect(() => {
    // IPC 事件
    const off = window.electronAPI?.onPetWindowClosed?.(() => {
      setIsPetFloatingActive(false);
      petStorage.savePetSettings({ floatingActive: false });
      window.electronAPI?.broadcastPetSettings({ floatingActive: false });
    });
    return () => {
      off?.();
    };
  }, []);

  // 启动后若浮窗应处于开启状态，则自动把桌宠弹出来（解决"重启后桌宠不显示"）
  useEffect(() => {
    if (isPetFloatingActive) {
      window.electronAPI?.togglePetWindow(true);
    }
  }, []);

  // 宠物设置状态
  const [apiKey, setApiKey] = useState<string>('');
  const [apiUrl, setApiUrl] = useState<string>('https://api.deepseek.com/v1');
  const [model, setModel] = useState<string>('deepseek-chat');
  // 模型参数为「字符串态」：输入过程中保留原始文本，允许为空、允许小数，真正调用/保存时再解析
  const [temperature, setTemperature] = useState<string>('0.7');
  const [maxTokens, setMaxTokens] = useState<string>('500');
  const [topP, setTopP] = useState<string>('1');
  const [presencePenalty, setPresencePenalty] = useState<string>('0');
  const [frequencyPenalty, setFrequencyPenalty] = useState<string>('0');
  const [persona, setPersona] = useState<string>('你是一只小黑猫，说话喜欢带\'喵\'字，喜欢鼓励主人努力完成计划！');
  const [isReminderEnabled, setIsReminderEnabled] = useState<boolean>(true);
  const [petName, setPetName] = useState<string>('墨团');
  const [personalityStyle, setPersonalityStyle] = useState<string>('活泼可爱');
  const [speechInterval, setSpeechInterval] = useState<number>(600);
  const [memoryCount, setMemoryCount] = useState<number>(10);

  // 从文件存储加载宠物设置
  useEffect(() => {
    petStorage.loadPetSettings().then(settings => {
      setApiKey(settings.apiKey);
      setApiUrl(settings.apiUrl);
      setModel(settings.model);
      setTemperature(settings.temperature);
      setMaxTokens(settings.maxTokens);
      setTopP(settings.topP);
      setPresencePenalty(settings.presencePenalty);
      setFrequencyPenalty(settings.frequencyPenalty);
      setPersona(settings.prompt);
      setIsReminderEnabled(settings.reminderEnabled);
      setPetName(settings.petName);
      setPersonalityStyle(settings.personalityStyle);
      setSpeechInterval(settings.speechInterval);
      setMemoryCount(settings.memoryCount);
      setIsPetFloatingActive(settings.floatingActive);
    });

    // 监听来自其他窗口的设置变化（同步）
    const cleanup = window.electronAPI?.onPetSettingsChanged((settings) => {
      setApiKey(settings.apiKey);
      setApiUrl(settings.apiUrl);
      setModel(settings.model);
      setTemperature(settings.temperature);
      setMaxTokens(settings.maxTokens);
      setTopP(settings.topP);
      setPresencePenalty(settings.presencePenalty);
      setFrequencyPenalty(settings.frequencyPenalty);
      setPersona(settings.prompt);
      setIsReminderEnabled(settings.reminderEnabled);
      setPetName(settings.petName);
      setPersonalityStyle(settings.personalityStyle);
      setSpeechInterval(settings.speechInterval);
      setMemoryCount(settings.memoryCount);
      setIsPetFloatingActive(settings.floatingActive);
    });

    return () => cleanup?.();
  }, []);
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'success' | 'error'>('idle');
  const [testMsg, setTestMsg] = useState('');

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>, stateKey: string) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64String = reader.result as string;
      const updated = { ...petImages, [stateKey]: base64String };
      setPetImages(updated);
      petStorage.saveCustomPetImage(stateKey, base64String);
    };
    reader.readAsDataURL(file);
  };

  const handleResetPetImages = () => {
    const k = selectedState;
    if (!k) return;
    setPetDelete({
      title: '恢复默认形象',
      message: `确定要恢复「${k}」的默认形象吗？`,
      onConfirm: () => {
        // Save default image to file storage (empty string means deleted, will use default)
        petStorage.saveCustomPetImage(k, '');
        setPetImages(prev => ({ ...prev, [k]: DEFAULT_PET_GIFS[k] || '' }));
      },
    });
  };

  const handleSaveConfig = async () => {
    const settings: petStorage.PetSettings = {
      apiKey,
      apiUrl,
      model,
      prompt: persona,
      reminderEnabled: isReminderEnabled,
      petName,
      personalityStyle,
      speechInterval,
      memoryCount,
      temperature,
      maxTokens,
      topP,
      presencePenalty,
      frequencyPenalty,
      floatingActive: isPetFloatingActive,
    };

    await petStorage.savePetSettings(settings);

    // 广播给其他窗口
    window.electronAPI?.broadcastPetSettings(settings);

    alert('💾 AI 宠物配置保存成功！');
  };

  const handleTestConnection = async () => {
    if (!apiKey.trim() || !apiUrl.trim() || !model.trim()) {
      setTestMsg('请先填写 API 配置');
      setTestStatus('error');
      setTimeout(() => setTestStatus('idle'), 3000);
      return;
    }
    setTestStatus('testing');
    try {
      const base = apiUrl.replace(/\/+$/, '');
      const resp = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
        body: JSON.stringify({ model, messages: [{ role: 'user', content: 'hi' }], max_tokens: 5 }),
      });
      if (resp.ok) {
        setTestStatus('success');
      } else {
        const err = await resp.json().catch(() => ({}));
        setTestMsg((err as any)?.error?.message || `HTTP ${resp.status}`);
        setTestStatus('error');
      }
    } catch (e: any) {
      setTestMsg(e.message || '网络异常');
      setTestStatus('error');
    }
    setTimeout(() => setTestStatus('idle'), 4000);
  };

  const handleToggleFloatingWindow = async () => {
    const nextState = !isPetFloatingActive;
    setIsPetFloatingActive(nextState);
    await petStorage.savePetSettings({ floatingActive: nextState });
    window.electronAPI?.broadcastPetSettings({ floatingActive: nextState });
    window.electronAPI?.togglePetWindow(nextState);
  };

  const DEFAULT_STATES_LIST = [
    { key: 'idle', label: '待机' },
    { key: 'sleeping', label: '睡觉' },
    { key: 'interactive', label: '互动' },
    { key: 'dragged', label: '拖拽' },
    { key: 'curious', label: '好奇' },
  { key: 'happy', label: '开心' },
  { key: 'bored', label: '无聊' },
  { key: 'remind', label: '提醒' },
];
  const statesList = [...DEFAULT_STATES_LIST, ...customStates];

  const [sidebarWidth, setSidebarWidth] = useState(200);
  // 宠物AI设定：左右两列可拖拽调整宽度
  const [aiLeftWidth, setAiLeftWidth] = useState(33.333);
  const aiContainerRef = useRef<HTMLDivElement>(null);
  const [isPreviewHovered, setIsPreviewHovered] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const personaTextareaRef = useRef<HTMLTextAreaElement>(null);
  // 宠物详细设定文本域：自适应高度，随内容撑高（自适应变化），最小 64px
  useEffect(() => {
    const el = personaTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.max(64, el.scrollHeight) + 'px';
  }, [persona]);
  const [showApiKey, setShowApiKey] = useState(false);
  const [isConfigPanelOpen, setIsConfigPanelOpen] = useState(true);
  const [showAddStateDialog, setShowAddStateDialog] = useState(false);
  const [newStateName, setNewStateName] = useState('');
  const [newStateFileData, setNewStateFileData] = useState('');
  const [newStateIcon, setNewStateIcon] = useState('');
  const [newStateEmojiInput, setNewStateEmojiInput] = useState('');
  const [stateConfigs, setStateConfigs] = useState<PetStateConfigs>({ ...DEFAULT_PET_STATE_CONFIGS });

  // Load state configs from file storage on mount
  useEffect(() => {
    const loadConfigs = async () => {
      const saved = await petStorage.loadPetStateConfigs<PetStateConfigs>();
      if (saved) {
        setStateConfigs({ ...DEFAULT_PET_STATE_CONFIGS, ...saved });
      }
    };
    loadConfigs();
  }, []);
  const [scaleInputDraft, setScaleInputDraft] = useState('');
  const [isScaleInputFocused, setIsScaleInputFocused] = useState(false);

  const getConfig = (key: string): PetStateConfig => {
    const base = DEFAULT_PET_STATE_CONFIGS[key] || DEFAULT_PET_STATE_CONFIGS['idle'] as PetStateConfig;
    const saved = stateConfigs[key];
    if (!saved) return base;
    // Migrate old triggerMethods[] to triggerMethod string
    const triggerMethod = saved.triggerMethod || (saved as any).triggerMethods?.[0] || base.triggerMethod;
    // Migrate old duration from milliseconds to repeat count
    // Old values were like 2000, 3000, 5000ms; new values should be small counts (typically 1-10)
    let duration = saved.duration ?? base.duration;
    if (duration > 100) {
      // Likely old millisecond value, convert to reasonable repeat count
      duration = 3; // Default to 3 repeats
    }
    // Migrate old cooldown: if it's 0 but should be 5000ms (new default), keep it
    // But if it's a very large value like 60000ms, keep it as-is (user might have customized)
    const cooldown = saved.cooldown ?? base.cooldown;
    return { ...base, ...saved, triggerMethod, duration, cooldown };
  };

  const updateConfig = (key: string, patch: Partial<PetStateConfig>) => {
    setStateConfigs(prev => {
      const base = prev[key] ?? DEFAULT_PET_STATE_CONFIGS[key] ?? DEFAULT_PET_STATE_CONFIGS['idle'] as PetStateConfig;
      const updated = { ...prev, [key]: { ...base, ...patch } };
      petStorage.savePetStateConfigs(updated);
      // 同步移动相关参数（moveEnabled + per-state speed/range/frequency）给主进程
      const stateMove: Record<string, boolean> = {};
      const stateSpeed: Record<string, number> = {};
      const stateRangePercent: Record<string, number> = {};
      const stateFrequency: Record<string, number> = {};
      for (const [k, v] of Object.entries(updated)) {
        const cfg = v as PetStateConfig;
        stateMove[k] = !!cfg.moveEnabled;
        stateSpeed[k] = cfg.moveSpeed ?? 3;
        stateRangePercent[k] = cfg.moveRangePercent ?? 100;
        stateFrequency[k] = cfg.moveFrequency ?? 40;
      }
      window.electronAPI?.setPetAutoMove({ stateMove, stateSpeed, stateRangePercent, stateFrequency });
      return updated;
    });
  };

  useEffect(() => {
    if (isScaleInputFocused) return;
    const current = Math.max(0, Number(getConfig(selectedState).renderScalePercent ?? 100) || 0);
    setScaleInputDraft(String(current));
  }, [selectedState, stateConfigs, isScaleInputFocused]);
  const addCustomState = async () => {
    const name = newStateName.trim();
    if (!name) return;
    const key = 'cs_' + Date.now();
    const resolvedIcon = newStateEmojiInput.trim() || newStateIcon || '';
    const updated = [...customStates, { key, label: name, icon: resolvedIcon }];
    setCustomStates(updated);
    await petStorage.saveCustomStates(updated);
    const fileData = newStateFileData;
    setPetImages(prev => ({ ...prev, [key]: fileData }));
    if (fileData) {
      await petStorage.saveCustomPetImage(key, fileData);
    }
    setSelectedState(key);
    setNewStateName('');
    setNewStateFileData('');
    setNewStateIcon('');
    setNewStateEmojiInput('');
    setShowAddStateDialog(false);
  };
  const deleteCustomState = (key: string) => {
    const stateLabel = customStates.find(s => s.key === key)?.label || key;
    setPetDelete({
      title: '删除自定义状态',
      message: `确定要删除自定义状态「${stateLabel}」吗？`,
      onConfirm: async () => {
        const updated = customStates.filter(s => s.key !== key);
        setCustomStates(updated);
        await petStorage.saveCustomStates(updated);
        setPetImages(prev => { const next = { ...prev }; delete next[key]; return next; });
        await petStorage.deleteCustomPetImage(key);
        if (selectedState === key) setSelectedState('idle');
      },
    });
  };

  return (
    <div className="pet-view-container">

      {/* LEFT SIDEBAR */}
      <div className="pet-sidebar" style={{ width: sidebarWidth + 'px', position: 'relative' }}>
        <div className="pet-sidebar-header">
          <h3><SvgIcon src={petCatIcon} size={14} style={{ marginRight: 5 }} />桌面宠物</h3>
          <button
            onClick={handleToggleFloatingWindow}
            className={`pet-float-toggle-btn${isPetFloatingActive ? ' active' : ''}`}
          >
            {isPetFloatingActive
              ? <><Square size={11} style={{ marginRight: 3, verticalAlign: 'middle' }} />关闭浮窗</>
              : <><Play size={11} style={{ marginRight: 3, verticalAlign: 'middle' }} />开启浮窗</>}
          </button>
          <div style={{ marginTop: 6, fontSize: 11, lineHeight: 1.6, color: 'var(--text-secondary)' }}>
            <div>双击宠物可开启 AI 对话</div>
            <div>已接入 Skill 可操作本应用</div>
          </div>
        </div>
        <nav className="pet-sidebar-nav">
          {([
            { key: 'appearance' as const, icon: <Palette size={15} />, label: '宠物形象制定' },
            { key: 'ai-config'  as const, icon: <Bot size={15} />, label: '宠物AI设定' },
            { key: 'knowledge'  as const, icon: <SvgIcon src={petAiBrainIcon} size={15} />, label: 'AI记忆知识图谱' },
          ]).map(item => (
            <div
              key={item.key}
              className={`pet-nav-item${activePetTab === item.key ? ' active' : ''}`}
              onClick={() => setActivePetTab(item.key)}
            >
              <span className="pet-nav-icon">{item.icon}</span>
              <span className="pet-nav-label">{item.label}</span>
            </div>
          ))}
        </nav>
        {/* Sidebar resize handle */}
        <div
          style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '4px', cursor: 'col-resize', zIndex: 10 }}
          onMouseDown={(e) => {
            e.preventDefault();
            const startX = e.clientX;
            const startW = sidebarWidth;
            const onMove = (ev: MouseEvent) => setSidebarWidth(Math.max(140, Math.min(340, startW + ev.clientX - startX)));
            const onUp = () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); };
            document.addEventListener('mousemove', onMove);
            document.addEventListener('mouseup', onUp);
          }}
        />
      </div>

      {/* MAIN CONTENT */}
      <div className="pet-main-content">

        {/* ── 宠物形象制定 ── */}
        {activePetTab === 'appearance' && (
          <div className="pet-card-container" style={{ flexDirection: 'row', padding: 0, overflow: 'hidden' }}>

            {/* Column 1: State list */}
            <div style={{ width: '148px', borderRight: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
              <div style={{ padding: '12px 12px 8px', borderBottom: '1px solid var(--border-color)', fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', letterSpacing: '0.3px' }}>
                宠物形象状态
              </div>
              <div style={{ flex: 1, overflowY: 'auto', padding: '6px' }}>
                {statesList.map(s => {
                  const isCustom = customStates.some(cs => cs.key === s.key);
                  return (
                    <div key={s.key} onClick={() => setSelectedState(s.key)} style={{
                      display: 'flex', alignItems: 'center', gap: '8px',
                      padding: '8px 10px', borderRadius: '8px', cursor: 'pointer', marginBottom: '2px',
                      background: selectedState === s.key ? 'var(--active-bg)' : 'transparent',
                      color: selectedState === s.key ? 'var(--primary-color)' : 'var(--text-secondary)',
                      fontWeight: selectedState === s.key ? 700 : 400,
                      fontSize: '13px', transition: 'all 0.15s', position: 'relative',
                    }}
                    className="pet-state-item"
                    >
                      {(() => {
                        const customIcon = (s as {key: string; label: string; icon?: string}).icon;
                        const resolvedIcon = customIcon || PET_STATE_ICONS[s.key];
                        if (resolvedIcon && isEmojiIcon(resolvedIcon))
                          return <span style={{ fontSize: '15px', lineHeight: 1, flexShrink: 0 }}>{resolvedIcon}</span>;
                        return <SvgIcon src={resolvedIcon ?? petCatIcon} size={15} />;
                      })()}
                      <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.label}</span>
                      {petImages[s.key] && <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--primary-color)', flexShrink: 0 }} />}
                      {isCustom && (
                        <button
                          onClick={(e) => { e.stopPropagation(); deleteCustomState(s.key); }}
                          className="pet-state-delete-btn"
                          title="删除此状态"
                          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '0 2px', lineHeight: 1, flexShrink: 0, display: 'inline-flex', color: 'rgba(239,68,68,0.7)' }}
                        ><SvgIcon src={delete02Icon} size={13} /></button>
                      )}
                    </div>
                  );
                })}
              </div>
              <div style={{ padding: '8px', borderTop: '1px solid var(--border-color)', flexShrink: 0 }}>
                <button
                  className="pet-add-shape-btn"
                  onClick={() => setShowAddStateDialog(true)}
                >
                  <span style={{ fontSize: '16px', lineHeight: 1 }}>+</span>
                  <span>添加形象</span>
                </button>
              </div>
            </div>

            {/* Column 2: Config panel (collapsible) */}
            <div style={{
              width: isConfigPanelOpen ? '234px' : '28px',
              borderRight: '1px solid var(--border-color)',
              flexShrink: 0, display: 'flex', flexDirection: 'column',
              overflow: 'hidden', background: 'var(--card-bg)',
              transition: 'width 0.18s ease',
            }}>
              <div style={{
                display: 'flex', alignItems: 'center',
                justifyContent: isConfigPanelOpen ? 'space-between' : 'center',
                padding: isConfigPanelOpen ? '9px 10px 7px' : '9px 0',
                borderBottom: '1px solid var(--border-color)', flexShrink: 0, minHeight: '36px',
              }}>
                {isConfigPanelOpen && <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: '4px' }}><Settings size={11} />状态参数</span>}
                <button
                  onClick={() => setIsConfigPanelOpen(p => !p)}
                  style={{ background: 'none', border: '1px solid var(--border-color)', borderRadius: '5px', cursor: 'pointer', color: 'var(--text-secondary)', fontSize: '10px', padding: '2px 5px', lineHeight: 1, flexShrink: 0, display: 'flex', alignItems: 'center' }}
                >{isConfigPanelOpen ? <ChevronLeft size={11} /> : <ChevronRight size={11} />}</button>
              </div>
              {!isConfigPanelOpen && (
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                  onClick={() => setIsConfigPanelOpen(true)}>
                  <span style={{ writingMode: 'vertical-rl', fontSize: '10px', color: 'var(--text-secondary)', userSelect: 'none', letterSpacing: '2px' }}>状态参数</span>
                </div>
              )}
              {isConfigPanelOpen && (
                <div className="pet-state-config" style={{ flex: 1, overflowY: 'auto', padding: '12px 13px', display: 'flex', flexDirection: 'column', gap: '14px' }}>

                  {/* ── 本状态桌面移动（各状态独立判断） ── */}
                  <div style={{ paddingBottom: '12px', borderBottom: '1px dashed var(--border-color)' }}>
                    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
                      <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}><Move size={11} />本状态桌面移动</span>
                      <input
                        type="checkbox"
                        checked={getConfig(selectedState).moveEnabled !== false}
                        onChange={(e) => updateConfig(selectedState, { moveEnabled: e.target.checked })}
                        style={{ cursor: 'pointer' }}
                      />
                    </label>
                    <div style={{ fontSize: '9px', color: 'var(--text-secondary)', opacity: 0.75, lineHeight: 1.5, marginTop: '4px' }}>
                      各状态独立控制。关闭后宠物处于本状态时不会自动移动，不影响其它状态。
                    </div>
                  </div>

                  {getConfig(selectedState).moveEnabled !== false && (
                  /* ── 移动参数（按状态独立） ── */
                  <div>
                    <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '10px' }}><Move size={11} /> 移动参数</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: 'var(--text-secondary)', marginBottom: '3px' }}>
                          <span>移动速度</span><span>{getConfig(selectedState).moveSpeed ?? 3} px/帧</span>
                        </div>
                        <input type="range" min={1} max={10} step={1} value={getConfig(selectedState).moveSpeed ?? 3}
                          onChange={(e) => updateConfig(selectedState, { moveSpeed: Number(e.target.value) })}
                          style={{ width: '100%', accentColor: 'var(--primary-color)' }} />
                      </div>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: 'var(--text-secondary)', marginBottom: '3px' }}>
                          <span>移动范围</span><span>{(getConfig(selectedState).moveRangePercent ?? 100) === 100 ? '全桌面' : (getConfig(selectedState).moveRangePercent ?? 100) + '%'}</span>
                        </div>
                        <input type="range" min={10} max={100} step={5} value={getConfig(selectedState).moveRangePercent ?? 100}
                          onChange={(e) => updateConfig(selectedState, { moveRangePercent: Number(e.target.value) })}
                          style={{ width: '100%', accentColor: 'var(--primary-color)' }} />
                      </div>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: 'var(--text-secondary)', marginBottom: '3px' }}>
                          <span>移动频率</span><span>{getConfig(selectedState).moveFrequency ?? 40}</span>
                        </div>
                        <input type="range" min={1} max={100} step={1} value={getConfig(selectedState).moveFrequency ?? 40}
                          onChange={(e) => updateConfig(selectedState, { moveFrequency: Number(e.target.value) })}
                          style={{ width: '100%', accentColor: 'var(--primary-color)' }} />
                      </div>
                      <div style={{ fontSize: '9px', color: 'var(--text-secondary)', opacity: 0.75, lineHeight: 1.5 }}>
                        参数独立于各状态。范围以启动位置为中心，100% 即整个桌面。
                      </div>
                    </div>
                  </div>)}

                  <div>
                    <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '7px' }}>触发方式</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {([
                        { key: 'auto',          icon: <Repeat size={10}/>,           text: '自动' },
                        { key: 'drag',          icon: <Move size={10}/>,             text: '拖拽' },
                        { key: 'click',         icon: <MousePointerClick size={10}/>, text: '点击' },
                        { key: 'reminder',      icon: <Bell size={10}/>,             text: '提醒' },
                        { key: 'task-complete', icon: <BarChart2 size={10}/>,        text: '任务率' },
                      ] as Array<{key: string; icon: React.ReactNode; text: string}>).map(({ key, icon, text }) => {
                        const sel = getConfig(selectedState).triggerMethod === key;
                        return (
                          <label key={key} className="pet-trigger-chip" style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '10.5px', cursor: 'pointer',
                            padding: '4px 10px', borderRadius: '6px',
                            border: `1px solid ${sel ? 'var(--primary-color)' : 'var(--border-color)'}`,
                            background: sel ? 'var(--active-bg)' : 'transparent',
                            color: sel ? 'var(--primary-color)' : 'var(--text-secondary)', fontWeight: sel ? 700 : 400 }}>
                            <input type="radio" name={`trigger-${selectedState}`} checked={sel}
                              onChange={() => updateConfig(selectedState, {
                                triggerMethod: key,
                                ...(key === 'task-complete' ? { taskCompletion: { ...getConfig(selectedState).taskCompletion, enabled: true } } : {}),
                              })}
                              style={{ display: 'none' }} />
                            {icon}{text}
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {getConfig(selectedState).triggerMethod === 'task-complete' && (
                  <div>
                    <div style={{ fontSize: '9px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>任务联动（选任务率即自动启用）</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                        <PrettyDropdown
                          value={getConfig(selectedState).taskCompletion.mode || 'rate'}
                          onChange={value => updateConfig(selectedState, { taskCompletion: { ...getConfig(selectedState).taskCompletion, mode: value as 'rate' | 'count' } })}
                          options={[
                            { value: 'rate', label: '完成率触发' },
                            { value: 'count', label: '每完成 N 个任务' },
                          ]}
                          fontSize={10}
                        />
                        {(getConfig(selectedState).taskCompletion.mode || 'rate') === 'rate' ? (
                          <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                            <div style={{ flex: 1, minWidth: 0 }}>
                            <PrettyDropdown
                              value={getConfig(selectedState).taskCompletion.comparison}
                              onChange={value => updateConfig(selectedState, { taskCompletion: { ...getConfig(selectedState).taskCompletion, comparison: value as 'above' | 'below' } })}
                              options={[
                                { value: 'above', label: '完成率 ≥' },
                                { value: 'below', label: '完成率 ≤' },
                              ]}
                              fontSize={10}
                            />
                            </div>
                            <input type="number" min={0} max={100} value={getConfig(selectedState).taskCompletion.threshold}
                              onChange={e => updateConfig(selectedState, { taskCompletion: { ...getConfig(selectedState).taskCompletion, threshold: Math.max(0, Math.min(100, +e.target.value)) } })}
                              style={{ width: '60px', padding: '5px 6px', border: '1px solid var(--border-color)', borderRadius: '6px', background: 'var(--input-bg)', color: 'var(--text-color)', fontSize: '12px', outline: 'none', boxSizing: 'border-box' as const }} />
                            <span style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>%</span>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                            <span style={{ fontSize: '10px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>每完成</span>
                            <input type="number" min={1} max={999} value={getConfig(selectedState).taskCompletion.countN || 1}
                              onChange={e => updateConfig(selectedState, { taskCompletion: { ...getConfig(selectedState).taskCompletion, countN: Math.max(1, +e.target.value) } })}
                              style={{ flex: 1, minWidth: 0, padding: '5px 6px', border: '1px solid var(--border-color)', borderRadius: '6px', background: 'var(--input-bg)', color: 'var(--text-color)', fontSize: '12px', outline: 'none', boxSizing: 'border-box' as const }} />
                            <span style={{ fontSize: '10px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>个任务时触发</span>
                          </div>
                        )}
                    </div>
                  </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', alignItems: 'end' }}>
                    <div>
                      <div style={{ fontSize: '9px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '2px' }}>触发权重</div>
                      <div style={{ fontSize: '8px', color: 'var(--text-secondary)', marginBottom: '4px', opacity: 0.7 }}>越大越易触发</div>
                      <input type="number" min={0} max={100} value={getConfig(selectedState).probability}
                        onChange={e => updateConfig(selectedState, { probability: Math.max(0, Math.min(100, +e.target.value)) })}
                        style={{ width: '100%', padding: '5px 6px', border: '1px solid var(--border-color)', borderRadius: '6px', background: 'var(--input-bg)', color: 'var(--text-color)', fontSize: '10px', outline: 'none', boxSizing: 'border-box' as const }} />
                    </div>
                    <div>
                      <div style={{ fontSize: '9px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '4px' }}>持续(次)</div>
                      <input type="number" min={0} max={100} value={getConfig(selectedState).duration}
                        onChange={e => updateConfig(selectedState, { duration: Math.max(0, +e.target.value) })}
                        style={{ width: '100%', padding: '5px 6px', border: '1px solid var(--border-color)', borderRadius: '6px', background: 'var(--input-bg)', color: 'var(--text-color)', fontSize: '10px', outline: 'none', boxSizing: 'border-box' as const }} />
                    </div>
                    <div>
                      <div style={{ fontSize: '9px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '4px' }}>冷却(秒)</div>
                      <input type="number" min={0} max={86400} value={Math.round(getConfig(selectedState).cooldown / 1000)}
                        onChange={e => updateConfig(selectedState, { cooldown: Math.max(0, +e.target.value) * 1000 })}
                        style={{ width: '100%', padding: '5px 6px', border: '1px solid var(--border-color)', borderRadius: '6px', background: 'var(--input-bg)', color: 'var(--text-color)', fontSize: '10px', outline: 'none', boxSizing: 'border-box' as const }} />
                    </div>
                  </div>

                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                      <div style={{ fontSize: '9px', fontWeight: 700, color: 'var(--text-secondary)' }}>浮窗形象缩放(%)</div>
                      <span style={{ fontSize: '10px', color: 'var(--text-secondary)', fontWeight: 700 }}>{Math.max(0, Number(getConfig(selectedState).renderScalePercent ?? 100) || 0)}%</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(220, Math.ceil((Math.max(0, Number(getConfig(selectedState).renderScalePercent ?? 100) || 0) + 1) / 10) * 10)}
                        value={Math.max(0, Number(getConfig(selectedState).renderScalePercent ?? 100) || 0)}
                        onChange={e => {
                          const next = Math.max(0, Number(e.target.value) || 0);
                          updateConfig(selectedState, { renderScalePercent: next });
                          if (!isScaleInputFocused) setScaleInputDraft(String(next));
                        }}
                        style={{ flex: 1, cursor: 'pointer', height: '2px' }}
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={isScaleInputFocused ? scaleInputDraft : String(Math.max(0, Number(getConfig(selectedState).renderScalePercent ?? 100) || 0))}
                        onFocus={() => {
                          setIsScaleInputFocused(true);
                          setScaleInputDraft(String(Math.max(0, Number(getConfig(selectedState).renderScalePercent ?? 100) || 0)));
                        }}
                        onChange={e => {
                          const raw = e.target.value;
                          if (!/^\d*$/.test(raw)) return;
                          setScaleInputDraft(raw);
                          if (raw === '') return;
                          updateConfig(selectedState, { renderScalePercent: Math.max(0, Number(raw) || 0) });
                        }}
                        onBlur={() => {
                          const fallback = Math.max(0, Number(getConfig(selectedState).renderScalePercent ?? 100) || 0);
                          const committed = scaleInputDraft === '' ? fallback : Math.max(0, Number(scaleInputDraft) || 0);
                          if (scaleInputDraft !== '') updateConfig(selectedState, { renderScalePercent: committed });
                          setScaleInputDraft(String(committed));
                          setIsScaleInputFocused(false);
                        }}
                        style={{ width: '64px', padding: '4px 6px', border: '1px solid var(--border-color)', borderRadius: '6px', background: 'var(--input-bg)', color: 'var(--text-color)', fontSize: '11px', outline: 'none' }}
                      />
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: '9px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '2px' }}>自定义对话文本</div>
                    <div style={{ fontSize: '8px', color: 'var(--text-secondary)', marginBottom: '5px', opacity: 0.75 }}>每行一条，为空则使用默认对话</div>
                    <textarea
                      value={getConfig(selectedState).dialogues.join('\n')}
                      onChange={e => updateConfig(selectedState, { dialogues: e.target.value.split('\n') })}
                      rows={3}
                      placeholder="每行输入一条对话..."
                      style={{ width: '100%', resize: 'vertical', padding: '6px 8px', border: '1px solid var(--border-color)', borderRadius: '6px', background: 'var(--input-bg)', color: 'var(--text-color)', fontSize: '10px', fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box' as const, minHeight: '64px', maxHeight: '160px' }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Column 3: Preview area */}
            <div style={{ flex: 1, overflow: 'hidden', minWidth: 0 }}>
              <div
                style={{ height: '100%', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', background: isDragOver ? 'var(--active-bg)' : 'var(--bg-color)', borderRadius: '0 16px 16px 0', transition: 'background 0.15s' }}
                onMouseEnter={() => setIsPreviewHovered(true)}
                onMouseLeave={() => setIsPreviewHovered(false)}
                onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault(); setIsDragOver(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) {
                    const reader = new FileReader();
                    reader.onloadend = () => {
                      const b64 = reader.result as string;
                      setPetImages(prev => ({ ...prev, [selectedState]: b64 }));
                      petStorage.saveCustomPetImage(selectedState, b64);
                    };
                    reader.readAsDataURL(file);
                  }
                }}
              >
                <div style={{ position: 'absolute', top: '10px', right: '10px', display: 'flex', flexDirection: 'column', gap: '6px', zIndex: 10 }}>
                  {petImages[selectedState] && (
                    <button
                      onClick={() => {
                        setPetDelete({
                          title: '删除形象',
                          message: `确定要删除「${selectedState}」的当前形象吗？删除后该状态将显示为空白。`,
                          onConfirm: () => {
                            // 默认状态下也允许删除：清空预览并标记该状态为"已删除"，使其真正为空
                            petStorage.saveCustomPetImage(selectedState, '');
                            setPetImages(prev => ({ ...prev, [selectedState]: '' }));
                          },
                        });
                      }}
                      className="pet-preview-action-btn delete"
                    ><Trash2 size={10} style={{ marginRight: 3, verticalAlign: 'middle' }} />删除形象</button>
                  )}
                  <button onClick={handleResetPetImages}
                    className="pet-preview-action-btn reset"
                  ><Trash2 size={10} style={{ marginRight: 3, verticalAlign: 'middle' }} />恢复默认形象</button>
                </div>
                <div style={{ position: 'absolute', top: '10px', left: '10px', padding: '3px 8px', background: 'var(--hover-bg)', color: 'var(--text-color)', border: '1px solid var(--border-color)', borderRadius: '6px', fontSize: '10px', fontWeight: 400, zIndex: 10 }}>
                  {statesList.find(s => s.key === selectedState)?.label} 状态预览
                </div>
                {isDragOver && (
                  <div style={{ position: 'absolute', inset: '10px',
                    border: '2px dashed var(--primary-color)', borderRadius: '10px',
                    background: 'rgba(59,130,246,0.08)', pointerEvents: 'none', zIndex: 5 }} />
                )}
                {(isPreviewHovered || isDragOver) && (
                  <label style={{ position: 'absolute', bottom: '16px', left: '5%', right: '5%',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px', padding: '10px 16px',
                    background: isDragOver ? 'rgba(59,130,246,0.15)' : 'var(--upload-surface)',
                    border: `1.5px dashed ${isDragOver ? 'var(--primary-color)' : 'rgba(59,130,246,0.5)'}`,
                    borderRadius: '10px', cursor: 'pointer', zIndex: 6, backdropFilter: 'blur(4px)',
                    boxShadow: '0 2px 12px rgba(0,0,0,0.1)' }}>
                    <Upload size={16} color="var(--primary-color)" />
                    <div>
                      <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--primary-color)' }}>点击 / 拖拽上传文件</div>
                      <div style={{ fontSize: '9px', color: 'var(--text-secondary)', marginTop: '1px' }}>PNG · GIF(透明底) · WebM · MP4</div>
                    </div>
                    <input type="file" accept="image/*,video/*" onChange={(e) => handleImageUpload(e, selectedState)} style={{ display: 'none' }} />
                  </label>
                )}
                {petImages[selectedState] ? (
                  petImages[selectedState].startsWith('data:video/') ? (
                    <video src={petImages[selectedState]} autoPlay loop muted playsInline
                      className="pet-avatar-img" style={{ maxWidth: '100%', maxHeight: '100%', width: 'auto', height: 'auto', objectFit: 'contain', borderRadius: '12px' }} />
                  ) : (
                    <img src={petImages[selectedState]} alt={selectedState}
                      className="pet-avatar-img" style={{ maxWidth: '100%', maxHeight: '100%', width: 'auto', height: 'auto', objectFit: 'contain', borderRadius: '12px' }} />
                  )
                ) : (
                  <span style={{ color: 'var(--text-secondary)', opacity: 0.25 }}>
                    <SvgIcon src={PET_STATE_ICONS[selectedState] ?? petCatIcon} size={80} />
                  </span>
                )}
              </div>
            </div>

          </div>
        )}

        {/* Add State Dialog */}
        {showAddStateDialog && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}
            onClick={() => { setShowAddStateDialog(false); setNewStateName(''); setNewStateFileData(''); setNewStateIcon(''); setNewStateEmojiInput(''); }}>
            <div className="pet-add-state-modal" style={{ background: '#ffffff', borderRadius: '16px', padding: '20px 20px', width: '400px', boxShadow: '0 24px 64px rgba(0,0,0,0.22)', border: '1px solid rgba(0,0,0,0.07)' }}
              onClick={e => e.stopPropagation()}>
              <h3 style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-color)', margin: '0 0 18px', display: 'flex', alignItems: 'center', gap: '6px' }}><Sparkles size={16} />添加形象状态</h3>

              {/* 形象名称 */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#64748b', marginBottom: '6px' }}>形象名称</label>
                <input type="text" value={newStateName} onChange={e => setNewStateName(e.target.value)}
                  placeholder="例如：工作中、睡着了..." autoFocus
                  onKeyDown={e => { if (e.key === 'Enter') addCustomState(); if (e.key === 'Escape') { setShowAddStateDialog(false); setNewStateName(''); setNewStateFileData(''); setNewStateIcon(''); setNewStateEmojiInput(''); } }}
                  style={{ width: '100%', padding: '8px 12px', border: '1.5px solid #e2e8f0', borderRadius: '8px', fontSize: '13px', outline: 'none', color: '#1e293b', background: '#f8fafc', boxSizing: 'border-box' as const }}
                  onFocus={e => (e.target.style.borderColor = '#000000')}
                  onBlur={e => (e.target.style.borderColor = '#e2e8f0')} />
              </div>

              {/* 图标选择 */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '8px' }}>
                  状态图标 <span style={{ fontWeight: 400, opacity: 0.65 }}>(可选)</span>
                </label>
                {/* epet icon 网格 */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px', marginBottom: '10px' }}>
                  {EPET_PICKER_ICONS.map(({ src, label }) => {
                    const isSelected = newStateIcon === src && !newStateEmojiInput;
                    return (
                      <button key={src} title={label}
                        onClick={() => { setNewStateIcon(src); setNewStateEmojiInput(''); }}
                        style={{
                          padding: '6px', borderRadius: '8px', border: `1.5px solid ${isSelected ? 'var(--ink)' : 'var(--picker-border)'}`,
                          background: isSelected ? 'var(--picker-selected-bg)' : 'var(--picker-bg)', cursor: 'pointer',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          color: isSelected ? 'var(--ink)' : 'var(--picker-text)', transition: 'all 0.12s',
                        }}>
                        <SvgIcon src={src} size={18} />
                      </button>
                    );
                  })}
                </div>
                {/* 自定义 Emoji 输入 */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>可输入Emoji</span>
                  <input
                    type="text" value={newStateEmojiInput}
                    onChange={e => { setNewStateEmojiInput(e.target.value); if (e.target.value) setNewStateIcon(''); }}
                    placeholder="😸 🌙 ⚡ …"
                    style={{ flex: 1, padding: '6px 10px', border: '1.5px solid var(--border-color)', borderRadius: '8px', fontSize: '16px', outline: 'none', color: 'var(--text-color)', background: 'var(--input-bg)', boxSizing: 'border-box' as const }}
                    onFocus={e => (e.target.style.borderColor = 'var(--ink)')}
                    onBlur={e => (e.target.style.borderColor = 'var(--border-color)')} />
                  {(newStateIcon || newStateEmojiInput) && (
                    <button onClick={() => { setNewStateIcon(''); setNewStateEmojiInput(''); }}
                      style={{ padding: '5px 6px', border: '1px solid var(--border-color)', borderRadius: '7px', background: 'var(--input-bg)', cursor: 'pointer', color: 'var(--text-secondary)', fontSize: '10px' }}>
                      清除
                    </button>
                  )}
                </div>
              </div>

              {/* 上传形象文件 */}
              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#64748b', marginBottom: '6px' }}>
                  上传形象文件 <span style={{ fontWeight: 400, opacity: 0.65 }}>(可选)</span>
                </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 14px',
                  border: `1.5px dashed ${newStateFileData ? 'var(--ink)' : 'var(--picker-border)'}`,
                  borderRadius: '8px', cursor: 'pointer', fontSize: '12px',
                  color: newStateFileData ? 'var(--ink)' : 'var(--picker-text)', background: newStateFileData ? 'var(--picker-selected-bg)' : 'var(--picker-bg)',
                  transition: 'all 0.15s' }}>
                  {newStateFileData ? <CheckCircle2 size={16} color="#000000" /> : <Upload size={16} />}
                  <span>{newStateFileData ? '已选择文件' : '点击选择文件'}</span>
                  <span style={{ fontSize: '9px', marginLeft: 'auto', opacity: 0.55 }}>PNG · GIF · WebM · MP4</span>
                  <input type="file" accept="image/*,video/*" style={{ display: 'none' }}
                    onChange={e => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onloadend = () => setNewStateFileData(reader.result as string);
                      reader.readAsDataURL(file);
                    }} />
                </label>
              </div>

              <div style={{ display: 'flex', gap: '10px' }}>
                <button onClick={() => { setShowAddStateDialog(false); setNewStateName(''); setNewStateFileData(''); setNewStateIcon(''); setNewStateEmojiInput(''); }}
                  className="pet-add-state-cancel-btn"
                  style={{ flex: 1, padding: '9px', border: '1.5px solid #e2e8f0', borderRadius: '10px', background: 'white', color: '#64748b', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
                  取消
                </button>
                <button onClick={addCustomState} disabled={!newStateName.trim()}
                  style={{ flex: 1, padding: '9px', border: 'none', borderRadius: '10px',
                    background: newStateName.trim() ? '#000000' : '#e2e8f0',
                    color: newStateName.trim() ? 'white' : '#94a3b8',
                    fontSize: '13px', fontWeight: 700, cursor: newStateName.trim() ? 'pointer' : 'default',
                    transition: 'all 0.15s' }}>
                  确定
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── 宠物AI设定 ── */}
        {activePetTab === 'ai-config' && (
          <div className="pet-card-container pet-ai-config-container" ref={aiContainerRef} style={{ padding: '8px', overflow: 'visible', display: 'grid', gridTemplateColumns: `${aiLeftWidth}% 6px 1fr`, gridTemplateRows: 'auto auto', alignItems: 'stretch', rowGap: '8px' }}>
            {/* LEFT: 接入配置 (占 1/3) */}
            <div className="pet-ai-col" style={{ gridColumn: 1, gridRow: '1 / 3', display: 'contents' }}>

              {/* ── Section 1: 接入配置 ── */}
              <div className="pet-ai-section" style={{ gridColumn: 1, gridRow: 1 }}>
                <div className="sec-head">
                  <span className="sec-icon"><Plug size={12} /></span>
                  <span className="sec-title">接入配置</span>
                  <div className="sec-line" />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '7px', marginBottom: '8px' }}>
                  <div style={{ width: '100%' }}>
                    <label className="pet-ai-field-label">API Endpoint</label>
                    <input type="text" value={apiUrl} onChange={e => setApiUrl(e.target.value)} className="pet-config-input" />
                  </div>
                  <div style={{ width: '100%' }}>
                    <label className="pet-ai-field-label">Model Name</label>
                    <input type="text" value={model} onChange={e => setModel(e.target.value)} className="pet-config-input" />
                  </div>
                  <div style={{ width: '100%' }}>
                    <label className="pet-ai-field-label">API KEY</label>
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                      <input type={showApiKey ? 'text' : 'password'} value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder="请输入 API Key..." className="pet-config-input" style={{ paddingRight: '30px' }} />
                      <button onClick={() => setShowApiKey(p => !p)} style={{ position: 'absolute', right: '7px', top: '50%', transform: 'translateY(-30%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', fontSize: '14px', lineHeight: 1, padding: 0 }}>
                        {showApiKey ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <button onClick={handleTestConnection} disabled={testStatus === 'testing'}
                    style={{ padding: '5px 14px', border: '1px solid var(--border-color)', borderRadius: '8px', background: testStatus === 'testing' ? 'var(--hover-bg)' : 'var(--card-bg)', color: 'var(--text-color)', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}>
                    {testStatus === 'testing'
                      ? <><Loader2 size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} />测试中...</>
                      : <><Link2 size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} />测试连接</>}
                  </button>
                  {testStatus === 'success' && <span style={{ fontSize: '11px', color: '#88B64D', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}><CheckCircle2 size={12} />连接成功</span>}
                  {testStatus === 'error' && <span style={{ fontSize: '11px', color: '#EE6A74', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}><XCircle size={12} />{testMsg}</span>}
                </div>
                <div style={{ fontSize: '10px', color: 'var(--text-secondary)', padding: '4px 5px', background: 'var(--hover-bg)', borderRadius: '8px', marginTop: '8px', lineHeight: 1 }}>
                  <MessageCircle size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} /><strong>对话触发</strong>：双击桌宠弹出/关闭对话框
                </div>
              </div>

              {/* ── 模型参数 ── */}
              <div className="pet-ai-section" style={{ gridColumn: 1, gridRow: 2 }}>
                <div className="sec-head">
                  <span className="sec-icon"><Settings size={12} /></span>
                  <span className="sec-title">模型参数</span>
                  <div className="sec-line" />
                </div>

                {/* Temperature 滑动条 */}
                <div style={{ marginBottom: '8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label className="pet-ai-field-label" style={{ marginBottom: 0 }}>Temperature</label>
                    <span style={{ fontSize: '10.5px', color: 'var(--text-secondary)', fontWeight: 700 }}>{Number(temperature || 0).toFixed(1)}</span>
                  </div>
                  <input type="range" min={0} max={1} step={0.1} value={Number(temperature) || 0} onChange={e => setTemperature(e.target.value)} style={{ width: '100%', marginTop: '6px' }} />
                </div>

                {/* Max Tokens + Top P */}
                <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                  <div style={{ flex: 1 }}>
                    <label className="pet-ai-field-label">Max Tokens</label>
                    <input type="number" value={maxTokens} onChange={e => setMaxTokens(e.target.value)} placeholder="" className="pet-config-input" />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label className="pet-ai-field-label">Top P</label>
                    <input type="number" value={topP} onChange={e => setTopP(e.target.value)} placeholder="" step={0.1} className="pet-config-input" />
                  </div>
                </div>

                {/* Presence / Frequency Penalty */}
                <div style={{ display: 'flex', gap: '8px' }}>
                  <div style={{ flex: 1 }}>
                    <label className="pet-ai-field-label">Presence Penalty</label>
                    <input type="number" value={presencePenalty} onChange={e => setPresencePenalty(e.target.value)} placeholder="" step={0.1} min={-2} max={2} className="pet-config-input" />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label className="pet-ai-field-label">Frequency Penalty</label>
                    <input type="number" value={frequencyPenalty} onChange={e => setFrequencyPenalty(e.target.value)} placeholder="" step={0.1} min={-2} max={2} className="pet-config-input" />
                  </div>
                </div>
              </div>
            </div>

            {/* 可拖拽分隔条：调整左右列宽度 */}
            <div
              className="pet-ai-resizer"
              style={{ gridColumn: 2, gridRow: '1 / 3' }}
              onMouseDown={(e) => {
                e.preventDefault();
                const container = aiContainerRef.current;
                if (!container) return;
                const containerW = container.getBoundingClientRect().width;
                const startX = e.clientX;
                const startW = aiLeftWidth;
                const onMove = (ev: MouseEvent) => {
                  const deltaPct = ((ev.clientX - startX) / containerW) * 100;
                  setAiLeftWidth(Math.max(20, Math.min(70, startW + deltaPct)));
                };
                const onUp = () => {
                  document.removeEventListener('mousemove', onMove);
                  document.removeEventListener('mouseup', onUp);
                };
                document.addEventListener('mousemove', onMove);
                document.addEventListener('mouseup', onUp);
              }}
            />

            {/* RIGHT: 人格设定 + 行为设定 (占 2/3) */}
            <div className="pet-ai-col" style={{ gridColumn: 3, gridRow: '1 / 3', display: 'contents' }}>

              {/* ── Section 2: 人格设定 ── */}
              <div className="pet-ai-section" style={{ gridColumn: 3, gridRow: 1 }}>
                <div className="sec-head">
                  <span className="sec-icon"><Sparkles size={12} /></span>
                  <span className="sec-title">人格设定</span>
                  <div className="sec-line" />
                </div>
                {/* 宠物名称 */}
                <div style={{ marginBottom: '8px' }}>
                  <label className="pet-ai-field-label">宠物名称</label>
                  <input type="text" value={petName} onChange={e => setPetName(e.target.value)} placeholder="给你的宠物起个名字..." className="pet-config-input" style={{ maxWidth: '200px' }} />
                </div>
                {/* 性格/说话风格 */}
                <div style={{ marginBottom: '8px' }}>
                  <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 'bold', color: 'var(--text-secondary)', marginBottom: '4px' }}>性格 / 说话风格</label>
                  <input type="text" value={personalityStyle} onChange={e => setPersonalityStyle(e.target.value)}
                    placeholder="例如：活泼可爱、温柔治愈、毒舌吐槽..." className="pet-config-input" />
                  <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', marginTop: '5px' }}>
                    {['活泼可爱', '温柔治愈', '毒舌吐槽', '睿智老成', '自由发挥'].map(label => {
                      const key = label.split(' ')[0];
                      return (
                        <button key={key} onClick={() => setPersonalityStyle(key)} className="pet-style-chip">
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {/* 详细设定 */}
                <div>
                  <label className="pet-ai-field-label">
                    宠物详细设定 <span style={{ fontWeight: 400, opacity: 0.7 }}>(System Prompt，留空则仅根据风格预设生成)</span>
                  </label>
                  <textarea ref={personaTextareaRef} value={persona} onChange={e => setPersona(e.target.value)} rows={3} className="pet-config-textarea" placeholder="详细描述宠物性格、背景、口头禅等..." style={{ minHeight: '54px', resize: 'none', overflow: 'hidden' }} />
                </div>
              </div>

              {/* ── Section 3: 行为设定 ── */}
              <div className="pet-ai-section" style={{ gridColumn: 3, gridRow: 2 }}>
                <div className="sec-head">
                  <span className="sec-icon"><MessageSquare size={12} /></span>
                  <span className="sec-title">行为设定</span>
                  <div className="sec-line" />
                </div>
                <div style={{ display: 'flex', gap: '12px', marginBottom: '8px', flexWrap: 'wrap' }}>
                  {/* 主动发言频率 */}
                  <div style={{ flex: 1, minWidth: '140px' }}>
                    <label className="pet-ai-field-label">主动发言频率</label>
                    <div style={{ marginTop: '6px' }}>
                      <PrettyDropdown
                        value={String(speechInterval)}
                        onChange={value => setSpeechInterval(+value)}
                        options={[
                          { value: '120', label: '较多 (~2分钟)' },
                          { value: '300', label: '适中 (~5分钟)' },
                          { value: '600', label: '偶尔 (~10分钟)' },
                          { value: '1200', label: '安静 (~20分钟)' },
                          { value: '3600', label: '极少 (~1小时)' },
                        ]}
                        fontSize={10}
                      />
                    </div>
                  </div>
                  {/* 记忆条数 */}
                  <div style={{ flex: 1, minWidth: '140px' }}>
                    <label className="pet-ai-field-label">对话记忆条数</label>
                    <input type="number" min={1} max={30} value={memoryCount} onChange={e => setMemoryCount(Math.max(1, Math.min(30, +e.target.value)))} className="pet-config-input" />
                  </div>
                </div>
                {/* 提醒 */}
                <label style={{ display: 'flex', alignItems: 'center', fontWeight: 'bold', fontSize: '10.5px', cursor: 'pointer', background: 'var(--hover-bg)', padding: '6px 12px', borderRadius: '10px', border: '1px solid var(--border-color)', marginBottom: '8px' }}>
                  <input type="checkbox" checked={isReminderEnabled} onChange={e => setIsReminderEnabled(e.target.checked)}
                    style={{ marginRight: '8px', width: '14px', height: '10px', cursor: 'pointer', accentColor: 'var(--primary-color)' }} />
                  <Bell size={10} style={{ marginRight: 5, verticalAlign: 'middle' }} />开启宠物计划智能提醒功能
                </label>
                <button onClick={handleSaveConfig} className="submit-btn pet-save-btn">
                  <Save size={14} style={{ marginRight: 5, verticalAlign: 'middle' }} />保存宠物设定
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── AI记忆知识图谱 ── */}
        {activePetTab === 'knowledge' && (
          <div className="pet-card-container" style={{ padding: 0, overflow: 'hidden', height: '100%' }}>
            <KnowledgeGraph />
          </div>
        )}

        {petDelete && (
          <DeleteConfirmModal
            title={petDelete.title}
            message={petDelete.message}
            onCancel={() => setPetDelete(null)}
            onConfirm={() => {
              petDelete.onConfirm();
              setPetDelete(null);
            }}
          />
        )}
      </div>
    </div>
  );
};

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

const getViewportSafePopupPos = (rect: DOMRect, popupW: number, estimatedH: number, boundary?: DOMRect) => {
  const margin = 8;
  const gap = 0;
  const bounds = boundary ?? ({ left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight, width: window.innerWidth, height: window.innerHeight } as DOMRect);
  const minLeft = Math.max(margin, bounds.left + margin);
  const maxRight = Math.min(window.innerWidth - margin, bounds.right - margin);
  const minTop = Math.max(margin, bounds.top + margin);
  const maxBottom = Math.min(window.innerHeight - margin, bounds.bottom - margin);
  const safeW = Math.min(popupW, Math.max(160, maxRight - minLeft));
  const left = clamp(rect.left, minLeft, Math.max(minLeft, maxRight - safeW));
  const belowTop = rect.bottom + gap;
  const belowHeight = maxBottom - belowTop;
  const aboveHeight = rect.top - gap - minTop;

  if (belowHeight >= 120 || belowHeight >= aboveHeight) {
    return { top: belowTop, left, width: safeW, maxHeight: Math.min(estimatedH, Math.max(120, belowHeight)) };
  }

  const safeH = Math.min(estimatedH, Math.max(120, aboveHeight));
  return { bottom: window.innerHeight - rect.top + gap, left, width: safeW, maxHeight: safeH };
};

// 通用迷你日期选择器（替换原生 input[type=date]）
// portal 渲染弹框，彻底脱离 backdrop-filter 容器的 fixed 定位限制
interface MiniDatePickerProps {
  value: string;
  onChange: (val: string) => void;
  min?: string;
  max?: string;
  placeholder?: string;
  style?: React.CSSProperties;
  className?: string;
}
const MiniDatePicker: React.FC<MiniDatePickerProps> = ({ value, onChange, min, max, placeholder = '选择日期', style, className }) => {
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState<Date>(() => value ? parseISO(value) : new Date());
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number; width: number; maxHeight: number }>({ top: 0, left: 0, width: 240, maxHeight: 300 });
  const triggerRef = useRef<HTMLDivElement>(null);

  const today = startOfDay(new Date());
  const py = cursor.getFullYear();
  const pm = cursor.getMonth();
  const gridStart = startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 });
  const gridDays = eachDayOfInterval({ start: gridStart, end: addDays(gridStart, 41) });

  const handleOpen = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const modalRect = triggerRef.current.closest('.modal-content')?.getBoundingClientRect();
      setPos(getViewportSafePopupPos(rect, 240, 230, modalRect));
    }
    if (!open && value) setCursor(parseISO(value));
    setOpen(v => !v);
  };

  const popup = open ? createPortal(
    <>
      <div style={{ position: 'fixed', inset: 0, zIndex: 9998 }} onClick={(e) => { e.stopPropagation(); setOpen(false); }} />
      <div style={{
        position: 'fixed', top: pos.top, bottom: pos.bottom, left: pos.left,
        zIndex: 9999, background: 'var(--card-bg)', border: '1px solid var(--border-color)',
        borderRadius: 10, padding: 8, boxShadow: 'var(--popup-shadow)',
        width: pos.width,
        maxHeight: pos.maxHeight,
        overflowY: 'auto',
        backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)',
      }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <button onClick={() => setCursor(new Date(py, pm - 1, 1))}
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px 6px', fontSize: 16, color: 'var(--text-secondary)', borderRadius: 5 }}>‹</button>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-color)' }}>{py}年{pm + 1}月</span>
          <button onClick={() => setCursor(new Date(py, pm + 1, 1))}
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px 6px', fontSize: 16, color: 'var(--text-secondary)', borderRadius: 5 }}>›</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', marginBottom: 4 }}>
          {['一','二','三','四','五','六','日'].map(d => (
            <div key={d} style={{ textAlign: 'center', fontSize: 10, color: 'var(--text-secondary)', padding: '2px 0' }}>{d}</div>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2 }}>
          {gridDays.map(day => {
            const ds = format(day, 'yyyy-MM-dd');
            const isSelected = ds === value;
            const isToday = isSameDay(day, today);
            const isCurrentMonth = day.getMonth() === pm;
            const disabled = (min != null && ds < min) || (max != null && ds > max);
            return (
              <button key={ds} disabled={disabled}
                onClick={() => { if (!disabled) { onChange(ds); setOpen(false); } }}
                style={{
                  padding: '2px 0', fontSize: 11, fontWeight: isSelected ? 700 : 400,
                  border: isToday && !isSelected ? '1px dashed var(--primary-color, #3b82f6)' : '1px solid transparent',
                  borderRadius: 5, cursor: disabled ? 'not-allowed' : 'pointer',
                  background: isSelected ? 'var(--primary-color, #3b82f6)' : 'transparent',
                  color: isSelected ? 'var(--card-bg)' : isCurrentMonth ? 'var(--text-color)' : 'var(--text-secondary)',
                  opacity: (!isCurrentMonth || disabled) ? 0.3 : 1,
                }}>{day.getDate()}</button>
            );
          })}
        </div>
        {value && (
          <button onClick={() => { onChange(''); setOpen(false); }}
            style={{ width: '100%', marginTop: 6, padding: '4px', fontSize: 11, border: 'none', borderRadius: 5, cursor: 'pointer', background: 'var(--hover-bg)', color: 'var(--text-secondary)' }}>
            清除
          </button>
        )}
      </div>
    </>,
    document.body
  ) : null;

  return (
    <div ref={triggerRef} className={`mini-date-picker${className ? ' ' + className : ''}`} style={style} onClick={handleOpen}>
      <span style={{ color: value ? 'var(--text-color)' : 'var(--text-secondary)', flex: 1 }}>
        {value ? format(parseISO(value), 'yyyy/MM/dd') : placeholder}
      </span>
      <SvgIcon src={arrowDownIcon} size={10} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
      {popup}
    </div>
  );
};

interface MiniMonthPickerProps {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  style?: React.CSSProperties;
  className?: string;
}
const MiniMonthPicker: React.FC<MiniMonthPickerProps> = ({ value, onChange, placeholder = '选择月份', style, className }) => {
  const [open, setOpen] = useState(false);
  const [cursorYear, setCursorYear] = useState(() => value ? parseISO(value).getFullYear() : new Date().getFullYear());
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number; width: number; maxHeight: number }>({ top: 0, left: 0, width: 240, maxHeight: 230 });
  const triggerRef = useRef<HTMLDivElement>(null);
  const selectedYear = value ? parseISO(value).getFullYear() : null;
  const selectedMonth = value ? parseISO(value).getMonth() : null;

  const handleOpen = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const boundary = triggerRef.current.closest('.modal-content')?.getBoundingClientRect();
      const base = getViewportSafePopupPos(rect, 240, 230, boundary);
      // 弹出框放在触发栏上方，紧贴触发栏顶部（2px 间距）
      const topOfTrigger = rect.top;
      const aboveBottom = window.innerHeight - topOfTrigger + 2;
      const maxHeight = Math.min(base.maxHeight, topOfTrigger - 2 - (boundary?.top ?? 0) - 8);
      setPos({ top: undefined, bottom: aboveBottom, left: base.left, width: base.width, maxHeight: Math.max(120, maxHeight) });
    }
    if (!open && value) setCursorYear(parseISO(value).getFullYear());
    setOpen(v => !v);
  };

  const popup = open ? createPortal(
    <>
      <div style={{ position: 'fixed', inset: 0, zIndex: 9998 }} onClick={(e) => { e.stopPropagation(); setOpen(false); }} />
      <div style={{
        position: 'fixed', top: pos.top, bottom: pos.bottom, left: pos.left,
        zIndex: 9999, background: 'var(--card-bg)', border: '1px solid var(--border-color)',
        borderRadius: 10, padding: 8, boxShadow: 'var(--popup-shadow)',
        width: pos.width,
        maxHeight: pos.maxHeight,
        overflowY: 'auto',
        backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)',
      }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <button onClick={() => setCursorYear(cursorYear - 1)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px 6px', fontSize: 16, color: 'var(--text-secondary)', borderRadius: 5 }}>‹</button>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-color)' }}>{cursorYear}年</span>
          <button onClick={() => setCursorYear(cursorYear + 1)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px 6px', fontSize: 16, color: 'var(--text-secondary)', borderRadius: 5 }}>›</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
          {Array.from({ length: 12 }, (_, i) => {
            const isSelected = selectedYear === cursorYear && selectedMonth === i;
            return (
              <button key={i}
                onClick={() => { onChange(`${cursorYear}-${String(i + 1).padStart(2, '0')}-01`); setOpen(false); }}
                style={{
                  padding: '6px 0', fontSize: 12, fontWeight: isSelected ? 700 : 500,
                  border: '1px solid transparent', borderRadius: 7, cursor: 'pointer',
                  background: isSelected ? 'var(--primary-color, #3b82f6)' : 'var(--hover-bg)',
                  color: isSelected ? 'var(--card-bg)' : 'var(--text-color)',
                }}
              >{i + 1}月</button>
            );
          })}
        </div>
      </div>
    </>,
    document.body
  ) : null;

  return (
    <div ref={triggerRef} className={`mini-date-picker${className ? ' ' + className : ''}`} style={style} onClick={handleOpen}>
      <span style={{ color: value ? 'var(--text-color)' : 'var(--text-secondary)', flex: 1 }}>
        {value ? format(parseISO(value), 'yyyy/MM') : placeholder}
      </span>
      <SvgIcon src={arrowDownIcon} size={10} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
      {popup}
    </div>
  );
};

// 通用迷你时间选择器（替换原生 input[type=time]）
interface MiniTimePickerProps {
  value: string;
  onChange: (val: string) => void;
  style?: React.CSSProperties;
}
const MiniTimePicker: React.FC<MiniTimePickerProps> = ({ value, onChange, style }) => {
  const [open, setOpen] = useState(false);
  const [rawInput, setRawInput] = useState(value);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setRawInput(value); }, [value]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const hour = value ? parseInt(value.split(':')[0]) : -1;
  const minute = value ? parseInt(value.split(':')[1]) : -1;

  const handleContainerClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setOpen(v => !v);
    if (!open) setTimeout(() => inputRef.current?.focus(), 0);
  };

  const handleRawChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    setRawInput(v);
    if (v === '') { onChange(''); return; }
    const match = v.match(/^(\d{1,2}):(\d{2})$/);
    if (match) {
      const h = parseInt(match[1]), m = parseInt(match[2]);
      if (h <= 23 && m <= 59) onChange(`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`);
    }
  };

  const setH = (h: number) => {
    const newVal = `${String(h).padStart(2,'0')}:${minute >= 0 ? String(minute).padStart(2,'0') : '00'}`;
    onChange(newVal); setRawInput(newVal);
  };
  const setM = (m: number) => {
    const newVal = `${hour >= 0 ? String(hour).padStart(2,'0') : '00'}:${String(m).padStart(2,'0')}`;
    onChange(newVal); setRawInput(newVal); setOpen(false);
  };

  const colStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 1, maxHeight: 120, overflowY: 'auto', flex: 1 };
  const headStyle: React.CSSProperties = { fontSize: 10, color: 'var(--text-secondary)', textAlign: 'center', padding: '2px 0', marginBottom: 2 };
  const btnStyle = (active: boolean): React.CSSProperties => ({
    padding: '2px 0', fontSize: 10, border: 'none', borderRadius: 5, cursor: 'pointer', textAlign: 'center',
    background: active ? 'var(--primary-color, #3b82f6)' : 'transparent',
    color: active ? 'var(--card-bg)' : 'var(--text-color)',
    fontWeight: active ? 700 : 400,
  });

  return (
    <div ref={containerRef} className="mini-time-picker" style={{ ...style, position: 'relative' }} onClick={handleContainerClick}>
      <input
        ref={inputRef}
        type="text"
        value={rawInput}
        onChange={handleRawChange}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') setOpen(false); }}
        placeholder="--:--"
        className="mini-time-input"
      />
      <SvgIcon src={arrowDownIcon} size={12} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
      {open && (
        <div style={{
          position: 'absolute', left: 0, right: 0, top: '100%',
          marginTop: 4, zIndex: 9999, background: 'var(--modal-bg)', border: '1px solid var(--border-color)',
          borderRadius: 10, padding: 8, boxShadow: '0 12px 28px var(--shadow-color)',
          overflowY: 'auto',
        }} onClick={e => e.stopPropagation()}>
          <div style={{ display: 'flex', gap: 6 }}>
            <div style={colStyle}>
              <div style={headStyle}>时</div>
              {Array.from({ length: 24 }, (_, h) => (
                <button key={h} onClick={() => setH(h)} style={btnStyle(h === hour)}>{String(h).padStart(2,'0')}</button>
              ))}
            </div>
            <div style={{ width: 1, background: 'var(--border-color)', margin: '20px 2px' }} />
            <div style={colStyle}>
              <div style={headStyle}>分</div>
              {[0,5,10,15,20,25,30,35,40,45,50,55].map(m => (
                <button key={m} onClick={() => setM(m)} style={btnStyle(m === minute)}>{String(m).padStart(2,'0')}</button>
              ))}
            </div>
          </div>
          {value && (
            <button onClick={() => { onChange(''); setRawInput(''); setOpen(false); }}
              style={{ width: '100%', marginTop: 6, padding: '4px', fontSize: 11, border: 'none', borderRadius: 5, cursor: 'pointer', background: 'var(--hover-bg)', color: 'var(--text-secondary)' }}>
              清除
            </button>
          )}
        </div>
      )}
    </div>
  );
};

// 象限便签边框：测量父容器尺寸后渲染等比 SVG overlay
const QuadrantBorder: React.FC = () => {
  const anchorRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const parent = anchorRef.current?.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    if (rect.width > 0) setSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry.borderBoxSize?.length) {
        setSize({ w: Math.round(entry.borderBoxSize[0].inlineSize), h: Math.round(entry.borderBoxSize[0].blockSize) });
      } else {
        const r = parent.getBoundingClientRect();
        setSize({ w: Math.round(r.width), h: Math.round(r.height) });
      }
    });
    ro.observe(parent, { box: 'border-box' });
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={anchorRef} className="quadrant-notebook-border">
      {size.w > 0 && size.h > 0 && <BianqianIcon width={size.w - 2} height={size.h - 2} strokeWidth={1.2} />}
    </div>
  );
};

// --- Main App Component ---

const App: React.FC = () => {
  // --- Tab State ---
  const [activeTab, setActiveTab] = useState<'daily' | 'grand' | 'nav' | 'pet'>(() => {
    return (localStorage.getItem('defaultTab') as 'daily' | 'grand' | 'nav' | 'pet') || 'daily';
  });

  // Settings State
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [autostart, setAutostartState] = useState(false);
  const [defaultTab, setDefaultTab] = useState<'daily' | 'grand' | 'nav' | 'pet'>(() => {
    return (localStorage.getItem('defaultTab') as 'daily' | 'grand' | 'nav' | 'pet') || 'daily';
  });
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  // 从文件存储加载应用设置
  useEffect(() => {
    petStorage.loadAppSettings().then(settings => {
      setTheme(settings.theme);
    });

    // 监听来自其他窗口的设置变化（同步）
    const cleanup = window.electronAPI?.onAppSettingsChanged((settings) => {
      if (settings.theme !== undefined) setTheme(settings.theme);
    });

    return () => cleanup?.();
  }, []);

  const handleAutostartChange = (enabled: boolean) => {
    setAutostartState(enabled);
    window.electronAPI?.setAutostart?.(enabled);
  };

  useEffect(() => {
    const isDark = theme === 'dark';
    const bg = isDark ? '#1C1930' : '#f8fafc';
    if (isDark) {
      document.documentElement.classList.add('dark-mode');
      document.body.classList.add('dark-mode');
    } else {
      document.documentElement.classList.remove('dark-mode');
      document.body.classList.remove('dark-mode');
    }
    // Set background-color directly as inline style to guarantee it overrides
    // any CSS cascade / transition glitch in Electron/Chromium
    document.documentElement.style.backgroundColor = bg;
    document.body.style.backgroundColor = bg;
    const rootEl = document.getElementById('root');
    if (rootEl) rootEl.style.backgroundColor = bg;
    petStorage.saveAppSettings({ theme });
    window.electronAPI?.broadcastAppSettings({ theme });
  }, [theme]);

  // Data Management State
  const [deleteType, setDeleteType] = useState<'day' | 'month' | 'year'>('day');
  const [deleteDate, setDeleteDate] = useState<string>(format(new Date(), 'yyyy-MM-dd'));
  const [deleteEndDate, setDeleteEndDate] = useState<string>(format(new Date(), 'yyyy-MM-dd'));

  // --- Planner State ---
  const hasLoadedTasksRef = useRef(false);
  const [tasks, setTasks] = useState<Task[]>([]);
  // 始终镜像最新任务数据，供桌宠指令（删除/完成）同步读取，避免闭包拿到过期数据
  const tasksRef = useRef<Task[]>([]);
  const prevTaskPositions = useRef<Map<string, number>>(new Map());
  const [selectedDate, setSelectedDate] = useState<Date>(startOfDay(new Date()));
  const [isMonthViewExpanded, setIsMonthViewExpanded] = useState(false);
  const [isMonthCompact, setIsMonthCompact] = useState(true);
  const [weekStartDate, setWeekStartDate] = useState<Date>(startOfWeek(new Date(), { weekStartsOn: 1 }));
  const plannerPickerTriggerRef = useRef<HTMLDivElement>(null);
  const [plannerPickerOpen, setPlannerPickerOpen] = useState(false);
  const [plannerPickerCursor, setPlannerPickerCursor] = useState<Date>(startOfDay(new Date()));
  const [plannerPickerPos, setPlannerPickerPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [selectedTagFilters, setSelectedTagFilters] = useState<string[]>([]);

  // 删除重复任务确认弹窗状态
  const [deleteConfirmTask, setDeleteConfirmTask] = useState<Task | null>(null);
  const [deleteTargetDate, setDeleteTargetDate] = useState<string>('');
  const [deleteMode, setDeleteMode] = useState<'today' | 'future' | 'range' | 'all'>('today');
  const [deleteRangeStart, setDeleteRangeStart] = useState<string>('');
  const [deleteRangeEnd, setDeleteRangeEnd] = useState<string>('');
  const [deleteModalError, setDeleteModalError] = useState<string>('');
  // 普通任务删除确认弹窗状态
  const [deleteSimpleConfirm, setDeleteSimpleConfirm] = useState<Task | null>(null);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [currentTask, setCurrentTask] = useState<string>('');
  const [currentIcon, setCurrentIcon] = useState<string>('📝');
  const [activeQuadrant, setActiveQuadrant] = useState<Task['quadrant'] | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [startTime, setStartTime] = useState<string>('');
  const [endTime, setEndTime] = useState<string>('');
  const [reminderAdvance, setReminderAdvance] = useState<number>(10); // Default 10 mins
  const [modalSubTasks, setModalSubTasks] = useState<SubTask[]>([]);
  const [newSubTaskInput, setNewSubTaskInput] = useState<string>('');
  const [editingSubTaskId, setEditingSubTaskId] = useState<string | null>(null);
  const [editingSubTaskDraft, setEditingSubTaskDraft] = useState<string>('');
  const [expandedTaskIds, setExpandedTaskIds] = useState<Set<string>>(new Set());

  // Timetable split ratio (timeline vs unscheduled aside) — user adjustable
  const [timetableSplitRatio, setTimetableSplitRatio] = useState(0.72);
  const [timetableSplitDragging, setTimetableSplitDragging] = useState(false);
  const timetableContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!timetableSplitDragging) return;
    const handleMove = (e: MouseEvent) => {
      const el = timetableContainerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const ratio = (e.clientX - rect.left) / rect.width;
      setTimetableSplitRatio(Math.max(0.35, Math.min(0.85, ratio)));
    };
    const handleUp = () => setTimetableSplitDragging(false);
    document.addEventListener('mousemove', handleMove);
    document.addEventListener('mouseup', handleUp);
    return () => {
      document.removeEventListener('mousemove', handleMove);
      document.removeEventListener('mouseup', handleUp);
    };
  }, [timetableSplitDragging]);

  // Pet state configs (loaded from file storage, used by triggerTaskCompletePetState)
  const [appPetStateConfigs, setAppPetStateConfigs] = useState<PetStateConfigs>({ ...DEFAULT_PET_STATE_CONFIGS });
  useEffect(() => {
    petStorage.loadPetStateConfigs<PetStateConfigs>().then(saved => {
      if (saved) setAppPetStateConfigs({ ...DEFAULT_PET_STATE_CONFIGS, ...saved });
    });
  }, []);

  // Inbox State
  const [newInboxTaskTitle, setNewInboxTaskTitle] = useState<string>('');
  const [showInbox, setShowInbox] = useState<boolean>(() => {
    return localStorage.getItem('showInbox') === 'true';
  });
  const [isPlannerSidebarHovered, setIsPlannerSidebarHovered] = useState<boolean>(false);

  useEffect(() => {
    localStorage.setItem('showInbox', showInbox ? 'true' : 'false');
  }, [showInbox]);

  // State for tracking active custom windows
  const [isTimerWindowActive, setIsTimerWindowActive] = useState(false);
  const [isWidgetWindowActive, setIsWidgetWindowActive] = useState(false);

  // Keep the "active" highlight in sync when floating windows are closed via their own X button
  useEffect(() => {
    const offTimer = window.electronAPI?.onTimerWindowClosed(() => setIsTimerWindowActive(false));
    const offWidget = window.electronAPI?.onWidgetWindowClosed(() => setIsWidgetWindowActive(false));
    return () => {
      offTimer?.();
      offWidget?.();
    };
  }, []);

  // Repeat State
  const [repeatType, setRepeatType] = useState<RepeatRule['type']>('none');
  const [repeatInterval, setRepeatInterval] = useState<number>(1);
  const [repeatEndDate, setRepeatEndDate] = useState<string>('');

  // Main Layout Mode: 'quadrant' (Eisenhower Grid) or 'timetable' (Course Table)
  const [viewLayout, setViewLayout] = useState<'quadrant' | 'timetable'>(() => {
    return (localStorage.getItem('defaultLayout') as 'quadrant' | 'timetable') || 'quadrant';
  });

  // Timetable sub-view mode: 'partial' (scrollable, default) or 'full' (fit all 24h on screen)
  const [timetableViewMode, setTimetableViewMode] = useState<'partial' | 'full'>('partial');

  useEffect(() => {
    localStorage.setItem('defaultLayout', viewLayout);
  }, [viewLayout]);

  // Calendar swipe handlers
  const calDragStart = useRef<number | null>(null);
  const calIsDragging = useRef(false);
  const [calDragPercent, setCalDragPercent] = useState(0);
  const [calIsAnimating, setCalIsAnimating] = useState(false);
  const calendarBodyRef = useRef<HTMLDivElement>(null);
  const timetableTimelineRef = useRef<HTMLDivElement>(null);

  // Auto Scroll to current time slot
  useEffect(() => {
    if (viewLayout === 'timetable' && timetableTimelineRef.current) {
      const currentHour = new Date().getHours();
      // Total timeline height is 1200px covering 24 hours (50px per hour)
      const scrollPosition = Math.max(0, (currentHour * 50) - 150); // Center the current hour block roughly
      timetableTimelineRef.current.scrollTo({ top: scrollPosition, behavior: 'smooth' });
    }
  }, [viewLayout, selectedDate]);

  // Stats State
  const [showStats, setShowStats] = useState(false);
  const [statsRange, setStatsRange] = useState<'week' | 'month' | 'year' | 'custom'>('week');
  const [statsCustomStart, setStatsCustomStart] = useState<string>(format(startOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd'));
  const [statsCustomEnd, setStatsCustomEnd] = useState<string>(format(endOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd'));

  // Drag-over indicator for within-quadrant reordering
  const [dragOverTaskId, setDragOverTaskId] = useState<string | null>(null);
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [movedHighlightTaskId, setMovedHighlightTaskId] = useState<string | null>(null);
  const movedHighlightTimerRef = useRef<number | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  // Custom hover tooltip for the week-view day cells (shows full date + task count)
  const [weekTip, setWeekTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const isDraggingRef = useRef(false);
  const pointerDragRef = useRef<{
    taskId: string;
    sourceIndex: number;
    sourceQuadrant: Task['quadrant'];
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
    active: boolean;
    pointerId: number;
    sourceEl: HTMLElement;
  } | null>(null);
  const ghostElRef = useRef<HTMLElement | null>(null);
  const suppressNextClickRef = useRef(false);




  // Tags state
  const [currentTags, setCurrentTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [isTagDropdownOpen, setIsTagDropdownOpen] = useState(false);
  const [openModalDropdown, setOpenModalDropdown] = useState<'type' | 'repeat' | 'reminder' | 'goal' | 'taskLinkMode' | 'taskLinkCompare' | 'speechFreq' | 'deleteType' | null>(null);
  const modalFormBodyRef = useRef<HTMLDivElement>(null);

  // Goal linkage state
  const [currentLinkedGoal, setCurrentLinkedGoal] = useState<{ key?: string; planId: string; nodeId: string; barId?: string; label: string; nodeStyle?: _NodeStyle } | null>(null);
  const [goalTree, setGoalTree] = useState<GoalNodeOption[]>([]);
  const [expandedGoalNodeKeys, setExpandedGoalNodeKeys] = useState<Set<string>>(new Set());
  const [goalSearchMode, setGoalSearchMode] = useState(false);
  const [goalSearchText, setGoalSearchText] = useState('');

  // Global categories (pre-defined tags)
  const [globalCategories, setGlobalCategories] = useState<string[]>([]);
  const [showCategoryInput, setShowCategoryInput] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [showCategoryDropdown, setShowCategoryDropdown] = useState(false);

  const handleDeleteData = () => {
    const startDate = new Date(deleteDate);
    const endDate = new Date(deleteEndDate);

    if (deleteType === 'day' && startDate > endDate) {
      alert('❌ 结束时间不得早于开始时间，请重新选择范围！');
      return;
    }

    if (!window.confirm('⚠️ 确定要删除选定范围内的数据吗？此操作不可撤销！')) return;

    let newTasks = [...tasks];
    let deletedCount = 0;

    if (deleteType === 'day') {
      const startStr = format(startDate, 'yyyy-MM-dd');
      const endStr = format(endDate, 'yyyy-MM-dd');
      newTasks = tasks.filter((t) => {
        if (t.date >= startStr && t.date <= endStr) {
          deletedCount++;
          return false;
        }
        return true;
      });
    } else if (deleteType === 'month') {
      const targetStr = format(startDate, 'yyyy-MM');
      newTasks = tasks.filter((t) => {
        if (t.date.startsWith(targetStr)) {
          deletedCount++;
          return false;
        }
        return true;
      });
    } else if (deleteType === 'year') {
      const targetStr = format(startDate, 'yyyy');
      newTasks = tasks.filter((t) => {
        if (t.date.startsWith(targetStr)) {
          deletedCount++;
          return false;
        }
        return true;
      });
    }

    setTasks(newTasks);
    alert(`已删除 ${deletedCount} 条计划数据。`);
  };

  const calculateStats = () => {
    let start: Date;
    let end: Date;

    const endOfDayLocal = (date: Date) => {
      const d = new Date(date);
      d.setHours(23, 59, 59, 999);
      return d;
    };

    if (statsRange === 'week') {
      start = startOfWeek(new Date(), { weekStartsOn: 1 });
      end = endOfWeek(new Date(), { weekStartsOn: 1 });
    } else if (statsRange === 'month') {
      start = startOfMonth(new Date());
      end = endOfMonth(new Date());
    } else if (statsRange === 'year') {
      start = startOfDay(startOfYear(new Date()));
      end = endOfDayLocal(endOfYear(new Date()));
    } else {
      // custom range
      start = startOfDay(parseISO(statsCustomStart));
      end = endOfDayLocal(parseISO(statsCustomEnd));
    }

    const days = eachDayOfInterval({ start, end });
    let totalTasks = 0;
    let completedTasks = 0;

    const quadrantCounts = {
      'urgent-important': 0,
      'important-not-urgent': 0,
      'urgent-not-important': 0,
      'not-important-not-urgent': 0,
    };

    const stackedData: StackedDayData[] = [];
    const scheduledStackedData: StackedDayData[] = [];

    days.forEach((day) => {
      const dailyTasks = getDisplayTasks(day);
      let ui = 0;
      let inu = 0;
      let uni = 0;
      let ninu = 0;

      let s_ui = 0;
      let s_inu = 0;
      let s_uni = 0;
      let s_ninu = 0;

      dailyTasks.forEach((t) => {
        totalTasks++;

        // Count for scheduled
        if (t.quadrant === 'urgent-important') s_ui++;
        else if (t.quadrant === 'important-not-urgent') s_inu++;
        else if (t.quadrant === 'urgent-not-important') s_uni++;
        else if (t.quadrant === 'not-important-not-urgent') s_ninu++;

        if (t.completed) {
          completedTasks++;
          if (t.quadrant === 'urgent-important') ui++;
          else if (t.quadrant === 'important-not-urgent') inu++;
          else if (t.quadrant === 'urgent-not-important') uni++;
          else if (t.quadrant === 'not-important-not-urgent') ninu++;
        }
        quadrantCounts[t.quadrant]++;
      });

      stackedData.push({
        date: format(day, 'yyyy/MM/dd'),
        ui,
        inu,
        uni,
        ninu,
      });

      scheduledStackedData.push({
        date: format(day, 'yyyy/MM/dd'),
        ui: s_ui,
        inu: s_inu,
        uni: s_uni,
        ninu: s_ninu,
      });
    });

    const completionRate = totalTasks > 0 ? (completedTasks / totalTasks) * 100 : 0;

    const pieData = Object.entries(quadrantCounts).map(([key, value]) => ({
      label: QUADRANT_LABELS[key as keyof typeof QUADRANT_LABELS],
      value,
      color: QUADRANT_COLORS[key as keyof typeof QUADRANT_COLORS],
    }));

    // Focus Statistics
    const focusHistoryStr = localStorage.getItem('focus_history');
    const focusHistory: { date: string; duration: number }[] = focusHistoryStr ? JSON.parse(focusHistoryStr) : [];

    const focusInInterval = focusHistory.filter((session) => {
      const d = parseISO(session.date);
      return d >= start && d <= end;
    });

    const focusCount = focusInInterval.length;
    const focusDurationMinutes = focusInInterval.reduce((sum, s) => sum + s.duration, 0);

    const formatFocusDuration = (minutes: number) => {
      if (minutes < 60) return `${minutes} 分钟`;
      const hrs = Math.floor(minutes / 60);
      const mins = minutes % 60;
      return mins > 0 ? `${hrs} 小时 ${mins} 分钟` : `${hrs} 小时`;
    };

    const focusDurationStr = formatFocusDuration(focusDurationMinutes);

    let advice = '高效自律，继续保持卓越的执行力！';
    const totalQ = Object.values(quadrantCounts).reduce((a, b) => a + b, 0);
    if (totalQ > 0) {
      if (quadrantCounts['urgent-important'] / totalQ > 0.5)
        advice =
          '"重要紧急"的任务占比过高，就像在四处"灭火"。尝试更早地拆解和筹备，把精力逐步释放给"重要不紧急"的事项。';
      else if (quadrantCounts['urgent-not-important'] / totalQ > 0.3)
        advice = '你似乎在应对过多外界干扰 and 琐事。思考哪些事情可以拒绝或委派，减少被动投入。';
      else if (quadrantCounts['not-important-not-urgent'] / totalQ > 0.2)
        advice = '警惕低效陷阱：有一些非必要事项可能在消耗你的黄金时间，建议做减法。';
      else if (quadrantCounts['important-not-urgent'] / totalQ < 0.2)
        advice =
          '建议增加"重要不紧急"的投入（学习、锻炼、长期规划），它们是稳定成长的核心燃料。';
    }

    return { totalTasks, completedTasks, completionRate, pieData, advice, stackedData, scheduledStackedData, focusCount, focusDurationStr };
  };

  const shiftWeek = (deltaWeeks: number) => {
    setWeekStartDate((prev) => addWeeks(prev, deltaWeeks));
  };

  const goToday = () => {
    const today = startOfDay(new Date());
    setSelectedDate(today);
    setWeekStartDate(startOfWeek(today, { weekStartsOn: 1 }));
  };

  // Keep weekStartDate synced with selectedDate
  // REMOVED: Since it snaps weekStartDate back during week navigation.
  // Instead, we explicitly setWeekStartDate when the user selects a date.

  // Load Data
  useEffect(() => {
    const loadData = async () => {
      const savedTasks = await storage.read<Task[]>('tasks');
      hasLoadedTasksRef.current = true;
      if (savedTasks) setTasks(savedTasks);
      const savedCategories = await storage.read<string[]>('globalCategories');
      if (savedCategories) setGlobalCategories(savedCategories);
    };
    loadData();
  }, []);

  // Save Data — skip the initial render to avoid overwriting loaded data
  useEffect(() => {
    if (!hasLoadedTasksRef.current) return;
    storage.write('tasks', tasks);
  }, [tasks]);

  useEffect(() => {
    if (!hasLoadedTasksRef.current) return;
    storage.write('globalCategories', globalCategories);
  }, [globalCategories]);

  // Sync to Electron Widget
  useEffect(() => {
    tasksRef.current = tasks;
    window.electronAPI?.syncTaskData({ tasks });
  }, [tasks]);

  // Timed Schedule reminder listener (polls every 30 seconds for maximum reactivity)
  useEffect(() => {
    const interval = setInterval(() => {
      const now = new Date();
      const todayStr = format(now, 'yyyy-MM-dd');
      const currentHour = now.getHours();
      const currentMin = now.getMinutes();
      const currentMinutesOfDay = currentHour * 60 + currentMin;

      // Get all of today's tasks
      const todayTasks = getDisplayTasks(now);

      todayTasks.forEach(task => {
        // Only trigger if individual task reminder is enabled!
        if (!task.startTime || task.completed || !task.isReminderEnabled) return;

        const [th, tm] = task.startTime.split(':').map(Number);
        const taskMinutesOfDay = th * 60 + tm;

        // Calculate time difference
        const diffMinutes = taskMinutesOfDay - currentMinutesOfDay;

        // Trigger alert if it matches the individual task's configured reminder advance minutes
        const alertAdvance = task.reminderAdvanceMinutes || 10;
        const alertSessionKey = `alert_triggered_${task.id}_${todayStr}_${task.startTime}`;

        if (diffMinutes === alertAdvance && !localStorage.getItem(alertSessionKey)) {
          localStorage.setItem(alertSessionKey, 'true');
          window.electronAPI?.triggerScheduleAlert(task.title, `${task.startTime}-${task.endTime || ''}`);
        }
      });
    }, 30000);

    return () => clearInterval(interval);
  }, [tasks, selectedDate]);

  // Listen for widget actions（Electron IPC + BroadcastChannel/localStorage 兜底）
  useEffect(() => {
    const sendResultToPet = (r: { requestId?: string; ok: boolean; message: string }) => {
      window.electronAPI?.sendPetCommandResult?.(r);
      try {
        const channel = new BroadcastChannel('pet-command-result');
        channel.postMessage(r);
        channel.close();
      } catch {}
      try {
        localStorage.setItem('pet-command-result', JSON.stringify({ ...r, _ts: Date.now() }));
      } catch {}
    };

    const handledWidgetActionIds = new Set<string>();

    const handleWidgetAction = async (action: any) => {
      if (action?.requestId) {
        if (handledWidgetActionIds.has(action.requestId)) return;
        handledWidgetActionIds.add(action.requestId);
        window.setTimeout(() => handledWidgetActionIds.delete(action.requestId), 30000);
      }
      const sendResult = sendResultToPet;

      // 解析 action.date 为日期作用域（支持自然语言自定义时间范围）
      // 单天：'today' | '今天' | '昨天' | '2026-08-07'
      // 星期锚点：'本周三' | '上周三' | '下周五一' | '上周一'
      // 本月某号：'本月1号' | '1号' | '上月15号'
      // 区间：'上周三到今天' | '从8月1日到8月7日' | '7.29~8.7'
      // 固定范围：'week' 本周 / 'month' 本月 / 'last-week' 上周 / 'next-month' 下月
      // 最近/未来 N 天：'last7' | '最近7天' | '近一周' | '未来14天'
      // 显式范围：配合 action.startDate / action.endDate（yyyy-MM-dd）或 date='range'
      const resolveDateScope = (raw?: string, opts?: { startDate?: string; endDate?: string }) => {
        const now = new Date();
        const toLabel = (ds: Date, de: Date) =>
          `${format(ds, 'M月d日')} ~ ${format(de, 'M月d日')}`;
        const range = (s: Date, e: Date, label?: string) => {
          const ordered = s > e ? [e, s] : [s, e];
          return {
            label: label || toLabel(ordered[0], ordered[1]),
            dates: new Set(eachDayOfInterval({ start: ordered[0], end: ordered[1] }).map((d) => format(d, 'yyyy-MM-dd'))),
          };
        };
        // 显式起止范围优先（支持 date='range' 或直接传 startDate/endDate）
        if (opts?.startDate && opts?.endDate) {
          const s = parseISO(opts.startDate);
          const e = parseISO(opts.endDate);
          if (!isNaN(s.getTime()) && !isNaN(e.getTime())) return range(s, e);
        }

        // 单点日期解析：今天/昨天/本周三/上周三/本月1号/8月7日/2026-08-07
        const WEEKDAYS: Record<string, number> = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '日': 0, '天': 0, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '0': 0, '7': 0 };
        const parseDatePoint = (p: string): Date | null => {
          const s = p.trim().toLowerCase();
          if (!s) return null;
          if (['今天', 'today', '今'].includes(s)) return startOfDay(now);
          if (['昨天', 'yesterday'].includes(s)) return startOfDay(addDays(now, -1));
          if (['前天'].includes(s)) return startOfDay(addDays(now, -2));
          if (['明天', 'tomorrow'].includes(s)) return startOfDay(addDays(now, 1));
          if (['后天'].includes(s)) return startOfDay(addDays(now, 2));
          // 纯日期：2026-08-07 / 8.7 / 8月7日 / 8月7号
          const m1 = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
          if (m1) { const d = parseISO(`${m1[1]}-${m1[2].padStart(2, '0')}-${m1[3].padStart(2, '0')}`); if (!isNaN(d.getTime())) return startOfDay(d); }
          const m2 = s.match(/^(\d{1,2})[.\-/月](\d{1,2})[日号]?$/);
          if (m2) { const d = new Date(now.getFullYear(), parseInt(m2[1], 10) - 1, parseInt(m2[2], 10)); if (!isNaN(d.getTime())) return startOfDay(d); }
          // 星期锚点：本周三 / 上周三 / 下周五一
          const wm = s.match(/(本周|这周|上周|下周|这周)?\s*(一|二|三|四|五|六|日|天|1|2|3|4|5|6|0|7)\s*(号|日)?$/);
          if (wm && /[一二三四五六日天0-9]/.test(wm[2])) {
            const dow = WEEKDAYS[wm[2]];
            const base = startOfWeek(now, { weekStartsOn: 1 });
            let day = addDays(base, dow === 0 ? 6 : dow - 1); // 本周该星期几
            const shift = wm[1] === '上周' ? -7 : wm[1] === '下周' ? 7 : 0;
            if (wm[1] === '本周' || wm[1] === '这周') { /* 本周，不偏移 */ }
            else if (!wm[1]) {
              // 无前缀：取最近过去/今天的该星期几（含今天）
              if (day > startOfDay(now)) day = addDays(day, -7);
            } else day = addDays(day, shift);
            return startOfDay(day);
          }
          // 本月/上月 X 号
          const dm = s.match(/(本月|上月|下月|这个月|上个月|下个月)?\s*(\d{1,2})\s*号?$/);
          if (dm && /^\d+$/.test(dm[2]) && !wm) {
            const dom = parseInt(dm[2], 10);
            let mo = now.getMonth();
            if (dm[1] === '上月' || dm[1] === '上个月') mo -= 1;
            else if (dm[1] === '下月' || dm[1] === '下个月') mo += 1;
            const d = new Date(now.getFullYear(), mo, dom);
            if (!isNaN(d.getTime())) return startOfDay(d);
          }
          return null;
        };

        const text = (raw || '').trim();
        const key = text.toLowerCase();
        // 区间解析：'X到Y' | '从X到Y' | 'X至Y' | 'X~Y'
        const seg = text.match(/^(?:从)?\s*(.+?)\s*(?:到|至|～|~)\s*(.+?)\s*$/);
        if (seg) {
          const s = parseDatePoint(seg[1]);
          const e = parseDatePoint(seg[2]);
          if (s && e) return range(s, e, `${format(s, 'M月d日')} 到 ${format(e, 'M月d日')}`);
        }

        if (['week', '本周', 'this-week', 'thisweek'].includes(key)) {
          const s = startOfWeek(now, { weekStartsOn: 1 });
          const e = endOfWeek(now, { weekStartsOn: 1 });
          return range(s, e, `本周（${toLabel(s, e)}）`);
        }
        if (['month', '本月', 'this-month', 'thismonth'].includes(key)) {
          const s = startOfMonth(now);
          const e = endOfMonth(now);
          return range(s, e, `本月（${format(s, 'yyyy年M月')}）`);
        }
        if (['last-week', '上周', 'prev-week'].includes(key)) {
          const s = startOfWeek(addDays(now, -7), { weekStartsOn: 1 });
          const e = endOfWeek(addDays(now, -7), { weekStartsOn: 1 });
          return range(s, e, `上周（${toLabel(s, e)}）`);
        }
        if (['next-week', '下周'].includes(key)) {
          const s = startOfWeek(addDays(now, 7), { weekStartsOn: 1 });
          const e = endOfWeek(addDays(now, 7), { weekStartsOn: 1 });
          return range(s, e, `下周（${toLabel(s, e)}）`);
        }
        if (['last-month', '上月', 'prev-month'].includes(key)) {
          const s = startOfMonth(addDays(startOfMonth(now), -1));
          const e = endOfMonth(addDays(startOfMonth(now), -1));
          return range(s, e, `上月（${format(s, 'yyyy年M月')}）`);
        }
        if (['next-month', '下月', 'next-month'].includes(key)) {
          const s = startOfMonth(addDays(endOfMonth(now), 1));
          const e = endOfMonth(addDays(endOfMonth(now), 1));
          return range(s, e, `下月（${format(s, 'yyyy年M月')}）`);
        }
        // 最近 / 未来 N 天：'last7' | '最近7天' | '近一周' | '未来14天'
        const rel = key.match(/^(last|next|最近|未来|近)?\s*(\d+)\s*(天|日|周|week|月|month)?$/);
        if (rel) {
          const dir = rel[1] ? (['next', '未来'].includes(rel[1]) ? 1 : -1) : -1;
          const n = parseInt(rel[2], 10) || 1;
          const unit = rel[3] || '天';
          const days = unit === '周' || unit === 'week' ? n * 7 : unit === '月' || unit === 'month' ? n * 30 : n;
          if (dir < 0) {
            const s = startOfDay(addDays(now, -days));
            return range(s, now, `最近${days}天（${toLabel(s, now)}）`);
          }
          const e = startOfDay(addDays(now, days));
          return range(now, e, `未来${days}天（${toLabel(now, e)}）`);
        }
        // 单点日期（自然语言或 yyyy-MM-dd）
        const single = parseDatePoint(text);
        if (single) return { label: format(single, 'yyyy-MM-dd'), dates: new Set([format(single, 'yyyy-MM-dd')]) };
        const dayStr = raw && raw !== 'today' && raw !== '今天'
          ? raw
          : format(now, 'yyyy-MM-dd');
        return { label: dayStr, dates: new Set([dayStr]) };
      };

      // 为作用域内的重复任务生成 override 子任务（与手动勾选 virtual 任务的 toggleTask 逻辑一致）。
      // 重复任务在 tasks 中只有一条 parent（date=起始日），批量操作需在其命中的每一天创建
      // parentId 指向 parent 的 override 子任务，daily 视图才会把它当作当天真实任务显示完成状态。
      const buildRepeatOverrides = (
        current: Task[],
        scope: { dates: Set<string> },
        patch: Partial<Task>,
        onlyWhen?: (parent: Task) => boolean,
      ): Task[] => {
        const overrides: Task[] = [];
        current
          .filter((t) => t.repeat && t.repeat.type !== 'none' && !t.parentId)
          .forEach((parent) => {
            if (onlyWhen && !onlyWhen(parent)) return;
            scope.dates.forEach((d) => {
              if (!isTaskOnDate(parent, parseISO(d))) return;
              const exists = current.some((x) => x.parentId === parent.id && x.date === d);
              if (exists) return; // 已有 override（如手动勾选过），不覆盖
              overrides.push({
                ...parent,
                id: `${parent.id}__${d}`,
                date: d,
                completed: false,
                parentId: parent.id,
                ...patch,
              });
            });
          });
        return overrides;
      };

      if (action.type === 'toggle-task' && action.taskId) {
        setTasks((currentTasks) =>
          currentTasks.map((t) => (t.id === action.taskId ? { ...t, completed: !t.completed } : t)),
        );
        return;
      }

      // 统计自定义时间段的任务：完成数 / 未完成数 / 完成率，可选查看计划内容
      if (action.type === 'stats-task') {
        const scope = resolveDateScope(action.date, { startDate: action.startDate, endDate: action.endDate });
        const current = tasksRef.current;
        const inScope = current.filter((t) => scope.dates.has(t.date));
        const done = inScope.filter((t) => t.completed);
        const todo = inScope.filter((t) => !t.completed);
        const total = inScope.length;
        const rate = total > 0 ? Math.round((done.length / total) * 100) : 0;
        const detail = action.detail === true || action.includeContent === true;

        let msg = `${scope.label} 共 ${total} 条任务：已完成 ${done.length} 条，未完成 ${todo.length} 条，完成率 ${rate}%`;
        if (detail) {
          const fmt = (t: Task) => `· ${t.date} ${t.startTime ? t.startTime + ' ' : ''}${t.title}`;
          const doneList = done.length ? done.map(fmt).join('\n') : '（无）';
          const todoList = todo.length ? todo.map(fmt).join('\n') : '（无）';
          msg += `\n\n【已完成 ${done.length} 条】\n${doneList}\n\n【未完成 ${todo.length} 条】\n${todoList}`;
        }
        sendResult({ requestId: action.requestId, ok: true, message: msg });
        return;
      }

      if (action.type === 'open-tab') {
        const tab = action.tab || 'daily';
        if (['daily', 'grand', 'nav', 'pet'].includes(tab)) setActiveTab(tab as any);
        sendResult({ requestId: action.requestId, ok: true, message: `已切换到${tab === 'grand' ? '计划导图' : tab === 'nav' ? '我的导航' : tab === 'daily' ? '日常计划' : '桌宠'}页面` });
        return;
      }

      if (action.type === 'open-task-date') {
        setActiveTab('daily');
        if (action.taskDate) {
          const targetDate = parseISO(action.taskDate);
          if (!isNaN(targetDate.getTime())) {
            setSelectedDate(startOfDay(targetDate));
          }
        }
        sendResult({ requestId: action.requestId, ok: true, message: '已打开计划制定页面' });
        return;
      }

      if (action.type === 'create-task') {
        const title = (action.title || '').trim();
        if (!title) { sendResult({ requestId: action.requestId, ok: false, message: '任务标题不能为空' }); return; }
        const today = format(new Date(), 'yyyy-MM-dd');
        const ALLOWED_QUADRANTS = ['urgent-important', 'important-not-urgent', 'urgent-not-important', 'not-important-not-urgent'];
        const quadrant = (ALLOWED_QUADRANTS.includes(action.quadrant) ? action.quadrant : 'important-not-urgent') as Task['quadrant'];
        const newTask: Task = {
          id: `t-${Date.now()}`,
          title,
          icon: '📝',
          quadrant,
          completed: false,
          date: action.date || today,
          startTime: action.time || '',
          isReminderEnabled: false,
        };
        setTasks((currentTasks) => {
          const next = [...currentTasks, newTask];
          storage.write('tasks', next);
          window.electronAPI?.syncTaskData?.({ tasks: next });
          return next;
        });
        sendResult({
          requestId: action.requestId,
          ok: true,
          message: `已创建任务「${title}」${newTask.date ? `（${newTask.date}${newTask.startTime ? ' ' + newTask.startTime : ''}）` : ''}`,
        });
        return;
      }

      if (action.type === 'create-plan') {
        console.log('[create-plan] action received:', JSON.stringify(action));
        const name = (action.name || '').trim();
        if (!name) { sendResult({ requestId: action.requestId, ok: false, message: '计划名称不能为空' }); return; }
        const plans: any[] = (await storage.read('grandPlans')) || [];
        const now = Date.now();
        const pid = `plan-${now}`;
        const planType: string = action.planType || 'tree';
        console.log('[create-plan] planType:', planType, 'name:', name);
        let root: any;
        let typeLabel = '思维导图';

        if (planType === 'timeline') {
          // 时间轴：每个节点带 timelinePos
          typeLabel = '时间轴';
          let nodeSeq = 0;
          const rawNodes: any[] = Array.isArray(action.nodes) ? action.nodes : [];
          const children = rawNodes.map((n: any, i: number) => ({
            id: `node-${now}-${nodeSeq++}`,
            content: String(n?.content || '').trim() || `节点${i + 1}`,
            timelinePos: typeof n?.timelinePos === 'number' ? n.timelinePos : 240 + i * 240,
            timelineX: typeof n?.timelinePos === 'number' ? n.timelinePos : 240 + i * 240,
            children: [],
          }));
          root = { id: `root-${now}`, content: name, children };
          plans.push({ id: pid, title: name, icon: '📅', type: 'timeline-axis', timelineLayout: 'horizontal', root });

        } else if (planType === 'gantt') {
          // 甘特图：列名 + 行名
          typeLabel = '甘特图';
          const columns: string[] = Array.isArray(action.columns) && action.columns.length > 0
            ? action.columns.map(String)
            : ['阶段1', '阶段2', '阶段3', '阶段4'];
          const rowNames: string[] = Array.isArray(action.rows) && action.rows.length > 0
            ? action.rows.map(String)
            : ['任务A', '任务B', '任务C'];
          let nodeSeq = 0;
          const children = rowNames.map((r: string) => ({
            id: `node-${now}-${nodeSeq++}`,
            content: r,
            isGanttRow: true,
            ganttBars: [],
            children: [],
          }));
          root = { id: `root-${now}`, content: name, isGanttRow: false, ganttColumns: columns, children };
          plans.push({ id: pid, title: name, icon: '📊', type: 'gantt', timelineLayout: 'horizontal', root });

        } else if (planType === 'table') {
          // 时间表格：自动生成本月日历
          typeLabel = '时间表格';
          const today = new Date();
          const year = today.getFullYear();
          const month = today.getMonth();
          const monthNum = month + 1;
          const dayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
          const firstDow = new Date(year, month, 1).getDay();
          const firstColIndex = firstDow === 0 ? 6 : firstDow - 1;
          const daysInMonth = new Date(year, monthNum, 0).getDate();
          const weekCount = Math.ceil((firstColIndex + daysInMonth) / 7);
          const children: any[] = [];
          for (let week = 0; week < weekCount; week++) {
            const cells: string[] = Array(7).fill('');
            const bars: any[] = [];
            for (let col = 0; col < 7; col++) {
              const day = week * 7 + col - firstColIndex + 1;
              if (day >= 1 && day <= daysInMonth) {
                cells[col] = `${monthNum}月${day}日`;
                if (day === 1) bars.push({ id: `bar_${now}_1`, start: col, end: col });
              }
            }
            children.push({ id: `node-${now}-${week}`, content: '', children: [], tableCells: cells, tableBars: bars });
          }
          root = {
            id: `root-${now}`, content: `${year}年${monthNum}月`, children,
            tableColumns: dayNames, tableHeaderRows: [dayNames],
            tableRowOrder: children.map((c: any) => c.id),
            tableRowHeights: children.map(() => 80), isTableRow: false,
          };
          plans.push({ id: pid, title: name, icon: '📆', type: 'table', timelineLayout: 'horizontal', root });

        } else {
          // tree 思维导图（默认）
          typeLabel = '思维导图';
          let nodeSeq = 0;
          const toPlanNode = (n: any): any => ({
            id: `node-${now}-${nodeSeq++}`,
            content: String(n?.content || '').trim() || '未命名',
            children: Array.isArray(n?.children) ? n.children.map(toPlanNode) : [],
          });
          const rawNodes: any[] = Array.isArray(action.nodes) ? action.nodes : [];
          const children = rawNodes.map(toPlanNode);
          root = { id: `root-${now}`, content: name, children };
          plans.push({ id: pid, title: name, icon: '🎯', type: 'tree', root });
        }

        await storage.write('grandPlans', plans);
        console.log('[create-plan] written to storage, switching tab and emitting event');
        // 先切换到 grand tab（让 GrandPlanView 挂载），再延迟发事件确保监听器已注册
        setActiveTab('grand');
        setTimeout(() => emitPetEvent(PET_BUS.GRANDPLAN_UPDATED), 100);
        const childCount = Array.isArray(root?.children) ? root.children.length : 0;
        sendResult({ requestId: action.requestId, ok: true, message: `已创建${typeLabel}「${name}」${childCount > 0 ? `，包含 ${childCount} 个${planType === 'gantt' ? '行' : '节点'}` : ''}` });
        return;
      }

      if (action.type === 'create-nav') {
        const title = (action.title || '').trim();
        const url = (action.url || '').trim();
        if (!title || !url) { sendResult({ requestId: action.requestId, ok: false, message: '导航需要标题和链接' }); return; }
        const categories: any[] = (await storage.read('nav_categories')) || [];
        // 按用户指定的分类名定位（精确匹配 → 包含匹配），找不到则自动新建该分类；
        // 不指定 category 时默认放进"常用工具"（该分类是默认存在的），再退化为 categories[0]
        const wantCat = (action.category || '').trim();
        let target: any = null;
        if (wantCat) {
          target = categories.find(c => c.name === wantCat)
            || categories.find(c => c.name.includes(wantCat) || wantCat.includes(c.name));
          if (!target) {
            target = { id: `cat-${Date.now()}`, name: wantCat, icon: '🔗' };
            categories.push(target);
            await storage.write('nav_categories', categories);
          }
        } else {
          target = categories.find(c => c.name === '常用工具') || categories[0];
          if (!target) {
            target = { id: `cat-${Date.now()}`, name: '常用工具', icon: '🔗' };
            categories.push(target);
            await storage.write('nav_categories', categories);
          }
        }
        const links: any[] = (await storage.read('nav_links')) || [];
        links.push({ id: `nav-${Date.now()}`, categoryId: target.id, title, url, type: 'url', description: action.description || '', icon: action.icon || '' });
        await storage.write('nav_links', links);
        emitPetEvent(PET_BUS.NAV_UPDATED);
        setActiveTab('nav');
        sendResult({ requestId: action.requestId, ok: true, message: `已创建导航「${title}」→ ${url}（分类：${target.name}）` });
        return;
      }

      if (action.type === 'delete-task') {
        const scope = resolveDateScope(action.date, { startDate: action.startDate, endDate: action.endDate });
        const all = action.all === true;
        const title = (action.title || '').trim();
        const scopeAll = all || !title;
        const current = tasksRef.current;
        const match = (t: Task) => scope.dates.has(t.date) && (scopeAll || (title && t.title.includes(title)));
        const removed = current.filter(match).length;
        const next = current.filter((t) => !match(t));
        setTasks(next);
        sendResult({
          requestId: action.requestId,
          ok: true,
          message: scopeAll
            ? `已删除 ${scope.label} 的全部任务（${removed} 条）`
            : (removed > 0 ? `已删除「${title}」等 ${removed} 条任务` : `没有找到匹配的「${title}」任务`),
        });
        return;
      }

      if (action.type === 'complete-task') {
        const scope = resolveDateScope(action.date, { startDate: action.startDate, endDate: action.endDate });
        const all = action.all === true;
        const title = (action.title || '').trim();
        const scopeAll = all || !title;
        const current = tasksRef.current;
        let changed = 0;
        const next = current.map((t) => {
          const inScope = scope.dates.has(t.date) && (scopeAll || (title && t.title.includes(title)));
          if (inScope && !t.completed) { changed++; return { ...t, completed: true }; }
          return t;
        });
        const overrides = buildRepeatOverrides(
          current,
          scope,
          { completed: true },
          (p) => scopeAll || (title && p.title.includes(title)),
        );
        changed += overrides.length;
        setTasks([...next, ...overrides]);
        sendResult({
          requestId: action.requestId,
          ok: true,
          message: scopeAll
            ? `已将 ${scope.label} 的全部任务标记为完成（${changed} 条）`
            : (changed > 0 ? `已将「${title}」标记为完成` : `没有找到需完成的「${title}」任务`),
        });
        return;
      }

      if (action.type === 'edit-task') {
        const date = (action.date || format(new Date(), 'yyyy-MM-dd')).toString();
        const title = (action.title || '').trim();
        if (!title) { sendResult({ requestId: action.requestId, ok: false, message: '编辑任务需要 title 定位' }); return; }
        const current = tasksRef.current;
        let changed = 0;
        const ALLOWED_QUADRANTS = ['urgent-important', 'important-not-urgent', 'urgent-not-important', 'not-important-not-urgent'];
        const next = current.map((t) => {
          if (t.date === date && t.title.includes(title)) {
            changed++;
            const updates: Partial<Task> = {};
            if (action.newTitle) updates.title = action.newTitle;
            if (action.newDate) updates.date = action.newDate;
            if (action.newQuadrant && ALLOWED_QUADRANTS.includes(action.newQuadrant)) updates.quadrant = action.newQuadrant as Task['quadrant'];
            return { ...t, ...updates };
          }
          return t;
        });
        setTasks(next);
        sendResult({
          requestId: action.requestId,
          ok: true,
          message: changed > 0 ? `已更新 ${changed} 条任务` : `没有找到「${title}」任务`,
        });
        return;
      }

      if (action.type === 'batch-action') {
        const scope = resolveDateScope(action.date, { startDate: action.startDate, endDate: action.endDate });
        const actionType = action.action;
        const current = tasksRef.current;
        const dayTasks = current.filter((t) => scope.dates.has(t.date));
        let changed = 0;
        let next = current;

        if (actionType === 'complete-all') {
          next = current.map((t) => {
            if (scope.dates.has(t.date) && !t.completed) { changed++; return { ...t, completed: true }; }
            return t;
          });
          const overrides = buildRepeatOverrides(current, scope, { completed: true });
          changed += overrides.length;
          next = [...next, ...overrides];
        } else if (actionType === 'delete-completed') {
          const toRemove = dayTasks.filter((t) => t.completed).length;
          next = current.filter((t) => !(scope.dates.has(t.date) && t.completed));
          changed = toRemove;
        } else if (actionType === 'delete-all') {
          const toRemove = dayTasks.length;
          next = current.filter((t) => !scope.dates.has(t.date));
          changed = toRemove;
        } else {
          sendResult({ requestId: action.requestId, ok: false, message: '未知的批量操作类型' });
          return;
        }

        setTasks(next);
        const actionLabel = actionType === 'complete-all' ? '完成' : actionType === 'delete-completed' ? '删除已完成' : '删除全部';
        sendResult({
          requestId: action.requestId,
          ok: true,
          message: `已${actionLabel} ${scope.label} 的 ${changed} 条任务`,
        });
        return;
      }
    };

    const cleanup = window.electronAPI?.onWidgetAction(handleWidgetAction);
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel('pet-widget-action');
      channel.onmessage = (event) => handleWidgetAction(event.data);
    } catch {}

    const onStorage = (event: StorageEvent) => {
      if (event.key !== 'pet-widget-action' || !event.newValue) return;
      try { handleWidgetAction(JSON.parse(event.newValue)); } catch {}
    };
    window.addEventListener('storage', onStorage);

    return () => {
      cleanup && cleanup();
      channel?.close();
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // --- Task Logic ---

  const isTaskOnDate = (task: Task, date: Date): boolean => {
    const dateStr = format(date, 'yyyy-MM-dd');
    const taskDate = parseISO(task.date);

    if (task.date === dateStr) return true;

    if (task.repeat && task.repeat.type !== 'none') {
      if (isAfter(taskDate, date)) return false;
      if (task.repeat.endDate && isAfter(date, parseISO(task.repeat.endDate))) return false;

      const diffTime = date.getTime() - taskDate.getTime();
      const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

      switch (task.repeat.type) {
        case 'daily':
          return true;
        case 'weekly':
          return diffDays % 7 === 0;
        case 'workday': {
          const day = date.getDay();
          return day >= 1 && day <= 5;
        }
        case 'custom-day':
          return diffDays % (task.repeat.interval || 1) === 0;
        case 'custom-week':
          return (
            Math.floor(diffDays / 7) % (task.repeat.interval || 1) === 0 && diffDays % 7 === 0
          );
      }
    }
    return false;
  };

  const getDisplayTasks = (date: Date) => {
    const dateStr = format(date, 'yyyy-MM-dd');

    const realTasks = tasks.filter((t) => t.date === dateStr && !t.deleted);

    const virtualTasks: Task[] = [];
    tasks
      .filter((t) => t.repeat && t.repeat.type !== 'none' && !t.parentId)
      .forEach((originalTask) => {
        if (originalTask.date === dateStr) return; // already in realTasks as the original
        if (isTaskOnDate(originalTask, date)) {
          const isOverridden = tasks.some((t) => t.parentId === originalTask.id && t.date === dateStr);
          if (!isOverridden) {
            virtualTasks.push({
              ...originalTask,
              id: `virtual-${originalTask.id}-${dateStr}`,
              date: dateStr,
              completed: false,
              parentId: originalTask.id,
            });
          }
        }
      });

    return [...realTasks, ...virtualTasks];
  };

  const triggerTaskCompletePetState = (updatedTasks: Task[]) => {
    // 任务率触发方式 = 直接启用了任务联动(不再需要 enabled 勾选)
    const today = format(new Date(), 'yyyy-MM-dd');
    const todayTasks = updatedTasks.filter((t) => t.date === today && !t.id.startsWith('virtual-'));
    const completedCount = todayTasks.filter((t) => t.completed).length;
    const totalCount = todayTasks.length;
    const completionRate = totalCount ? Math.round((completedCount / totalCount) * 100) : 0;
    if (completedCount === 0) return;
    // Use appPetStateConfigs from component state (already loaded from file storage)
    const allConfigs = { ...DEFAULT_PET_STATE_CONFIGS, ...appPetStateConfigs };
    const taskStates = Object.entries(allConfigs).filter(
      ([, cfg]) => (cfg as any).triggerMethod === 'task-complete'
    );
    // rate 模式：记录当天已"刚达到"触发过的状态，避免重复推送
    let firedMap: Record<string, string[]> = {};
    try { firedMap = JSON.parse(localStorage.getItem('pet_task_rate_fired') || '{}'); } catch {}
    const firedKeys = new Set(firedMap[today] || []);
    let changed = false;
    for (const [key, cfg] of taskStates) {
      const tc = (cfg as any).taskCompletion || {};
      if ((tc.mode || 'rate') === 'count') {
        // 每完成 N 个任务触发一次
        const n = Math.max(1, tc.countN || 1);
        if (completedCount % n === 0) {
          window.electronAPI?.syncTaskData({ tasks: updatedTasks, triggerState: key });
          return;
        }
      } else {
        // 今日完成率达到阈值,刚达到时触发一次
        const passes = tc.comparison === 'above'
          ? completionRate >= tc.threshold
          : completionRate <= tc.threshold;
        if (passes && !firedKeys.has(key)) {
          window.electronAPI?.syncTaskData({ tasks: updatedTasks, triggerState: key });
          firedKeys.add(key);
          changed = true;
        }
      }
    }
    // 兜底：rate 达标状态当天已推送过（firedKeys 记录），无需重复推送；
    // 若没有任何状态满足条件，这里不会执行任何推送，条件由主窗口/桌宠双重校验保证
    if (changed) {
      firedMap[today] = [...firedKeys];
      localStorage.setItem('pet_task_rate_fired', JSON.stringify(firedMap));
    }
  };

  const captureTaskPositions = () => {
    const map = new Map<string, number>();
    document.querySelectorAll<HTMLElement>('[data-task-id]').forEach(el => {
      map.set(el.dataset.taskId!, el.getBoundingClientRect().top);
    });
    prevTaskPositions.current = map;
  };

  useLayoutEffect(() => {
    if (prevTaskPositions.current.size === 0) return;
    const els = document.querySelectorAll<HTMLElement>('[data-task-id]');
    els.forEach(el => {
      const prev = prevTaskPositions.current.get(el.dataset.taskId!);
      if (prev === undefined) return;
      const delta = prev - el.getBoundingClientRect().top;
      if (delta === 0) return;
      el.style.transition = 'none';
      el.style.transform = `translateY(${delta}px)`;
    });
    prevTaskPositions.current = new Map();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      els.forEach(el => {
        el.style.transition = 'transform 0.38s cubic-bezier(0.4, 0, 0.2, 1)';
        el.style.transform = '';
      });
    }));
  });

  const toggleTask = (task: Task) => {
    const willComplete = !task.completed;
    let updatedTasks: Task[];
    if (task.id.startsWith('virtual-')) {
      const parentId = task.parentId!;
      const newTask: Task = {
        ...task,
        id: Date.now().toString(),
        completed: !task.completed,
        parentId: parentId,
      };
      updatedTasks = [...tasks, newTask];
    } else {
      captureTaskPositions();
      updatedTasks = tasks.map((t) => (t.id === task.id ? { ...t, completed: willComplete } : t));
    }
    setTasks(updatedTasks);
    if (willComplete) triggerTaskCompletePetState(updatedTasks);
  };

  const toggleSubTask = (taskId: string, subTaskId: string) => {
    setTasks(prev => prev.map(t => {
      if (t.id === taskId) {
        const updatedSubTasks = (t.subTasks || []).map(st =>
          st.id === subTaskId ? { ...st, completed: !st.completed } : st
        );
        return { ...t, subTasks: updatedSubTasks };
      }
      return t;
    }));
  };

  const hexToRgba = (hex: string | undefined, opacity = 100) => {
    if (!hex || hex === 'transparent') return hex;
    const normalized = hex.replace('#', '');
    if (normalized.length !== 6) return hex;
    const r = parseInt(normalized.slice(0, 2), 16);
    const g = parseInt(normalized.slice(2, 4), 16);
    const b = parseInt(normalized.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${opacity / 100})`;
  };

  const loadGoals = async () => {
    const plans = (await storage.read<_GrandPlan[]>('grandPlans')) || [];

    const stripHtml = (value?: string) => (value || '').replace(/<[^>]*>/g, '').trim();
    const nodeLabel = (node: _PlanNode, fallback = '未命名节点') => stripHtml(node.content).slice(0, 40) || fallback;
    const nodeStyleOf = (node: _PlanNode): _NodeStyle => {
      const s = (node as any).style;
      return {
        backgroundColor: s?.backgroundColor || undefined,
        borderColor: s?.borderColor || undefined,
        textColor: s?.textColor || s?.color || '#000000',
        bgOpacity: s?.bgOpacity,
        borderOpacity: s?.borderOpacity,
        textOpacity: s?.textOpacity,
      };
    };
    const flattenNodes = (root: _PlanNode) => {
      const result: _PlanNode[] = [];
      const walk = (node: _PlanNode) => {
        result.push(node);
        (node.children || []).forEach(walk);
      };
      walk(root);
      return result;
    };
    const sortRows = (rows: _PlanNode[], order?: string[]) => order?.length
      ? [...rows].sort((a, b) => {
        const ai = order.indexOf(a.id);
        const bi = order.indexOf(b.id);
        if (ai === -1 && bi === -1) return 0;
        if (ai === -1) return 1;
        if (bi === -1) return -1;
        return ai - bi;
      })
      : rows;

    const mapTreeNode = (node: _PlanNode, planId: string, depth: number): GoalNodeOption => {
      const label = nodeLabel(node);
      const nodeStyle = nodeStyleOf(node);
      return {
        key: `${planId}|${node.id}`,
        planId,
        nodeId: node.id,
        label,
        depth,
        nodeStyle,
        selectable: true,
        children: (node.children || []).map(child => mapTreeNode(child, planId, depth + 1)),
      };
    };

    const makePlanRoot = (p: _GrandPlan, depth = 1): GoalNodeOption => ({
      key: `${p.id}|__plan_root__`,
      planId: p.id,
      nodeId: '__plan_root__',
      label: p.title,
      depth,
      nodeStyle: undefined,
      selectable: false,
      children: [],
    });

    const typeRoots: Record<string, GoalNodeOption> = {
      tree: { key: '__type_tree__', planId: '__type_tree__', nodeId: '__type_tree__', label: '思维导图', depth: 0, selectable: false, children: [] },
      timeline: { key: '__type_timeline__', planId: '__type_timeline__', nodeId: '__type_timeline__', label: '时间轴', depth: 0, selectable: false, children: [] },
      gantt: { key: '__type_gantt__', planId: '__type_gantt__', nodeId: '__type_gantt__', label: '甘特图', depth: 0, selectable: false, children: [] },
      table: { key: '__type_table__', planId: '__type_table__', nodeId: '__type_table__', label: '时间表格', depth: 0, selectable: false, children: [] },
    };

    plans.forEach(p => {
      const planType = p.type === 'timeline-axis' ? 'timeline' : p.type === 'gantt' ? 'gantt' : p.type === 'table' ? 'table' : 'tree';
      const planRoot = makePlanRoot(p);

      if (planType === 'timeline') {
        const nodes = [...(p.root.children || [])].sort((a, b) => ((a.timelinePos ?? a.timelineX ?? 0) - (b.timelinePos ?? b.timelineX ?? 0)));
        planRoot.children = nodes.map(node => ({
          key: `${p.id}|${node.id}`,
          planId: p.id,
          nodeId: node.id,
          label: nodeLabel(node),
          depth: 2,
          nodeStyle: nodeStyleOf(node),
          selectable: true,
          children: [],
        }));
      } else if (planType === 'gantt') {
        const rows = sortRows(flattenNodes(p.root).filter((node, idx) => idx === 0 ? node.isGanttRow !== false : true), p.root.ganttRowOrder);
        const columns = p.root.ganttColumns?.length ? p.root.ganttColumns : ['阶段 1', '阶段 2', '阶段 3', '阶段 4'];
        planRoot.children = rows.map(row => {
          const rowLabel = nodeLabel(row, '未命名行');
          const rowStyle = nodeStyleOf(row);
          const barChildren = (row.ganttBars || []).map(bar => {
            const start = Math.max(0, Math.min(bar.start, bar.end, columns.length - 1));
            const end = Math.max(0, Math.min(Math.max(bar.start, bar.end), columns.length - 1));
            const colLabel = start === end ? columns[start] : `${columns[start]}-${columns[end]}`;
            const barLabel = stripHtml(bar.text) || '未命名条';
            return {
              key: `${p.id}|${row.id}|${bar.id}`,
              planId: p.id,
              nodeId: row.id,
              barId: bar.id,
              label: `${colLabel} / ${barLabel}`,
              depth: 3,
              nodeStyle: rowStyle,
              selectable: true,
              children: [],
            };
          });
          return { key: `${p.id}|${row.id}`, planId: p.id, nodeId: row.id, label: rowLabel, depth: 2, nodeStyle: rowStyle, selectable: false, children: barChildren };
        }).filter(row => row.children.length > 0);
      } else if (planType === 'table') {
        const rows = sortRows(flattenNodes(p.root).filter((node, idx) => idx === 0 ? node.isTableRow !== false : true), p.root.tableRowOrder);
        planRoot.children = rows.flatMap(row => {
          const rowStyle = nodeStyleOf(row);
          const cellGroups = new Map<number, GoalNodeOption>();
          (row.tableBars || []).forEach(bar => {
            const cellIdx = Math.max(0, Math.min(bar.start, bar.end));
            const cellName = stripHtml(row.tableCells?.[cellIdx]) || '母节点（未命名）';
            const barLabel = stripHtml(bar.text) || '未命名节点块';
            const groupKey = `${p.id}|${row.id}|cell|${cellIdx}`;
            if (!cellGroups.has(cellIdx)) {
              cellGroups.set(cellIdx, {
                key: groupKey,
                planId: p.id,
                nodeId: row.id,
                label: cellName,
                depth: 2,
                nodeStyle: rowStyle,
                selectable: false,
                children: [],
              });
            }
            cellGroups.get(cellIdx)!.children.push({
              key: `${p.id}|${row.id}|${bar.id}`,
              planId: p.id,
              nodeId: row.id,
              barId: bar.id,
              label: barLabel,
              depth: 3,
              nodeStyle: rowStyle,
              selectable: true,
              children: [],
            });
          });
          return Array.from(cellGroups.values());
        });
      } else {
        planRoot.children = (p.root.children || []).map(child => mapTreeNode(child, p.id, 2));
      }

      typeRoots[planType].children.push(planRoot);
    });

    setGoalTree(Object.values(typeRoots).filter(root => root.children.length > 0));
    setExpandedGoalNodeKeys(new Set());
  };

  // Live lookup of a goal node's current style from the active goalTree,
  // so task badges reflect edits made in the mind map without reopening the task.
  const findGoalOption = (linked?: { key?: string; planId?: string; nodeId?: string; barId?: string } | null): GoalNodeOption | undefined => {
    if (!linked) return undefined;
    const find = (nodes: GoalNodeOption[]): GoalNodeOption | undefined => {
      for (const n of nodes) {
        const sameKey = linked.key && n.key === linked.key;
        const sameTarget = n.planId === linked.planId && n.nodeId === linked.nodeId && (n.barId || undefined) === (linked.barId || undefined);
        if (sameKey || sameTarget) return n;
        const hit = find(n.children || []);
        if (hit) return hit;
      }
      return undefined;
    };
    return find(goalTree);
  };

  const liveGoalStyle = (linked?: { key?: string; planId?: string; nodeId?: string; nodeStyle?: _NodeStyle } | null): _NodeStyle | undefined => {
    if (!linked) return undefined;
    return findGoalOption(linked)?.nodeStyle || linked.nodeStyle;
  };

  const liveGoalLabel = (linked?: { key?: string; planId?: string; nodeId?: string; label?: string } | null): string => {
    if (!linked) return '';
    return findGoalOption(linked)?.label || linked.label || '';
  };

  const goalBadgeStyle = (linked?: { key?: string; planId?: string; nodeId?: string; nodeStyle?: _NodeStyle } | null): React.CSSProperties => {
    const ls = liveGoalStyle(linked);
    const bg = ls?.backgroundColor === 'transparent'
      ? 'transparent'
      : hexToRgba(ls?.backgroundColor, ls?.bgOpacity ?? 100) || 'rgba(148,163,184,0.18)';
    const text = hexToRgba(ls?.textColor, ls?.textOpacity ?? 100) || 'var(--text-secondary)';
    const border = ls?.borderColor && ls.borderColor !== 'transparent'
      ? `1px solid ${hexToRgba(ls.borderColor, ls.borderOpacity ?? 100)}`
      : undefined;
    return { background: bg, color: text, ...(border ? { border } : {}) };
  };

  useEffect(() => {
    const reload = () => loadGoals();
    const offPet = onPetEvent(PET_BUS.GRANDPLAN_UPDATED, reload);
    window.addEventListener('grandplan:local-updated', reload);
    return () => {
      offPet();
      window.removeEventListener('grandplan:local-updated', reload);
    };
  }, []);

  const openAddModal = (quadrant: Task['quadrant']) => {
    setActiveQuadrant(quadrant);
    setEditingTaskId(null);
    setCurrentTask('');
    setCurrentIcon('📝');
    setRepeatType('none');
    setRepeatInterval(1);
    setRepeatEndDate('');
    setStartTime('');
    setEndTime('');
    setReminderAdvance(10);
    setCurrentTags([]);
    setTagInput('');
    setCurrentLinkedGoal(null);
    setShowCategoryDropdown(false);
    setIsTagDropdownOpen(false);
    loadGoals();
    setModalSubTasks([]);
    setNewSubTaskInput('');
    setIsModalOpen(true);
  };

  const openEditModal = (task: Task) => {
    const isVirtual = task.id.startsWith('virtual-');
    const realId = isVirtual ? task.parentId! : task.id;
    const originalTask = tasks.find((t) => t.id === realId);
    if (originalTask) {
      setActiveQuadrant(originalTask.quadrant);
      setEditingTaskId(task.id);
      setCurrentTask(originalTask.title);
      setCurrentIcon(originalTask.icon || '📝');
      setRepeatType(originalTask.repeat?.type || 'none');
      setRepeatInterval(originalTask.repeat?.interval || 1);
      setRepeatEndDate(originalTask.repeat?.endDate || '');
      setStartTime(originalTask.startTime || '');
      setEndTime(originalTask.endTime || '');
      setReminderAdvance(originalTask.reminderAdvanceMinutes || 10);
      setCurrentTags(originalTask.tags || []);
      setTagInput('');
      setCurrentLinkedGoal(originalTask.linkedGoal || null);
      setShowCategoryDropdown(false);
      setIsTagDropdownOpen(false);
      loadGoals();
      setModalSubTasks(originalTask.subTasks || []);
      setNewSubTaskInput('');
      setIsModalOpen(true);
    }
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setTagInput('');
    setIsTagDropdownOpen(false);
    setOpenModalDropdown(null);
    setEditingSubTaskId(null);
    setEditingSubTaskDraft('');
    setGoalSearchMode(false);
    setGoalSearchText('');
  };

  const createAndSelectTag = () => {
    const v = tagInput.trim();
    if (!v) return;
    if (!globalCategories.includes(v)) setGlobalCategories([...globalCategories, v]);
    if (!currentTags.includes(v)) setCurrentTags([...currentTags, v]);
    setTagInput('');
    setIsTagDropdownOpen(false);
  };

  useEffect(() => {
    if ((!isModalOpen && !isSettingsOpen) || (!openModalDropdown && !isTagDropdownOpen)) return;

    const closeDropdownsOnOutsideClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest('.pretty-dropdown') || target.closest('.tag-select-combobox')) return;
      setOpenModalDropdown(null);
      setIsTagDropdownOpen(false);
    };

    document.addEventListener('mousedown', closeDropdownsOnOutsideClick);
    return () => document.removeEventListener('mousedown', closeDropdownsOnOutsideClick);
  }, [isModalOpen, isSettingsOpen, openModalDropdown, isTagDropdownOpen]);

  useEffect(() => {
    if (!isModalOpen || !openModalDropdown) return;

    const raf = requestAnimationFrame(() => {
      const body = modalFormBodyRef.current;
      const menu = document.querySelector<HTMLElement>(`.pretty-dropdown[data-modal-dropdown="${openModalDropdown}"] .pretty-dropdown-menu`);
      if (!body || !menu) return;

      const bodyRect = body.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      const bottomOverflow = menuRect.bottom - bodyRect.bottom + 8;
      const topOverflow = bodyRect.top - menuRect.top + 8;

      if (bottomOverflow > 0) {
        body.scrollTo({ top: body.scrollTop + bottomOverflow, behavior: 'smooth' });
      } else if (topOverflow > 0) {
        body.scrollTo({ top: Math.max(0, body.scrollTop - topOverflow), behavior: 'smooth' });
      }
    });

    return () => cancelAnimationFrame(raf);
  }, [isModalOpen, openModalDropdown]);

  const renderDropdownField = (
    dropdownKey: 'type' | 'repeat' | 'reminder' | 'goal' | 'taskLinkMode' | 'taskLinkCompare' | 'speechFreq' | 'deleteType',
    value: string,
    onChange: (value: string) => void,
    options: Array<{ value: string; label: React.ReactNode }>,
    placeholder = '请选择',
  ) => {
    const selected = options.find(option => option.value === value);
    const isOpen = openModalDropdown === dropdownKey;

    return (
      <div className="pretty-dropdown" data-modal-dropdown={dropdownKey}>
        <button
          type="button"
          className={`pretty-dropdown-trigger${isOpen ? ' open' : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            setOpenModalDropdown(isOpen ? null : dropdownKey);
            setIsTagDropdownOpen(false);
          }}
        >
          <span className="pretty-dropdown-value">{selected?.label || placeholder}</span>
          <SvgIcon src={arrowDownIcon} size={12} style={{ color: 'var(--text-secondary)', transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.16s ease' }} />
        </button>
        {isOpen && (
          <div className="pretty-dropdown-menu">
            {options.map(option => (
              <div
                key={option.value}
                className={`pretty-dropdown-option${option.value === value ? ' selected' : ''}`}
                onClick={() => {
                  onChange(option.value);
                  setOpenModalDropdown(null);
                }}
              >
                {option.label}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const toggleGoalNodeExpand = (key: string) => {
    setExpandedGoalNodeKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectGoalNode = (node: GoalNodeOption) => {
    setCurrentLinkedGoal({ key: node.key, planId: node.planId, nodeId: node.nodeId, barId: node.barId, label: node.label, nodeStyle: node.nodeStyle });
    setOpenModalDropdown(null);
    setGoalSearchMode(false);
    setGoalSearchText('');
  };

  const flattenGoalTree = (nodes: GoalNodeOption[]): GoalNodeOption[] => {
    const out: GoalNodeOption[] = [];
    const walk = (arr: GoalNodeOption[]) => {
      arr.forEach(n => {
        out.push(n);
        if (n.children.length > 0) walk(n.children);
      });
    };
    walk(nodes);
    return out;
  };

  const renderGoalTreeNodes = (nodes: GoalNodeOption[]) => {
    return nodes.map(node => {
      const hasChildren = node.children.length > 0;
      const expanded = expandedGoalNodeKeys.has(node.key);
      const isSelected = currentLinkedGoal?.planId === node.planId && currentLinkedGoal?.nodeId === node.nodeId && (currentLinkedGoal?.barId || undefined) === (node.barId || undefined);
      const isPlanRoot = node.nodeId === '__plan_root__';
      return (
        <div key={node.key} className="goal-tree-node-wrap">
          <div
            className={`goal-tree-node ${isSelected ? 'selected' : ''} ${isPlanRoot ? 'plan-root' : ''} ${node.selectable ? 'is-selectable' : ''}`}
            style={{ paddingLeft: `${8 + node.depth * 14}px` }}
            onClick={() => {
              if (node.selectable && !hasChildren) selectGoalNode(node);
              else if (hasChildren) toggleGoalNodeExpand(node.key);
              else if (node.selectable) selectGoalNode(node);
            }}
          >
            <span
              className={`goal-tree-toggle ${hasChildren ? '' : 'placeholder'}`}
              onClick={(e) => {
                e.stopPropagation();
                if (hasChildren) toggleGoalNodeExpand(node.key);
              }}
            >
              {hasChildren ? <SvgIcon src={arrowDownIcon} size={10} style={{ transform: expanded ? 'none' : 'rotate(-90deg)', transition: 'transform 0.2s' }} /> : null}
            </span>
            <span className="goal-tree-label">{node.label}</span>
          </div>
          {hasChildren && expanded && renderGoalTreeNodes(node.children)}
        </div>
      );
    });
  };

  const renderGoalSelector = () => {
    const isOpen = openModalDropdown === 'goal';
    const selectedText = currentLinkedGoal ? currentLinkedGoal.label : '不关联';
    const flattened = flattenGoalTree(goalTree).filter(n => n.selectable);
    const filtered = goalSearchText.trim()
      ? flattened.filter(n => n.label.toLowerCase().includes(goalSearchText.trim().toLowerCase()))
      : flattened;

    return (
      <div className="pretty-dropdown goal-tree-dropdown" data-modal-dropdown="goal">
        <button
          type="button"
          className={`pretty-dropdown-trigger${isOpen ? ' open' : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            setOpenModalDropdown(isOpen ? null : 'goal');
            setIsTagDropdownOpen(false);
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            setOpenModalDropdown('goal');
            setGoalSearchMode(true);
          }}
        >
          {goalSearchMode ? (
            <input
              autoFocus
              value={goalSearchText}
              placeholder="输入关键词搜索目标节点..."
              onChange={(e) => setGoalSearchText(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              className="goal-search-input"
            />
          ) : (
            <span className="pretty-dropdown-value">{selectedText}</span>
          )}
          <SvgIcon src={arrowDownIcon} size={12} style={{ color: 'var(--text-secondary)', transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.16s ease' }} />
        </button>
        {isOpen && (
          <div className="pretty-dropdown-menu goal-tree-menu">
            <div
              className={`pretty-dropdown-option ${!currentLinkedGoal ? 'selected' : ''}`}
              onClick={() => {
                setCurrentLinkedGoal(null);
                setOpenModalDropdown(null);
                setGoalSearchMode(false);
                setGoalSearchText('');
              }}
            >
              不关联
            </div>

            {goalSearchMode ? (
              <>
                {filtered.length === 0 ? (
                  <div className="tag-select-empty">未找到匹配节点</div>
                ) : (
                  filtered.map(node => (
                    <div
                      key={`search-${node.key}`}
                      className={`pretty-dropdown-option ${(currentLinkedGoal?.planId === node.planId && currentLinkedGoal?.nodeId === node.nodeId && (currentLinkedGoal?.barId || undefined) === (node.barId || undefined)) ? 'selected' : ''}`}
                      style={{ paddingLeft: `${10 + node.depth * 12}px` }}
                      onClick={() => selectGoalNode(node)}
                    >
                      {node.label}
                    </div>
                  ))
                )}
              </>
            ) : (
              renderGoalTreeNodes(goalTree)
            )}
          </div>
        )}
      </div>
    );
  };


  const handleSaveTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentTask.trim() || !activeQuadrant) return;

    // Time-slot validation: End time must be strictly later than start time if both are set
    if (startTime && endTime && startTime >= endTime) {
      alert('❌ 结束时间必须晚于开始时间，请重新调整！');
      return;
    }

    const dateStr = format(selectedDate, 'yyyy-MM-dd');

    const newTaskData = {
      title: currentTask,
      icon: currentIcon,
      quadrant: activeQuadrant,
      startTime: startTime || undefined,
      endTime: endTime || undefined,
      isReminderEnabled: reminderAdvance > 0,
      reminderAdvanceMinutes: reminderAdvance > 0 ? reminderAdvance : undefined,
      repeat:
        repeatType !== 'none'
          ? {
              type: repeatType,
              interval: repeatInterval,
              endDate: repeatEndDate || undefined,
            }
          : undefined,
      tags: currentTags.length > 0 ? currentTags : undefined,
      linkedGoal: currentLinkedGoal || undefined,
      subTasks: modalSubTasks.length > 0 ? modalSubTasks : undefined,
    };

    if (editingTaskId) {
      if (editingTaskId.startsWith('virtual-')) {
        const parentId = editingTaskId.split('-')[1];
        setTasks([
          ...tasks,
          { ...newTaskData, id: Date.now().toString(), completed: false, date: dateStr, parentId } as Task,
        ]);
      } else {
        setTasks(tasks.map((t) => (t.id === editingTaskId ? { ...t, ...newTaskData } : t)));
      }
    } else {
      setTasks([...tasks, { ...newTaskData, id: Date.now().toString(), completed: false, date: dateStr } as Task]);
    }

    closeModal();
  };

  const deleteTask = (task: Task) => {
    // 普通任务（无重复规则）：弹窗二次确认
    if (!task.repeat && !task.parentId) {
      setDeleteSimpleConfirm(task);
      return;
    }
    // 重复任务（parent / override / virtual 实例）：弹出选择删除范围的确认框。
    // 注意：弹窗里要保留"当前点击的实例日期"，不能只存 parent，
    // 否则删除虚拟重复项时会误删 parent 创建日那一天。
    const realTask = task.parentId ? (tasks.find((t) => t.id === task.parentId) || task) : task;
    setDeleteConfirmTask(realTask);
    setDeleteTargetDate(task.date);
    setDeleteMode('today');
    setDeleteRangeStart(task.date);
    setDeleteRangeEnd(task.date);
    setDeleteModalError('');
  };

  // 确认删除重复任务：根据选择的范围处理
  const confirmDeleteRepeat = () => {
    if (!deleteConfirmTask) return;
    const parent = deleteConfirmTask;
    const pid = parent.id;
    const targetDateStr = deleteTargetDate || parent.date;

    if (deleteMode === 'all') {
      // 完整清空：移除 parent 及其所有 override 子任务
      setTasks(tasks.filter((t) => t.id !== pid && t.parentId !== pid));
      setDeleteConfirmTask(null);
      setDeleteTargetDate('');
      return;
    }

    if (deleteMode === 'future') {
      // 删除当前点击实例当天及未来：把重复规则截止到前一天，保留过去实例。
      // 如果从 parent 创建日开始删，相当于删除整条重复规则。
      const parentDate = parseISO(parent.date);
      const targetDate = parseISO(targetDateStr);
      if (isNaN(targetDate.getTime())) {
        setDeleteModalError('删除日期无效，请重试');
        return;
      }
      if (targetDate <= parentDate) {
        setTasks(tasks.filter((t) => t.id !== pid && t.parentId !== pid));
      } else {
        const endDate = format(addDays(targetDate, -1), 'yyyy-MM-dd');
        setTasks(tasks
          .filter((t) => !(t.parentId === pid && t.date >= targetDateStr))
          .map((t) => t.id === pid ? { ...t, repeat: t.repeat ? { ...t.repeat, endDate } : t.repeat } : t)
        );
      }
      setDeleteConfirmTask(null);
      setDeleteTargetDate('');
      return;
    }

    if (deleteMode === 'range') {
      // 删除自定义时间段内的计划：把时间段内命中的每一天标记为已删除（生成 deleted override）
      if (!deleteRangeStart || !deleteRangeEnd) {
        setDeleteModalError('请选择开始和结束日期');
        return;
      }
      const s = parseISO(deleteRangeStart);
      const e = parseISO(deleteRangeEnd);
      if (isNaN(s.getTime()) || isNaN(e.getTime()) || s > e) {
        setDeleteModalError('日期范围无效，请重新选择');
        return;
      }
      const rangeDates = eachDayOfInterval({ start: s, end: e }).map((d) => format(d, 'yyyy-MM-dd'));
      const matched = new Set(rangeDates.filter((ds) => isTaskOnDate(parent, parseISO(ds))));
      // 删除该范围内已有的 override（含 deleted）
      let next = tasks.filter(
        (t) => !(t.parentId === pid && matched.has(t.date))
      );
      // 为范围内命中重复规则的每一天补一个 deleted override
      matched.forEach((ds) => {
        next.push({
          ...parent,
          id: `${pid}__del__${ds}`,
          parentId: pid,
          date: ds,
          completed: false,
          repeat: undefined,
          deleted: true,
          subTasks: undefined,
        });
      });
      setTasks(next);
      setDeleteConfirmTask(null);
      setDeleteTargetDate('');
      return;
    }

    // 默认：只删除当前点击的当天实例
    const dateStr = targetDateStr;
    let next = tasks.filter((t) => !(t.parentId === pid && t.date === dateStr));
    next.push({
      ...parent,
      id: `${pid}__del__${dateStr}`,
      parentId: pid,
      date: dateStr,
      completed: false,
      repeat: undefined,
      deleted: true,
      subTasks: undefined,
    });
    setTasks(next);
    setDeleteConfirmTask(null);
    setDeleteTargetDate('');
  };

  // 重复删除弹窗：回车=确认删除，ESC=取消
  useEffect(() => {
    if (!deleteConfirmTask) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        confirmDeleteRepeat();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setDeleteConfirmTask(null);
        setDeleteTargetDate('');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleteConfirmTask, deleteMode, deleteRangeStart, deleteRangeEnd]);

  const copyTask = (task: Task) => {
    const isVirtual = task.id.startsWith('virtual-');
    const sourceTask = isVirtual ? (tasks.find((t) => t.id === task.parentId) || task) : task;
    const clonedSubTasks = sourceTask.subTasks?.map((st) => ({ ...st, completed: false }));

    const clonedTask: Task = {
      ...sourceTask,
      id: Date.now().toString(),
      title: `${sourceTask.title} 副本`,
      completed: false,
      date: task.date,
      parentId: undefined,
      linkedGoal: sourceTask.linkedGoal ? { ...sourceTask.linkedGoal } : undefined,
      subTasks: clonedSubTasks,
    };

    setTasks([...tasks, clonedTask]);
  };

  const handleDragStart = (e: React.DragEvent, task: Task, index: number) => {
    e.dataTransfer.setData('taskId', task.id);
    e.dataTransfer.setData('sourceIndex', index.toString());
    e.dataTransfer.effectAllowed = 'move';

    const node = e.currentTarget as HTMLElement;
    const ghost = node.cloneNode(true) as HTMLElement;
    const rect = node.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const offsetY = e.clientY - rect.top;
    ghost.style.position = 'fixed';
    ghost.style.top = '-10000px';
    ghost.style.left = '-10000px';
    ghost.style.margin = '0';
    ghost.style.width = `${node.offsetWidth}px`;
    ghost.style.pointerEvents = 'none';
    const computedBg = window.getComputedStyle(node).backgroundColor;
    if (computedBg && computedBg !== 'rgba(0, 0, 0, 0)') ghost.style.backgroundColor = computedBg;
    ghost.style.boxShadow = '0 12px 40px rgba(0,0,0,0.275), 0 2px 8px rgba(0,0,0,0.15)';
    ghost.style.borderRadius = '12px';
    ghost.style.transform = 'scale(1.03)';
    ghost.style.opacity = '0.84';
    document.body.appendChild(ghost);
    e.dataTransfer.setDragImage(ghost, offsetX, offsetY);
    requestAnimationFrame(() => {
      if (ghost.parentNode) ghost.parentNode.removeChild(ghost);
    });

    if (movedHighlightTimerRef.current != null) {
      window.clearTimeout(movedHighlightTimerRef.current);
      movedHighlightTimerRef.current = null;
    }
    setDraggingTaskId(task.id);
    setMovedHighlightTaskId(null);
    setIsDragging(true);
    isDraggingRef.current = true;
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const flashMovedHighlight = (taskId: string | null) => {
    if (movedHighlightTimerRef.current != null) {
      window.clearTimeout(movedHighlightTimerRef.current);
    }
    setMovedHighlightTaskId(taskId);
    movedHighlightTimerRef.current = window.setTimeout(() => {
      setMovedHighlightTaskId(null);
      movedHighlightTimerRef.current = null;
    }, 1000);
  };

  // Reorder / move a task within the unscheduled aside by dropping onto another item
  const handleAsideItemDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const draggedId = e.dataTransfer.getData('taskId');
    if (!draggedId || draggedId === targetId) return;
    captureTaskPositions();
    let movedId: string | null = null;
    setTasks(prev => {
      const arr = [...prev];
      const from = arr.findIndex(t => t.id === draggedId);
      if (from === -1) return prev;
      const moved = { ...arr[from] };
      movedId = moved.id;
      delete moved.startTime;
      delete moved.endTime;
      arr.splice(from, 1);
      let to = arr.findIndex(t => t.id === targetId);
      if (to === -1) to = arr.length;
      arr.splice(to, 0, moved);
      return arr;
    });
    flashMovedHighlight(movedId);
    setDraggingTaskId(null);
    setIsDragging(false);
    isDraggingRef.current = false;
  };

  // During pointer-drag, auto-scroll while the pointer stays near the list edge.
  // The loop is throttled and reads the latest pointer position every frame, so it
  // can scroll continuously downward while still stopping immediately in the middle.
  const edgeScrollRef = useRef<number | null>(null);
  const edgeScrollDirRef = useRef<number>(0);
  const edgeScrollElRef = useRef<HTMLElement | null>(null);
  const edgeScrollClientYRef = useRef<number>(0);
  const edgeScrollLastTimeRef = useRef<number>(0);

  const stopEdgeScroll = () => {
    if (edgeScrollRef.current != null) {
      cancelAnimationFrame(edgeScrollRef.current);
      edgeScrollRef.current = null;
    }
    edgeScrollDirRef.current = 0;
    edgeScrollElRef.current = null;
  };

  const triggerEdgeScroll = (el: HTMLElement, clientY: number) => {
    edgeScrollClientYRef.current = clientY;
    const rect = el.getBoundingClientRect();
    const threshold = rect.height * 0.18;
    const y = clientY - rect.top;
    let dir = 0;
    if (y < threshold) dir = -1;
    else if (y > rect.height - threshold) dir = 1;

    const dragState = pointerDragRef.current;
    const movedEnoughForUp = !dragState || clientY < dragState.startY - 30;
    if (dir === -1 && !movedEnoughForUp) dir = 0;

    edgeScrollDirRef.current = dir;
    edgeScrollElRef.current = dir === 0 ? null : el;
    if (dir === 0) {
      if (edgeScrollRef.current != null) {
        cancelAnimationFrame(edgeScrollRef.current);
        edgeScrollRef.current = null;
      }
      return;
    }

    if (edgeScrollRef.current != null) return;
    const step = (now: number) => {
      const currentEl = edgeScrollElRef.current;
      const currentDir = edgeScrollDirRef.current;
      if (!currentEl || currentDir === 0) {
        edgeScrollRef.current = null;
        return;
      }

      if (now - edgeScrollLastTimeRef.current >= 45) {
        edgeScrollLastTimeRef.current = now;
        const r = currentEl.getBoundingClientRect();
        const cy = edgeScrollClientYRef.current - r.top;
        const thr = r.height * 0.18;
        let liveDir = 0;
        if (cy < thr) liveDir = -1;
        else if (cy > r.height - thr) liveDir = 1;

        const liveDragState = pointerDragRef.current;
        if (liveDir === -1 && liveDragState && edgeScrollClientYRef.current >= liveDragState.startY - 30) {
          liveDir = 0;
        }

        if (liveDir === 0) {
          edgeScrollDirRef.current = 0;
          edgeScrollElRef.current = null;
          edgeScrollRef.current = null;
          return;
        }

        edgeScrollDirRef.current = liveDir;
        const intensity = liveDir === -1
          ? Math.max(0, Math.min(1, 1 - cy / thr))
          : Math.max(0, Math.min(1, (cy - (r.height - thr)) / thr));
        const speed = Math.max(1, Math.round(intensity * 4));
        currentEl.scrollTop += liveDir * speed;
      }

      edgeScrollRef.current = requestAnimationFrame(step);
    };
    edgeScrollRef.current = requestAnimationFrame(step);
  };

  useEffect(() => () => stopEdgeScroll(), []);


  const performDrop = (taskId: string, sourceIndex: number, targetQuadrant: Task['quadrant'], targetIndex?: number) => {
    stopEdgeScroll();

    const taskToMove = tasks.find((t) => t.id === taskId) || getDisplayTasks(selectedDate).find((t) => t.id === taskId);
    if (!taskToMove) return;
    captureTaskPositions();

    let targetDateStr = format(selectedDate, 'yyyy-MM-dd');
    let updatedTasks = [...tasks];

    // Realize virtual task if dragged
    let activeTaskId = taskId;
    if (taskId.startsWith('virtual-')) {
      const parentId = taskToMove.parentId!;
      activeTaskId = Date.now().toString();
      const materializedTask: Task = {
        ...taskToMove,
        id: activeTaskId,
        completed: taskToMove.completed,
        parentId: parentId,
        date: targetDateStr,
        quadrant: targetQuadrant
      };
      updatedTasks.push(materializedTask);
    } else {
      // Just update quadrant & date of the dragged task
      updatedTasks = updatedTasks.map((t) =>
        t.id === taskId ? { ...t, quadrant: targetQuadrant, date: targetDateStr } : t
      );
    }

    // Now reorder tasks within state to match custom order
    // Filter tasks for the selected date and the target quadrant (excluding completed tasks which snap to bottom)
    const activeTasksForTarget = updatedTasks.filter(
      (t) => t.date === targetDateStr && t.quadrant === targetQuadrant && !t.completed
    );

    // Find the task we just moved in our target array
    const movedTask = activeTasksForTarget.find((t) => t.id === activeTaskId);
    if (movedTask && sourceIndex >= 0) {
      // Remove it from current active target tasks
      const remainingActive = activeTasksForTarget.filter((t) => t.id !== activeTaskId);

      // Determine where to insert. Use the SAME display order the user actually sees
      // (uncompleted on top, completed at the bottom). The old code used the raw tasks
      // array order (tTasks[targetIndex]), which no longer matches displayTasks once any
      // task in the quadrant is completed — so the move landed in the wrong spot (often the
      // very bottom) and reordering felt broken.
      let insertAt = remainingActive.length;
      if (targetIndex !== undefined) {
        const visibleTasks = getDisplayTasks(selectedDate)
          .filter((t) => t.quadrant === targetQuadrant)
          .filter((t) => selectedTagFilters.length === 0 || (t.tags || []).some((tag) => selectedTagFilters.includes(tag)))
          .sort((a, b) => (a.completed === b.completed ? 0 : a.completed ? 1 : -1));
        const targetTask = visibleTasks[targetIndex];
        if (targetTask && !targetTask.completed && targetTask.id !== activeTaskId) {
          const activeIdx = remainingActive.findIndex((t) => t.id === targetTask.id);
          if (activeIdx !== -1) {
            insertAt = activeIdx;
          }
        }
      }

      // Re-insert at the target spot
      remainingActive.splice(insertAt, 0, movedTask);

      // Reassemble main tasks array: Keep everything else, but replace target quadrant's active tasks with our ordered ones
      const otherTasks = updatedTasks.filter(
        (t) => !(t.date === targetDateStr && t.quadrant === targetQuadrant && !t.completed)
      );

      updatedTasks = [...otherTasks, ...remainingActive];
    }

    setTasks(updatedTasks);
    flashMovedHighlight(activeTaskId);
    setDraggingTaskId(null);
    setIsDragging(false);
    isDraggingRef.current = false;
  };

  const handleDrop = (e: React.DragEvent, targetQuadrant: Task['quadrant'], targetIndex?: number) => {
    e.preventDefault();
    performDrop(e.dataTransfer.getData('taskId'), Number(e.dataTransfer.getData('sourceIndex') || 0), targetQuadrant, targetIndex);
  };

  useEffect(() => {
    const cleanupPointerDrag = () => {
      const dragState = pointerDragRef.current;
      if (dragState) {
        dragState.sourceEl.style.opacity = '';
      }
      if (ghostElRef.current) {
        ghostElRef.current.remove();
        ghostElRef.current = null;
      }
      pointerDragRef.current = null;
      stopEdgeScroll();
      setDragOverTaskId(null);
      setDraggingTaskId(null);
      setDragOverDate(null);
      setIsDragging(false);
      isDraggingRef.current = false;
    };

    const onMove = (event: PointerEvent) => {
      const dragState = pointerDragRef.current;
      if (!dragState) return;

      const dx = event.clientX - dragState.startX;
      const dy = event.clientY - dragState.startY;
      if (!dragState.active) {
        if (Math.hypot(dx, dy) < 5) return;
        dragState.active = true;
        suppressNextClickRef.current = true;
        dragState.sourceEl.style.opacity = '0.35';

        const ghost = dragState.sourceEl.cloneNode(true) as HTMLElement;
        const computedBg = window.getComputedStyle(dragState.sourceEl).backgroundColor;
        ghost.style.position = 'fixed';
        ghost.style.left = `${event.clientX - dragState.offsetX}px`;
        ghost.style.top = `${event.clientY - dragState.offsetY}px`;
        ghost.style.margin = '0';
        ghost.style.width = `${dragState.sourceEl.offsetWidth}px`;
        ghost.style.pointerEvents = 'none';
        ghost.style.zIndex = '9999';
        ghost.style.boxShadow = '0 12px 40px rgba(0,0,0,0.275), 0 2px 8px rgba(0,0,0,0.15)';
        ghost.style.borderRadius = '12px';
        ghost.style.transform = 'scale(1.03)';
        ghost.style.opacity = '0.84';
        if (computedBg && computedBg !== 'rgba(0, 0, 0, 0)') ghost.style.backgroundColor = computedBg;
        document.body.appendChild(ghost);
        ghostElRef.current = ghost;
        setIsDragging(true);
        isDraggingRef.current = true;
      }

      if (!dragState.active) return;
      event.preventDefault();

      if (ghostElRef.current) {
        ghostElRef.current.style.left = `${event.clientX - dragState.offsetX}px`;
        ghostElRef.current.style.top = `${event.clientY - dragState.offsetY}px`;
      }

      const hit = document.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null;
      const taskItem = hit?.closest('[data-task-id]') as HTMLElement | null;
      const taskList = hit?.closest('.task-list') as HTMLElement | null;
      const dateEl = hit?.closest('[data-drop-date]') as HTMLElement | null;
      const hitTaskId = taskItem?.dataset.taskId || null;
      setDragOverTaskId(hitTaskId && hitTaskId !== dragState.taskId ? hitTaskId : null);
      setDragOverDate(dateEl?.dataset.dropDate || null);
      if (taskList) {
        triggerEdgeScroll(taskList, event.clientY);
      } else {
        stopEdgeScroll();
      }
    };

    const onUp = (event: PointerEvent) => {
      const dragState = pointerDragRef.current;
      if (!dragState) return;

      if (dragState.sourceEl.hasPointerCapture?.(dragState.pointerId)) {
        dragState.sourceEl.releasePointerCapture(dragState.pointerId);
      }

      if (dragState.active) {
        const hit = document.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null;
        const taskItem = hit?.closest('[data-task-id]') as HTMLElement | null;
        const quadrantEl = (taskItem?.closest('[data-quadrant]') || hit?.closest('[data-quadrant]')) as HTMLElement | null;
        const targetQuadrant = quadrantEl?.dataset.quadrant as Task['quadrant'] | undefined;
        let targetIndex: number | undefined;
        if (taskItem) {
          const list = taskItem.closest('.task-list');
          if (list) {
            const items = Array.from(list.querySelectorAll('[data-task-id]'));
            const index = items.indexOf(taskItem);
            if (index !== -1) targetIndex = index;
          }
        }
        const dateEl = hit?.closest('[data-drop-date]') as HTMLElement | null;
        if (dateEl?.dataset.dropDate) {
          moveTaskToDate(dragState.taskId, parseISO(dateEl.dataset.dropDate));
        } else if (targetQuadrant) {
          performDrop(dragState.taskId, dragState.sourceIndex, targetQuadrant, targetIndex);
        }
      }

      cleanupPointerDrag();
      window.setTimeout(() => { suppressNextClickRef.current = false; }, 0);
    };

    document.addEventListener('pointermove', onMove, { passive: false });
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
    return () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
      cleanupPointerDrag();
    };
  }, [tasks, selectedDate, selectedTagFilters]);

  // Drop a plan onto a specific date in the week view -> only change its date (keep quadrant)
  const moveTaskToDate = (taskId: string, date: Date) => {
    const taskToMove = tasks.find((t) => t.id === taskId) || getDisplayTasks(selectedDate).find((t) => t.id === taskId);
    setDragOverDate(null);
    if (!taskToMove) return;

    const targetDateStr = format(date, 'yyyy-MM-dd');
    let updatedTasks = [...tasks];

    if (taskId.startsWith('virtual-')) {
      const parentId = taskToMove.parentId!;
      const materializedTask: Task = {
        ...taskToMove,
        id: Date.now().toString(),
        completed: taskToMove.completed,
        parentId,
        date: targetDateStr,
        quadrant: taskToMove.quadrant,
      };
      updatedTasks.push(materializedTask);
    } else {
      updatedTasks = updatedTasks.map((t) =>
        t.id === taskId ? { ...t, date: targetDateStr } : t
      );
    }

    setTasks(updatedTasks);
    setSelectedDate(date);
    setWeekStartDate(startOfWeek(date, { weekStartsOn: 1 }));
  };

  const handleDropOnDate = (e: React.DragEvent, date: Date) => {
    e.preventDefault();
    moveTaskToDate(e.dataTransfer.getData('taskId'), date);
  };


  const getContainerWidth = () => {
    return calendarBodyRef.current?.clientWidth || 800;
  };

  const handleCalMouseDown = (e: React.MouseEvent) => {
    if (calIsAnimating) return;
    calDragStart.current = e.clientX;
    calIsDragging.current = true;
    setCalDragPercent(0);
  };

  const handleCalMouseMove = (e: React.MouseEvent) => {
    if (!calIsDragging.current || calDragStart.current === null) return;
    const diff = e.clientX - calDragStart.current;
    const containerWidth = getContainerWidth();
    // Since the container is width: 300% (3 panels), moving 100px translates to 100px physically.
    // In terms of percentage of the 300% wide container, 100px / (containerWidth * 3) * 100
    // reduces to: (diff / containerWidth) * 33.3333.
    // This provides exact 1:1 mouse tracking visually.
    setCalDragPercent((diff / containerWidth) * 33.3333);
  };

  const handleCalMouseUp = (e: React.MouseEvent) => {
    if (!calIsDragging.current || calDragStart.current === null) return;
    calIsDragging.current = false;
    const diff = e.clientX - calDragStart.current;
    const containerWidth = getContainerWidth();
    const percent = (diff / containerWidth) * 33.3333;
    setCalIsAnimating(true);
    if (Math.abs(percent) > 10) {
      const snapPercent = percent < 0 ? -33.3333 : 33.3333;
      setCalDragPercent(snapPercent);
      setTimeout(() => {
        shiftWeek(percent < 0 ? 1 : -1);
        setCalDragPercent(0);
        setCalIsAnimating(false);
      }, 280);
    } else {
      setCalDragPercent(0);
      setTimeout(() => setCalIsAnimating(false), 280);
    }
    calDragStart.current = null;
  };

  const handleCalTouchStart = (e: React.TouchEvent) => {
    if (calIsAnimating) return;
    calDragStart.current = e.targetTouches[0].clientX;
    calIsDragging.current = true;
    setCalDragPercent(0);
  };

  const handleCalTouchMove = (e: React.TouchEvent) => {
    if (!calIsDragging.current || calDragStart.current === null) return;
    const diff = e.targetTouches[0].clientX - calDragStart.current;
    const containerWidth = getContainerWidth();
    setCalDragPercent((diff / containerWidth) * 33.3333);
  };

  const handleCalTouchEnd = (e: React.TouchEvent) => {
    if (!calIsDragging.current || calDragStart.current === null) return;
    calIsDragging.current = false;
    const diff = e.changedTouches[0].clientX - calDragStart.current;
    const containerWidth = getContainerWidth();
    const percent = (diff / containerWidth) * 33.3333;
    setCalIsAnimating(true);
    if (Math.abs(percent) > 10) {
      const snapPercent = percent < 0 ? -33.3333 : 33.3333;
      setCalDragPercent(snapPercent);
      setTimeout(() => {
        shiftWeek(percent < 0 ? 1 : -1);
        setCalDragPercent(0);
        setCalIsAnimating(false);
      }, 280);
    } else {
      setCalDragPercent(0);
      setTimeout(() => setCalIsAnimating(false), 280);
    }
    calDragStart.current = null;
  };

  const openTaskWidget = () => {
    const show = !isWidgetWindowActive;
    setIsWidgetWindowActive(show);
    window.electronAPI?.toggleWidgetWindow(show);
  };

  // --- Render ---

  const stats = calculateStats();

  const QUADRANT_META: Record<Task['quadrant'], { iconSrc: string; motto: string }> = {
    'urgent-important':         { iconSrc: qFireIcon,     motto: '危机象限｜立刻处置，优先落地' },
    'urgent-not-important':     { iconSrc: qAirplaneIcon, motto: '干扰象限｜速战速决，能分则分' },
    'important-not-urgent':     { iconSrc: qBookIcon,     motto: '成长象限｜长期深耕，稳步规划' },
    'not-important-not-urgent': { iconSrc: qCoffeeIcon,   motto: '消遣象限｜精简舍弃，少耗精力' },
  };

  const renderQuadrant = (title: string, type: Task['quadrant'], color: string, icon: React.ReactNode) => {
    const rawDisplayTasks = getDisplayTasks(selectedDate)
      .filter((t) => t.quadrant === type)
      .filter((t) => selectedTagFilters.length === 0 || (t.tags || []).some(tag => selectedTagFilters.includes(tag)));
    // Sort so that completed tasks are automatically at the bottom, active tasks at the top
    const displayTasks = [...rawDisplayTasks].sort((a, b) => {
      if (a.completed === b.completed) return 0;
      return a.completed ? 1 : -1;
    });

    return (
      <div
        className={`quadrant-wrapper ${type}`}
        style={{ '--q-color': color } as React.CSSProperties}
      >
        <div
          className={`quadrant ${type}`}
          data-quadrant={type}
          style={{ position: 'relative' }}
        >
          <QuadrantBorder />
        <div className="quadrant-header">
          <h3 style={{ color: color }}>
            <span className="quadrant-icon">{icon}</span>
            <span className="quadrant-title">{title}</span>
          </h3>
          <button className="add-btn" onClick={() => openAddModal(type)} style={{ color: color, borderColor: color }}>
            + 新增
          </button>
        </div>

        <div
          className="task-list"
          data-quadrant={type}
          onDragEnter={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
          onDragOverCapture={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
          onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
          onDrop={(e) => { e.stopPropagation(); stopEdgeScroll(); setDragOverTaskId(null); handleDrop(e, type); }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOverTaskId(null); }}
        >


          {displayTasks.map((task, index) => {
            const subTasks = task.subTasks || [];
            const completedSubs = subTasks.filter(s => s.completed).length;
            const totalSubs = subTasks.length;
            const isExpanded = expandedTaskIds.has(task.id);

            return (
              <div
                key={task.id}
                data-task-id={task.id}
                className={`task-item ${task.quadrant} ${task.completed ? 'completed' : ''} ${dragOverTaskId === task.id && !task.completed ? 'drag-target' : ''} ${(draggingTaskId === task.id || movedHighlightTaskId === task.id) ? 'drag-source-highlight' : ''}`}
                draggable
                onDragStart={(e) => handleDragStart(e, task, index)}
                onDragEnd={() => { setDraggingTaskId(null); setIsDragging(false); isDraggingRef.current = false; stopEdgeScroll(); setDragOverTaskId(null); setDragOverDate(null); }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (!task.completed) setDragOverTaskId(task.id);
                }}
                onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOverTaskId(null); }}
                onDrop={(e) => {
                  e.stopPropagation();
                  stopEdgeScroll();
                  setDragOverTaskId(null);
                  handleDrop(e, type, index);
                }}
                style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'stretch', padding: '8px 10px' }}
              >
                {/* Main Task Row */}
                <div style={{ display: 'flex', alignItems: 'center', width: '100%' }}>
                  <span
                    className="checkbox-container"
                    onClick={(e) => { e.stopPropagation(); toggleTask(task); }}
                    style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}
                  >
                    {task.completed
                      ? <SvgIcon src={checkmarkCircle03Icon} size={18} style={{ color: color }} />
                      : <span style={{ width: 16, height: 16, borderRadius: '50%', border: `2px solid ${color}`, display: 'inline-block', flexShrink: 0 }} />
                    }
                  </span>

                  <span className="task-text" onClick={() => openEditModal(task)} title="点击编辑计划" style={{ display: 'flex', alignItems: 'flex-start', gap: '4px', flex: 1, minWidth: 0 }}>
                    <span className="task-icon" style={{ flexShrink: 0, height: '18px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><TaskIcon icon={task.icon} size={15} color={color} /></span>
                    <span style={{ fontWeight: 400, flex: 1, minWidth: 0, wordBreak: 'break-word', lineHeight: '18px' }}>
                      {task.title}
                      {task.repeat && <span className="repeat-badge" style={{ marginLeft: 4, verticalAlign: 'middle' }}><Repeat size={9} /></span>}
                      {task.startTime && task.endTime && (
                        <span className="task-time-tag" style={{ marginLeft: 4, verticalAlign: 'middle' }}>
                          <Clock size={10} style={{ marginRight: 2 }} />{task.startTime}-{task.endTime}
                        </span>
                      )}
                      {task.tags?.map(tag => <span key={tag} className="task-tag planner-card-tag" style={{ marginLeft: 4, verticalAlign: 'middle' }}>{tag}</span>)}
                      {task.linkedGoal && (() => {
                        const label = liveGoalLabel(task.linkedGoal);
                        return (
                          <span
                            className="task-goal-badge"
                            title={`关联: ${label}`}
                            style={{
                              marginLeft: 4,
                              verticalAlign: 'middle',
                              ...goalBadgeStyle(task.linkedGoal),
                            }}
                          >
                            <SvgIcon src={goalIcon} size={9} style={{ marginRight: 2 }} />
                            {label.length > 10 ? label.slice(0, 10) + '…' : label}
                          </span>
                        );
                      })()}
                    </span>
                  </span>

                  <div
                    className="task-action-float"
                    style={{
                      zIndex: 60,
                      '--task-action-color': color,
                    } as React.CSSProperties}
                    onClick={e => e.stopPropagation()}
                  >
                    <button onClick={() => copyTask(task)} className="task-action-btn" title="复制计划">
                      <Copy size={12} strokeWidth={1.5} />
                    </button>
                    <button onClick={() => openEditModal(task)} className="task-action-btn" title="编辑计划">
                      <Pencil size={12} strokeWidth={1.5} />
                    </button>
                    <button onClick={() => deleteTask(task)} className="task-action-btn danger" title="删除计划">
                      <Trash2 size={12} strokeWidth={1.5} />
                    </button>
                  </div>
                </div>

                {/* Subtasks Progress Pill — 放在计划第二行 */}
                {totalSubs > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', marginTop: '6px', paddingLeft: 32 }}>
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedTaskIds(prev => {
                          const next = new Set(prev);
                          if (next.has(task.id)) next.delete(task.id); else next.add(task.id);
                          return next;
                        });
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '3px',
                        fontSize: '9.5px',
                        fontWeight: 700,
                        background: completedSubs === totalSubs
                          ? 'rgba(148, 163, 184, 0.18)'
                          : hexToRgba(color, 18),
                        color: completedSubs === totalSubs
                          ? '#94a3b8'
                          : color,
                        padding: '1px 6px',
                        borderRadius: '8px',
                        cursor: 'pointer',
                        userSelect: 'none',
                        flexShrink: 0,
                        whiteSpace: 'nowrap',
                      }}
                      title="查看子计划/子任务列表"
                    >
                      <span>{completedSubs}/{totalSubs} 子计划</span>
                      <SvgIcon
                        src={arrowDownIcon}
                        size={8}
                        style={{
                          transform: isExpanded ? 'none' : 'rotate(-90deg)',
                          transition: 'transform 0.2s',
                        }}
                      />
                    </span>
                  </div>
                )}

                {/* Expanded Subtask List */}
                {isExpanded && totalSubs > 0 && (
                  <div style={{ marginTop: '8px', borderTop: '1px dashed var(--border-color)', paddingTop: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {subTasks.map(st => (
                      <div
                        key={st.id}
                        onClick={(e) => { e.stopPropagation(); toggleSubTask(task.id, st.id); }}
                        style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', padding: '2px 4px', borderRadius: '4px' }}
                        onMouseEnter={e => (e.currentTarget.style.background = 'var(--hover-bg)')}
                        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          {st.completed
                            ? <SvgIcon src={checkmarkCircle03Icon} size={13} style={{ color: color }} />
                            : <span style={{ width: 11, height: 11, borderRadius: '50%', border: `1.5px solid ${color}`, display: 'inline-block' }} />
                          }
                        </span>
                        <span style={{ fontSize: '11px', color: st.completed ? 'var(--text-color)' : color, textDecoration: st.completed ? 'line-through' : 'none', opacity: st.completed ? 0.6 : 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {st.title}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {displayTasks.length === 0 && (
            <div style={{ position: 'absolute', inset: '0 14px 14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '16px 12px', pointerEvents: 'none' }}>
              <span style={{
                display: 'inline-block',
                width: 20, height: 20, flexShrink: 0,
                backgroundColor: color,
                opacity: 0.7,
                WebkitMaskImage: `url(${QUADRANT_META[type].iconSrc})`,
                maskImage: `url(${QUADRANT_META[type].iconSrc})`,
                WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
                WebkitMaskSize: 'contain', maskSize: 'contain',
                WebkitMaskPosition: 'center', maskPosition: 'center',
              }} />
              <span style={{ fontSize: '15px', fontWeight: 400, color, opacity: 0.7, lineHeight: 1.5 }}>
                {QUADRANT_META[type].motto}
              </span>
            </div>
          )}
        </div>
        </div>
      </div>
    );
  };

  const renderMonthCompact = () => {
    const monthStart = startOfMonth(selectedDate);
    const monthEnd = endOfMonth(monthStart);
    const startDate = startOfWeek(monthStart, { weekStartsOn: 1 });
    const endDate = endOfWeek(monthEnd, { weekStartsOn: 1 });
    const dayCells = eachDayOfInterval({ start: startDate, end: endDate });
    type QKey = keyof typeof QUADRANT_COLORS;
    return (
      <div style={{ padding: '4px 8px 4px', height: '100%', display: 'flex', flexDirection: 'column', gap: '2px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px', flexShrink: 0, marginBottom: '2px' }}>
          {['周一','周二','周三','周四','周五','周六','周日'].map(d => (
            <div key={d} style={{ textAlign: 'center', fontSize: '9px', color: 'var(--text-secondary)', fontWeight: 500 }}>{d}</div>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gridAutoRows: '1fr', gap: '3px', flex: '1 1 0', minHeight: 0, overflow: 'hidden' }}>
          {dayCells.map(date => {
            const isCurrentMonth = isSameMonth(date, monthStart);
            const dayTasks = getDisplayTasks(date);
            const total = dayTasks.length;
            const completed = dayTasks.filter(t => t.completed).length;
            const ratio = total > 0 ? (completed / total) * 100 : 0;
            const isSelected = isSameDay(date, selectedDate);
            const isToday = isSameDay(date, new Date());
            return (
              <div
                key={date.toString()}
                className={`month-compact-day-cell ${isSelected ? 'selected' : ''} ${isToday ? 'today' : ''}`}
                onClick={() => {
                  setSelectedDate(date);
                  setWeekStartDate(startOfWeek(date, { weekStartsOn: 1 }));
                  setIsMonthViewExpanded(false);
                }}
                style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                  gap: '2px', padding: '4px 2px', borderRadius: '8px', cursor: 'pointer',
                  opacity: isCurrentMonth ? 1 : 0.3,
                  background: isSelected ? 'var(--primary-color)' : isToday ? 'var(--today-bg)' : 'transparent',
                }}
              >
                {total > 0 ? (
                  <RingChart percentage={ratio} size={30} strokeWidth={2}
                    color={isSelected ? (theme === 'dark' ? '#000000' : '#fff') : isToday ? 'var(--text-color)' : 'var(--primary-color)'}
                    textColor={isSelected ? (theme === 'dark' ? '#000000' : '#fff') : isToday ? 'var(--text-color)' : 'var(--text-color)'}
                    label={format(date, 'd')} />
                ) : (
                  <span style={{ fontSize: '15px', fontWeight: 500, width: '30px', height: '30px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: (isSelected && theme === 'dark') ? 'var(--on-ink)' : (isToday && theme === 'dark') ? 'var(--text-color)' : undefined }}>
                    {format(date, 'd')}
                  </span>
                )}
                <div style={{ display: 'flex', gap: '2px', height: '4px', alignItems: 'center', transform: 'translateY(5px)' }}>
                  {(Object.keys(QUADRANT_COLORS) as QKey[]).map(k => {
                    const active = dayTasks.filter(t => t.quadrant === k && !t.completed).length;
                    const done = dayTasks.filter(t => t.quadrant === k && t.completed).length;
                    return [
                      active > 0 && <span key={`a-${k}`} style={{ width: '4px', height: '4px', borderRadius: '50%', background: QUADRANT_COLORS[k] }} />,
                      done > 0 && <span key={`d-${k}`} style={{ width: '4px', height: '4px', borderRadius: '50%', background: QUADRANT_COLORS[k], opacity: 0.3 }} />,
                    ];
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderMonth = () => {
    const monthStart = startOfMonth(selectedDate);
    const monthEnd = endOfMonth(monthStart);
    const startDate = startOfWeek(monthStart, { weekStartsOn: 1 });
    const endDate = endOfWeek(monthEnd, { weekStartsOn: 1 });
    const dayCells = eachDayOfInterval({ start: startDate, end: endDate });

    return (
      <div className="month-grid-container">
        <div className="month-header-row">
          {['周一', '周二', '周三', '周四', '周五', '周六', '周日'].map((d) => (
            <div key={d} className="month-header-cell">
              {d}
            </div>
          ))}
        </div>

        <div className="month-body-grid">
          {dayCells.map((date) => {
            const isCurrentMonth = isSameMonth(date, monthStart);
            const dayTasks = getDisplayTasks(date);
            const total = dayTasks.length;
            const completed = dayTasks.filter((t) => t.completed).length;
            const ratio = total > 0 ? (completed / total) * 100 : 0;
            const isSelected = isSameDay(date, selectedDate);
            const isToday = isSameDay(date, new Date());

            return (
              <div
                key={date.toString()}
                className={`month-day-cell ${!isCurrentMonth ? 'disabled' : ''} ${isSelected ? 'selected' : ''} ${isToday ? 'today' : ''}`}
                onClick={() => {
                  setSelectedDate(date);
                  setWeekStartDate(startOfWeek(date, { weekStartsOn: 1 }));
                  setIsMonthViewExpanded(false);
                }}
              >
                <div className="month-day-top">
                  {total > 0 ? (
                      <RingChart
                        percentage={ratio}
                        size={30}
                        strokeWidth={2}
                        color={isSelected ? 'var(--on-ink)' : isToday ? '#000000' : 'var(--primary-color)'}
                        textColor={isSelected ? 'var(--on-ink)' : 'var(--text-color)'}
                        label={format(date, 'd')}
                      />
                  ) : (
                    <span className="month-day-number">{format(date, 'd')}</span>
                  )}
                </div>

                <div className="month-task-list">
                  {dayTasks.slice(0, 3).map((t, i) => (
                    <div
                      key={i}
                      className="month-task-item"
                      title={t.title}
                      style={{
                        backgroundColor: QUADRANT_COLORS[t.quadrant],
                        textDecoration: t.completed ? 'line-through' : 'none',
                        opacity: t.completed ? 0.6 : 1,
                      }}
                    >
                      <span style={{ marginRight: '2px' }}>{t.icon}</span>
                      {t.title}
                    </div>
                  ))}

                  {dayTasks.length > 3 && <div className="month-task-item month-task-more">+{dayTasks.length - 3}</div>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderWeek = (baseDate: Date) => {
    return (
      <div className="week-view">
        {Array.from({ length: 7 })
          .map((_, i) => addDays(baseDate, i))
          .map((date) => {
            const isSelected = isSameDay(date, selectedDate);
            const dayTasks = getDisplayTasks(date);
            // Separate active vs completed for each quadrant
            type QKey = keyof typeof QUADRANT_COLORS;
            const activeDots: Record<string, number> = { 'urgent-important': 0, 'important-not-urgent': 0, 'urgent-not-important': 0, 'not-important-not-urgent': 0 };
            const completedDots: Record<string, number> = { 'urgent-important': 0, 'important-not-urgent': 0, 'urgent-not-important': 0, 'not-important-not-urgent': 0 };
            dayTasks.forEach(t => {
              if (t.completed) completedDots[t.quadrant]++;
              else activeDots[t.quadrant]++;
            });

            const weekday = ['日', '一', '二', '三', '四', '五', '六'][date.getDay()];
            const tipText = `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 周${weekday}\n${dayTasks.length > 0 ? `共 ${dayTasks.length} 个任务` : '无任务'}`;

            return (
              <div
                key={date.toString()}
                className={`day-cell ${isSelected ? 'selected' : ''} ${isSameDay(date, new Date()) ? 'today' : ''} ${dragOverDate === format(date, 'yyyy-MM-dd') ? 'drag-over' : ''}`}
                data-drop-date={format(date, 'yyyy-MM-dd')}
                onClick={() => { setSelectedDate(date); setWeekStartDate(startOfWeek(date, { weekStartsOn: 1 })); }}
                onDragEnter={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDragOverDate(format(date, 'yyyy-MM-dd')); }}
                onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDragOverDate(format(date, 'yyyy-MM-dd')); }}
                onDragLeave={() => setDragOverDate(null)}
                onDrop={(e) => { e.stopPropagation(); handleDropOnDate(e, date); }}
                onMouseEnter={(e) => setWeekTip({ x: e.clientX, y: e.clientY, text: tipText })}
                onMouseMove={(e) => setWeekTip({ x: e.clientX, y: e.clientY, text: tipText })}
                onMouseLeave={() => setWeekTip(null)}
              >
                <div className="day-name">{format(date, 'EEE', { locale: zhCN })}</div>
                <div className="day-number">{format(date, 'd')}</div>
                <div className="day-dots">
                  {(Object.keys(activeDots) as QKey[]).map(k =>
                    activeDots[k] > 0 && (
                      <span key={`a-${k}`} className="dot" style={{ background: QUADRANT_COLORS[k], width: '3px', height: '3px' }} />
                    )
                  )}
                  {(Object.keys(completedDots) as QKey[]).map(k =>
                    completedDots[k] > 0 && (
                      <span key={`c-${k}`} className="dot" style={{ background: QUADRANT_COLORS[k], width: '3px', height: '3px', opacity: 0.3 }} />
                    )
                  )}
                </div>
              </div>
            );
          })}
      </div>
    );
  };

  return (
    <div className="app-wrapper">
      <div className={`container planner-section ${isDragging ? 'is-dragging' : ''}`}>
        <div
          className="app-tabs"
          style={{ marginBottom: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <div style={{ display: 'flex', gap: '10px' }}>
            <button className={`tab-btn ${activeTab === 'daily' ? 'active' : ''}`} onClick={() => setActiveTab('daily')}>
              <SvgIcon src={calendar02Icon} size={15} />计划制定
            </button>
            <button className={`tab-btn ${activeTab === 'grand' ? 'active' : ''}`} onClick={() => setActiveTab('grand')}>
              <SvgIcon src={goalIcon} size={15} />计划导图
            </button>
            <button className={`tab-btn ${activeTab === 'nav' ? 'active' : ''}`} onClick={() => setActiveTab('nav')}>
              <SvgIcon src={discoverIcon} size={15} />我的导航
            </button>
            <button className={`tab-btn ${activeTab === 'pet' ? 'active' : ''}`} onClick={() => setActiveTab('pet')}>
              <SvgIcon src={petCatIcon} size={15} />桌面宠物
            </button>
          </div>

          <button className="tab-btn" onClick={async () => {
            const current = await window.electronAPI?.getAutostart?.();
            setAutostartState(!!current);
            setIsSettingsOpen(true);
          }}>
            <Settings size={15} strokeWidth={1.5} />设置
          </button>
        </div>

        {activeTab === 'daily' ? (
          <>
            {/* Week / Month calendar */}
            <div style={{ position: 'relative', marginBottom: '12px' }}>
            <div
              className="calendar-card"
              style={{ marginBottom: 0 }}
              onMouseDown={handleCalMouseDown}
              onMouseMove={handleCalMouseMove}
              onMouseUp={handleCalMouseUp}
              onMouseLeave={handleCalMouseUp}
              onTouchStart={handleCalTouchStart}
              onTouchMove={handleCalTouchMove}
              onTouchEnd={handleCalTouchEnd}
            >
              <div className="calendar-topbar">
                <div className="calendar-topbar-left">
                  <button
                    className={`cal-ghost-btn ${isTimerWindowActive ? 'timer-active' : ''}`}
                    onClick={() => {
                      const show = !isTimerWindowActive;
                      setIsTimerWindowActive(show);
                      window.electronAPI?.toggleTimerWindow(show);
                    }}
                    title="开启独立悬浮专注计时器"
                  >
                    <SvgIcon src={alarmClockCheckIcon} size={12} style={{ marginRight: 4, verticalAlign: 'middle',transform: 'translateY(-1px)' }} />专注计时
                  </button>
                  <button
                    className={`cal-ghost-btn ${isWidgetWindowActive ? 'timer-active' : ''}`}
                    onClick={openTaskWidget}
                    title="开启桌面便签悬浮窗"
                  >
                    <SvgIcon src={stickyNoteIcon} size={12} style={{ marginRight: 4, verticalAlign: 'middle' ,transform: 'translateY(-1px)'}} />桌面便签
                  </button>
                </div>

                <div className="calendar-topbar-center">
                  <div
                    ref={plannerPickerTriggerRef}
                    className="date-picker-wrapper"
                    onClick={() => {
                      setPlannerPickerCursor(startOfDay(selectedDate));
                      if (plannerPickerTriggerRef.current) {
                        const rect = plannerPickerTriggerRef.current.getBoundingClientRect();
                        setPlannerPickerPos({ top: rect.bottom + 6, left: rect.left + rect.width / 2 });
                      }
                      setPlannerPickerOpen(v => !v);
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    <div className="date-picker-display">
                      <div className="date-picker-text-group">
                        <span className="date-picker-year">{format(selectedDate, 'yyyy年', { locale: zhCN })}</span>
                        <span className="date-picker-month-day">{format(selectedDate, 'MM月dd日', { locale: zhCN })}</span>
                      </div>
                      <SvgIcon src={arrowDownIcon} size={11} style={{ color: 'var(--text-color)', flexShrink: 0 }} />
                    </div>
                  </div>
                  {plannerPickerOpen && (() => {
                    const today = startOfDay(new Date());
                    const py = plannerPickerCursor.getFullYear();
                    const pm = plannerPickerCursor.getMonth();
                    const gridStart = startOfWeek(startOfMonth(plannerPickerCursor), { weekStartsOn: 1 });
                    const gridDays = eachDayOfInterval({ start: gridStart, end: addDays(gridStart, 41) });
                    return (
                      <>
                        <div style={{ position: 'fixed', inset: 0, zIndex: 1999 }} onClick={() => setPlannerPickerOpen(false)} />
                        <div style={{
                          position: 'fixed', top: plannerPickerPos.top, left: plannerPickerPos.left,
                          transform: 'translateX(-50%)',
                          zIndex: 2000,
                          background: 'var(--card-bg)', border: '1px solid var(--border-color)',
                          borderRadius: 10, padding: 10, boxShadow: 'var(--popup-shadow)',
                          width: 'min(260px, calc(100vw - 24px))',
                          backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)',
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                            <button
                              onClick={(e) => { e.stopPropagation(); setPlannerPickerCursor(new Date(py, pm - 1, 1)); }}
                              style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px 6px', fontSize: 16, color: 'var(--text-secondary)', borderRadius: 5 }}
                            >‹</button>
                            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-color)' }}>{py}年{pm + 1}月</span>
                            <button
                              onClick={(e) => { e.stopPropagation(); setPlannerPickerCursor(new Date(py, pm + 1, 1)); }}
                              style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px 6px', fontSize: 16, color: 'var(--text-secondary)', borderRadius: 5 }}
                            >›</button>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', marginBottom: 4 }}>
                            {['一','二','三','四','五','六','日'].map(d => (
                              <div key={d} style={{ textAlign: 'center', fontSize: 10, color: 'var(--text-secondary)', padding: '2px 0' }}>{d}</div>
                            ))}
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2 }}>
                            {gridDays.map(day => {
                              const isSelected = isSameDay(day, selectedDate);
                              const isToday = isSameDay(day, today);
                              const isCurrentMonth = day.getMonth() === pm;
                              return (
                                <button
                                  key={day.toISOString()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedDate(day);
                                    setWeekStartDate(startOfWeek(day, { weekStartsOn: 1 }));
                                    setPlannerPickerOpen(false);
                                  }}
                                  style={{
                                    padding: '2px 0', fontSize: 11, fontWeight: isSelected ? 700 : 400,
                                    border: isToday && !isSelected ? '1px dashed var(--primary-color, #3b82f6)' : '1px solid transparent',
                                    borderRadius: 5, cursor: 'pointer',
                                    background: isSelected ? 'var(--primary-color, #3b82f6)' : 'transparent',
                                    color: isSelected ? 'var(--card-bg)' : isCurrentMonth ? 'var(--text-color)' : 'var(--text-secondary)',
                                    opacity: isCurrentMonth ? 1 : 0.35,
                                  }}
                                >{day.getDate()}</button>
                              );
                            })}
                          </div>
                        </div>
                      </>
                    );
                  })()}
                </div>

                <div className="calendar-topbar-right">
                  {isMonthViewExpanded && (
                    <button className="cal-ghost-btn" onClick={() => setIsMonthCompact(v => !v)}>
                      {isMonthCompact ? '详细' : '简约'}
                    </button>
                  )}
                  <button className="cal-ghost-btn" onClick={goToday}>
                    <MapPin size={12} style={{ marginRight: 4, verticalAlign: 'middle', transform: 'translateY(-1px)' }} />回到今天
                  </button>
                  <button className="cal-ghost-btn" onClick={() => setIsMonthViewExpanded((v) => !v)}>
                    {isMonthViewExpanded
                      ? <><ChevronUp size={12} style={{ marginRight: 2, verticalAlign: 'middle', transform: 'translateY(-1px)' }} />收起</>
                      : <><SvgIcon src={arrowDownIcon} size={12} style={{ marginRight: 2, verticalAlign: 'middle', transform: 'translateY(-1px)' }} />月视图</>}
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', width: '100%', padding: isMonthViewExpanded ? '0' : '0 12px', boxSizing: 'border-box' }}>
                {!isMonthViewExpanded && (
                  <button className="cal-icon-btn" onClick={() => shiftWeek(-1)} title="上一周" style={{ marginRight: '8px', flexShrink: 0 }}>
                    <SvgIcon src={squareArrowLeftIcon} size={14} />
                  </button>
                )}

                <div
                  className="calendar-body"
                  ref={calendarBodyRef}
                  style={{
                    flex: 1,
                    overflowX: 'hidden',
                    overflowY: isMonthViewExpanded && !isMonthCompact ? 'auto' : 'hidden',
                    height: isMonthViewExpanded ? 'calc(100vh - 175px)' : '50px',
                    transition: 'height 0.4s cubic-bezier(0.22, 0.61, 0.36, 1)',
                  }}
                >
                  {isMonthViewExpanded ? (isMonthCompact ? renderMonthCompact() : renderMonth()) : (
                  <div
                    style={{
                      display: 'flex',
                      width: '300%',
                      transform: `translateX(calc(-33.3333% + ${calDragPercent}%))`,
                      transition: calIsAnimating
                        ? 'transform 0.28s cubic-bezier(0.22, 0.61, 0.36, 1)'
                        : 'none',
                    }}
                  >
                    <div style={{ width: '33.3333%', flexShrink: 0 }}>
                      {renderWeek(addWeeks(weekStartDate, -1))}
                    </div>
                    <div style={{ width: '33.3333%', flexShrink: 0 }}>
                      {renderWeek(weekStartDate)}
                    </div>
                    <div style={{ width: '33.3333%', flexShrink: 0 }}>
                      {renderWeek(addWeeks(weekStartDate, 1))}
                    </div>
                  </div>
                  )}
                </div>

                {weekTip && (
                  <div style={{ ...tooltipBoxStyle(theme === 'dark'), left: weekTip.x + 12, top: weekTip.y + 12 }}>
                    {weekTip.text}
                  </div>
                )}

                {!isMonthViewExpanded && (
                  <button className="cal-icon-btn" onClick={() => shiftWeek(1)} title="下一周" style={{ marginLeft: '8px', flexShrink: 0 }}>
                    <SvgIcon src={squareArrowRightIcon} size={14} />
                  </button>
                )}
              </div>

            </div>

            {/* 拖拽把手：绝对定位，不占文档流高度 */}
            <div
              className="cal-drag-handle"
              onClick={() => setIsMonthViewExpanded(v => !v)}
              onMouseDown={(e) => {
                e.preventDefault();
                const startY = e.clientY;
                const startExpanded = isMonthViewExpanded;
                const onMove = (ev: MouseEvent) => {
                  const dy = ev.clientY - startY;
                  if (!startExpanded && dy > 30) { setIsMonthViewExpanded(true); cleanup(); }
                  else if (startExpanded && dy < -30) { setIsMonthViewExpanded(false); cleanup(); }
                };
                const cleanup = () => {
                  document.removeEventListener('mousemove', onMove);
                  document.removeEventListener('mouseup', cleanup);
                };
                document.addEventListener('mousemove', onMove);
                document.addEventListener('mouseup', cleanup);
              }}
              title="上下拖拽展开/收起月视图"
              style={{
                position: 'absolute',
                bottom: -14, left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 10,
                width: 100, height: 15,
                borderRadius: '0 0 12px 12px',
                background: 'var(--card-bg)',
                border: '1px solid var(--border-color)',
                borderTop: 'none',
                boxShadow: '0 4px 10px var(--shadow-color)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                cursor: 'grab',
                userSelect: 'none',
              }}
            >
              <div style={{ width: 28, height: 3, borderRadius: 99, background: 'var(--text-secondary)', opacity: 0.45 }} />
            </div>
            </div>{/* closes outer wrapper */}

            {!isMonthViewExpanded && (
              <div className="planner-workspace-layout" style={{ display: 'flex', gap: '16px', width: '100%', flex: 1, minHeight: 0, overflow: 'hidden', boxSizing: 'border-box', marginTop: '0px' }}>

                {/* 1. Left Sidebar for Controls (Inbox, View Toggle, Create/Filter Category) */}
                <div
                  className="planner-left-sidebar"
                  onMouseEnter={() => setIsPlannerSidebarHovered(true)}
                  onMouseLeave={() => setIsPlannerSidebarHovered(false)}
                  style={{
                    width: isPlannerSidebarHovered ? '160px' : '52px',
                    transition: 'width 0.22s cubic-bezier(0.4, 0, 0.2, 1)',
                    display: 'flex',
                    flexDirection: 'column',
                    background: 'var(--card-bg)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '12px',
                    padding: '12px 6px',
                    boxSizing: 'border-box',
                    gap: '12px',
                    alignItems: 'stretch',
                    flexShrink: 0,
                    overflow: 'visible',
                    zIndex: 100,
                  }}
                >
                  {/* 当日计划统计：完成率 / 已完成 / 未完成（随选中日期变化，位于收件箱上方） */}
                  {(() => {
                    const dayStatsStr = format(selectedDate, 'yyyy-MM-dd');
                    const dayStatsTasks = tasks.filter(
                      (t) => t.date === dayStatsStr && !t.id.startsWith('virtual-')
                    );
                    const dayTotal = dayStatsTasks.length;
                    const dayDone = dayStatsTasks.filter((t) => t.completed).length;
                    const dayUndone = dayTotal - dayDone;
                    const dayRate = dayTotal > 0 ? Math.round((dayDone / dayTotal) * 100) : 0;
                    const expanded = isPlannerSidebarHovered;
                    // 角标：亮色黑底白字，黑夜自动反色为白底黑字（用 --ink / --on-ink 主题联动）
                    // 展开=静态右对齐；折叠=右上角绝对定位角标（icon 保持居中，数字作为角标）
                    const badgeStyle: React.CSSProperties = {
                      fontSize: '8px',
                      fontWeight: 700,
                      background: 'var(--ink)',
                      color: 'var(--on-ink)',
                      minWidth: '16px',
                      height: '16px',
                      padding: '0 5px',
                      borderRadius: '10px',
                      lineHeight: '16px',
                      textAlign: 'center',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxSizing: 'border-box',
                      whiteSpace: 'nowrap',
                      position: expanded ? 'static' : 'absolute',
                      top: '0px',
                      right: '5px',
                      transform: expanded ? 'none' : 'scale(0.78)',
                      marginLeft: 'auto',
                    };
                    return (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: expanded ? 'column' : 'column',
                          gap: expanded ? '4px' : '6px',
                          padding: expanded ? '4px 4px 10px' : '2px 0 10px',
                          borderBottom: '1px dashed var(--border-color)',
                          marginBottom: '2px',
                        }}
                      >
                        {/* ① 完成率 */}
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: expanded ? '6px 10px' : '4px 0',
                            borderRadius: '8px',
                            justifyContent: expanded ? 'flex-start' : 'center',
                            position: 'relative',
                            color: 'var(--text-color)',
                            fontWeight: 700,
                          }}
                          title={`完成率 ${dayRate}%`}
                        >
                          {expanded ? (
                            <span style={{ fontSize: '13px', fontWeight: 700, whiteSpace: 'nowrap' }}>完成率 {dayRate}%</span>
                          ) : (
                            <span style={{ fontSize: '13px', fontWeight: 700 }}>{dayRate}%</span>
                          )}
                        </div>

                        {/* ② 已完成计划数 */}
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: expanded ? '8px' : '4px',
                            padding: expanded ? '8px 10px' : '6px 0',
                            borderRadius: '8px',
                            color: 'var(--text-secondary)',
                            width: '100%',
                            justifyContent: expanded ? 'flex-start' : 'center',
                            position: 'relative',
                          }}
                          title="已完成计划数"
                        >
                          <CheckCircle2 size={18} strokeWidth={1.5} />
                          {expanded && (
                            <span style={{ fontSize: '13px', fontWeight: 600, whiteSpace: 'nowrap', flex: 1, textAlign: 'left' }}>
                              已完成计划数
                            </span>
                          )}
                          <span style={badgeStyle}>
                            {dayDone}
                          </span>
                        </div>

                        {/* ③ 未完成计划数 */}
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: expanded ? '8px' : '4px',
                            padding: expanded ? '8px 10px' : '6px 0',
                            borderRadius: '8px',
                            color: 'var(--text-secondary)',
                            width: '100%',
                            justifyContent: expanded ? 'flex-start' : 'center',
                            position: 'relative',
                          }}
                          title="未完成计划数"
                        >
                          <Circle size={18} strokeWidth={1.5} />
                          {expanded && (
                            <span style={{ fontSize: '13px', fontWeight: 600, whiteSpace: 'nowrap' }}>
                              未完成计划数
                            </span>
                          )}
                          <span style={badgeStyle}>
                            {dayUndone}
                          </span>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Option 1: Inbox */}
                  <button
                    onClick={() => setShowInbox(prev => !prev)}
                    className="sidebar-item-btn"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      border: 'none',
                      background: showInbox ? 'var(--active-bg)' : 'transparent',
                      color: showInbox ? 'var(--primary-color)' : 'var(--text-secondary)',
                      cursor: 'pointer',
                      width: '100%',
                      justifyContent: isPlannerSidebarHovered ? 'flex-start' : 'center',
                      transition: 'all 0.15s ease',
                      position: 'relative',
                    }}
                    title="待办收件箱"
                  >
                    <Inbox size={18} strokeWidth={1.5} />
                    {isPlannerSidebarHovered && (
                      <span style={{ fontSize: '13px', fontWeight: 600, whiteSpace: 'nowrap' }}>收件箱</span>
                    )}
                    <span
                      style={{
                        fontSize: '8px',
                        fontWeight: 700,
                        background: showInbox ? 'var(--primary-color)' : 'var(--border-color)',
                        color: showInbox ? 'var(--on-ink)' : 'var(--text-secondary)',
                        minWidth: '16px',
                        height: '16px',
                        padding: '0 5px',
                        borderRadius: '10px',
                        lineHeight: '16px',
                        textAlign: 'center',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        boxSizing: 'border-box',
                        position: isPlannerSidebarHovered ? 'static' : 'absolute',
                        top: '0px',
                        right: '5px',
                        transform: isPlannerSidebarHovered ? 'none' : 'scale(0.78)',
                        marginLeft: 'auto',
                      }}
                    >
                      {tasks.filter(t => !t.date).length}
                    </span>
                  </button>

                  {/* Option 2: Create Category */}
                  <div style={{ position: 'relative', width: '100%' }}>
                    <button
                      onClick={() => { setShowCategoryInput(!showCategoryInput); setShowCategoryDropdown(false); }}
                      className="sidebar-item-btn"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        border: 'none',
                        background: showCategoryInput ? 'var(--active-bg)' : 'transparent',
                        color: showCategoryInput ? 'var(--primary-color)' : 'var(--text-secondary)',
                        cursor: 'pointer',
                        width: '100%',
                        justifyContent: isPlannerSidebarHovered ? 'flex-start' : 'center',
                        transition: 'all 0.15s ease',
                      }}
                      title="创建新分类"
                    >
                      <FolderPlus size={18} strokeWidth={1.5} />
                      {isPlannerSidebarHovered && (
                        <span style={{ fontSize: '13px', fontWeight: 600, whiteSpace: 'nowrap', flex: 1, textAlign: 'left' }}>创建分类</span>
                      )}
                    </button>
                    {showCategoryInput && (
                      <>
                        <div style={{ position: 'fixed', inset: 0, zIndex: 110 }} onClick={() => { setShowCategoryInput(false); setNewCategoryInput(''); }} />
                        <div
                          style={{
                            position: 'absolute',
                            left: '100%',
                            top: '0',
                            marginLeft: '8px',
                            zIndex: 120,
                            background: 'var(--modal-bg)',
                            backdropFilter: 'blur(12px)',
                            border: '1px solid var(--border-color)',
                            borderRadius: '10px',
                            padding: '8px 10px',
                            boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                            display: 'flex',
                            gap: '4px',
                            alignItems: 'center',
                            width: '180px',
                          }}
                        >
                          <input
                            value={newCategoryInput}
                            onChange={e => setNewCategoryInput(e.target.value)}
                            placeholder="新分类名称"
                            autoFocus
                            style={{
                              fontSize: '11px',
                              padding: '4px 8px',
                              borderRadius: '6px',
                              border: '1.5px solid var(--primary-color)',
                              background: 'var(--input-bg)',
                              color: 'var(--text-color)',
                              outline: 'none',
                              flex: 1,
                              minWidth: 0,
                            }}
                          />
                          <button
                            onClick={() => {
                              const v = newCategoryInput.trim();
                              if (v && !globalCategories.includes(v)) {
                                setGlobalCategories([...globalCategories, v]);
                              }
                              setNewCategoryInput('');
                              setShowCategoryInput(false);
                            }}
                            style={{
                              fontSize: '11px',
                              padding: '4px 8px',
                              borderRadius: '6px',
                              border: 'none',
                              background: 'var(--primary-color)',
                              color: 'var(--on-ink)',
                              cursor: 'pointer',
                            }}
                          >
                            确定
                          </button>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Option 3: Filter Category */}
                  <div style={{ position: 'relative', width: '100%' }}>
                    <button
                      onClick={() => { setShowCategoryDropdown(!showCategoryDropdown); setShowCategoryInput(false); }}
                      className="sidebar-item-btn"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        border: 'none',
                        background: selectedTagFilters.length > 0 ? 'var(--primary-color)' : showCategoryDropdown ? 'var(--active-bg)' : 'transparent',
                        color: selectedTagFilters.length > 0 ? '#fff' : showCategoryDropdown ? 'var(--primary-color)' : 'var(--text-secondary)',
                        cursor: 'pointer',
                        width: '100%',
                        justifyContent: isPlannerSidebarHovered ? 'flex-start' : 'center',
                        transition: 'all 0.15s ease',
                        position: 'relative',
                      }}
                      title="筛选分类"
                    >
                      <Tag size={18} strokeWidth={1.5} />
                      {isPlannerSidebarHovered && (
                        <span style={{ fontSize: '13px', fontWeight: 600, whiteSpace: 'nowrap', flex: 1, textAlign: 'left' }}>筛选分类</span>
                      )}
                      {selectedTagFilters.length > 0 && (
                        <span
                          style={{
                            fontSize: '9px',
                            fontWeight: 700,
                            background: selectedTagFilters.length > 0 && !showCategoryDropdown ? '#fff' : 'var(--primary-color)',
                            color: selectedTagFilters.length > 0 && !showCategoryDropdown ? 'var(--primary-color)' : '#fff',
                            padding: '1px 5px',
                            borderRadius: '10px',
                            position: isPlannerSidebarHovered ? 'static' : 'absolute',
                            top: '2px',
                            right: '2px',
                            transform: isPlannerSidebarHovered ? 'none' : 'scale(0.8)',
                          }}
                        >
                          {selectedTagFilters.length}
                        </span>
                      )}
                    </button>
                    {showCategoryDropdown && (
                      <>
                        <div style={{ position: 'fixed', inset: 0, zIndex: 110 }} onClick={() => setShowCategoryDropdown(false)} />
                        <div
                          style={{
                            position: 'absolute',
                            left: '100%',
                            top: '0',
                            marginLeft: '8px',
                            zIndex: 120,
                            background: 'var(--modal-bg)',
                            backdropFilter: 'blur(12px)',
                            border: '1px solid var(--border-color)',
                            borderRadius: 10,
                            boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                            minWidth: 150,
                            maxHeight: '260px',
                            overflowY: 'auto',
                          }}
                        >
                          {[...new Set([...globalCategories, ...tasks.flatMap(t => t.tags || [])])].length === 0 ? (
                            <div style={{ padding: '10px 14px', fontSize: '12px', color: 'var(--text-secondary)' }}>暂无分类</div>
                          ) : (
                            <>
                              <div style={{ padding: '6px 12px', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span style={{ fontSize: '10px', color: 'var(--text-secondary)', fontWeight: 'bold' }}>筛选分类</span>
                                {selectedTagFilters.length > 0 && (
                                  <button
                                    onClick={() => setSelectedTagFilters([])}
                                    style={{ background: 'none', border: 'none', color: 'var(--accent-color)', fontSize: '10px', cursor: 'pointer', padding: 0 }}
                                  >
                                    清空
                                  </button>
                                )}
                              </div>
                              {[...new Set([...globalCategories, ...tasks.flatMap(t => t.tags || [])])].map(tag => {
                                const isSelected = selectedTagFilters.includes(tag);
                                return (
                                  <div
                                    key={tag}
                                    onClick={() => setSelectedTagFilters(isSelected ? selectedTagFilters.filter(t => t !== tag) : [...selectedTagFilters, tag])}
                                    style={{
                                      padding: '8px 14px',
                                      cursor: 'pointer',
                                      fontSize: '12px',
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 8,
                                      background: isSelected ? 'var(--active-bg)' : 'transparent',
                                      color: isSelected ? 'var(--primary-color)' : 'var(--text-color)',
                                      fontWeight: isSelected ? 600 : 400,
                                    }}
                                  >
                                    <span style={{ width: 14, height: 14, borderRadius: 3, border: '1.5px solid', borderColor: isSelected ? 'var(--primary-color)' : 'var(--border-color)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, flexShrink: 0, background: isSelected ? 'var(--primary-color)' : 'transparent', color: '#fff' }}>
                                      {isSelected ? '✓' : ''}
                                    </span>
                                    {tag}
                                  </div>
                                );
                              })}
                            </>
                          )}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Option 4: Review Report */}
                  <button
                    onClick={() => setShowStats(true)}
                    className="sidebar-item-btn"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                      width: '100%',
                      justifyContent: isPlannerSidebarHovered ? 'flex-start' : 'center',
                      transition: 'all 0.15s ease',
                    }}
                    title="复盘报告"
                  >
                    <SvgIcon src={analyticsIcon} size={18} />
                    {isPlannerSidebarHovered && (
                      <span style={{ fontSize: '13px', fontWeight: 600, whiteSpace: 'nowrap', flex: 1, textAlign: 'left' }}>复盘报告</span>
                    )}
                  </button>

                  {/* Option 5: View Switcher */}
                  <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '6px', width: '100%' }}>
                    {isPlannerSidebarHovered ? (
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'nowrap',
                          background: 'var(--hover-bg)',
                          padding: '3px',
                          borderRadius: '10px',
                          border: '1px solid var(--border-color)',
                          alignItems: 'center',
                          width: '100%',
                          boxSizing: 'border-box',
                          overflow: 'hidden',
                        }}
                      >
                        <button
                          onClick={() => setViewLayout('quadrant')}
                          style={{
                            flex: 1,
                            padding: '6px 2px',
                            border: 'none',
                            background: viewLayout === 'quadrant' ? 'var(--card-bg)' : 'transparent',
                            color: viewLayout === 'quadrant' ? 'var(--primary-color)' : 'var(--text-secondary)',
                            borderRadius: '8px',
                            fontSize: '11px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            boxShadow: viewLayout === 'quadrant' ? '0 2px 8px var(--shadow-color)' : 'none',
                            transition: 'all 0.2s',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '4px',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                          }}
                        >
                          <LayoutGrid size={12} strokeWidth={1.5} />
                          <span>四象限</span>
                        </button>
                        <button
                          onClick={() => setViewLayout('timetable')}
                          style={{
                            flex: 1,
                            padding: '6px 2px',
                            border: 'none',
                            background: viewLayout === 'timetable' ? 'var(--card-bg)' : 'transparent',
                            color: viewLayout === 'timetable' ? 'var(--primary-color)' : 'var(--text-secondary)',
                            borderRadius: '8px',
                            fontSize: '11px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            boxShadow: viewLayout === 'timetable' ? '0 2px 8px var(--shadow-color)' : 'none',
                            transition: 'all 0.2s',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '4px',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                          }}
                        >
                          <Calendar size={12} strokeWidth={1.5} />
                          <span>日程表</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setViewLayout(viewLayout === 'quadrant' ? 'timetable' : 'quadrant')}
                        className="sidebar-item-btn"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: '8px 10px',
                          borderRadius: '8px',
                          border: 'none',
                          background: 'transparent',
                          color: 'var(--text-secondary)',
                          cursor: 'pointer',
                          width: '100%',
                          transition: 'all 0.15s ease',
                        }}
                        title={viewLayout === 'quadrant' ? '当前：四象限 (点击切换日程表)' : '当前：日程表 (点击切换四象限)'}
                      >
                        {viewLayout === 'quadrant' ? <LayoutGrid size={18} strokeWidth={1.5} /> : <Calendar size={18} strokeWidth={1.5} />}
                      </button>
                    )}
                  </div>
                </div>

                {/* 2. Left Column: 待办收件箱 (Inbox / Backlog) */}
                {showInbox && (
                  <div
                    className="inbox-column"
                    onDragOver={handleDragOver}
                    onDrop={(e) => {
                      e.preventDefault();
                      const taskId = e.dataTransfer.getData('taskId');
                      const taskToMove = tasks.find((t) => t.id === taskId);
                      if (!taskToMove) return;
                      setTasks(prev => prev.map(t => {
                        if (t.id === taskId) {
                          const updated = { ...t, date: '' };
                          delete updated.startTime;
                          delete updated.endTime;
                          return updated;
                        }
                        return t;
                      }));
                    }}
                    style={{
                      width: '280px',
                      flexShrink: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      background: 'var(--card-bg)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '12px',
                      padding: '14px 12px',
                      boxSizing: 'border-box',
                      overflow: 'hidden',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexShrink: 0 }}>
                      <h3 style={{ margin: 0, fontSize: '13px', fontWeight: 800, color: 'var(--text-color)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Inbox size={14} /> 待办收件箱
                      </h3>
                      <span style={{ fontSize: '10px', background: 'var(--hover-bg)', color: 'var(--text-secondary)', padding: '2px 6px', borderRadius: '10px', fontWeight: 700 }}>
                        {tasks.filter(t => !t.date).length}
                      </span>
                    </div>

                    {/* Input form */}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const val = newInboxTaskTitle.trim();
                        if (!val) return;
                        const newTask: Task = {
                          id: Date.now().toString(),
                          title: val,
                          icon: '📝',
                          quadrant: 'important-not-urgent',
                          completed: false,
                          date: '',
                        };
                        setTasks([...tasks, newTask]);
                        setNewInboxTaskTitle('');
                      }}
                      style={{ display: 'flex', gap: '6px', marginBottom: '12px', flexShrink: 0 }}
                    >
                      <input
                        type="text"
                        placeholder="乍现的灵感？突然的计划？敲回车收集..."
                        value={newInboxTaskTitle}
                        onChange={(e) => setNewInboxTaskTitle(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '6px 10px',
                          borderRadius: '8px',
                          border: '1.5px solid var(--border-color)',
                          background: 'var(--input-bg)',
                          color: 'var(--text-color)',
                          fontSize: '11px',
                          outline: 'none',
                          boxSizing: 'border-box',
                        }}
                      />
                    </form>

                    {/* Inbox list */}
                    <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {tasks.filter(t => !t.date).length === 0 ? (
                        <div style={{ padding: '40px 10px', textAlign: 'center', fontSize: '11px', color: 'var(--text-secondary)', opacity: 0.6, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                          <span>📭 收件箱空空如也</span>
                          <span style={{ fontSize: '10px' }}>可以输入任务，或将今日计划拖拽回这里归档</span>
                        </div>
                      ) : (
                        tasks.filter(t => !t.date).map((task, index) => {
                          const isDarkTheme = theme === 'dark';
                          const bgGrey = isDarkTheme ? '#1e293b' : '#f1f5f9';
                          const borderGrey = isDarkTheme ? '#475569' : '#94a3b8';
                          const textGrey = isDarkTheme ? '#cbd5e1' : '#475569';

                          return (
                            <div
                              key={task.id}
                              className="inbox-task-item"
                              draggable
                              onDragStart={(e) => handleDragStart(e, task, index)}
                              title="拖拽到右侧日程安排规划该计划"
                              style={{
                                padding: '8px 10px',
                                borderRadius: '8px',
                                border: `1px solid ${borderGrey}`,
                                borderLeft: `4px solid ${borderGrey}`,
                                background: bgGrey,
                                color: textGrey,
                                cursor: 'grab',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                                boxSizing: 'border-box',
                              }}
                            >
                              <span style={{ fontSize: '11.5px', color: 'inherit', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: task.completed ? 'line-through' : 'none', opacity: task.completed ? 0.6 : 1 }}>
                                <TaskIcon icon={task.icon} size={12} style={{ marginRight: '4px' }} />
                                {task.title}
                              </span>
                              <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                                <button
                                  onClick={() => copyTask(task)}
                                  className="task-action-btn"
                                  style={{ '--task-action-color': borderGrey } as React.CSSProperties}
                                  title="复制"
                                >
                                  <Copy size={12} strokeWidth={1.5} />
                                </button>
                                <button
                                  onClick={() => openEditModal(task)}
                                  className="task-action-btn"
                                  style={{ '--task-action-color': borderGrey } as React.CSSProperties}
                                  title="编辑"
                                >
                                  <Pencil size={12} strokeWidth={1.5} />
                                </button>
                                <button
                                  onClick={() => deleteTask(task)}
                                  className="task-action-btn danger"
                                  title="删除"
                                >
                                  <Trash2 size={12} strokeWidth={1.5} />
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {/* 2. Right Column: 今日日程工作区 */}
                <div className="planner-main-column" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
                  {viewLayout === 'quadrant' ? (
                    <div className="quadrant-grid">
                      {renderQuadrant('紧急不重要', 'urgent-not-important', QUADRANT_COLORS['urgent-not-important'], <SvgIcon src={qAirplaneIcon} size={15} />)}
                      {renderQuadrant('重要且紧急', 'urgent-important', QUADRANT_COLORS['urgent-important'], <SvgIcon src={qFireIcon} size={15} />)}
                      {renderQuadrant('重要不紧急', 'important-not-urgent', QUADRANT_COLORS['important-not-urgent'], <SvgIcon src={qBookIcon} size={15} />)}
                      {renderQuadrant('不重要不紧急', 'not-important-not-urgent', QUADRANT_COLORS['not-important-not-urgent'], <SvgIcon src={qCoffeeIcon} size={15} />)}
                    </div>
                  ) : (
                    <div className="timetable-container" ref={timetableContainerRef}>
                      {/* Wrapper gives a positioned context outside the scroll — so the toggle button isn't clipped */}
                      <div style={{ position: 'relative', flex: timetableSplitRatio, display: 'flex', height: '100%', minHeight: 0 }}>
                        {/* Absolute toggle — outside timetable-timeline so overflow-y:auto doesn't clip it */}
                        <div style={{ position: 'absolute', top: '8px', right: '8px', zIndex: 10 }}>
                          <div style={{ display: 'flex', flexDirection: 'column', flexWrap: 'nowrap', background: 'var(--hover-bg)', padding: '3px', borderRadius: '10px', border: '1px solid var(--border-color)', alignItems: 'stretch', minWidth: '44px', boxSizing: 'border-box', overflow: 'hidden' }}>
                            {(['partial', 'full'] as const).map((mode) => (
                              <button
                                key={mode}
                                onClick={() => setTimetableViewMode(mode)}
                                style={{
                                  padding: '8px 6px',
                                  border: 'none',
                                  background: timetableViewMode === mode ? 'var(--card-bg)' : 'transparent',
                                  color: timetableViewMode === mode ? 'var(--primary-color)' : 'var(--text-secondary)',
                                  borderRadius: '8px',
                                  fontSize: '11px',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  boxShadow: timetableViewMode === mode ? '0 2px 8px var(--shadow-color)' : 'none',
                                  transition: 'all 0.2s',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {mode === 'partial' ? '局部' : '全部'}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className={`timetable-timeline${timetableViewMode === 'full' ? ' timetable-full-view' : ''}`} style={{ flex: 1 }} ref={timetableTimelineRef}>
                  {/* Left Column: Timeline Axis (Hourly slots from 00:00 to 24:00 - Adaptive even hours only) */}
                  <div className="timeline-hours-axis">
                    {Array.from({ length: 13 }).map((_, idx) => {
                      const hour = idx * 2; // Even hours: 0, 2, 4, ... 24
                      const hourStr = `${hour < 10 ? '0' : ''}${hour}:00`;
                      return (
                        <div key={hourStr} className="hour-axis-slot">
                          <span className="hour-axis-time">{hourStr}</span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Right Column: Cards container mapped physically to their slots */}
                  <div
                    className="timeline-cards-wrapper"
                    onDragOver={handleDragOver}
                    onDrop={(e) => {
                      e.preventDefault();
                      const taskId = e.dataTransfer.getData('taskId');
                      const taskToMove = tasks.find((t) => t.id === taskId);
                      if (!taskToMove) return;

                      const rect = e.currentTarget.getBoundingClientRect();
                      const offsetY = e.clientY - rect.top;
                      const ratio = Math.max(0, Math.min(1, offsetY / rect.height));
                      const decimalHour = ratio * 24; // 24 hours total

                      // Round to nearest 15-minute slot (0.25 of an hour)
                      const totalQuarters = Math.round(decimalHour * 4);
                      const startHour = Math.floor(totalQuarters / 4);
                      const startMin = (totalQuarters % 4) * 15;

                      // If dragging a card that ALREADY has a duration, we should preserve its existing duration!
                      let duration = 1.0; // Default 1 hour
                      if (taskToMove.startTime && taskToMove.endTime) {
                        const [sh, sm] = taskToMove.startTime.split(':').map(Number);
                        const [eh, em] = taskToMove.endTime.split(':').map(Number);
                        duration = (eh + em / 60) - (sh + sm / 60);
                      }

                      // Convert duration back to hours and minutes
                      const endDecimal = decimalHour + duration;
                      const endQuarters = Math.round(endDecimal * 4);
                      const endHour = Math.min(24, Math.floor(endQuarters / 4));
                      const endMin = (endQuarters % 4) * 15;

                      const pad = (num: number) => `${num < 10 ? '0' : ''}${num}`;
                      const startStr = `${pad(startHour)}:${pad(startMin)}`;
                      const endStr = `${pad(endHour)}:${pad(endMin)}`;

                      let targetDateStr = format(selectedDate, 'yyyy-MM-dd');
                      setTasks(prev => prev.map(t => {
                        if (t.id === taskId || (taskId.startsWith('virtual-') && t.id === taskToMove.parentId)) {
                          // Handle regular and virtual task materialization
                          return {
                            ...t,
                            date: targetDateStr,
                            startTime: startStr,
                            endTime: endStr
                          };
                        }
                        return t;
                      }));
                    }}
                  >
                    {/* Background slots rows (24 faint lines) */}
                    <div className="timeline-grid-rows">
                      {Array.from({ length: 24 }).map((_, idx) => (
                        <div key={idx} className="timeline-grid-row" />
                      ))}
                    </div>

                    {/* Active/Completed Task Cards with Collision Columns Side-by-Side Splitting */}
                    <div className="timeline-cards">
                      {(() => {
                        const dayTasks = getDisplayTasks(selectedDate).filter(t => t.startTime && t.endTime);

                        // 1. Group tasks that overlap vertically
                        const overlapGroups: Task[][] = [];

                        dayTasks.forEach(task => {
                          const [sh, sm] = (task.startTime || "08:00").split(':').map(Number);
                          const [eh, em] = (task.endTime || "09:00").split(':').map(Number);
                          const startDecimal = sh + sm / 60;
                          const endDecimal = eh + em / 60;

                          // Find if this task overlaps with any existing group
                          let addedToGroup = false;
                          for (let group of overlapGroups) {
                            const overlapsWithGroup = group.some(other => {
                              const [osh, osm] = (other.startTime || "08:00").split(':').map(Number);
                              const [oeh, oem] = (other.endTime || "09:00").split(':').map(Number);
                              const oStart = osh + osm / 60;
                              const oEnd = oeh + oem / 60;
                              return startDecimal < oEnd && endDecimal > oStart;
                            });

                            if (overlapsWithGroup) {
                              group.push(task);
                              addedToGroup = true;
                              break;
                            }
                          }

                          if (!addedToGroup) {
                            overlapGroups.push([task]);
                          }
                        });

                        // 2. Render each group with side-by-side positioning
                        return overlapGroups.flatMap(group => {
                          // Sort group by start time to keep them left-to-right nicely
                          group.sort((a, b) => {
                            const [ah, am] = (a.startTime || "08:00").split(':').map(Number);
                            const [bh, bm] = (b.startTime || "08:00").split(':').map(Number);
                            return (ah + am / 60) - (bh + bm / 60);
                          });

                          const totalCols = group.length;

                          return group.map((task, colIdx) => {
                            const [sh, sm] = (task.startTime || "08:00").split(':').map(Number);
                            const [eh, em] = (task.endTime || "09:00").split(':').map(Number);

                            // Convert times to decimal hours
                            const startDecimal = sh + sm / 60;
                            const endDecimal = eh + em / 60;

                            // Calculate offsets in percent relative to the 00:00 - 24:00 timeline (24 hours total)
                            const topPercent = (startDecimal / 24) * 100;
                            const heightPercent = ((endDecimal - startDecimal) / 24) * 100;

                            const qColors = QUADRANT_COLORS;

                            const subTasks = task.subTasks || [];
                            const completedSubs = subTasks.filter(s => s.completed).length;
                            const totalSubs = subTasks.length;
                            const isCardExpanded = expandedTaskIds.has(task.id);

                            // Dynamic horizontal division based on collision
                            const widthPercent = 100 / totalCols;
                            const leftPercent = colIdx * widthPercent;

                            return (
                              <div
                                key={task.id}
                                className={`timetable-card-item ${task.quadrant} ${task.completed ? 'completed' : ''}`}
                                draggable
                                onDragStart={(e) => {
                                  handleDragStart(e, task, 0);
                                }}
                                style={{
                                  top: `${Math.max(0, topPercent)}%`,
                                  height: isCardExpanded ? 'auto' : `${Math.max(3.5, heightPercent)}%`,
                                  minHeight: isCardExpanded ? `${Math.max(3.5, heightPercent)}%` : undefined,
                                  width: `calc(${widthPercent}% - 8px)`,
                                  left: `calc(${leftPercent}% + 4px)`,
                                  '--q-color': qColors[task.quadrant],
                                  borderLeftColor: qColors[task.quadrant],
                                  zIndex: isCardExpanded ? 50 : 2
                                } as React.CSSProperties}
                              >
                                {/* Top Resize Handle */}
                                <div
                                  className="timetable-resize-handle top"
                                  onMouseDown={(e) => {
                                    e.stopPropagation();
                                    e.preventDefault();
                                    const startY = e.clientY;
                                    const initialStart = startDecimal;

                                    // Query the actual timeline cards container height to scale dragging pixels exactly to hours
                                    const timelineCardsEl = e.currentTarget.parentElement?.parentElement;
                                    const containerHeight = timelineCardsEl?.clientHeight || 500;

                                    const handleMouseMove = (moveEvent: MouseEvent) => {
                                      const deltaY = moveEvent.clientY - startY;
                                      const deltaHours = (deltaY / containerHeight) * 24;

                                      let newStart = Math.max(0, Math.min(endDecimal - 0.25, initialStart + deltaHours));
                                      // Snap to 15 mins (0.25 step)
                                      newStart = Math.round(newStart * 4) / 4;

                                      const h = Math.floor(newStart);
                                      const m = Math.round((newStart % 1) * 60);
                                      const pad = (num: number) => `${num < 10 ? '0' : ''}${num}`;
                                      const newStartStr = `${pad(h)}:${pad(m)}`;

                                      setTasks(prev => prev.map(t => t.id === task.id ? { ...t, startTime: newStartStr } : t));
                                    };

                                    const handleMouseUp = () => {
                                      window.removeEventListener('mousemove', handleMouseMove);
                                      window.removeEventListener('mouseup', handleMouseUp);
                                    };

                                    window.addEventListener('mousemove', handleMouseMove);
                                    window.addEventListener('mouseup', handleMouseUp);
                                  }}
                                />

                                <span className="checkbox-container timetable-card-checkbox" onClick={(e) => { e.stopPropagation(); toggleTask(task); }} style={{ marginRight: '16px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
                                  {task.completed
                                    ? <SvgIcon src={checkmarkCircle03Icon} size={18} style={{ color: qColors[task.quadrant] }} />
                                    : <span style={{ width: 16, height: 16, borderRadius: '50%', border: `2px solid ${qColors[task.quadrant]}`, display: 'inline-block' }} />
                                  }
                                </span>

                                <div className="timetable-card-inner" onClick={() => openEditModal(task)} title="点击编辑计划" style={{ flex: 1, minWidth: 0, flexDirection: 'column', alignItems: 'flex-start', gap: '3px', overflow: 'visible' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%', minWidth: 0 }}>
                                    <span className="timetable-card-time">{task.startTime} - {task.endTime}</span>
                                    <div className="timetable-card-title" style={{ flex: 1, minWidth: 0 }}>
                                      <TaskIcon icon={task.icon} size={12} color={qColors[task.quadrant]} style={{ marginRight: '4px' }} />
                                      {task.title}
                                      {task.repeat && <span className="repeat-badge" style={{ marginLeft: 4, verticalAlign: 'middle' }}><Repeat size={9} /></span>}
                                      {task.tags?.map(tag => <span key={tag} className="task-tag planner-card-tag" style={{ marginLeft: 4, verticalAlign: 'middle' }}>{tag}</span>)}
                                      {task.linkedGoal && (() => {
                                        const label = liveGoalLabel(task.linkedGoal);
                                        return (
                                          <span
                                            className="task-goal-badge"
                                            title={`关联: ${label}`}
                                            style={{ marginLeft: 4, verticalAlign: 'middle', ...goalBadgeStyle(task.linkedGoal) }}
                                          >
                                            <SvgIcon src={goalIcon} size={9} style={{ marginRight: 2 }} />
                                            {label.length > 10 ? label.slice(0, 10) + '…' : label}
                                          </span>
                                        );
                                      })()}
                                    </div>
                                  </div>
                                  {totalSubs > 0 && (
                                    <div style={{ display: 'flex', alignItems: 'center', marginTop: '4px', width: '100%' }}>
                                      <span
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setExpandedTaskIds(prev => {
                                            const next = new Set(prev);
                                            if (next.has(task.id)) next.delete(task.id); else next.add(task.id);
                                            return next;
                                          });
                                        }}
                                        style={{ display: 'inline-flex', alignItems: 'center', gap: '2px', fontSize: '9px', fontWeight: 700, background: completedSubs === totalSubs ? 'rgba(148,163,184,0.18)' : hexToRgba(qColors[task.quadrant], 18), color: completedSubs === totalSubs ? '#94a3b8' : qColors[task.quadrant], padding: '1px 5px', borderRadius: '6px', cursor: 'pointer', userSelect: 'none', flexShrink: 0, whiteSpace: 'nowrap' }}
                                        title="查看子计划列表"
                                      >
                                        <span>{completedSubs}/{totalSubs} 子计划</span>
                                        <SvgIcon src={arrowDownIcon} size={7} style={{ transform: isCardExpanded ? 'none' : 'rotate(-90deg)', transition: 'transform 0.2s' }} />
                                      </span>
                                    </div>
                                  )}
                                  {/* Subtasks shown INSIDE the mother card's box when expanded */}
                                  {isCardExpanded && totalSubs > 0 && (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', width: '100%', marginTop: '2px', paddingTop: '4px', borderTop: '1px dashed var(--border-color)' }}>
                                      {subTasks.map(st => (
                                        <div
                                          key={st.id}
                                          onClick={(e) => { e.stopPropagation(); toggleSubTask(task.id, st.id); }}
                                          style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', padding: '2px 4px', borderRadius: '4px' }}
                                          onMouseEnter={e => (e.currentTarget.style.background = 'var(--hover-bg)')}
                                          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                                        >
                                          <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                            {st.completed
                                              ? <SvgIcon src={checkmarkCircle03Icon} size={11} style={{ color: qColors[task.quadrant] }} />
                                              : <span style={{ width: 9, height: 9, borderRadius: '50%', border: `1.5px solid ${qColors[task.quadrant]}`, display: 'inline-block' }} />
                                            }
                                          </span>
                                          <span style={{ fontSize: '10.5px', color: st.completed ? 'var(--text-color)' : qColors[task.quadrant], textDecoration: st.completed ? 'line-through' : 'none', opacity: st.completed ? 0.6 : 1, wordBreak: 'break-word' }}>
                                            {st.title}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>

                                <div className="task-action-float" style={{ zIndex: 60, '--task-action-color': qColors[task.quadrant] } as React.CSSProperties} onClick={(e) => e.stopPropagation()}>
                                  <button
                                    onClick={() => copyTask(task)}
                                    className="task-action-btn"
                                    style={{ cursor: 'pointer', fontSize: '11px', padding: '2px 4px' }}
                                    title="复制计划"
                                  >
                                    <Copy size={12} strokeWidth={1.5} />
                                  </button>
                                  <button
                                    onClick={() => openEditModal(task)}
                                    className="task-action-btn"
                                    style={{ cursor: 'pointer', fontSize: '11px', padding: '2px 4px' }}
                                    title="编辑计划"
                                  >
                                    <Pencil size={12} strokeWidth={1.5} />
                                  </button>
                                  <button
                                    onClick={() => deleteTask(task)}
                                    className="task-action-btn danger"
                                    style={{ cursor: 'pointer', fontSize: '11px', padding: '2px 4px' }}
                                    title="删除计划"
                                  >
                                    <Trash2 size={12} strokeWidth={1.5} />
                                  </button>
                                </div>

                                {/* Bottom Resize Handle */}
                                <div
                                  className="timetable-resize-handle bottom"
                                  onMouseDown={(e) => {
                                    e.stopPropagation();
                                    e.preventDefault();
                                    const startY = e.clientY;
                                    const initialEnd = endDecimal;

                                    // Query the actual timeline cards container height to scale dragging pixels exactly to hours
                                    const timelineCardsEl = e.currentTarget.parentElement?.parentElement;
                                    const containerHeight = timelineCardsEl?.clientHeight || 500;

                                    const handleMouseMove = (moveEvent: MouseEvent) => {
                                      const deltaY = moveEvent.clientY - startY;
                                      const deltaHours = (deltaY / containerHeight) * 24;

                                      let newEnd = Math.max(startDecimal + 0.25, Math.min(24, initialEnd + deltaHours));
                                      // Snap to 15 mins (0.25 step)
                                      newEnd = Math.round(newEnd * 4) / 4;

                                      const h = Math.floor(newEnd);
                                      const m = Math.round((newEnd % 1) * 60);
                                      const pad = (num: number) => `${num < 10 ? '0' : ''}${num}`;
                                      const newEndStr = `${pad(h)}:${pad(m)}`;

                                      setTasks(prev => prev.map(t => t.id === task.id ? { ...t, endTime: newEndStr } : t));
                                    };

                                    const handleMouseUp = () => {
                                      window.removeEventListener('mousemove', handleMouseMove);
                                      window.removeEventListener('mouseup', handleMouseUp);
                                    };

                                    window.addEventListener('mousemove', handleMouseMove);
                                    window.addEventListener('mouseup', handleMouseUp);
                                  }}
                                />

                                {/* Expanded Subtasks are now shown inside the card above (unified box) */}
                              </div>
                            );
                          });
                        });
                      })()}
                      {format(selectedDate, 'yyyy-MM-dd') === format(new Date(), 'yyyy-MM-dd') && (() => {
                        const _now = new Date();
                        const _cur = _now.getHours() + _now.getMinutes() / 60;
                        return <div className="timetable-now-line" style={{ top: `${(_cur / 24) * 100}%` }} />;
                      })()}
                    </div>
                  </div>
                </div>
                </div>

                {/* Draggable divider to resize timeline vs unscheduled aside */}
                <div
                  className="timetable-split-divider"
                  onMouseDown={(e) => { e.preventDefault(); setTimetableSplitDragging(true); }}
                  title="拖拽调整宽度"
                />
                {/* Side block for tasks with "No specific time / All Day" */}
                <div
                  className="timetable-all-day-aside"
                  style={{ flex: 1 - timetableSplitRatio }}
                  onDragOver={handleDragOver}
                  onDrop={(e) => {
                    e.preventDefault();
                    const taskId = e.dataTransfer.getData('taskId');
                    const taskToMove = tasks.find((t) => t.id === taskId);
                    if (!taskToMove) return;

                    // Dragging a scheduled task back into the unscheduled aside just clears its time
                    const draggedIsAside = !taskToMove.startTime && !taskToMove.endTime;
                    if (!draggedIsAside) {
                      setTasks(prev => prev.map(t => {
                        if (t.id === taskId || (taskId.startsWith('virtual-') && t.id === taskToMove.parentId)) {
                          const updated = { ...t };
                          delete updated.startTime;
                          delete updated.endTime;
                          return updated;
                        }
                        return t;
                      }));
                      return;
                    }

                    // Aside -> aside reorder dropped on empty space: send to top or bottom by drop position
                    const listEl = (e.currentTarget as HTMLElement).querySelector('.timetable-aside-list') as HTMLElement | null;
                    const dateStr = format(selectedDate, 'yyyy-MM-dd');
                    let toTop = true;
                    if (listEl) {
                      const r = listEl.getBoundingClientRect();
                      toTop = e.clientY <= r.top + r.height / 2;
                    }
                    setTasks(prev => {
                      const arr = [...prev];
                      const from = arr.findIndex(t => t.id === taskId);
                      if (from === -1) return prev;
                      const moved = { ...arr[from] };
                      arr.splice(from, 1);
                      const isVisibleAside = (t: Task) => t.date === dateStr && (!t.startTime || !t.endTime);
                      if (toTop) {
                        const firstAside = arr.findIndex(isVisibleAside);
                        arr.splice(firstAside === -1 ? arr.length : firstAside, 0, { ...moved, date: dateStr });
                      } else {
                        let lastAside = -1;
                        arr.forEach((t, i) => { if (isVisibleAside(t)) lastAside = i; });
                        arr.splice(lastAside === -1 ? arr.length : lastAside + 1, 0, { ...moved, date: dateStr });
                      }
                      return arr;
                    });
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1.5px solid var(--border-color)', paddingBottom: '10px', marginBottom: '12px' }}>
                    <h4 className="timetable-aside-title" style={{ margin: 0, borderBottom: 'none', paddingBottom: 0, marginBottom: 0, display: 'flex', alignItems: 'center', gap: '5px' }}><SvgIcon src={timelineListIcon} size={13} />待分配时段</h4>
                    <button
                      className="add-btn"
                      onClick={() => openAddModal('urgent-important')}
                      style={{ padding: '4px 10px', fontSize: '11px', fontWeight: 'bold' }}
                    >
                      + 新增
                    </button>
                  </div>
                  <div className="timetable-aside-list">
                    {[...getDisplayTasks(selectedDate)
                      .filter(t => !t.startTime || !t.endTime)]
                      .sort((a, b) => {
                        if (a.completed === b.completed) return 0;
                        return a.completed ? 1 : -1;
                      })
                      .map((task, index) => {
                        const qColors = QUADRANT_COLORS;
                        const subTasks = task.subTasks || [];
                        const completedSubs = subTasks.filter(s => s.completed).length;
                        const totalSubs = subTasks.length;
                        const isExpanded = expandedTaskIds.has(task.id);

                        return (
                          <div
                            key={task.id}
                            data-task-id={task.id}
                            className={`timetable-aside-item ${task.quadrant} ${task.completed ? 'completed' : ''} ${dragOverTaskId === task.id && !task.completed ? 'drag-target' : ''} ${(draggingTaskId === task.id || movedHighlightTaskId === task.id) ? 'drag-source-highlight' : ''}`}
                            draggable
                            onDragStart={(e) => handleDragStart(e, task, index)}
                            onDragEnd={() => { setDraggingTaskId(null); setIsDragging(false); isDraggingRef.current = false; stopEdgeScroll(); setDragOverTaskId(null); setDragOverDate(null); }}
                            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (!task.completed) setDragOverTaskId(task.id); }}
                            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOverTaskId(null); }}
                            onDrop={(e) => { e.stopPropagation(); setDragOverTaskId(null); stopEdgeScroll(); handleAsideItemDrop(e, task.id); }}
                            onClick={() => openEditModal(task)}
                            title="点击编辑计划（拖拽可调整顺序）"
                            style={{ ...{ '--q-color': qColors[task.quadrant] } as React.CSSProperties, position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'stretch', padding: '8px 10px' }}
                          >
                            {/* Main row */}
                            <div style={{ display: 'flex', alignItems: 'center', width: '100%' }}>
                              <span className="checkbox-container" onClick={(e) => { e.stopPropagation(); toggleTask(task); }} style={{ marginRight: '8px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
                                {task.completed
                                  ? <SvgIcon src={checkmarkCircle03Icon} size={18} style={{ color: qColors[task.quadrant] }} />
                                  : <span style={{ width: 16, height: 16, borderRadius: '50%', border: `2px solid ${qColors[task.quadrant]}`, display: 'inline-block' }} />
                                }
                              </span>

                              <span className="timetable-aside-text" style={{ flex: 1, minWidth: 0, display: 'block' }}>
                                <TaskIcon icon={task.icon} size={12} color={qColors[task.quadrant]} style={{ marginRight: '4px', verticalAlign: 'middle' }} />
                                <span style={{ fontWeight: 400, wordBreak: 'break-word' }}>
                                  {task.title}
                                  {task.repeat && <span className="repeat-badge" style={{ marginLeft: 4, verticalAlign: 'middle' }}><Repeat size={9} /></span>}
                                  {task.startTime && task.endTime && (
                                    <span className="task-time-tag" style={{ marginLeft: 4, verticalAlign: 'middle' }}>
                                      <Clock size={10} style={{ marginRight: 2 }} />{task.startTime}-{task.endTime}
                                    </span>
                                  )}
                                  {task.tags?.map(tag => <span key={tag} className="task-tag planner-card-tag" style={{ marginLeft: 4, verticalAlign: 'middle' }}>{tag}</span>)}
                                  {task.linkedGoal && (() => {
                                    const label = liveGoalLabel(task.linkedGoal);
                                    return (
                                      <span
                                        className="task-goal-badge"
                                        title={`关联: ${label}`}
                                        style={{ marginLeft: 4, verticalAlign: 'middle', ...goalBadgeStyle(task.linkedGoal) }}
                                      >
                                        <SvgIcon src={goalIcon} size={9} style={{ marginRight: 2 }} />
                                        {label.length > 10 ? label.slice(0, 10) + '…' : label}
                                      </span>
                                    );
                                  })()}
                                </span>
                              </span>

                              <div className="task-action-float" style={{ zIndex: 60, '--task-action-color': qColors[task.quadrant] } as React.CSSProperties} onClick={(e) => e.stopPropagation()}>
                                <button
                                  onClick={() => copyTask(task)}
                                  className="task-action-btn"
                                  style={{ cursor: 'pointer', fontSize: '11px', padding: '2px 4px' }}
                                  title="复制计划"
                                >
                                  <Copy size={12} strokeWidth={1.5} />
                                </button>
                                <button
                                  onClick={() => openEditModal(task)}
                                  className="task-action-btn"
                                  style={{ cursor: 'pointer', fontSize: '11px', padding: '2px 4px' }}
                                  title="编辑计划"
                                >
                                  <Pencil size={12} strokeWidth={1.5} />
                                </button>
                                <button
                                  onClick={() => deleteTask(task)}
                                  className="task-action-btn danger"
                                  style={{ cursor: 'pointer', fontSize: '11px', padding: '2px 4px' }}
                                  title="删除计划"
                                >
                                  <Trash2 size={12} strokeWidth={1.5} />
                                </button>
                              </div>
                            </div>

                            {/* Subtasks Progress Pill — 放在计划第二行 */}
                            {totalSubs > 0 && (
                              <div style={{ display: 'flex', alignItems: 'center', marginTop: '6px', width: '100%' }}>
                                <span
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setExpandedTaskIds(prev => {
                                      const next = new Set(prev);
                                      if (next.has(task.id)) next.delete(task.id); else next.add(task.id);
                                      return next;
                                    });
                                  }}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '2px',
                                    fontSize: '9px',
                                    fontWeight: 700,
                                    background: completedSubs === totalSubs
                                      ? 'rgba(148, 163, 184, 0.18)'
                                      : hexToRgba(qColors[task.quadrant], 18),
                                    color: completedSubs === totalSubs
                                      ? '#94a3b8'
                                      : qColors[task.quadrant],
                                    padding: '1px 5px',
                                    borderRadius: '6px',
                                    cursor: 'pointer',
                                    userSelect: 'none',
                                    flexShrink: 0,
                                    whiteSpace: 'nowrap',
                                  }}
                                  title="查看子计划列表"
                                >
                                  <span>{completedSubs}/{totalSubs} 子计划</span>
                                  <SvgIcon
                                    src={arrowDownIcon}
                                    size={7}
                                    style={{
                                      transform: isExpanded ? 'none' : 'rotate(-90deg)',
                                      transition: 'transform 0.2s',
                                    }}
                                  />
                                </span>
                              </div>
                            )}

                            {/* Expanded Subtasks */}
                            {isExpanded && totalSubs > 0 && (
                              <div style={{ marginTop: '6px', borderTop: '1px dashed var(--border-color)', paddingTop: '6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                {subTasks.map(st => (
                                  <div
                                    key={st.id}
                                    onClick={(e) => { e.stopPropagation(); toggleSubTask(task.id, st.id); }}
                                    style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', padding: '2px 4px', borderRadius: '4px' }}
                                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--hover-bg)')}
                                    onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                                  >
                                    <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                      {st.completed
                                        ? <SvgIcon src={checkmarkCircle03Icon} size={11} style={{ color: qColors[task.quadrant] }} />
                                        : <span style={{ width: 9, height: 9, borderRadius: '50%', border: `1.5px solid ${qColors[task.quadrant]}`, display: 'inline-block' }} />
                                      }
                                    </span>
                                    <span style={{ fontSize: '10.5px', color: st.completed ? 'var(--text-color)' : qColors[task.quadrant], textDecoration: st.completed ? 'line-through' : 'none', opacity: st.completed ? 0.6 : 1, overflow: 'visible', whiteSpace: 'normal', wordBreak: 'break-word' }}>
                                      {st.title}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    {getDisplayTasks(selectedDate).filter(t => !t.startTime || !t.endTime).length === 0 && (
                      <div className="empty-aside-text">今日任务均已分配时段</div>
                    )}
                  </div>
                </div>
              </div>
                  )}
                </div>
              </div>
            )}
          </>
        ) : activeTab === 'grand' ? (
          <GrandPlanView tasks={tasks} onNavigate={(date) => {
            const d = parseISO(date);
            setActiveTab('daily');
            setSelectedDate(d);
            setWeekStartDate(startOfWeek(d, { weekStartsOn: 1 }));
          }} isDark={theme === 'dark'} />
        ) : activeTab === 'nav' ? (
          <NavigationView />
        ) : (
          <AICompanionPetView />
        )}
      </div>

      {isModalOpen && (
        <div className="modal-overlay task-plan-modal-overlay" onClick={closeModal}>
          <div className="modal-content task-plan-modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="task-plan-modal-title"><SvgIcon src={calendar02Icon} size={16} />{editingTaskId ? '编辑计划' : '添加新计划'}</h3>
            <form onSubmit={handleSaveTask}>
              {/* Form body wrapped in a scrollable container to prevent off-screen clipping */}
              <div className="modal-form-body" ref={modalFormBodyRef}>
                <div className="form-group">
                  <label>任务图标</label>
                  <div className="task-plan-upload-container" style={{ marginBottom: '10px' }}>
                    <input
                      type="text"
                      value={isEmojiIcon(currentIcon) ? currentIcon : '📝'}
                      onChange={(e) => {
                        const val = e.target.value.trim();
                        setCurrentIcon(val ? val.slice(0, 2) : '📝');
                      }}
                      maxLength={4}
                      className="task-plan-emoji-input"
                      title="当前图标，可直接输入 Emoji 自定义"
                    />
                    <span className="task-plan-or-text">或选择预设图标</span>
                  </div>
                  <div className="task-plan-icon-grid">
                    {PRESET_ICONS.map((icon) => (
                      <button
                        key={icon}
                        type="button"
                        onClick={() => setCurrentIcon(icon)}
                        className={`task-plan-icon-btn ${currentIcon === icon ? 'is-selected' : ''}`}
                      >
                        {icon}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="form-group">
                  <label>计划种类</label>
                  {renderDropdownField(
                    'type',
                    activeQuadrant || 'urgent-important',
                    value => setActiveQuadrant(value as Task['quadrant']),
                    (Object.entries(QUADRANT_LABELS) as Array<[Task['quadrant'], string]>).map(([key, label]) => ({
                      value: key,
                      label: (
                        <span className="pretty-dropdown-label">
                          <SvgIcon src={DEFAULT_QUADRANT_ICONS[key]} size={15} style={{ color: QUADRANT_COLORS[key], flexShrink: 0 }} />
                          <span>{label}</span>
                        </span>
                      ),
                    })),
                  )}
                </div>

                <div className="form-group">
                  <label>计划内容</label>
                  <input
                    type="text"
                    autoFocus
                    value={currentTask}
                    onChange={(e) => setCurrentTask(e.target.value)}
                    placeholder="请输入计划内容..."
                  />
                </div>

                <div className="form-group">
                  <label>子计划 / 子任务（可选）</label>
                  <div className="modal-inline-row">
                    <input
                      type="text"
                      value={newSubTaskInput}
                      onChange={e => setNewSubTaskInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const val = newSubTaskInput.trim();
                          if (val) {
                            const newSub: SubTask = {
                              id: Date.now().toString(),
                              title: val,
                              completed: false
                            };
                            setModalSubTasks([...modalSubTasks, newSub]);
                            setNewSubTaskInput('');
                          }
                        }
                      }}
                      placeholder="添加子计划/子任务，按回车添加..."
                      style={{ flex: 1, fontSize: '12px' }}
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        const val = newSubTaskInput.trim();
                        if (val) {
                          const newSub: SubTask = {
                            id: Date.now().toString(),
                            title: val,
                            completed: false
                          };
                          setModalSubTasks([...modalSubTasks, newSub]);
                          setNewSubTaskInput('');
                        }
                      }}
                      className="modal-small-primary-btn"
                      disabled={!newSubTaskInput.trim()}
                    >
                      + 添加
                    </button>
                  </div>

                  {modalSubTasks.length > 0 && (
                    <div className="modal-subtask-list">
                      {modalSubTasks.map(st => {
                        const subtaskColor = activeQuadrant ? QUADRANT_COLORS[activeQuadrant] : QUADRANT_COLORS['urgent-not-important'];
                        const isEditing = editingSubTaskId === st.id;
                        return (
                          <div key={st.id} className="modal-subtask-item">
                            <span
                              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}
                              onClick={() => {
                                setModalSubTasks(modalSubTasks.map(sub => sub.id === st.id ? { ...sub, completed: !sub.completed } : sub));
                              }}
                            >
                              {st.completed
                                ? <SvgIcon src={checkmarkCircle03Icon} size={14} style={{ color: subtaskColor }} />
                                : <span style={{ width: 12, height: 12, borderRadius: '50%', border: `1.5px solid ${subtaskColor}`, display: 'inline-block' }} />
                              }
                            </span>

                            {isEditing ? (
                              <input
                                className="modal-subtask-edit-input"
                                autoFocus
                                value={editingSubTaskDraft}
                                onChange={(e) => setEditingSubTaskDraft(e.target.value)}
                                onBlur={() => {
                                  const next = editingSubTaskDraft.trim();
                                  if (next) {
                                    setModalSubTasks(modalSubTasks.map(sub => sub.id === st.id ? { ...sub, title: next } : sub));
                                  }
                                  setEditingSubTaskId(null);
                                  setEditingSubTaskDraft('');
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    const next = editingSubTaskDraft.trim();
                                    if (next) {
                                      setModalSubTasks(modalSubTasks.map(sub => sub.id === st.id ? { ...sub, title: next } : sub));
                                    }
                                    setEditingSubTaskId(null);
                                    setEditingSubTaskDraft('');
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    setEditingSubTaskId(null);
                                    setEditingSubTaskDraft('');
                                  }
                                }}
                              />
                            ) : (
                              <span
                                style={{ fontSize: '11.5px', color: st.completed ? 'var(--text-color)' : subtaskColor, flex: 1, textDecoration: st.completed ? 'line-through' : 'none', opacity: st.completed ? 0.6 : 1, cursor: 'text' }}
                                onDoubleClick={() => {
                                  setEditingSubTaskId(st.id);
                                  setEditingSubTaskDraft(st.title);
                                }}
                                title="双击编辑子计划"
                              >
                                {st.title}
                              </span>
                            )}

                            <button
                              type="button"
                              className="modal-subtask-remove-btn"
                              onClick={() => {
                                setModalSubTasks(modalSubTasks.filter(sub => sub.id !== st.id));
                              }}
                              title="删除"
                            >
                              ✕
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="form-group">
                  <label>重复规则</label>
                  {renderDropdownField(
                    'repeat',
                    repeatType,
                    value => setRepeatType(value as RepeatRule['type']),
                    [
                      { value: 'none', label: '不重复' },
                      { value: 'daily', label: '每天' },
                      { value: 'weekly', label: '每周' },
                      { value: 'workday', label: '工作日' },
                      { value: 'custom-day', label: '每 N 天' },
                      { value: 'custom-week', label: '每 N 周' },
                    ],
                  )}

                  {(repeatType === 'custom-day' || repeatType === 'custom-week') && (
                    <div className="custom-interval modal-inline-row" style={{ marginTop: 8 }}>
                      <span>每</span>
                      <input
                        type="number"
                        min="1"
                        value={repeatInterval}
                        onChange={(e) => setRepeatInterval(parseInt(e.target.value))}
                      />
                      <span>{repeatType === 'custom-day' ? '天' : '周'}</span>
                    </div>
                  )}

                  {repeatType !== 'none' && (
                    <div className="repeat-end" style={{ marginTop: 8 }}>
                      <label>结束时间（可选）</label>
                      <MiniDatePicker value={repeatEndDate} onChange={setRepeatEndDate} placeholder="选择结束日期" />
                    </div>
                  )}
                </div>

                <div className="form-group">
                  <label>日程时间（可选）</label>
                  <div className="modal-time-row">
                    <MiniTimePicker value={startTime} onChange={setStartTime} />
                    <span>至</span>
                    <MiniTimePicker value={endTime} onChange={setEndTime} />
                    <div className="modal-time-reminder">
                      <span className="modal-time-reminder-label">提醒</span>
                      {renderDropdownField(
                        'reminder',
                        String(reminderAdvance),
                        value => setReminderAdvance(Number(value)),
                        [
                          { value: '0', label: '不提醒' },
                          { value: '10', label: '提前 10 分钟' },
                          { value: '30', label: '提前 30 分钟' },
                          { value: '60', label: '提前 60 分钟' },
                        ],
                      )}
                    </div>
                  </div>
                </div>

                <div className="form-group">
                  <label>分类标签（可选）</label>
                  {(() => {
                    const allOpts = [...new Set([...globalCategories, ...tasks.flatMap(t => t.tags || [])])];
                    const trimmedTagInput = tagInput.trim();
                    const filteredOpts = allOpts.filter(tag => tag.toLowerCase().includes(trimmedTagInput.toLowerCase()));
                    const canCreateTag = trimmedTagInput && !allOpts.includes(trimmedTagInput);
                    return (
                      <div className="tag-select-combobox" onClick={e => e.stopPropagation()}>
                        <div
                          className={`tag-select-trigger${isTagDropdownOpen ? ' open' : ''}`}
                          onClick={() => {
                            setIsTagDropdownOpen(true);
                            setOpenModalDropdown(null);
                          }}
                        >
                          <div className="tag-select-values">
                            {currentTags.map(tag => (
                              <span key={tag} className="task-tag tag-chip" onClick={e => e.stopPropagation()}>
                                {tag}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCurrentTags(currentTags.filter(t => t !== tag));
                                  }}
                                  aria-label={`移除${tag}`}
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                            <input
                              type="text"
                              value={tagInput}
                              onFocus={() => {
                                setIsTagDropdownOpen(true);
                                setOpenModalDropdown(null);
                              }}
                              onChange={e => {
                                setTagInput(e.target.value);
                                setIsTagDropdownOpen(true);
                              }}
                              onKeyDown={e => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  createAndSelectTag();
                                }
                                if (e.key === 'Backspace' && !tagInput && currentTags.length > 0) {
                                  setCurrentTags(currentTags.slice(0, -1));
                                }
                              }}
                              placeholder={currentTags.length > 0 ? '' : '选择或输入分类标签...'}
                            />
                          </div>
                          <button
                            type="button"
                            className="tag-select-arrow"
                            onClick={(e) => {
                              e.stopPropagation();
                              setIsTagDropdownOpen(v => !v);
                              setOpenModalDropdown(null);
                            }}
                          >
                            <SvgIcon src={arrowDownIcon} size={12} style={{ color: 'var(--text-secondary)', transform: isTagDropdownOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.16s ease' }} />
                          </button>
                        </div>

                        {isTagDropdownOpen && (
                          <div className="tag-select-menu" onClick={e => e.stopPropagation()}>
                            {canCreateTag && (
                              <div className="tag-select-option create-option" onClick={createAndSelectTag}>
                                <span className="tag-select-check">+</span>
                                <span>创建"{trimmedTagInput}"</span>
                              </div>
                            )}
                            {filteredOpts.length === 0 && !canCreateTag ? (
                              <div className="tag-select-empty">暂无分类，输入后按 Enter 创建</div>
                            ) : filteredOpts.map(tag => {
                              const isSelected = currentTags.includes(tag);
                              return (
                                <div
                                  key={tag}
                                  className={`tag-select-option${isSelected ? ' selected' : ''}`}
                                  onClick={() => setCurrentTags(isSelected ? currentTags.filter(t => t !== tag) : [...currentTags, tag])}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    readOnly
                                    onClick={e => e.stopPropagation()}
                                    onChange={() => setCurrentTags(isSelected ? currentTags.filter(t => t !== tag) : [...currentTags, tag])}
                                    style={{ cursor: 'pointer', accentColor: 'var(--primary-color)' }}
                                  />
                                  <span>{tag}</span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                <div className="form-group">
                  <label>关联目标（可选）</label>
                  {renderGoalSelector()}
                </div>
              </div>

              <div className="modal-actions">
                <button type="button" onClick={closeModal} className="cancel-btn">
                  取消
                </button>
                <button type="submit" className="submit-btn" disabled={!currentTask.trim()}>
                  确定
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showStats && (
        <div className="modal-overlay" onClick={() => setShowStats(false)}>
          <div className="modal-content stats-modal" onClick={(e) => e.stopPropagation()}>
            <div className="stats-header">
              <h2><SvgIcon src={analyticsIcon} size={20} style={{ marginRight: 6 }} />计划复盘</h2>
              <div className="stats-tabs">
                <button className={statsRange === 'week' ? 'active' : ''} onClick={() => setStatsRange('week')}>
                  本周
                </button>
                <button className={statsRange === 'month' ? 'active' : ''} onClick={() => setStatsRange('month')}>
                  本月
                </button>
                <button className={statsRange === 'year' ? 'active' : ''} onClick={() => setStatsRange('year')}>
                  本年
                </button>
                <button className={statsRange === 'custom' ? 'active' : ''} onClick={() => setStatsRange('custom')}>
                  自定义
                </button>
              </div>
            </div>

            {statsRange === 'custom' && (
              <div className="stats-custom-range" style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '15px', padding: '0', background: 'transparent', border: 'none', justifyContent: 'center' }}>
                <MiniDatePicker value={statsCustomStart} onChange={setStatsCustomStart} max={statsCustomEnd} className="mini-date-field" />
                <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>至</span>
                <MiniDatePicker value={statsCustomEnd} onChange={setStatsCustomEnd} min={statsCustomStart} className="mini-date-field" />
              </div>
            )}

            <div className="stats-overview" style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: '16px', marginBottom: '16px' }}>
              {/* Left Column: Stacked Indicators */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="stat-card" style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '12px' }}>
                  <h3>完成率</h3>
                  <div className="stat-big-num" style={{ fontSize: '28px', margin: '4px 0' }}>{stats.completionRate.toFixed(0)}%</div>
                  <div className="stat-sub">
                    {stats.completedTasks} / {stats.totalTasks}
                  </div>
                </div>

                <div className="stat-card" style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '12px' }}>
                  <h3><Target size={15} style={{ marginRight: 5, verticalAlign: 'middle' }} />专注统计</h3>
                  <div className="stat-big-num" style={{ fontSize: '28px', margin: '4px 0', color: 'var(--secondary-color, #10b981)' }}>
                    {stats.focusCount} 次
                  </div>
                  <div className="stat-sub">
                    累计时长: {stats.focusDurationStr}
                  </div>
                </div>
              </div>

              {/* Right Column: Tall Quadrant Donut Chart */}
              <div className="stat-card" style={{ display: 'flex', flexDirection: 'column', height: '100%', boxSizing: 'border-box', minHeight: '220px' }}>
                <h3>象限分布</h3>
                <div className="chart-container" style={{ flex: 1, height: '170px', width: '100%', marginTop: '10px', position: 'relative' }}>
                  <DonutChart data={stats.pieData} />
                </div>
              </div>
            </div>

            <div className="stat-card" style={{ width: '100%', boxSizing: 'border-box', marginBottom: '16px' }}>
              <h3><TrendingUp size={15} style={{ marginRight: 5, verticalAlign: 'middle' }} />已制定计划象限堆叠柱状图</h3>
              <div className="chart-container" style={{ height: '220px', width: '100%', marginTop: '15px', position: 'relative' }}>
                <StackedBarChart data={stats.scheduledStackedData} />
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '8px', textAlign: 'center', fontWeight: 'bold' }}>
                累计制定：{stats.totalTasks} 项
              </div>
            </div>

            <div className="stat-card" style={{ width: '100%', boxSizing: 'border-box', marginBottom: '16px' }}>
              <h3><TrendingUp size={15} style={{ marginRight: 5, verticalAlign: 'middle' }} />已完成计划象限堆叠柱状图</h3>
              <div className="chart-container" style={{ height: '220px', width: '100%', marginTop: '15px', position: 'relative' }}>
                <StackedBarChart data={stats.stackedData} />
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '8px', textAlign: 'center', fontWeight: 'bold' }}>
                累计完成：{stats.completedTasks} 项
              </div>
            </div>

            <div className="stat-card" style={{ width: '100%', boxSizing: 'border-box', marginBottom: '16px' }}>
              <h3><CalendarDays size={15} style={{ marginRight: 5, verticalAlign: 'middle' }} />任务完成热力图</h3>
              <div style={{ marginTop: '12px' }}>
                <YearHeatmap tasks={tasks} statsRange={statsRange} statsCustomStart={statsCustomStart} statsCustomEnd={statsCustomEnd} />
              </div>
            </div>

            <div className="stats-advice">
              <h3><Lightbulb size={15} style={{ marginRight: 5, verticalAlign: 'middle' }} />优化建议</h3>
              <p>{stats.advice}</p>
            </div>

            <button className="close-shop-btn" onClick={() => setShowStats(false)}>
              关闭
            </button>
          </div>
        </div>
      )}

      {deleteConfirmTask && (
        <div className="modal-overlay task-plan-modal-overlay" onClick={() => { setDeleteConfirmTask(null); setDeleteTargetDate(''); }}>
          <div className="modal-content task-plan-modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="task-plan-modal-title"><Trash2 size={16} strokeWidth={1.5} />删除重复计划</h3>
            <div className="modal-form-body">
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 14px' }}>
                「{deleteConfirmTask.title}」是按重复规则生成的计划，请选择删除范围：
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {([
                  { mode: 'today', label: '只删除当天计划', desc: `仅移除 ${deleteTargetDate || deleteConfirmTask.date} 当天的这一条` },
                  { mode: 'future', label: '删除当天及未来计划', desc: `移除 ${deleteTargetDate || deleteConfirmTask.date} 及之后所有重复实例` },
                  { mode: 'range', label: '删除某自定义时间段内计划', desc: '选择起止日期，仅移除该区间内命中的重复' },
                  { mode: 'all', label: '完整清空此条完整计划', desc: '删除整条重复规则及全部历史实例' },
                ] as { mode: typeof deleteMode; label: string; desc: string }[]).map((opt) => (
                  <label
                    key={opt.mode}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 8,
                      cursor: 'pointer',
                      border: `1px solid ${deleteMode === opt.mode ? 'var(--ink, #000)' : 'var(--border-color, rgba(0,0,0,0.1))'}`,
                      background: deleteMode === opt.mode ? 'rgba(var(--ink-rgb, 0,0,0), 0.06)' : 'transparent',
                      transition: 'all 0.15s',
                    }}
                  >
                    <input
                      type="radio"
                      name="deleteMode"
                      checked={deleteMode === opt.mode}
                      onChange={() => setDeleteMode(opt.mode)}
                      style={{ marginTop: 3 }}
                    />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-color)' }}>{opt.label}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>{opt.desc}</div>
                    </div>
                  </label>
                ))}
              </div>

              {deleteMode === 'range' && (
                <div className="stats-custom-range" style={{ display: 'flex', gap: '10px', alignItems: 'center', marginTop: 14, padding: 0, background: 'transparent', border: 'none', justifyContent: 'center' }}>
                  <MiniDatePicker value={deleteRangeStart} onChange={setDeleteRangeStart} max={deleteRangeEnd} className="mini-date-field" />
                  <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>至</span>
                  <MiniDatePicker value={deleteRangeEnd} onChange={setDeleteRangeEnd} min={deleteRangeStart} className="mini-date-field" />
                </div>
              )}

              {deleteModalError && (
                <div style={{ color: '#e74c3c', fontSize: 12, marginTop: 10 }}>{deleteModalError}</div>
              )}
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="cancel-btn"
                onClick={() => { setDeleteConfirmTask(null); setDeleteTargetDate(''); }}
              >
                取消
              </button>
              <button
                type="button"
                className="submit-btn"
                onClick={confirmDeleteRepeat}
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteSimpleConfirm && (
        <DeleteConfirmModal
          title="删除计划"
          message={`确定要删除计划「${deleteSimpleConfirm.title}」吗？此操作不可撤销。`}
          onCancel={() => setDeleteSimpleConfirm(null)}
          onConfirm={() => {
            setTasks(tasks.filter((t) => t.id !== deleteSimpleConfirm.id));
            setDeleteSimpleConfirm(null);
          }}
        />
      )}

      {isSettingsOpen && (
        <div className="modal-overlay task-plan-modal-overlay" onClick={() => setIsSettingsOpen(false)}>
          <div className="modal-content task-plan-modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="task-plan-modal-title"><Settings size={16} />应用设置</h3>

            <div className="modal-form-body">
            <div className="form-group">
              <label style={{ fontSize: '11px', fontWeight: 700 }}>主题模式</label>
              <div style={{ display: 'flex', gap: '20px' }}>
                <label style={{ display: 'flex', alignItems: 'center', fontWeight: 'normal', fontSize: '13px', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="theme"
                    value="light"
                    checked={theme === 'light'}
                    onChange={() => setTheme('light')}
                    style={{ marginRight: '10px' }}
                  />
                  <Sun size={13} strokeWidth={1.5} style={{ marginRight: 5, verticalAlign: 'middle' }} />白天模式
                </label>

                <label style={{ display: 'flex', alignItems: 'center', fontWeight: 'normal', fontSize: '13px', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="theme"
                    value="dark"
                    checked={theme === 'dark'}
                    onChange={() => setTheme('dark')}
                    style={{ marginRight: '10px' }}
                  />
                  <Moon size={13} strokeWidth={1.5} style={{ marginRight: 5, verticalAlign: 'middle' }} />夜晚模式
                </label>
              </div>
            </div>

            <div className="form-group">
              <label style={{ fontSize: '11px', fontWeight: 700 }}>开机自启动</label>
              <div style={{ display: 'flex', gap: '20px' }}>
                <label style={{ display: 'flex', alignItems: 'center', fontWeight: 'normal', fontSize: '13px', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="autostart"
                    value="on"
                    checked={autostart === true}
                    onChange={() => handleAutostartChange(true)}
                    style={{ marginRight: '10px' }}
                  />
                  开启
                </label>

                <label style={{ display: 'flex', alignItems: 'center', fontWeight: 'normal', fontSize: '13px', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="autostart"
                    value="off"
                    checked={autostart === false}
                    onChange={() => handleAutostartChange(false)}
                    style={{ marginRight: '10px' }}
                  />
                  关闭
                </label>
              </div>
            </div>

            <div className="form-group">
              <label style={{ fontSize: '11px', fontWeight: 700 }}>默认启动页</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <label style={{ display: 'flex', alignItems: 'center', fontWeight: 'normal', fontSize: '13px', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="defaultTab"
                    value="daily"
                    checked={defaultTab === 'daily'}
                    onChange={() => setDefaultTab('daily')}
                    style={{ marginRight: '10px' }}
                  />
                  <SvgIcon src={calendar02Icon} size={13} style={{ marginRight: 5, transform: 'translateY(1px)' }} />计划制定
                </label>
                <label style={{ display: 'flex', alignItems: 'center', fontWeight: 'normal', fontSize: '13px', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="defaultTab"
                    value="grand"
                    checked={defaultTab === 'grand'}
                    onChange={() => setDefaultTab('grand')}
                    style={{ marginRight: '10px' }}
                  />
                  <SvgIcon src={goalIcon} size={13} style={{ marginRight: 5, transform: 'translateY(1px)' }} />计划导图
                </label>
                <label style={{ display: 'flex', alignItems: 'center', fontWeight: 'normal', fontSize: '13px', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="defaultTab"
                    value="nav"
                    checked={defaultTab === 'nav'}
                    onChange={() => setDefaultTab('nav')}
                    style={{ marginRight: '10px' }}
                  />
                  <Compass size={13} strokeWidth={1.5} style={{ marginRight: 5, verticalAlign: 'middle', transform: 'translateY(1px)' }} />我的导航
                </label>
                <label style={{ display: 'flex', alignItems: 'center', fontWeight: 'normal', fontSize: '13px', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="defaultTab"
                    value="pet"
                    checked={defaultTab === 'pet'}
                    onChange={() => setDefaultTab('pet')}
                    style={{ marginRight: '10px' }}
                  />
                  <SvgIcon src={petCatIcon} size={13} style={{ marginRight: 5, transform: 'translateY(1px)' }} />桌面宠物
                </label>
              </div>
            </div>

            <div className="form-group" style={{ marginTop: '20px', borderTop: '1px solid var(--border-color)', paddingTop: '20px' }}>
              <label style={{ color: '#EE6A74', fontSize: '11px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '5px' }}><Trash2 size={13} />数据管理（清理计划数据）</label>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '10px', alignItems: 'stretch' }}>
                <div className="settings-delete-type-dropdown" style={{ width: '100%' }}>
                  {renderDropdownField(
                    'deleteType',
                    deleteType,
                    (v) => setDeleteType(v as any),
                    [
                      { value: 'day', label: '自定义时间范围' },
                      { value: 'month', label: '按月删除' },
                      { value: 'year', label: '按年删除' },
                    ]
                  )}
                </div>

                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                {deleteType === 'day' ? (
                  <>
                    <MiniDatePicker value={deleteDate} onChange={setDeleteDate} max={deleteEndDate} className="mini-date-field" style={{ flex: 1, minWidth: 0 }} />
                    <span style={{ fontSize: '13px', color: 'var(--text-secondary)', flexShrink: 0 }}>至</span>
                    <MiniDatePicker value={deleteEndDate} onChange={setDeleteEndDate} min={deleteDate} className="mini-date-field" style={{ flex: 1, minWidth: 0 }} />
                  </>
                ) : deleteType === 'month' ? (
                  <MiniMonthPicker value={deleteDate} onChange={setDeleteDate} className="mini-date-field" style={{ flex: 1, minWidth: 0 }} />
                ) : (
                  <input
                    type="number"
                    value={deleteDate.substring(0, 4)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDeleteDate(val ? `${val}-01-01` : format(new Date(), 'yyyy-MM-dd'));
                    }}
                    placeholder="请输入年份"
                    min="1970"
                    max="2100"
                    style={{
                      padding: '6px 10px',
                      borderRadius: '8px',
                      border: '1.5px solid var(--border-color)',
                      background: 'var(--input-bg)',
                      color: 'var(--text-color)',
                      fontSize: '13px',
                      fontFamily: 'inherit',
                      flex: 1,
                      minWidth: 0,
                      height: '36px',
                      boxSizing: 'border-box'
                    }}
                  />
                )}

                <button
                  onClick={handleDeleteData}
                  style={{
                    padding: '6px 16px',
                    background: 'rgba(238, 106, 116, 0.12)',
                    color: '#EE6A74',
                    border: '1px solid #EE6A74',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    fontSize: '13px',
                    fontFamily: 'inherit',
                    fontWeight: 'bold',
                    height: '36px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxSizing: 'border-box'
                  }}
                >
                  执行删除
                </button>
              </div>
              </div>

              <p style={{ fontSize: '12px', color: '#666', marginTop: '5px' }}>
                * 仅删除"计划制定"的计划数据。
              </p>
            </div>

            <div className="form-group" style={{ marginTop: '20px', borderTop: '1px solid var(--border-color)', paddingTop: '20px' }}>
              <label style={{ fontSize: '11px', fontWeight: 700 }}>数据备份</label>
              <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                <button
                  onClick={async () => {
                    try {
                      const petCustomStates = (await petStorage.loadCustomStates<Array<{key: string}>>()) || [];
                      const petImageKeys = ['idle', 'sleeping', 'interactive', 'dragged', 'curious', 'happy', 'bored', 'remind', ...petCustomStates.map(s => s.key)];
                      const customPetImages = await petStorage.loadAllCustomPetImages(petImageKeys);
                      const data = {
                        version: '1.0',
                        exportDate: new Date().toISOString(),
                        tasks: await storage.read('tasks'),
                        grandPlans: await storage.read('grandPlans'),
                        globalCategories: await storage.read('globalCategories'),
                        nav_categories: await storage.read('nav_categories'),
                        nav_links: await storage.read('nav_links'),
                        pet_state_configs: await petStorage.loadPetStateConfigs<PetStateConfigs>(),
                        pet_custom_states: petCustomStates,
                        pet_move_config: await petStorage.loadMoveConfig(),
                        pet_knowledge_nodes: await petStorage.loadKnowledgeNodes(),
                        custom_pet_images: customPetImages,
                      };
                      const json = JSON.stringify(data, null, 2);
                      const blob = new Blob([json], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `plan-pet-backup-${new Date().toISOString().slice(0, 10)}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                      alert('数据导出成功！');
                    } catch (err) {
                      console.error('导出失败:', err);
                      alert('导出失败: ' + (err as Error).message);
                    }
                  }}
                  style={{
                    flex: 1,
                    padding: '8px 16px',
                    background: 'rgba(74, 158, 255, 0.12)',
                    color: 'var(--primary-color, #4a9eff)',
                    border: '1px solid var(--primary-color, #4a9eff)',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontSize: '13px',
                    fontFamily: 'inherit',
                    fontWeight: 'bold',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '5px'
                  }}
                >
                  <Download size={14} />导出数据
                </button>
                <button
                  onClick={() => {
                    const input = document.createElement('input');
                    input.type = 'file';
                    input.accept = '.json';
                    input.onchange = async (e) => {
                      const file = (e.target as HTMLInputElement).files?.[0];
                      if (!file) return;
                      try {
                        const text = await file.text();
                        const data = JSON.parse(text);
                        if (data.version !== '1.0') {
                          if (!confirm('备份文件格式可能不兼容，是否继续导入？')) return;
                        }
                        if (!confirm(`即将导入备份数据（备份于 ${new Date(data.exportDate).toLocaleString()}），当前数据将被覆盖。是否继续？`)) return;
                        if (data.tasks) await storage.write('tasks', data.tasks);
                        if (data.grandPlans) await storage.write('grandPlans', data.grandPlans);
                        if (data.globalCategories) await storage.write('globalCategories', data.globalCategories);
                        if (data.nav_categories) await storage.write('nav_categories', data.nav_categories);
                        if (data.nav_links) await storage.write('nav_links', data.nav_links);
                        if (data.pet_state_configs) await petStorage.savePetStateConfigs(data.pet_state_configs);
                        if (data.pet_custom_states) await petStorage.saveCustomStates(data.pet_custom_states);
                        if (data.pet_move_config) await petStorage.saveMoveConfig(data.pet_move_config);
                        if (data.pet_knowledge_nodes) await petStorage.saveKnowledgeNodes(data.pet_knowledge_nodes);
                        if (data.custom_pet_images) {
                          for (const [key, val] of Object.entries(data.custom_pet_images as Record<string, string>)) {
                            if (val) await petStorage.saveCustomPetImage(key, val);
                          }
                        }
                        alert('数据导入成功！应用将刷新以加载新数据。');
                        window.location.reload();
                      } catch (err) {
                        console.error('导入失败:', err);
                        alert('导入失败: ' + (err as Error).message);
                      }
                    };
                    input.click();
                  }}
                  style={{
                    flex: 1,
                    padding: '8px 16px',
                    background: 'rgba(74, 158, 255, 0.12)',
                    color: 'var(--primary-color, #4a9eff)',
                    border: '1px solid var(--primary-color, #4a9eff)',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontSize: '13px',
                    fontFamily: 'inherit',
                    fontWeight: 'bold',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '5px'
                  }}
                >
                  <Upload size={14} />导入数据
                </button>
              </div>
              <p style={{ fontSize: '12px', color: '#666', marginTop: '8px' }}>
                * 备份包含：任务、计划导图、导航、分类、宠物配置、AI记忆图谱。用于数据迁移或恢复。
              </p>
            </div>
            </div>{/* modal-form-body */}

            <div className="modal-actions">
              <button onClick={() => setIsSettingsOpen(false)} className="submit-btn">
                确定
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

export default App;

// Module-level custom dropdown (used by pet config panel selects). Mirrors the
// "重复规则" dropdown style (task-plan modal) so the look stays consistent.
function PrettyDropdown({ value, onChange, options, placeholder = '请选择', fontSize = 14 }: {
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: React.ReactNode }>;
  placeholder?: string;
  fontSize?: number;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; maxHeight: number }>({ top: 0, left: 0, width: 180, maxHeight: 190 });
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const updatePos = () => {
    if (!ref.current || !menuRef.current) return;
    const rect = ref.current.getBoundingClientRect();
    const menuH = menuRef.current.offsetHeight;
    const gap = 0;
    const belowTop = rect.bottom + gap;
    const aboveTop = rect.top - gap - menuH;
    const vh = window.innerHeight;
    // 优先向下；空间不足且向上空间更大时向上
    const openAbove = belowTop + menuH > vh - 8 && (rect.top - gap) > (vh - belowTop);
    const top = openAbove ? Math.max(8, aboveTop) : belowTop;
    setPos({ top, left: rect.left, width: Math.max(180, rect.width), maxHeight: 320 });
  };

  useEffect(() => {
    if (!open) return;
    updatePos();
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target)) return;
      if ((target as HTMLElement).closest?.('.pretty-dropdown-menu')) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    return () => {
      document.removeEventListener('mousedown', handler);
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [open]);

  const selected = options.find(option => option.value === value);
  const fs = `${fontSize}px`;
  const small = fontSize <= 11;
  const menu = open ? createPortal(
    <div ref={menuRef} className="pretty-dropdown-menu" style={{
      fontSize: fs,
      borderRadius: small ? '6px' : undefined,
      position: 'fixed',
      top: pos.top,
      left: pos.left,
      width: pos.width,
      maxHeight: pos.maxHeight,
      overflowY: 'auto',
      zIndex: 9999,
    }}>
      {options.map(option => (
        <div
          key={option.value}
          className={`pretty-dropdown-option${option.value === value ? ' selected' : ''}`}
          style={{ fontSize: fs, padding: small ? '6px 10px' : undefined }}
          onClick={() => { onChange(option.value); setOpen(false); }}
        >
          {option.label}
        </div>
      ))}
    </div>,
    document.body
  ) : null;

  return (
    <div className="pretty-dropdown" ref={ref} style={{ fontSize: fs }}>
      <button
        type="button"
        className={`pretty-dropdown-trigger${open ? ' open' : ''}`}
        style={{ fontSize: fs, minHeight: small ? '30px' : undefined, padding: small ? '5px 10px' : undefined, borderRadius: small ? '6px' : undefined, boxShadow: small ? 'none' : undefined, boxSizing: small ? 'border-box' : undefined }}
        onClick={(e) => { e.stopPropagation(); setOpen(o => !o); }}
      >
        <span className="pretty-dropdown-value">{selected?.label || placeholder}</span>
        <SvgIcon src={arrowDownIcon} size={small ? 10 : 12} style={{ color: 'var(--text-secondary)', transform: open ? 'none' : 'rotate(-90deg)', transition: 'transform 0.16s ease' }} />
      </button>
      {menu}
    </div>
  );
}
