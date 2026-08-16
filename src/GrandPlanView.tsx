import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import './styles/GrandPlan.css';
import { storage } from './utils/storage';
import { PET_BUS, onPetEvent } from './petBus';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import DeleteConfirmModal from './components/DeleteConfirmModal';
import paintBoardIcon from './assets/icon/mind/paint-board-stroke-rounded.svg';
import goalIcon from './assets/icon/mind/goal-stroke-rounded.svg';
import linkIcon from './assets/icon/general/link-04-stroke-rounded.svg';
import checkmarkCircle03Icon from './assets/icon/sche/checkmark-circle-03-stroke-rounded.svg';
import arrowDownIcon from './assets/icon/general/arrow-down-01-stroke-rounded.svg';
import copyIcon from './assets/icon/general/copy-stroke-rounded.svg';
import { Pencil, Trash2, AlignLeft, AlignCenter, AlignRight } from 'lucide-react';
import { QUADRANT_COLORS as SHARED_QUADRANT_COLORS } from './quadrantColors';

const SvgIcon = ({ src, size = 14, style }: { src: string; size?: number; style?: React.CSSProperties }) => (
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

const RESIZE_HANDLE_THICKNESS = 8;
const MIN_NODE_WIDTH = 40;
const MIN_NODE_HEIGHT = 24;

const resizeHandleCursor = (direction: ResizeDirection) => {
    if (direction === 'n' || direction === 's') return 'ns-resize';
    if (direction === 'e' || direction === 'w') return 'ew-resize';
    if (direction === 'ne' || direction === 'sw') return 'nesw-resize';
    return 'nwse-resize';
};

const resizeHandleStyle = (direction: ResizeDirection): React.CSSProperties => ({
    position: 'absolute',
    zIndex: 25,
    touchAction: 'none',
    background: 'transparent',
    cursor: resizeHandleCursor(direction),
    ...(direction.includes('n') ? { top: -RESIZE_HANDLE_THICKNESS / 2 } : {}),
    ...(direction.includes('s') ? { bottom: -RESIZE_HANDLE_THICKNESS / 2 } : {}),
    ...(direction.includes('w') ? { left: -RESIZE_HANDLE_THICKNESS / 2 } : {}),
    ...(direction.includes('e') ? { right: -RESIZE_HANDLE_THICKNESS / 2 } : {}),
    ...(direction === 'n' || direction === 's' ? { left: RESIZE_HANDLE_THICKNESS, right: RESIZE_HANDLE_THICKNESS, height: RESIZE_HANDLE_THICKNESS } : {}),
    ...(direction === 'e' || direction === 'w' ? { top: RESIZE_HANDLE_THICKNESS, bottom: RESIZE_HANDLE_THICKNESS, width: RESIZE_HANDLE_THICKNESS } : {}),
    ...(direction.length === 2 ? { width: RESIZE_HANDLE_THICKNESS * 1.5, height: RESIZE_HANDLE_THICKNESS * 1.5 } : {}),
});

const nodeResizeHandleDirections: ResizeDirection[] = ['s', 'e', 'w', 'se', 'sw'];

// --- Interfaces ---

type NodeShape = 'rounded' | 'rect' | 'pill' | 'circle' | 'diamond' | 'parallelogram';
type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
type TimelineSide = 'above' | 'below' | 'left' | 'right';
type TimelineLane = 'positive' | 'negative';
type GrandPlanType = 'tree' | 'timeline' | 'timeline-axis' | 'gantt' | 'table';

interface NodeStyle {
    backgroundColor?: string;
    borderColor?: string;
    textColor?: string;
    shape?: NodeShape;
    borderWidth?: number;
    borderStyle?: 'solid' | 'dashed' | 'dotted';
    fontSize?: number;
    fontWeight?: 'normal' | 'bold';
    fontStyle?: 'normal' | 'italic';
    textDecoration?: 'none' | 'underline' | 'line-through';
    textOpacity?: number;
    textAlign?: 'left' | 'center' | 'right';
    bgOpacity?: number;
    borderOpacity?: number;
    width?: number;
    height?: number;
    resizeX?: number;
    resizeY?: number;
}

interface GanttLineStyle {
    backgroundColor?: string;
    bgOpacity?: number;
    borderColor?: string;
    borderOpacity?: number;
    borderStyle?: 'solid' | 'dashed' | 'dotted';
    borderWidth?: number;
    textColor?: string;
    textOpacity?: number;
    fontSize?: number;
    fontWeight?: 'normal' | 'bold';
    fontStyle?: 'normal' | 'italic';
    textDecoration?: 'none' | 'underline' | 'line-through';
    textAlign?: 'left' | 'center' | 'right';
}

type NodeStatus = 'todo' | 'doing' | 'done';
// 状态色用你定义的象限色：待完成=橙、进行中=蓝、已完成=绿（与全局象限色一致，不另捏造）。
const STATUS_META: Record<NodeStatus, { label: string; color: string }> = {
    todo: { label: '待完成', color: '#eeb22f' },
    doing: { label: '进行中', color: '#4BB4EA' },
    done: { label: '已完成', color: '#88B64D' },
};
// 浅色填充/描边取自“更改样式”的 hexToRgba（按透明度换算），与样式框一致。

interface NodeAttachment {
    type: 'url' | 'file';
    path: string; // URL or File Path
    description?: string;
}

interface GanttBarEntry {
    id: string;
    start: number;
    end: number;
    text?: string;
    status?: NodeStatus;
    style?: Partial<GanttLineStyle>;
    attachment?: NodeAttachment;
}

type TableLineStyle = GanttLineStyle;
type TableBarEntry = GanttBarEntry;

interface PlanNode {
    id: string;
    content: string;
    style?: NodeStyle;
    attachment?: NodeAttachment;
    branchSide?: BranchSide;
    children: PlanNode[];
    date?: string;
    startDate?: string;
    endDate?: string;
    status?: 'todo' | 'doing' | 'done';
    description?: string;
    timelineX?: number;
    timelinePos?: number;
    timelineSide?: TimelineSide;
    timelineLane?: TimelineLane;
    timelineStack?: number;
    timelineOffset?: number;
    ganttColumns?: string[];
    ganttCells?: string[];
    ganttBarStart?: number;
    ganttBarEnd?: number;
    ganttBars?: GanttBarEntry[];
    ganttColumnWidths?: number[];
    ganttRowHeights?: number[];
    ganttHeaderRows?: string[][];
    ganttHeaderMerges?: Array<{ rowIndex: number; startCol: number; endCol: number }>;
    ganttRowMerges?: Array<{ startRow: number; endRow: number }>;
    ganttRowOrder?: string[];
    ganttLabelWidth?: number;
    ganttHeaderHeight?: number;
    ganttHeaderRowHeights?: number[];
    ganttBarText?: string;
    ganttRowStyles?: Record<string, GanttLineStyle>;
    ganttColStyles?: Record<string, GanttLineStyle>;
    ganttHeaderCellStyles?: Record<string, GanttLineStyle>;
    ganttHeaderRowStyles?: Record<string, GanttLineStyle>;
    ganttRowHeaderCellStyles?: Record<string, GanttLineStyle>;
    ganttCornerText?: string;
    ganttVerticalCornerText?: string;
    ganttCornerStyle?: GanttLineStyle;
    isGanttRow?: boolean;
    tableColumns?: string[];
    tableCells?: string[];
    tableBarStart?: number;
    tableBarEnd?: number;
    tableBars?: GanttBarEntry[];
    tableColumnWidths?: number[];
    tableRowHeights?: number[];
    tableHeaderRows?: string[][];
    tableHeaderMerges?: Array<{ rowIndex: number; startCol: number; endCol: number }>;
    tableRowMerges?: Array<{ startRow: number; endRow: number }>;
    tableRowOrder?: string[];
    tableLabelWidth?: number;
    tableHeaderHeight?: number;
    tableHeaderRowHeights?: number[];
    tableBarText?: string;
    tableRowStyles?: Record<string, GanttLineStyle>;
    tableColStyles?: Record<string, GanttLineStyle>;
    tableHeaderCellStyles?: Record<string, GanttLineStyle>;
    tableHeaderRowStyles?: Record<string, GanttLineStyle>;
    tableRowHeaderCellStyles?: Record<string, GanttLineStyle>;
    tableNodeCellStyles?: Record<string, GanttLineStyle>;
    tableCornerText?: string;
    tableVerticalCornerText?: string;
    tableCornerStyle?: GanttLineStyle;
    isTableRow?: boolean;
}

interface GrandPlan {
    id: string;
    title: string;
    icon?: string;
    customIcon?: string; // Support custom uploaded image icons for Grand Plans too!
    type: GrandPlanType;
    timelineLayout?: 'horizontal' | 'vertical';
    root: PlanNode;
    parentId?: string;
}

interface LinkedTaskItem {
    id: string;
    date: string;
    completed: boolean;
    text: string;
    quadrant?: string;
}

interface NodeStats {
    total: number;
    completed: number;
    linkedTasks: LinkedTaskItem[];
}

interface GrandPlanViewProps {
    tasks?: Array<{
        id: string;
        date: string;
        completed: boolean;
        title: string;
        quadrant?: string;
        linkedGoal?: { planId: string; nodeId: string; barId?: string; label: string };
    }>;
    onNavigate?: (date: string) => void;
    isDark?: boolean;
}

// --- Constants ---

const QUADRANT_COLORS: Record<string, string> = { ...SHARED_QUADRANT_COLORS };

// Node toolbar constants
const NODE_COLORS: (string | null)[] = [
    null, '#EE6A74', '#FCC959', '#4BB4EA', '#88B64D',
    '#fde8ea', '#fef6dc', '#ddf1fc', '#e8f5d8',
    '#000000', '#555555', '#999999', '#cccccc', '#ffffff',
    '#c44a54', '#c89820', '#2a7fb5', '#527a28',
];
const FONT_SIZES = [12, 14, 16, 18, 20, 24, 28, 36, 48];
const NODE_SHAPES: { id: NodeShape; label: string; svgPath: string }[] = [
    { id: 'rounded', label: '圆角矩形', svgPath: 'M4,2 H24 Q26,2 26,4 V22 Q26,24 24,24 H4 Q2,24 2,22 V4 Q2,2 4,2 Z' },
    { id: 'rect', label: '直角矩形', svgPath: 'M2,2 H26 V24 H2 Z' },
    { id: 'pill', label: '全圆角', svgPath: 'M8,6 H20 A8,8 0 0 1 20,22 H8 A8,8 0 0 1 8,6 Z' },
    { id: 'circle', label: '圆形', svgPath: 'M14,2 A12,12 0 0 1 14,26 A12,12 0 0 1 14,2 Z' },
    { id: 'diamond', label: '菱形', svgPath: 'M14,2 L26,14 L14,26 L2,14 Z' },
    { id: 'parallelogram', label: '平行四边形', svgPath: 'M8,4 H26 L20,24 H2 Z' },
];

const hexToRgba = (hex: string, opacity: number): string => {
    if (!hex || !hex.startsWith('#') || hex.length < 7) return hex;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${opacity / 100})`;
};

// 解析节点/时间条填充背景：默认色（未自定义时）也支持调整不透明度
const resolveFillColor = (bgColor: string | undefined, bgOpacity: number, isDark: boolean): string => {
    if (bgColor === 'transparent') return 'transparent';
    if (bgColor) return hexToRgba(bgColor, bgOpacity);
    return hexToRgba(isDark ? '#2d3167' : '#ffffff', bgOpacity);
};

const ICON_PRESETS = ['🔥', '⭐', '📅', '📝', '⚡', '💡', '🎯', '🚀', '📓'];

const selectionBelongsToEditable = (el: HTMLElement | null, range: Range | null) => {
    if (!el || !range) return false;
    return el.contains(range.commonAncestorContainer) || el.contains(range.startContainer) || el.contains(range.endContainer);
};

const hasEditableSelection = (el: HTMLElement | null) => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return false;
    return selectionBelongsToEditable(el, sel.getRangeAt(0));
};

let savedEditableSelection: { el: HTMLElement; range: Range } | null = null;

const saveEditableSelection = (el: HTMLElement | null) => {
    const sel = window.getSelection();
    if (!el || !sel || sel.isCollapsed || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (selectionBelongsToEditable(el, range)) {
        savedEditableSelection = { el, range: range.cloneRange() };
    }
};

const restoreEditableSelection = (el: HTMLElement | null) => {
    if (!el || !savedEditableSelection || savedEditableSelection.el !== el) return false;
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(savedEditableSelection.range.cloneRange());
    return true;
};

const keepEditableSelection = (e: React.MouseEvent, el: HTMLElement | null) => {
    saveEditableSelection(el);
    e.stopPropagation();
    e.preventDefault();
};

const applyFormatToEditable = (el: HTMLElement | null, cmd: string, onWholeText: () => void, onSelectedText: () => void) => {
    if (!hasEditableSelection(el)) restoreEditableSelection(el);
    if (hasEditableSelection(el)) {
        el?.focus();
        restoreEditableSelection(el);
        document.execCommand(cmd, false);
        onSelectedText();
        return;
    }
    onWholeText();
};

const applyTextColorToEditable = (el: HTMLElement | null, color: string | null, onWholeText: () => void, onSelectedText: () => void) => {
    if (!hasEditableSelection(el)) restoreEditableSelection(el);
    if (color && hasEditableSelection(el)) {
        el?.focus();
        restoreEditableSelection(el);
        document.execCommand('foreColor', false, color);
        onSelectedText();
        return;
    }
    onWholeText();
};
const SIDEBAR_CONTEXT_MENU_WIDTH = 140;
const SIDEBAR_CONTEXT_MENU_ESTIMATED_HEIGHT = 118;
const SIDEBAR_CONTEXT_MENU_GAP = 6;
const SIDEBAR_CONTEXT_MENU_PADDING = 8;
const TL_AXIS_Y = 500;
const TL_AXIS_X = 500;
const TL_NODE_SPACING = 240;
const TL_NODE_GAP = 150;
const TL_NODE_WIDTH = 120;
const TL_NODE_HEIGHT = 48;
const TL_AXIS_START_CONTROL = 72;
const TL_AXIS_GROUP_EPSILON = 40;
const TL_CANVAS_W = 6000;
const TL_CANVAS_H = 2000;


const INITIAL_PLAN: GrandPlan = {
    id: '1',
    title: '我的年度计划',
    type: 'tree',
    root: {
        id: 'root-1',
        content: 'XXXX年度目标',
        children: [
            { id: 'c1', content: '职业发展', children: [] },
            { id: 'c2', content: '健康生活', children: [] }
        ]
    }
};

type BranchSide = 'left' | 'right';

const getNextRootChildSide = (children: PlanNode[]): BranchSide => {
    let leftCount = 0;
    let rightCount = 0;

    children.forEach((child, index) => {
        const resolvedSide: BranchSide = child.branchSide || (index % 2 === 0 ? 'right' : 'left');
        if (resolvedSide === 'left') leftCount++;
        else rightCount++;
    });

    return rightCount <= leftCount ? 'right' : 'left';
};

const getTimelineLaneFromSide = (side: TimelineSide | undefined, fallbackIndex: number): TimelineLane => {
    if (side === 'above' || side === 'right') return 'positive';
    if (side === 'below' || side === 'left') return 'negative';
    return fallbackIndex % 2 === 0 ? 'positive' : 'negative';
};

const getTimelineSideFromLane = (lane: TimelineLane, layout: 'horizontal' | 'vertical' = 'horizontal'): TimelineSide => {
    if (layout === 'vertical') return lane === 'positive' ? 'right' : 'left';
    return lane === 'positive' ? 'above' : 'below';
};

const normalizeTimelineNodes = (children: PlanNode[], layout: 'horizontal' | 'vertical' = 'horizontal'): PlanNode[] => {
    const rawPositions = children.map((node, idx) => Math.round(node.timelinePos ?? node.timelineX ?? (240 + idx * TL_NODE_SPACING)));
    const sortedPositions = [...new Set(rawPositions)].sort((a, b) => a - b);
    const posMap = new Map<number, number>();
    sortedPositions.forEach((pos) => {
        const previous = [...posMap.values()].find(groupPos => Math.abs(groupPos - pos) <= TL_AXIS_GROUP_EPSILON);
        posMap.set(pos, previous ?? pos);
    });

    const laneCounts = new Map<string, number>();
    return children.map((node, idx) => {
        const rawPos = rawPositions[idx];
        const pos = posMap.get(rawPos) ?? rawPos;
        const lane = node.timelineSide
            ? getTimelineLaneFromSide(node.timelineSide, idx)
            : (node.timelineLane || (idx % 2 === 0 ? 'positive' : 'negative'));
        const stackKey = `${pos}:${lane}`;
        const stack = laneCounts.get(stackKey) || 0;
        laneCounts.set(stackKey, stack + 1);
        return {
            ...node,
            timelineX: pos,
            timelinePos: pos,
            timelineLane: lane,
            timelineSide: getTimelineSideFromLane(lane, layout),
            timelineStack: stack,
        };
    });
};

const normalizeGanttBarsForLayout = (plan: GrandPlan): GrandPlan => {
    if (plan.type !== 'gantt') return plan;
    return { ...plan, timelineLayout: plan.timelineLayout === 'vertical' ? 'vertical' : 'horizontal' };
};

const migrateGanttNodeToTableNode = (node: PlanNode): PlanNode => {
    const migratedChildren = node.children.map(migrateGanttNodeToTableNode);
    const {
        ganttColumns,
        ganttCells,
        ganttBarStart,
        ganttBarEnd,
        ganttBars,
        ganttColumnWidths,
        ganttRowHeights,
        ganttHeaderRows,
        ganttHeaderMerges,
        ganttRowMerges,
        ganttRowOrder,
        ganttLabelWidth,
        ganttHeaderHeight,
        ganttHeaderRowHeights,
        ganttBarText,
        ganttRowStyles,
        ganttColStyles,
        ganttHeaderCellStyles,
        ganttHeaderRowStyles,
        ganttRowHeaderCellStyles,
        ganttCornerText,
        ganttVerticalCornerText,
        ganttCornerStyle,
        isGanttRow,
        ...rest
    } = node;

    return {
        ...rest,
        children: migratedChildren,
        tableColumns: node.tableColumns ?? ganttColumns,
        tableCells: node.tableCells ?? ganttCells,
        tableBarStart: node.tableBarStart ?? ganttBarStart,
        tableBarEnd: node.tableBarEnd ?? ganttBarEnd,
        tableBars: node.tableBars ?? ganttBars,
        tableColumnWidths: node.tableColumnWidths ?? ganttColumnWidths,
        tableRowHeights: node.tableRowHeights ?? ganttRowHeights,
        tableHeaderRows: node.tableHeaderRows ?? ganttHeaderRows,
        tableHeaderMerges: node.tableHeaderMerges ?? ganttHeaderMerges,
        tableRowMerges: node.tableRowMerges ?? ganttRowMerges,
        tableRowOrder: node.tableRowOrder ?? ganttRowOrder,
        tableLabelWidth: node.tableLabelWidth ?? ganttLabelWidth,
        tableHeaderHeight: node.tableHeaderHeight ?? ganttHeaderHeight,
        tableHeaderRowHeights: node.tableHeaderRowHeights ?? ganttHeaderRowHeights,
        tableBarText: node.tableBarText ?? ganttBarText,
        tableRowStyles: node.tableRowStyles ?? ganttRowStyles,
        tableColStyles: node.tableColStyles ?? ganttColStyles,
        tableHeaderCellStyles: node.tableHeaderCellStyles ?? ganttHeaderCellStyles,
        tableHeaderRowStyles: node.tableHeaderRowStyles ?? ganttHeaderRowStyles,
        tableRowHeaderCellStyles: node.tableRowHeaderCellStyles ?? ganttRowHeaderCellStyles,
        tableCornerText: node.tableCornerText ?? ganttCornerText,
        tableVerticalCornerText: node.tableVerticalCornerText ?? ganttVerticalCornerText,
        tableCornerStyle: node.tableCornerStyle ?? ganttCornerStyle,
        isTableRow: node.isTableRow ?? isGanttRow,
    };
};

const normalizeTablePlanForStorage = (plan: GrandPlan): GrandPlan => {
    if (plan.type !== 'table') return plan;
    const { calendarGrid: _calendarGrid, ...rest } = plan as GrandPlan & { calendarGrid?: unknown };
    return {
        ...rest,
        timelineLayout: plan.timelineLayout === 'vertical' ? 'vertical' : 'horizontal',
        root: migrateGanttNodeToTableNode(plan.root),
    };
};

const normalizePlanForStorage = (plan: GrandPlan): GrandPlan => {
    if (plan.type === 'timeline-axis') {
        const layout = plan.timelineLayout === 'vertical' ? 'vertical' : 'horizontal';
        return {
            ...plan,
            timelineLayout: layout,
            root: { ...plan.root, children: normalizeTimelineNodes(plan.root.children, layout) },
        };
    }
    if (plan.type === 'gantt') return normalizeGanttBarsForLayout(plan);
    if (plan.type === 'table') return normalizeTablePlanForStorage(plan);
    if (plan.type === 'tree' || plan.type === 'timeline') return { ...plan, root: normalizeRootChildSides(plan.root) };
    return plan;
};

const flattenPlanNodes = (root: PlanNode): PlanNode[] => {
    const result: PlanNode[] = [];
    const visit = (node: PlanNode) => {
        result.push(node);
        node.children.forEach(visit);
    };
    visit(root);
    return result;
};


const normalizeRootChildSides = (root: PlanNode): PlanNode => {
    let leftCount = 0;
    let rightCount = 0;
    let changed = false;

    const normalizedChildren = root.children.map((child) => {
        const side: BranchSide = child.branchSide || (rightCount <= leftCount ? 'right' : 'left');

        if (!child.branchSide) {
            changed = true;
        }

        if (side === 'left') leftCount++;
        else rightCount++;

        return child.branchSide === side ? child : { ...child, branchSide: side };
    });

    return changed ? { ...root, children: normalizedChildren } : root;
};

interface TreeNodeProps {
    node: PlanNode;
    isRoot: boolean;
    rootNodeId: string;
    forcedSide?: BranchSide;
    onUpdate: (id: string, content: string) => void;
    onAdd: (id: string) => void;
    onDuplicate: (id: string) => void;
    onDelete: (id: string) => void;
    onColorChange: (id: string, bg: string, border: string, text?: string) => void;
    onStyleChange: (id: string, style: Partial<NodeStyle>) => void;
    onStatusChange: (id: string, status: NodeStatus | undefined) => void;
    onMove: (draggedId: string, targetId: string, position: 'before' | 'after' | 'child' | 'parent', rootSide?: BranchSide) => void;
    onMoveMulti?: (ids: Set<string>, targetId: string, position: 'before' | 'after' | 'child', rootSide?: BranchSide) => void;
    onOpenPopover: (id: string, event: React.MouseEvent) => void;
    onEditAttachment: (id: string) => void;
    selectedNodeId: string | null;
    selectedNodeIds?: Set<string>;
    hoveredNodeId?: string | null;
    onSelectNode: (id: string, ctrlKey?: boolean) => void;
    onClearSelection?: () => void;
    nodeStatsMap?: Record<string, NodeStats>;
    planId?: string;
    onNavigate?: (date: string) => void;
    isDark?: boolean;
    isDraggingAnyNode?: boolean;
    onDragStateChange?: (dragging: boolean) => void;
    isVerticalMindMap?: boolean;
}

const TreeNode: React.FC<TreeNodeProps> = ({ node, isRoot, rootNodeId, forcedSide, onUpdate, onAdd, onDuplicate, onDelete, onColorChange, onStyleChange, onStatusChange, onMove, onMoveMulti, onOpenPopover, onEditAttachment, selectedNodeId, selectedNodeIds, hoveredNodeId, onSelectNode, onClearSelection, nodeStatsMap, planId, onNavigate, isDark, isDraggingAnyNode, onDragStateChange, isVerticalMindMap = false }) => {
    const [dragOverPos, setDragOverPos] = useState<'top' | 'bottom' | 'center' | 'parent-left' | 'parent-right' | 'root-left' | 'root-right' | null>(null);
    const [isHovering, setIsHovering] = useState(false);
    const [showToolbar, setShowToolbar] = useState(false);
    const [toolbarPanel, setToolbarPanel] = useState<string | null>(null);
    const [showStatusPop, setShowStatusPop] = useState(false);
    const [linkedTasksExpanded, setLinkedTasksExpanded] = useState(false);
    const contentRef = useRef<HTMLDivElement>(null);
    const lastPointerDownTarget = useRef<EventTarget | null>(null);
    const wasDragging = useRef(false);
    const suppressNextClickAfterDrop = useRef(false);
    const effectiveSide: BranchSide = forcedSide || node.branchSide || 'right';
    const isPrimarySelected = selectedNodeId === node.id;
    const isSelected = selectedNodeIds ? selectedNodeIds.has(node.id) : (selectedNodeId === node.id);
    const isKeyboardFocused = hoveredNodeId === node.id;
    const isMultiSelected = false; // All multi-selected nodes are now fully 'selected'

    useEffect(() => {
        if (!isPrimarySelected) { setShowToolbar(false); setToolbarPanel(null); }
    }, [isPrimarySelected]);
    useEffect(() => {
        if (selectedNodeId === null) setDragOverPos(null);
    }, [selectedNodeId]);
    useEffect(() => {
        if (!isDraggingAnyNode) {
            setDragOverPos(null);
        }
    }, [isDraggingAnyNode]);
    const nodeStats = (nodeStatsMap && planId) ? nodeStatsMap[`${planId}:${node.id}`] : undefined;

    const s = node.style || {};
    const shape = s.shape || 'rounded';
    const bgColor = s.backgroundColor;
    const borderColor = s.borderColor;
    const bgOpacity = s.bgOpacity ?? 100;
    const borderOpacity = s.borderOpacity ?? 100;
    const textOpacity = s.textOpacity ?? 100;
    const borderWidthVal = s.borderWidth ?? 2;
    const borderStyleVal = (s.borderStyle || 'solid') as React.CSSProperties['borderStyle'];
    const fontSizeVal = s.fontSize ?? 14;
    const textAlignVal = (s.textAlign || 'center') as React.CSSProperties['textAlign'];
    const needsClipPath = shape === 'diamond' || shape === 'parallelogram';

    const getShapeCSS = (): React.CSSProperties => {
        switch (shape) {
            case 'rect': return { borderRadius: 0 };
            case 'pill': return { borderRadius: 999 };
        case 'circle': return { borderRadius: '50%', minWidth: 70, minHeight: 70, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' };
        case 'diamond': return { minWidth: 120, minHeight: 56, padding: '16px 34px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' };
        case 'parallelogram': return { minWidth: 120, minHeight: 48, padding: '10px 34px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' };
            default: return {};
        }
    };

    const shapeStrokeDasharray = borderStyleVal === 'dashed' ? '8 5' : borderStyleVal === 'dotted' ? '2 5' : undefined;
    const clipShapePoints = shape === 'diamond'
        ? '50,2 98,50 50,98 2,50'
        : '14,2 98,2 86,98 2,98';
    const clipShapeBorder = borderColor === 'transparent' ? 'transparent' : (borderColor ? hexToRgba(borderColor, borderOpacity) : 'var(--ink)');
    const clipShapeBg = resolveFillColor(bgColor, bgOpacity, !!isDark);
    const clipShapeFocusBorder = isDark ? '#ffffff' : '#000000';
    const clipShapeSelectedBorder = clipShapeBorder;

    const handleStyleUpdate = (partial: Partial<NodeStyle>) => onStyleChange(node.id, partial);

    const startResizeNode = (e: React.PointerEvent<HTMLDivElement>, direction: ResizeDirection) => {
        e.stopPropagation();
        e.preventDefault();
        const contentEl = (e.currentTarget as HTMLDivElement).parentElement as HTMLElement;
        const rect = contentEl.getBoundingClientRect();
        const scaleX = rect.width / Math.max(contentEl.offsetWidth, 1);
        const scaleY = rect.height / Math.max(contentEl.offsetHeight, 1);
        const startX = e.clientX;
        const startY = e.clientY;
        const startW = contentEl.offsetWidth ?? (s.width || 0);
        const startH = contentEl.offsetHeight ?? (s.height || 0);
        let lastW = startW;
        let lastH = startH;
        let raf = 0;
        const updateSize = () => handleStyleUpdate({ width: Math.round(lastW), height: Math.round(lastH), resizeX: 0, resizeY: 0 });
        const onMove = (ev: PointerEvent) => {
            if (ev.buttons === 0) { onUp(); return; }
            const dx = (ev.clientX - startX) / Math.max(scaleX, 0.01);
            const dy = (ev.clientY - startY) / Math.max(scaleY, 0.01);
            if (direction.includes('e')) lastW = Math.max(MIN_NODE_WIDTH, startW + dx);
            if (direction.includes('w')) lastW = Math.max(MIN_NODE_WIDTH, startW - dx);
            if (direction.includes('s')) lastH = Math.max(MIN_NODE_HEIGHT, startH + dy);
            if (direction.includes('n')) lastH = Math.max(MIN_NODE_HEIGHT, startH - dy);
            if (!raf) {
                raf = requestAnimationFrame(() => {
                    raf = 0;
                    updateSize();
                });
            }
        };
        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            if (raf) cancelAnimationFrame(raf);
            updateSize();
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    };

    const focusEditor = (selectAll = true) => {
        if (!contentRef.current) return;
        contentRef.current.contentEditable = 'true';
        contentRef.current.focus();
        if (selectAll) {
            const range = document.createRange();
            range.selectNodeContents(contentRef.current);
            const sel = window.getSelection();
            sel?.removeAllRanges();
            sel?.addRange(range);
        }
    };

    const blurEditor = () => {
        if (!contentRef.current) return;
        contentRef.current.blur();
        contentRef.current.contentEditable = 'false';
    };

    const handleFormat = (cmd: string) => {
        if (!contentRef.current) return;
        const wholeText = () => {
            const next = cmd === 'bold' ? { fontWeight: s.fontWeight === 'bold' ? 'normal' : 'bold' }
                : cmd === 'italic' ? { fontStyle: s.fontStyle === 'italic' ? 'normal' : 'italic' }
                : cmd === 'underline' ? { textDecoration: s.textDecoration === 'underline' ? 'none' : 'underline' }
                : { textDecoration: s.textDecoration === 'line-through' ? 'none' : 'line-through' };
            handleStyleUpdate(next as Partial<NodeStyle>);
        };
        applyFormatToEditable(contentRef.current, cmd, wholeText, () => onUpdate(node.id, contentRef.current!.innerHTML));
    };

    // Color palette rendered in 2 rows of 9
    const COLOR_ROWS = [NODE_COLORS.slice(0, 9), NODE_COLORS.slice(9)];

    const ColorSwatch = ({ color, selected, onClick, nullTitle, nullGradient }: { color: string | null; selected?: boolean; onClick: () => void; nullTitle?: string; nullGradient?: string }) => (
        <div onClick={onClick} title={color || nullTitle || '透明'} style={{
            width: 18, height: 18, borderRadius: 3, cursor: 'pointer', flexShrink: 0,
            background: color || nullGradient || 'transparent',
            border: selected ? '2px solid var(--primary-color)' : '1.5px solid rgba(0,0,0,0.15)',
            position: 'relative', overflow: color === null ? 'hidden' : undefined,
            outline: selected ? '1px solid var(--primary-color)' : undefined, outlineOffset: selected ? 1 : undefined,
        }}>
            {color === null && <div style={{ position: 'absolute', inset: 0, background: nullGradient || 'linear-gradient(to bottom right, transparent calc(50% - 0.8px), #e74c3c, #e74c3c calc(50% + 0.8px), transparent calc(50% + 1.6px))' }} />}
        </div>
    );

    const panelBg = isDark ? '#1e2340' : '#ffffff';
    const panelBorder = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.1)';
    const labelStyle: React.CSSProperties = { fontSize: 10, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 5 };

    const ColorPanel = ({ which }: { which: 'fill' | 'border' | 'text' }) => {
        const current = which === 'fill' ? bgColor : which === 'border' ? borderColor : s.textColor;
        const opacity = which === 'fill' ? bgOpacity : borderOpacity;
        return (
            <div>
                <div style={labelStyle}>{which === 'fill' ? '填充颜色' : which === 'border' ? '边框颜色' : '文字颜色'}</div>
                {COLOR_ROWS.map((row, ri) => (
                    <div key={ri} style={{ display: 'flex', gap: 3, marginBottom: 3 }}>
                        {row.map((c, ci) => {
                            if (which === 'text' && c === null) {
                                const isDefault = !current || current === 'transparent';
                                return (
                                    <div key={ci} title="默认（主题色）" onClick={() => applyTextColorToEditable(contentRef.current, null, () => handleStyleUpdate({ textColor: undefined } as any), () => onUpdate(node.id, contentRef.current!.innerHTML))}
                                        style={{
                                            width: 18, height: 18, borderRadius: 3, cursor: 'pointer', flexShrink: 0,
                                            background: 'linear-gradient(135deg, transparent 45%, var(--text-color) 46%, var(--text-color) 54%, transparent 55%)',
                                            border: isDefault ? '2px solid var(--primary-color)' : '1.5px solid rgba(0,0,0,0.15)',
                                            position: 'relative', overflow: 'hidden',
                                            outline: isDefault ? '1px solid var(--primary-color)' : undefined, outlineOffset: isDefault ? 1 : undefined,
                                        }}
                                    />
                                );
                            }
                            return (
                                <ColorSwatch key={ci} color={c} selected={c === null ? (current === 'transparent' || !current) : current === c}
                                    nullTitle={which === 'fill' ? '默认（背景色）' : which === 'border' ? '默认（边框）' : '默认（主题色）'}
                                    nullGradient={which === 'fill' ? 'linear-gradient(135deg, transparent 45%, var(--node-fill-default, #fff) 46%, var(--node-fill-default, #fff) 54%, transparent 55%)' : which === 'border' ? 'linear-gradient(135deg, transparent 45%, var(--border-color) 46%, var(--border-color) 54%, transparent 55%)' : undefined}
                                    onClick={() => {
                                        if (which === 'fill') handleStyleUpdate({ backgroundColor: c === null ? undefined : (c || undefined) });
                                        else if (which === 'border') handleStyleUpdate({ borderColor: c === null ? 'transparent' : (c || undefined) });
                                        else if (c) applyTextColorToEditable(contentRef.current, c, () => handleStyleUpdate({ textColor: c }), () => onUpdate(node.id, contentRef.current!.innerHTML));
                                    }}
                                />
                            );
                        })}
                    </div>
                ))}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
                    <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>自定义</span>
                    <input type="color" value={current || (which === 'text' ? '#000000' : which === 'fill' ? '#ffffff' : '#3498db')}
                        onChange={e => {
                            if (which === 'fill') handleStyleUpdate({ backgroundColor: e.target.value });
                            else if (which === 'border') handleStyleUpdate({ borderColor: e.target.value });
                            else applyTextColorToEditable(contentRef.current, e.target.value, () => handleStyleUpdate({ textColor: e.target.value }), () => onUpdate(node.id, contentRef.current!.innerHTML));
                        }}
                        style={{ width: 22, height: 18, border: 'none', padding: 0, borderRadius: 3, cursor: 'pointer' }}
                    />
                </div>
                <div style={{ marginTop: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', ...labelStyle, marginBottom: 6 }}>
                        <span>{which === 'text' ? '文字不透明度' : '不透明度'}</span><span>{which === 'text' ? `${textOpacity}%` : `${opacity}%`}</span>
                    </div>
                    {/* Custom slider: getBoundingClientRect gives viewport coords, works correctly inside scale() transforms */}
                    <div
                        style={{ height: 4, borderRadius: 2, background: isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.1)',
                            cursor: 'pointer', position: 'relative', userSelect: 'none' }}
                        onPointerDown={e => {
                            e.stopPropagation(); e.preventDefault();
                            (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                            const rect = e.currentTarget.getBoundingClientRect();
                            const pct = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                            handleStyleUpdate(which === 'fill' ? { bgOpacity: pct } : which === 'border' ? { borderOpacity: pct } : { textOpacity: pct });
                        }}
                        onPointerMove={e => {
                            if (e.buttons !== 1) return;
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            const pct = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                            handleStyleUpdate(which === 'fill' ? { bgOpacity: pct } : which === 'border' ? { borderOpacity: pct } : { textOpacity: pct });
                        }}
                        onPointerUp={e => { (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId); }}
                    >
                        <div style={{ height: '100%', width: `${which === 'text' ? textOpacity : opacity}%`, background: 'var(--primary-color)', borderRadius: 2, pointerEvents: 'none' }} />
                        <div style={{ position: 'absolute', top: '50%', left: `${which === 'text' ? textOpacity : opacity}%`, transform: 'translate(-50%, -50%)',
                            width: 10, height: 10, borderRadius: '50%', background: 'var(--primary-color)',
                            border: '2px solid #fff', boxShadow: '0 1px 3px rgba(0,0,0,0.3)', pointerEvents: 'none' }} />
                    </div>
                </div>
                {which === 'border' && (
                    <>
                        <div style={{ ...labelStyle, marginTop: 8 }}>线条粗细</div>
                        <div style={{ display: 'flex', gap: 4 }}>
                            {[1, 2, 3, 4].map(w => (
                                <button key={w} onClick={() => handleStyleUpdate({ borderWidth: w })}
                                    style={{ flex: 1, minWidth: 0, padding: '5px 0', borderRadius: 4, border: '1px solid', fontSize: 10, cursor: 'pointer',
                                        borderColor: borderWidthVal === w ? 'var(--primary-color)' : 'var(--border-color)',
                                        background: borderWidthVal === w ? 'var(--active-bg)' : 'transparent',
                                        color: 'var(--text-color)' }}>
                                    {w}px
                                </button>
                            ))}
                        </div>
                        <div style={{ ...labelStyle, marginTop: 8 }}>线条样式</div>
                        <div style={{ display: 'flex', gap: 4 }}>
                            {([['solid','——'],['dashed','- - -'],['dotted','· · ·']] as const).map(([v, icon]) => (
                                <button key={v} onClick={() => handleStyleUpdate({ borderStyle: v })}
                                    style={{ flex: 1, minWidth: 0, padding: '6px 0', borderRadius: 4, border: '1px solid', fontSize: 10, cursor: 'pointer', letterSpacing: 1,
                                        borderColor: borderStyleVal === v ? 'var(--primary-color)' : 'var(--border-color)',
                                        background: borderStyleVal === v ? 'var(--active-bg)' : 'transparent',
                                        color: 'var(--text-color)' }}>
                                    {icon}
                                </button>
                            ))}
                        </div>
                    </>
                )}
            </div>
        );
    };

    // Sync content if changed externally (e.g. undo/redo or initial load)
    useEffect(() => {
        if (contentRef.current && contentRef.current.innerHTML !== node.content) {
            contentRef.current.innerHTML = node.content;
        }
        if (contentRef.current) contentRef.current.contentEditable = 'false';
    }, [node.content, node.id]);

    const handleOpenAttachment = async (e: React.MouseEvent) => {
        e.stopPropagation();
        if (!node.attachment) return;
        
        if (node.attachment.type === 'file') {
            if (window.electronAPI?.openPath) {
                const res = await window.electronAPI.openPath(node.attachment.path);
                if (!res.success) {
                    alert(`打开文件失败: ${res.error}`);
                }
            } else {
                alert("网页版暂不支持打开本地文件，请使用桌面版客户端。");
            }
        } else {
            window.open(node.attachment.path, '_blank');
        }
    };

    const handleDragStart = (e: React.DragEvent) => {
        if (isRoot) {
            e.preventDefault();
            return;
        }
        wasDragging.current = true;
        onDragStateChange?.(true);

        // Make the dragged node the primary selection if it's part of the multi-selection
        if (selectedNodeIds && selectedNodeIds.has(node.id)) {
            onSelectNode(node.id, false);
        }

        e.dataTransfer.setData('nodeId', node.id);
        e.dataTransfer.effectAllowed = 'move';
        const transparentDragImage = document.createElement('canvas');
        transparentDragImage.width = 1;
        transparentDragImage.height = 1;
        e.dataTransfer.setDragImage(transparentDragImage, 0, 0);
        e.stopPropagation();
    };

    const handleDragEnd = () => {
        setDragOverPos(null);
        onDragStateChange?.(false);
        if (onClearSelection) onClearSelection();
    };

    const getDropSide = (clientX: number, target: EventTarget | null): BranchSide => {
        const content = (target as HTMLElement | null)?.closest('.node-content') as HTMLElement | null;
        if (!content) return effectiveSide;
        const rect = content.getBoundingClientRect();
        return clientX < rect.left + rect.width / 2 ? 'left' : 'right';
    };
    const getVerticalDropPos = (e: React.DragEvent): NonNullable<typeof dragOverPos> => {
        const content = (e.target as HTMLElement | null)?.closest('.node-content') as HTMLElement | null;
        const rect = (content || e.currentTarget as HTMLElement).getBoundingClientRect();
        const xRatio = (e.clientX - rect.left) / Math.max(rect.width, 1);
        const yRatio = (e.clientY - rect.top) / Math.max(rect.height, 1);

        if (isRoot) return yRatio < 0.5 ? 'root-left' : 'root-right';
        if (xRatio < 0.25) return 'top';
        if (xRatio > 0.75) return 'bottom';

        const isAboveRootBranch = effectiveSide === 'left';
        if (yRatio < 0.5) return isAboveRootBranch ? 'center' : 'parent-left';
        return isAboveRootBranch ? 'parent-left' : 'center';
    };
    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault(); // Allow drop
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'move';

        if (isVerticalMindMap) {
            setDragOverPos(getVerticalDropPos(e));
            return;
        }

        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const x = e.clientX - rect.left;

        if (isRoot) {
            setDragOverPos(x < rect.width * 0.5 ? 'root-left' : 'root-right');
            return;
        }

        const y = e.clientY - rect.top;
        const height = rect.height;
        const side = getDropSide(e.clientX, e.target);

        // Near the side facing the root: dragged node becomes target's parent.
        // Near the outer side: dragged node becomes target's child.
        // Top/Bottom zones keep sibling insertion.
        if (y < height * 0.25) {
            setDragOverPos('top');
        } else if (y > height * 0.75) {
            setDragOverPos('bottom');
        } else if (side !== effectiveSide) {
            setDragOverPos(`parent-${side}` as 'parent-left' | 'parent-right');
        } else {
            setDragOverPos('center');
        }
    };

    const handleDragLeave = (e: React.DragEvent) => {
        // Prevent flickering by checking if we really left the element
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDragOverPos(null);
    };


    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        suppressNextClickAfterDrop.current = true;
        window.setTimeout(() => {
            suppressNextClickAfterDrop.current = false;
        }, 150);
        setDragOverPos(null);
        onDragStateChange?.(false);

        const draggedId = e.dataTransfer.getData('nodeId');
        if (!draggedId || draggedId === node.id) return;

        if (isRoot) {
            const rootSide = isVerticalMindMap
                ? (getVerticalDropPos(e) === 'root-left' ? 'left' : 'right')
                : getDropSide(e.clientX, e.target);
            // Batch move: dragged node is part of a multi-selection
            if (selectedNodeIds && selectedNodeIds.size > 1 && selectedNodeIds.has(draggedId) && onMoveMulti) {
                onMoveMulti(new Set(selectedNodeIds), node.id, 'child', rootSide);
            } else {
                onMove(draggedId, node.id, 'child', rootSide);
            }
            return;
        }

        let position: 'before' | 'after' | 'child' | 'parent' = 'child';
        if (isVerticalMindMap) {
            const dropPos = getVerticalDropPos(e);
            if (dropPos === 'top') position = 'before';
            else if (dropPos === 'bottom') position = 'after';
            else if (dropPos === 'parent-left') position = 'parent';
            else position = 'child';
        } else {
            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
            const y = e.clientY - rect.top;
            const height = rect.height;
            const side = getDropSide(e.clientX, e.target);
            if (y < height * 0.25) {
                position = 'before';
            } else if (y > height * 0.75) {
                position = 'after';
            } else if (side !== effectiveSide) {
                position = 'parent';
            }
        }
        // Batch move
        if (position !== 'parent' && selectedNodeIds && selectedNodeIds.size > 1 && selectedNodeIds.has(draggedId) && onMoveMulti) {
            onMoveMulti(new Set(selectedNodeIds), node.id, position, effectiveSide);
        } else if (typeof onMove === 'function') {
            onMove(draggedId, node.id, position, effectiveSide);
        } else {
            console.error("onMove is not a function", onMove);
        }
    };
    // 待选节点（拖拽落点）指示：纯虚线，无填充、无阴影、无发光。深色白 / 浅色黑
    const dropIndicatorColor = isDark ? '#ffffff' : '#000000';
    const showLeftDropIndicator = dragOverPos === 'root-left'
        || dragOverPos === 'parent-left'
        || (dragOverPos === 'center' && effectiveSide === 'left');
    const dropIndicatorStyle: React.CSSProperties | null = dragOverPos === null ? null : {
        position: 'absolute',
        pointerEvents: 'none',
        zIndex: 80,
        ...(isVerticalMindMap
            ? (dragOverPos === 'top'
                ? { top: -5, bottom: -5, left: -5, borderLeft: `2px dashed ${dropIndicatorColor}` }
                : dragOverPos === 'bottom'
                    ? { top: -5, bottom: -5, right: -5, borderRight: `2px dashed ${dropIndicatorColor}` }
                    : dragOverPos === 'root-left' || (dragOverPos === 'center' && effectiveSide === 'left') || (dragOverPos === 'parent-left' && effectiveSide !== 'left')
                        ? { top: -5, left: -5, right: -5, borderTop: `2px dashed ${dropIndicatorColor}` }
                        : { bottom: -5, left: -5, right: -5, borderBottom: `2px dashed ${dropIndicatorColor}` })
            : (dragOverPos === 'top'
                ? { top: -3, left: -3, right: -3, borderTop: `2px dashed ${dropIndicatorColor}` }
                : dragOverPos === 'bottom'
                    ? { bottom: -3, left: -3, right: -3, borderBottom: `2px dashed ${dropIndicatorColor}` }
                    : showLeftDropIndicator
                        ? { top: -5, bottom: -5, left: -5, borderLeft: `2px dashed ${dropIndicatorColor}` }
                        : { top: -5, bottom: -5, right: -5, borderRight: `2px dashed ${dropIndicatorColor}` })),
    };

    const nodeContentStyle: React.CSSProperties = {
        ...getShapeCSS(),
        // 用户/桌宠显式设置的节点颜色（填充/边框/文字）在白天与黑夜模式下都照常应用，不被覆盖；
        // 未设置颜色时，默认固定为白色填充、黑色边框、黑色文字，且不随黑白主题变换
        backgroundColor: needsClipPath ? 'transparent' : resolveFillColor(bgColor, bgOpacity, !!isDark),
        borderColor: needsClipPath ? 'transparent' : (borderColor === 'transparent' ? 'transparent' : (borderColor ? hexToRgba(borderColor, borderOpacity) : 'var(--ink)')),
        borderWidth: needsClipPath ? 0 : borderWidthVal,
        borderStyle: needsClipPath ? 'none' : borderStyleVal,
        color: s.textColor || 'var(--ink)',
        cursor: isRoot ? 'default' : 'grab',
        position: 'relative',
        transform: (s.resizeX || s.resizeY) ? `translate(${s.resizeX || 0}px, ${s.resizeY || 0}px)` : undefined,
        overflow: 'visible',
        ...(s.width ? { width: s.width } : {}),
        ...(s.height ? { height: s.height } : {}),
        ...(needsClipPath ? { boxShadow: 'none' } : {}),
    };

    const TB_BTN: React.CSSProperties = {
        height: 28, padding: '0 7px', borderRadius: 6,
        borderWidth: 1, borderStyle: 'solid', borderColor: 'transparent',
        background: 'transparent', cursor: 'pointer', display: 'flex', boxSizing: 'border-box',
        alignItems: 'center', justifyContent: 'center', gap: 3, color: 'var(--text-color)', fontSize: 12, outline: 'none',
    };
    const TB_BTN_ACTIVE: React.CSSProperties = {
        ...TB_BTN, borderColor: 'var(--primary-color)', background: 'var(--active-bg)',
    };
    const PANEL_STYLE: React.CSSProperties = {
        position: 'absolute', top: 'calc(100% + 6px)', left: 0,
        zIndex: 2001, background: panelBg, border: `1px solid ${panelBorder}`, borderRadius: 10,
        boxShadow: '0 8px 24px rgba(0,0,0,0.15)', padding: 12, minWidth: 180,
    };

    const lineColor = borderColor && borderColor !== 'transparent' ? hexToRgba(borderColor, borderOpacity) : undefined;
    const rootChildren = isRoot ? node.children : [];
    const leftRootChildren = isRoot ? rootChildren.filter(c => (c.branchSide || 'right') === 'left') : [];
    const rightRootChildren = isRoot ? rootChildren.filter(c => (c.branchSide || 'right') !== 'left') : [];
    const renderChildren = (children: PlanNode[], side: BranchSide) => (
        <div className={`children-container ${side === 'left' ? 'side-left' : 'side-right'}`}>
            {children.map(child => (
                <TreeNode
                    key={child.id}
                    node={child}
                    isRoot={false}
                    rootNodeId={rootNodeId}
                    forcedSide={side}
                    onUpdate={onUpdate}
                    onAdd={onAdd}
                    onDuplicate={onDuplicate}
                    onDelete={onDelete}
                    onColorChange={onColorChange}
                    onStyleChange={onStyleChange}
                    onStatusChange={onStatusChange}
                    onMove={onMove}
                    onMoveMulti={onMoveMulti}
                    onOpenPopover={onOpenPopover}
                    onEditAttachment={onEditAttachment}
                    selectedNodeId={selectedNodeId}
                    selectedNodeIds={selectedNodeIds}
                    hoveredNodeId={hoveredNodeId}
                    onSelectNode={onSelectNode}
                    onClearSelection={onClearSelection}
                    nodeStatsMap={nodeStatsMap}
                    planId={planId}
                    onNavigate={onNavigate}
                    isDark={isDark}
                    isDraggingAnyNode={isDraggingAnyNode}
                    onDragStateChange={onDragStateChange}
                    isVerticalMindMap={isVerticalMindMap}
                />
            ))}
        </div>
    );

    return (
        <div
            className={`node-wrapper ${effectiveSide === 'left' ? 'node-wrapper-left' : 'node-wrapper-right'}`}
            style={lineColor ? { '--node-line-color': lineColor } as React.CSSProperties : undefined}
            onMouseEnter={() => setIsHovering(true)}
            onMouseLeave={() => setIsHovering(false)}
        >
            {isRoot && leftRootChildren.length > 0 && renderChildren(leftRootChildren, 'left')}
            <div
                className={`node-content ${isSelected ? 'selected' : ''} ${isKeyboardFocused ? 'nav-focus' : ''} ${isMultiSelected ? 'multi-selected' : ''} ${needsClipPath ? 'node-clip-shape' : ''}`}
                data-node-id={node.id}
                style={nodeContentStyle}
                draggable={!isRoot}
                onDragStart={handleDragStart}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onDragEnd={handleDragEnd}
                onClick={(e) => {
                    e.stopPropagation();
                    if (wasDragging.current) { wasDragging.current = false; return; }
                    if (suppressNextClickAfterDrop.current) { suppressNextClickAfterDrop.current = false; return; }
                    onSelectNode(node.id, e.ctrlKey || e.metaKey);
                    if (!e.ctrlKey && !e.metaKey) setToolbarPanel(null);
                    if (isPrimarySelected && lastPointerDownTarget.current === contentRef.current) {
                        requestAnimationFrame(() => focusEditor(false));
                    } else {
                        blurEditor();
                    }
                    lastPointerDownTarget.current = null;
                }}

                onDoubleClick={(e) => {
                    e.stopPropagation();
                    onSelectNode(node.id, false);
                    requestAnimationFrame(() => focusEditor(false));
                }}
            >
                {needsClipPath && (
                    <svg className="node-shape-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                        <polygon
                            points={clipShapePoints}
                            fill={clipShapeBg}
                            stroke={clipShapeBorder}
                            strokeWidth={borderWidthVal}
                            strokeLinejoin="round"
                            strokeDasharray={shapeStrokeDasharray}
                            vectorEffect="non-scaling-stroke"
                        />
                        {isPrimarySelected && (
                            <polygon
                                points={clipShapePoints}
                                fill="none"
                                stroke={clipShapeSelectedBorder}
                                strokeWidth={2}
                                strokeLinejoin="round"
                                vectorEffect="non-scaling-stroke"
                                className="node-shape-selected-ring"
                            />
                        )}
                        {isKeyboardFocused && (
                            <svg x="-7" y="-7" width="114" height="114" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                                <polygon
                                    points={clipShapePoints}
                                    fill="none"
                                    stroke={clipShapeFocusBorder}
                                    strokeWidth={2}
                                    strokeLinejoin="round"
                                    strokeDasharray="4 3"
                                    vectorEffect="non-scaling-stroke"
                                    className="node-shape-focus-ring"
                                />
                            </svg>
                        )}
                    </svg>
                )}
                {dropIndicatorStyle && <div className="node-drop-indicator" style={dropIndicatorStyle} />}
                {/* Node status popover — above node, same sizing as the style toolbar */}
                {isPrimarySelected && showStatusPop && (
                    <div
                        onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}
                        style={{ position: 'absolute', bottom: 'calc(100% + 10px)', left: '50%', transform: 'translateX(-50%)', zIndex: 500, background: panelBg, border: `1px solid ${panelBorder}`, borderRadius: 10, boxShadow: '0 4px 20px rgba(0,0,0,0.14)', padding: '2px 4px', display: 'flex', gap: 0, alignItems: 'center', whiteSpace: 'nowrap', userSelect: 'none' }}
                    >
                        <div style={{ display: 'flex', gap: 4 }}>
                            {(Object.keys(STATUS_META) as NodeStatus[]).map(st => {
                                const active = node.status === st;
                                const c = STATUS_META[st].color;
                                return (
                                    <button
                                        key={st}
                                        style={{
                                            ...TB_BTN,
                                            borderRadius: 999,
                                            padding: '0 11px',
                                            gap: 4,
                                            color: active ? c : 'var(--text-color)',
                                            borderColor: active ? c : 'transparent',
                                            background: active ? hexToRgba(c, 12) : 'transparent',
                                        }}
                                        onClick={() => onStatusChange(node.id, active ? undefined : st)}
                                        title={STATUS_META[st].label}
                                    >
                                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: c, display: 'inline-block', flexShrink: 0 }} />
                                        {STATUS_META[st].label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}
                {/* Floating toolbar — inside node-content so .node-content check prevents canvas pan */}
                {isPrimarySelected && showToolbar && (
                    <div
                        style={{ position: 'absolute', bottom: 'calc(100% + 10px)', left: '50%', transform: 'translateX(-50%)',
                            zIndex: 500, background: panelBg, border: `1px solid ${panelBorder}`, borderRadius: 10,
                            boxShadow: '0 4px 20px rgba(0,0,0,0.14)', padding: '2px 4px',
                            display: 'flex', gap: 0, alignItems: 'center', whiteSpace: 'nowrap', userSelect: 'none' }}
                        onMouseDown={e => keepEditableSelection(e, contentRef.current)}
                        onClick={e => { e.stopPropagation(); restoreEditableSelection(contentRef.current); }}
                        onFocus={e => { if ((e.target as HTMLElement).tagName === 'BUTTON') (e.target as HTMLElement).blur(); }}
                    >
                        {/* Shape */}
                        <div style={{ position: 'relative' }}>
                            <button style={toolbarPanel === 'shape' ? TB_BTN_ACTIVE : TB_BTN}
                                onClick={() => setToolbarPanel(p => p === 'shape' ? null : 'shape')} title="节点形状">
                                <svg viewBox="0 0 28 28" width="16" height="16" fill="none"
                                    stroke={isDark ? '#ccc' : '#333'} strokeWidth="2">
                                    <path d={NODE_SHAPES.find(sh => sh.id === shape)?.svgPath || NODE_SHAPES[0].svgPath} />
                                </svg>
                                <span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                            </button>
                            {toolbarPanel === 'shape' && (
                                <div style={PANEL_STYLE} onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                                    <div style={labelStyle}>节点形状</div>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                                        {NODE_SHAPES.map(sh => (
                                            <div key={sh.id} title={sh.label}
                                                onClick={() => { handleStyleUpdate({ shape: sh.id }); setToolbarPanel(null); }}
                                                style={{ width: 50, height: 36, cursor: 'pointer', display: 'flex',
                                                    alignItems: 'center', justifyContent: 'center', borderRadius: 6,
                                                    border: '1.5px solid', borderColor: shape === sh.id ? 'var(--primary-color)' : 'var(--border-color)',
                                                    background: shape === sh.id ? 'var(--active-bg)' : 'transparent' }}>
                                                <svg viewBox="0 0 28 28" width="30" height="22" fill="none"
                                                    stroke={shape === sh.id ? 'var(--primary-color)' : (isDark ? '#aaa' : '#555')} strokeWidth="1.8">
                                                    <path d={sh.svgPath} />
                                                </svg>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                        <div style={{ width: 1, height: 16, background: 'var(--border-color)', margin: '0 2px', flexShrink: 0 }} />
                        {/* Fill */}
                        <div style={{ position: 'relative', width: 'fit-content' }}>
                            <button style={toolbarPanel === 'fill' ? TB_BTN_ACTIVE : TB_BTN}
                                onClick={() => setToolbarPanel(p => p === 'fill' ? null : 'fill')} title="填充颜色">
                                <span style={{ width: 14, height: 14, borderRadius: '50%', display: 'inline-block', flexShrink: 0,
                                    background: resolveFillColor(bgColor, bgOpacity, !!isDark),
                                    border: '1.5px solid var(--border-color)' }} />
                                <span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                            </button>
                            {toolbarPanel === 'fill' && (
                                <div style={PANEL_STYLE} onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                                    <ColorPanel which="fill" />
                                </div>
                            )}
                        </div>
                        {/* Border */}
                        <div style={{ position: 'relative', width: 'fit-content' }}>
                            <button style={toolbarPanel === 'border' ? TB_BTN_ACTIVE : TB_BTN}
                                onClick={() => setToolbarPanel(p => p === 'border' ? null : 'border')} title="边框颜色">
                                <span style={{ width: 18, height: 3, borderRadius: 2, display: 'inline-block', flexShrink: 0,
                                    background: borderColor && borderColor !== 'transparent' ? hexToRgba(borderColor, borderOpacity) : 'var(--primary-color)' }} />
                                <span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                            </button>
                            {toolbarPanel === 'border' && (
                                <div style={PANEL_STYLE} onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                                    <ColorPanel which="border" />
                                </div>
                            )}
                        </div>
                        {/* Text color */}
                        <div style={{ position: 'relative' }}>
                            <button style={toolbarPanel === 'text' ? TB_BTN_ACTIVE : TB_BTN}
                                onClick={() => setToolbarPanel(p => p === 'text' ? null : 'text')} title="文字颜色">
                                <span style={{ fontSize: 13, fontWeight: 700, lineHeight: 1, color: s.textColor || undefined }}>A</span>
                                <span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                            </button>
                            {toolbarPanel === 'text' && (
                                <div style={PANEL_STYLE} onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                                    <ColorPanel which="text" />
                                </div>
                            )}
                        </div>
                        <div style={{ width: 1, height: 16, background: 'var(--border-color)', margin: '0 2px', flexShrink: 0 }} />
                        {/* Font size */}
                        <div style={{ position: 'relative' }}>
                            <button style={toolbarPanel === 'size' ? TB_BTN_ACTIVE : TB_BTN}
                                onClick={() => setToolbarPanel(p => p === 'size' ? null : 'size')} title="字号">
                                <span style={{ minWidth: 20, textAlign: 'center', fontSize: 11, lineHeight: 1 }}>{fontSizeVal}</span>
                                <span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                            </button>
                            {toolbarPanel === 'size' && (
                                <div style={{ ...PANEL_STYLE, minWidth: 90 }} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                                    {FONT_SIZES.map(sz => (
                                        <div key={sz}
                                            onClick={() => { handleStyleUpdate({ fontSize: sz }); setToolbarPanel(null); }}
                                            style={{ padding: '5px 12px', cursor: 'pointer', borderRadius: 6, fontSize: 12,
                                                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                                                background: fontSizeVal === sz ? 'var(--active-bg)' : 'transparent',
                                                color: fontSizeVal === sz ? 'var(--primary-color)' : 'var(--text-color)',
                                                fontWeight: fontSizeVal === sz ? 700 : 400 }}>
                                            <span>{sz}</span>
                                            {fontSizeVal === sz && <span style={{ fontSize: 10 }}>✓</span>}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                        {/* Format */}
                        <div style={{ position: 'relative' }}>
                            <button style={toolbarPanel === 'format' ? TB_BTN_ACTIVE : TB_BTN}
                                onClick={() => setToolbarPanel(p => p === 'format' ? null : 'format')} title="格式">
                                <span style={{ fontSize: 13, lineHeight: 1 }}>≡</span>
                                <span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                            </button>
                            {toolbarPanel === 'format' && (
                                <div style={PANEL_STYLE} onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                                    <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
                                        {([['bold','B',{fontWeight:'bold'}],['italic','I',{fontStyle:'italic'}],['underline','U',{textDecoration:'underline'}],['strikeThrough','S',{textDecoration:'line-through'}]] as const).map(([cmd, lbl, st]) => (
                                            <button key={cmd} onMouseDown={e => { e.preventDefault(); handleFormat(cmd); }}
                                                style={{ width: 28, height: 28, borderRadius: 6, border: '1px solid var(--border-color)', background: 'var(--hover-bg)', cursor: 'pointer', fontSize: 12, color: 'var(--text-color)', outline: 'none', ...st }}>
                                                {lbl}
                                            </button>
                                        ))}
                                    </div>
                                    <div style={{ ...labelStyle }}>对齐方式</div>
                                    <div style={{ display: 'flex', gap: 4 }}>
                                        {([['left', <AlignLeft size={13} />,'左对齐'],['center', <AlignCenter size={13} />,'居中'],['right', <AlignRight size={13} />,'右对齐']] as const).map(([v, icon, title]) => (
                                            <button key={v} title={title}
                                                onClick={() => handleStyleUpdate({ textAlign: v })}
                                                style={{ width: 36, height: 28, borderRadius: 6, border: '1px solid', cursor: 'pointer', fontSize: 14, color: 'var(--text-color)', outline: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                    borderColor: textAlignVal === v ? 'var(--primary-color)' : 'var(--border-color)',
                                                    background: textAlignVal === v ? 'var(--active-bg)' : 'transparent' }}>
                                                {icon}
                                            </button>
                                        ))}
                                    </div>
                                    <div style={{ ...labelStyle, marginTop: 8 }}>文字不透明度</div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-secondary)', marginBottom: 6 }}>
                                        <span>文字不透明度</span><span>{textOpacity}%</span>
                                    </div>
                                    <div
                                        style={{ height: 4, borderRadius: 2, background: isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.1)',
                                            cursor: 'pointer', position: 'relative', userSelect: 'none' }}
                                        onPointerDown={e => {
                                            e.stopPropagation(); e.preventDefault();
                                            (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                                            const rect = e.currentTarget.getBoundingClientRect();
                                            const pct = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                                            handleStyleUpdate({ textOpacity: pct });
                                        }}
                                        onPointerMove={e => {
                                            if (e.buttons !== 1) return;
                                            e.stopPropagation();
                                            const rect = e.currentTarget.getBoundingClientRect();
                                            const pct = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                                            handleStyleUpdate({ textOpacity: pct });
                                        }}
                                        onPointerUp={e => { (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId); }}
                                    >
                                        <div style={{ height: '100%', width: `${textOpacity}%`, background: 'var(--primary-color)', borderRadius: 2, pointerEvents: 'none' }} />
                                        <div style={{ position: 'absolute', top: '50%', left: `${textOpacity}%`, transform: 'translate(-50%, -50%)',
                                            width: 10, height: 10, borderRadius: '50%', background: 'var(--primary-color)',
                                            border: '2px solid #fff', boxShadow: '0 1px 3px rgba(0,0,0,0.3)', pointerEvents: 'none' }} />
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                )}
                <div
                    ref={contentRef}
                    id={`node-input-${node.id}`}
                    className="node-input"
                    contentEditable={false}
                    suppressContentEditableWarning={true}
                    onBlur={(e) => { onUpdate(node.id, e.currentTarget.innerHTML); e.currentTarget.contentEditable = 'false'; }}
                    onMouseDown={(e) => { lastPointerDownTarget.current = e.currentTarget; }}
                    onDoubleClick={(e) => {
                        e.stopPropagation();
                        onSelectNode(node.id, false);
                        focusEditor(false);
                    }}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                            e.stopPropagation();
                            if (!e.shiftKey) {
                                e.preventDefault();
                                onUpdate(node.id, e.currentTarget.innerHTML);
                                blurEditor();
                            }
                        }
                    }}
                    style={{ color: 'inherit', minWidth: '50px', outline: 'none', cursor: 'text',
                        whiteSpace: 'pre', fontSize: fontSizeVal, textAlign: textAlignVal, opacity: textOpacity / 100,
                        fontWeight: s.fontWeight, fontStyle: s.fontStyle, textDecoration: s.textDecoration }}
                    dangerouslySetInnerHTML={{ __html: node.content }}
                />
                {node.status && (
                    <div className="node-status-label" style={{ display: 'flex', alignSelf: 'center', alignItems: 'center', justifyContent: 'center', margin: '4px auto 0', padding: '1px 7px', borderRadius: 999, gap: 4, fontSize: 10, fontWeight: 600, letterSpacing: 0.3, color: STATUS_META[node.status!].color, background: '#f1f5f9', border: '1px solid rgba(0,0,0,0.10)' }}>
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: STATUS_META[node.status!].color, display: 'inline-block' }} />
                        {STATUS_META[node.status!].label}
                    </div>
                )}
                {/* Linked tasks popup — width matches node */}
                {isPrimarySelected && nodeStats && nodeStats.total > 0 && (
                    <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, minWidth: 176, marginTop: 6, zIndex: 200, background: isDark ? '#252949' : '#ffffff', border: '1px solid', borderColor: isDark ? '#3b426b' : '#e5e7eb', borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,0.18)', padding: '10px', pointerEvents: 'auto', textAlign: 'left' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, color: isDark ? '#a5b4fc' : '#475569', marginBottom: 6 }}>
                            <span style={{ flex: 1 }}>关联任务 ({nodeStats.completed}/{nodeStats.total} 完成)</span>
                            <button
                                onClick={e => { e.stopPropagation(); setLinkedTasksExpanded(v => !v); }}
                                title={linkedTasksExpanded ? '折叠关联任务' : '展开关联任务'}
                                style={{ width: 18, height: 18, border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', outline: 'none' }}
                            >
                                <SvgIcon src={arrowDownIcon} size={13} style={{ transform: linkedTasksExpanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s', transformOrigin: 'center' }} />
                            </button>
                        </div>
                        <div style={{ height: 3, borderRadius: 2, background: 'var(--gp-linked-task-progress-track)', overflow: 'hidden', marginBottom: linkedTasksExpanded ? 6 : 0 }}>
                            <div style={{ height: '100%', borderRadius: 2, background: 'var(--gp-linked-task-progress-fill)', width: `${(nodeStats.completed / nodeStats.total) * 100}%`, transition: 'width 0.3s ease' }} />
                        </div>
                        {linkedTasksExpanded && nodeStats.linkedTasks.slice(0, 6).map(t => (
                            <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 0', borderTop: `1px solid ${isDark ? '#3b426b' : '#e5e7eb'}` }}>
                                {t.completed ? (
                                    <span style={{ width: 16, height: 16, flexShrink: 0, display: 'inline-block', WebkitMaskImage: `url(${checkmarkCircle03Icon})`, maskImage: `url(${checkmarkCircle03Icon})`, WebkitMaskSize: 'contain', maskSize: 'contain', WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', WebkitMaskPosition: 'center', maskPosition: 'center', backgroundColor: (t.quadrant && QUADRANT_COLORS[t.quadrant]) || '#2ecc71' }} />
                                ) : (
                                    <span style={{ width: 16, height: 16, borderRadius: '50%', border: `2px solid ${(t.quadrant && QUADRANT_COLORS[t.quadrant]) || '#d1d5db'}`, display: 'inline-block', flexShrink: 0 }} />
                                )}
                                <span style={{ flex: 1, fontSize: 11, color: t.completed ? (isDark ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.35)') : (isDark ? '#e2e8f0' : '#1e293b'), overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: t.completed ? 'line-through' : 'none' }}>{t.text}</span>
                                {onNavigate && (
                                    <button onClick={e => { e.stopPropagation(); onNavigate(t.date); }}
                                        style={{ padding: '2px', borderRadius: 4, border: 'none', background: 'transparent', cursor: 'pointer', flexShrink: 0, color: 'var(--primary-color)', display: 'flex', alignItems: 'center', outline: 'none' }}>
                                        <SvgIcon src={linkIcon} size={13} />
                                    </button>
                                )}
                            </div>
                        ))}
                        {linkedTasksExpanded && nodeStats.linkedTasks.length > 6 && (
                            <div style={{ fontSize: 9, color: 'var(--text-secondary)', marginTop: 4, textAlign: 'center' }}>还有 {nodeStats.linkedTasks.length - 6} 项...</div>
                        )}
                    </div>
                )}
                {/* Attachment indicator */}
                {node.attachment && (
                    <div className="node-attachment-indicator" onClick={handleOpenAttachment}
                        title={node.attachment.description || node.attachment.path}
                        style={{ position: 'absolute', top: '-8px', left: '-8px', background: '#fff', border: '1px solid #ccc', borderRadius: '50%', width: '20px', height: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', cursor: 'pointer', zIndex: 5, boxShadow: '0 2px 5px rgba(0,0,0,0.1)' }}>
                        {node.attachment.type === 'file' ? '📂' : '🔗'}
                    </div>
                )}
                <div className="node-actions">
                    {!isRoot && (
                        <button className="node-btn status-handle-btn" onClick={(e) => { e.stopPropagation(); onSelectNode(node.id); setShowToolbar(false); setToolbarPanel(null); setShowStatusPop(v => !v); }} title="节点状态">
                            {node.status ? <span style={{ width: 9, height: 9, borderRadius: '50%', background: STATUS_META[node.status].color, display: 'inline-block' }} /> : <span className="drag-handle" style={{ cursor: 'pointer' }}>⠿</span>}
                        </button>
                    )}
                    <button className="node-btn color-btn" onMouseDown={(e) => keepEditableSelection(e, contentRef.current)} onClick={(e) => { e.stopPropagation(); restoreEditableSelection(contentRef.current); onSelectNode(node.id); setShowStatusPop(false); setShowToolbar(v => !v); setToolbarPanel(null); }} title="更改样式"><SvgIcon src={paintBoardIcon} size={14} /></button>
                    <button className="node-btn attachment-btn" onClick={() => onEditAttachment(node.id)} title="添加/编辑附件"><SvgIcon src={linkIcon} size={14} /></button>
                    {!isRoot && <button className="node-btn copy-node-btn" onClick={(e) => { e.stopPropagation(); onDuplicate(node.id); }} title="复制节点"><SvgIcon src={copyIcon} size={14} /></button>}
                    {!isRoot && (
                        <button className="node-btn delete-node-btn" onClick={() => onDelete(node.id)} title="删除节点">×</button>
                    )}
                </div>
                {/* + button to the right when selected */}
                {(isPrimarySelected || (!isRoot && isHovering)) && (
                    <button className="node-quick-add-btn" onClick={e => { e.stopPropagation(); onAdd(node.id); }}
                        title="添加子节点"
                        style={{
                            position: 'absolute',
                            top: '50%',
                            transform: 'translateY(-50%)',
                            width: 26,
                            height: 26,
                            borderRadius: '50%',
                            background: 'var(--primary-color)',
                            color: 'var(--on-ink)',
                            border: 'none',
                            cursor: 'pointer',
                            fontSize: 18,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            zIndex: 20,
                            boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
                            lineHeight: 1,
                            ...(effectiveSide === 'left'
                                ? { left: 'auto', right: 'calc(100% + 12px)' }
                                : { left: 'calc(100% + 12px)', right: 'auto' }),
                        }}>
                        +
                    </button>
                )}
                {/* Resize handles — hover the border/corners, then drag to resize. */}
                {(isPrimarySelected || isHovering) && nodeResizeHandleDirections.map(direction => (
                    <div
                        key={direction}
                        title="拖拽调整节点大小"
                        onPointerDown={(e) => startResizeNode(e, direction)}
                        style={resizeHandleStyle(direction)}
                    />
                ))}
            </div>
            {isRoot
                ? (rightRootChildren.length > 0 ? renderChildren(rightRootChildren, 'right') : null)
                : (node.children.length > 0 ? renderChildren(node.children, effectiveSide) : null)}
        </div>
    );
};

interface TimelineNodeProps {
    node: PlanNode;
    x: number;
    y: number;
    side: TimelineSide;
    axisY: number;
    axisX?: number;
    layout?: 'horizontal' | 'vertical';
    isDragging: boolean;
    isKeyboardFocused?: boolean;
    onPointerDown: (e: React.PointerEvent, id: string) => void;
    onPointerMove: (e: React.PointerEvent) => void;
    onPointerUp: (e: React.PointerEvent) => void;
    onLinePointerDown: (e: React.PointerEvent, id: string) => void;
    onUpdate: (id: string, content: string) => void;
    onDelete: (id: string) => void;
    onStyleChange: (id: string, style: Partial<NodeStyle>) => void;
    onStatusChange: (id: string, status: NodeStatus | undefined) => void;
    onDuplicate: (id: string) => void;
    onEditAttachment: (id: string) => void;
    selectedNodeId: string | null;
    onSelectNode: (id: string) => void;
    isDark?: boolean;
    nodeStatsMap?: Record<string, NodeStats>;
    planId?: string;
    onNavigate?: (date: string) => void;
}

const TimelineNode: React.FC<TimelineNodeProps> = ({
    node, x, y, side, axisY, axisX = TL_AXIS_X, layout = 'horizontal', isDragging, isKeyboardFocused = false,
    onPointerDown, onPointerMove, onPointerUp, onLinePointerDown, onUpdate, onDelete,
    onStyleChange, onStatusChange, onDuplicate, onEditAttachment,
    selectedNodeId, onSelectNode, isDark,
    nodeStatsMap, planId, onNavigate,
}) => {
    const nodeStats = (nodeStatsMap && planId) ? nodeStatsMap[`${planId}:${node.id}`] : undefined;
    const [showToolbar, setShowToolbar] = useState(false);
    const [toolbarPanel, setToolbarPanel] = useState<'shape' | 'fill' | 'border' | 'text' | 'size' | 'format' | null>(null);
    const [showStatusPop, setShowStatusPop] = useState(false);
    const [linkedTasksExpanded, setLinkedTasksExpanded] = useState(false);
    const [isHovering, setIsHovering] = useState(false);
    const contentRef = useRef<HTMLDivElement>(null);
    const lastPointerDownTarget = useRef<EventTarget | null>(null);
    const isSelected = selectedNodeId === node.id;
    const s = node.style || {};
    const shape = s.shape || 'rounded';
    const bgOpacity = s.bgOpacity ?? 100;
    const borderOpacity = s.borderOpacity ?? 100;
    const textOpacity = s.textOpacity ?? 100;
    const borderWidthVal = s.borderWidth ?? 2;
    const borderStyleVal = (s.borderStyle || 'solid') as React.CSSProperties['borderStyle'];
    const fontSizeVal = s.fontSize ?? 14;
    const textAlignVal = (s.textAlign || 'center') as React.CSSProperties['textAlign'];
    const needsClipPath = shape === 'diamond' || shape === 'parallelogram';
    const nodeBg = resolveFillColor(s.backgroundColor, bgOpacity, !!isDark);
    const nodeBorder = s.borderColor === 'transparent' ? 'transparent' : (s.borderColor ? hexToRgba(s.borderColor, borderOpacity) : 'var(--ink)');
    const nodeText = s.textColor || 'var(--ink)';
    const isVerticalTimeline = layout === 'vertical';
    const nodeW = s.width || TL_NODE_WIDTH;
    const nodeH = s.height || TL_NODE_HEIGHT;
    const visualX = x + (s.resizeX || 0);
    const visualY = y + (s.resizeY || 0);
    const boneLength = isVerticalTimeline
        ? Math.abs(axisX - (side === 'left' ? visualX + nodeW : visualX))
        : Math.abs(axisY - (side === 'above' ? visualY + nodeH : visualY));
    const connectorHitWidth = 14;
    const connectorStyle: React.CSSProperties = isVerticalTimeline ? {
        top: `calc(50% - ${borderWidthVal / 2}px)`,
        height: connectorHitWidth,
        width: boneLength,
        left: side === 'left' ? '100%' : undefined,
        right: side === 'right' ? '100%' : undefined,
        transform: 'none',
        background: 'transparent',
        borderTop: `${borderWidthVal}px ${borderStyleVal} ${nodeBorder}`,
        opacity: borderOpacity / 100,
        cursor: 'ew-resize',
        pointerEvents: 'auto',
    } : {
        left: `calc(50% + ${connectorHitWidth / 2 - borderWidthVal / 2}px)`,
        width: connectorHitWidth,
        height: boneLength,
        top: side === 'above' ? '100%' : undefined,
        bottom: side === 'below' ? '100%' : undefined,
        transform: 'translateX(-50%)',
        background: 'transparent',
        borderLeft: `${borderWidthVal}px ${borderStyleVal} ${nodeBorder}`,
        opacity: borderOpacity / 100,
        cursor: 'ns-resize',
        pointerEvents: 'auto',
    };
    const dotStyle: React.CSSProperties = isVerticalTimeline ? {
        top: '50%',
        left: side === 'left' ? `calc(100% + ${boneLength}px)` : undefined,
        right: side === 'right' ? `calc(100% + ${boneLength}px)` : undefined,
        transform: side === 'right' ? 'translate(50%, -50%)' : 'translate(-50%, -50%)',
    } : {
        left: '50%',
        top: side === 'above' ? `calc(100% + ${boneLength}px)` : undefined,
        bottom: side === 'below' ? `calc(100% + ${boneLength}px)` : undefined,
        transform: side === 'below' ? 'translate(-50%, 50%)' : 'translate(-50%, -50%)',
    };

    useEffect(() => {
        if (!isSelected) { setShowToolbar(false); setToolbarPanel(null); }
    }, [isSelected]);

    useEffect(() => {
        if (contentRef.current && contentRef.current.innerHTML !== node.content) {
            contentRef.current.innerHTML = node.content;
        }
        if (contentRef.current) contentRef.current.contentEditable = 'false';
    }, [node.content, node.id]);

    const getShapeCSS = (): React.CSSProperties => {
        switch (shape) {
            case 'rect': return { borderRadius: 0 };
            case 'pill': return { borderRadius: 999 };
            case 'circle': return { borderRadius: '50%', minWidth: 70, minHeight: 70, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' };
            default: return {};
        }
    };

    const shapeStrokeDasharray = borderStyleVal === 'dashed' ? '8 5' : borderStyleVal === 'dotted' ? '2 5' : undefined;
    const clipShapePoints = shape === 'diamond'
        ? '50,2 98,50 50,98 2,50'
        : '14,2 98,2 86,98 2,98';
    const clipShapeBorder = nodeBorder;
    const clipShapeFocusBorder = isDark ? '#ffffff' : '#000000';

    const focusEditor = (selectAll = false) => {
        if (!contentRef.current) return;
        contentRef.current.contentEditable = 'true';
        contentRef.current.focus();
        const range = document.createRange();
        range.selectNodeContents(contentRef.current);
        range.collapse(!selectAll);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
    };

    const blurEditor = () => {
        if (!contentRef.current) return;
        contentRef.current.blur();
        contentRef.current.contentEditable = 'false';
    };

    const handleStyleUpdate = (partial: Partial<NodeStyle>) => onStyleChange(node.id, partial);

    const startResizeNode = (e: React.PointerEvent<HTMLDivElement>, direction: ResizeDirection) => {
        e.stopPropagation();
        e.preventDefault();
        const contentEl = (e.currentTarget as HTMLDivElement).parentElement as HTMLElement;
        const rect = contentEl.getBoundingClientRect();
        const scaleX = rect.width / Math.max(contentEl.offsetWidth, 1);
        const scaleY = rect.height / Math.max(contentEl.offsetHeight, 1);
        const startX = e.clientX;
        const startY = e.clientY;
        const startW = contentEl.offsetWidth ?? nodeW;
        const startH = contentEl.offsetHeight ?? nodeH;
        let lastW = startW;
        let lastH = startH;
        let raf = 0;
        const updateSize = () => handleStyleUpdate({ width: Math.round(lastW), height: Math.round(lastH), resizeX: 0, resizeY: 0 });
        const onMove = (ev: PointerEvent) => {
            if (ev.buttons === 0) { onUp(); return; }
            const dx = (ev.clientX - startX) / Math.max(scaleX, 0.01);
            const dy = (ev.clientY - startY) / Math.max(scaleY, 0.01);
            if (direction.includes('e')) lastW = Math.max(MIN_NODE_WIDTH, startW + dx);
            if (direction.includes('w')) lastW = Math.max(MIN_NODE_WIDTH, startW - dx);
            if (direction.includes('s')) lastH = Math.max(MIN_NODE_HEIGHT, startH + dy);
            if (direction.includes('n')) lastH = Math.max(MIN_NODE_HEIGHT, startH - dy);
            if (!raf) {
                raf = requestAnimationFrame(() => {
                    raf = 0;
                    updateSize();
                });
            }
        };
        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            if (raf) cancelAnimationFrame(raf);
            updateSize();
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    };

    const colorRows = [NODE_COLORS.slice(0, 9), NODE_COLORS.slice(9)];
    const panelBg = isDark ? '#1e2340' : '#ffffff';
    const panelBorder = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.1)';
    const TB_BTN: React.CSSProperties = {
        height: 28, padding: '0 7px', borderRadius: 6,
        borderWidth: 1, borderStyle: 'solid', borderColor: 'transparent',
        background: 'transparent', cursor: 'pointer', display: 'flex', boxSizing: 'border-box',
        alignItems: 'center', justifyContent: 'center', gap: 3, color: 'var(--text-color)', fontSize: 12, outline: 'none',
    };
    const TB_BTN_ACTIVE: React.CSSProperties = {
        ...TB_BTN, borderColor: 'var(--primary-color)', background: 'var(--active-bg)',
    };
    const PANEL_STYLE: React.CSSProperties = {
        position: 'absolute', top: 'calc(100% + 6px)', left: 0,
        zIndex: 2001, background: panelBg, border: `1px solid ${panelBorder}`, borderRadius: 10,
        boxShadow: '0 8px 24px rgba(0,0,0,0.15)', padding: 12, minWidth: 180,
    };
    const labelStyle: React.CSSProperties = { fontSize: 10, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 5 };

    const handleStyleColorPick = (which: 'fill' | 'border' | 'text', color: string | null) => {
        if (which === 'border') handleStyleUpdate({ borderColor: color === null ? 'transparent' : (color || undefined) });
        else if (which === 'text') applyTextColorToEditable(contentRef.current, color, () => handleStyleUpdate({ textColor: color === null ? undefined : (color || undefined) }), () => onUpdate(node.id, contentRef.current!.innerHTML));
        else handleStyleUpdate({ backgroundColor: color === null ? undefined : (color || undefined) });
    };

    const renderColorPanel = (which: 'fill' | 'border' | 'text') => {
        const sliderBg = isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.1)';
        const current = which === 'fill' ? s.backgroundColor : which === 'border' ? s.borderColor : s.textColor;
        const opacity = which === 'fill' ? bgOpacity : borderOpacity;
        return (
            <div style={PANEL_STYLE} onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                <div style={labelStyle}>{which === 'fill' ? '填充颜色' : which === 'border' ? '边框颜色' : '文字颜色'}</div>
                {colorRows.map((row, ri) => (
                    <div key={ri} style={{ display: 'flex', gap: 3, marginBottom: 3 }}>
                        {row.map((c, ci) => {
                            if (which === 'text' && c === null) {
                                const isDefault = !current || current === 'transparent';
                                return (
                                    <div key={ci} title="默认（主题色）" onClick={() => applyTextColorToEditable(contentRef.current, null, () => handleStyleUpdate({ textColor: undefined } as any), () => onUpdate(node.id, contentRef.current!.innerHTML))}
                                        style={{
                                            width: 18, height: 18, borderRadius: 3, cursor: 'pointer', flexShrink: 0,
                                            background: 'linear-gradient(135deg, transparent 45%, var(--text-color) 46%, var(--text-color) 54%, transparent 55%)',
                                            border: isDefault ? '2px solid var(--primary-color)' : '1.5px solid rgba(0,0,0,0.15)',
                                            position: 'relative', overflow: 'hidden',
                                            outline: isDefault ? '1px solid var(--primary-color)' : undefined, outlineOffset: isDefault ? 1 : undefined,
                                        }}
                                    />
                                );
                            }
                            return (
                                <div key={ci} className="gp-timeline-color-swatch"
                                    title={c === null ? (which === 'fill' ? '默认（背景色）' : which === 'border' ? '默认（边框）' : '默认（主题色）') : c}
                                    style={{ background: c || (which === 'fill' ? 'linear-gradient(135deg, transparent 45%, var(--node-fill-default, #fff) 46%, var(--node-fill-default, #fff) 54%, transparent 55%)' : 'transparent'), border: (c === null ? !current || current === 'transparent' : current === c) ? '2px solid var(--primary-color)' : '1.5px solid rgba(0,0,0,0.15)', outline: (c === null ? !current || current === 'transparent' : current === c) ? '1px solid var(--primary-color)' : undefined, outlineOffset: (c === null ? !current || current === 'transparent' : current === c) ? 1 : undefined }}
                                    onClick={() => handleStyleColorPick(which, c)}>
                                    {c === null && <span />}
                                </div>
                            );
                        })}
                    </div>
                ))}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
                    <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>自定义</span>
                    <input type="color" value={current || (which === 'text' ? '#000000' : which === 'fill' ? '#ffffff' : '#3498db')}
                        onChange={e => handleStyleColorPick(which, e.target.value)}
                        style={{ width: 22, height: 18, border: 'none', padding: 0, borderRadius: 3, cursor: 'pointer' }}
                    />
                </div>
                <div style={{ marginTop: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', ...labelStyle, marginBottom: 6 }}>
                        <span>{which === 'text' ? '文字不透明度' : '不透明度'}</span><span>{which === 'text' ? `${textOpacity}%` : `${opacity}%`}</span>
                    </div>
                    <div
                        style={{ height: 4, borderRadius: 2, background: sliderBg, cursor: 'pointer', position: 'relative', userSelect: 'none' }}
                        onPointerDown={e => {
                            e.stopPropagation(); e.preventDefault();
                            (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                            const rect = e.currentTarget.getBoundingClientRect();
                            const pct = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                            handleStyleUpdate(which === 'fill' ? { bgOpacity: pct } : which === 'border' ? { borderOpacity: pct } : { textOpacity: pct });
                        }}
                        onPointerMove={e => {
                            if (e.buttons !== 1) return;
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            const pct = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                            handleStyleUpdate(which === 'fill' ? { bgOpacity: pct } : which === 'border' ? { borderOpacity: pct } : { textOpacity: pct });
                        }}
                        onPointerUp={e => { (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId); }}
                    >
                        <div style={{ height: '100%', width: `${which === 'text' ? textOpacity : opacity}%`, background: 'var(--primary-color)', borderRadius: 2, pointerEvents: 'none' }} />
                        <div style={{ position: 'absolute', top: '50%', left: `${which === 'text' ? textOpacity : opacity}%`, transform: 'translate(-50%, -50%)',
                            width: 10, height: 10, borderRadius: '50%', background: 'var(--primary-color)', border: '2px solid #fff', boxShadow: '0 1px 3px rgba(0,0,0,0.3)', pointerEvents: 'none' }} />
                    </div>
                </div>
                {which === 'border' && (
                    <>
                        <div style={{ ...labelStyle, marginTop: 8 }}>线条粗细</div>
                        <div style={{ display: 'flex', gap: 4 }}>
                            {[1, 2, 3, 4].map(w => (
                                <button key={w} onClick={() => handleStyleUpdate({ borderWidth: w })}
                                    style={{ flex: 1, minWidth: 0, padding: '5px 0', borderRadius: 4, border: '1px solid', fontSize: 10, cursor: 'pointer',
                                        borderColor: borderWidthVal === w ? 'var(--primary-color)' : 'var(--border-color)',
                                        background: borderWidthVal === w ? 'var(--active-bg)' : 'transparent', color: 'var(--text-color)' }}>
                                    {w}px
                                </button>
                            ))}
                        </div>
                        <div style={{ ...labelStyle, marginTop: 8 }}>线条样式</div>
                        <div style={{ display: 'flex', gap: 4 }}>
                            {([['solid','——'],['dashed','- - -'],['dotted','· · ·']] as const).map(([v, icon]) => (
                                <button key={v} onClick={() => handleStyleUpdate({ borderStyle: v })}
                                    style={{ flex: 1, minWidth: 0, padding: '6px 0', borderRadius: 4, border: '1px solid', fontSize: 10, cursor: 'pointer', letterSpacing: 1,
                                        borderColor: borderStyleVal === v ? 'var(--primary-color)' : 'var(--border-color)',
                                        background: borderStyleVal === v ? 'var(--active-bg)' : 'transparent', color: 'var(--text-color)' }}>
                                    {icon}
                                </button>
                            ))}
                        </div>
                    </>
                )}
            </div>
        );
    };

    const handleFormat = (cmd: string) => {
        if (!contentRef.current) return;
        const wholeText = () => {
            const next = cmd === 'bold' ? { fontWeight: s.fontWeight === 'bold' ? 'normal' : 'bold' }
                : cmd === 'italic' ? { fontStyle: s.fontStyle === 'italic' ? 'normal' : 'italic' }
                : cmd === 'underline' ? { textDecoration: s.textDecoration === 'underline' ? 'none' : 'underline' }
                : { textDecoration: s.textDecoration === 'line-through' ? 'none' : 'line-through' };
            handleStyleUpdate(next as Partial<NodeStyle>);
        };
        applyFormatToEditable(contentRef.current, cmd, wholeText, () => onUpdate(node.id, contentRef.current!.innerHTML));
    };

    return (
        <div
            className={`gp-fishbone-node ${isSelected ? 'is-selected' : ''} ${isKeyboardFocused ? 'is-keyboard-focused' : ''} ${isDragging ? 'is-dragging' : ''}`}
            data-node-id={node.id}
            style={{
                position: 'absolute',
                left: isVerticalTimeline ? (side === 'left' ? x + nodeW : x) : x + nodeW / 2,
                top: isVerticalTimeline ? y + nodeH / 2 : (side === 'above' ? y + nodeH : y),
                width: 'max-content',
                minWidth: nodeW,
                minHeight: nodeH,
                transform: isVerticalTimeline
                    ? (side === 'left' ? 'translate(-100%, -50%)' : 'translateY(-50%)')
                    : (side === 'above' ? 'translate(-50%, -100%)' : 'translateX(-50%)'),
                zIndex: isDragging ? 9999 : isSelected ? 3000 : 10,
            }}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onClick={(e) => {
                e.stopPropagation();
                onSelectNode(node.id);
                if (lastPointerDownTarget.current === contentRef.current) {
                    if (contentRef.current?.contentEditable !== 'true') {
                        requestAnimationFrame(() => focusEditor(false));
                    }
                } else {
                    blurEditor();
                }
                lastPointerDownTarget.current = null;
            }}
        >
            {isSelected && showStatusPop && (
                <div
                    onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}
                    style={{ position: 'absolute', bottom: 'calc(100% + 10px)', left: '50%', transform: 'translateX(-50%)', zIndex: 500, background: panelBg, border: `1px solid ${panelBorder}`, borderRadius: 10, boxShadow: '0 4px 20px rgba(0,0,0,0.14)', padding: '2px 4px', display: 'flex', gap: 0, alignItems: 'center', whiteSpace: 'nowrap', userSelect: 'none' }}
                >
                    <div style={{ display: 'flex', gap: 4 }}>
                        {(Object.keys(STATUS_META) as NodeStatus[]).map(st => {
                            const active = node.status === st;
                            const c = STATUS_META[st].color;
                            return (
                                <button
                                    key={st}
                                    style={{
                                        ...TB_BTN,
                                        borderRadius: 999,
                                        padding: '0 11px',
                                        gap: 4,
                                        color: active ? c : 'var(--text-color)',
                                        borderColor: active ? c : 'transparent',
                                        background: active ? hexToRgba(c, 12) : 'transparent',
                                    }}
                                    onClick={() => onStatusChange(node.id, active ? undefined : st)}
                                    title={STATUS_META[st].label}
                                >
                                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: c, display: 'inline-block', flexShrink: 0 }} />
                                    {STATUS_META[st].label}
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
            <div
                className="gp-fishbone-bone"
                style={connectorStyle}
                onPointerDown={(e) => onLinePointerDown(e, node.id)}
                title="拖拽调整线条长度"
            />
            <div className="gp-fishbone-dot" style={dotStyle} />
            <div
                className={`node-content ${isSelected ? 'selected' : ''} ${needsClipPath ? 'node-clip-shape' : ''}`}
                data-node-id={node.id}
                style={{
                    backgroundColor: needsClipPath ? 'transparent' : nodeBg,
                    borderColor: needsClipPath ? 'transparent' : nodeBorder,
                    borderWidth: needsClipPath ? 0 : borderWidthVal,
                    borderStyle: needsClipPath ? 'none' : borderStyleVal,
                    color: nodeText,
                    width: s.width ? s.width : 'max-content',
                    minWidth: nodeW,
                    minHeight: nodeH,
                    maxWidth: 'none',
                    boxSizing: 'border-box',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: isDragging ? 'grabbing' : 'grab',
                    position: 'relative',
                    padding: needsClipPath ? (shape === 'diamond' ? '16px 34px' : '10px 34px') : undefined,
                    whiteSpace: 'pre',
                    overflow: 'visible',
                    flexDirection: 'column',
                    ...(!needsClipPath ? getShapeCSS() : {}),
                }}
                onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest('button, .node-toolbar-float, .node-attachment-indicator')) return;
                    onSelectNode(node.id);
                    onPointerDown(e, node.id);
                }}
                onDoubleClick={(e) => { e.stopPropagation(); onSelectNode(node.id); focusEditor(false); }}
                onMouseEnter={() => setIsHovering(true)}
                onMouseLeave={() => setIsHovering(false)}
            >
                {needsClipPath && (
                    <svg className="node-shape-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                        <polygon
                            points={clipShapePoints}
                            fill={nodeBg}
                            stroke={clipShapeBorder}
                            strokeWidth={borderWidthVal}
                            strokeLinejoin="round"
                            strokeDasharray={shapeStrokeDasharray}
                            vectorEffect="non-scaling-stroke"
                        />
                        {isKeyboardFocused && (
                            <svg x="-7" y="-7" width="114" height="114" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                                <polygon
                                    points={clipShapePoints}
                                    fill="none"
                                    stroke={clipShapeFocusBorder}
                                    strokeWidth={2}
                                    strokeLinejoin="round"
                                    strokeDasharray="4 3"
                                    vectorEffect="non-scaling-stroke"
                                    className="node-shape-focus-ring"
                                />
                            </svg>
                        )}
                    </svg>
                )}
                {showToolbar && (
                    <div
                        className="node-toolbar-float gp-fishbone-toolbar"
                        onMouseDown={e => keepEditableSelection(e, contentRef.current)}
                        onClick={e => { e.stopPropagation(); restoreEditableSelection(contentRef.current); }}
                        onFocus={e => { if ((e.target as HTMLElement).tagName === 'BUTTON') (e.target as HTMLElement).blur(); }}
                    >
                        <div style={{ position: 'relative' }}>
                            <button style={toolbarPanel === 'shape' ? TB_BTN_ACTIVE : TB_BTN}
                                onClick={() => setToolbarPanel(p => p === 'shape' ? null : 'shape')} title="节点形状">
                                <svg viewBox="0 0 28 28" width="16" height="16" fill="none" stroke="#333" strokeWidth="2">
                                    <path d={NODE_SHAPES.find(sh => sh.id === shape)?.svgPath || NODE_SHAPES[0].svgPath} />
                                </svg>
                                <span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                            </button>
                            {toolbarPanel === 'shape' && (
                                <div style={PANEL_STYLE} onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                                    <div style={labelStyle}>节点形状</div>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                                        {NODE_SHAPES.map(sh => (
                                            <div key={sh.id} title={sh.label}
                                                onClick={() => { handleStyleUpdate({ shape: sh.id }); setToolbarPanel(null); }}
                                                style={{ width: 50, height: 36, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 6,
                                                    border: '1.5px solid', borderColor: shape === sh.id ? 'var(--primary-color)' : 'var(--border-color)',
                                                    background: shape === sh.id ? 'var(--active-bg)' : 'transparent' }}>
                                                <svg viewBox="0 0 28 28" width="30" height="22" fill="none" stroke={shape === sh.id ? 'var(--primary-color)' : '#555'} strokeWidth="1.8">
                                                    <path d={sh.svgPath} />
                                                </svg>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                        <div style={{ width: 1, height: 16, background: 'var(--border-color)', margin: '0 2px', flexShrink: 0 }} />
                        {(['fill', 'border', 'text'] as const).map(kind => (
                            <div key={kind} style={{ position: 'relative', width: 'fit-content' }}>
                                <button style={toolbarPanel === kind ? TB_BTN_ACTIVE : TB_BTN}
                                    onClick={() => setToolbarPanel(p => p === kind ? null : kind)} title={kind === 'fill' ? '填充颜色' : kind === 'border' ? '边框颜色' : '文字颜色'}>
                                    {kind === 'fill' ? (
                                        <span style={{ width: 14, height: 14, borderRadius: '50%', display: 'inline-block', flexShrink: 0,
                                            background: resolveFillColor(s.backgroundColor, bgOpacity, !!isDark),
                                            border: '1.5px solid var(--border-color)' }} />
                                    ) : kind === 'border' ? (
                                        <span style={{ width: 18, height: 3, borderRadius: 2, display: 'inline-block', flexShrink: 0,
                                            background: s.borderColor && s.borderColor !== 'transparent' ? hexToRgba(s.borderColor, borderOpacity) : 'var(--primary-color)' }} />
                                    ) : (
                                        <span style={{ fontSize: 13, fontWeight: 700, lineHeight: 1, color: s.textColor || undefined }}>A</span>
                                    )}
                                    <span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                                </button>
                                {toolbarPanel === kind && renderColorPanel(kind)}
                            </div>
                        ))}
                        <div style={{ width: 1, height: 16, background: 'var(--border-color)', margin: '0 2px', flexShrink: 0 }} />
                        <div style={{ position: 'relative' }}>
                            <button style={toolbarPanel === 'size' ? TB_BTN_ACTIVE : TB_BTN}
                                onClick={() => setToolbarPanel(p => p === 'size' ? null : 'size')} title="字号">
                                <span style={{ minWidth: 20, textAlign: 'center', fontSize: 11, lineHeight: 1 }}>{fontSizeVal}</span>
                                <span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                            </button>
                            {toolbarPanel === 'size' && (
                                <div style={{ ...PANEL_STYLE, minWidth: 90 }} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                                    {FONT_SIZES.map(sz => (
                                        <div key={sz}
                                            onClick={() => { handleStyleUpdate({ fontSize: sz }); setToolbarPanel(null); }}
                                            style={{ padding: '5px 12px', cursor: 'pointer', borderRadius: 6, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                                                background: fontSizeVal === sz ? 'var(--active-bg)' : 'transparent',
                                                color: fontSizeVal === sz ? 'var(--primary-color)' : 'var(--text-color)',
                                                fontWeight: fontSizeVal === sz ? 700 : 400 }}>
                                            <span>{sz}</span>
                                            {fontSizeVal === sz && <span style={{ fontSize: 10 }}>✓</span>}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                        <div style={{ position: 'relative' }}>
                            <button style={toolbarPanel === 'format' ? TB_BTN_ACTIVE : TB_BTN}
                                onClick={() => setToolbarPanel(p => p === 'format' ? null : 'format')} title="格式">
                                <span style={{ fontSize: 13, lineHeight: 1 }}>≡</span>
                                <span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                            </button>
                            {toolbarPanel === 'format' && (
                                <div style={PANEL_STYLE} onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                                    <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
                                        {([['bold','B',{fontWeight:'bold'}],['italic','I',{fontStyle:'italic'}],['underline','U',{textDecoration:'underline'}],['strikeThrough','S',{textDecoration:'line-through'}]] as const).map(([cmd, lbl, st]) => (
                                            <button key={cmd} onMouseDown={e => { e.preventDefault(); handleFormat(cmd); }}
                                                style={{ width: 28, height: 28, borderRadius: 6, border: '1px solid var(--border-color)', background: 'var(--hover-bg)', cursor: 'pointer', fontSize: 12, color: 'var(--text-color)', outline: 'none', ...st }}>
                                                {lbl}
                                            </button>
                                        ))}
                                    </div>
                                    <div style={{ ...labelStyle }}>对齐方式</div>
                                    <div style={{ display: 'flex', gap: 4 }}>
                                        {([['left', <AlignLeft size={13} />,'左对齐'],['center', <AlignCenter size={13} />,'居中'],['right', <AlignRight size={13} />,'右对齐']] as const).map(([v, icon, title]) => (
                                            <button key={v} title={title}
                                                onClick={() => handleStyleUpdate({ textAlign: v })}
                                                style={{ width: 36, height: 28, borderRadius: 6, border: '1px solid', cursor: 'pointer', fontSize: 14, color: 'var(--text-color)', outline: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                    borderColor: textAlignVal === v ? 'var(--primary-color)' : 'var(--border-color)',
                                                    background: textAlignVal === v ? 'var(--active-bg)' : 'transparent' }}>
                                                {icon}
                                            </button>
                                        ))}
                                    </div>
                                    <div style={{ ...labelStyle, marginTop: 8 }}>文字不透明度</div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-secondary)', marginBottom: 6 }}>
                                        <span>文字不透明度</span><span>{textOpacity}%</span>
                                    </div>
                                    <div
                                        style={{ height: 4, borderRadius: 2, background: isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.1)',
                                            cursor: 'pointer', position: 'relative', userSelect: 'none' }}
                                        onPointerDown={e => {
                                            e.stopPropagation(); e.preventDefault();
                                            (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                                            const rect = e.currentTarget.getBoundingClientRect();
                                            const pct = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                                            handleStyleUpdate({ textOpacity: pct });
                                        }}
                                        onPointerMove={e => {
                                            if (e.buttons !== 1) return;
                                            e.stopPropagation();
                                            const rect = e.currentTarget.getBoundingClientRect();
                                            const pct = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                                            handleStyleUpdate({ textOpacity: pct });
                                        }}
                                        onPointerUp={e => { (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId); }}
                                    >
                                        <div style={{ height: '100%', width: `${textOpacity}%`, background: 'var(--primary-color)', borderRadius: 2, pointerEvents: 'none' }} />
                                        <div style={{ position: 'absolute', top: '50%', left: `${textOpacity}%`, transform: 'translate(-50%, -50%)',
                                            width: 10, height: 10, borderRadius: '50%', background: 'var(--primary-color)',
                                            border: '2px solid #fff', boxShadow: '0 1px 3px rgba(0,0,0,0.3)', pointerEvents: 'none' }} />
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                )}
                <div
                    ref={contentRef}
                    id={`node-input-${node.id}`}
                    className="node-input"
                    contentEditable={false}
                    suppressContentEditableWarning={true}
                    onBlur={(e) => { onUpdate(node.id, e.currentTarget.innerHTML); e.currentTarget.contentEditable = 'false'; }}
                    onPointerDown={(e) => {
                        e.stopPropagation(); // prevent drag from firing when clicking text
                        lastPointerDownTarget.current = e.currentTarget;
                        onSelectNode(node.id);
                    }}
                    onDoubleClick={(e) => { e.stopPropagation(); onSelectNode(node.id); focusEditor(false); }}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                            e.stopPropagation();
                            if (!e.shiftKey) {
                                e.preventDefault();
                                onUpdate(node.id, e.currentTarget.innerHTML);
                                blurEditor();
                            }
                        }
                    }}
                    style={{ color: 'inherit', minWidth: '50px', outline: 'none', cursor: 'text', whiteSpace: 'pre-wrap', fontSize: fontSizeVal, textAlign: textAlignVal, wordBreak: 'break-word', opacity: textOpacity / 100, fontWeight: s.fontWeight, fontStyle: s.fontStyle, textDecoration: s.textDecoration }}
                    dangerouslySetInnerHTML={{ __html: node.content }}
                />
                {node.status && (
                    <div className="node-status-label" style={{ display: 'flex', alignSelf: 'center', alignItems: 'center', justifyContent: 'center', margin: '4px auto 0', padding: '1px 7px', borderRadius: 999, gap: 4, fontSize: 10, fontWeight: 600, letterSpacing: 0.3, color: STATUS_META[node.status!].color, background: '#f1f5f9', border: '1px solid rgba(0,0,0,0.10)' }}>
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: STATUS_META[node.status!].color, display: 'inline-block' }} />
                        {STATUS_META[node.status!].label}
                    </div>
                )}
                {/* Linked tasks popup — width matches node */}
                {isSelected && nodeStats && nodeStats.total > 0 && (
                    <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, minWidth: 176, marginTop: 6, zIndex: 200, background: isDark ? '#252949' : '#ffffff', border: '1px solid', borderColor: isDark ? '#3b426b' : '#e5e7eb', borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,0.18)', padding: '10px', pointerEvents: 'auto', textAlign: 'left' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, color: isDark ? '#a5b4fc' : '#475569', marginBottom: 6 }}>
                            <span style={{ flex: 1 }}>关联任务 ({nodeStats.completed}/{nodeStats.total} 完成)</span>
                            <button
                                onClick={e => { e.stopPropagation(); setLinkedTasksExpanded(v => !v); }}
                                title={linkedTasksExpanded ? '折叠关联任务' : '展开关联任务'}
                                style={{ width: 18, height: 18, border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', outline: 'none' }}
                            >
                                <SvgIcon src={arrowDownIcon} size={13} style={{ transform: linkedTasksExpanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s', transformOrigin: 'center' }} />
                            </button>
                        </div>
                        <div style={{ height: 3, borderRadius: 2, background: 'var(--gp-linked-task-progress-track)', overflow: 'hidden', marginBottom: linkedTasksExpanded ? 6 : 0 }}>
                            <div style={{ height: '100%', borderRadius: 2, background: 'var(--gp-linked-task-progress-fill)', width: `${(nodeStats.completed / nodeStats.total) * 100}%`, transition: 'width 0.3s ease' }} />
                        </div>
                        {linkedTasksExpanded && nodeStats.linkedTasks.slice(0, 6).map(t => (
                            <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 0', borderTop: `1px solid ${isDark ? '#3b426b' : '#e5e7eb'}` }}>
                                {t.completed ? (
                                    <span style={{ width: 16, height: 16, flexShrink: 0, display: 'inline-block', WebkitMaskImage: `url(${checkmarkCircle03Icon})`, maskImage: `url(${checkmarkCircle03Icon})`, WebkitMaskSize: 'contain', maskSize: 'contain', WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', WebkitMaskPosition: 'center', maskPosition: 'center', backgroundColor: (t.quadrant && QUADRANT_COLORS[t.quadrant]) || '#2ecc71' }} />
                                ) : (
                                    <span style={{ width: 16, height: 16, borderRadius: '50%', border: `2px solid ${(t.quadrant && QUADRANT_COLORS[t.quadrant]) || '#d1d5db'}`, display: 'inline-block', flexShrink: 0 }} />
                                )}
                                <span style={{ flex: 1, fontSize: 11, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: isDark ? '#e2e8f0' : '#1f2937' }}>{t.text}</span>
                                <button
                                    onClick={(e) => { e.stopPropagation(); if (onNavigate) onNavigate(t.date); }}
                                    title="跳转到任务"
                                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--primary-color)', padding: 0, display: 'flex', alignItems: 'center' }}
                                >
                                    <SvgIcon src={linkIcon} size={13} />
                                </button>
                            </div>
                        ))}
                        {linkedTasksExpanded && nodeStats.linkedTasks.length > 6 && (
                            <div style={{ fontSize: 9, color: 'var(--text-secondary)', marginTop: 4, textAlign: 'center' }}>还有 {nodeStats.linkedTasks.length - 6} 项...</div>
                        )}
                    </div>
                )}
                {node.attachment && (
                    <div className="node-attachment-indicator" title={node.attachment.description || node.attachment.path}
                        style={{ position: 'absolute', top: '-8px', left: '-8px', background: '#fff', border: '1px solid #ccc', borderRadius: '50%', width: '20px', height: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', cursor: 'pointer', zIndex: 5, boxShadow: '0 2px 5px rgba(0,0,0,0.1)' }}>
                        {node.attachment.type === 'file' ? '📂' : '🔗'}
                    </div>
                )}
                <div className="node-actions">
                    <button className="node-btn status-handle-btn" onClick={(e) => { e.stopPropagation(); onSelectNode(node.id); setShowToolbar(false); setToolbarPanel(null); setShowStatusPop(v => !v); }} title="节点状态">
                        {node.status ? <span style={{ width: 9, height: 9, borderRadius: '50%', background: STATUS_META[node.status].color, display: 'inline-block' }} /> : <span className="drag-handle" style={{ cursor: 'pointer' }}>⠿</span>}
                    </button>
                    <button className="node-btn color-btn" onMouseDown={(e) => keepEditableSelection(e, contentRef.current)} onClick={(e) => { e.stopPropagation(); restoreEditableSelection(contentRef.current); onSelectNode(node.id); setShowStatusPop(false); setShowToolbar(v => !v); setToolbarPanel(null); }} title="更改样式"><SvgIcon src={paintBoardIcon} size={14} /></button>
                    <button className="node-btn attachment-btn" onClick={(e) => { e.stopPropagation(); onEditAttachment(node.id); }} title="添加/编辑附件"><SvgIcon src={linkIcon} size={14} /></button>
                    <button className="node-btn copy-node-btn" onClick={(e) => { e.stopPropagation(); onDuplicate(node.id); }} title="复制节点"><SvgIcon src={copyIcon} size={14} /></button>
                    <button className="node-btn delete-node-btn" onClick={(e) => { e.stopPropagation(); onDelete(node.id); }} title="删除节点">×</button>
                </div>
                {/* Resize handles — hover the border/corners, then drag to resize. */}
                {(isSelected || isHovering) && nodeResizeHandleDirections.map(direction => (
                    <div
                        key={direction}
                        title="拖拽调整节点大小"
                        onPointerDown={(e) => startResizeNode(e, direction)}
                        style={resizeHandleStyle(direction)}
                    />
                ))}
            </div>
        </div>
    );
};

export const GrandPlanView: React.FC<GrandPlanViewProps> = ({ tasks, onNavigate, isDark }) => {
    const [plans, setPlans] = useState<GrandPlan[]>([]);
    const [activePlanId, setActivePlanId] = useState<string | null>(null);
    
    // Canvas Panning & Zoom State
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const [scale, setScale] = useState(1);
    const [isPanning, setIsPanning] = useState(false);
    const lastMousePos = useRef({ x: 0, y: 0 });
    const [selectRect, setSelectRect] = useState<{ startX: number; startY: number; currentX: number; currentY: number } | null>(null);
    const canvasRef = useRef<HTMLDivElement>(null);
    const contentWrapperRef = useRef<HTMLDivElement>(null);

    const computeInitialPan = (plan: GrandPlan): { x: number; y: number } => {
        const rect = canvasRef.current?.getBoundingClientRect();
        const vw = rect?.width ?? window.innerWidth * 0.75;
        const vh = rect?.height ?? window.innerHeight;
        const PAD = 100; // canvas-content-wrapper padding
        if (plan.type === 'gantt' || plan.type === 'table') {
            return { x: 0, y: 0 };
        }
        const rootContent = contentWrapperRef.current?.querySelector<HTMLElement>(`.node-content[data-node-id="${CSS.escape(plan.root.id)}"]`);
        if (rootContent && plan.type !== 'timeline-axis') {
            return {
                x: vw / 2 - PAD - rootContent.offsetLeft - rootContent.offsetWidth / 2,
                y: vh / 2 - PAD - rootContent.offsetTop - rootContent.offsetHeight / 2,
            };
        }
        if (plan.type === 'timeline-axis') {
            const isVertical = plan.timelineLayout === 'vertical';
            if (isVertical) {
                // Center the vertical axis (x=TL_AXIS_X) horizontally; show node start near top
                return { x: vw / 2 - TL_AXIS_X - PAD, y: vh * 0.12 - PAD };
            } else {
                // Center the horizontal axis (y=TL_AXIS_Y) vertically; show node start from left
                return { x: vw * 0.15 - PAD - 160, y: vh / 2 - TL_AXIS_Y - PAD };
            }
        }
        // Mind map: place the root node in the viewport center.
        return { x: vw / 2 - PAD, y: vh / 2 - PAD };
    };

    // Popover State
    const [activePopover, setActivePopover] = useState<{ nodeId: string, x: number, y: number } | null>(null);

    // State for editing modal (Aligned with NavigationView category editor)
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [editPlanId, setEditPlanId] = useState<string | null>(null);
    const [editPlanTitle, setEditPlanTitle] = useState('');
    const [editPlanIcon, setEditPlanIcon] = useState('📅');
    const [editPlanCustomIcon, setEditPlanCustomIcon] = useState('');
    const [editPlanParentId, setEditPlanParentId] = useState('');

    // State for Sidebar Expansion
    const [expandedSidebarIds, setExpandedSidebarIds] = useState<string[]>([]);

    // State for Drag and Drop (Sidebar)
    const [draggedPlanId, setDraggedPlanId] = useState<string | null>(null);
    const [dragOverPlanId, setDragOverPlanId] = useState<string | null>(null);
    const [dropPosition, setDropPosition] = useState<'top' | 'inside' | 'bottom' | null>(null);

    // State for create plan modal
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
    const [newPlanTitle, setNewPlanTitle] = useState('');
    const [newPlanParentId, setNewPlanParentId] = useState('');
    const [newPlanIcon, setNewPlanIcon] = useState('📅'); // Default icon
    const [newPlanCustomIcon, setNewPlanCustomIcon] = useState('');
    const [newPlanViewType, setNewPlanViewType] = useState<GrandPlanType>('tree');

    // State for timeline fishbone interactions
    const [draggingTLNodeId, setDraggingTLNodeId] = useState<string | null>(null);
    const draggingTLRef = useRef<{
        origAxis: number;
        origOffset: number;
        pointerStart: { x: number; y: number };
    } | null>(null);
    const [draggingTLLineNodeId, setDraggingTLLineNodeId] = useState<string | null>(null);
    const draggingTLLineRef = useRef<{ origOffset: number; pointerStart: { x: number; y: number } } | null>(null);
    const [tlAxisHoverX, setTlAxisHoverX] = useState<number | null>(null);
    const [isTimelineAxisStyleOpen, setIsTimelineAxisStyleOpen] = useState(false);
    const [timelineAxisPanelPos, setTimelineAxisPanelPos] = useState<{ x: number; y: number } | null>(null);

    // State for attachment modal
    const [isAttachmentModalOpen, setIsAttachmentModalOpen] = useState(false);
    const [attachmentNodeId, setAttachmentNodeId] = useState<string | null>(null);
    const [attachmentData, setAttachmentData] = useState<{ type: 'url' | 'file', path: string, description: string }>({ type: 'url', path: '', description: '' });

    // Helper for Parent Selector Tree (Modal)
    const [expandedSelectorIds, setExpandedSelectorIds] = useState<string[]>([]);

    const [isLoaded, setIsLoaded] = useState(false);

    // 删除确认弹窗状态（统一计划制定弹窗样式）
    const [gpDelete, setGpDelete] = useState<{ title: string; message: string; onConfirm: () => void } | null>(null);

    // Sidebar width state
    const [sidebarWidth, setSidebarWidth] = useState(200);
    const [isResizingSidebar, setIsResizingSidebar] = useState(false);
    const sidebarResizeStart = useRef(0);
    const sidebarWidthStart = useRef(200);

    // Dropdowns state
    const [isLayoutDropdownOpen, setIsLayoutDropdownOpen] = useState(false);
    const [isExportDropdownOpen, setIsExportDropdownOpen] = useState(false);
    const [planContextMenu, setPlanContextMenu] = useState<{ x: number; y: number; planId: string } | null>(null);

    // Compute per-node task stats from linked tasks prop
    const nodeStatsMap = useMemo<Record<string, NodeStats>>(() => {
        const map: Record<string, NodeStats> = {};
        if (!tasks) return map;
        tasks.forEach(t => {
            if (!t.linkedGoal || t.id.startsWith('virtual-')) return;
            const linkedTask = { id: t.id, date: t.date, completed: t.completed, text: t.title, quadrant: t.quadrant };
            const key = `${t.linkedGoal.planId}:${t.linkedGoal.nodeId}:${t.linkedGoal.barId ?? ''}`;
            if (!map[key]) map[key] = { total: 0, completed: 0, linkedTasks: [] };
            map[key].total++;
            if (t.completed) map[key].completed++;
            map[key].linkedTasks.push(linkedTask);

            const nodeKey = `${t.linkedGoal.planId}:${t.linkedGoal.nodeId}`;
            if (!map[nodeKey]) map[nodeKey] = { total: 0, completed: 0, linkedTasks: [] };
            map[nodeKey].total++;
            if (t.completed) map[nodeKey].completed++;
            map[nodeKey].linkedTasks.push(linkedTask);
        });
        return map;
    }, [tasks]);

    const handleSidebarResizeMouseDown = (e: React.MouseEvent) => {
        e.preventDefault();
        setIsResizingSidebar(true);
        sidebarResizeStart.current = e.clientX;
        sidebarWidthStart.current = sidebarWidth;
    };

    useEffect(() => {
        if (!isResizingSidebar) return;
        const handleMouseMove = (e: MouseEvent) => {
            const diff = e.clientX - sidebarResizeStart.current;
            const newWidth = Math.max(140, Math.min(340, sidebarWidthStart.current + diff));
            setSidebarWidth(newWidth);
        };
        const handleMouseUp = () => setIsResizingSidebar(false);
        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', handleMouseUp);
        return () => {
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseup', handleMouseUp);
        };
    }, [isResizingSidebar]);

    // Export functions
    const getExportContentBounds = (wrapper: HTMLElement) => {
        const isVerticalMindMap = wrapper.querySelector('.view-vertical') !== null;

        const selectors = [
            // Gantt
            '.gp-gantt-container',
            '.gp-gantt-timeline',
            // Table
            '.gp-schedule-table',
            // Timeline axis
            '.gp-fishbone-axis',
            '.gp-fishbone-node',
            '.gp-fishbone-bone',
            '.gp-fishbone-dot',
            // Mind map - node content only (avoids children-container being stretched by flex to full viewport width,
            // which caused right whitespace in vertical view)
            '.node-content[data-node-id]',
        ].join(',');
        const elements = Array.from(wrapper.querySelectorAll<HTMLElement>(selectors))
            .filter(el => !el.closest('.node-toolbar-float, .node-actions, .gp-gantt-date-popover'));
        const wrapperRect = wrapper.getBoundingClientRect();
        const rects = elements
            .map(el => el.getBoundingClientRect())
            .filter(rect => rect.width > 0 && rect.height > 0);

        if (rects.length === 0) {
            return {
                x: 0,
                y: 0,
                width: Math.max(1, wrapper.scrollWidth || wrapper.offsetWidth),
                height: Math.max(1, wrapper.scrollHeight || wrapper.offsetHeight),
            };
        }

        const padding = activePlan?.type === 'timeline-axis' ? 48 : 24;
        const bottomPadding = activePlan?.type === 'table' ? padding + 80 : padding;

        // For vertical mind map: extra space for connector lines (40px margin-top in CSS)
        // getBoundingClientRect() doesn't include margin, so we need to add it manually
        const extraTop = isVerticalMindMap ? 50 : 0;
        const extraLeft = isVerticalMindMap ? 30 : 0;

        const left = Math.max(0, Math.min(...rects.map(r => r.left - wrapperRect.left)) - padding - extraLeft);
        const top = Math.max(0, Math.min(...rects.map(r => r.top - wrapperRect.top)) - padding - extraTop);
        const right = Math.max(...rects.map(r => r.right - wrapperRect.left)) + padding;
        const bottom = Math.max(...rects.map(r => r.bottom - wrapperRect.top)) + bottomPadding;
        return {
            x: left,
            y: top,
            width: Math.max(1, right - left),
            height: Math.max(1, bottom - top),
        };
    };

    const renderExportCanvas = async () => {
        const wrapper = contentWrapperRef.current;
        if (!wrapper) return null;
        const previousTransform = wrapper.style.transform;
        const previousTransition = wrapper.style.transition;
        const previousMinWidth = wrapper.style.minWidth;
        const previousWidth = wrapper.style.width;
        const previousMinHeight = wrapper.style.minHeight;
        const previousHeight = wrapper.style.height;
        wrapper.style.transform = 'none';
        wrapper.style.transition = 'none';
        // Remove min-width: 100% which stretches wrapper to viewport width, causing right whitespace in export
        wrapper.style.minWidth = '0';
        wrapper.style.width = 'fit-content';
        // Remove height: 100% which limits wrapper height to viewport, causing bottom truncation in table export
        wrapper.style.minHeight = '0';
        wrapper.style.height = 'fit-content';
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        try {
            const bounds = getExportContentBounds(wrapper);
            return await html2canvas(wrapper, {
                backgroundColor: document.documentElement.classList.contains('dark-mode') ? '#0b0f19' : '#f8fafc',
                scale: 2,
                x: bounds.x,
                y: bounds.y,
                width: bounds.width,
                height: bounds.height,
                windowWidth: Math.max(wrapper.scrollWidth, Math.ceil(bounds.x + bounds.width)),
                windowHeight: Math.max(wrapper.scrollHeight, Math.ceil(bounds.y + bounds.height)),
            });
        } finally {
            wrapper.style.transform = previousTransform;
            wrapper.style.transition = previousTransition;
            wrapper.style.minWidth = previousMinWidth;
            wrapper.style.width = previousWidth;
            wrapper.style.minHeight = previousMinHeight;
            wrapper.style.height = previousHeight;
        }
    };

    const handleExportPNG = async () => {
        try {
            const canvas = await renderExportCanvas();
            if (!canvas) return;
            const link = document.createElement('a');
            link.download = `${activePlan?.title || '思维导图'}.png`;
            link.href = canvas.toDataURL('image/png');
            link.click();
        } catch (err) {
            console.error('Export PNG failed:', err);
            alert('导出失败，请重试');
        }
    };

    const handleExportPDF = async () => {
        try {
            const canvas = await renderExportCanvas();
            if (!canvas) return;
            const imgData = canvas.toDataURL('image/png');
            const pdf = new jsPDF({
                orientation: canvas.width > canvas.height ? 'landscape' : 'portrait',
                unit: 'px',
                format: [canvas.width, canvas.height],
            });
            pdf.addImage(imgData, 'PNG', 0, 0, canvas.width, canvas.height);
            pdf.save(`${activePlan?.title || '思维导图'}.pdf`);
        } catch (err) {
            console.error('Export PDF failed:', err);
            alert('导出失败，请重试');
        }
    };

    // Keyboard navigation
    const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
    const [selectedNodeIds, setSelectedNodeIds] = useState<Set<string>>(new Set());
    const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
    const [copiedNodes, setCopiedNodes] = useState<PlanNode[] | null>(null);
    const [_isEditingNode, setIsEditingNode] = useState(false);
    const [isDraggingAnyNode, setIsDraggingAnyNode] = useState(false);
    const justFinishedDraggingRef = useRef<string | null>(null);
    const pendingFocusRef = useRef<string | null>(null);

    const handleSelectNode = (id: string, ctrlKey?: boolean) => {
        if (justFinishedDraggingRef.current === id) {
            justFinishedDraggingRef.current = null;
            return;
        }
        if (ctrlKey) {
            setSelectedNodeIds(prev => {
                const next = new Set(prev);
                if (next.has(id)) next.delete(id); else next.add(id);
                return next;
            });
            setSelectedNodeId(id);
        } else {
            setSelectedNodeId(id);
            if (!selectedNodeIds.has(id)) {
                setSelectedNodeIds(new Set([id]));
            }
        }
        setHoveredNodeId(null);
        setIsEditingNode(false);
    };

    const handleClearSelection = () => {
        setSelectedNodeId(null);
        setSelectedNodeIds(new Set());
        setHoveredNodeId(null);
    };

    // Load
    useEffect(() => {
        const load = async () => {
            try {
                const parsed = await storage.read<GrandPlan[]>('grandPlans');
                if (Array.isArray(parsed) && parsed.length > 0) {
                    setPlans(parsed.map(normalizePlanForStorage));
                } else {
                    setPlans([INITIAL_PLAN]);
                    setActivePlanId(INITIAL_PLAN.id);
                }

                const savedExpanded = await storage.read<string[]>('gp_expanded');
                if (savedExpanded) setExpandedSidebarIds(savedExpanded);

                const savedActiveId = await storage.read<string>('gp_activeId');
                if (savedActiveId && (parsed || []).find((p: GrandPlan) => p.id === savedActiveId)) {
                    setActivePlanId(savedActiveId);
                } else if (parsed && parsed.length > 0) {
                    setActivePlanId(parsed[0].id);
                }
            } catch (e) {
                console.error("Failed to load plans", e);
                setPlans([INITIAL_PLAN]);
                setActivePlanId(INITIAL_PLAN.id);
            } finally {
                setIsLoaded(true);
            }
        };
        load();
    }, []);

    // 桌宠通过对话创建计划导图后，重新加载
    useEffect(() => {
        return onPetEvent(PET_BUS.GRANDPLAN_UPDATED, async () => {
            try {
                const parsed = await storage.read<GrandPlan[]>('grandPlans');
                if (Array.isArray(parsed) && parsed.length > 0) {
                    setPlans(parsed.map(normalizePlanForStorage));
                    setActivePlanId((prev) => parsed.find((p) => p.id === prev)?.id || parsed[0].id);
                }
            } catch (e) {
                console.error('Failed to reload plans', e);
            }
        });
    }, []);

    // Save
    useEffect(() => {
        if (isLoaded) {
            storage.write('grandPlans', plans);
            window.dispatchEvent(new CustomEvent('grandplan:local-updated'));
        }
    }, [plans, isLoaded]);

    useEffect(() => {
        if (!pendingFocusRef.current) return;
        const targetId = pendingFocusRef.current;
        pendingFocusRef.current = null;
        requestAnimationFrame(() => {
            const el = document.getElementById(`node-input-${targetId}`) as HTMLElement | null;
            if (!el) return;
            el.contentEditable = 'true';
            el.focus();
            const range = document.createRange();
            range.selectNodeContents(el);
            const sel = window.getSelection();
            sel?.removeAllRanges();
            sel?.addRange(range);
        });
    }, [plans]);

    useEffect(() => {
        if (isLoaded) storage.write('gp_expanded', expandedSidebarIds);
    }, [expandedSidebarIds, isLoaded]);

    useEffect(() => {
        if (isLoaded && activePlanId) {
            storage.write('gp_activeId', activePlanId);
        }
    }, [activePlanId, isLoaded]);

    const activePlan = plans.find(p => p.id === activePlanId);

    useEffect(() => {
        if (!isLoaded || !activePlan || activePlan.type === 'timeline-axis') return;
        const raf = requestAnimationFrame(() => {
            setScale(1);
            setPan(computeInitialPan(activePlan));
        });
        return () => cancelAnimationFrame(raf);
    }, [activePlanId, isLoaded]);

    // Close popover when clicking outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (activePopover &&
                !target.closest('.color-picker-popover') &&
                !target.closest('.color-btn')) {
                setActivePopover(null);
            }
            // Close dropdowns when clicking outside
            if (isExportDropdownOpen &&
                !target.closest('.gp-export-dropdown')) {
                setIsExportDropdownOpen(false);
            }
            if (isLayoutDropdownOpen &&
                !target.closest('.gp-layout-dropdown')) {
                setIsLayoutDropdownOpen(false);
            }
            if (planContextMenu &&
                !target.closest('.gp-context-menu')) {
                setPlanContextMenu(null);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [activePopover, isExportDropdownOpen, isLayoutDropdownOpen, planContextMenu]);

    // Keyboard navigation
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement;
            const isEditing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;

            // When editing node content, let Enter create a normal line break inside the text.
            if (isEditing) return;

            if (!activePlan) return;

            const activeKeyboardNodeId = hoveredNodeId || selectedNodeId;
            if (!activeKeyboardNodeId) return;

            const focusNodeByKeyboard = (id: string) => {
                setHoveredNodeId(id);
                setSelectedNodeId(null);
                setSelectedNodeIds(new Set());
                setIsEditingNode(false);
            };

            const findNode = (node: PlanNode): PlanNode | null => {
                if (node.id === activeKeyboardNodeId) return node;
                for (const child of node.children) {
                    const found = findNode(child);
                    if (found) return found;
                }
                return null;
            };

            const currentNode = findNode(activePlan.root);
            if (!currentNode) return;

            const moveFocusByVisualDirection = (direction: 'left' | 'right' | 'up' | 'down') => {
                const canvas = contentWrapperRef.current;
                if (!canvas) return;

                const activeEl = canvas.querySelector<HTMLElement>(`.node-content[data-node-id="${CSS.escape(activeKeyboardNodeId)}"]`);
                if (!activeEl) return;

                const activeRect = activeEl.getBoundingClientRect();
                const activeCenter = {
                    x: activeRect.left + activeRect.width / 2,
                    y: activeRect.top + activeRect.height / 2,
                };

                const candidates = Array.from(canvas.querySelectorAll<HTMLElement>('.node-content[data-node-id]'))
                    .map((el) => {
                        const id = el.dataset.nodeId;
                        if (!id || id === activeKeyboardNodeId) return null;
                        const rect = el.getBoundingClientRect();
                        const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
                        const dx = center.x - activeCenter.x;
                        const dy = center.y - activeCenter.y;

                        const isInDirection = direction === 'right' ? dx > 4
                            : direction === 'left' ? dx < -4
                                : direction === 'down' ? dy > 4
                                    : dy < -4;
                        if (!isInDirection) return null;

                        const primary = direction === 'right' || direction === 'left' ? Math.abs(dx) : Math.abs(dy);
                        const perpendicular = direction === 'right' || direction === 'left' ? Math.abs(dy) : Math.abs(dx);
                        const overlap = direction === 'right' || direction === 'left'
                            ? Math.max(0, Math.min(activeRect.bottom, rect.bottom) - Math.max(activeRect.top, rect.top))
                            : Math.max(0, Math.min(activeRect.right, rect.right) - Math.max(activeRect.left, rect.left));
                        const score = primary * 4 + perpendicular * 1.2 - overlap * 2;
                        return { id, score };
                    })
                    .filter((item): item is { id: string; score: number } => !!item)
                    .sort((a, b) => a.score - b.score);

                if (candidates[0]) focusNodeByKeyboard(candidates[0].id);
            };

            switch (e.key) {
                case 'Tab':
                    e.preventDefault();
                    // Add child node
                    addChild(activeKeyboardNodeId);
                    break;

                case 'Enter':
                    e.preventDefault();
                    // Confirm the keyboard-focused node as the selected node.
                    setSelectedNodeId(activeKeyboardNodeId);
                    setSelectedNodeIds(new Set([activeKeyboardNodeId]));
                    setHoveredNodeId(null);
                    setIsEditingNode(false);
                    break;

                case ' ':
                    e.preventDefault();
                    setSelectedNodeId(activeKeyboardNodeId);
                    setSelectedNodeIds(new Set([activeKeyboardNodeId]));
                    setHoveredNodeId(null);
                    // Space enters editing mode with caret at end (not select-all)
                    const elSpace = document.getElementById(`node-input-${activeKeyboardNodeId}`);
                    if (elSpace) {
                        elSpace.contentEditable = 'true';
                        elSpace.focus();
                        setIsEditingNode(true);
                        const range = document.createRange();
                        range.selectNodeContents(elSpace);
                        range.collapse(false);
                        const sel = window.getSelection();
                        sel?.removeAllRanges();
                        sel?.addRange(range);
                    }
                    break;

                case 'ArrowRight':
                    e.preventDefault();
                    moveFocusByVisualDirection('right');
                    break;

                case 'ArrowLeft':
                    e.preventDefault();
                    moveFocusByVisualDirection('left');
                    break;

                case 'ArrowDown':
                    e.preventDefault();
                    moveFocusByVisualDirection('down');
                    break;

                case 'ArrowUp':
                    e.preventDefault();
                    moveFocusByVisualDirection('up');
                    break;

                case 'Delete':
                case 'Backspace':
                    e.preventDefault();
                    if (selectedNodeIds.size > 0) {
                        deleteNodes(selectedNodeIds);
                    } else if (selectedNodeId && selectedNodeId !== activePlan.root.id) {
                        deleteNode(selectedNodeId);
                        setSelectedNodeId(null);
                    }
                    break;

                case 'c':
                    if (e.ctrlKey || e.metaKey) {
                        e.preventDefault();
                        const toCopy: PlanNode[] = [];
                        const collect = (node: PlanNode) => {
                            if (selectedNodeIds.has(node.id)) toCopy.push(JSON.parse(JSON.stringify(node)));
                            else node.children.forEach(collect);
                        };
                        collect(activePlan.root);
                        if (toCopy.length > 0) setCopiedNodes(toCopy);
                    }
                    break;

                case 'v':
                    if ((e.ctrlKey || e.metaKey) && copiedNodes && copiedNodes.length > 0 && selectedNodeId) {
                        e.preventDefault();
                        let counter = 0;
                        const reassign = (node: PlanNode): PlanNode => ({
                            ...node,
                            id: `${Date.now()}_${counter++}`,
                            children: node.children.map(reassign),
                        });
                        const pasted = copiedNodes.map(reassign);
                        const addTo = (node: PlanNode): PlanNode => {
                            if (node.id === selectedNodeId) return { ...node, children: [...node.children, ...pasted] };
                            return { ...node, children: node.children.map(addTo) };
                        };
                        setPlans(plans.map(p => p.id === activePlanId ? { ...p, root: addTo(activePlan.root) } : p));
                    }
                    break;

                case 'Escape':
                    setSelectedNodeId(null);
                    setSelectedNodeIds(new Set());
                    setHoveredNodeId(null);
                    setIsEditingNode(false);
                    break;
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [selectedNodeId, selectedNodeIds, hoveredNodeId, copiedNodes, activePlan, plans, activePlanId]);

    // Popover Logic
    const openPopover = (nodeId: string, event: React.MouseEvent) => {
        event.stopPropagation();
        
        // Calculate position relative to the content wrapper
        // We want the popover to appear near the button, but in the coordinate space of the wrapper
        // so it scales and pans with the tree.
        if (contentWrapperRef.current) {
            const buttonRect = (event.currentTarget as HTMLElement).getBoundingClientRect();
            const wrapperRect = contentWrapperRef.current.getBoundingClientRect();
            
            // Calculate relative position inside the wrapper (unscaled)
            // wrapperRect is already transformed (scaled and translated).
            // We need to inverse the transform to get "local" coordinates?
            // Actually, if we put the popover inside the wrapper, we just need the offset relative to the wrapper's origin.
            
            // However, the wrapper has a transform. If we append a child, that child is also transformed.
            // So we need coordinates (X, Y) such that when transformed, they land on the button.
            
            // screenX = wrapperScreenX + (localX * scale)
            // localX = (screenX - wrapperScreenX) / scale
            
            const localX = (buttonRect.left - wrapperRect.left) / scale;
            const localY = (buttonRect.bottom - wrapperRect.top) / scale;
            
            setActivePopover({ nodeId, x: localX, y: localY + 10 }); // +10 for spacing
        }
    };

    // Panning Handlers
    const handleMouseDown = (e: React.MouseEvent) => {
        // Only act if clicking on the background (gp-canvas)
        if ((e.target as HTMLElement).closest('.node-content, .gp-fishbone-node')) return;

        // Shift+drag = rubber-band select
        if (e.shiftKey) {
            setSelectRect({ startX: e.clientX, startY: e.clientY, currentX: e.clientX, currentY: e.clientY });
            return;
        }

        // Deselect node when clicking canvas background
        setGanttRowCtxMenu(null);
        setGanttHeaderCtxMenu(null);
        setGanttHeaderRowCtxMenu(null);
        setGanttCornerCtxMenu(null);
        setTableRowCtxMenu(null);
        setTableHeaderCtxMenu(null);
        setTableHeaderRowCtxMenu(null);
        setTableCornerCtxMenu(null);
        setSelectedNodeId(null);
        setSelectedNodeIds(new Set());
        setHoveredNodeId(null);
        setIsEditingNode(false);

        setIsPanning(true);
        lastMousePos.current = { x: e.clientX, y: e.clientY };
    };

    const handleMouseMove = (e: React.MouseEvent) => {
        if (selectRect) {
            setSelectRect(prev => prev ? { ...prev, currentX: e.clientX, currentY: e.clientY } : null);
            return;
        }
        if (!isPanning) return;
        const dx = e.clientX - lastMousePos.current.x;
        const dy = e.clientY - lastMousePos.current.y;
        setPan(prev => ({ x: prev.x + dx, y: prev.y + dy }));
        lastMousePos.current = { x: e.clientX, y: e.clientY };
    };

    const handleMouseUp = () => {
        if (selectRect) {
            const left = Math.min(selectRect.startX, selectRect.currentX);
            const top = Math.min(selectRect.startY, selectRect.currentY);
            const right = Math.max(selectRect.startX, selectRect.currentX);
            const bottom = Math.max(selectRect.startY, selectRect.currentY);
            // Only act if user dragged a meaningful rectangle (> 5px)
            if (right - left > 5 || bottom - top > 5) {
                const nodeEls = document.querySelectorAll<HTMLElement>('[data-node-id]');
                const found = new Set<string>();
                nodeEls.forEach(el => {
                    const r = el.getBoundingClientRect();
                    if (r.right > left && r.left < right && r.bottom > top && r.top < bottom) {
                        const id = el.getAttribute('data-node-id');
                        if (id) found.add(id);
                    }
                });
                if (found.size > 0) {
                    setSelectedNodeIds(found);
                    setSelectedNodeId([...found][0]);
                    setHoveredNodeId(null);
                }
            }
            setSelectRect(null);
            return;
        }
        setIsPanning(false);
    };

    const handleWheel = (e: React.WheelEvent) => {
        e.stopPropagation();
        // Calculate new scale
        const zoomSensitivity = 0.001;
        const delta = -e.deltaY * zoomSensitivity;
        const newScale = Math.min(Math.max(0.1, scale + delta), 3); // Limit scale 0.1x to 3x

        if (canvasRef.current) {
            const rect = canvasRef.current.getBoundingClientRect();
            const mouseX = e.clientX - rect.left;
            const mouseY = e.clientY - rect.top;

            // Calculate new pan to keep mouse position stable
            // Formula: mouseWorldPos = (mouseScreenPos - pan) / oldScale
            // newPan = mouseScreenPos - mouseWorldPos * newScale
            const mouseWorldX = (mouseX - pan.x) / scale;
            const mouseWorldY = (mouseY - pan.y) / scale;

            const newPanX = mouseX - mouseWorldX * newScale;
            const newPanY = mouseY - mouseWorldY * newScale;

            setPan({ x: newPanX, y: newPanY });
            setScale(newScale);
        }
    };

    const renderParentSelector = (parentId: string | undefined = undefined, depth = 0, isEditing: boolean = false) => {
        const children = plans.filter(p => p.parentId === parentId || (!parentId && !p.parentId));

        if (children.length === 0) return null;

        // When editing, exclude the plan itself and its descendants from the list to avoid cycles
        const allowedChildren = isEditing && editPlanId
            ? children.filter(p => p.id !== editPlanId && !isPlanDescendant(editPlanId, p.id))
            : children;

        if (allowedChildren.length === 0) return null;

        return (
            <div style={{ marginLeft: depth > 0 ? '20px' : '0' }}>
                {allowedChildren.map(p => {
                    const isSelected = isEditing ? editPlanParentId === p.id : newPlanParentId === p.id;
                    const hasChildren = plans.some(child => child.parentId === p.id);
                    const isExpanded = expandedSelectorIds.includes(p.id);

                    return (
                        <div key={p.id}>
                            <div
                                className={`goal-tree-node ${isSelected ? 'selected' : ''}`}
                                onClick={() => {
                                    if (hasChildren) {
                                        setExpandedSelectorIds(prev => prev.includes(p.id) ? prev.filter(id => id !== p.id) : [...prev, p.id]);
                                    } else {
                                        isEditing ? setEditPlanParentId(p.id) : setNewPlanParentId(p.id);
                                    }
                                }}
                            >
                                <div
                                    style={{
                                        width: '20px',
                                        marginRight: '5px',
                                        cursor: 'pointer',
                                        visibility: hasChildren ? 'visible' : 'hidden',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center'
                                    }}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setExpandedSelectorIds(prev => prev.includes(p.id) ? prev.filter(id => id !== p.id) : [...prev, p.id]);
                                    }}
                                >
                                    {isExpanded ? (
                                        <SvgIcon src={arrowDownIcon} size={14} style={{ transition: 'transform 0.2s', transformOrigin: 'center' }} />
                                    ) : (
                                        <SvgIcon src={arrowDownIcon} size={14} style={{ transform: 'rotate(-90deg)', transition: 'transform 0.2s', transformOrigin: 'center' }} />
                                    )}
                                </div>
                                {p.customIcon ? (
                                    <img src={p.customIcon} alt="icon" style={{ width: '14px', height: '14px', marginRight: '5px', objectFit: 'contain', borderRadius: '4px' }} />
                                ) : (
                                    <span style={{ marginRight: '5px' }}>{p.icon || '📄'}</span>
                                )}
                                <span>{p.title}</span>
                            </div>
                            {isExpanded && renderParentSelector(p.id, depth + 1, isEditing)}
                        </div>
                    );
                })}
            </div>
        );
    };

    // Logic
    const addPlan = () => {
        setNewPlanTitle('');
        setNewPlanParentId('');
        setNewPlanIcon('📅');
        setNewPlanCustomIcon('');
        setNewPlanViewType('tree');
        setExpandedSelectorIds([]); // Reset expansion
        setIsCreateModalOpen(true);
    };

    // 时间表格默认生成当月日历结构：7列（周一~周日），按周分行，仅1日有节点块
    const generateCalendarTableRoot = (nowId: number): PlanNode => {
        const today = new Date();
        const year = today.getFullYear();
        const month = today.getMonth(); // 0-indexed
        const monthNum = month + 1;
        const dayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
        const firstDayOfMonth = new Date(year, month, 1);
        const firstDow = firstDayOfMonth.getDay();
        const firstColIndex = firstDow === 0 ? 6 : firstDow - 1;
        const daysInMonth = new Date(year, monthNum, 0).getDate();
        const totalSlots = firstColIndex + daysInMonth;
        const weekCount = Math.ceil(totalSlots / 7);
        const children: PlanNode[] = [];
        for (let week = 0; week < weekCount; week++) {
            const cells: string[] = Array(7).fill('');
            const bars: { id: string; start: number; end: number }[] = [];
            for (let col = 0; col < 7; col++) {
                const day = week * 7 + col - firstColIndex + 1;
                if (day >= 1 && day <= daysInMonth) {
                    cells[col] = `${monthNum}月${day}日`;
                    // 仅1日添加节点块
                    if (day === 1) {
                        const barId = `bar_${nowId}_1`;
                        bars.push({ id: barId, start: col, end: col });
                    }
                }
            }
            children.push({
                id: `node-${nowId}-${week}`,
                content: '',
                children: [],
                tableCells: cells,
                tableBars: bars,
            });
        }
        return {
            id: `root-${nowId}`,
            content: `${year}年${monthNum}月`,
            children,
            tableColumns: dayNames,
            tableHeaderRows: [dayNames],
            tableRowOrder: children.map(c => c.id),
            tableRowHeights: children.map(() => 80),
            isTableRow: false,
        };
    };

    const confirmAddPlan = () => {
        if (!newPlanTitle.trim()) {
            alert("请输入计划名称");
            return;
        }
        const nowId = Date.now();
        const isTimelineAxis = newPlanViewType === 'timeline-axis';
        const isScheduleView = newPlanViewType === 'gantt' || newPlanViewType === 'table';
        let root: PlanNode;
        if (isTimelineAxis) {
            root = { id: `root-${nowId}`, content: '时间轴', children: [] };
        } else if (newPlanViewType === 'table') {
            root = generateCalendarTableRoot(nowId);
        } else if (isScheduleView) {
            root = { id: `root-${nowId}`, content: '项目名称', children: [] };
        } else {
            root = normalizeRootChildSides({ id: `root-${nowId}`, content: '核心目标', children: [] });
        }
        const newPlan: GrandPlan = {
            id: nowId.toString(),
            title: newPlanTitle.trim(),
            icon: newPlanIcon,
            customIcon: newPlanCustomIcon || undefined,
            type: newPlanViewType,
            timelineLayout: isTimelineAxis ? 'vertical' : newPlanViewType === 'gantt' ? 'horizontal' : newPlanViewType === 'table' ? 'horizontal' : undefined,
            root,
            parentId: newPlanParentId || undefined,
        };
        setNewPlanCustomIcon('');
        setPlans(prev => {
            const next = [...prev, newPlan];
            setActivePlanId(newPlan.id);
            return next;
        });
        setPan(computeInitialPan(newPlan));
        setScale(1);
        setIsCreateModalOpen(false);
    };

    const updatePlanTitle = (title: string) => {
        if (!activePlanId) return;
        setPlans(plans.map(p => p.id === activePlanId ? { ...p, title } : p));
    };

    const updateTimelineLayout = (layout: 'horizontal' | 'vertical') => {
        if (!activePlanId) return;
        setPlans(plans.map(p => p.id === activePlanId
            ? normalizePlanForStorage({ ...p, timelineLayout: layout })
            : p));
        setIsLayoutDropdownOpen(false);
    };

    const updateGanttLayout = (layout: 'horizontal' | 'vertical') => {
        if (!activePlanId) return;
        setPlans(plans.map(p => p.id === activePlanId
            ? normalizeGanttBarsForLayout({ ...p, timelineLayout: layout })
            : p));
        setIsLayoutDropdownOpen(false);
    };

    const updateTableLayout = (layout: 'horizontal' | 'vertical') => {
        if (!activePlanId) return;
        setPlans(plans.map(p => p.id === activePlanId
            ? normalizeTablePlanForStorage({ ...p, timelineLayout: layout })
            : p));
        setIsLayoutDropdownOpen(false);
    };

    const getTLNodeLane = (node: PlanNode, idx: number): TimelineLane => {
        if (node.timelineLane) return node.timelineLane;
        if (node.timelineSide === 'above' || node.timelineSide === 'right') return 'positive';
        if (node.timelineSide === 'below' || node.timelineSide === 'left') return 'negative';
        return idx % 2 === 0 ? 'positive' : 'negative';
    };

    const getTLNodeSide = (node: PlanNode, idx: number, layout: 'horizontal' | 'vertical' = 'horizontal'): TimelineSide => {
        const lane = getTLNodeLane(node, idx);
        if (layout === 'vertical') return lane === 'positive' ? 'right' : 'left';
        return lane === 'positive' ? 'above' : 'below';
    };

    const getTLNodeAxisPos = (node: PlanNode, idx: number, layout: 'horizontal' | 'vertical' = 'horizontal') => {
        const rawPos = node.timelinePos ?? node.timelineX ?? (240 + idx * TL_NODE_SPACING);
        if (layout === 'vertical') {
            return Math.max(
                80 + TL_NODE_HEIGHT / 2,
                Math.min(TL_CANVAS_H - 80 - TL_NODE_HEIGHT / 2, rawPos),
            );
        }
        return Math.max(
            80 + TL_NODE_WIDTH / 2,
            Math.min(TL_CANVAS_W - 80 - TL_NODE_WIDTH / 2, rawPos),
        );
    };

    const getTLNodePos = (node: PlanNode, idx: number, layout: 'horizontal' | 'vertical' = 'horizontal', sideStackIndex = 0) => {
        const stackGap = 20;
        const offset = Math.max(40, Math.min(520, node.timelineOffset ?? TL_NODE_GAP)) + sideStackIndex * (layout === 'vertical' ? TL_NODE_WIDTH + stackGap : TL_NODE_HEIGHT + stackGap);
        if (layout === 'vertical') {
            const side = getTLNodeSide(node, idx, layout);
            const axisPos = getTLNodeAxisPos(node, idx, layout);
            const x = side === 'right' ? TL_AXIS_X + offset : TL_AXIS_X - offset - TL_NODE_WIDTH;
            const y = axisPos - TL_NODE_HEIGHT / 2;
            return { x, y, side, offset, axisPos };
        }
        const side = getTLNodeSide(node, idx, layout);
        const axisPos = getTLNodeAxisPos(node, idx, layout);
        const x = axisPos - TL_NODE_WIDTH / 2;
        const y = side === 'below' ? TL_AXIS_Y + offset : TL_AXIS_Y - offset - TL_NODE_HEIGHT;
        return { x, y, side, offset, axisPos };
    };

    const getTimelineNodeStackMap = (nodes: PlanNode[]) => {
        const counts = new Map<string, number>();
        const stack = new Map<string, number>();
        nodes.forEach((node, idx) => {
            if (node.timelineStack !== undefined) {
                stack.set(node.id, node.timelineStack);
                return;
            }
            const axisPos = Math.round(node.timelinePos ?? node.timelineX ?? (240 + idx * TL_NODE_SPACING));
            const lane = getTLNodeLane(node, idx);
            const key = `${axisPos}:${lane}`;
            const stackIndex = counts.get(key) || 0;
            stack.set(node.id, stackIndex);
            counts.set(key, stackIndex + 1);
        });
        return stack;
    };

    const getTimelineAxisRange = (plan: GrandPlan) => {
        const isVerticalTimeline = plan.timelineLayout === 'vertical';
        const positions = plan.root.children.map((node, idx) => getTLNodePos(node, idx, isVerticalTimeline ? 'vertical' : 'horizontal').axisPos);
        if (positions.length === 0) {
            const start = 160;
            const end = 880;
            return { start, addStart: start + TL_AXIS_START_CONTROL, end, length: end - start };
        }
        const min = Math.min(...positions);
        const max = Math.max(...positions);
        const start = Math.max(40, min - 180);
        const addStart = start + TL_AXIS_START_CONTROL;
        const end = Math.min(isVerticalTimeline ? TL_CANVAS_H - 40 : TL_CANVAS_W - 40, max + 180);
        return { start, addStart, end, length: Math.max(240, end - start) };
    };

    const addTimelineNode = (axisPos: number) => {
        if (!activePlanId) return;
        const currentPlan = plans.find(p => p.id === activePlanId);
        if (!currentPlan) return;
        const isVerticalTimeline = currentPlan.timelineLayout === 'vertical';
        const existingCount = currentPlan.root.children.length;
        const side: TimelineSide = isVerticalTimeline
            ? (existingCount % 2 === 0 ? 'right' : 'left')
            : (existingCount % 2 === 0 ? 'above' : 'below');
        const newNode: PlanNode = {
            id: `tl-${Date.now()}`,
            content: '新节点',
            children: [],
            timelineX: isVerticalTimeline
                ? Math.max(80 + TL_NODE_HEIGHT / 2, Math.min(TL_CANVAS_H - TL_NODE_HEIGHT / 2 - 80, axisPos))
                : Math.max(80 + TL_NODE_WIDTH / 2, Math.min(TL_CANVAS_W - TL_NODE_WIDTH / 2 - 80, axisPos)),
            timelinePos: isVerticalTimeline
                ? Math.max(80 + TL_NODE_HEIGHT / 2, Math.min(TL_CANVAS_H - TL_NODE_HEIGHT / 2 - 80, axisPos))
                : Math.max(80 + TL_NODE_WIDTH / 2, Math.min(TL_CANVAS_W - TL_NODE_WIDTH / 2 - 80, axisPos)),
            timelineLane: side === 'above' || side === 'right' ? 'positive' : 'negative',
            timelineSide: side,
            timelineOffset: TL_NODE_GAP,
        };
        setSelectedNodeId(newNode.id);
        setSelectedNodeIds(new Set([newNode.id]));
        setHoveredNodeId(null);
        setPlans(prevPlans => prevPlans.map(p => p.id !== activePlanId ? p : normalizePlanForStorage({
            ...p,
            root: { ...p.root, children: [...p.root.children, newNode] },
        })));
    };

    const handleTLNodePointerDown = (e: React.PointerEvent, nodeId: string) => {
        if (!activePlan) return;
        e.stopPropagation();
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        const node = activePlan.root.children.find(n => n.id === nodeId);
        if (!node) return;
        const idx = activePlan.root.children.findIndex(n => n.id === nodeId);
        const isVerticalTimeline = activePlan.timelineLayout === 'vertical';
        const pos = getTLNodePos(node, idx, isVerticalTimeline ? 'vertical' : 'horizontal');
        draggingTLRef.current = {
            origAxis: pos.axisPos,
            origOffset: pos.offset,
            pointerStart: { x: e.clientX, y: e.clientY },
        };
        setDraggingTLNodeId(nodeId);
    };

    const handleTLNodePointerMove = (e: React.PointerEvent) => {
        const isVerticalTimeline = activePlan?.timelineLayout === 'vertical';
        if (draggingTLLineNodeId && draggingTLLineRef.current && activePlanId) {
            e.stopPropagation();
            const node = activePlan?.root.children.find(n => n.id === draggingTLLineNodeId);
            const rawSide: TimelineSide = node?.timelineSide || (isVerticalTimeline ? 'right' : 'above');
            const side: TimelineSide = node ? getTLNodeSide(node, activePlan?.root.children.findIndex(n => n.id === draggingTLLineNodeId) ?? 0, isVerticalTimeline ? 'vertical' : 'horizontal') : rawSide;
            const delta = isVerticalTimeline
                ? (e.clientX - draggingTLLineRef.current.pointerStart.x) / scale
                : (e.clientY - draggingTLLineRef.current.pointerStart.y) / scale;
            const signedOffset = isVerticalTimeline
                ? (side === 'left' ? draggingTLLineRef.current.origOffset - delta : draggingTLLineRef.current.origOffset + delta)
                : (side === 'above' ? draggingTLLineRef.current.origOffset - delta : draggingTLLineRef.current.origOffset + delta);
            const newOffset = Math.max(40, Math.min(520, signedOffset));
            setPlans(prevPlans => prevPlans.map(p => p.id !== activePlanId ? p : normalizePlanForStorage({
                ...p,
                root: {
                    ...p.root,
                    children: p.root.children.map(n => n.id === draggingTLLineNodeId ? { ...n, timelineOffset: newOffset } : n),
                },
            })));
            return;
        }
        if (!draggingTLNodeId || !draggingTLRef.current || !activePlanId) return;
        e.stopPropagation();
        const dx = (e.clientX - draggingTLRef.current.pointerStart.x) / scale;
        const dy = (e.clientY - draggingTLRef.current.pointerStart.y) / scale;
        const currentNode = activePlan?.root.children.find(n => n.id === draggingTLNodeId);
        const currentIdx = activePlan?.root.children.findIndex(n => n.id === draggingTLNodeId) ?? 0;
        const oldSide: TimelineSide = currentNode ? getTLNodeSide(currentNode, currentIdx, isVerticalTimeline ? 'vertical' : 'horizontal') : (isVerticalTimeline ? 'right' : 'above');
        if (isVerticalTimeline) {
            const newAxis = Math.max(80 + TL_NODE_HEIGHT / 2, Math.min(TL_CANVAS_H - TL_NODE_HEIGHT / 2 - 80, draggingTLRef.current.origAxis + dy));
            const signedDistance = oldSide === 'left'
                ? draggingTLRef.current.origOffset - dx
                : draggingTLRef.current.origOffset + dx;
            const newSide: TimelineSide = signedDistance < 0 ? (oldSide === 'left' ? 'right' : 'left') : oldSide;
            const newOffset = Math.max(40, Math.min(520, Math.abs(signedDistance)));
            setPlans(prevPlans => prevPlans.map(p => p.id !== activePlanId ? p : normalizePlanForStorage({
                ...p,
                root: {
                    ...p.root,
                    children: p.root.children.map(n => n.id === draggingTLNodeId
                        ? { ...n, timelineX: newAxis, timelinePos: newAxis, timelineLane: newSide === 'right' ? 'positive' : 'negative', timelineSide: newSide, timelineOffset: newOffset }
                        : n),
                },
            })));
            return;
        }
        const newX = Math.max(80 + TL_NODE_WIDTH / 2, Math.min(TL_CANVAS_W - TL_NODE_WIDTH / 2 - 80, draggingTLRef.current.origAxis + dx));
        const signedDistance = oldSide === 'above'
            ? draggingTLRef.current.origOffset - dy
            : draggingTLRef.current.origOffset + dy;
        const newSide: TimelineSide = signedDistance < 0 ? (oldSide === 'above' ? 'below' : 'above') : oldSide;
        const newOffset = Math.max(40, Math.min(520, Math.abs(signedDistance)));
        setPlans(prevPlans => prevPlans.map(p => p.id !== activePlanId ? p : normalizePlanForStorage({
            ...p,
            root: {
                ...p.root,
                children: p.root.children.map(n => n.id === draggingTLNodeId
                    ? { ...n, timelineX: newX, timelinePos: newX, timelineLane: newSide === 'above' ? 'positive' : 'negative', timelineSide: newSide, timelineOffset: newOffset }
                    : n),
            },
        })));
    };

    const handleTLLinePointerDown = (e: React.PointerEvent, nodeId: string) => {
        if (!activePlan) return;
        e.stopPropagation();
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        const node = activePlan.root.children.find(n => n.id === nodeId);
        if (!node) return;
        draggingTLLineRef.current = {
            origOffset: Math.max(40, Math.min(520, node.timelineOffset ?? TL_NODE_GAP)),
            pointerStart: { x: e.clientX, y: e.clientY },
        };
        setDraggingTLLineNodeId(nodeId);
    };

    const handleTLNodePointerUp = (e?: React.PointerEvent) => {
        e?.stopPropagation();
        setDraggingTLNodeId(null);
        draggingTLRef.current = null;
        setDraggingTLLineNodeId(null);
        draggingTLLineRef.current = null;
    };

    const updateTimelineAxisStyle = (style: Partial<NodeStyle>) => {
        if (!activePlanId) return;
        setPlans(prevPlans => prevPlans.map(p => p.id === activePlanId ? {
            ...p,
            root: { ...p.root, style: { ...p.root.style, ...style } },
        } : p));
    };

    const ganttBarDragRef = useRef<{
        nodeId: string;
        barId: string;
        mode: 'move' | 'start' | 'end';
        pointerStartX: number;
        pointerStartY: number;
        startCol: number;
        endCol: number;
        columnsCount: number;
    } | null>(null);
    const ganttResizeDragRef = useRef<{
        mode: 'col' | 'row' | 'label' | 'header';
        index?: number;
        pointerStartX: number;
        pointerStartY: number;
        startSize: number;
    } | null>(null);
    const [draggingGanttBarKey, setDraggingGanttBarKey] = useState<string | null>(null);
    const [ganttOverlayBarKey, setGanttOverlayBarKey] = useState<string | null>(null);
    const [ganttResizeGuide, setGanttResizeGuide] = useState<{ axis: 'x' | 'y'; position: number } | null>(null);
    const [ganttHeaderCtxMenu, setGanttHeaderCtxMenu] = useState<{ rowIndex: number; colIndex: number; x: number; y: number; forceColStyle?: boolean } | null>(null);
    const [ganttHeaderRowCtxMenu, setGanttHeaderRowCtxMenu] = useState<{ rowIndex: number; x: number; y: number } | null>(null);
    const [ganttRowCtxMenu, setGanttRowCtxMenu] = useState<{ rowIdx: number; x: number; y: number } | null>(null);
    const [ganttCornerCtxMenu, setGanttCornerCtxMenu] = useState<{ x: number; y: number } | null>(null);
    const [ganttHeaderCellSel, setGanttHeaderCellSel] = useState<{ rowIndex: number; anchorCol: number; focusCol: number } | null>(null);
    const [ganttHeaderCellSelecting, setGanttHeaderCellSelecting] = useState(false);
    const [ganttColSel, setGanttColSel] = useState<number | null>(null);
    const [ganttRowSel, setGanttRowSel] = useState<number | null>(null);
    const [ganttHeaderRowSel, setGanttHeaderRowSel] = useState<number | null>(null);
    // 横向甘特图：阶段行行把手只在悬停对应阶段行第一列单元格/把手时显示。
    const [ganttHeaderRowHandleHover, setGanttHeaderRowHandleHover] = useState<number | null>(null);
    const [ganttVerticalRowHandleHover, setGanttVerticalRowHandleHover] = useState<number | null>(null);
    const [ganttVerticalHeaderRowHandleHover, setGanttVerticalHeaderRowHandleHover] = useState<number | null>(null);
    const [ganttRowCellSel, setGanttRowCellSel] = useState<{ anchorRow: number; focusRow: number } | null>(null);
    const [ganttRowCellSelecting, setGanttRowCellSelecting] = useState(false);
    const [ganttLineStyleTarget, setGanttLineStyleTarget] = useState<{ type: 'row' | 'col' | 'headerCell' | 'headerRow' | 'rowHeaderCell' | 'corner'; key: string; x: number; y: number } | null>(null);
    const [ganttLineStylePanel, setGanttLineStylePanel] = useState<'fill' | 'border' | 'text' | 'size' | 'format' | null>(null);
    const [ganttInlineInsertCount, setGanttInlineInsertCount] = useState('1');
    const [ganttToolbarNodeId, setGanttToolbarNodeId] = useState<string | null>(null);
    const [ganttToolbarPanel, setGanttToolbarPanel] = useState<'fill' | 'border' | 'text' | 'size' | 'format' | null>(null);
    const [ganttStatusNodeId, setGanttStatusNodeId] = useState<string | null>(null);
    const [ganttAttachmentTarget, setGanttAttachmentTarget] = useState<{ nodeId: string; barId: string } | null>(null);
    const [tableAttachmentTarget, setTableAttachmentTarget] = useState<{ nodeId: string; barId: string } | null>(null);
    const [selectedGanttBar, setSelectedGanttBar] = useState<{ nodeId: string; barId: string } | null>(null);
    const [expandedGanttTaskBars, setExpandedGanttTaskBars] = useState<Set<string>>(new Set());
    useEffect(() => {
        if (!ganttToolbarNodeId && !ganttStatusNodeId) return;
        const closeGanttOverlays = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (target.closest('.gp-gantt-node-toolbar, .gp-gantt-node-popover, .gp-gantt-bar-actions, .gp-gantt-bar-task-popover')) return;
            setGanttToolbarNodeId(null);
            setGanttToolbarPanel(null);
            setGanttStatusNodeId(null);
            setGanttOverlayBarKey(null);
        };
        // capture 阶段监听，避免被甘特容器 onMouseDown 的 stopPropagation（bubble）拦截，
        // 这样点击甘特图内任意其他位置也能关闭弹框（参考思维导图节点：点空白处关闭）
        document.addEventListener('mousedown', closeGanttOverlays, true);
        return () => document.removeEventListener('mousedown', closeGanttOverlays, true);
    }, [ganttToolbarNodeId, ganttStatusNodeId, setGanttOverlayBarKey]);
    // 点击甘特条（及其浮层/编辑项）之外任意位置（含表格外其他视图）时取消选中
    useEffect(() => {
        if (!selectedGanttBar) return;
        const onDocMouseDown = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (target.closest('.gp-gantt-bar, .gp-gantt-bar-task-popover')) return;
            setSelectedGanttBar(null);
        };
        document.addEventListener('mousedown', onDocMouseDown, true);
        return () => document.removeEventListener('mousedown', onDocMouseDown, true);
    }, [selectedGanttBar, setSelectedGanttBar]);
    useEffect(() => {
        if (!ganttHeaderCellSel && ganttColSel === null && ganttRowSel === null && ganttHeaderRowSel === null) return;
        const onDocMouseDown = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (target.closest('.gp-gantt-ctx-menu')) return;
            const cell = target.closest('.gp-gantt-col-header, .gp-gantt-stage-header-cell') as HTMLElement | null;
            if (ganttHeaderCellSel) {
                const rowIndex = Number(cell?.dataset.ganttHeaderRow);
                const colIndex = Number(cell?.dataset.ganttHeaderCol);
                const startCol = Math.min(ganttHeaderCellSel.anchorCol, ganttHeaderCellSel.focusCol);
                const endCol = Math.max(ganttHeaderCellSel.anchorCol, ganttHeaderCellSel.focusCol);
                if (cell && rowIndex === ganttHeaderCellSel.rowIndex && colIndex >= startCol && colIndex <= endCol) return;
            }
            if (ganttColSel !== null) {
                const colHandle = target.closest('.gp-gantt-reorder-handle.is-col, .gp-gantt-resize-handle.is-col') as HTMLElement | null;
                const colIndex = Number(cell?.dataset.ganttHeaderCol);
                if ((cell && colIndex === ganttColSel) || colHandle) return;
            }
            if (ganttRowSel !== null) {
                const rowCell = target.closest('.gp-gantt-left-row') as HTMLElement | null;
                const rowHandle = target.closest('.gp-gantt-reorder-handle.is-row, .gp-gantt-resize-handle.is-row') as HTMLElement | null;
                const rowIndex = Number(rowCell?.dataset.ganttRowIndex);
                if ((rowCell && rowIndex === ganttRowSel) || rowHandle) return;
            }
            if (ganttHeaderRowSel !== null && target.closest('.gp-gantt-reorder-handle.is-header-row')) return;
            setGanttHeaderCellSel(null);
            setGanttHeaderCellSelecting(false);
            setGanttColSel(null);
            setGanttRowSel(null);
            setGanttHeaderRowSel(null);
        };
        document.addEventListener('mousedown', onDocMouseDown, true);
        return () => document.removeEventListener('mousedown', onDocMouseDown, true);
    }, [ganttHeaderCellSel, ganttColSel, ganttRowSel, ganttHeaderRowSel]);
    useEffect(() => {
        if (!ganttRowCellSel) return;
        const onDocMouseDown = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (target.closest('.gp-gantt-ctx-menu')) return;
            const cell = target.closest('.gp-gantt-left-row, .gp-gantt-task-header') as HTMLElement | null;
            const startRow = Math.min(ganttRowCellSel.anchorRow, ganttRowCellSel.focusRow);
            const endRow = Math.max(ganttRowCellSel.anchorRow, ganttRowCellSel.focusRow);
            const rowIndex = Number(cell?.dataset.ganttRowIndex);
            if (cell && rowIndex >= startRow && rowIndex <= endRow) return;
            setGanttRowCellSel(null);
            setGanttRowCellSelecting(false);
        };
        document.addEventListener('mousedown', onDocMouseDown, true);
        return () => document.removeEventListener('mousedown', onDocMouseDown, true);
    }, [ganttRowCellSel]);
    useEffect(() => {
        if (!ganttRowCellSelecting) return;
        const onDocMouseUp = () => setGanttRowCellSelecting(false);
        document.addEventListener('mouseup', onDocMouseUp);
        return () => document.removeEventListener('mouseup', onDocMouseUp);
    }, [ganttRowCellSelecting]);
    useEffect(() => {
        if (!ganttLineStyleTarget) return;
        const onDocMouseDown = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (target.closest('.gp-gantt-line-style-toolbar, .gp-gantt-ctx-menu')) return;
            setGanttLineStyleTarget(null);
            setGanttLineStylePanel(null);
        };
        document.addEventListener('mousedown', onDocMouseDown, true);
        return () => document.removeEventListener('mousedown', onDocMouseDown, true);
    }, [ganttLineStyleTarget]);
    const ganttReorderDragRef = useRef<{
        kind: 'row' | 'col' | 'header-row';
        fromIndex: number;
        previewText: string;
        previewWidth: number;
        previewHeight: number;
    } | null>(null);
    const ganttReorderHoldTimerRef = useRef<number | null>(null);
    const [ganttReorderDrop, setGanttReorderDrop] = useState<{ kind: 'row' | 'col' | 'header-row'; toIndex: number } | null>(null);
    const [ganttReorderPreview, setGanttReorderPreview] = useState<{ kind: 'row' | 'col' | 'header-row'; text: string; x: number; y: number; width: number; height: number } | null>(null);
    const ganttContainerRef = useRef<HTMLDivElement>(null);

    const tableBarDragRef = useRef<{
        nodeId: string;
        barId: string;
        mode: 'move' | 'start' | 'end';
        pointerStartX: number;
        pointerStartY: number;
        startCol: number;
        endCol: number;
        columnsCount: number;
    } | null>(null);
    const tableResizeDragRef = useRef<{
        mode: 'col' | 'row' | 'label' | 'header';
        index?: number;
        pointerStartX: number;
        pointerStartY: number;
        startSize: number;
    } | null>(null);
    const [draggingTableBarKey, setDraggingTableBarKey] = useState<string | null>(null);
    const [tableOverlayBarKey, setTableOverlayBarKey] = useState<string | null>(null);
    const [tableResizeGuide, setTableResizeGuide] = useState<{ axis: 'x' | 'y'; position: number } | null>(null);
    const [tableHeaderCtxMenu, setTableHeaderCtxMenu] = useState<{ rowIndex: number; colIndex: number; x: number; y: number; forceColStyle?: boolean } | null>(null);
    const [tableHeaderRowCtxMenu, setTableHeaderRowCtxMenu] = useState<{ rowIndex: number; x: number; y: number } | null>(null);
    const [tableRowCtxMenu, setTableRowCtxMenu] = useState<{ rowIdx: number; x: number; y: number } | null>(null);
    const [tableCornerCtxMenu, setTableCornerCtxMenu] = useState<{ x: number; y: number } | null>(null);
    const [tableHeaderCellSel, setTableHeaderCellSel] = useState<{ rowIndex: number; anchorCol: number; focusCol: number } | null>(null);
    const [tableHeaderCellSelecting, setTableHeaderCellSelecting] = useState(false);
    const [tableColSel, setTableColSel] = useState<number | null>(null);
    const [tableRowSel, setTableRowSel] = useState<number | null>(null);
    const [tableHeaderRowSel, setTableHeaderRowSel] = useState<number | null>(null);
    const [tableRowCellSel, setTableRowCellSel] = useState<{ anchorRow: number; focusRow: number } | null>(null);
    const [tableRowCellSelecting, setTableRowCellSelecting] = useState(false);
    const [tableNodeCellSel, setTableNodeCellSel] = useState<{ anchorRow: number; anchorCol: number; focusRow: number; focusCol: number } | null>(null);
    const [tableNodeCellSelecting, setTableNodeCellSelecting] = useState(false);
    const [tableNodeCtxMenu, setTableNodeCtxMenu] = useState<{ rowIdx: number; colIdx: number; x: number; y: number } | null>(null);
    const [tableLineStyleTarget, setTableLineStyleTarget] = useState<{ type: 'row' | 'col' | 'headerCell' | 'headerRow' | 'rowHeaderCell' | 'corner' | 'nodeCell'; key: string; x: number; y: number } | null>(null);
    const [tableLineStylePanel, setTableLineStylePanel] = useState<'fill' | 'border' | 'text' | 'size' | 'format' | null>(null);
    const [tableInlineInsertCount, setTableInlineInsertCount] = useState('1');
    const [tableToolbarNodeId, setTableToolbarNodeId] = useState<string | null>(null);
    const [tableToolbarPanel, setTableToolbarPanel] = useState<'fill' | 'border' | 'text' | 'size' | 'format' | null>(null);
    const [tableStatusBarKey, setTableStatusBarKey] = useState<string | null>(null);
    const [selectedTableBar, setSelectedTableBar] = useState<{ nodeId: string; barId: string } | null>(null);
    const [expandedTableTaskBars, setExpandedTableTaskBars] = useState<Set<string>>(new Set());
    const [hoveredTableBarKey, setHoveredTableBarKey] = useState<string | null>(null);
    useEffect(() => {
        if (!tableToolbarNodeId && !tableStatusBarKey) return;
        const closeTableOverlays = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (target.closest('.gp-table-node-toolbar, .gp-table-node-popover, .gp-table-bar-actions, .gp-table-bar-task-popover')) return;
            setTableToolbarNodeId(null);
            setTableToolbarPanel(null);
            setTableStatusBarKey(null);
            setTableOverlayBarKey(null);
        };
        // capture 阶段监听，避免被甘特容器 onMouseDown 的 stopPropagation（bubble）拦截，
        // 这样点击甘特图内任意其他位置也能关闭弹框（参考思维导图节点：点空白处关闭）
        document.addEventListener('mousedown', closeTableOverlays, true);
        return () => document.removeEventListener('mousedown', closeTableOverlays, true);
    }, [tableToolbarNodeId, tableStatusBarKey, setTableOverlayBarKey]);
    // 点击甘特条（及其浮层/编辑项）之外任意位置（含表格外其他视图）时取消选中
    useEffect(() => {
        if (!selectedTableBar) return;
        const onDocMouseDown = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (target.closest('.gp-table-bar, .gp-table-bar-task-popover')) return;
            setSelectedTableBar(null);
        };
        document.addEventListener('mousedown', onDocMouseDown, true);
        return () => document.removeEventListener('mousedown', onDocMouseDown, true);
    }, [selectedTableBar, setSelectedTableBar]);
    useEffect(() => {
        if (!tableHeaderCellSel && tableColSel === null && tableRowSel === null && tableHeaderRowSel === null) return;
        const onDocMouseDown = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (target.closest('.gp-table-ctx-menu')) return;
            const cell = target.closest('.gp-table-col-header, .gp-table-stage-header-cell') as HTMLElement | null;
            if (tableHeaderCellSel) {
                const rowIndex = Number(cell?.dataset.tableHeaderRow);
                const colIndex = Number(cell?.dataset.tableHeaderCol);
                const startCol = Math.min(tableHeaderCellSel.anchorCol, tableHeaderCellSel.focusCol);
                const endCol = Math.max(tableHeaderCellSel.anchorCol, tableHeaderCellSel.focusCol);
                if (cell && rowIndex === tableHeaderCellSel.rowIndex && colIndex >= startCol && colIndex <= endCol) return;
            }
            if (tableColSel !== null) {
                const colHandle = target.closest('.gp-table-reorder-handle.is-col, .gp-table-resize-handle.is-col') as HTMLElement | null;
                const colIndex = Number(cell?.dataset.tableHeaderCol);
                if ((cell && colIndex === tableColSel) || colHandle) return;
            }
            if (tableRowSel !== null) {
                const rowCell = target.closest('.gp-table-left-row') as HTMLElement | null;
                const rowHandle = target.closest('.gp-table-reorder-handle.is-row, .gp-table-resize-handle.is-row') as HTMLElement | null;
                const rowIndex = Number(rowCell?.dataset.tableRowIndex);
                if ((rowCell && rowIndex === tableRowSel) || rowHandle) return;
            }
            if (tableHeaderRowSel !== null && target.closest('.gp-table-reorder-handle.is-header-row')) return;
            setTableHeaderCellSel(null);
            setTableHeaderCellSelecting(false);
            setTableColSel(null);
            setTableRowSel(null);
            setTableHeaderRowSel(null);
        };
        document.addEventListener('mousedown', onDocMouseDown, true);
        return () => document.removeEventListener('mousedown', onDocMouseDown, true);
    }, [tableHeaderCellSel, tableColSel, tableRowSel, tableHeaderRowSel]);
    useEffect(() => {
        if (!tableRowCellSel) return;
        const onDocMouseDown = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (target.closest('.gp-table-ctx-menu')) return;
            const cell = target.closest('.gp-table-left-row, .gp-table-task-header') as HTMLElement | null;
            const startRow = Math.min(tableRowCellSel.anchorRow, tableRowCellSel.focusRow);
            const endRow = Math.max(tableRowCellSel.anchorRow, tableRowCellSel.focusRow);
            const rowIndex = Number(cell?.dataset.tableRowIndex);
            if (cell && rowIndex >= startRow && rowIndex <= endRow) return;
            setTableRowCellSel(null);
            setTableRowCellSelecting(false);
        };
        document.addEventListener('mousedown', onDocMouseDown, true);
        return () => document.removeEventListener('mousedown', onDocMouseDown, true);
    }, [tableRowCellSel]);
    useEffect(() => {
        if (!tableRowCellSelecting) return;
        const onDocMouseUp = () => setTableRowCellSelecting(false);
        document.addEventListener('mouseup', onDocMouseUp);
        return () => document.removeEventListener('mouseup', onDocMouseUp);
    }, [tableRowCellSelecting]);
    useEffect(() => {
        if (!tableNodeCellSel) return;
        const onDocMouseDown = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (target.closest('.gp-table-ctx-menu')) return;
            const cell = target.closest('.gp-table-cell') as HTMLElement | null;
            if (!cell) {
                setTableNodeCellSel(null);
                return;
            }
            const sel = (() => {
                if (!tableNodeCellSel) return null;
                const { anchorRow, anchorCol, focusRow, focusCol } = tableNodeCellSel;
                return {
                    startRow: Math.min(anchorRow, focusRow),
                    endRow: Math.max(anchorRow, focusRow),
                    startCol: Math.min(anchorCol, focusCol),
                    endCol: Math.max(anchorCol, focusCol),
                };
            })();
            if (sel) {
                const rowIdx = Number(cell.closest('[data-table-grid-row-index]')?.getAttribute('data-table-grid-row-index'));
                const colIdx = Number(cell.getAttribute('data-col-index'));
                if (!isNaN(rowIdx) && !isNaN(colIdx) && rowIdx >= sel.startRow && rowIdx <= sel.endRow && colIdx >= sel.startCol && colIdx <= sel.endCol) {
                    return;
                }
            }
            setTableNodeCellSel(null);
        };
        document.addEventListener('mousedown', onDocMouseDown, true);
        return () => document.removeEventListener('mousedown', onDocMouseDown, true);
    }, [tableNodeCellSel]);
    useEffect(() => {
        if (!tableLineStyleTarget) return;
        const onDocMouseDown = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (target.closest('.gp-table-line-style-toolbar, .gp-table-ctx-menu')) return;
            setTableLineStyleTarget(null);
            setTableLineStylePanel(null);
        };
        document.addEventListener('mousedown', onDocMouseDown, true);
        return () => document.removeEventListener('mousedown', onDocMouseDown, true);
    }, [tableLineStyleTarget]);
    const tableReorderDragRef = useRef<{
        kind: 'row' | 'col' | 'header-row';
        fromIndex: number;
        previewText: string;
        previewWidth: number;
        previewHeight: number;
    } | null>(null);
    const tableReorderHoldTimerRef = useRef<number | null>(null);
    const [tableReorderDrop, setTableReorderDrop] = useState<{ kind: 'row' | 'col' | 'header-row'; toIndex: number } | null>(null);
    const [tableReorderPreview, setTableReorderPreview] = useState<{ kind: 'row' | 'col' | 'header-row'; text: string; x: number; y: number; width: number; height: number } | null>(null);
    const tableContainerRef = useRef<HTMLDivElement>(null);

    const renderGanttView = (plan: GrandPlan) => {
        const flatRows = [
            ...(plan.root.isGanttRow === false ? [] : [plan.root]),
            ...flattenPlanNodes(plan.root).slice(1).map(node => ({ ...node, children: [] }))
        ];
        const savedRowOrder = plan.root.ganttRowOrder ?? [];
        const rows = savedRowOrder.length
            ? [...flatRows].sort((a, b) => {
                const aIdx = savedRowOrder.indexOf(a.id);
                const bIdx = savedRowOrder.indexOf(b.id);
                if (aIdx === -1 && bIdx === -1) return 0;
                if (aIdx === -1) return 1;
                if (bIdx === -1) return -1;
                return aIdx - bIdx;
            })
            : flatRows;
        const columns = plan.root.ganttColumns?.length ? plan.root.ganttColumns : ['阶段 1', '阶段 2', '阶段 3', '阶段 4'];
        const isVertical = plan.timelineLayout === 'vertical';
        const defaultColWidth = 140;
        const defaultRowHeight = 50;
        const labelWidth = plan.root.ganttLabelWidth ?? 80;
        const headerRows = plan.root.ganttHeaderRows?.length ? plan.root.ganttHeaderRows : [columns];
        const headerMerges = (plan.root.ganttHeaderMerges ?? [])
            .filter(m => m.rowIndex >= 0 && m.rowIndex < headerRows.length && m.startCol >= 0 && m.endCol > m.startCol && m.startCol < columns.length)
            .map(m => ({ ...m, endCol: Math.min(m.endCol, columns.length - 1) }));
        const rowMerges = (plan.root.ganttRowMerges ?? [])
            .filter(m => m.startRow >= 0 && m.endRow > m.startRow && m.startRow < rows.length)
            .map(m => ({ startRow: m.startRow, endRow: Math.min(m.endRow, rows.length - 1) }));
        const ganttRowStyles = plan.root.ganttRowStyles ?? {};
        const ganttColStyles = plan.root.ganttColStyles ?? {};
        const ganttHeaderCellStyles = plan.root.ganttHeaderCellStyles ?? {};
        const ganttHeaderRowStyles = plan.root.ganttHeaderRowStyles ?? {};
        const ganttRowHeaderCellStyles = plan.root.ganttRowHeaderCellStyles ?? {};
        const defaultHeaderRowHeight = plan.root.ganttHeaderHeight ?? 42;
        const headerRowHeights = headerRows.map((_row, idx) => plan.root.ganttHeaderRowHeights?.[idx] ?? defaultHeaderRowHeight);
        const headerHeight = headerRowHeights.reduce((sum, h) => sum + h, 0);
        const stageLabelWidth = isVertical ? headerRowHeights.reduce((sum, width) => sum + width, 0) : labelWidth;
        const topHeaderHeight = isVertical ? labelWidth : headerHeight;
        const bodyOffset = 0;
        const rowSizes = rows.map((node, idx) => {
            const lines = Math.max(1, node.content.split(/\n/).length);
            const fallback = Math.max(defaultRowHeight, 28 + lines * 20);
            return plan.root.ganttRowHeights?.[idx] ?? fallback;
        });
        const colSizes = columns.map((_col, idx) => plan.root.ganttColumnWidths?.[idx] ?? defaultColWidth);
        const makeGanttBarKey = (nodeId: string, barId: string) => `${nodeId}::${barId}`;
        const resolveGanttBarFill = (node: PlanNode) => node.style?.backgroundColor
            ? resolveFillColor(node.style.backgroundColor, node.style.bgOpacity ?? 100, !!isDark)
            : (isDark ? '#ffffff' : '#000000');
        const effectiveBars = (node: PlanNode): GanttBarEntry[] => {
            const sourceBars = node.ganttBars?.length
                ? node.ganttBars
                : [{ id: 'primary', start: node.ganttBarStart ?? 0, end: node.ganttBarEnd ?? node.ganttBarStart ?? 0, text: node.ganttBarText }];
            const seen = new Map<string, number>();
            return sourceBars.map((bar, idx) => {
                const baseId = bar.id || `bar_${idx}`;
                const count = seen.get(baseId) ?? 0;
                seen.set(baseId, count + 1);
                return count === 0 ? { ...bar, id: baseId } : { ...bar, id: `${baseId}_${idx}` };
            });
        };
        const getGanttCoveredCols = (bars: GanttBarEntry[]) => {
            const covered = new Set<number>();
            bars.forEach(bar => {
                const start = Math.max(0, Math.min(bar.start, bar.end, columns.length - 1));
                const end = Math.max(0, Math.min(Math.max(bar.start, bar.end), columns.length - 1));
                for (let colIdx = start; colIdx <= end; colIdx += 1) covered.add(colIdx);
            });
            return covered;
        };
        const totalWidth = colSizes.reduce((sum, width) => sum + width, 0);
        const getOffset = (sizes: number[], index: number) => sizes.slice(0, index).reduce((sum, size) => sum + size, 0);
        const getSpanSize = (sizes: number[], start: number, end: number) => sizes.slice(start, end + 1).reduce((sum, size) => sum + size, 0);
        const getMergeInfo = (rowIndex: number, colIndex: number) =>
            headerMerges.find(m => m.rowIndex === rowIndex && colIndex >= m.startCol && colIndex <= m.endCol);
        const isMergedAway = (rowIndex: number, colIndex: number) => {
            const merge = getMergeInfo(rowIndex, colIndex);
            return !!merge && colIndex > merge.startCol;
        };
        const getHeaderSelRange = () => {
            if (!ganttHeaderCellSel) return null;
            const { rowIndex, anchorCol, focusCol } = ganttHeaderCellSel;
            return { rowIndex, startCol: Math.min(anchorCol, focusCol), endCol: Math.max(anchorCol, focusCol) };
        };
        const isHeaderCellSelected = (rowIndex: number, colIndex: number) => {
            const sel = getHeaderSelRange();
            return !!sel && sel.rowIndex === rowIndex && colIndex >= sel.startCol && colIndex <= sel.endCol;
        };
        const getVerticalRowHeaderSelRange = () => {
            if (!ganttRowCellSel) return null;
            const { anchorRow, focusRow } = ganttRowCellSel;
            return { startRow: Math.min(anchorRow, focusRow), endRow: Math.max(anchorRow, focusRow) };
        };
        const isVerticalRowHeaderCellSelected = (rowIdx: number) => {
            const sel = getVerticalRowHeaderSelRange();
            return !!sel && rowIdx >= sel.startRow && rowIdx <= sel.endRow;
        };
        const isGanttColSelected = (colIndex: number) => ganttColSel === colIndex;
        const isGanttRowSelected = (rowIndex: number) => ganttRowSel === rowIndex;
        const getRowCellSelRange = () => {
            if (!ganttRowCellSel) return null;
            const { anchorRow, focusRow } = ganttRowCellSel;
            return { startRow: Math.min(anchorRow, focusRow), endRow: Math.max(anchorRow, focusRow) };
        };
        const isRowCellSelected = (rowIdx: number) => {
            const sel = getRowCellSelRange();
            return !!sel && rowIdx >= sel.startRow && rowIdx <= sel.endRow;
        };
        const getRowMergeFor = (rowIdx: number) =>
            rowMerges.find(m => rowIdx >= m.startRow && rowIdx <= m.endRow) ?? null;
        const mergeRowCells = (startRow: number, endRow: number) => {
            const start = Math.max(0, Math.min(startRow, endRow));
            const end = Math.min(rows.length - 1, Math.max(startRow, endRow));
            if (end <= start) return;
            const next = rowMerges.filter(m => !(m.startRow <= end && m.endRow >= start));
            next.push({ startRow: start, endRow: end });
            updateGanttRootFields({ ganttRowMerges: next });
        };
        const splitRowCell = (rowIdx: number) => {
            updateGanttRootFields({
                ganttRowMerges: rowMerges.filter(m => !(rowIdx >= m.startRow && rowIdx <= m.endRow)),
            });
        };
        const headerCellStyleKey = (rowIndex: number, colIndex: number) => {
            const merge = getMergeInfo(rowIndex, colIndex);
            return `${rowIndex}:${merge ? merge.startCol : colIndex}`;
        };
        const getStyleFill = (style?: GanttLineStyle) => style?.backgroundColor && style.backgroundColor !== 'transparent'
            ? hexToRgba(style.backgroundColor, style.bgOpacity ?? 100)
            : undefined;
        const getStyleBorder = (style?: GanttLineStyle) => style?.borderColor && style.borderColor !== 'transparent'
            ? hexToRgba(style.borderColor, style.borderOpacity ?? 100)
            : undefined;
        const cornerStyle = plan.root.ganttCornerStyle ?? {};
        const cornerBorder = getStyleBorder(cornerStyle);
        const cornerHasBorder = !!cornerBorder || cornerStyle.borderWidth != null || !!cornerStyle.borderStyle;
        const getCornerText = () => plan.root.ganttCornerText ?? '任务排期';
        // 左上角单元格完全独立，仅使用自身 cornerStyle，不受行头任何样式影响
        const cornerCellStyle: React.CSSProperties = {
            background: getStyleFill(cornerStyle),
            borderTopWidth: cornerHasBorder ? cornerStyle.borderWidth ?? 1 : undefined,
            borderTopColor: cornerHasBorder ? cornerBorder ?? 'var(--ink)' : undefined,
            borderTopStyle: cornerHasBorder ? cornerStyle.borderStyle ?? 'solid' : undefined,
            borderRightWidth: cornerHasBorder ? cornerStyle.borderWidth ?? 1 : undefined,
            borderRightColor: cornerHasBorder ? cornerBorder ?? 'var(--ink)' : undefined,
            borderRightStyle: cornerHasBorder ? cornerStyle.borderStyle ?? 'solid' : undefined,
            borderBottomWidth: cornerHasBorder ? cornerStyle.borderWidth ?? 1 : undefined,
            borderBottomColor: cornerHasBorder ? cornerBorder ?? 'var(--ink)' : undefined,
            borderBottomStyle: cornerHasBorder ? cornerStyle.borderStyle ?? 'solid' : undefined,
            borderLeftWidth: cornerHasBorder ? cornerStyle.borderWidth ?? 1 : undefined,
            borderLeftColor: cornerHasBorder ? cornerBorder ?? 'var(--ink)' : undefined,
            borderLeftStyle: cornerHasBorder ? cornerStyle.borderStyle ?? 'solid' : undefined,
            color: cornerStyle.textColor,
            fontSize: cornerStyle.fontSize,
            fontWeight: cornerStyle.fontWeight,
            fontStyle: cornerStyle.fontStyle,
            textDecoration: cornerStyle.textDecoration,
            textAlign: cornerStyle.textAlign,
        };
        // 左上角单元格完全独立，仅使用自身 cornerStyle，不受行头影响
        const cornerTextStyle: React.CSSProperties = {
            color: cornerStyle.textColor,
            opacity: (cornerStyle.textOpacity ?? 100) / 100,
            fontSize: cornerStyle.fontSize,
            fontWeight: cornerStyle.fontWeight,
            fontStyle: cornerStyle.fontStyle,
            textDecoration: cornerStyle.textDecoration,
            textAlign: cornerStyle.textAlign,
        };
        const getGanttTextEl = (barKey: string) => document.querySelector(`[data-gantt-bar-text-id="${barKey}"]`) as HTMLElement | null;
        const saveGanttTextEl = (nodeId: string, barId: string) => {
            const barKey = makeGanttBarKey(nodeId, barId);
            const el = getGanttTextEl(barKey);
            if (!el) return;
            const html = el.innerHTML.trim();
            const node = rows.find(row => row.id === nodeId);
            if (!node) return;
            const bars = effectiveBars(node).map(bar => bar.id === barId ? { ...bar, text: html || undefined } : bar);
            updateNodeFields(nodeId, { ganttBars: bars });
        };
        const focusGanttTextEl = (barKey: string, selectAll = false) => {
            const el = getGanttTextEl(barKey);
            if (!el) return;
            el.focus();
            const range = document.createRange();
            range.selectNodeContents(el);
            range.collapse(!selectAll);
            const sel = window.getSelection();
            sel?.removeAllRanges();
            sel?.addRange(range);
        };
        const renderGanttBarText = (node: PlanNode, bar: GanttBarEntry) => {
            const barKey = makeGanttBarKey(node.id, bar.id);
            const status = bar.status ?? node.status;
            const barStyle = { ...(node.style || {}), ...(bar.style || {}) };
            return (
                <span className="gp-gantt-bar-text-wrap">
                    {status && (
                        <span className="gp-gantt-bar-status" title={STATUS_META[status].label} style={{ color: STATUS_META[status].color }}>
                            <span className="gp-gantt-bar-status-dot" style={{ background: STATUS_META[status].color }} />
                            <span className="gp-gantt-bar-status-label">{STATUS_META[status].label}</span>
                        </span>
                    )}
                    <span
                        className="gp-gantt-bar-text"
                        contentEditable
                        suppressContentEditableWarning
                        data-gantt-bar-text-id={barKey}
                        data-placeholder="时间条文字"
                        style={{ fontSize: barStyle.fontSize || 14, textAlign: barStyle.textAlign || 'center', opacity: (barStyle.textOpacity ?? 100) / 100, fontWeight: barStyle.fontWeight, fontStyle: barStyle.fontStyle, textDecoration: barStyle.textDecoration }}
                        onPointerDown={e => { e.stopPropagation(); setSelectedNodeId(node.id); setSelectedNodeIds(new Set([node.id])); }}
                        onDoubleClick={e => { e.stopPropagation(); focusGanttTextEl(barKey, false); }}
                        onBlur={() => saveGanttTextEl(node.id, bar.id)}
                        onKeyDown={e => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                saveGanttTextEl(node.id, bar.id);
                                e.currentTarget.blur();
                            }
                        }}
                        dangerouslySetInnerHTML={{ __html: bar.text ?? node.ganttBarText ?? node.content }}
                    />
                </span>
            );
        };
        const renderGanttLinkedTaskPopover = (ns: NodeStats, barKey: string) => {
            const expanded = expandedGanttTaskBars.has(barKey);
            const barEl = typeof document !== 'undefined' ? document.querySelector(`[data-gantt-bar-key="${barKey}"]`) as HTMLElement | null : null;
            const rect = barEl?.getBoundingClientRect();
            if (!rect) return null;
            return createPortal(
                <div className="gp-gantt-bar-task-popover" style={{ position: 'fixed', left: rect.left, top: rect.bottom + 6, width: rect.width }} onPointerDown={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
                    <div className="gp-gantt-bar-task-popover-title">
                        <span>关联任务（{ns.completed}/{ns.total} 完成）</span>
                        <button
                            type="button"
                            className="gp-linked-task-toggle"
                            onClick={e => {
                                e.stopPropagation();
                                setExpandedGanttTaskBars(prev => {
                                    const next = new Set(prev);
                                    if (next.has(barKey)) next.delete(barKey);
                                    else next.add(barKey);
                                    return next;
                                });
                            }}
                            title={expanded ? '折叠关联任务' : '展开关联任务'}
                        >
                            <SvgIcon src={arrowDownIcon} size={13} style={{ transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s', transformOrigin: 'center' }} />
                        </button>
                    </div>
                    <div className="gp-linked-task-progress"><div style={{ width: `${(ns.completed / ns.total) * 100}%` }} /></div>
                    {expanded && (
                        <div className="gp-gantt-bar-task-popover-list">
                            {ns.linkedTasks.slice(0, 6).map(t => (
                                <div key={t.id} className="gp-gantt-bar-task-popover-item" title={`跳转：${t.text}`}>
                                    {t.completed ? (
                                        <span style={{ width: 16, height: 16, flexShrink: 0, display: 'inline-block', WebkitMaskImage: `url(${checkmarkCircle03Icon})`, maskImage: `url(${checkmarkCircle03Icon})`, WebkitMaskSize: 'contain', maskSize: 'contain', WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', WebkitMaskPosition: 'center', maskPosition: 'center', backgroundColor: (t.quadrant && QUADRANT_COLORS[t.quadrant]) || '#2ecc71' }} />
                                    ) : (
                                        <span style={{ width: 16, height: 16, borderRadius: '50%', border: `2px solid ${(t.quadrant && QUADRANT_COLORS[t.quadrant]) || '#d1d5db'}`, display: 'inline-block', flexShrink: 0 }} />
                                    )}
                                    <span className="gp-gantt-bar-task-text" style={{ color: t.completed ? (isDark ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.35)') : (isDark ? '#e2e8f0' : '#1e293b'), textDecoration: t.completed ? 'line-through' : 'none' }}>{t.text}</span>
                                    {onNavigate && (
                                        <button className="gp-linked-task-jump" onClick={e => { e.stopPropagation(); onNavigate(t.date); }} title="跳转到计划">
                                            <SvgIcon src={linkIcon} size={13} />
                                        </button>
                                    )}
                                </div>
                            ))}
                            {ns.linkedTasks.length > 6 && <div className="gp-gantt-bar-task-popover-more">还有 {ns.linkedTasks.length - 6} 项…</div>}
                        </div>
                    )}
                </div>,
                document.body
            );
        };
        const renderGanttBarActions = (node: PlanNode, bar: GanttBarEntry) => {
            const barKey = makeGanttBarKey(node.id, bar.id);
            const s = { ...(node.style || {}), ...(bar.style || {}) };
            const bgColor = s.backgroundColor;
            const borderColor = s.borderColor;
            const bgOpacity = s.bgOpacity ?? 100;
            const borderOpacity = s.borderOpacity ?? 100;
            const textOpacity = s.textOpacity ?? 100;
            const fontSizeVal = s.fontSize || 14;
            const borderWidthVal = s.borderWidth ?? 1.5;
            const borderStyleVal = s.borderStyle || 'solid';
            const textAlignVal = s.textAlign || 'center';
            const isToolbarOpen = ganttToolbarNodeId === barKey;
            const isStatusOpen = ganttStatusNodeId === barKey;
            const panelBg = isDark ? '#1e2340' : '#ffffff';
            const panelBorder = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.1)';
            const colorRows = [NODE_COLORS.slice(0, 9), NODE_COLORS.slice(9)];
            const TB_BTN: React.CSSProperties = {
                height: 28, padding: '0 7px', borderRadius: 6,
                borderWidth: 1, borderStyle: 'solid', borderColor: 'transparent',
                background: 'transparent', cursor: 'pointer', display: 'flex', boxSizing: 'border-box',
                alignItems: 'center', justifyContent: 'center', gap: 3, color: 'var(--text-color)', fontSize: 12, outline: 'none',
            };
            const TB_BTN_ACTIVE: React.CSSProperties = { ...TB_BTN, borderColor: 'var(--primary-color)', background: 'var(--active-bg)' };
            const PANEL_STYLE: React.CSSProperties = {
                position: 'absolute', top: 'calc(100% + 6px)', left: 0,
                zIndex: 2147483647, background: panelBg, border: `1px solid ${panelBorder}`, borderRadius: 10,
                boxShadow: '0 8px 24px rgba(0,0,0,0.15)', padding: 12, minWidth: 180,
            };
            const labelStyle: React.CSSProperties = { fontSize: 10, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 5 };
            const handleStyleColorPick = (which: 'fill' | 'border' | 'text', color: string | null) => {
                if (which === 'border') updateGanttBarStyle(node.id, bar.id, { borderColor: color === null ? 'transparent' : (color || undefined) });
                else if (which === 'text') applyTextColorToEditable(getGanttTextEl(barKey), color, () => updateGanttBarStyle(node.id, bar.id, { textColor: color === null ? undefined : (color || undefined) }), () => saveGanttTextEl(node.id, bar.id));
                else updateGanttBarStyle(node.id, bar.id, { backgroundColor: color === null ? undefined : (color || undefined) });
            };
            const renderColorPanel = (which: 'fill' | 'border' | 'text') => {
                const sliderBg = isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.1)';
                const current = which === 'fill' ? bgColor : which === 'border' ? borderColor : s.textColor;
                const opacity = which === 'fill' ? bgOpacity : borderOpacity;
                return (
                    <div style={PANEL_STYLE} onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                        <div style={labelStyle}>{which === 'fill' ? '填充颜色' : which === 'border' ? '边框颜色' : '文字颜色'}</div>
                        {colorRows.map((row, ri) => (
                            <div key={ri} style={{ display: 'flex', gap: 3, marginBottom: 3 }}>
                                {row.map((c, ci) => (
                                    <div key={ci} className="gp-timeline-color-swatch"
                                        title={c === null ? (which === 'fill' ? '默认（背景色）' : which === 'border' ? '默认（边框）' : '默认（文字色）') : c}
                                        style={{ background: c || (which === 'text' ? 'linear-gradient(135deg, transparent 45%, var(--text-color) 46%, var(--text-color) 54%, transparent 55%)' : 'transparent'), border: (c === null ? !current || current === 'transparent' : current === c) ? '2px solid var(--primary-color)' : '1.5px solid rgba(0,0,0,0.15)', outline: (c === null ? !current || current === 'transparent' : current === c) ? '1px solid var(--primary-color)' : undefined, outlineOffset: (c === null ? !current || current === 'transparent' : current === c) ? 1 : undefined }}
                                        onClick={() => handleStyleColorPick(which, c)}>
                                        {c === null && <span />}
                                    </div>
                                ))}
                            </div>
                        ))}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
                            <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>自定义</span>
                            <input type="color" value={current || (which === 'text' ? '#000000' : which === 'fill' ? '#ffffff' : '#3498db')}
                                onChange={e => handleStyleColorPick(which, e.target.value)}
                                style={{ width: 22, height: 18, border: 'none', padding: 0, borderRadius: 3, cursor: 'pointer' }}
                            />
                        </div>
                        {which !== 'text' && (
                            <div style={{ marginTop: 8 }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', ...labelStyle, marginBottom: 6 }}><span>不透明度</span><span>{opacity}%</span></div>
                                <div
                                    style={{ height: 4, borderRadius: 2, background: sliderBg, cursor: 'pointer', position: 'relative', userSelect: 'none' }}
                                    onPointerDown={e => {
                                        e.stopPropagation(); e.preventDefault();
                                        (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        const pct = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                                        updateGanttBarStyle(node.id, bar.id, which === 'fill' ? { bgOpacity: pct } : { borderOpacity: pct });
                                    }}
                                    onPointerMove={e => {
                                        if (e.buttons !== 1) return;
                                        e.stopPropagation();
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        const pct = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                                        updateGanttBarStyle(node.id, bar.id, which === 'fill' ? { bgOpacity: pct } : { borderOpacity: pct });
                                    }}
                                    onPointerUp={e => { (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId); }}
                                >
                                    <div style={{ height: '100%', width: `${opacity}%`, background: 'var(--primary-color)', borderRadius: 2, pointerEvents: 'none' }} />
                                    <div style={{ position: 'absolute', top: '50%', left: `${opacity}%`, transform: 'translate(-50%, -50%)', width: 10, height: 10, borderRadius: '50%', background: 'var(--primary-color)', border: '2px solid #fff', boxShadow: '0 1px 3px rgba(0,0,0,0.3)', pointerEvents: 'none' }} />
                                </div>
                            </div>
                        )}
                        {which === 'text' && (
                            <div style={{ marginTop: 8 }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', ...labelStyle, marginBottom: 6 }}><span>文字不透明度</span><span>{textOpacity}%</span></div>
                                <div
                                    style={{ height: 4, borderRadius: 2, background: sliderBg, cursor: 'pointer', position: 'relative', userSelect: 'none' }}
                                    onPointerDown={e => {
                                        e.stopPropagation(); e.preventDefault();
                                        (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        const pct = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                                        updateGanttBarStyle(node.id, bar.id, { textOpacity: pct });
                                    }}
                                    onPointerMove={e => {
                                        if (e.buttons !== 1) return;
                                        e.stopPropagation();
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        const pct = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                                        updateGanttBarStyle(node.id, bar.id, { textOpacity: pct });
                                    }}
                                    onPointerUp={e => { (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId); }}
                                >
                                    <div style={{ height: '100%', width: `${textOpacity}%`, background: 'var(--primary-color)', borderRadius: 2, pointerEvents: 'none' }} />
                                    <div style={{ position: 'absolute', top: '50%', left: `${textOpacity}%`, transform: 'translate(-50%, -50%)', width: 10, height: 10, borderRadius: '50%', background: 'var(--primary-color)', border: '2px solid #fff', boxShadow: '0 1px 3px rgba(0,0,0,0.3)', pointerEvents: 'none' }} />
                                </div>
                            </div>
                        )}
                        {which === 'border' && (
                            <>
                                <div style={{ ...labelStyle, marginTop: 8 }}>线条粗细</div>
                                <div style={{ display: 'flex', gap: 4 }}>
                                    {[1, 2, 3, 4].map(w => (
                                        <button key={w} onClick={() => updateGanttBarStyle(node.id, bar.id, { borderWidth: w })}
                                            style={{ flex: 1, minWidth: 0, padding: '5px 0', borderRadius: 4, border: '1px solid', fontSize: 10, cursor: 'pointer', borderColor: borderWidthVal === w ? 'var(--primary-color)' : 'var(--border-color)', background: borderWidthVal === w ? 'var(--active-bg)' : 'transparent', color: 'var(--text-color)' }}>{w}px</button>
                                    ))}
                                </div>
                                <div style={{ ...labelStyle, marginTop: 8 }}>线条样式</div>
                                <div style={{ display: 'flex', gap: 4 }}>
                                    {([['solid','——'],['dashed','- - -'],['dotted','· · ·']] as const).map(([v, icon]) => (
                                        <button key={v} onClick={() => updateGanttBarStyle(node.id, bar.id, { borderStyle: v })}
                                            style={{ flex: 1, minWidth: 0, padding: '6px 0', borderRadius: 4, border: '1px solid', fontSize: 10, cursor: 'pointer', letterSpacing: 1, borderColor: borderStyleVal === v ? 'var(--primary-color)' : 'var(--border-color)', background: borderStyleVal === v ? 'var(--active-bg)' : 'transparent', color: 'var(--text-color)' }}>{icon}</button>
                                    ))}
                                </div>
                            </>
                        )}
                    </div>
                );
            };
            const openForNode = () => { setSelectedNodeId(node.id); setSelectedNodeIds(new Set([node.id])); setHoveredNodeId(null); };
            return (
                <>
                    <div className="gp-gantt-bar-actions" onPointerDown={e => { saveEditableSelection(getGanttTextEl(barKey)); e.stopPropagation(); e.preventDefault(); }}>
                        <button className="node-btn status-handle-btn" onClick={e => { e.stopPropagation(); const willClose = ganttStatusNodeId === barKey; openForNode(); setGanttToolbarNodeId(null); setGanttToolbarPanel(null); setGanttStatusNodeId(willClose ? null : barKey); setGanttOverlayBarKey(willClose ? null : barKey); }} title="节点状态">
                            {bar.status ? <span style={{ width: 9, height: 9, borderRadius: '50%', background: STATUS_META[bar.status].color, display: 'inline-block' }} /> : <span className="drag-handle" style={{ cursor: 'pointer' }}>⠿</span>}
                        </button>
                        <button className="node-btn color-btn" onMouseDown={e => keepEditableSelection(e, getGanttTextEl(barKey))} onClick={e => { e.stopPropagation(); restoreEditableSelection(getGanttTextEl(barKey)); const willClose = ganttToolbarNodeId === barKey; openForNode(); setGanttStatusNodeId(null); setGanttToolbarNodeId(willClose ? null : barKey); setGanttToolbarPanel(null); setGanttOverlayBarKey(willClose ? null : barKey); }} title="更改样式"><SvgIcon src={paintBoardIcon} size={14} /></button>
                        <button className="node-btn attachment-btn" onClick={e => { e.stopPropagation(); setGanttAttachmentTarget({ nodeId: node.id, barId: bar.id }); setAttachmentNodeId(node.id); setAttachmentData(bar.attachment ? { type: bar.attachment.type, path: bar.attachment.path, description: bar.attachment.description || '' } : { type: 'url', path: '', description: '' }); setIsAttachmentModalOpen(true); }} title="添加/编辑附件"><SvgIcon src={linkIcon} size={14} /></button>
                        <button className="node-btn copy-node-btn" onClick={e => { e.stopPropagation(); duplicateGanttBar(node.id, bar.id); }} title="复制甘特条"><SvgIcon src={copyIcon} size={14} /></button>
                        <button className="node-btn delete-node-btn" onClick={e => { e.stopPropagation(); deleteGanttBarEntry(node.id, bar.id); }} title="删除该时间条">×</button>
                    </div>
                    {isStatusOpen && (
                        <div className="gp-gantt-node-popover" onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()} style={{ background: panelBg, border: `1px solid ${panelBorder}` }}>
                            {(Object.keys(STATUS_META) as NodeStatus[]).map(st => {
                                const active = bar.status === st;
                                const c = STATUS_META[st].color;
                                return (
                                    <button key={st} style={{ ...TB_BTN, borderRadius: 999, padding: '0 11px', gap: 4, color: active ? c : 'var(--text-color)', borderColor: active ? c : 'transparent', background: active ? hexToRgba(c, 12) : 'transparent' }} onClick={() => updateGanttBarStatus(node.id, bar.id, active ? undefined : st)} title={STATUS_META[st].label}>
                                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: c, display: 'inline-block', flexShrink: 0 }} />{STATUS_META[st].label}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                    {isToolbarOpen && (
                        <div className="node-toolbar-float gp-gantt-node-toolbar" onPointerDown={e => e.stopPropagation()} onMouseDown={e => keepEditableSelection(e, getGanttTextEl(barKey))} onClick={e => { e.stopPropagation(); restoreEditableSelection(getGanttTextEl(barKey)); }} onFocus={e => { if ((e.target as HTMLElement).tagName === 'BUTTON') (e.target as HTMLElement).blur(); }} style={{ background: panelBg, border: `1px solid ${panelBorder}` }}>
                            {(['fill', 'border', 'text'] as const).map(kind => (
                                <div key={kind} style={{ position: 'relative', width: 'fit-content' }}>
                                    <button style={ganttToolbarPanel === kind ? TB_BTN_ACTIVE : TB_BTN} onClick={() => setGanttToolbarPanel(p => p === kind ? null : kind)} title={kind === 'fill' ? '填充颜色' : kind === 'border' ? '边框颜色' : '文字颜色'}>
                                        {kind === 'fill' ? <span style={{ width: 14, height: 14, borderRadius: '50%', display: 'inline-block', flexShrink: 0, background: resolveFillColor(bgColor, bgOpacity, !!isDark), border: '1.5px solid var(--border-color)' }} />
                                            : kind === 'border' ? <span style={{ width: 18, height: 3, borderRadius: 2, display: 'inline-block', flexShrink: 0, background: borderColor && borderColor !== 'transparent' ? hexToRgba(borderColor, borderOpacity) : 'var(--primary-color)' }} />
                                            : <span style={{ fontSize: 13, fontWeight: 700, lineHeight: 1, color: s.textColor || undefined }}>A</span>}
                                        <span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                                    </button>
                                    {ganttToolbarPanel === kind && renderColorPanel(kind)}
                                </div>
                            ))}
                            <div style={{ width: 1, height: 16, background: 'var(--border-color)', margin: '0 2px', flexShrink: 0 }} />
                            <div style={{ position: 'relative' }}>
                                <button style={ganttToolbarPanel === 'size' ? TB_BTN_ACTIVE : TB_BTN} onClick={() => setGanttToolbarPanel(p => p === 'size' ? null : 'size')} title="字号">
                                    <span style={{ minWidth: 20, textAlign: 'center', fontSize: 11, lineHeight: 1 }}>{fontSizeVal}</span><span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                                </button>
                                {ganttToolbarPanel === 'size' && (
                                    <div style={{ ...PANEL_STYLE, minWidth: 90 }} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                                        {FONT_SIZES.map(sz => (
                                            <div key={sz} onClick={() => { updateGanttBarStyle(node.id, bar.id, { fontSize: sz }); setGanttToolbarPanel(null); }} style={{ padding: '5px 12px', cursor: 'pointer', borderRadius: 6, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: fontSizeVal === sz ? 'var(--active-bg)' : 'transparent', color: fontSizeVal === sz ? 'var(--primary-color)' : 'var(--text-color)', fontWeight: fontSizeVal === sz ? 700 : 400 }}><span>{sz}</span>{fontSizeVal === sz && <span style={{ fontSize: 10 }}>✓</span>}</div>
                                        ))}
                                    </div>
                                )}
                            </div>
                            <div style={{ position: 'relative' }}>
                                <button style={ganttToolbarPanel === 'format' ? TB_BTN_ACTIVE : TB_BTN} onClick={() => setGanttToolbarPanel(p => p === 'format' ? null : 'format')} title="格式"><span style={{ fontSize: 13, lineHeight: 1 }}>≡</span><span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span></button>
                                {ganttToolbarPanel === 'format' && (
                                    <div style={PANEL_STYLE} onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                                        <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
                                            {([['bold','B','fontWeight','bold'],['italic','I','fontStyle','italic'],['underline','U','textDecoration','underline'],['strikeThrough','S','textDecoration','line-through']] as const).map(([cmd, lbl, prop, val]) => {
                                                const isActive = s[prop] === val;
                                                return (
                                                    <button key={cmd} onClick={() => {
                                                        const el = getGanttTextEl(barKey);
                                                        const newProp = prop === 'fontWeight' ? (s.fontWeight === 'bold' ? 'normal' : 'bold')
                                                            : prop === 'fontStyle' ? (s.fontStyle === 'italic' ? 'normal' : 'italic')
                                                            : s.textDecoration === val ? 'none' : val;
                                                        applyFormatToEditable(el, cmd, () => updateGanttBarStyle(node.id, bar.id, { [prop]: newProp } as any), () => saveGanttTextEl(node.id, bar.id));
                                                    }} style={{ width: 28, height: 28, borderRadius: 6, border: '1px solid var(--border-color)', background: isActive ? 'var(--active-bg)' : 'var(--hover-bg)', cursor: 'pointer', fontSize: 12, color: 'var(--text-color)', outline: 'none', [prop === 'fontWeight' ? 'fontWeight' : prop === 'fontStyle' ? 'fontStyle' : 'textDecoration']: val }}>{lbl}</button>
                                                );
                                            })}
                                        </div>
                                        <div style={{ ...labelStyle }}>对齐方式</div>
                                        <div style={{ display: 'flex', gap: 4 }}>
                                            {([['left', <AlignLeft size={13} />,'左对齐'],['center', <AlignCenter size={13} />,'居中'],['right', <AlignRight size={13} />,'右对齐']] as const).map(([v, icon, title]) => (
                                                <button key={v} title={title} onClick={() => updateGanttBarStyle(node.id, bar.id, { textAlign: v })} style={{ width: 36, height: 28, borderRadius: 6, border: '1px solid', cursor: 'pointer', fontSize: 14, color: 'var(--text-color)', outline: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', borderColor: textAlignVal === v ? 'var(--primary-color)' : 'var(--border-color)', background: textAlignVal === v ? 'var(--active-bg)' : 'transparent' }}>{icon}</button>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </>
            );
        };
        const openGanttBarAttachment = async (attachment: NodeAttachment, e: React.MouseEvent) => {
            e.stopPropagation();
            if (attachment.type === 'file') {
                if (window.electronAPI?.openPath) {
                    const res = await window.electronAPI.openPath(attachment.path);
                    if (!res.success) alert(`打开文件失败: ${res.error}`);
                } else {
                    alert('网页版暂不支持打开本地文件，请使用桌面版客户端。');
                }
            } else {
                window.open(attachment.path, '_blank');
            }
        };
        const updateGanttBar = (nodeId: string, barId: string, startCol: number, endCol: number) => {
            const node = rows.find(row => row.id === nodeId);
            if (!node) return;
            const maxCol = Math.max(0, columns.length - 1);
            const bars = effectiveBars(node).map(bar => bar.id === barId ? {
                ...bar,
                start: Math.max(0, Math.min(startCol, maxCol)),
                end: Math.max(0, Math.min(endCol, maxCol)),
            } : bar);
            updateNodeFields(nodeId, { ganttBars: bars });
        };
        const updateGanttBarStyle = (nodeId: string, barId: string, partialStyle: Partial<GanttLineStyle>) => {
            const node = rows.find(row => row.id === nodeId);
            if (!node) return;
            const bars = effectiveBars(node).map(bar => bar.id === barId ? {
                ...bar,
                style: { ...(bar.style || {}), ...partialStyle },
            } : bar);
            updateNodeFields(nodeId, { ganttBars: bars });
        };
        const updateGanttBarStatus = (nodeId: string, barId: string, status: NodeStatus | undefined) => {
            const node = rows.find(row => row.id === nodeId);
            if (!node) return;
            const bars = effectiveBars(node).map(bar => bar.id === barId ? { ...bar, status } : bar);
            updateNodeFields(nodeId, { ganttBars: bars });
        };
        const addGanttBar = (nodeId: string, colIdx: number) => {
            const node = rows.find(row => row.id === nodeId);
            if (!node) return;
            const col = Math.max(0, Math.min(colIdx, Math.max(0, columns.length - 1)));
            const newBar: GanttBarEntry = { id: `bar_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, start: col, end: col };
            updateNodeFields(nodeId, { ganttBars: [...effectiveBars(node), newBar] });
        };
        const duplicateGanttBar = (nodeId: string, barId: string) => {
            const node = rows.find(row => row.id === nodeId);
            if (!node) return;
            const srcBars = node.ganttBars || effectiveBars(node);
            const srcBar = srcBars.find(b => b.id === barId);
            if (!srcBar) return;
            const newBar: GanttBarEntry = {
                id: `bar_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                start: srcBar.start,
                end: srcBar.end,
                text: srcBar.text,
                status: srcBar.status,
                style: srcBar.style ? { ...srcBar.style } : undefined,
                attachment: srcBar.attachment ? { ...srcBar.attachment } : undefined,
            };
            updateNodeFields(nodeId, { ganttBars: [...effectiveBars(node), newBar] });
        };
        const deleteGanttBarEntry = (nodeId: string, barId: string) => {
            const node = rows.find(row => row.id === nodeId);
            if (!node) return;
            const label = node.content || '该节点';
            setGpDelete({
                title: '删除任务块',
                message: `确定要删除节点「${label}」下的这个任务块吗？`,
                onConfirm: () => {
                    updateNodeFields(nodeId, { ganttBars: effectiveBars(node).filter(bar => bar.id !== barId) });
                    if (ganttOverlayBarKey === makeGanttBarKey(nodeId, barId)) setGanttOverlayBarKey(null);
                },
            });
        };
        const startGanttBarDrag = (e: React.PointerEvent<HTMLDivElement>, node: PlanNode, bar: GanttBarEntry, mode: 'move' | 'start' | 'end') => {
            e.stopPropagation();
            e.preventDefault();
            (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
            const rawStartCol = bar.start;
            const rawEndCol = bar.end;
            const startCol = Math.max(0, Math.min(rawStartCol, rawEndCol, columns.length - 1));
            const endCol = Math.max(0, Math.min(Math.max(rawStartCol, rawEndCol), columns.length - 1));
            const barKey = makeGanttBarKey(node.id, bar.id);
            ganttBarDragRef.current = { nodeId: node.id, barId: bar.id, mode, pointerStartX: e.clientX, pointerStartY: e.clientY, startCol, endCol, columnsCount: columns.length };
            setDraggingGanttBarKey(barKey);
            const onMove = (ev: PointerEvent) => {
                const drag = ganttBarDragRef.current;
                if (!drag) return;
                const pointerDelta = (isVertical ? ev.clientY - drag.pointerStartY : ev.clientX - drag.pointerStartX) / Math.max(scale, 0.01);
                const dragSizes = colSizes;
                const direction = pointerDelta >= 0 ? 1 : -1;
                let remaining = Math.abs(pointerDelta);
                let colDelta = 0;
                let cursor = direction > 0 ? drag.startCol : drag.startCol - 1;
                while (cursor >= 0 && cursor < dragSizes.length && remaining >= dragSizes[cursor] / 2) {
                    remaining -= dragSizes[cursor];
                    colDelta += direction;
                    cursor += direction;
                }
                let nextStart = drag.startCol;
                let nextEnd = drag.endCol;
                if (drag.mode === 'move') {
                    const span = drag.endCol - drag.startCol;
                    nextStart = Math.max(0, Math.min(drag.columnsCount - 1 - span, drag.startCol + colDelta));
                    nextEnd = nextStart + span;
                } else if (drag.mode === 'start') {
                    nextStart = Math.max(0, Math.min(drag.endCol, drag.startCol + colDelta));
                } else {
                    nextEnd = Math.max(drag.startCol, Math.min(drag.columnsCount - 1, drag.endCol + colDelta));
                }
                updateGanttBar(drag.nodeId, drag.barId, nextStart, nextEnd);
            };
            const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                ganttBarDragRef.current = null;
                setDraggingGanttBarKey(null);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
        };
        const updateGanttRootFields = (fields: Partial<PlanNode>) => updateNodeFields(plan.root.id, fields);
        const mergeHeaderCells = (rowIndex: number, startCol: number, endCol: number) => {
            const start = Math.max(0, Math.min(startCol, endCol));
            const end = Math.min(columns.length - 1, Math.max(startCol, endCol));
            if (end <= start) return;
            const next = headerMerges.filter(m =>
                !(m.rowIndex === rowIndex && Math.max(m.startCol, start) <= Math.min(m.endCol, end))
            );
            next.push({ rowIndex, startCol: start, endCol: end });
            updateGanttRootFields({ ganttHeaderMerges: next });
        };
        const splitHeaderCell = (rowIndex: number, colIndex: number) => {
            updateGanttRootFields({
                ganttHeaderMerges: headerMerges.filter(m =>
                    !(m.rowIndex === rowIndex && colIndex >= m.startCol && colIndex <= m.endCol)
                ),
            });
        };
        const startGanttCanvasDrag = (e: React.PointerEvent<HTMLDivElement>) => {
            if ((e.target as HTMLElement).closest('button, [contenteditable="true"], .gp-gantt-resize-handle, .gp-gantt-reorder-handle, .gp-gantt-bar, .gp-gantt-bar-handle, .gp-gantt-node-toolbar, .gp-gantt-node-popover')) return;
            e.stopPropagation();
            e.preventDefault();
            setIsPanning(true);
            lastMousePos.current = { x: e.clientX, y: e.clientY };
            const onMove = (ev: PointerEvent) => {
                const dx = ev.clientX - lastMousePos.current.x;
                const dy = ev.clientY - lastMousePos.current.y;
                setPan(prev => ({ x: prev.x + dx, y: prev.y + dy }));
                lastMousePos.current = { x: ev.clientX, y: ev.clientY };
            };
            const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                setIsPanning(false);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
        };
        const getGanttResizeGuide = (mode: 'col' | 'row' | 'label' | 'header', index?: number, nextSize?: number): { axis: 'x' | 'y'; position: number } => {
            const headerRowIndex = Math.min(headerRows.length - 1, Math.max(0, index ?? headerRows.length - 1));
            const headerRowGuide = (i: number, ns?: number) => {
                if (isVertical) return headerRowHeights.slice(0, i).reduce((s, w) => s + w, 0) + (ns ?? headerRowHeights[i] ?? defaultHeaderRowHeight);
                return headerRowHeights.slice(0, i).reduce((s, h) => s + h, 0) + (ns ?? headerRowHeights[i] ?? defaultHeaderRowHeight);
            };
            if (isVertical) {
                if (mode === 'col') return { axis: 'y', position: topHeaderHeight + getOffset(colSizes, index ?? 0) + (nextSize ?? colSizes[index ?? 0]) };
                if (mode === 'row') return { axis: 'x', position: stageLabelWidth + getOffset(rowSizes, index ?? 0) + (nextSize ?? rowSizes[index ?? 0]) };
                if (mode === 'label') return { axis: 'y', position: nextSize ?? topHeaderHeight };
                return { axis: 'x', position: headerRowGuide(headerRowIndex, nextSize) };
            }
            if (mode === 'col') return { axis: 'x', position: labelWidth + getOffset(colSizes, index ?? 0) + (nextSize ?? colSizes[index ?? 0]) };
            if (mode === 'row') return { axis: 'y', position: headerHeight + getOffset(rowSizes, index ?? 0) + (nextSize ?? rowSizes[index ?? 0]) };
            if (mode === 'label') return { axis: 'x', position: nextSize ?? labelWidth };
            return { axis: 'y', position: headerRowGuide(headerRowIndex, nextSize) };
        };
        const renderGanttResizeHandle = (mode: 'col' | 'row' | 'label' | 'header', handleClass: 'is-col' | 'is-row', index?: number) => (
            <div
                className={`gp-gantt-resize-handle ${handleClass}`}
                onPointerEnter={() => setGanttResizeGuide(getGanttResizeGuide(mode, index))}
                onPointerLeave={() => { if (!ganttResizeDragRef.current) setGanttResizeGuide(null); }}
                onPointerDown={e => startGanttResize(e, mode, index)}
            />
        );
        const renderGanttResizeGuide = () => ganttResizeGuide ? (
            <div
                className={`gp-gantt-resize-guide is-${ganttResizeGuide.axis}`}
                style={ganttResizeGuide.axis === 'x'
                    ? { left: ganttResizeGuide.position }
                    : { top: ganttResizeGuide.position }}
            />
        ) : null;
        const startGanttResize = (e: React.PointerEvent<HTMLDivElement>, mode: 'col' | 'row' | 'label' | 'header', index?: number) => {
            e.stopPropagation();
            e.preventDefault();
            (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
            const headerRowIndex = Math.min(headerRows.length - 1, Math.max(0, index ?? headerRows.length - 1));
            const startSize = mode === 'col'
                ? colSizes[index ?? 0]
                : mode === 'row'
                    ? rowSizes[index ?? 0]
                    : mode === 'label'
                        ? (isVertical ? topHeaderHeight : labelWidth)
                        : headerRowHeights[headerRowIndex] ?? defaultHeaderRowHeight;
            ganttResizeDragRef.current = { mode, index, pointerStartX: e.clientX, pointerStartY: e.clientY, startSize };
            setGanttResizeGuide(getGanttResizeGuide(mode, index));
            const onMove = (ev: PointerEvent) => {
                const drag = ganttResizeDragRef.current;
                if (!drag) return;
                const deltaSource = isVertical
                    ? (drag.mode === 'col' || drag.mode === 'label' ? ev.clientY - drag.pointerStartY : ev.clientX - drag.pointerStartX)
                    : (drag.mode === 'row' || drag.mode === 'header' ? ev.clientY - drag.pointerStartY : ev.clientX - drag.pointerStartX);
                const delta = deltaSource / Math.max(scale, 0.01);
                const minSize = drag.mode === 'col' ? 72 : drag.mode === 'row' ? 42 : drag.mode === 'label' ? (isVertical ? 42 : 80) : 40;
                const nextSize = Math.max(minSize, Math.round(drag.startSize + delta));
                setGanttResizeGuide(getGanttResizeGuide(drag.mode, drag.index, nextSize));
                if (drag.mode === 'col') {
                    const next = [...colSizes];
                    next[drag.index ?? 0] = nextSize;
                    updateGanttRootFields({ ganttColumnWidths: next });
                } else if (drag.mode === 'row') {
                    const next = [...rowSizes];
                    next[drag.index ?? 0] = nextSize;
                    updateGanttRootFields({ ganttRowHeights: next });
                } else if (drag.mode === 'label') {
                    updateGanttRootFields({ ganttLabelWidth: nextSize });
                } else {
                    const targetIndex = Math.min(headerRows.length - 1, Math.max(0, drag.index ?? headerRows.length - 1));
                    const next = [...headerRowHeights];
                    next[targetIndex] = nextSize;
                    updateGanttRootFields({ ganttHeaderRowHeights: next });
                }
            };
            const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                ganttResizeDragRef.current = null;
                setGanttResizeGuide(null);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
        };
        const getRowDropIndex = (ev: PointerEvent): number => {
            const rect = ganttContainerRef.current?.getBoundingClientRect();
            if (!rect) return 1;
            const rel = isVertical
                ? (ev.clientX - rect.left) / Math.max(scale, 0.01) - stageLabelWidth
                : (ev.clientY - rect.top) / Math.max(scale, 0.01) - headerHeight;
            let cumulative = 0;
            for (let i = 0; i < rowSizes.length; i++) {
                if (rel < cumulative + rowSizes[i] / 2) return Math.max(1, i);
                cumulative += rowSizes[i];
            }
            return rowSizes.length;
        };
        const getColDropIndex = (ev: PointerEvent): number => {
            const rect = ganttContainerRef.current?.getBoundingClientRect();
            if (!rect) return 0;
            const rel = isVertical
                ? (ev.clientY - rect.top) / Math.max(scale, 0.01) - topHeaderHeight - bodyOffset
                : (ev.clientX - rect.left) / Math.max(scale, 0.01) - labelWidth;
            let cumulative = 0;
            for (let i = 0; i < colSizes.length; i++) {
                if (rel < cumulative + colSizes[i] / 2) return i;
                cumulative += colSizes[i];
            }
            return colSizes.length;
        };
        const reorderGanttRow = (from: number, to: number) => {
            if (from === to || from < 0 || from >= rows.length || to < 0 || to > rows.length) return;
            const nextRows = [...rows];
            const [moved] = nextRows.splice(from, 1);
            if (!moved) return;
            const nextIndex = to > from ? to - 1 : to;
            nextRows.splice(nextIndex, 0, moved);
            if (nextRows.every((row, idx) => row.id === rows[idx]?.id)) return;
            const nextHeights = [...rowSizes];
            const [movedHeight] = nextHeights.splice(from, 1);
            nextHeights.splice(nextIndex, 0, movedHeight);
            setGanttRowCellSel(null);
            setGanttRowCellSelecting(false);
            setGanttHeaderCellSel(null);
            setGanttHeaderCellSelecting(false);
            setGanttColSel(null);
            setGanttRowSel(nextIndex);
            updateGanttRootFields({ ganttRowOrder: nextRows.map(row => row.id), ganttRowHeights: nextHeights, ganttRowMerges: [] });
        };
        const reorderGanttCol = (from: number, to: number) => {
            if (from === to || from < 0 || from >= columns.length || to < 0 || to > columns.length) return;
            const order = Array.from({ length: columns.length }, (_item, idx) => idx);
            const [moved] = order.splice(from, 1);
            const nextIndex = to > from ? to - 1 : to;
            order.splice(nextIndex, 0, moved);
            if (order.every((oldIdx, newIdx) => oldIdx === newIdx)) return;
            const oldToNew: number[] = new Array(columns.length);
            order.forEach((oldIdx, newIdx) => { oldToNew[oldIdx] = newIdx; });
            setGanttHeaderCellSel(null);
            setGanttHeaderCellSelecting(false);
            setGanttRowCellSel(null);
            setGanttRowCellSelecting(false);
            setGanttRowSel(null);
            setGanttColSel(nextIndex);
            const nextColumns = order.map(idx => columns[idx]);
            const nextHeaderRows = normalizeHeaderRows().map(row => order.map(idx => row[idx] ?? ''));
            const nextColStyles = Object.entries(ganttColStyles).reduce<Record<string, GanttLineStyle>>((acc, [key, value]) => {
                const oldIdx = Number(key);
                if (Number.isInteger(oldIdx) && oldIdx >= 0 && oldIdx < columns.length) acc[oldToNew[oldIdx].toString()] = value;
                else acc[key] = value;
                return acc;
            }, {});
            const nextHeaderCellStyles = Object.entries(ganttHeaderCellStyles).reduce<Record<string, GanttLineStyle>>((acc, [key, value]) => {
                const [rowKey, colKey] = key.split(':');
                const oldColIdx = Number(colKey);
                if (rowKey !== undefined && Number.isInteger(oldColIdx) && oldColIdx >= 0 && oldColIdx < columns.length) {
                    acc[`${rowKey}:${oldToNew[oldColIdx]}`] = value;
                } else {
                    acc[key] = value;
                }
                return acc;
            }, {});
            updateGanttRootFields({
                ganttColumns: nextColumns,
                ganttColumnWidths: order.map(idx => colSizes[idx]),
                ganttHeaderRows: nextHeaderRows,
                ganttHeaderMerges: [],
                ganttColStyles: nextColStyles,
                ganttHeaderCellStyles: nextHeaderCellStyles,
            });
            // 一次性更新所有行的甘特条位置，避免多次 setPlans 导致状态丢失
            const allUpdates: Array<{ nodeId: string; fields: Partial<PlanNode> }> = [];
            rows.forEach(node => {
                const fields: Partial<PlanNode> = {};
                if (node.ganttCells) fields.ganttCells = order.map(idx => node.ganttCells?.[idx] ?? '');
                if (node.ganttBars) {
                    fields.ganttBars = node.ganttBars.map(bar => ({
                        ...bar,
                        start: oldToNew[Math.max(0, Math.min(bar.start, columns.length - 1))],
                        end: oldToNew[Math.max(0, Math.min(bar.end, columns.length - 1))],
                    }));
                } else {
                    // 对于没有 ganttBars 的节点，使用 effectiveBars 获取当前甘特条位置（包括默认值）
                    const bars = effectiveBars(node);
                    if (bars.length > 0) {
                        const bar = bars[0];
                        fields.ganttBarStart = oldToNew[Math.max(0, Math.min(bar.start, columns.length - 1))];
                        fields.ganttBarEnd = oldToNew[Math.max(0, Math.min(bar.end, columns.length - 1))];
                    }
                }
                if (Object.keys(fields).length) allUpdates.push({ nodeId: node.id, fields });
            });
            // 批量更新所有节点
            if (allUpdates.length) {
                const updateMap = new Map(allUpdates.map(u => [u.nodeId, u.fields]));
                const updateRecursive = (node: PlanNode): PlanNode => {
                    const fields = updateMap.get(node.id);
                    const children = node.children.map(updateRecursive);
                    return fields ? { ...node, ...fields, children } : { ...node, children };
                };
                setPlans(prevPlans => prevPlans.map(p => p.id === activePlanId ? { ...p, root: updateRecursive(p.root) } : p));
            }
        };
        const startGanttRowReorder = (e: React.PointerEvent<HTMLDivElement>, fromIdx: number) => {
            e.stopPropagation();
            e.preventDefault();
            setGanttHeaderCellSel(null);
            setGanttHeaderCellSelecting(false);
            setGanttColSel(null);
            setGanttRowCellSel({ anchorRow: fromIdx, focusRow: fromIdx });
            setGanttRowCellSelecting(false);
            setGanttRowSel(fromIdx);
            const target = e.currentTarget as HTMLDivElement;
            target.setPointerCapture?.(e.pointerId);
            const startX = e.clientX;
            const startY = e.clientY;
            const startDrag = (ev: PointerEvent) => {
                const rect = (target.parentElement ?? target).getBoundingClientRect();
                const previewText = rows[fromIdx]?.content || '任务排期';
                ganttReorderDragRef.current = { kind: 'row', fromIndex: fromIdx, previewText, previewWidth: rect.width, previewHeight: rect.height };
                setGanttReorderDrop({ kind: 'row', toIndex: getRowDropIndex(ev) });
                setGanttReorderPreview({ kind: 'row', text: previewText, x: ev.clientX + 12, y: ev.clientY + 12, width: rect.width, height: rect.height });
            };
            const onMove = (ev: PointerEvent) => {
                if (!ganttReorderDragRef.current && (Math.abs(ev.clientX - startX) > 4 || Math.abs(ev.clientY - startY) > 4)) return;
                const drag = ganttReorderDragRef.current;
                if (!drag) return;
                setGanttReorderDrop({ kind: 'row', toIndex: getRowDropIndex(ev) });
                setGanttReorderPreview({ kind: 'row', text: drag.previewText, x: ev.clientX + 12, y: ev.clientY + 12, width: drag.previewWidth, height: drag.previewHeight });
            };
            const onUp = (ev: PointerEvent) => {
                if (ganttReorderHoldTimerRef.current != null) {
                    window.clearTimeout(ganttReorderHoldTimerRef.current);
                    ganttReorderHoldTimerRef.current = null;
                }
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                const drag = ganttReorderDragRef.current;
                if (drag) reorderGanttRow(drag.fromIndex, getRowDropIndex(ev));
                ganttReorderDragRef.current = null;
                setGanttReorderDrop(null);
                setGanttReorderPreview(null);
            };
            ganttReorderHoldTimerRef.current = window.setTimeout(() => startDrag(e.nativeEvent), 500);
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
        };
        const startGanttColReorder = (e: React.PointerEvent<HTMLDivElement>, fromIdx: number) => {
            e.stopPropagation();
            e.preventDefault();
            setGanttHeaderCellSel({ rowIndex: 0, anchorCol: fromIdx, focusCol: fromIdx });
            setGanttHeaderCellSelecting(false);
            setGanttRowCellSel(null);
            setGanttRowCellSelecting(false);
            setGanttRowSel(null);
            setGanttColSel(fromIdx);
            const target = e.currentTarget as HTMLDivElement;
            target.setPointerCapture?.(e.pointerId);
            const startX = e.clientX;
            const startY = e.clientY;
            const startDrag = (ev: PointerEvent) => {
                const rect = (target.parentElement ?? target).getBoundingClientRect();
                const previewText = headerRows[0]?.[fromIdx] || columns[fromIdx] || '列名';
                ganttReorderDragRef.current = { kind: 'col', fromIndex: fromIdx, previewText, previewWidth: rect.width, previewHeight: rect.height };
                setGanttReorderDrop({ kind: 'col', toIndex: getColDropIndex(ev) });
                setGanttReorderPreview({ kind: 'col', text: previewText, x: ev.clientX + 12, y: ev.clientY + 12, width: rect.width, height: rect.height });
            };
            const onMove = (ev: PointerEvent) => {
                if (!ganttReorderDragRef.current && (Math.abs(ev.clientX - startX) > 4 || Math.abs(ev.clientY - startY) > 4)) return;
                const drag = ganttReorderDragRef.current;
                if (!drag) return;
                setGanttReorderDrop({ kind: 'col', toIndex: getColDropIndex(ev) });
                setGanttReorderPreview({ kind: 'col', text: drag.previewText, x: ev.clientX + 12, y: ev.clientY + 12, width: drag.previewWidth, height: drag.previewHeight });
            };
            const onUp = (ev: PointerEvent) => {
                if (ganttReorderHoldTimerRef.current != null) {
                    window.clearTimeout(ganttReorderHoldTimerRef.current);
                    ganttReorderHoldTimerRef.current = null;
                }
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                const drag = ganttReorderDragRef.current;
                if (drag) reorderGanttCol(drag.fromIndex, getColDropIndex(ev));
                ganttReorderDragRef.current = null;
                setGanttReorderDrop(null);
                setGanttReorderPreview(null);
            };
            ganttReorderHoldTimerRef.current = window.setTimeout(() => startDrag(e.nativeEvent), 500);
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
        };
        const getHeaderRowDropIndex = (ev: PointerEvent): number => {
            const rect = ganttContainerRef.current?.getBoundingClientRect();
            if (!rect) return 0;
            const sizes = isVertical ? headerRowHeights : headerRowHeights;
            const limit = sizes.reduce((sum, size) => sum + size, 0);
            const rel = isVertical
                ? Math.max(0, Math.min(limit, (ev.clientX - rect.left) / Math.max(scale, 0.01)))
                : Math.max(0, Math.min(limit, (ev.clientY - rect.top) / Math.max(scale, 0.01)));
            let cumulative = 0;
            for (let i = 0; i < sizes.length; i++) {
                if (rel < cumulative + sizes[i] / 2) return i;
                cumulative += sizes[i];
            }
            return sizes.length;
        };
        const reorderGanttHeaderRow = (from: number, to: number) => {
            if (from === to || from < 0 || from >= headerRows.length || to < 0 || to > headerRows.length) return;
            const nextRows = normalizeHeaderRows();
            const [moved] = nextRows.splice(from, 1);
            if (!moved) return;
            nextRows.splice(to > from ? to - 1 : to, 0, moved);
            const nextHeights = [...headerRowHeights];
            const [movedHeight] = nextHeights.splice(from, 1);
            nextHeights.splice(to > from ? to - 1 : to, 0, movedHeight);
            const nextIndex = to > from ? to - 1 : to;
            const nextHeaderRowStyles = Object.entries(ganttHeaderRowStyles).reduce<Record<string, GanttLineStyle>>((acc, [key, value]) => {
                const oldIdx = Number(key);
                if (!Number.isInteger(oldIdx) || oldIdx < 0 || oldIdx >= headerRows.length) {
                    acc[key] = value;
                    return acc;
                }
                if (oldIdx === from) acc[nextIndex.toString()] = value;
                else if (from < nextIndex && oldIdx > from && oldIdx <= nextIndex) acc[(oldIdx - 1).toString()] = value;
                else if (from > nextIndex && oldIdx >= nextIndex && oldIdx < from) acc[(oldIdx + 1).toString()] = value;
                else acc[oldIdx.toString()] = value;
                return acc;
            }, {});
            if (nextRows.every((row, idx) => row === headerRows[idx])) return;
            updateGanttRootFields({ ganttHeaderRows: nextRows, ganttHeaderRowHeights: nextHeights, ganttHeaderMerges: [], ganttHeaderRowStyles: nextHeaderRowStyles });
        };
        const startGanttHeaderRowReorder = (e: React.PointerEvent<HTMLDivElement>, fromIdx: number) => {
            e.stopPropagation();
            e.preventDefault();
            setGanttHeaderCellSel(null);
            setGanttHeaderCellSelecting(false);
            setGanttRowCellSel(null);
            setGanttRowCellSelecting(false);
            setGanttColSel(null);
            setGanttRowSel(null);
            setGanttHeaderRowSel(fromIdx);
            setGanttHeaderRowCtxMenu(null);
            (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
            const target = e.currentTarget as HTMLDivElement;
            const startX = e.clientX;
            const startY = e.clientY;
            const startDrag = (ev: PointerEvent) => {
                const rect = (target.parentElement ?? target).getBoundingClientRect();
                const previewText = headerRows[fromIdx]?.find(Boolean) || (isVertical ? `阶段列 ${fromIdx + 1}` : `阶段行 ${fromIdx + 1}`);
                ganttReorderDragRef.current = { kind: 'header-row', fromIndex: fromIdx, previewText, previewWidth: rect.width, previewHeight: rect.height };
                setGanttReorderDrop({ kind: 'header-row', toIndex: getHeaderRowDropIndex(ev) });
                setGanttReorderPreview({ kind: 'header-row', text: previewText, x: ev.clientX + 12, y: ev.clientY + 12, width: Math.min(rect.width, 360), height: rect.height });
            };
            const onMove = (ev: PointerEvent) => {
                if (!ganttReorderDragRef.current && (Math.abs(ev.clientX - startX) > 4 || Math.abs(ev.clientY - startY) > 4)) return;
                const drag = ganttReorderDragRef.current;
                if (!drag) return;
                setGanttReorderDrop({ kind: 'header-row', toIndex: getHeaderRowDropIndex(ev) });
                setGanttReorderPreview({ kind: 'header-row', text: drag.previewText, x: ev.clientX + 12, y: ev.clientY + 12, width: Math.min(drag.previewWidth, 360), height: drag.previewHeight });
            };
            const onUp = (ev: PointerEvent) => {
                if (ganttReorderHoldTimerRef.current != null) {
                    window.clearTimeout(ganttReorderHoldTimerRef.current);
                    ganttReorderHoldTimerRef.current = null;
                }
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                const drag = ganttReorderDragRef.current;
                if (drag) reorderGanttHeaderRow(drag.fromIndex, getHeaderRowDropIndex(ev));
                else setGanttHeaderRowSel(fromIdx);
                ganttReorderDragRef.current = null;
                setGanttReorderDrop(null);
                setGanttReorderPreview(null);
            };
            ganttReorderHoldTimerRef.current = window.setTimeout(() => startDrag(e.nativeEvent), 300);
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
        };
        const renderGanttReorderHandle = (kind: 'row' | 'col', idx: number) => (
            <div
                className={`gp-gantt-reorder-handle is-${kind}`}
                onPointerDown={e => kind === 'row' ? startGanttRowReorder(e, idx) : startGanttColReorder(e, idx)}
                onContextMenu={e => kind === 'row' ? openGanttRowMenu(e, idx) : openGanttHeaderMenu(e, 0, idx)}
                title={kind === 'row' ? '拖拽排序列' : '拖拽排序行'}
            />
        );
        const renderGanttReorderPreview = () => ganttReorderPreview ? createPortal(
            <div
                className={`gp-gantt-reorder-preview is-${ganttReorderPreview.kind}`}
                style={{ left: ganttReorderPreview.x, top: ganttReorderPreview.y, width: ganttReorderPreview.width, minHeight: Math.min(ganttReorderPreview.height, 72) }}
            >
                {ganttReorderPreview.text}
            </div>,
            document.body
        ) : null;
        const renderGanttReorderDropIndicator = () => {
            if (!ganttReorderDrop) return null;
            const { kind, toIndex } = ganttReorderDrop;
            if (kind === 'row') {
                if (isVertical) return <div className="gp-gantt-reorder-indicator is-x" style={{ left: stageLabelWidth + getOffset(rowSizes, toIndex), top: 0, height: topHeaderHeight + colSizes.reduce((sum, height) => sum + height, 0) }} />;
                return <div className="gp-gantt-reorder-indicator is-y" style={{ top: topHeaderHeight + getOffset(rowSizes, toIndex) }} />;
            }
            if (kind === 'header-row') {
                if (isVertical) return <div className="gp-gantt-reorder-indicator is-x" style={{ left: getOffset(headerRowHeights, toIndex), top: topHeaderHeight, height: colSizes.reduce((sum, height) => sum + height, 0) }} />;
                return <div className="gp-gantt-reorder-indicator is-y" style={{ top: getOffset(headerRowHeights, toIndex) }} />;
            }
            if (isVertical) return <div className="gp-gantt-reorder-indicator is-y" style={{ top: topHeaderHeight + getOffset(colSizes, toIndex) }} />;
            return <div className="gp-gantt-reorder-indicator is-x" style={{ left: labelWidth + getOffset(colSizes, toIndex) }} />;
        };
        const normalizeHeaderRows = (nextColumns = columns, sourceRows = headerRows) => {
            const nextRows = sourceRows.map(row => {
                const next = [...row];
                while (next.length < nextColumns.length) next.push('');
                return next.slice(0, nextColumns.length);
            });
            if (!nextRows.length) nextRows.push([...nextColumns]);
            nextRows[0] = nextColumns;
            return nextRows;
        };
        const insertGanttRowsAt = (index: number, direction: 'before' | 'after', count: number) => {
            if (count < 1 || !activePlanId) return;
            const insertIndex = direction === 'before' ? index : index + 1;
            const newNodes: PlanNode[] = Array.from({ length: count }, (_item, idx) => ({
                id: `${Date.now()}_${idx}`,
                content: '新节点',
                children: [],
            }));
            const nextRows = [...rows];
            nextRows.splice(insertIndex, 0, ...newNodes);
            const nextHeights = [...rowSizes];
            nextHeights.splice(insertIndex, 0, ...Array(count).fill(defaultRowHeight));
            const nextGanttRowStyles = { ...ganttRowStyles };
            const nextGanttRowHeaderCellStyles = { ...ganttRowHeaderCellStyles };
            newNodes.forEach(newNode => {
                delete nextGanttRowStyles[newNode.id];
                delete nextGanttRowHeaderCellStyles[newNode.id];
            });
            pendingFocusRef.current = newNodes[0]?.id;
            if (newNodes[0]) {
                setSelectedNodeId(newNodes[0].id);
                setSelectedNodeIds(new Set([newNodes[0].id]));
                setHoveredNodeId(null);
            }
            setGanttRowCellSel(null);
            setGanttRowCellSelecting(false);
            updateGanttRootFields({
                isGanttRow: nextRows.some(row => row.id === plan.root.id) ? true : plan.root.isGanttRow,
                children: nextRows.filter(row => row.id !== plan.root.id).map(row => ({ ...row, children: [] })),
                ganttRowOrder: nextRows.map(row => row.id),
                ganttRowHeights: nextHeights,
                ganttRowMerges: [],
                ganttRowStyles: nextGanttRowStyles,
                ganttRowHeaderCellStyles: nextGanttRowHeaderCellStyles,
            });
        };
        const deleteGanttRow = (rowIdx: number) => {
            const targetRow = rows[rowIdx];
            if (!targetRow) return;
            const label = targetRow.content || '该行';
            setGpDelete({
                title: '删除行',
                message: `确定要删除行「${label}」吗？该行的数据也会被一并删除。`,
                onConfirm: () => {
                    const nextRows = rows.filter((_row, idx) => idx !== rowIdx);
                    setGanttRowCellSel(null);
                    setGanttRowCellSelecting(false);
                    updateGanttRootFields({
                        isGanttRow: targetRow.id === plan.root.id ? false : plan.root.isGanttRow,
                        children: nextRows.filter(row => row.id !== plan.root.id).map(row => ({ ...row, children: [] })),
                        ganttRowOrder: nextRows.map(row => row.id),
                        ganttRowHeights: rowSizes.filter((_height, idx) => idx !== rowIdx),
                        ganttRowMerges: [],
                    });
                },
            });
        };
        const insertGanttColumnsAt = (index: number, direction: 'before' | 'after', count: number) => {
            if (count < 1) return;
            const insertIndex = direction === 'before' ? index : index + 1;
            const nextColumns = [...columns];
            const newColumns = Array.from({ length: count }, (_item, idx) => `阶段 ${columns.length + idx + 1}`);
            nextColumns.splice(insertIndex, 0, ...newColumns);
            const sourceRows = normalizeHeaderRows();
            const nextRows = sourceRows.map((row, rowIndex) => {
                const next = [...row];
                next.splice(insertIndex, 0, ...newColumns.map((col, idx) => rowIndex === 0 ? col : `细分 ${insertIndex + idx + 1}`));
                return next;
            });
            const nextWidths = [...colSizes];
            nextWidths.splice(insertIndex, 0, ...Array(count).fill(defaultColWidth));
            const nextColStyles = Object.entries(ganttColStyles).reduce<Record<string, GanttLineStyle>>((acc, [key, value]) => {
                const idx = Number(key);
                if (!Number.isInteger(idx)) { acc[key] = value; return acc; }
                acc[(idx >= insertIndex ? idx + count : idx).toString()] = value;
                return acc;
            }, {});
            const nextHeaderCellStyles = Object.entries(ganttHeaderCellStyles).reduce<Record<string, GanttLineStyle>>((acc, [key, value]) => {
                const [rowKey, colKey] = key.split(':');
                const colIdx = Number(colKey);
                if (rowKey !== undefined && Number.isInteger(colIdx)) {
                    acc[`${rowKey}:${colIdx >= insertIndex ? colIdx + count : colIdx}`] = value;
                } else {
                    acc[key] = value;
                }
                return acc;
            }, {});
            updateGanttRootFields({
                ganttColumns: nextColumns,
                ganttColumnWidths: nextWidths,
                ganttHeaderRows: normalizeHeaderRows(nextColumns, nextRows),
                ganttHeaderMerges: headerMerges.map(m => ({
                    ...m,
                    startCol: m.startCol >= insertIndex ? m.startCol + count : m.startCol,
                    endCol: m.endCol >= insertIndex ? m.endCol + count : m.endCol,
                })),
                ganttColStyles: nextColStyles,
                ganttHeaderCellStyles: nextHeaderCellStyles,
            });
            rows.forEach(node => {
                const fields: Partial<PlanNode> = {};
                if (node.ganttCells) {
                    const nextCells = [...node.ganttCells];
                    nextCells.splice(insertIndex, 0, ...Array(count).fill(''));
                    fields.ganttCells = nextCells;
                }
                if (node.ganttBars) {
                    fields.ganttBars = node.ganttBars.map(bar => ({
                        ...bar,
                        start: bar.start >= insertIndex ? bar.start + count : bar.start,
                        end: bar.end >= insertIndex ? bar.end + count : bar.end,
                    }));
                } else {
                    if (node.ganttBarStart != null && node.ganttBarStart >= insertIndex) fields.ganttBarStart = node.ganttBarStart + count;
                    if (node.ganttBarEnd != null && node.ganttBarEnd >= insertIndex) fields.ganttBarEnd = node.ganttBarEnd + count;
                }
                if (Object.keys(fields).length) updateNodeFields(node.id, fields);
            });
        };
        const insertGanttColumnAfter = (colIndex: number) => insertGanttColumnsAt(colIndex, 'after', 1);
        const deleteGanttColumn = (colIdx: number) => {
            if (columns.length <= 1) return;
            const colLabel = columns[colIdx] || `第 ${colIdx + 1} 列`;
            setGpDelete({
                title: '删除列',
                message: `确定要删除列「${colLabel}」吗？该列的数据也会被一并删除。`,
                onConfirm: () => {
                    const nextColumns = columns.filter((_col, idx) => idx !== colIdx);
                    const nextWidths = colSizes.filter((_width, idx) => idx !== colIdx);
                    const nextRows = normalizeHeaderRows().map(row => row.filter((_cell, idx) => idx !== colIdx));
                    const nextMerges = headerMerges
                        .filter(m => !(m.startCol <= colIdx && colIdx <= m.endCol))
                        .map(m => ({
                            ...m,
                            startCol: m.startCol > colIdx ? m.startCol - 1 : m.startCol,
                            endCol: m.endCol > colIdx ? m.endCol - 1 : m.endCol,
                        }));
                    const nextColStyles = Object.entries(ganttColStyles).reduce<Record<string, GanttLineStyle>>((acc, [key, value]) => {
                        const idx = Number(key);
                        if (!Number.isInteger(idx) || idx === colIdx) return acc;
                        acc[(idx > colIdx ? idx - 1 : idx).toString()] = value;
                        return acc;
                    }, {});
                    const nextHeaderCellStyles = Object.entries(ganttHeaderCellStyles).reduce<Record<string, GanttLineStyle>>((acc, [key, value]) => {
                        const [rowKey, colKey] = key.split(':');
                        const oldColIdx = Number(colKey);
                        if (rowKey !== undefined && Number.isInteger(oldColIdx)) {
                            if (oldColIdx === colIdx) return acc;
                            acc[`${rowKey}:${oldColIdx > colIdx ? oldColIdx - 1 : oldColIdx}`] = value;
                        } else {
                            acc[key] = value;
                        }
                        return acc;
                    }, {});
                    updateGanttRootFields({
                        ganttColumns: nextColumns,
                        ganttColumnWidths: nextWidths,
                        ganttHeaderRows: normalizeHeaderRows(nextColumns, nextRows),
                        ganttHeaderMerges: nextMerges,
                        ganttColStyles: nextColStyles,
                        ganttHeaderCellStyles: nextHeaderCellStyles,
                    });
                    rows.forEach(node => {
                        const fields: Partial<PlanNode> = {};
                        if (node.ganttCells) fields.ganttCells = node.ganttCells.filter((_cell, idx) => idx !== colIdx);
                        if (node.ganttBars) {
                            fields.ganttBars = node.ganttBars.flatMap(bar => {
                                // 完全在被删列右侧：整体左移一位
                                if (bar.start > colIdx) {
                                    return [{ ...bar, start: bar.start - 1, end: bar.end - 1 }];
                                }
                                // 完全在被删列左侧：保持不变
                                if (bar.end < colIdx) {
                                    return [{ ...bar }];
                                }
                                // 触及/覆盖被删列：截断为左段与右段，右段整体左移一位
                                const leftSegment = bar.start <= colIdx - 1
                                    ? [{ ...bar, start: bar.start, end: colIdx - 1 }]
                                    : [];
                                const rightSegment = bar.end >= colIdx + 1
                                    ? [{ ...bar, start: colIdx, end: bar.end - 1 }]
                                    : [];
                                return [...leftSegment, ...rightSegment];
                            });
                        } else {
                            if (node.ganttBarStart != null || node.ganttBarEnd != null) {
                                let newStart = node.ganttBarStart;
                                let newEnd = node.ganttBarEnd;
                                // 完全在被删列右侧：整体左移一位
                                if (newStart != null && newStart > colIdx) newStart -= 1;
                                if (newEnd != null && newEnd > colIdx) newEnd -= 1;
                                // 触及/覆盖被删列：左边界左移一位，右边界左移一位；若区间失效则删除该条
                                if (newStart != null && newEnd != null && newStart > newEnd) {
                                    newStart = undefined;
                                    newEnd = undefined;
                                }
                                if (newStart != null) fields.ganttBarStart = newStart;
                                if (newEnd != null) fields.ganttBarEnd = newEnd;
                            }
                        }
                        if (Object.keys(fields).length) updateNodeFields(node.id, fields);
                    });
                },
            });
        };
        const updateGanttHeaderCell = (rowIndex: number, colIndex: number, value: string) => {
            const nextRows = normalizeHeaderRows();
            if (!nextRows[rowIndex]) nextRows[rowIndex] = columns.map(() => '');
            nextRows[rowIndex][colIndex] = value;
            if (rowIndex === 0) updateGanttRootFields({ ganttColumns: nextRows[0].slice(0, columns.length), ganttHeaderRows: nextRows });
            else updateGanttRootFields({ ganttHeaderRows: nextRows });
        };
        const addGanttHeaderRow = () => {
            const next = normalizeHeaderRows();
            next.push(new Array(columns.length).fill(''));
            updateGanttRootFields({ ganttHeaderRows: next });
        };
        const insertGanttHeaderRowAt = (rowIndex: number, direction: 'before' | 'after') => {
            const insertAt = Math.max(1, direction === 'before' ? rowIndex : rowIndex + 1);
            const nextRows = normalizeHeaderRows();
            nextRows.splice(insertAt, 0, new Array(columns.length).fill(''));
            const nextHeights = [...headerRowHeights];
            nextHeights.splice(insertAt, 0, headerRowHeights[rowIndex] ?? defaultHeaderRowHeight);
            const nextHeaderRowStyles = Object.entries(ganttHeaderRowStyles).reduce<Record<string, GanttLineStyle>>((acc, [key, value]) => {
                const idx = Number(key);
                acc[Number.isInteger(idx) && idx >= insertAt ? (idx + 1).toString() : key] = value;
                return acc;
            }, {});
            updateGanttRootFields({
                ganttHeaderRows: nextRows,
                ganttHeaderRowHeights: nextHeights,
                ganttHeaderMerges: headerMerges.map(m => ({ ...m, rowIndex: m.rowIndex >= insertAt ? m.rowIndex + 1 : m.rowIndex })),
                ganttHeaderRowStyles: nextHeaderRowStyles,
            });
        };
        const deleteGanttHeaderRow = (rowIndex: number) => {
            if (rowIndex === 0 || headerRows.length <= 1) return;
            const nextHeaderRowStyles = Object.entries(ganttHeaderRowStyles).reduce<Record<string, GanttLineStyle>>((acc, [key, value]) => {
                const idx = Number(key);
                if (Number.isInteger(idx)) {
                    if (idx === rowIndex) return acc;
                    acc[(idx > rowIndex ? idx - 1 : idx).toString()] = value;
                } else {
                    acc[key] = value;
                }
                return acc;
            }, {});
            updateGanttRootFields({
                ganttHeaderRows: normalizeHeaderRows().filter((_row, idx) => idx !== rowIndex),
                ganttHeaderRowHeights: headerRowHeights.filter((_height, idx) => idx !== rowIndex),
                ganttHeaderMerges: headerMerges
                    .filter(m => m.rowIndex !== rowIndex)
                    .map(m => ({ ...m, rowIndex: m.rowIndex > rowIndex ? m.rowIndex - 1 : m.rowIndex })),
                ganttHeaderRowStyles: nextHeaderRowStyles,
            });
        };
        const openGanttLineStyleToolbar = (type: 'row' | 'col' | 'headerCell' | 'headerRow' | 'rowHeaderCell' | 'corner', key: string, x: number, y: number) => {
            setGanttLineStyleTarget({ type, key, x: Math.max(8, Math.min(x, window.innerWidth - 320)), y: Math.max(8, Math.min(y, window.innerHeight - 48)) });
            setGanttLineStylePanel(null);
        };
        const currentGanttLineStyle = (): GanttLineStyle => {
            if (!ganttLineStyleTarget) return {};
            if (ganttLineStyleTarget.type === 'row') return ganttRowStyles[ganttLineStyleTarget.key] ?? {};
            if (ganttLineStyleTarget.type === 'col') return ganttColStyles[ganttLineStyleTarget.key] ?? {};
            if (ganttLineStyleTarget.type === 'headerRow') return ganttHeaderRowStyles[ganttLineStyleTarget.key] ?? {};
            if (ganttLineStyleTarget.type === 'rowHeaderCell') return ganttRowHeaderCellStyles[ganttLineStyleTarget.key] ?? {};
            if (ganttLineStyleTarget.type === 'corner') return plan.root.ganttCornerStyle ?? {};
            return ganttHeaderCellStyles[ganttLineStyleTarget.key] ?? {};
        };
        const updateGanttLineStyle = (partial: Partial<GanttLineStyle>) => {
            if (!ganttLineStyleTarget) return;
            const { type, key } = ganttLineStyleTarget;
            if (type === 'row') {
                updateGanttRootFields({ ganttRowStyles: { ...ganttRowStyles, [key]: { ...(ganttRowStyles[key] ?? {}), ...partial } } });
            } else if (type === 'col') {
                updateGanttRootFields({ ganttColStyles: { ...ganttColStyles, [key]: { ...(ganttColStyles[key] ?? {}), ...partial } } });
            } else if (type === 'headerRow') {
                updateGanttRootFields({ ganttHeaderRowStyles: { ...ganttHeaderRowStyles, [key]: { ...(ganttHeaderRowStyles[key] ?? {}), ...partial } } });
            } else if (type === 'rowHeaderCell') {
                updateGanttRootFields({ ganttRowHeaderCellStyles: { ...ganttRowHeaderCellStyles, [key]: { ...(ganttRowHeaderCellStyles[key] ?? {}), ...partial } } });
            } else if (type === 'corner') {
                updateGanttRootFields({ ganttCornerStyle: { ...(plan.root.ganttCornerStyle ?? {}), ...partial } });
            } else {
                updateGanttRootFields({ ganttHeaderCellStyles: { ...ganttHeaderCellStyles, [key]: { ...(ganttHeaderCellStyles[key] ?? {}), ...partial } } });
            }
        };
        const renderGanttLineStyleToolbar = () => {
            if (!ganttLineStyleTarget) return null;
            const s = currentGanttLineStyle();
            const panelBg = isDark ? '#1e2340' : '#ffffff';
            const panelBorder = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.1)';
            const colorRows = [NODE_COLORS.slice(0, 9), NODE_COLORS.slice(9)];
            const fillColor = s.backgroundColor;
            const borderColor = s.borderColor;
            const bgOpacity = s.bgOpacity ?? 100;
            const borderOpacity = s.borderOpacity ?? 100;
            const textOpacity = s.textOpacity ?? 100;
            const fontSizeVal = s.fontSize || 14;
            const borderStyleVal = s.borderStyle || 'solid';
            const textAlignVal = s.textAlign || 'center';
            const TB_BTN: React.CSSProperties = {
                height: 28, padding: '0 7px', borderRadius: 6,
                borderWidth: 1, borderStyle: 'solid', borderColor: 'transparent',
                background: 'transparent', cursor: 'pointer', display: 'flex', boxSizing: 'border-box',
                alignItems: 'center', justifyContent: 'center', gap: 3, color: 'var(--text-color)', fontSize: 12, outline: 'none',
            };
            const TB_BTN_ACTIVE: React.CSSProperties = { ...TB_BTN, borderColor: 'var(--primary-color)', background: 'var(--active-bg)' };
            const PANEL_STYLE: React.CSSProperties = {
                position: 'absolute', top: 'calc(100% + 6px)', left: 0,
                zIndex: 2147483647, background: panelBg, border: `1px solid ${panelBorder}`, borderRadius: 10,
                boxShadow: '0 8px 24px rgba(0,0,0,0.15)', padding: 12, minWidth: 180,
            };
            const labelStyle: React.CSSProperties = { fontSize: 10, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 5 };
            const handleColorPick = (which: 'fill' | 'border' | 'text', color: string | null) => {
                if (which === 'border') updateGanttLineStyle({ borderColor: color === null ? 'transparent' : (color || undefined) });
                else if (which === 'text') updateGanttLineStyle({ textColor: color === null ? undefined : (color || undefined) });
                else updateGanttLineStyle({ backgroundColor: color === null ? undefined : (color || undefined) });
            };
            const renderColorPanel = (which: 'fill' | 'border' | 'text') => {
                const sliderBg = isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.1)';
                const current = which === 'fill' ? fillColor : which === 'border' ? borderColor : s.textColor;
                const opacity = which === 'fill' ? bgOpacity : which === 'border' ? borderOpacity : textOpacity;
                const setOpacity = (pct: number) => updateGanttLineStyle(which === 'fill' ? { bgOpacity: pct } : which === 'border' ? { borderOpacity: pct } : { textOpacity: pct });
                return (
                    <div style={PANEL_STYLE} onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                        <div style={labelStyle}>{which === 'fill' ? '填充颜色' : which === 'border' ? '线条颜色' : '文字颜色'}</div>
                        {colorRows.map((row, ri) => (
                            <div key={ri} style={{ display: 'flex', gap: 3, marginBottom: 3 }}>
                                {row.map((c, ci) => (
                                    <div key={ci} className="gp-timeline-color-swatch"
                                        title={c === null ? (which === 'fill' ? '默认（背景色）' : which === 'border' ? '默认（边框）' : '默认（文字色）') : c}
                                        style={{ background: c || (which === 'text' ? 'linear-gradient(135deg, transparent 45%, var(--text-color) 46%, var(--text-color) 54%, transparent 55%)' : 'transparent'), border: (c === null ? !current || current === 'transparent' : current === c) ? '2px solid var(--primary-color)' : '1.5px solid rgba(0,0,0,0.15)', outline: (c === null ? !current || current === 'transparent' : current === c) ? '1px solid var(--primary-color)' : undefined, outlineOffset: (c === null ? !current || current === 'transparent' : current === c) ? 1 : undefined }}
                                        onClick={() => handleColorPick(which, c)}>
                                        {c === null && <span />}
                                    </div>
                                ))}
                            </div>
                        ))}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
                            <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>自定义</span>
                            <input type="color" value={current || (which === 'text' ? '#000000' : which === 'fill' ? '#ffffff' : '#3498db')}
                                onChange={e => handleColorPick(which, e.target.value)}
                                style={{ width: 22, height: 18, border: 'none', padding: 0, borderRadius: 3, cursor: 'pointer' }}
                            />
                        </div>
                        <div style={{ marginTop: 8 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', ...labelStyle, marginBottom: 6 }}><span>{which === 'text' ? '文字不透明度' : '不透明度'}</span><span>{opacity}%</span></div>
                            <div
                                style={{ height: 4, borderRadius: 2, background: sliderBg, cursor: 'pointer', position: 'relative', userSelect: 'none' }}
                                onPointerDown={e => {
                                    e.stopPropagation(); e.preventDefault();
                                    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    setOpacity(Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100))));
                                }}
                                onPointerMove={e => {
                                    if (e.buttons !== 1) return;
                                    e.stopPropagation();
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    setOpacity(Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100))));
                                }}
                                onPointerUp={e => { (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId); }}
                            >
                                <div style={{ height: '100%', width: `${opacity}%`, background: 'var(--primary-color)', borderRadius: 2, pointerEvents: 'none' }} />
                                <div style={{ position: 'absolute', top: '50%', left: `${opacity}%`, transform: 'translate(-50%, -50%)', width: 10, height: 10, borderRadius: '50%', background: 'var(--primary-color)', border: '2px solid #fff', boxShadow: '0 1px 3px rgba(0,0,0,0.3)', pointerEvents: 'none' }} />
                            </div>
                        </div>
                        {which === 'border' && (
                            <>
                                <div style={{ ...labelStyle, marginTop: 8 }}>线条粗细</div>
                                <div style={{ display: 'flex', gap: 4 }}>
                                    {[1, 2, 3, 4].map(w => (
                                        <button key={w} onClick={() => updateGanttLineStyle({ borderWidth: w })}
                                            style={{ flex: 1, minWidth: 0, padding: '5px 0', borderRadius: 4, border: '1px solid', fontSize: 10, cursor: 'pointer', borderColor: (s.borderWidth ?? 2) === w ? 'var(--primary-color)' : 'var(--border-color)', background: (s.borderWidth ?? 2) === w ? 'var(--active-bg)' : 'transparent', color: 'var(--text-color)' }}>
                                            {w}px
                                        </button>
                                    ))}
                                </div>
                                <div style={{ ...labelStyle, marginTop: 8 }}>线条样式</div>
                                <div style={{ display: 'flex', gap: 4 }}>
                                    {([['solid','——'],['dashed','- - -'],['dotted','· · ·']] as const).map(([v, icon]) => (
                                        <button key={v} onClick={() => updateGanttLineStyle({ borderStyle: v })}
                                            style={{ flex: 1, minWidth: 0, padding: '3px 8px', borderRadius: 4, border: '1px solid', fontSize: 10, cursor: 'pointer', letterSpacing: 1, borderColor: borderStyleVal === v ? 'var(--primary-color)' : 'var(--border-color)', background: borderStyleVal === v ? 'var(--active-bg)' : 'transparent', color: 'var(--text-color)' }}>{icon}</button>
                                    ))}
                                </div>
                            </>
                        )}
                    </div>
                );
            };
            return createPortal(
                <div className="node-toolbar-float gp-gantt-line-style-toolbar" onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()} style={{ position: 'fixed', left: ganttLineStyleTarget.x, top: ganttLineStyleTarget.y, transform: 'none', bottom: 'auto', zIndex: 2147483647, background: panelBg, border: `1px solid ${panelBorder}` }}>
                    {(['fill', 'border', 'text'] as const).map(kind => (
                        <div key={kind} style={{ position: 'relative', width: 'fit-content' }}>
                            <button style={ganttLineStylePanel === kind ? TB_BTN_ACTIVE : TB_BTN} onClick={() => setGanttLineStylePanel(p => p === kind ? null : kind)} title={kind === 'fill' ? '填充颜色' : kind === 'border' ? '线条颜色' : '文字颜色'}>
                                {kind === 'fill' ? <span style={{ width: 14, height: 14, borderRadius: '50%', display: 'inline-block', flexShrink: 0, background: resolveFillColor(fillColor, bgOpacity, !!isDark), border: '1.5px solid var(--border-color)' }} />
                                    : kind === 'border' ? <span style={{ width: 18, height: 3, borderRadius: 2, display: 'inline-block', flexShrink: 0, background: borderColor && borderColor !== 'transparent' ? hexToRgba(borderColor, borderOpacity) : 'var(--primary-color)' }} />
                                    : <span style={{ fontSize: 13, fontWeight: 700, lineHeight: 1, color: s.textColor || undefined }}>A</span>}
                                <span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                            </button>
                            {ganttLineStylePanel === kind && renderColorPanel(kind)}
                        </div>
                    ))}
                    <div style={{ width: 1, height: 16, background: 'var(--border-color)', margin: '0 2px', flexShrink: 0 }} />
                    <div style={{ position: 'relative' }}>
                        <button style={ganttLineStylePanel === 'size' ? TB_BTN_ACTIVE : TB_BTN} onClick={() => setGanttLineStylePanel(p => p === 'size' ? null : 'size')} title="字号">
                            <span style={{ minWidth: 20, textAlign: 'center', fontSize: 11, lineHeight: 1 }}>{fontSizeVal}</span><span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                        </button>
                        {ganttLineStylePanel === 'size' && (
                            <div style={{ ...PANEL_STYLE, minWidth: 90 }} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                                {[12, 14, 16, 18, 20, 24].map(sz => (
                                    <div key={sz} onClick={() => { updateGanttLineStyle({ fontSize: sz }); setGanttLineStylePanel(null); }} style={{ padding: '5px 12px', cursor: 'pointer', borderRadius: 6, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: fontSizeVal === sz ? 'var(--active-bg)' : 'transparent', color: fontSizeVal === sz ? 'var(--primary-color)' : 'var(--text-color)', fontWeight: fontSizeVal === sz ? 700 : 400 }}><span>{sz}</span>{fontSizeVal === sz && <span style={{ fontSize: 10 }}>✓</span>}</div>
                                ))}
                            </div>
                        )}
                    </div>
                    <div style={{ position: 'relative' }}>
                        <button style={ganttLineStylePanel === 'format' ? TB_BTN_ACTIVE : TB_BTN} onClick={() => setGanttLineStylePanel(p => p === 'format' ? null : 'format')} title="格式"><span style={{ fontSize: 13, lineHeight: 1 }}>≡</span><span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span></button>
                        {ganttLineStylePanel === 'format' && (
                            <div style={PANEL_STYLE} onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                                <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
                                    <button onClick={() => updateGanttLineStyle({ fontWeight: s.fontWeight === 'bold' ? 'normal' : 'bold' })} style={{ width: 28, height: 28, borderRadius: 6, border: '1px solid var(--border-color)', background: s.fontWeight === 'bold' ? 'var(--active-bg)' : 'var(--hover-bg)', cursor: 'pointer', fontSize: 12, color: 'var(--text-color)', outline: 'none', fontWeight: 700 }}>B</button>
                                    <button onClick={() => updateGanttLineStyle({ fontStyle: s.fontStyle === 'italic' ? 'normal' : 'italic' })} style={{ width: 28, height: 28, borderRadius: 6, border: '1px solid var(--border-color)', background: s.fontStyle === 'italic' ? 'var(--active-bg)' : 'var(--hover-bg)', cursor: 'pointer', fontSize: 12, color: 'var(--text-color)', outline: 'none', fontStyle: 'italic' }}>I</button>
                                    <button onClick={() => updateGanttLineStyle({ textDecoration: s.textDecoration === 'underline' ? 'none' : 'underline' })} style={{ width: 28, height: 28, borderRadius: 6, border: '1px solid var(--border-color)', background: s.textDecoration === 'underline' ? 'var(--active-bg)' : 'var(--hover-bg)', cursor: 'pointer', fontSize: 12, color: 'var(--text-color)', outline: 'none', textDecoration: 'underline' }}>U</button>
                                    <button onClick={() => updateGanttLineStyle({ textDecoration: s.textDecoration === 'line-through' ? 'none' : 'line-through' })} style={{ width: 28, height: 28, borderRadius: 6, border: '1px solid var(--border-color)', background: s.textDecoration === 'line-through' ? 'var(--active-bg)' : 'var(--hover-bg)', cursor: 'pointer', fontSize: 12, color: 'var(--text-color)', outline: 'none', textDecoration: 'line-through' }}>S</button>
                                </div>
                                <div style={{ ...labelStyle }}>对齐方式</div>
                                <div style={{ display: 'flex', gap: 4 }}>
                                    {([['left', <AlignLeft size={13} />,'左对齐'],['center', <AlignCenter size={13} />,'居中'],['right', <AlignRight size={13} />,'右对齐']] as const).map(([v, icon, title]) => (
                                        <button key={v} title={title} onClick={() => updateGanttLineStyle({ textAlign: v })} style={{ width: 36, height: 28, borderRadius: 6, border: '1px solid', cursor: 'pointer', fontSize: 14, color: 'var(--text-color)', outline: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', borderColor: textAlignVal === v ? 'var(--primary-color)' : 'var(--border-color)', background: textAlignVal === v ? 'var(--active-bg)' : 'transparent' }}>{icon}</button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                </div>,
                document.body
            );
        };
        const getGanttInlineInsertAmount = () => Math.max(1, Math.min(50, parseInt(ganttInlineInsertCount, 10) || 1));
        const renderGanttInlineInsertAction = (prefix: string, unit: string, onConfirm: () => void) => (
            <button className="gp-gantt-ctx-insert-action" onClick={onConfirm}>
                <span>{prefix}</span>
                <input
                    type="number"
                    min={1}
                    max={50}
                    value={ganttInlineInsertCount}
                    onMouseDown={e => e.stopPropagation()}
                    onClick={e => e.stopPropagation()}
                    onChange={e => setGanttInlineInsertCount(e.target.value)}
                    onKeyDown={e => e.stopPropagation()}
                />
                <span>{unit}</span>
            </button>
        );
        const renderGanttCornerContextMenu = () => {
            if (!ganttCornerCtxMenu) return null;
            return createPortal(
                <div
                    className="gp-gantt-ctx-menu"
                    style={{ left: ganttCornerCtxMenu.x, top: ganttCornerCtxMenu.y }}
                    onMouseDown={e => e.stopPropagation()}
                    onClick={e => e.stopPropagation()}
                    onMouseLeave={() => setGanttCornerCtxMenu(null)}
                >
                    <button onClick={() => {
                        openGanttLineStyleToolbar('corner', 'corner', ganttCornerCtxMenu.x, ganttCornerCtxMenu.y);
                        setGanttCornerCtxMenu(null);
                    }}>单元格样式</button>
                    <button onClick={() => setGanttCornerCtxMenu(null)}>取消</button>
                </div>,
                document.body
            );
        };
        const openGanttCornerMenu = (e: React.MouseEvent) => {
            e.preventDefault();
            e.stopPropagation();
            setGanttCornerCtxMenu({ x: e.clientX + 7, y: e.clientY + 6 });
        };
        const renderGanttHeaderContextMenu = () => {
            if (!ganttHeaderCtxMenu) return null;
            const merge = getMergeInfo(ganttHeaderCtxMenu.rowIndex, ganttHeaderCtxMenu.colIndex);
            const start = merge ? merge.startCol : ganttHeaderCtxMenu.colIndex;
            const end = merge ? merge.endCol : ganttHeaderCtxMenu.colIndex;
            const sel = getHeaderSelRange();
            const selSpansMultiple = !!sel && sel.rowIndex === ganttHeaderCtxMenu.rowIndex && sel.endCol > sel.startCol;
            const colIsSelected = ganttColSel === ganttHeaderCtxMenu.colIndex;
            const showColStyle = colIsSelected || !!ganttHeaderCtxMenu.forceColStyle;
            return createPortal(
                <div
                    className="gp-gantt-ctx-menu"
                    style={{ left: ganttHeaderCtxMenu.x, top: ganttHeaderCtxMenu.y }}
                    onMouseDown={e => e.stopPropagation()}
                    onClick={e => e.stopPropagation()}
                    onMouseLeave={() => setGanttHeaderCtxMenu(null)}
                >
                    {showColStyle ? (
                        <button onClick={() => {
                            openGanttLineStyleToolbar('col', ganttHeaderCtxMenu.colIndex.toString(), ganttHeaderCtxMenu.x, ganttHeaderCtxMenu.y);
                            setGanttHeaderCtxMenu(null);
                        }}>{isVertical ? '行样式' : '列样式'}</button>
                    ) : (
                        <button onClick={() => {
                            openGanttLineStyleToolbar('headerCell', headerCellStyleKey(ganttHeaderCtxMenu.rowIndex, ganttHeaderCtxMenu.colIndex), ganttHeaderCtxMenu.x, ganttHeaderCtxMenu.y);
                            setGanttHeaderCtxMenu(null);
                        }}>单元格样式</button>
                    )}
                    {selSpansMultiple && sel ? (
                        <button onClick={() => {
                            mergeHeaderCells(sel.rowIndex, sel.startCol, sel.endCol);
                            setGanttHeaderCellSel(null);
                            setGanttHeaderCtxMenu(null);
                        }}>合并选中单元格</button>
                    ) : end < columns.length - 1 ? (
                        <button onClick={() => {
                            mergeHeaderCells(ganttHeaderCtxMenu.rowIndex, start, end + 1);
                            setGanttHeaderCtxMenu(null);
                        }}>{isVertical ? '向下合并' : '向右合并'}</button>
                    ) : null}
                    {merge && (
                        <button onClick={() => {
                            splitHeaderCell(ganttHeaderCtxMenu.rowIndex, ganttHeaderCtxMenu.colIndex);
                            setGanttHeaderCtxMenu(null);
                        }}>拆分单元格</button>
                    )}
                    {renderGanttInlineInsertAction(isVertical ? '向上插入' : '向左插入', isVertical ? '行' : '列', () => {
                        insertGanttColumnsAt(ganttHeaderCtxMenu.colIndex, 'before', getGanttInlineInsertAmount());
                        setGanttHeaderCtxMenu(null);
                    })}
                    {renderGanttInlineInsertAction(isVertical ? '向下插入' : '向右插入', isVertical ? '行' : '列', () => {
                        insertGanttColumnsAt(ganttHeaderCtxMenu.colIndex, 'after', getGanttInlineInsertAmount());
                        setGanttHeaderCtxMenu(null);
                    })}
                    {columns.length > 1 && (
                        <button className="is-danger" onClick={() => {
                            deleteGanttColumn(ganttHeaderCtxMenu.colIndex);
                            setGanttHeaderCtxMenu(null);
                        }}>{isVertical ? '删除该行' : '删除该列'}</button>
                    )}
                    <button onClick={() => setGanttHeaderCtxMenu(null)}>取消</button>
                </div>,
                document.body
            );
        };
        const openGanttHeaderMenu = (e: React.MouseEvent, rowIndex: number, colIndex: number, forceColStyle = false) => {
            e.preventDefault();
            e.stopPropagation();
            const isColHandle = forceColStyle || !!(e.target as HTMLElement).closest('.gp-gantt-reorder-handle, .gp-gantt-resize-handle');
            if (isColHandle) {
                setGanttHeaderCellSel(null);
                setGanttHeaderCellSelecting(false);
                setGanttRowCellSel(null);
                setGanttRowCellSelecting(false);
                setGanttRowSel(null);
                setGanttColSel(colIndex);
            } else {
                setGanttColSel(null);
                setGanttRowSel(null);
            }
            setGanttInlineInsertCount('1');
            setGanttHeaderCtxMenu({ rowIndex, colIndex, x: e.clientX + 7, y: e.clientY + 6, forceColStyle });
        };
        const openGanttHeaderRowMenu = (e: React.MouseEvent, rowIndex: number) => {
            e.preventDefault();
            e.stopPropagation();
            setGanttHeaderCellSel(null);
            setGanttHeaderCellSelecting(false);
            setGanttColSel(null);
            setGanttRowSel(null);
            setGanttHeaderRowSel(rowIndex);
            setGanttHeaderRowCtxMenu({ rowIndex, x: e.clientX + 7, y: e.clientY + 6 });
        };
        const renderGanttHeaderRowContextMenu = () => {
            if (!ganttHeaderRowCtxMenu) return null;
            const rowIndex = ganttHeaderRowCtxMenu.rowIndex;
            return createPortal(
                <div
                    className="gp-gantt-ctx-menu"
                    style={{ left: ganttHeaderRowCtxMenu.x, top: ganttHeaderRowCtxMenu.y }}
                    onMouseDown={e => e.stopPropagation()}
                    onClick={e => e.stopPropagation()}
                    onMouseLeave={() => setGanttHeaderRowCtxMenu(null)}
                >
                    <button onClick={() => {
                        openGanttLineStyleToolbar('headerRow', rowIndex.toString(), ganttHeaderRowCtxMenu.x, ganttHeaderRowCtxMenu.y);
                        setGanttHeaderRowCtxMenu(null);
                    }}>{isVertical ? '列样式' : '行样式'}</button>
                    <button onClick={() => {
                        insertGanttHeaderRowAt(rowIndex, 'before');
                        setGanttHeaderRowCtxMenu(null);
                    }}>{isVertical ? '向左插入阶段列' : '向上插入阶段行'}</button>
                    <button onClick={() => {
                        insertGanttHeaderRowAt(rowIndex, 'after');
                        setGanttHeaderRowCtxMenu(null);
                    }}>{isVertical ? '向右插入阶段列' : '向下插入阶段行'}</button>
                    {rowIndex > 0 && headerRows.length > 1 && (
                        <button className="is-danger" onClick={() => {
                            setGanttHeaderRowCtxMenu(null);
                            setGpDelete({
                                title: isVertical ? '删除阶段列' : '删除阶段行',
                                message: `确定要删除「${headerRows[rowIndex]?.join(' · ') || `阶段 ${rowIndex + 1}`}」吗？此操作不可撤销。`,
                                onConfirm: () => deleteGanttHeaderRow(rowIndex),
                            });
                        }}>{isVertical ? '删除该阶段列' : '删除该阶段行'}</button>
                    )}
                    <button onClick={() => setGanttHeaderRowCtxMenu(null)}>取消</button>
                </div>,
                document.body
            );
        };
        const openGanttRowMenu = (e: React.MouseEvent, rowIdx: number) => {
            e.preventDefault();
            e.stopPropagation();
            const isRowHandle = !!(e.target as HTMLElement).closest('.gp-gantt-reorder-handle, .gp-gantt-resize-handle');
            setGanttHeaderCellSel(null);
            setGanttHeaderCellSelecting(false);
            setGanttColSel(null);
            if (isRowHandle) {
                setGanttRowCellSel(null);
                setGanttRowCellSelecting(false);
                setGanttRowSel(rowIdx);
            } else {
                setGanttRowSel(null);
            }
            setGanttInlineInsertCount('1');
            setGanttRowCtxMenu({ rowIdx, x: e.clientX + 6, y: e.clientY + 6 });
        };
        const renderGanttRowContextMenu = () => {
            if (!ganttRowCtxMenu) return null;
            const rowIdx = ganttRowCtxMenu.rowIdx;
            const rowSel = isVertical ? getVerticalRowHeaderSelRange() : getRowCellSelRange();
            const rowIsSelected = isGanttRowSelected(rowIdx);
            const rowSelSpansMultiple = !!rowSel && rowIdx >= rowSel.startRow && rowIdx <= rowSel.endRow && rowSel.endRow > rowSel.startRow;
            const rowMerge = getRowMergeFor(rowIdx);
            return createPortal(
                <div
                    className="gp-gantt-ctx-menu"
                    style={{ left: ganttRowCtxMenu.x, top: ganttRowCtxMenu.y }}
                    onMouseDown={e => e.stopPropagation()}
                    onClick={e => e.stopPropagation()}
                    onMouseLeave={() => setGanttRowCtxMenu(null)}
                >
                    {rows[rowIdx] && rowIsSelected ? (
                        <button onClick={() => {
                            openGanttLineStyleToolbar('row', rows[rowIdx].id, ganttRowCtxMenu.x, ganttRowCtxMenu.y);
                            setGanttRowCtxMenu(null);
                        }}>{isVertical ? '列样式' : '行样式'}</button>
                    ) : rows[rowIdx] && (
                        <button onClick={() => {
                            openGanttLineStyleToolbar('rowHeaderCell', rows[rowIdx].id, ganttRowCtxMenu.x, ganttRowCtxMenu.y);
                            setGanttRowCtxMenu(null);
                        }}>单元格样式</button>
                    )}
                    {renderGanttInlineInsertAction(isVertical ? '向左插入' : '向上插入', isVertical ? '列' : '行', () => {
                        insertGanttRowsAt(rowIdx, 'before', getGanttInlineInsertAmount());
                        setGanttRowCtxMenu(null);
                    })}
                    {renderGanttInlineInsertAction(isVertical ? '向右插入' : '向下插入', isVertical ? '列' : '行', () => {
                        insertGanttRowsAt(rowIdx, 'after', getGanttInlineInsertAmount());
                        setGanttRowCtxMenu(null);
                    })}
                    {rowSelSpansMultiple && rowSel && (
                        <button onClick={() => {
                            mergeRowCells(rowSel.startRow, rowSel.endRow);
                            setGanttRowCellSel(null);
                            setGanttRowCellSelecting(false);
                            setGanttRowCtxMenu(null);
                        }}>{isVertical ? '合并列头' : '合并行头'}</button>
                    )}
                    {rowMerge && !rowSelSpansMultiple && (
                        <button onClick={() => {
                            splitRowCell(rowIdx);
                            setGanttRowCtxMenu(null);
                        }}>{isVertical ? '拆分列头' : '拆分行头'}</button>
                    )}
                    {rows[rowIdx] && (
                        <button className="is-danger" onClick={() => {
                            deleteGanttRow(rowIdx);
                            setGanttRowCtxMenu(null);
                        }}>{isVertical ? '删除该列' : '删除该行'}</button>
                    )}
                    <button onClick={() => setGanttRowCtxMenu(null)}>取消</button>
                </div>,
                document.body
            );
        };
        const addGanttRowAfter = (targetNodeId: string) => {
            if (!activePlanId) return;
            const newNode: PlanNode = {
                id: Date.now().toString(),
                content: '新节点',
                children: [],
            };
            // 在已排序的 rows 中定位目标行，把新行插入其下方；找不到目标时追加到末尾，避免插到第一行
            const order = [...rows.map(row => row.id)];
            const foundTargetPos = order.indexOf(targetNodeId);
            const targetPos = foundTargetPos >= 0 ? foundTargetPos : order.length - 1;
            const insertAt = targetPos + 1;
            order.splice(insertAt, 0, newNode.id);
            // 同步插入行宽/行高，沿用目标行尺寸或当前视图默认尺寸
            const heights = [...rowSizes];
            const newHeight = targetPos >= 0 && targetPos < heights.length ? heights[targetPos] : defaultRowHeight;
            heights.splice(insertAt, 0, newHeight);
            pendingFocusRef.current = newNode.id;
            setSelectedNodeId(newNode.id);
            setSelectedNodeIds(new Set([newNode.id]));
            setHoveredNodeId(null);
            setGanttRowCellSel(null);
            setGanttRowCellSelecting(false);
            setPlans(prevPlans => prevPlans.map(p => p.id === activePlanId ? {
                ...p,
                root: {
                    ...p.root,
                    children: [...flatRows.filter(n => n.id !== plan.root.id).map(n => ({ ...n, children: [] })), newNode],
                    ganttRowOrder: order,
                    ganttRowHeights: heights,
                    ganttRowMerges: [],
                }
            } : p));
        };

        // 任意甘特图右键菜单打开时，隐藏所有插入按钮，避免其最高层级遮挡/干扰菜单
        const ganttCtxMenuOpen = !!(ganttRowCtxMenu || ganttHeaderCtxMenu || ganttHeaderRowCtxMenu || ganttCornerCtxMenu);

        if (isVertical) {
            const gridHeight = colSizes.reduce((sum, height) => sum + height, 0);
            const gridWidth = rowSizes.reduce((sum, width) => sum + width, 0);
            return (
                <div ref={ganttContainerRef} className="gp-gantt-container is-vertical" onMouseDown={e => { e.stopPropagation(); setGanttRowCtxMenu(null); setGanttHeaderCtxMenu(null); setGanttHeaderRowCtxMenu(null); setGanttHeaderCellSel(null); setGanttColSel(null); setGanttRowSel(null); setGanttRowCellSel(null); setSelectedGanttBar(null); }} onMouseUp={() => { setGanttHeaderCellSelecting(false); setGanttRowCellSelecting(false); }} onClick={e => { e.stopPropagation(); setSelectedGanttBar(null); }}>
                    {renderGanttCornerContextMenu()}
                    {renderGanttHeaderContextMenu()}
                    {renderGanttHeaderRowContextMenu()}
                    {renderGanttRowContextMenu()}
                    {renderGanttLineStyleToolbar()}
                    {renderGanttResizeGuide()}
                    {renderGanttReorderDropIndicator()}
                    {renderGanttReorderPreview()}
                    {(() => {
                        const rect = ganttContainerRef.current?.getBoundingClientRect();
                        if (!rect) return null;
                        return createPortal(
                            <button className="gp-gantt-divider-add-btn" style={{ position: 'fixed', left: rect.left + stageLabelWidth - 8, top: rect.top + topHeaderHeight - 8, zIndex: 2147483647, display: ganttCtxMenuOpen ? 'none' : 'block' }} onMouseDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); addGanttHeaderRow(); }} title="新增阶段列">+</button>,
                            document.body
                        );
                    })()}
                    {(() => {
                        const container = ganttContainerRef.current;
                        if (!container) return null;
                        return <>
                            {/* 在下方新增行 portal buttons（第一列阶段单元格左下角，避免被裁剪） */}
                            {Array.from(container.querySelectorAll('.gp-gantt-stage-header-cell[data-gantt-header-row="0"]')).map((cellEl) => {
                                const el = cellEl as HTMLElement;
                                const colIndex = Number(el.dataset.ganttHeaderCol);
                                if (!Number.isInteger(colIndex)) return null;
                                const rect = el.getBoundingClientRect();
                                return <React.Fragment key={`v-stage-cell-portals-${colIndex}`}>
                                    {createPortal(
                                        <button
                                            className="gp-gantt-line-add-btn gp-gantt-add-col-line"
                                            style={{ position: 'fixed', left: rect.left - 8, top: rect.bottom - 8, zIndex: 2147483647, display: ganttCtxMenuOpen ? 'none' : 'block' }}
                                            onMouseDown={e => e.stopPropagation()}
                                            onClick={e => { e.stopPropagation(); insertGanttColumnAfter(colIndex); }}
                                            title="在下方新增行"
                                        >+</button>,
                                        document.body
                                    )}
                                    {createPortal(
                                        <div
                                            className="gp-gantt-reorder-handle is-col"
                                            style={{ position: 'fixed', left: rect.left - 7, top: rect.top + rect.height / 2 - 17, width: 6, height: 34, transform: 'none', zIndex: 2147483647, opacity: ganttVerticalRowHandleHover === colIndex ? 0.62 : undefined }}
                                            onPointerEnter={() => setGanttVerticalRowHandleHover(colIndex)}
                                            onPointerLeave={() => setGanttVerticalRowHandleHover(null)}
                                            onPointerDown={e => startGanttColReorder(e, colIndex)}
                                            onContextMenu={e => openGanttHeaderMenu(e, 0, colIndex, true)}
                                            title="拖拽排序行"
                                        />,
                                        document.body
                                    )}
                                </React.Fragment>;
                            })}
                            {/* 在右侧新增列 portal buttons (列头单元格右上角) */}
                            {rows.map((node, idx) => {
                                const headerEl = container.querySelector(`.gp-gantt-task-header[data-gantt-row-index="${idx}"]`) as HTMLElement | null;
                                if (!headerEl) return null;
                                const rect = headerEl.getBoundingClientRect();
                                return createPortal(
                                    <button
                                        key={`v-col-add-portal-${node.id}`}
                                        className="gp-gantt-divider-add-btn gp-gantt-add-row-divider"
                                        style={{ position: 'fixed', left: rect.right - 8, top: rect.top - 8, zIndex: 2147483647, display: ganttCtxMenuOpen ? 'none' : 'block' }}
                                        onMouseDown={e => {
                                            e.stopPropagation();
                                            setGanttHeaderCellSel(null);
                                            setGanttHeaderCellSelecting(false);
                                            setGanttColSel(null);
                                            setGanttRowSel(null);
                                            setGanttRowCellSel({ anchorRow: idx, focusRow: idx });
                                            setGanttRowCellSelecting(false);
                                        }}
                                        onClick={e => { e.stopPropagation(); addGanttRowAfter(node.id); }}
                                        title="在右侧新增列"
                                    >+</button>,
                                    document.body
                                );
                            })}
                        </>;
                    })()}
                    <button className="gp-gantt-corner-add-btn" style={{ display: ganttCtxMenuOpen ? 'none' : undefined }} onMouseDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); const sel = selectedNodeId && selectedNodeId !== plan.root.id ? selectedNodeId : (rows[rows.length - 1]?.id || plan.root.id); addGanttRowAfter(sel); }} title="新增任务列">+</button>
                    <div className="gp-gantt-drag-corner" onPointerDown={startGanttCanvasDrag} title="拖拽移动甘特图" />
                    <div className="gp-gantt-left-border-line" style={{ left: stageLabelWidth, top: 0, height: '100%' }} />
                    <div className="gp-gantt-header-bottom-line" style={{ top: topHeaderHeight - 1, width: '100%' }} />
                    <div className="gp-gantt-top-row" style={{ height: topHeaderHeight }}>
                        <div className="gp-gantt-top-corner" style={{ width: stageLabelWidth, minWidth: stageLabelWidth, height: topHeaderHeight, ...cornerCellStyle }} onContextMenu={openGanttCornerMenu}>
                            <div
                                className="gp-gantt-corner-edit"
                                contentEditable
                                suppressContentEditableWarning
                                data-placeholder="任务排期"
                                style={cornerTextStyle}
                                onMouseDown={e => { e.stopPropagation(); }}
                                onBlur={e => updateGanttRootFields({ ganttCornerText: e.currentTarget.textContent || undefined })}
                            >{getCornerText()}</div>
                            {headerRows.map((_row, rowIndex) => (
                                <div
                                    key={`stage-column-handle-zone-${rowIndex}`}
                                    className="gp-gantt-stage-column-handle-zone"
                                    style={{ left: getOffset(headerRowHeights, rowIndex), width: headerRowHeights[rowIndex] }}
                                >
                                    <div
                                        className="gp-gantt-reorder-handle is-header-row"
                                        style={{ top: (topHeaderHeight - 10), opacity: ganttVerticalHeaderRowHandleHover === rowIndex ? 0.62 : undefined }}
                                        onPointerEnter={() => setGanttVerticalHeaderRowHandleHover(rowIndex)}
                                        onPointerLeave={() => setGanttVerticalHeaderRowHandleHover(null)}
                                        onPointerDown={e => startGanttHeaderRowReorder(e, rowIndex)}
                                        onContextMenu={e => openGanttHeaderRowMenu(e, rowIndex)}
                                        title="拖拽排序阶段列"
                                    />
                                </div>
                            ))}
                            {renderGanttResizeHandle('header', 'is-col')}
                            {renderGanttResizeHandle('label', 'is-row')}
                        </div>
                        {(() => {
                            const renderedHeaders: React.ReactNode[] = [];
                            for (let idx = 0; idx < rows.length; idx += 1) {
                                const node = rows[idx];
                                const merge = getRowMergeFor(idx);
                                if (merge && merge.startRow !== idx) continue;
                                const endRow = merge ? merge.endRow : idx;
                                const headerWidth = getSpanSize(rowSizes, idx, endRow);
                                const isSelected = merge
                                    ? Array.from({ length: endRow - idx + 1 }, (_item, offset) => idx + offset).some(isVerticalRowHeaderCellSelected) || isGanttRowSelected(idx)
                                    : isVerticalRowHeaderCellSelected(idx) || isGanttRowSelected(idx);
                                const rowSty = ganttRowStyles[node.id] ?? {};
                                const rowHeaderSty = ganttRowHeaderCellStyles[node.id] ?? {};
                                const rowHeaderBorder = getStyleBorder(rowHeaderSty);
                                const rowBorder = getStyleBorder(rowSty);
                                const headerBorder = rowHeaderBorder ?? rowBorder;
                                const headerHasBorder = !!rowHeaderBorder || rowHeaderSty.borderWidth != null || !!rowHeaderSty.borderStyle || !!rowBorder || rowSty.borderWidth != null || !!rowSty.borderStyle;
                                renderedHeaders.push(
                                    <div
                                        key={node.id}
                                        className={`gp-gantt-task-header ${idx === 0 ? 'is-root' : ''}${isSelected ? ' is-selected' : ''}${isGanttRowSelected(idx) ? ' is-row-selected' : ''}${merge ? ' is-merged' : ''}`}
                                        data-gantt-row-index={idx}
                                        style={{
                                            width: headerWidth,
                                            height: topHeaderHeight,
                                            background: getStyleFill(rowHeaderSty) || getStyleFill(rowSty),
                                            borderTopWidth: headerHasBorder ? rowHeaderSty.borderWidth ?? rowSty.borderWidth ?? 1 : undefined,
                                            borderTopColor: headerHasBorder ? headerBorder ?? 'var(--ink)' : undefined,
                                            borderTopStyle: headerHasBorder ? rowHeaderSty.borderStyle ?? rowSty.borderStyle ?? 'solid' : undefined,
                                            borderRightWidth: headerHasBorder ? rowHeaderSty.borderWidth ?? rowSty.borderWidth ?? 1 : undefined,
                                            borderRightColor: headerHasBorder ? headerBorder ?? 'var(--ink)' : undefined,
                                            borderRightStyle: headerHasBorder ? rowHeaderSty.borderStyle ?? rowSty.borderStyle ?? 'solid' : undefined,
                                            borderBottomWidth: headerHasBorder ? rowHeaderSty.borderWidth ?? rowSty.borderWidth ?? 1 : undefined,
                                            borderBottomColor: headerHasBorder ? headerBorder ?? 'var(--ink)' : undefined,
                                            borderBottomStyle: headerHasBorder ? rowHeaderSty.borderStyle ?? rowSty.borderStyle ?? 'solid' : undefined,
                                            borderLeftWidth: headerHasBorder ? rowHeaderSty.borderWidth ?? rowSty.borderWidth ?? 1 : undefined,
                                            borderLeftColor: headerHasBorder ? headerBorder ?? 'var(--ink)' : undefined,
                                            borderLeftStyle: headerHasBorder ? rowHeaderSty.borderStyle ?? rowSty.borderStyle ?? 'solid' : undefined,
                                            color: rowHeaderSty.textColor ?? rowSty.textColor,
                                            fontSize: rowHeaderSty.fontSize ?? rowSty.fontSize,
                                            fontWeight: rowHeaderSty.fontWeight ?? rowSty.fontWeight,
                                            fontStyle: rowHeaderSty.fontStyle ?? rowSty.fontStyle,
                                            textDecoration: rowHeaderSty.textDecoration ?? rowSty.textDecoration,
                                            textAlign: rowHeaderSty.textAlign ?? rowSty.textAlign
                                        }}
                                        onMouseDown={e => {
                                            e.stopPropagation();
                                            if (e.button !== 0) return;
                                            if ((e.target as HTMLElement).closest('.gp-gantt-name-edit, .gp-gantt-reorder-handle, .gp-gantt-resize-handle')) {
                                                setGanttRowCellSel(null);
                                                setGanttRowCellSelecting(false);
                                                return;
                                            }
                                            setGanttHeaderCellSel(null);
                                            setGanttHeaderCellSelecting(false);
                                            setGanttColSel(null);
                                            setGanttRowSel(null);
                                            setGanttRowCellSel({ anchorRow: idx, focusRow: idx });
                                            setGanttRowCellSelecting(true);
                                        }}
                                        onMouseEnter={() => {
                                            if (ganttRowCellSelecting) {
                                                setGanttRowCellSel(prev => prev ? { ...prev, focusRow: idx } : null);
                                            }
                                        }}
                                        onContextMenu={e => openGanttRowMenu(e, idx)}
                                    >
                                        <div
                                            className="gp-gantt-name-edit"
                                            contentEditable
                                            suppressContentEditableWarning
                                            data-node-id={node.id}
                                            data-placeholder="任务名称；可多行"
                                            style={{
                                                color: rowHeaderSty.textColor ?? rowSty.textColor,
                                                opacity: ((rowHeaderSty.textOpacity ?? rowSty.textOpacity) ?? 100) / 100,
                                                fontSize: rowHeaderSty.fontSize ?? rowSty.fontSize,
                                                fontWeight: rowHeaderSty.fontWeight ?? rowSty.fontWeight,
                                                fontStyle: rowHeaderSty.fontStyle ?? rowSty.fontStyle,
                                                textDecoration: rowHeaderSty.textDecoration ?? rowSty.textDecoration,
                                                textAlign: rowHeaderSty.textAlign ?? rowSty.textAlign
                                            }}
                                            onBlur={e => updateNode(node.id, e.currentTarget.textContent || '')}
                                        >{node.content}</div>
                                        {renderGanttReorderHandle('row', idx)}
                                        {renderGanttResizeHandle('row', 'is-col', endRow)}
                                        {renderGanttResizeHandle('label', 'is-row')}
                                    </div>
                                );
                            }
                            return renderedHeaders;
                        })()}
                    </div>
                    <div className="gp-gantt-v-body">
                        <div className="gp-gantt-stage-col" style={{ width: stageLabelWidth, minWidth: stageLabelWidth, height: gridHeight }}>
                            {columns.map((_col, idx) => (
                                <div
                                    key={`stage-row-overlay-${idx}`}
                                    className={`gp-gantt-stage-row-overlay ${isGanttColSelected(idx) ? 'is-col-selected' : ''}`}
                                    style={{ top: getOffset(colSizes, idx), height: colSizes[idx], width: stageLabelWidth }}
                                    onMouseDown={e => {
                                        if ((e.target as HTMLElement).closest('.gp-gantt-reorder-handle')) return;
                                        setGanttHeaderCellSel(null);
                                        setGanttHeaderCellSelecting(false);
                                        setGanttColSel(idx);
                                        setGanttRowSel(null);
                                    }}
                                    onContextMenu={e => openGanttHeaderMenu(e, 0, idx, true)}
                                >
                                    {renderGanttReorderHandle('col', idx)}
                                </div>
                            ))}
                            {headerRows.map((headerRow, rowIndex) => {
                                const headerRowSty = ganttHeaderRowStyles[rowIndex.toString()] ?? {};
                                const headerRowBorder = getStyleBorder(headerRowSty);
                                const headerRowBg = getStyleFill(headerRowSty);
                                return (
                                <div key={rowIndex} data-gantt-header-row-index={rowIndex} className={`gp-gantt-stage-header-column ${ganttHeaderRowSel === rowIndex ? 'is-row-selected' : ''}`} style={{ width: headerRowHeights[rowIndex], minWidth: headerRowHeights[rowIndex], height: gridHeight, background: headerRowBg, borderRightWidth: headerRowSty.borderWidth ?? (headerRowBorder ? 1 : undefined), borderRightColor: headerRowBorder, borderRightStyle: headerRowSty.borderStyle }}>
                                    {renderGanttResizeHandle('header', 'is-col', rowIndex)}
                                    {columns.map((col, idx) => {
                                        if (isMergedAway(rowIndex, idx)) return null;
                                        const merge = getMergeInfo(rowIndex, idx);
                                        const cellEndCol = merge ? merge.endCol : idx;
                                        const cellHeight = getSpanSize(colSizes, idx, cellEndCol);
                                        const cellKey = headerCellStyleKey(rowIndex, idx);
                                        const colSty = ganttColStyles[idx.toString()] ?? {};
                                        const cellSty = { ...(ganttHeaderCellStyles[cellKey] ?? {}) };
                                        if (isVertical && rowIndex === 0) {
                                            const horizontalCellSty = ganttHeaderCellStyles[headerCellStyleKey(0, idx)] ?? {};
                                            Object.assign(cellSty, { ...horizontalCellSty, ...cellSty });
                                        }
                                        const cellBorder = getStyleBorder(cellSty);
                                        const colBorder = getStyleBorder(colSty);
                                        const cellHasBorder = !!cellBorder || cellSty.borderWidth != null || !!cellSty.borderStyle;
                                        const stageBorder = cellBorder ?? headerRowBorder ?? colBorder;
                                        const stageHasBorder = cellHasBorder || !!headerRowBorder || headerRowSty.borderWidth != null || !!headerRowSty.borderStyle || !!colBorder || colSty.borderWidth != null || !!colSty.borderStyle;
                                        return (
                                            <div
                                                key={idx}
                                                className={`gp-gantt-stage-header-cell ${isHeaderCellSelected(rowIndex, idx) ? 'is-selected' : ''}${merge ? ' is-merged' : ''}${isGanttColSelected(idx) ? ' is-col-selected' : ''}`}
                                                data-gantt-header-row={rowIndex}
                                                data-gantt-header-col={idx}
                                                style={{
                                                    width: headerRowHeights[rowIndex],
                                                    minWidth: headerRowHeights[rowIndex],
                                                    height: cellHeight,
                                                    background: getStyleFill(cellSty) || headerRowBg || getStyleFill(colSty),
                                                    borderTopWidth: stageHasBorder ? cellSty.borderWidth ?? headerRowSty.borderWidth ?? 1 : undefined,
                                                    borderTopColor: stageHasBorder ? stageBorder ?? 'var(--ink)' : undefined,
                                                    borderTopStyle: stageHasBorder ? cellSty.borderStyle ?? headerRowSty.borderStyle ?? 'solid' : undefined,
                                                    borderRightWidth: stageHasBorder ? cellSty.borderWidth ?? headerRowSty.borderWidth ?? 1 : colSty.borderWidth ?? (colBorder ? 1 : undefined),
                                                    borderRightColor: stageHasBorder ? stageBorder ?? 'var(--ink)' : colBorder,
                                                    borderRightStyle: stageHasBorder ? cellSty.borderStyle ?? headerRowSty.borderStyle ?? 'solid' : colSty.borderStyle,
                                                    borderBottomWidth: stageHasBorder ? cellSty.borderWidth ?? headerRowSty.borderWidth ?? 1 : undefined,
                                                    borderBottomColor: stageHasBorder ? stageBorder ?? 'var(--ink)' : undefined,
                                                    borderBottomStyle: stageHasBorder ? cellSty.borderStyle ?? headerRowSty.borderStyle ?? 'solid' : undefined,
                                                    borderLeftWidth: stageHasBorder ? cellSty.borderWidth ?? headerRowSty.borderWidth ?? 1 : undefined,
                                                    borderLeftColor: stageHasBorder ? stageBorder ?? 'var(--ink)' : undefined,
                                                    borderLeftStyle: stageHasBorder ? cellSty.borderStyle ?? headerRowSty.borderStyle ?? 'solid' : undefined,
                                                    color: cellSty.textColor ?? colSty.textColor ?? headerRowSty.textColor,
                                                    fontSize: cellSty.fontSize ?? colSty.fontSize ?? headerRowSty.fontSize,
                                                    fontWeight: cellSty.fontWeight ?? colSty.fontWeight ?? headerRowSty.fontWeight,
                                                    fontStyle: cellSty.fontStyle ?? colSty.fontStyle ?? headerRowSty.fontStyle,
                                                    textDecoration: cellSty.textDecoration ?? colSty.textDecoration ?? headerRowSty.textDecoration,
                                                    textAlign: cellSty.textAlign ?? colSty.textAlign ?? headerRowSty.textAlign
                                                }}
                                                onMouseDown={e => {
                                                    e.stopPropagation();
                                                    if (e.button !== 0) return;
                                                    if ((e.target as HTMLElement).closest('.gp-gantt-reorder-handle, .gp-gantt-resize-handle, .gp-gantt-line-add-btn')) return;
                                                    if ((e.target as HTMLElement).closest('.gp-gantt-col-edit')) return;
                                                    setGanttColSel(null);
                                                    setGanttRowSel(null);
                                                    setGanttHeaderCellSel({ rowIndex, anchorCol: idx, focusCol: idx });
                                                    setGanttHeaderCellSelecting(true);
                                                }}
                                                onMouseEnter={() => {
                                                    if (rowIndex === 0) setGanttVerticalRowHandleHover(idx);
                                                    if (idx === 0) setGanttVerticalHeaderRowHandleHover(rowIndex);
                                                    if (ganttHeaderCellSelecting && ganttHeaderCellSel?.rowIndex === rowIndex) {
                                                        setGanttHeaderCellSel(prev => prev ? { ...prev, focusCol: idx } : null);
                                                    }
                                                }}
                                                onMouseLeave={() => {
                                                    if (rowIndex === 0) setGanttVerticalRowHandleHover(prev => prev === idx ? null : prev);
                                                    if (idx === 0) setGanttVerticalHeaderRowHandleHover(prev => prev === rowIndex ? null : prev);
                                                }}
                                                onContextMenu={e => openGanttHeaderMenu(e, rowIndex, idx)}
                                            >
                                                <div
                                                    className="gp-gantt-col-edit"
                                                    contentEditable
                                                    suppressContentEditableWarning
                                                    data-placeholder={rowIndex === 0 ? '列名' : '细分'}
                                                    style={{ color: cellSty.textColor ?? colSty.textColor ?? headerRowSty.textColor, opacity: ((cellSty.textOpacity ?? colSty.textOpacity ?? headerRowSty.textOpacity) ?? 100) / 100, fontSize: cellSty.fontSize ?? colSty.fontSize ?? headerRowSty.fontSize, fontWeight: cellSty.fontWeight ?? colSty.fontWeight ?? headerRowSty.fontWeight, fontStyle: cellSty.fontStyle ?? colSty.fontStyle ?? headerRowSty.fontStyle, textDecoration: cellSty.textDecoration ?? colSty.textDecoration ?? headerRowSty.textDecoration, textAlign: cellSty.textAlign ?? colSty.textAlign ?? headerRowSty.textAlign }}
                                                    onMouseDown={e => { e.stopPropagation(); }}
                                                    onFocus={() => { setGanttHeaderCellSel(null); setGanttColSel(null); }}
                                                    onBlur={e => updateGanttHeaderCell(rowIndex, idx, e.currentTarget.textContent || '')}
                                                >{headerRow[idx] || (rowIndex === 0 ? col : '')}</div>
                                                {rowIndex === 0 && renderGanttResizeHandle('col', 'is-row', cellEndCol)}
                                            </div>
                                        );
                                    })}
                                </div>
                                );
                            })}
                        </div>
                        <div className="gp-gantt-v-grid" style={{ width: gridWidth, height: gridHeight }}>
                            {rows.map((node, taskIdx) => {
                                const bars = effectiveBars(node);
                                const coveredCols = getGanttCoveredCols(bars);
                                const rowSty = ganttRowStyles[node.id] ?? {};
                                const rowBg = getStyleFill(rowSty);
                                const barFill = resolveGanttBarFill(node);
                                const barBorder = node.style?.borderColor && node.style.borderColor !== 'transparent'
                                    ? hexToRgba(node.style.borderColor, node.style.borderOpacity ?? 100)
                                    : 'transparent';
                                const barTextColor = node.style?.textColor || (isDark ? '#000000' : '#ffffff');
                                const rowBorder = getStyleBorder(rowSty);
                                return (
                                    <div key={node.id} data-gantt-task-id={node.id} data-node-id={node.id} data-gantt-row-index={taskIdx} className={`gp-gantt-v-task-track ${isGanttRowSelected(taskIdx) ? 'is-row-selected' : ''}`} style={{ left: getOffset(rowSizes, taskIdx), width: rowSizes[taskIdx], height: gridHeight, top: bodyOffset, borderRightWidth: rowSty.borderWidth ?? (rowBorder ? 1 : undefined), borderRightColor: rowBorder, borderRightStyle: rowSty.borderStyle }}>
                                        {columns.map((_col, stageIdx) => {
                                            const cellHasBar = coveredCols.has(stageIdx);
                                            const colSty = ganttColStyles[stageIdx.toString()] ?? {};
                                            const colBorder = getStyleBorder(colSty);
                                            const colBg = getStyleFill(colSty);
                                            return (
                                                <div key={stageIdx} className={`gp-gantt-v-cell ${isGanttColSelected(stageIdx) ? 'is-col-selected' : ''}`} style={{ height: colSizes[stageIdx], background: rowBg || colBg, borderBottomWidth: rowSty.borderWidth ?? colSty.borderWidth ?? (colBorder ? 1 : undefined), borderBottomColor: colBorder, borderBottomStyle: colSty.borderStyle }} onDoubleClick={() => { if (!cellHasBar) addGanttBar(node.id, stageIdx); }}>
                                                    {renderGanttResizeHandle('row', 'is-col', taskIdx)}
                                                    {renderGanttResizeHandle('col', 'is-row', stageIdx)}
                                                    {!cellHasBar && (
                                                        <div
                                                            className="gp-gantt-add-placeholder is-vertical"
                                                            style={{ width: Math.max(32, rowSizes[taskIdx] - 16) }}
                                                            onClick={e => { e.stopPropagation(); addGanttBar(node.id, stageIdx); }}
                                                        >
                                                            添加节点
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                        {bars.map(bar => {
                                            const normalizedStart = Math.max(0, Math.min(bar.start, bar.end, columns.length - 1));
                                            const normalizedEnd = Math.max(0, Math.min(Math.max(bar.start, bar.end), columns.length - 1));
                                            const barKey = makeGanttBarKey(node.id, bar.id);
                                            const barStyle = { ...(node.style || {}), ...(bar.style || {}) };
                                            const currentBarFill = barStyle.backgroundColor ? resolveFillColor(barStyle.backgroundColor, barStyle.bgOpacity ?? 100, !!isDark) : barFill;
                                            const currentBarBorder = barStyle.borderColor && barStyle.borderColor !== 'transparent' ? hexToRgba(barStyle.borderColor, barStyle.borderOpacity ?? 100) : barBorder;
                                            const currentBarTextColor = barStyle.textColor || barTextColor;
                                            return (
                                                <div
                                                    key={bar.id}
                                                    data-gantt-bar-key={barKey}
                                                    className={`gp-gantt-bar ${draggingGanttBarKey === barKey ? 'is-dragging' : ''} ${ganttOverlayBarKey === barKey ? 'is-overlay-open' : ''} ${selectedGanttBar?.nodeId === node.id && selectedGanttBar?.barId === bar.id ? 'is-selected' : ''}`}
                                                    style={{ top: getOffset(colSizes, normalizedStart) + 8, height: getSpanSize(colSizes, normalizedStart, normalizedEnd) - 16, background: currentBarFill, borderColor: currentBarBorder, color: currentBarTextColor, borderWidth: barStyle.borderWidth ?? 1.5, borderStyle: barStyle.borderStyle || 'solid' }}
                                                    onPointerDown={e => startGanttBarDrag(e, node, bar, 'move')}
                                                    onClick={e => { e.stopPropagation(); setSelectedGanttBar({ nodeId: node.id, barId: bar.id }); }}
                                                    title="拖动移动；拖上下边缘调整长度；点击查看关联任务"
                                                >
                                                    <div className="gp-gantt-bar-handle is-start" onPointerDown={e => startGanttBarDrag(e, node, bar, 'start')} />
                                                {bar.attachment && (
                                                    <div className="node-attachment-indicator" onClick={e => openGanttBarAttachment(bar.attachment!, e)} title={bar.attachment.description || bar.attachment.path} style={{ position: 'absolute', top: '-8px', left: '-8px', background: '#fff', border: '1px solid #ccc', borderRadius: '50%', width: 20, height: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, cursor: 'pointer', zIndex: 5, boxShadow: '0 2px 5px rgba(0,0,0,0.1)' }}>
                                                        {bar.attachment.type === 'file' ? '📂' : '🔗'}
                                                    </div>
                                                )}
                                                {renderGanttBarText(node, bar)}
                                                <div className="gp-gantt-bar-handle is-end" onPointerDown={e => startGanttBarDrag(e, node, bar, 'end')} />
                                                {renderGanttBarActions(node, bar)}
                                                {selectedGanttBar?.nodeId === node.id && selectedGanttBar?.barId === bar.id && (() => {
                                                    const ns = nodeStatsMap[`${plan.id}:${node.id}:${bar.id}`];
                                                    return ns ? renderGanttLinkedTaskPopover(ns, makeGanttBarKey(node.id, bar.id)) : null;
                                                })()}
                                            </div>
                                        );
                                        })}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            );
        }

        return (
            <div ref={ganttContainerRef} className="gp-gantt-container" onMouseDown={e => { e.stopPropagation(); setGanttRowCtxMenu(null); setGanttHeaderCtxMenu(null); setGanttHeaderRowCtxMenu(null); setGanttHeaderCellSel(null); setGanttColSel(null); setGanttRowSel(null); setGanttRowCellSel(null); setSelectedGanttBar(null); }} onMouseUp={() => { setGanttHeaderCellSelecting(false); setGanttRowCellSelecting(false); }} onClick={e => { e.stopPropagation(); setSelectedGanttBar(null); }}>
                {renderGanttCornerContextMenu()}
                {renderGanttHeaderContextMenu()}
                {renderGanttHeaderRowContextMenu()}
                {renderGanttRowContextMenu()}
                {renderGanttLineStyleToolbar()}
                {renderGanttResizeGuide()}
                {renderGanttReorderDropIndicator()}
                {renderGanttReorderPreview()}
                {(() => {
                    const rect = ganttContainerRef.current?.getBoundingClientRect();
                    if (!rect) return null;
                    return createPortal(
                        <button className="gp-gantt-divider-add-btn" style={{ position: 'fixed', left: rect.left + labelWidth - 8, top: rect.top + headerHeight - 8, zIndex: 2147483647, display: ganttCtxMenuOpen ? 'none' : 'block' }} onMouseDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); addGanttHeaderRow(); }} title="新增阶段行">+</button>,
                        document.body
                    );
                })()}
                {columns.map((_col, idx) => (
                    <button
                        key={`col-add-${idx}`}
                        className="gp-gantt-divider-add-btn"
                        style={{ position: 'absolute', left: labelWidth + getOffset(colSizes, idx) + colSizes[idx] - 8, top: -7, zIndex: 2147483647, display: ganttCtxMenuOpen ? 'none' : undefined }}
                        onMouseDown={e => {
                            e.stopPropagation();
                            setGanttColSel(null);
                            setGanttRowSel(null);
                            setGanttRowCellSel(null);
                            setGanttRowCellSelecting(false);
                            setGanttHeaderCellSel({ rowIndex: 0, anchorCol: idx, focusCol: idx });
                            setGanttHeaderCellSelecting(false);
                        }}
                        onClick={e => { e.stopPropagation(); insertGanttColumnAfter(idx); }}
                        title="在右侧新增列"
                    >+</button>
                ))}
                <div className="gp-gantt-drag-corner" onPointerDown={startGanttCanvasDrag} title="拖拽移动甘特图" />
                <div className="gp-gantt-left-border-line" style={{ left: labelWidth, top: 0, height: '100%' }} />
                <div className="gp-gantt-header-bottom-line" style={{ top: headerHeight - 1, width: '100%' }} />
                <div className="gp-gantt-left" style={{ width: labelWidth, minWidth: labelWidth }}>
                    <div className="gp-gantt-header gp-gantt-name-header" style={{ width: labelWidth, height: headerHeight, ...cornerCellStyle }} onContextMenu={openGanttCornerMenu}>
                        <div
                            className="gp-gantt-corner-edit"
                            contentEditable
                            suppressContentEditableWarning
                            data-placeholder={isVertical ? '阶段' : '任务排期'}
                            style={cornerTextStyle}
                            onMouseDown={e => { e.stopPropagation(); }}
                            onBlur={e => updateGanttRootFields({ ganttCornerText: e.currentTarget.textContent || undefined })}
                        >{getCornerText()}</div>
                        {headerRows.map((_row, rowIndex) => (
                            <div
                                key={`header-row-handle-${rowIndex}`}
                                className="gp-gantt-reorder-handle is-header-row"
                                style={{ top: getOffset(headerRowHeights, rowIndex) + headerRowHeights[rowIndex] / 2, opacity: ganttHeaderRowHandleHover === rowIndex ? 0.62 : undefined }}
                                onPointerEnter={() => setGanttHeaderRowHandleHover(rowIndex)}
                                onPointerLeave={() => setGanttHeaderRowHandleHover(null)}
                                onPointerDown={e => startGanttHeaderRowReorder(e, rowIndex)}
                                onContextMenu={e => openGanttHeaderRowMenu(e, rowIndex)}
                                title="拖拽排序阶段行"
                            />
                        ))}
                        {renderGanttResizeHandle('label', 'is-col')}{renderGanttResizeHandle('header', 'is-row')}
                    </div>
                    {(() => {
                        const renderedRows: JSX.Element[] = [];
                        for (let idx = 0; idx < rows.length; idx += 1) {
                            const node = rows[idx];
                            const rowSty = ganttRowStyles[node.id] ?? {};
                            const rowHeaderSty = ganttRowHeaderCellStyles[node.id] ?? {};
                            const rowHeaderBorder = getStyleBorder(rowHeaderSty);
                            const rowHeaderHasBorder = !!rowHeaderBorder || rowHeaderSty.borderWidth != null || !!rowHeaderSty.borderStyle;
                            const rowBorder = getStyleBorder(rowSty);
                            const merge = getRowMergeFor(idx);
                            if (merge && merge.startRow !== idx) continue;
                            const endRow = merge ? merge.endRow : idx;
                            const rowHeight = getSpanSize(rowSizes, idx, endRow);
                            const isSelected = merge
                                ? Array.from({ length: endRow - idx + 1 }, (_item, offset) => idx + offset).some(isRowCellSelected) || isGanttRowSelected(idx)
                                : isRowCellSelected(idx) || isGanttRowSelected(idx);
                            renderedRows.push(
                                <div
                                    key={node.id}
                                    className={`gp-gantt-left-row ${idx === 0 ? 'is-root' : ''}${isSelected ? ' is-selected' : ''}${merge ? ' is-merged' : ''}`}
                                    data-gantt-row-index={idx}
                                    style={{
                                        height: rowHeight,
                                        background: getStyleFill(rowHeaderSty) || getStyleFill(rowSty),
                                        borderTopWidth: rowHeaderHasBorder ? rowHeaderSty.borderWidth ?? 1 : undefined,
                                        borderTopColor: rowHeaderHasBorder ? rowHeaderBorder ?? 'var(--ink)' : undefined,
                                        borderTopStyle: rowHeaderHasBorder ? rowHeaderSty.borderStyle ?? 'solid' : undefined,
                                        borderRightWidth: rowHeaderHasBorder ? rowHeaderSty.borderWidth ?? 1 : undefined,
                                        borderRightColor: rowHeaderHasBorder ? rowHeaderBorder ?? 'var(--ink)' : undefined,
                                        borderRightStyle: rowHeaderHasBorder ? rowHeaderSty.borderStyle ?? 'solid' : undefined,
                                        borderBottomWidth: rowHeaderHasBorder ? rowHeaderSty.borderWidth ?? 1 : rowSty.borderWidth ?? (rowBorder ? 1 : undefined),
                                        borderBottomColor: rowHeaderHasBorder ? rowHeaderBorder ?? 'var(--ink)' : rowBorder,
                                        borderBottomStyle: rowHeaderHasBorder ? rowHeaderSty.borderStyle ?? 'solid' : rowSty.borderStyle,
                                        borderLeftWidth: rowHeaderHasBorder ? rowHeaderSty.borderWidth ?? 1 : undefined,
                                        borderLeftColor: rowHeaderHasBorder ? rowHeaderBorder ?? 'var(--ink)' : undefined,
                                        borderLeftStyle: rowHeaderHasBorder ? rowHeaderSty.borderStyle ?? 'solid' : undefined
                                    }}
                                    onContextMenu={e => openGanttRowMenu(e, idx)}
                                    onMouseDown={e => {
                                        e.stopPropagation();
                                        if (e.button !== 0) return;
                                        if ((e.target as HTMLElement).closest('.gp-gantt-name-edit, .gp-gantt-reorder-handle, .gp-gantt-resize-handle, .gp-gantt-divider-add-btn')) {
                                            setGanttRowCellSel(null);
                                            setGanttRowCellSelecting(false);
                                            return;
                                        }
                                        setGanttHeaderCellSel(null);
                                        setGanttHeaderCellSelecting(false);
                                        setGanttColSel(null);
                                        setGanttRowSel(null);
                                        setGanttRowCellSel({ anchorRow: idx, focusRow: idx });
                                        setGanttRowCellSelecting(true);
                                    }}
                                    onMouseEnter={() => {
                                        if (ganttRowCellSelecting) {
                                            setGanttRowCellSel(prev => prev ? { ...prev, focusRow: idx } : null);
                                        }
                                    }}
                                >
                                    <div className="gp-gantt-row-name" style={{ paddingLeft: 8, background: getStyleFill(rowHeaderSty) || getStyleFill(rowSty) }}>
                                        <div
                                            className="gp-gantt-name-edit"
                                            contentEditable
                                            suppressContentEditableWarning
                                            data-node-id={node.id}
                                            data-placeholder="任务名称；可多行"
                                            style={{ color: rowHeaderSty.textColor ?? rowSty.textColor, opacity: ((rowHeaderSty.textOpacity ?? rowSty.textOpacity) ?? 100) / 100, fontSize: rowHeaderSty.fontSize ?? rowSty.fontSize, fontWeight: rowHeaderSty.fontWeight ?? rowSty.fontWeight, fontStyle: rowHeaderSty.fontStyle ?? rowSty.fontStyle, textDecoration: rowHeaderSty.textDecoration ?? rowSty.textDecoration, textAlign: rowHeaderSty.textAlign ?? rowSty.textAlign }}
                                            onBlur={e => updateNode(node.id, e.currentTarget.textContent || '')}
                                        >{node.content}</div>
                                            {renderGanttReorderHandle('row', idx)}
                                            {renderGanttResizeHandle('label', 'is-col')}
                                            {renderGanttResizeHandle('row', 'is-row', idx)}
                                    </div>
                                </div>
                            );
                        }
                        return renderedRows;
                    })()}
                </div>
                {(() => {
                    const container = ganttContainerRef.current;
                    if (!container) return null;
                    return rows.map((node, idx) => {
                        const rowEl = container.querySelector(`[data-gantt-row-index="${idx}"]`) as HTMLElement | null;
                        if (!rowEl) return null;
                        const rect = rowEl.getBoundingClientRect();
                        return createPortal(
                            <button
                                key={`row-add-${node.id}`}
                                className="gp-gantt-divider-add-btn gp-gantt-add-row-divider"
                                style={{ position: 'fixed', left: rect.left - 8, top: rect.bottom - 8, zIndex: 2147483647, display: ganttCtxMenuOpen ? 'none' : 'block' }}
                                onMouseDown={e => e.stopPropagation()}
                                onClick={e => { e.stopPropagation(); addGanttRowAfter(node.id); }}
                                title="在下方新增行"
                            >+</button>,
                            document.body
                        );
                    });
                })()}
                <div className="gp-gantt-right">
                    <div className="gp-gantt-timeline" style={{ width: totalWidth }}>
                        <div className="gp-gantt-header-row gp-gantt-header-stack" style={{ height: headerHeight }}>
                            <button className="gp-gantt-line-add-btn gp-gantt-add-col-line" style={{ display: ganttCtxMenuOpen ? 'none' : undefined }} onMouseDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); insertGanttColumnAfter(columns.length - 1); }} title="新增列">+</button>
                            {headerRows.map((headerRow, rowIndex) => {
                                const headerRowSty = ganttHeaderRowStyles[rowIndex.toString()] ?? {};
                                const headerRowBorder = getStyleBorder(headerRowSty);
                                const headerRowBg = getStyleFill(headerRowSty);
                                return (
                                <div key={rowIndex} className={`gp-gantt-header-subrow ${ganttHeaderRowSel === rowIndex ? 'is-row-selected' : ''}`} style={{ height: headerRowHeights[rowIndex], background: headerRowBg, borderBottomWidth: headerRowSty.borderWidth ?? (headerRowBorder ? 1 : undefined), borderBottomColor: headerRowBorder, borderBottomStyle: headerRowSty.borderStyle }} onContextMenu={e => openGanttHeaderRowMenu(e, rowIndex)}>
                                    {columns.map((_col, idx) => {
                                        if (isMergedAway(rowIndex, idx)) return null;
                                        const merge = getMergeInfo(rowIndex, idx);
                                        const cellEndCol = merge ? merge.endCol : idx;
                                        const cellWidth = getSpanSize(colSizes, idx, cellEndCol);
                                        const colSty = ganttColStyles[idx.toString()] ?? {};
                                        const cellSty = ganttHeaderCellStyles[headerCellStyleKey(rowIndex, idx)] ?? {};
                                        const cellBorder = getStyleBorder(cellSty);
                                        const cellHasBorder = !!cellBorder || cellSty.borderWidth != null || !!cellSty.borderStyle;
                                        const colBorder = getStyleBorder(colSty);
                                        return (
                                            <div
                                                key={idx}
                                                className={`gp-gantt-col-header ${merge ? 'is-merged' : ''}${isHeaderCellSelected(rowIndex, idx) ? ' is-selected' : ''}${isGanttColSelected(idx) ? ' is-col-selected' : ''}`}
                                                data-gantt-header-row={rowIndex}
                                                data-gantt-header-col={idx}
                                                style={{
                                                    width: cellWidth,
                                                    height: headerRowHeights[rowIndex],
                                                    background: getStyleFill(cellSty) || getStyleFill(colSty) || headerRowBg,
                                                    borderTopWidth: cellHasBorder ? cellSty.borderWidth ?? 1 : undefined,
                                                    borderTopColor: cellHasBorder ? cellBorder ?? 'var(--ink)' : undefined,
                                                    borderTopStyle: cellHasBorder ? cellSty.borderStyle ?? 'solid' : undefined,
                                                    borderRightWidth: cellHasBorder ? cellSty.borderWidth ?? 1 : colSty.borderWidth ?? (colBorder ? 1 : undefined),
                                                    borderRightColor: cellHasBorder ? cellBorder ?? 'var(--ink)' : colBorder,
                                                    borderRightStyle: cellHasBorder ? cellSty.borderStyle ?? 'solid' : colSty.borderStyle,
                                                    borderBottomWidth: cellHasBorder ? cellSty.borderWidth ?? 1 : headerRowSty.borderWidth ?? (headerRowBorder ? 1 : undefined),
                                                    borderBottomColor: cellHasBorder ? cellBorder ?? 'var(--ink)' : headerRowBorder,
                                                    borderBottomStyle: cellHasBorder ? cellSty.borderStyle ?? 'solid' : headerRowSty.borderStyle,
                                                    borderLeftWidth: cellHasBorder ? cellSty.borderWidth ?? 1 : undefined,
                                                    borderLeftColor: cellHasBorder ? cellBorder ?? 'var(--ink)' : undefined,
                                                    borderLeftStyle: cellHasBorder ? cellSty.borderStyle ?? 'solid' : undefined,
                                                    color: cellSty.textColor ?? headerRowSty.textColor,
                                                    fontSize: cellSty.fontSize ?? headerRowSty.fontSize,
                                                    fontWeight: cellSty.fontWeight ?? headerRowSty.fontWeight,
                                                    fontStyle: cellSty.fontStyle ?? headerRowSty.fontStyle,
                                                    textDecoration: cellSty.textDecoration ?? headerRowSty.textDecoration,
                                                    textAlign: cellSty.textAlign ?? headerRowSty.textAlign
                                                }}
                                                onMouseDown={e => {
                                                    e.stopPropagation();
                                                    if (e.button !== 0) return;
                                                    if ((e.target as HTMLElement).closest('.gp-gantt-col-edit')) return;
                                                    if ((e.target as HTMLElement).closest('.gp-gantt-reorder-handle, .gp-gantt-resize-handle')) {
                                                        setGanttHeaderCellSel(null);
                                                        setGanttHeaderCellSelecting(false);
                                                        setGanttColSel(idx);
                                                        return;
                                                    }
                                                    setGanttColSel(null);
                                                    setGanttHeaderCellSel({ rowIndex, anchorCol: idx, focusCol: idx });
                                                    setGanttHeaderCellSelecting(true);
                                                }}
                                                onMouseEnter={() => {
                                                    if (idx === 0) setGanttHeaderRowHandleHover(rowIndex);
                                                    if (ganttHeaderCellSelecting && ganttHeaderCellSel?.rowIndex === rowIndex) {
                                                        setGanttHeaderCellSel(prev => prev ? { ...prev, focusCol: idx } : null);
                                                    }
                                                }}
                                                onMouseLeave={() => { if (idx === 0) setGanttHeaderRowHandleHover(prev => prev === rowIndex ? null : prev); }}
                                                onContextMenu={e => openGanttHeaderMenu(e, rowIndex, idx)}
                                            >
                                                <div
                                                    className="gp-gantt-col-edit"
                                                    contentEditable
                                                    suppressContentEditableWarning
                                                    data-placeholder={rowIndex === 0 ? '列名' : '细分'}
                                                    style={{ color: cellSty.textColor ?? headerRowSty.textColor, opacity: ((cellSty.textOpacity ?? headerRowSty.textOpacity) ?? 100) / 100, fontSize: cellSty.fontSize ?? headerRowSty.fontSize, fontWeight: cellSty.fontWeight ?? headerRowSty.fontWeight, fontStyle: cellSty.fontStyle ?? headerRowSty.fontStyle, textDecoration: cellSty.textDecoration ?? headerRowSty.textDecoration, textAlign: cellSty.textAlign ?? headerRowSty.textAlign }}
                                                    onMouseDown={e => { e.stopPropagation(); }}
                                                    onFocus={() => { setGanttHeaderCellSel(null); setGanttColSel(null); }}
                                                    onBlur={e => updateGanttHeaderCell(rowIndex, idx, e.currentTarget.textContent || '')}
                                                >{headerRow[idx] || ''}</div>
                                                {rowIndex === 0 && renderGanttReorderHandle('col', idx)}
                                                {renderGanttResizeHandle('col', 'is-col', cellEndCol)}
                                                {renderGanttResizeHandle('header', 'is-row', rowIndex)}
                                            </div>
                                        );
                                    })}
                                </div>
                                );
                            })}
                        </div>
                        {rows.map((node, rowIdx) => {
                            const bars = effectiveBars(node);
                            const coveredCols = getGanttCoveredCols(bars);
                            const rowSty = ganttRowStyles[node.id] ?? {};
                            const rowBorder = getStyleBorder(rowSty);
                            const barFill = resolveGanttBarFill(node);
                            const barBorder = node.style?.borderColor && node.style.borderColor !== 'transparent'
                                ? hexToRgba(node.style.borderColor, node.style.borderOpacity ?? 100)
                                : 'transparent';
                            const barTextColor = node.style?.textColor || (isDark ? '#000000' : '#ffffff');
                            const barInsetY = rowSizes[rowIdx] <= 32 ? 4 : 8;
                            const barHeight = Math.max(16, rowSizes[rowIdx] - barInsetY * 2);
                            return (
                                <div key={node.id} className={`gp-gantt-row ${isGanttRowSelected(rowIdx) ? 'is-row-selected' : ''}`} style={{ width: totalWidth, height: rowSizes[rowIdx], borderBottomWidth: rowBorder ? 0 : undefined }}>
                                    {columns.map((_col, colIdx) => {
                                        const cellHasBar = coveredCols.has(colIdx);
                                        const colSty = ganttColStyles[colIdx.toString()] ?? {};
                                        const rowBg = getStyleFill(rowSty);
                                        const colBg = getStyleFill(colSty);
                                        const colBorder = getStyleBorder(colSty);
                                        return (
                                            <div key={colIdx} className={`gp-gantt-cell ${isGanttColSelected(colIdx) ? 'is-col-selected' : ''}`} style={{ width: colSizes[colIdx], background: rowBg || colBg, borderRightWidth: colSty.borderWidth ?? (colBorder ? 1 : undefined), borderRightColor: colBorder, borderRightStyle: colSty.borderStyle, borderBottomWidth: rowSty.borderWidth ?? (rowBorder ? 1 : undefined), borderBottomColor: rowBorder, borderBottomStyle: rowSty.borderStyle }} onDoubleClick={() => { if (!cellHasBar) addGanttBar(node.id, colIdx); }}>
                                                {renderGanttResizeHandle('col', 'is-col', colIdx)}
                                                {renderGanttResizeHandle('row', 'is-row', rowIdx)}
                                                {!cellHasBar && (
                                                    <div
                                                        className="gp-gantt-add-placeholder"
                                                        style={{ height: barHeight }}
                                                        onClick={e => { e.stopPropagation(); addGanttBar(node.id, colIdx); }}
                                                    >
                                                        添加节点
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                    {bars.map(bar => {
                                        const normalizedStart = Math.max(0, Math.min(bar.start, bar.end, columns.length - 1));
                                        const normalizedEnd = Math.max(0, Math.min(Math.max(bar.start, bar.end), columns.length - 1));
                                        const barKey = makeGanttBarKey(node.id, bar.id);
                                        const barStyle = { ...(node.style || {}), ...(bar.style || {}) };
                                        const currentBarFill = barStyle.backgroundColor ? resolveFillColor(barStyle.backgroundColor, barStyle.bgOpacity ?? 100, !!isDark) : barFill;
                                        const currentBarBorder = barStyle.borderColor && barStyle.borderColor !== 'transparent' ? hexToRgba(barStyle.borderColor, barStyle.borderOpacity ?? 100) : barBorder;
                                        const currentBarTextColor = barStyle.textColor || barTextColor;
                                        return (
                                            <div
                                                key={bar.id}
                                                data-gantt-bar-key={barKey}
                                                className={`gp-gantt-bar ${draggingGanttBarKey === barKey ? 'is-dragging' : ''} ${ganttOverlayBarKey === barKey ? 'is-overlay-open' : ''} ${selectedGanttBar?.nodeId === node.id && selectedGanttBar?.barId === bar.id ? 'is-selected' : ''}`}
                                                style={{ left: getOffset(colSizes, normalizedStart) + 8, width: getSpanSize(colSizes, normalizedStart, normalizedEnd) - 16, height: barHeight, background: currentBarFill, borderColor: currentBarBorder, color: currentBarTextColor, borderWidth: barStyle.borderWidth ?? 1.5, borderStyle: barStyle.borderStyle || 'solid' }}
                                                onPointerDown={e => startGanttBarDrag(e, node, bar, 'move')}
                                                onClick={e => { e.stopPropagation(); setSelectedGanttBar({ nodeId: node.id, barId: bar.id }); }}
                                                title="拖动移动；拖左右边缘调整长度；点击查看关联任务"
                                            >
                                                <div className="gp-gantt-bar-handle is-start" onPointerDown={e => startGanttBarDrag(e, node, bar, 'start')} />
                                                    {bar.attachment && (
                                                    <div className="node-attachment-indicator" onClick={e => openGanttBarAttachment(bar.attachment!, e)} title={bar.attachment.description || bar.attachment.path} style={{ position: 'absolute', top: '-8px', left: '-8px', background: '#fff', border: '1px solid #ccc', borderRadius: '50%', width: 20, height: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, cursor: 'pointer', zIndex: 5, boxShadow: '0 2px 5px rgba(0,0,0,0.1)' }}>
                                                        {bar.attachment.type === 'file' ? '📂' : '🔗'}
                                                    </div>
                                                )}
                                                {renderGanttBarText(node, bar)}
                                                    <div className="gp-gantt-bar-handle is-end" onPointerDown={e => startGanttBarDrag(e, node, bar, 'end')} />
                                                    {renderGanttBarActions(node, bar)}
                                                    {selectedGanttBar?.nodeId === node.id && selectedGanttBar?.barId === bar.id && (() => {
                                                        const ns = nodeStatsMap[`${plan.id}:${node.id}:${bar.id}`];
                                                        return ns ? renderGanttLinkedTaskPopover(ns, makeGanttBarKey(node.id, bar.id)) : null;
                                                    })()}
                                                </div>
                                            );
                                        })}
                                    </div>
                                );
                        })}
                        </div>
                    </div>
                </div>
            );
        };

    const renderTableView = (plan: GrandPlan) => {
        const flatRows = [
            ...(plan.root.isTableRow === false ? [] : [plan.root]),
            ...flattenPlanNodes(plan.root).slice(1).map(node => ({ ...node, children: [] }))
        ];
        const savedRowOrder = plan.root.tableRowOrder ?? [];
        const rows = savedRowOrder.length
            ? [...flatRows].sort((a, b) => {
                const aIdx = savedRowOrder.indexOf(a.id);
                const bIdx = savedRowOrder.indexOf(b.id);
                if (aIdx === -1 && bIdx === -1) return 0;
                if (aIdx === -1) return 1;
                if (bIdx === -1) return -1;
                return aIdx - bIdx;
            })
            : flatRows;
        const columns = plan.root.tableColumns?.length ? plan.root.tableColumns : ['阶段 1', '阶段 2', '阶段 3', '阶段 4'];
        const isVertical = plan.timelineLayout === 'vertical';
        const defaultColWidth = 140;
        const defaultRowHeight = 50;
        const labelWidth = plan.root.tableLabelWidth ?? 80;
        const headerRows = plan.root.tableHeaderRows?.length ? plan.root.tableHeaderRows : [columns];
        const headerMerges = (plan.root.tableHeaderMerges ?? [])
            .filter(m => m.rowIndex >= 0 && m.rowIndex < headerRows.length && m.startCol >= 0 && m.endCol > m.startCol && m.startCol < columns.length)
            .map(m => ({ ...m, endCol: Math.min(m.endCol, columns.length - 1) }));
        const rowMerges = (plan.root.tableRowMerges ?? [])
            .filter(m => m.startRow >= 0 && m.endRow > m.startRow && m.startRow < rows.length)
            .map(m => ({ startRow: m.startRow, endRow: Math.min(m.endRow, rows.length - 1) }));
        const tableRowStyles = plan.root.tableRowStyles ?? {};
        const tableColStyles = plan.root.tableColStyles ?? {};
        const tableHeaderCellStyles = plan.root.tableHeaderCellStyles ?? {};
        const tableHeaderRowStyles = plan.root.tableHeaderRowStyles ?? {};
        const tableRowHeaderCellStyles = plan.root.tableRowHeaderCellStyles ?? {};
        const tableNodeCellStyles = plan.root.tableNodeCellStyles ?? {};
        const defaultHeaderRowHeight = plan.root.tableHeaderHeight ?? 42;
        const headerRowHeights = headerRows.map((_row, idx) => plan.root.tableHeaderRowHeights?.[idx] ?? defaultHeaderRowHeight);
        const headerHeight = headerRowHeights.reduce((sum, h) => sum + h, 0);
        const stageLabelWidth = isVertical ? headerRowHeights.reduce((sum, width) => sum + width, 0) : labelWidth;
        const topHeaderHeight = isVertical ? labelWidth : headerHeight;
        const bodyOffset = 0;
        const rowSizes = rows.map((node, idx) => {
            const lines = Math.max(1, node.content.split(/\n/).length);
            const fallback = Math.max(defaultRowHeight, 28 + lines * 20);
            return plan.root.tableRowHeights?.[idx] ?? fallback;
        });
        const colSizes = columns.map((_col, idx) => plan.root.tableColumnWidths?.[idx] ?? defaultColWidth);
        const makeTableBarKey = (nodeId: string, barId: string) => `${nodeId}::${barId}`;
        const resolveTableBarFill = (node: PlanNode) => node.style?.backgroundColor
            ? resolveFillColor(node.style.backgroundColor, node.style.bgOpacity ?? 100, !!isDark)
            : (isDark ? '#ffffff' : '#000000');
        const effectiveBars = (node: PlanNode): TableBarEntry[] => {
            if (node.tableBars) return node.tableBars;
            const start = node.tableBarStart ?? 0;
            const end = node.tableBarEnd ?? start;
            return [{ id: 'primary', start, end, text: node.tableBarText }];
        };
        // @ts-ignore reserved for future vertical bar drag
        const _getTableCoveredCols = (bars: TableBarEntry[]) => {
            const covered = new Set<number>();
            bars.forEach(bar => {
                const start = Math.max(0, Math.min(bar.start, bar.end, columns.length - 1));
                const end = Math.max(0, Math.min(Math.max(bar.start, bar.end), columns.length - 1));
                for (let colIdx = start; colIdx <= end; colIdx += 1) covered.add(colIdx);
            });
            return covered;
        };
        const totalWidth = colSizes.reduce((sum, width) => sum + width, 0);
        const getOffset = (sizes: number[], index: number) => sizes.slice(0, index).reduce((sum, size) => sum + size, 0);
        const getSpanSize = (sizes: number[], start: number, end: number) => sizes.slice(start, end + 1).reduce((sum, size) => sum + size, 0);
        const getMergeInfo = (rowIndex: number, colIndex: number) =>
            headerMerges.find(m => m.rowIndex === rowIndex && colIndex >= m.startCol && colIndex <= m.endCol);
        const isMergedAway = (rowIndex: number, colIndex: number) => {
            const merge = getMergeInfo(rowIndex, colIndex);
            return !!merge && colIndex > merge.startCol;
        };
        const getHeaderSelRange = () => {
            if (!tableHeaderCellSel) return null;
            const { rowIndex, anchorCol, focusCol } = tableHeaderCellSel;
            return { rowIndex, startCol: Math.min(anchorCol, focusCol), endCol: Math.max(anchorCol, focusCol) };
        };
        const isHeaderCellSelected = (rowIndex: number, colIndex: number) => {
            const sel = getHeaderSelRange();
            return !!sel && sel.rowIndex === rowIndex && colIndex >= sel.startCol && colIndex <= sel.endCol;
        };
        const getVerticalRowHeaderSelRange = () => {
            if (!tableRowCellSel) return null;
            const { anchorRow, focusRow } = tableRowCellSel;
            return { startRow: Math.min(anchorRow, focusRow), endRow: Math.max(anchorRow, focusRow) };
        };
        // const isVerticalRowHeaderCellSelected = (rowIdx: number) => {
        //     const sel = getVerticalRowHeaderSelRange();
        //     return !!sel && rowIdx >= sel.startRow && rowIdx <= sel.endRow;
        // };
        const isTableColSelected = (colIndex: number) => tableColSel === colIndex;
        const isTableRowSelected = (rowIndex: number) => tableRowSel === rowIndex;
        const getRowCellSelRange = () => {
            if (!tableRowCellSel) return null;
            const { anchorRow, focusRow } = tableRowCellSel;
            return { startRow: Math.min(anchorRow, focusRow), endRow: Math.max(anchorRow, focusRow) };
        };
        // const isRowCellSelected = (rowIdx: number) => {
        //     const sel = getRowCellSelRange();
        //     return !!sel && rowIdx >= sel.startRow && rowIdx <= sel.endRow;
        // };
        const getNodeCellSelRange = () => {
            if (!tableNodeCellSel) return null;
            const { anchorRow, anchorCol, focusRow, focusCol } = tableNodeCellSel;
            return {
                startRow: Math.min(anchorRow, focusRow),
                endRow: Math.max(anchorRow, focusRow),
                startCol: Math.min(anchorCol, focusCol),
                endCol: Math.max(anchorCol, focusCol),
            };
        };
        const isNodeCellSelected = (rowIdx: number, colIdx: number) => {
            const sel = getNodeCellSelRange();
            return !!sel && rowIdx >= sel.startRow && rowIdx <= sel.endRow && colIdx >= sel.startCol && colIdx <= sel.endCol;
        };
        const getRowMergeFor = (rowIdx: number) =>
            rowMerges.find(m => rowIdx >= m.startRow && rowIdx <= m.endRow) ?? null;
        const mergeRowCells = (startRow: number, endRow: number) => {
            const start = Math.max(0, Math.min(startRow, endRow));
            const end = Math.min(rows.length - 1, Math.max(startRow, endRow));
            if (end <= start) return;
            const next = rowMerges.filter(m => !(m.startRow <= end && m.endRow >= start));
            next.push({ startRow: start, endRow: end });
            updateTableRootFields({ tableRowMerges: next });
        };
        const splitRowCell = (rowIdx: number) => {
            updateTableRootFields({
                tableRowMerges: rowMerges.filter(m => !(rowIdx >= m.startRow && rowIdx <= m.endRow)),
            });
        };
        const headerCellStyleKey = (rowIndex: number, colIndex: number) => {
            const merge = getMergeInfo(rowIndex, colIndex);
            return `${rowIndex}:${merge ? merge.startCol : colIndex}`;
        };
        const getStyleFill = (style?: TableLineStyle) => style?.backgroundColor && style.backgroundColor !== 'transparent'
            ? hexToRgba(style.backgroundColor, style.bgOpacity ?? 100)
            : undefined;
        const getStyleBorder = (style?: TableLineStyle) => style?.borderColor && style.borderColor !== 'transparent'
            ? hexToRgba(style.borderColor, style.borderOpacity ?? 100)
            : undefined;
        // Corner 相关变量已注释（纵向视图已移除顶部列头）
        // const cornerStyle = plan.root.tableCornerStyle ?? {};
        // const cornerBorder = getStyleBorder(cornerStyle);
        // const cornerHasBorder = !!cornerBorder || cornerStyle.borderWidth != null || !!cornerStyle.borderStyle;
        // const getCornerText = () => plan.root.tableCornerText ?? (isVertical ? '阶段' : '任务排期');
        // const cornerCellStyle: React.CSSProperties = { ... };
        // const cornerTextStyle: React.CSSProperties = { ... };
        const getTableTextEl = (barKey: string) => document.querySelector(`[data-table-bar-text-id="${barKey}"]`) as HTMLElement | null;
        const saveTableTextEl = (nodeId: string, barId: string) => {
            const barKey = makeTableBarKey(nodeId, barId);
            const el = getTableTextEl(barKey);
            if (!el) return;
            const html = el.innerHTML.trim();
            const node = rows.find(row => row.id === nodeId);
            if (!node) return;
            const bars = effectiveBars(node).map(bar => bar.id === barId ? { ...bar, text: html || undefined } : bar);
            updateNodeFields(nodeId, { tableBars: bars });
        };
        const focusTableTextEl = (barKey: string, selectAll = false) => {
            const el = getTableTextEl(barKey);
            if (!el) return;
            el.focus();
            const range = document.createRange();
            range.selectNodeContents(el);
            range.collapse(!selectAll);
            const sel = window.getSelection();
            sel?.removeAllRanges();
            sel?.addRange(range);
        };
        const renderTableBarText = (node: PlanNode, bar: TableBarEntry) => {
            const barKey = makeTableBarKey(node.id, bar.id);
            const barStyle = bar.style || {};
            return (
                <span className="gp-table-bar-text-wrap">
                    {bar.status && (
                        <span className="gp-table-bar-status" title={STATUS_META[bar.status].label} style={{ color: STATUS_META[bar.status].color }}>
                            <span className="gp-table-bar-status-dot" style={{ background: STATUS_META[bar.status].color }} />
                            <span className="gp-table-bar-status-label">{STATUS_META[bar.status].label}</span>
                        </span>
                    )}
                    <span
                        className="gp-table-bar-text"
                        contentEditable
                        suppressContentEditableWarning
                        data-table-bar-text-id={barKey}
                        data-placeholder="时间条文字"
                        style={{ fontSize: barStyle.fontSize || node.style?.fontSize || 14, textAlign: barStyle.textAlign || node.style?.textAlign || 'center', opacity: ((barStyle.textOpacity ?? node.style?.textOpacity) ?? 100) / 100, fontWeight: barStyle.fontWeight, fontStyle: barStyle.fontStyle, textDecoration: barStyle.textDecoration }}
                        onPointerDown={e => { e.stopPropagation(); setSelectedNodeId(node.id); setSelectedNodeIds(new Set([node.id])); }}
                        onDoubleClick={e => { e.stopPropagation(); focusTableTextEl(barKey, false); }}
                        onBlur={() => saveTableTextEl(node.id, bar.id)}
                        onKeyDown={e => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                saveTableTextEl(node.id, bar.id);
                                e.currentTarget.blur();
                            }
                        }}
                        dangerouslySetInnerHTML={{ __html: bar.text ?? node.tableBarText ?? node.content }}
                    />
                </span>
            );
        };
        const renderTableLinkedTaskPopover = (ns: NodeStats, barKey: string) => {
            const expanded = expandedTableTaskBars.has(barKey);
            const barEl = typeof document !== 'undefined' ? document.querySelector(`[data-table-bar-key="${barKey}"]`) as HTMLElement | null : null;
            const rect = barEl?.getBoundingClientRect();
            if (!rect) return null;
            return createPortal(
                <div className="gp-table-bar-task-popover" style={{ position: 'fixed', left: rect.left, top: rect.bottom + 6, width: rect.width }} onPointerDown={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
                    <div className="gp-table-bar-task-popover-title">
                        <span>关联任务（{ns.completed}/{ns.total} 完成）</span>
                        <button
                            type="button"
                            className="gp-linked-task-toggle"
                            onClick={e => {
                                e.stopPropagation();
                                setExpandedTableTaskBars(prev => {
                                    const next = new Set(prev);
                                    if (next.has(barKey)) next.delete(barKey);
                                    else next.add(barKey);
                                    return next;
                                });
                            }}
                            title={expanded ? '折叠关联任务' : '展开关联任务'}
                        >
                            <SvgIcon src={arrowDownIcon} size={13} style={{ transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s', transformOrigin: 'center' }} />
                        </button>
                    </div>
                    <div className="gp-linked-task-progress"><div style={{ width: `${(ns.completed / ns.total) * 100}%` }} /></div>
                    {expanded && (
                        <div className="gp-table-bar-task-popover-list">
                            {ns.linkedTasks.slice(0, 6).map(t => (
                                <div key={t.id} className="gp-table-bar-task-popover-item" title={`跳转：${t.text}`}>
                                    {t.completed ? (
                                        <span style={{ width: 16, height: 16, flexShrink: 0, display: 'inline-block', WebkitMaskImage: `url(${checkmarkCircle03Icon})`, maskImage: `url(${checkmarkCircle03Icon})`, WebkitMaskSize: 'contain', maskSize: 'contain', WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', WebkitMaskPosition: 'center', maskPosition: 'center', backgroundColor: (t.quadrant && QUADRANT_COLORS[t.quadrant]) || '#2ecc71' }} />
                                    ) : (
                                        <span style={{ width: 16, height: 16, borderRadius: '50%', border: `2px solid ${(t.quadrant && QUADRANT_COLORS[t.quadrant]) || '#d1d5db'}`, display: 'inline-block', flexShrink: 0 }} />
                                    )}
                                    <span className="gp-table-bar-task-text" style={{ color: t.completed ? (isDark ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.35)') : (isDark ? '#e2e8f0' : '#1e293b'), textDecoration: t.completed ? 'line-through' : 'none' }}>{t.text}</span>
                                    {onNavigate && (
                                        <button className="gp-linked-task-jump" onClick={e => { e.stopPropagation(); onNavigate(t.date); }} title="跳转到计划">
                                            <SvgIcon src={linkIcon} size={13} />
                                        </button>
                                    )}
                                </div>
                            ))}
                            {ns.linkedTasks.length > 6 && <div className="gp-table-bar-task-popover-more">还有 {ns.linkedTasks.length - 6} 项…</div>}
                        </div>
                    )}
                </div>,
                document.body
            );
        };
        const renderTableBarActions = (node: PlanNode, bar: TableBarEntry) => {
            const barKey = makeTableBarKey(node.id, bar.id);
            const s = bar.style || {};
            const bgColor = s.backgroundColor;
            const borderColor = s.borderColor;
            const bgOpacity = s.bgOpacity ?? 100;
            const borderOpacity = s.borderOpacity ?? 100;
            const textOpacity = s.textOpacity ?? 100;
            const fontSizeVal = s.fontSize || 14;
            const borderWidthVal = s.borderWidth ?? 1.5;
            const borderStyleVal = s.borderStyle || 'solid';
            const textAlignVal = s.textAlign || 'center';
            const isToolbarOpen = tableToolbarNodeId === barKey;
            const isStatusOpen = tableStatusBarKey === barKey;
            const panelBg = isDark ? '#1e2340' : '#ffffff';
            const panelBorder = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.1)';
            const colorRows = [NODE_COLORS.slice(0, 9), NODE_COLORS.slice(9)];
            const TB_BTN: React.CSSProperties = {
                height: 28, padding: '0 7px', borderRadius: 6,
                borderWidth: 1, borderStyle: 'solid', borderColor: 'transparent',
                background: 'transparent', cursor: 'pointer', display: 'flex', boxSizing: 'border-box',
                alignItems: 'center', justifyContent: 'center', gap: 3, color: 'var(--text-color)', fontSize: 12, outline: 'none',
            };
            const TB_BTN_ACTIVE: React.CSSProperties = { ...TB_BTN, borderColor: 'var(--primary-color)', background: 'var(--active-bg)' };
            const PANEL_STYLE: React.CSSProperties = {
                position: 'absolute', top: 'calc(100% + 6px)', left: 0,
                zIndex: 2147483647, background: panelBg, border: `1px solid ${panelBorder}`, borderRadius: 10,
                boxShadow: '0 8px 24px rgba(0,0,0,0.15)', padding: 12, minWidth: 180,
            };
            const labelStyle: React.CSSProperties = { fontSize: 10, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 5 };
            const handleStyleColorPick = (which: 'fill' | 'border' | 'text', color: string | null) => {
                if (which === 'border') updateTableBarStyle(node.id, bar.id, { borderColor: color === null ? 'transparent' : (color || undefined) });
                else if (which === 'text') applyTextColorToEditable(getTableTextEl(barKey), color, () => updateTableBarStyle(node.id, bar.id, { textColor: color === null ? undefined : (color || undefined) }), () => saveTableTextEl(node.id, bar.id));
                else updateTableBarStyle(node.id, bar.id, { backgroundColor: color === null ? undefined : (color || undefined) });
            };
            const renderColorPanel = (which: 'fill' | 'border' | 'text') => {
                const sliderBg = isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.1)';
                const current = which === 'fill' ? bgColor : which === 'border' ? borderColor : s.textColor;
                const opacity = which === 'fill' ? bgOpacity : borderOpacity;
                return (
                    <div style={PANEL_STYLE} onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                        <div style={labelStyle}>{which === 'fill' ? '填充颜色' : which === 'border' ? '边框颜色' : '文字颜色'}</div>
                        {colorRows.map((row, ri) => (
                            <div key={ri} style={{ display: 'flex', gap: 3, marginBottom: 3 }}>
                                {row.map((c, ci) => (
                                    <div key={ci} className="gp-timeline-color-swatch"
                                        title={c === null ? (which === 'fill' ? '默认（背景色）' : which === 'border' ? '默认（边框）' : '默认（文字色）') : c}
                                        style={{ background: c || (which === 'text' ? 'linear-gradient(135deg, transparent 45%, var(--text-color) 46%, var(--text-color) 54%, transparent 55%)' : 'transparent'), border: (c === null ? !current || current === 'transparent' : current === c) ? '2px solid var(--primary-color)' : '1.5px solid rgba(0,0,0,0.15)', outline: (c === null ? !current || current === 'transparent' : current === c) ? '1px solid var(--primary-color)' : undefined, outlineOffset: (c === null ? !current || current === 'transparent' : current === c) ? 1 : undefined }}
                                        onClick={() => handleStyleColorPick(which, c)}>
                                        {c === null && <span />}
                                    </div>
                                ))}
                            </div>
                        ))}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
                            <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>自定义</span>
                            <input type="color" value={current || (which === 'text' ? '#000000' : which === 'fill' ? '#ffffff' : '#3498db')}
                                onChange={e => handleStyleColorPick(which, e.target.value)}
                                style={{ width: 22, height: 18, border: 'none', padding: 0, borderRadius: 3, cursor: 'pointer' }}
                            />
                        </div>
                        {which !== 'text' && (
                            <div style={{ marginTop: 8 }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', ...labelStyle, marginBottom: 6 }}><span>不透明度</span><span>{opacity}%</span></div>
                                <div
                                    style={{ height: 4, borderRadius: 2, background: sliderBg, cursor: 'pointer', position: 'relative', userSelect: 'none' }}
                                    onPointerDown={e => {
                                        e.stopPropagation(); e.preventDefault();
                                        (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        const pct = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                                        updateTableBarStyle(node.id, bar.id, which === 'fill' ? { bgOpacity: pct } : { borderOpacity: pct });
                                    }}
                                    onPointerMove={e => {
                                        if (e.buttons !== 1) return;
                                        e.stopPropagation();
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        const pct = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                                        updateTableBarStyle(node.id, bar.id, which === 'fill' ? { bgOpacity: pct } : { borderOpacity: pct });
                                    }}
                                    onPointerUp={e => { (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId); }}
                                >
                                    <div style={{ height: '100%', width: `${opacity}%`, background: 'var(--primary-color)', borderRadius: 2, pointerEvents: 'none' }} />
                                    <div style={{ position: 'absolute', top: '50%', left: `${opacity}%`, transform: 'translate(-50%, -50%)', width: 10, height: 10, borderRadius: '50%', background: 'var(--primary-color)', border: '2px solid #fff', boxShadow: '0 1px 3px rgba(0,0,0,0.3)', pointerEvents: 'none' }} />
                                </div>
                            </div>
                        )}
                        {which === 'text' && (
                            <div style={{ marginTop: 8 }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', ...labelStyle, marginBottom: 6 }}><span>文字不透明度</span><span>{textOpacity}%</span></div>
                                <div
                                    style={{ height: 4, borderRadius: 2, background: sliderBg, cursor: 'pointer', position: 'relative', userSelect: 'none' }}
                                    onPointerDown={e => {
                                        e.stopPropagation(); e.preventDefault();
                                        (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        const pct = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                                        updateTableBarStyle(node.id, bar.id, { textOpacity: pct });
                                    }}
                                    onPointerMove={e => {
                                        if (e.buttons !== 1) return;
                                        e.stopPropagation();
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        const pct = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
                                        updateTableBarStyle(node.id, bar.id, { textOpacity: pct });
                                    }}
                                    onPointerUp={e => { (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId); }}
                                >
                                    <div style={{ height: '100%', width: `${textOpacity}%`, background: 'var(--primary-color)', borderRadius: 2, pointerEvents: 'none' }} />
                                    <div style={{ position: 'absolute', top: '50%', left: `${textOpacity}%`, transform: 'translate(-50%, -50%)', width: 10, height: 10, borderRadius: '50%', background: 'var(--primary-color)', border: '2px solid #fff', boxShadow: '0 1px 3px rgba(0,0,0,0.3)', pointerEvents: 'none' }} />
                                </div>
                            </div>
                        )}
                        {which === 'border' && (
                            <>
                                <div style={{ ...labelStyle, marginTop: 8 }}>线条粗细</div>
                                <div style={{ display: 'flex', gap: 4 }}>
                                    {[1, 2, 3, 4].map(w => (
                                        <button key={w} onClick={() => updateTableBarStyle(node.id, bar.id, { borderWidth: w })}
                                            style={{ flex: 1, minWidth: 0, padding: '5px 0', borderRadius: 4, border: '1px solid', fontSize: 10, cursor: 'pointer', borderColor: borderWidthVal === w ? 'var(--primary-color)' : 'var(--border-color)', background: borderWidthVal === w ? 'var(--active-bg)' : 'transparent', color: 'var(--text-color)' }}>{w}px</button>
                                    ))}
                                </div>
                                <div style={{ ...labelStyle, marginTop: 8 }}>线条样式</div>
                                <div style={{ display: 'flex', gap: 4 }}>
                                    {([['solid','——'],['dashed','- - -'],['dotted','· · ·']] as const).map(([v, icon]) => (
                                        <button key={v} onClick={() => updateTableBarStyle(node.id, bar.id, { borderStyle: v })}
                                            style={{ flex: 1, minWidth: 0, padding: '6px 0', borderRadius: 4, border: '1px solid', fontSize: 10, cursor: 'pointer', letterSpacing: 1, borderColor: borderStyleVal === v ? 'var(--primary-color)' : 'var(--border-color)', background: borderStyleVal === v ? 'var(--active-bg)' : 'transparent', color: 'var(--text-color)' }}>{icon}</button>
                                    ))}
                                </div>
                            </>
                        )}
                    </div>
                );
            };
            const openForNode = () => { setSelectedNodeId(node.id); setSelectedNodeIds(new Set([node.id])); setHoveredNodeId(null); };
            const barEl = typeof document !== 'undefined' ? document.querySelector(`[data-table-bar-key="${barKey}"]`) as HTMLElement | null : null;
            const rect = barEl?.getBoundingClientRect();
            const portalRoot = tableContainerRef.current;
            const containerRect = portalRoot?.getBoundingClientRect();
            const localLeft = rect && containerRect ? (rect.left - containerRect.left) / Math.max(scale, 0.01) : 0;
            const localTop = rect && containerRect ? (rect.top - containerRect.top) / Math.max(scale, 0.01) : 0;
            const localWidth = rect ? rect.width / Math.max(scale, 0.01) : 0;
            const actionOverlapTop = localTop - 16;
            const showActions = hoveredTableBarKey === barKey || selectedTableBar?.nodeId === node.id && selectedTableBar?.barId === bar.id || tableOverlayBarKey === barKey || isToolbarOpen || isStatusOpen;
            const actions = showActions && rect && portalRoot ? createPortal(
                <div
                    className="gp-table-bar-actions is-portal"
                    style={{ position: 'absolute', left: localLeft + localWidth / 2, top: actionOverlapTop, transform: 'translateX(-50%)', zIndex: 2147483647 }}
                    onPointerDown={e => { saveEditableSelection(getTableTextEl(barKey)); e.stopPropagation(); e.preventDefault(); }}
                    onMouseEnter={() => setHoveredTableBarKey(barKey)}
                    onMouseLeave={() => { if (!tableOverlayBarKey && !tableToolbarNodeId && !tableStatusBarKey) setHoveredTableBarKey(null); }}
                >
                    <button className="node-btn status-handle-btn" onClick={e => { e.stopPropagation(); const willClose = tableStatusBarKey === barKey; openForNode(); setTableToolbarNodeId(null); setTableToolbarPanel(null); setTableStatusBarKey(willClose ? null : barKey); setTableOverlayBarKey(willClose ? null : barKey); }} title="节点状态">
                        {bar.status ? <span style={{ width: 9, height: 9, borderRadius: '50%', background: STATUS_META[bar.status].color, display: 'inline-block' }} /> : <span className="drag-handle" style={{ cursor: 'pointer' }}>⠿</span>}
                    </button>
                    <button className="node-btn color-btn" onMouseDown={e => keepEditableSelection(e, getTableTextEl(barKey))} onClick={e => { e.stopPropagation(); restoreEditableSelection(getTableTextEl(barKey)); const willClose = tableToolbarNodeId === barKey; openForNode(); setTableStatusBarKey(null); setTableToolbarNodeId(willClose ? null : barKey); setTableToolbarPanel(null); setTableOverlayBarKey(willClose ? null : barKey); }} title="更改样式"><SvgIcon src={paintBoardIcon} size={14} /></button>
                    <button className="node-btn attachment-btn" onClick={e => { e.stopPropagation(); setTableAttachmentTarget({ nodeId: node.id, barId: bar.id }); setAttachmentNodeId(node.id); setAttachmentData(bar.attachment ? { type: bar.attachment.type, path: bar.attachment.path, description: bar.attachment.description || '' } : { type: 'url', path: '', description: '' }); setIsAttachmentModalOpen(true); }} title="添加/编辑附件"><SvgIcon src={linkIcon} size={14} /></button>
                    {(node.id !== plan.root.id || (plan.type === 'table' || plan.type === 'gantt')) && <button className="node-btn copy-node-btn" onClick={e => { e.stopPropagation(); duplicateTableBar(node.id, bar.id); }} title="复制节点"><SvgIcon src={copyIcon} size={14} /></button>}
                    <button className="node-btn delete-node-btn" onClick={e => { e.stopPropagation(); deleteTableBarEntry(node.id, bar.id); }} title="删除该时间条">×</button>
                </div>,
                portalRoot
            ) : null;
            return (
                <>
                    {actions}
                    {isStatusOpen && rect && portalRoot && createPortal(
                        <div className="gp-table-node-popover" onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()} style={{ position: 'absolute', left: localLeft, top: localTop - 44, transform: 'none', zIndex: 2147483647, background: panelBg, border: `1px solid ${panelBorder}` }}>
                            {(Object.keys(STATUS_META) as NodeStatus[]).map(st => {
                                const active = bar.status === st;
                                const c = STATUS_META[st].color;
                                return (
                                    <button key={st} style={{ ...TB_BTN, borderRadius: 999, padding: '0 11px', gap: 4, color: active ? c : 'var(--text-color)', borderColor: active ? c : 'transparent', background: active ? hexToRgba(c, 12) : 'transparent' }} onClick={() => updateTableBarStatus(node.id, bar.id, active ? undefined : st)} title={STATUS_META[st].label}>
                                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: c, display: 'inline-block', flexShrink: 0 }} />{STATUS_META[st].label}
                                    </button>
                                );
                            })}
                        </div>,
                        portalRoot
                    )}
                    {isToolbarOpen && rect && portalRoot && createPortal(
                        <div className="node-toolbar-float gp-table-node-toolbar" onPointerDown={e => e.stopPropagation()} onMouseDown={e => keepEditableSelection(e, getTableTextEl(barKey))} onClick={e => { e.stopPropagation(); restoreEditableSelection(getTableTextEl(barKey)); }} onFocus={e => { if ((e.target as HTMLElement).tagName === 'BUTTON') (e.target as HTMLElement).blur(); }} style={{ position: 'absolute', left: localLeft, top: localTop - 48, transform: 'none', bottom: 'auto', zIndex: 2147483647, background: panelBg, border: `1px solid ${panelBorder}` }}>
                            {(['fill', 'border', 'text'] as const).map(kind => (
                                <div key={kind} style={{ position: 'relative', width: 'fit-content' }}>
                                    <button style={tableToolbarPanel === kind ? TB_BTN_ACTIVE : TB_BTN} onClick={() => setTableToolbarPanel(p => p === kind ? null : kind)} title={kind === 'fill' ? '填充颜色' : kind === 'border' ? '边框颜色' : '文字颜色'}>
                                        {kind === 'fill' ? <span style={{ width: 14, height: 14, borderRadius: '50%', display: 'inline-block', flexShrink: 0, background: resolveFillColor(bgColor, bgOpacity, !!isDark), border: '1.5px solid var(--border-color)' }} />
                                            : kind === 'border' ? <span style={{ width: 18, height: 3, borderRadius: 2, display: 'inline-block', flexShrink: 0, background: borderColor && borderColor !== 'transparent' ? hexToRgba(borderColor, borderOpacity) : 'var(--primary-color)' }} />
                                            : <span style={{ fontSize: 13, fontWeight: 700, lineHeight: 1, color: s.textColor || undefined }}>A</span>}
                                        <span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                                    </button>
                                    {tableToolbarPanel === kind && renderColorPanel(kind)}
                                </div>
                            ))}
                            <div style={{ width: 1, height: 16, background: 'var(--border-color)', margin: '0 2px', flexShrink: 0 }} />
                            <div style={{ position: 'relative' }}>
                                <button style={tableToolbarPanel === 'size' ? TB_BTN_ACTIVE : TB_BTN} onClick={() => setTableToolbarPanel(p => p === 'size' ? null : 'size')} title="字号">
                                    <span style={{ minWidth: 20, textAlign: 'center', fontSize: 11, lineHeight: 1 }}>{fontSizeVal}</span><span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                                </button>
                                {tableToolbarPanel === 'size' && (
                                    <div style={{ ...PANEL_STYLE, minWidth: 90 }} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                                        {FONT_SIZES.map(sz => (
                                            <div key={sz} onClick={() => { updateTableBarStyle(node.id, bar.id, { fontSize: sz }); setTableToolbarPanel(null); }} style={{ padding: '5px 12px', cursor: 'pointer', borderRadius: 6, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: fontSizeVal === sz ? 'var(--active-bg)' : 'transparent', color: fontSizeVal === sz ? 'var(--primary-color)' : 'var(--text-color)', fontWeight: fontSizeVal === sz ? 700 : 400 }}><span>{sz}</span>{fontSizeVal === sz && <span style={{ fontSize: 10 }}>✓</span>}</div>
                                        ))}
                                    </div>
                                )}
                            </div>
                            <div style={{ position: 'relative' }}>
                                <button style={tableToolbarPanel === 'format' ? TB_BTN_ACTIVE : TB_BTN} onClick={() => setTableToolbarPanel(p => p === 'format' ? null : 'format')} title="格式"><span style={{ fontSize: 13, lineHeight: 1 }}>≡</span><span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span></button>
                                {tableToolbarPanel === 'format' && (
                                    <div style={PANEL_STYLE} onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                                        <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
                                            {([['bold','B','fontWeight','bold'],['italic','I','fontStyle','italic'],['underline','U','textDecoration','underline'],['strikeThrough','S','textDecoration','line-through']] as const).map(([cmd, lbl, prop, val]) => {
                                                const isActive = s[prop] === val;
                                                return (
                                                    <button key={cmd} onClick={() => {
                                                        const el = getTableTextEl(barKey);
                                                        const newProp = prop === 'fontWeight' ? (s.fontWeight === 'bold' ? 'normal' : 'bold')
                                                            : prop === 'fontStyle' ? (s.fontStyle === 'italic' ? 'normal' : 'italic')
                                                            : s.textDecoration === val ? 'none' : val;
                                                        applyFormatToEditable(el, cmd, () => updateTableBarStyle(node.id, bar.id, { [prop]: newProp } as any), () => saveTableTextEl(node.id, bar.id));
                                                    }} style={{ width: 28, height: 28, borderRadius: 6, border: '1px solid var(--border-color)', background: isActive ? 'var(--active-bg)' : 'var(--hover-bg)', cursor: 'pointer', fontSize: 12, color: 'var(--text-color)', outline: 'none', [prop === 'fontWeight' ? 'fontWeight' : prop === 'fontStyle' ? 'fontStyle' : 'textDecoration']: val }}>{lbl}</button>
                                                );
                                            })}
                                        </div>
                                        <div style={{ ...labelStyle }}>对齐方式</div>
                                        <div style={{ display: 'flex', gap: 4 }}>
                                            {([['left', <AlignLeft size={13} />,'左对齐'],['center', <AlignCenter size={13} />,'居中'],['right', <AlignRight size={13} />,'右对齐']] as const).map(([v, icon, title]) => (
                                                <button key={v} title={title} onClick={() => updateTableBarStyle(node.id, bar.id, { textAlign: v })} style={{ width: 36, height: 28, borderRadius: 6, border: '1px solid', cursor: 'pointer', fontSize: 14, color: 'var(--text-color)', outline: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', borderColor: textAlignVal === v ? 'var(--primary-color)' : 'var(--border-color)', background: textAlignVal === v ? 'var(--active-bg)' : 'transparent' }}>{icon}</button>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>,
                        portalRoot
                    )}
                </>
            );
        };
        const updateTableBar = (nodeId: string, barId: string, startCol: number, endCol: number) => {
            const node = rows.find(row => row.id === nodeId);
            if (!node) return;
            const maxCol = Math.max(0, columns.length - 1);
            const bars = effectiveBars(node).map(bar => bar.id === barId ? {
                ...bar,
                start: Math.max(0, Math.min(startCol, maxCol)),
                end: Math.max(0, Math.min(endCol, maxCol)),
            } : bar);
            updateNodeFields(nodeId, { tableBars: bars });
        };
        const updateTableBarStyle = (nodeId: string, barId: string, partialStyle: Partial<GanttLineStyle>) => {
            const node = rows.find(row => row.id === nodeId);
            if (!node) return;
            const bars = effectiveBars(node).map(bar => bar.id === barId ? {
                ...bar,
                style: { ...(bar.style || {}), ...partialStyle },
            } : bar);
            updateNodeFields(nodeId, { tableBars: bars });
        };
        const addTableBar = (nodeId: string, colIdx: number) => {
            const node = rows.find(row => row.id === nodeId);
            if (!node) return;
            const col = Math.max(0, Math.min(colIdx, Math.max(0, columns.length - 1)));
            const newBar: TableBarEntry = { id: `bar_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, start: col, end: col };
            updateNodeFields(nodeId, { tableBars: [...effectiveBars(node), newBar] });
        };
        const duplicateTableBar = (nodeId: string, barId: string) => {
            const node = rows.find(row => row.id === nodeId);
            if (!node) return;
            const srcBars = node.tableBars || effectiveBars(node);
            const srcBar = srcBars.find(b => b.id === barId);
            if (!srcBar) return;
            const newBar: TableBarEntry = {
                id: `bar_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                start: srcBar.start, end: srcBar.end,
                text: srcBar.text, status: srcBar.status,
            };
            const bars = [...effectiveBars(node), newBar];
            updateNodeFields(nodeId, { tableBars: bars });
        };
        const moveTableBarToCell = (nodeId: string, barId: string, targetNodeId: string, colIdx: number) => {
            if (!nodeId || !barId) return;
            const maxCol = Math.max(0, columns.length - 1);
            const col = Math.max(0, Math.min(colIdx, maxCol));
            const srcNode = rows.find(r => r.id === nodeId);
            if (!srcNode) return;

            // 如果源和目标相同，只更新位置
            if (nodeId === targetNodeId) {
                const existingBars = srcNode.tableBars || effectiveBars(srcNode);
                const bar = existingBars.find(b => b.id === barId);
                if (bar) {
                    const updatedBars = existingBars.map(b => b.id === barId ? { ...b, start: col, end: col } : b);
                    updateNodeFields(nodeId, { tableBars: updatedBars });
                }
                return;
            }

            // 从源节点删除
            if (srcNode.tableBars?.length) {
                const filtered = srcNode.tableBars.filter(b => b.id !== barId);
                updateNodeFields(nodeId, { tableBars: filtered.length ? filtered : undefined });
            }
            // 添加到目标节点
            const tgtNode = rows.find(r => r.id === targetNodeId);
            if (!tgtNode) return;
            const existingBars = tgtNode.tableBars || effectiveBars(tgtNode);
            const found = existingBars.find(b => b.id === barId);
            if (found) {
                updateNodeFields(targetNodeId, { tableBars: existingBars.map(b => b.id === barId ? { ...b, start: col, end: col } : b) });
            } else {
                const newBar: TableBarEntry = { id: barId, start: col, end: col };
                updateNodeFields(targetNodeId, { tableBars: [...existingBars, newBar] });
            }
        };
        const deleteTableBarEntry = (nodeId: string, barId: string) => {
            const node = rows.find(row => row.id === nodeId);
            if (!node) return;
            const label = node.content || '该节点';
            setGpDelete({
                title: '删除任务块',
                message: `确定要删除节点「${label}」下的这个任务块吗？`,
                onConfirm: () => {
                    updateNodeFields(nodeId, { tableBars: effectiveBars(node).filter(bar => bar.id !== barId) });
                    if (tableOverlayBarKey === makeTableBarKey(nodeId, barId)) setTableOverlayBarKey(null);
                },
            });
        };
        // @ts-ignore reserved for future vertical bar drag
        const _startTableBarDrag = (e: React.PointerEvent<HTMLDivElement>, node: PlanNode, bar: TableBarEntry, mode: 'move' | 'start' | 'end') => {
            // 时间表格条目锁定在所属单元格内，不支持像甘特条一样拖拽。
            return;
            e.stopPropagation();
            e.preventDefault();
            (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
            const rawStartCol = bar.start;
            const rawEndCol = bar.end;
            const startCol = Math.max(0, Math.min(rawStartCol, rawEndCol, columns.length - 1));
            const endCol = Math.max(0, Math.min(Math.max(rawStartCol, rawEndCol), columns.length - 1));
            const barKey = makeTableBarKey(node.id, bar.id);
            tableBarDragRef.current = { nodeId: node.id, barId: bar.id, mode, pointerStartX: e.clientX, pointerStartY: e.clientY, startCol, endCol, columnsCount: columns.length };
            setDraggingTableBarKey(barKey);
            const onMove = (ev: PointerEvent) => {
                const drag = tableBarDragRef.current;
                if (!drag) return;
                const pointerDelta = (isVertical ? ev.clientY - drag.pointerStartY : ev.clientX - drag.pointerStartX) / Math.max(scale, 0.01);
                const dragSizes = colSizes;
                const direction = pointerDelta >= 0 ? 1 : -1;
                let remaining = Math.abs(pointerDelta);
                let colDelta = 0;
                let cursor = direction > 0 ? drag.startCol : drag.startCol - 1;
                while (cursor >= 0 && cursor < dragSizes.length && remaining >= dragSizes[cursor] / 2) {
                    remaining -= dragSizes[cursor];
                    colDelta += direction;
                    cursor += direction;
                }
                let nextStart = drag.startCol;
                let nextEnd = drag.endCol;
                if (drag.mode === 'move') {
                    const span = drag.endCol - drag.startCol;
                    nextStart = Math.max(0, Math.min(drag.columnsCount - 1 - span, drag.startCol + colDelta));
                    nextEnd = nextStart + span;
                } else if (drag.mode === 'start') {
                    nextStart = Math.max(0, Math.min(drag.endCol, drag.startCol + colDelta));
                } else {
                    nextEnd = Math.max(drag.startCol, Math.min(drag.columnsCount - 1, drag.endCol + colDelta));
                }
                updateTableBar(drag.nodeId, drag.barId, nextStart, nextEnd);
            };
            const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                tableBarDragRef.current = null;
                setDraggingTableBarKey(null);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
        };
        const updateTableRootFields = (fields: Partial<PlanNode>) => updateNodeFields(plan.root.id, fields);
        const remapTableNodeCellStylesForColumnInsert = (insertIndex: number, count: number) => Object.entries(tableNodeCellStyles).reduce<Record<string, TableLineStyle>>((acc, [key, value]) => {
            const parts = key.split(':');
            if (parts.length !== 3 || parts[0] !== 'tableNodeCell') { acc[key] = value; return acc; }
            const colIdx = Number(parts[2]);
            if (!Number.isInteger(colIdx)) { acc[key] = value; return acc; }
            const nextColIdx = colIdx >= insertIndex ? colIdx + count : colIdx;
            if (nextColIdx < columns.length + count) acc[`tableNodeCell:${parts[1]}:${nextColIdx}`] = value;
            return acc;
        }, {});
        const remapTableNodeCellStylesForColumnDelete = (deleteIndex: number) => Object.entries(tableNodeCellStyles).reduce<Record<string, TableLineStyle>>((acc, [key, value]) => {
            const parts = key.split(':');
            if (parts.length !== 3 || parts[0] !== 'tableNodeCell') { acc[key] = value; return acc; }
            const colIdx = Number(parts[2]);
            if (!Number.isInteger(colIdx) || colIdx === deleteIndex) return acc;
            acc[`tableNodeCell:${parts[1]}:${colIdx > deleteIndex ? colIdx - 1 : colIdx}`] = value;
            return acc;
        }, {});
        const remapTableNodeCellStylesForColumnOrder = (oldToNew: number[]) => Object.entries(tableNodeCellStyles).reduce<Record<string, TableLineStyle>>((acc, [key, value]) => {
            const parts = key.split(':');
            if (parts.length !== 3 || parts[0] !== 'tableNodeCell') { acc[key] = value; return acc; }
            const oldColIdx = Number(parts[2]);
            if (Number.isInteger(oldColIdx) && oldColIdx >= 0 && oldColIdx < oldToNew.length) acc[`tableNodeCell:${parts[1]}:${oldToNew[oldColIdx]}`] = value;
            return acc;
        }, {});
        const mergeHeaderCells = (rowIndex: number, startCol: number, endCol: number) => {
            const start = Math.max(0, Math.min(startCol, endCol));
            const end = Math.min(columns.length - 1, Math.max(startCol, endCol));
            if (end <= start) return;
            const next = headerMerges.filter(m =>
                !(m.rowIndex === rowIndex && Math.max(m.startCol, start) <= Math.min(m.endCol, end))
            );
            next.push({ rowIndex, startCol: start, endCol: end });
            updateTableRootFields({ tableHeaderMerges: next });
        };
        const splitHeaderCell = (rowIndex: number, colIndex: number) => {
            updateTableRootFields({
                tableHeaderMerges: headerMerges.filter(m =>
                    !(m.rowIndex === rowIndex && colIndex >= m.startCol && colIndex <= m.endCol)
                ),
            });
        };
        const startTableCanvasDrag = (e: React.PointerEvent<HTMLDivElement>) => {
            if ((e.target as HTMLElement).closest('button, [contenteditable="true"], .gp-table-resize-handle, .gp-table-reorder-handle, .gp-table-bar, .gp-table-bar-handle, .gp-table-node-toolbar, .gp-table-node-popover')) return;
            e.stopPropagation();
            e.preventDefault();
            setIsPanning(true);
            lastMousePos.current = { x: e.clientX, y: e.clientY };
            const onMove = (ev: PointerEvent) => {
                const dx = ev.clientX - lastMousePos.current.x;
                const dy = ev.clientY - lastMousePos.current.y;
                setPan(prev => ({ x: prev.x + dx, y: prev.y + dy }));
                lastMousePos.current = { x: ev.clientX, y: ev.clientY };
            };
            const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                setIsPanning(false);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
        };
        const getTableResizeGuide = (mode: 'col' | 'row' | 'label' | 'header', index?: number, nextSize?: number): { axis: 'x' | 'y'; position: number } => {
            const headerRowIndex = Math.min(headerRows.length - 1, Math.max(0, index ?? headerRows.length - 1));
            const headerRowGuide = (i: number, ns?: number) => {
                if (isVertical) return headerRowHeights.slice(0, i).reduce((s, w) => s + w, 0) + (ns ?? headerRowHeights[i] ?? defaultHeaderRowHeight);
                return headerRowHeights.slice(0, i).reduce((s, h) => s + h, 0) + (ns ?? headerRowHeights[i] ?? defaultHeaderRowHeight);
            };
            if (isVertical) {
                if (mode === 'col') return { axis: 'y', position: bodyOffset + getOffset(colSizes, index ?? 0) + (nextSize ?? colSizes[index ?? 0]) };
                if (mode === 'row') return { axis: 'x', position: stageLabelWidth + getOffset(rowSizes, index ?? 0) + (nextSize ?? rowSizes[index ?? 0]) };
                if (mode === 'label') return { axis: 'y', position: nextSize ?? topHeaderHeight };
                return { axis: 'x', position: headerRowGuide(headerRowIndex, nextSize) };
            }
            if (mode === 'col') return { axis: 'x', position: 0 + getOffset(colSizes, index ?? 0) + (nextSize ?? colSizes[index ?? 0]) };
            if (mode === 'row') return { axis: 'y', position: headerHeight + getOffset(rowSizes, index ?? 0) + (nextSize ?? rowSizes[index ?? 0]) };
            if (mode === 'label') return { axis: 'x', position: nextSize ?? labelWidth };
            return { axis: 'y', position: headerRowGuide(headerRowIndex, nextSize) };
        };
        const renderTableResizeHandle = (mode: 'col' | 'row' | 'label' | 'header', handleClass: 'is-col' | 'is-row', index?: number) => (
            <div
                className={`gp-table-resize-handle ${handleClass}`}
                onPointerEnter={() => setTableResizeGuide(getTableResizeGuide(mode, index))}
                onPointerLeave={() => { if (!tableResizeDragRef.current) setTableResizeGuide(null); }}
                onPointerDown={e => startTableResize(e, mode, index)}
            />
        );
        const renderTableResizeGuide = () => tableResizeGuide ? (
            <div
                className={`gp-table-resize-guide is-${tableResizeGuide.axis}`}
                style={tableResizeGuide.axis === 'x'
                    ? { left: tableResizeGuide.position }
                    : { top: tableResizeGuide.position }}
            />
        ) : null;
        const startTableResize = (e: React.PointerEvent<HTMLDivElement>, mode: 'col' | 'row' | 'label' | 'header', index?: number) => {
            e.stopPropagation();
            e.preventDefault();
            (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
            const headerRowIndex = Math.min(headerRows.length - 1, Math.max(0, index ?? headerRows.length - 1));
            const startSize = mode === 'col'
                ? colSizes[index ?? 0]
                : mode === 'row'
                    ? rowSizes[index ?? 0]
                    : mode === 'label'
                        ? (isVertical ? topHeaderHeight : labelWidth)
                        : headerRowHeights[headerRowIndex] ?? defaultHeaderRowHeight;
            tableResizeDragRef.current = { mode, index, pointerStartX: e.clientX, pointerStartY: e.clientY, startSize };
            setTableResizeGuide(getTableResizeGuide(mode, index));
            const onMove = (ev: PointerEvent) => {
                const drag = tableResizeDragRef.current;
                if (!drag) return;
                const deltaSource = isVertical
                    ? (drag.mode === 'col' || drag.mode === 'label' ? ev.clientY - drag.pointerStartY : ev.clientX - drag.pointerStartX)
                    : (drag.mode === 'row' || drag.mode === 'header' ? ev.clientY - drag.pointerStartY : ev.clientX - drag.pointerStartX);
                const delta = deltaSource / Math.max(scale, 0.01);
                const minSize = drag.mode === 'col' ? 72 : drag.mode === 'row' ? 42 : drag.mode === 'label' ? (isVertical ? 42 : 80) : 40;
                const nextSize = Math.max(minSize, Math.round(drag.startSize + delta));
                setTableResizeGuide(getTableResizeGuide(drag.mode, drag.index, nextSize));
                if (drag.mode === 'col') {
                    const next = [...colSizes];
                    next[drag.index ?? 0] = nextSize;
                    updateTableRootFields({ tableColumnWidths: next });
                } else if (drag.mode === 'row') {
                    const next = [...rowSizes];
                    next[drag.index ?? 0] = nextSize;
                    updateTableRootFields({ tableRowHeights: next });
                } else if (drag.mode === 'label') {
                    updateTableRootFields({ tableLabelWidth: nextSize });
                } else {
                    const targetIndex = Math.min(headerRows.length - 1, Math.max(0, drag.index ?? headerRows.length - 1));
                    const next = [...headerRowHeights];
                    next[targetIndex] = nextSize;
                    updateTableRootFields({ tableHeaderRowHeights: next });
                }
            };
            const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                tableResizeDragRef.current = null;
                setTableResizeGuide(null);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
        };
        const getRowDropIndex = (ev: PointerEvent): number => {
            const rect = tableContainerRef.current?.getBoundingClientRect();
            if (!rect) return 1;
            const rel = isVertical
                ? (ev.clientX - rect.left) / Math.max(scale, 0.01) - stageLabelWidth
                : (ev.clientY - rect.top) / Math.max(scale, 0.01) - headerHeight;
            let cumulative = 0;
            for (let i = 0; i < rowSizes.length; i++) {
                if (rel < cumulative + rowSizes[i] / 2) return Math.max(1, i);
                cumulative += rowSizes[i];
            }
            return rowSizes.length;
        };
        const getColDropIndex = (ev: PointerEvent): number => {
            const rect = tableContainerRef.current?.getBoundingClientRect();
            if (!rect) return 0;
            const rel = isVertical
                ? (ev.clientY - rect.top) / Math.max(scale, 0.01) - topHeaderHeight - bodyOffset
                : (ev.clientX - rect.left) / Math.max(scale, 0.01) - 0;
            let cumulative = 0;
            for (let i = 0; i < colSizes.length; i++) {
                if (rel < cumulative + colSizes[i] / 2) return i;
                cumulative += colSizes[i];
            }
            return colSizes.length;
        };
        const reorderTableRow = (from: number, to: number) => {
            if (from === to || from < 0 || from >= rows.length || to < 0 || to > rows.length) return;
            const nextRows = [...rows];
            const [moved] = nextRows.splice(from, 1);
            if (!moved) return;
            const nextIndex = to > from ? to - 1 : to;
            nextRows.splice(nextIndex, 0, moved);
            if (nextRows.every((row, idx) => row.id === rows[idx]?.id)) return;
            const nextHeights = [...rowSizes];
            const [movedHeight] = nextHeights.splice(from, 1);
            nextHeights.splice(nextIndex, 0, movedHeight);
            setTableRowCellSel(null);
            setTableRowCellSelecting(false);
            setTableRowSel(nextIndex);
            updateTableRootFields({ tableRowOrder: nextRows.map(row => row.id), tableRowHeights: nextHeights, tableRowMerges: [] });
        };
        const reorderTableCol = (from: number, to: number) => {
            if (from === to || from < 0 || from >= columns.length || to < 0 || to > columns.length) return;
            const order = Array.from({ length: columns.length }, (_item, idx) => idx);
            const [moved] = order.splice(from, 1);
            const nextIndex = to > from ? to - 1 : to;
            order.splice(nextIndex, 0, moved);
            if (order.every((oldIdx, newIdx) => oldIdx === newIdx)) return;
            const oldToNew: number[] = new Array(columns.length);
            order.forEach((oldIdx, newIdx) => { oldToNew[oldIdx] = newIdx; });
            const nextColumns = order.map(idx => columns[idx]);
            const nextHeaderRows = normalizeHeaderRows().map(row => order.map(idx => row[idx] ?? ''));
            const nextColStyles = Object.entries(tableColStyles).reduce<Record<string, TableLineStyle>>((acc, [key, value]) => {
                const oldIdx = Number(key);
                if (Number.isInteger(oldIdx) && oldIdx >= 0 && oldIdx < columns.length) acc[oldToNew[oldIdx].toString()] = value;
                else acc[key] = value;
                return acc;
            }, {});
            const nextHeaderCellStyles = Object.entries(tableHeaderCellStyles).reduce<Record<string, TableLineStyle>>((acc, [key, value]) => {
                const [rowKey, colKey] = key.split(':');
                const rowIdx = Number(rowKey);
                const oldColIdx = Number(colKey);
                if (Number.isInteger(rowIdx) && Number.isInteger(oldColIdx) && oldColIdx >= 0 && oldColIdx < columns.length) {
                    acc[`${rowIdx}:${oldToNew[oldColIdx]}`] = value;
                } else {
                    acc[key] = value;
                }
                return acc;
            }, {});
            const nextNodeCellStyles = remapTableNodeCellStylesForColumnOrder(oldToNew);
            setTableColSel(nextIndex);
            updateTableRootFields({
                tableColumns: nextColumns,
                tableColumnWidths: order.map(idx => colSizes[idx]),
                tableHeaderRows: nextHeaderRows,
                tableHeaderMerges: [],
                tableColStyles: nextColStyles,
                tableHeaderCellStyles: nextHeaderCellStyles,
                tableNodeCellStyles: nextNodeCellStyles,
            });
            rows.forEach(node => {
                const fields: Partial<PlanNode> = {};
                if (node.tableCells) fields.tableCells = order.map(idx => node.tableCells?.[idx] ?? '');
                if (node.tableBars) {
                    fields.tableBars = node.tableBars.map(bar => ({
                        ...bar,
                        start: oldToNew[Math.max(0, Math.min(bar.start, columns.length - 1))],
                        end: oldToNew[Math.max(0, Math.min(bar.end, columns.length - 1))],
                    }));
                } else {
                    if (node.tableBarStart != null) fields.tableBarStart = oldToNew[Math.max(0, Math.min(node.tableBarStart, columns.length - 1))];
                    if (node.tableBarEnd != null) fields.tableBarEnd = oldToNew[Math.max(0, Math.min(node.tableBarEnd, columns.length - 1))];
                }
                if (Object.keys(fields).length) updateNodeFields(node.id, fields);
            });
        };
        const startTableRowReorder = (e: React.PointerEvent<HTMLDivElement>, fromIdx: number) => {
            e.stopPropagation();
            e.preventDefault();
            setTableHeaderCellSel(null);
            setTableHeaderCellSelecting(false);
            setTableColSel(null);
            setTableRowCellSel(null);
            setTableRowCellSelecting(false);
            setTableRowSel(fromIdx);
            const target = e.currentTarget as HTMLDivElement;
            target.setPointerCapture?.(e.pointerId);
            const startX = e.clientX;
            const startY = e.clientY;
            const startDrag = (ev: PointerEvent) => {
                const rect = (target.parentElement ?? target).getBoundingClientRect();
                const previewText = rows[fromIdx]?.content || '任务排期';
                tableReorderDragRef.current = { kind: 'row', fromIndex: fromIdx, previewText, previewWidth: rect.width, previewHeight: rect.height };
                setTableReorderDrop({ kind: 'row', toIndex: getRowDropIndex(ev) });
                setTableReorderPreview({ kind: 'row', text: previewText, x: ev.clientX + 12, y: ev.clientY + 12, width: rect.width, height: rect.height });
            };
            const onMove = (ev: PointerEvent) => {
                if (!tableReorderDragRef.current && (Math.abs(ev.clientX - startX) > 4 || Math.abs(ev.clientY - startY) > 4)) return;
                const drag = tableReorderDragRef.current;
                if (!drag) return;
                setTableReorderDrop({ kind: 'row', toIndex: getRowDropIndex(ev) });
                setTableReorderPreview({ kind: 'row', text: drag.previewText, x: ev.clientX + 12, y: ev.clientY + 12, width: drag.previewWidth, height: drag.previewHeight });
            };
            const onUp = (ev: PointerEvent) => {
                if (tableReorderHoldTimerRef.current != null) {
                    window.clearTimeout(tableReorderHoldTimerRef.current);
                    tableReorderHoldTimerRef.current = null;
                }
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                const drag = tableReorderDragRef.current;
                if (drag) reorderTableRow(drag.fromIndex, getRowDropIndex(ev));
                tableReorderDragRef.current = null;
                setTableReorderDrop(null);
                setTableReorderPreview(null);
            };
            tableReorderHoldTimerRef.current = window.setTimeout(() => startDrag(e.nativeEvent), 500);
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
        };
        const startTableColReorder = (e: React.PointerEvent<HTMLDivElement>, fromIdx: number) => {
            e.stopPropagation();
            e.preventDefault();
            setTableHeaderCellSel(null);
            setTableHeaderCellSelecting(false);
            setTableRowCellSel(null);
            setTableRowCellSelecting(false);
            setTableRowSel(null);
            setTableColSel(fromIdx);
            const target = e.currentTarget as HTMLDivElement;
            target.setPointerCapture?.(e.pointerId);
            const startX = e.clientX;
            const startY = e.clientY;
            const startDrag = (ev: PointerEvent) => {
                const rect = (target.parentElement ?? target).getBoundingClientRect();
                const previewText = headerRows[0]?.[fromIdx] || columns[fromIdx] || '列名';
                tableReorderDragRef.current = { kind: 'col', fromIndex: fromIdx, previewText, previewWidth: rect.width, previewHeight: rect.height };
                setTableReorderDrop({ kind: 'col', toIndex: getColDropIndex(ev) });
                setTableReorderPreview({ kind: 'col', text: previewText, x: ev.clientX + 12, y: ev.clientY + 12, width: rect.width, height: rect.height });
            };
            const onMove = (ev: PointerEvent) => {
                if (!tableReorderDragRef.current && (Math.abs(ev.clientX - startX) > 4 || Math.abs(ev.clientY - startY) > 4)) return;
                const drag = tableReorderDragRef.current;
                if (!drag) return;
                setTableReorderDrop({ kind: 'col', toIndex: getColDropIndex(ev) });
                setTableReorderPreview({ kind: 'col', text: drag.previewText, x: ev.clientX + 12, y: ev.clientY + 12, width: drag.previewWidth, height: drag.previewHeight });
            };
            const onUp = (ev: PointerEvent) => {
                if (tableReorderHoldTimerRef.current != null) {
                    window.clearTimeout(tableReorderHoldTimerRef.current);
                    tableReorderHoldTimerRef.current = null;
                }
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                const drag = tableReorderDragRef.current;
                if (drag) reorderTableCol(drag.fromIndex, getColDropIndex(ev));
                tableReorderDragRef.current = null;
                setTableReorderDrop(null);
                setTableReorderPreview(null);
            };
            tableReorderHoldTimerRef.current = window.setTimeout(() => startDrag(e.nativeEvent), 500);
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
        };
        const getHeaderRowDropIndex = (ev: PointerEvent): number => {
            const rect = tableContainerRef.current?.getBoundingClientRect();
            if (!rect) return 0;
            const sizes = isVertical ? headerRowHeights : headerRowHeights;
            const limit = sizes.reduce((sum, size) => sum + size, 0);
            const rel = isVertical
                ? Math.max(0, Math.min(limit, (ev.clientX - rect.left) / Math.max(scale, 0.01)))
                : Math.max(0, Math.min(limit, (ev.clientY - rect.top) / Math.max(scale, 0.01)));
            let cumulative = 0;
            for (let i = 0; i < sizes.length; i++) {
                if (rel < cumulative + sizes[i] / 2) return i;
                cumulative += sizes[i];
            }
            return sizes.length;
        };
        const reorderTableHeaderRow = (from: number, to: number) => {
            if (from === to || from < 0 || from >= headerRows.length || to < 0 || to > headerRows.length) return;
            const nextRows = normalizeHeaderRows();
            const [moved] = nextRows.splice(from, 1);
            if (!moved) return;
            nextRows.splice(to > from ? to - 1 : to, 0, moved);
            const nextHeights = [...headerRowHeights];
            const [movedHeight] = nextHeights.splice(from, 1);
            nextHeights.splice(to > from ? to - 1 : to, 0, movedHeight);
            const nextIndex = to > from ? to - 1 : to;
            const nextHeaderRowStyles = Object.entries(tableHeaderRowStyles).reduce<Record<string, TableLineStyle>>((acc, [key, value]) => {
                const oldIdx = Number(key);
                if (!Number.isInteger(oldIdx) || oldIdx < 0 || oldIdx >= headerRows.length) {
                    acc[key] = value;
                    return acc;
                }
                if (oldIdx === from) acc[nextIndex.toString()] = value;
                else if (from < nextIndex && oldIdx > from && oldIdx <= nextIndex) acc[(oldIdx - 1).toString()] = value;
                else if (from > nextIndex && oldIdx >= nextIndex && oldIdx < from) acc[(oldIdx + 1).toString()] = value;
                else acc[oldIdx.toString()] = value;
                return acc;
            }, {});
            if (nextRows.every((row, idx) => row === headerRows[idx])) return;
            updateTableRootFields({ tableHeaderRows: nextRows, tableHeaderRowHeights: nextHeights, tableHeaderMerges: [], tableHeaderRowStyles: nextHeaderRowStyles });
        };
        const startTableHeaderRowReorder = (e: React.PointerEvent<HTMLDivElement>, fromIdx: number) => {
            e.stopPropagation();
            e.preventDefault();
            setTableHeaderCellSel(null);
            setTableHeaderCellSelecting(false);
            setTableRowCellSel(null);
            setTableRowCellSelecting(false);
            setTableColSel(null);
            setTableRowSel(null);
            setTableHeaderRowSel(fromIdx);
            setTableHeaderRowCtxMenu(null);
            (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
            const target = e.currentTarget as HTMLDivElement;
            const startX = e.clientX;
            const startY = e.clientY;
            const startDrag = (ev: PointerEvent) => {
                const rect = (target.parentElement ?? target).getBoundingClientRect();
                const previewText = headerRows[fromIdx]?.find(Boolean) || (isVertical ? `阶段列 ${fromIdx + 1}` : `阶段行 ${fromIdx + 1}`);
                tableReorderDragRef.current = { kind: 'header-row', fromIndex: fromIdx, previewText, previewWidth: rect.width, previewHeight: rect.height };
                setTableReorderDrop({ kind: 'header-row', toIndex: getHeaderRowDropIndex(ev) });
                setTableReorderPreview({ kind: 'header-row', text: previewText, x: ev.clientX + 12, y: ev.clientY + 12, width: Math.min(rect.width, 360), height: rect.height });
            };
            const onMove = (ev: PointerEvent) => {
                if (!tableReorderDragRef.current && (Math.abs(ev.clientX - startX) > 4 || Math.abs(ev.clientY - startY) > 4)) return;
                const drag = tableReorderDragRef.current;
                if (!drag) return;
                setTableReorderDrop({ kind: 'header-row', toIndex: getHeaderRowDropIndex(ev) });
                setTableReorderPreview({ kind: 'header-row', text: drag.previewText, x: ev.clientX + 12, y: ev.clientY + 12, width: Math.min(drag.previewWidth, 360), height: drag.previewHeight });
            };
            const onUp = (ev: PointerEvent) => {
                if (tableReorderHoldTimerRef.current != null) {
                    window.clearTimeout(tableReorderHoldTimerRef.current);
                    tableReorderHoldTimerRef.current = null;
                }
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                const drag = tableReorderDragRef.current;
                if (drag) reorderTableHeaderRow(drag.fromIndex, getHeaderRowDropIndex(ev));
                else setTableHeaderRowSel(fromIdx);
                tableReorderDragRef.current = null;
                setTableReorderDrop(null);
                setTableReorderPreview(null);
            };
            tableReorderHoldTimerRef.current = window.setTimeout(() => startDrag(e.nativeEvent), 300);
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
        };
        const renderTableReorderHandle = (kind: 'row' | 'col', idx: number) => (
            <div
                className={`gp-table-reorder-handle is-${kind}`}
                onPointerDown={e => kind === 'row' ? startTableRowReorder(e, idx) : startTableColReorder(e, idx)}
                onContextMenu={e => kind === 'row' ? openTableRowMenu(e, idx) : openTableHeaderMenu(e, 0, idx)}
                title={kind === 'row' ? '拖拽排序行' : '拖拽排序列'}
            />
        );
        const renderTableReorderPreview = () => tableReorderPreview ? createPortal(
            <div
                className={`gp-table-reorder-preview is-${tableReorderPreview.kind}`}
                style={{ left: tableReorderPreview.x, top: tableReorderPreview.y, width: tableReorderPreview.width, minHeight: Math.min(tableReorderPreview.height, 72) }}
            >
                {tableReorderPreview.text}
            </div>,
            document.body
        ) : null;
        const renderTableReorderDropIndicator = () => {
            if (!tableReorderDrop) return null;
            const { kind, toIndex } = tableReorderDrop;
            if (kind === 'row') {
                if (isVertical) return <div className="gp-table-reorder-indicator is-x" style={{ left: stageLabelWidth + getOffset(rowSizes, toIndex), top: bodyOffset, height: colSizes.reduce((sum, height) => sum + height, 0) }} />;
                return <div className="gp-table-reorder-indicator is-y" style={{ top: topHeaderHeight + getOffset(rowSizes, toIndex) }} />;
            }
            if (kind === 'header-row') {
                if (isVertical) return <div className="gp-table-reorder-indicator is-x" style={{ left: getOffset(headerRowHeights, toIndex), top: 0, height: colSizes.reduce((sum, height) => sum + height, 0) }} />;
                return <div className="gp-table-reorder-indicator is-y" style={{ top: getOffset(headerRowHeights, toIndex) }} />;
            }
            if (isVertical) return <div className="gp-table-reorder-indicator is-y" style={{ left: 0, top: getOffset(colSizes, toIndex), width: stageLabelWidth + rowSizes.reduce((sum, w) => sum + w, 0) }} />;
            return <div className="gp-table-reorder-indicator is-x" style={{ left: 0 + getOffset(colSizes, toIndex) }} />;
        };
        const normalizeHeaderRows = (nextColumns = columns, sourceRows = headerRows) => {
            const nextRows = sourceRows.map(row => {
                const next = [...row];
                while (next.length < nextColumns.length) next.push('');
                return next.slice(0, nextColumns.length);
            });
            if (!nextRows.length) nextRows.push([...nextColumns]);
            nextRows[0] = nextColumns;
            return nextRows;
        };
        const insertTableRowsAt = (index: number, direction: 'before' | 'after', count: number) => {
            if (count < 1 || !activePlanId) return;
            const insertIndex = direction === 'before' ? index : index + 1;
            const newNodes: PlanNode[] = Array.from({ length: count }, (_item, idx) => ({
                id: `${Date.now()}_${idx}`,
                content: '新节点',
                children: [],
            }));
            const nextRows = [...rows];
            nextRows.splice(insertIndex, 0, ...newNodes);
            const nextHeights = [...rowSizes];
            nextHeights.splice(insertIndex, 0, ...Array(count).fill(defaultRowHeight));
            pendingFocusRef.current = newNodes[0]?.id;
            if (newNodes[0]) {
                setSelectedNodeId(newNodes[0].id);
                setSelectedNodeIds(new Set([newNodes[0].id]));
                setHoveredNodeId(null);
            }
            setTableRowCellSel(null);
            setTableRowCellSelecting(false);
            const nextRowStyles = { ...tableRowStyles };
            const nextRowHeaderCellStyles = { ...tableRowHeaderCellStyles };
            const nextNodeCellStyles = { ...tableNodeCellStyles };
            newNodes.forEach(newNode => {
                delete nextRowStyles[newNode.id];
                delete nextRowHeaderCellStyles[newNode.id];
                Object.keys(nextNodeCellStyles).forEach(key => {
                    if (key.startsWith(`tableNodeCell:${newNode.id}:`)) delete nextNodeCellStyles[key];
                });
            });
            updateTableRootFields({
                isTableRow: nextRows.some(row => row.id === plan.root.id) ? true : plan.root.isTableRow,
                children: nextRows.filter(row => row.id !== plan.root.id).map(row => ({ ...row, children: [] })),
                tableRowOrder: nextRows.map(row => row.id),
                tableRowHeights: nextHeights,
                tableRowMerges: [],
                tableRowStyles: nextRowStyles,
                tableRowHeaderCellStyles: nextRowHeaderCellStyles,
                tableNodeCellStyles: nextNodeCellStyles,
            });
        };
        const deleteTableRow = (rowIdx: number) => {
            const targetRow = rows[rowIdx];
            if (!targetRow) return;
            const label = targetRow.content || '该行';
            setGpDelete({
                title: '删除行',
                message: `确定要删除行「${label}」吗？该行的数据也会被一并删除。`,
                onConfirm: () => {
                    const nextRows = rows.filter((_row, idx) => idx !== rowIdx);
                    setTableRowCellSel(null);
                    setTableRowCellSelecting(false);
                    updateTableRootFields({
                        isTableRow: targetRow.id === plan.root.id ? false : plan.root.isTableRow,
                        children: nextRows.filter(row => row.id !== plan.root.id).map(row => ({ ...row, children: [] })),
                        tableRowOrder: nextRows.map(row => row.id),
                        tableRowHeights: rowSizes.filter((_height, idx) => idx !== rowIdx),
                        tableRowMerges: [],
                    });
                },
            });
        };
        const insertTableColumnsAt = (index: number, direction: 'before' | 'after', count: number) => {
            if (count < 1) return;
            const insertIndex = direction === 'before' ? index : index + 1;
            const nextColumns = [...columns];
            const newColumns = Array.from({ length: count }, (_item, idx) => `阶段 ${columns.length + idx + 1}`);
            nextColumns.splice(insertIndex, 0, ...newColumns);
            const sourceRows = normalizeHeaderRows();
            const nextRows = sourceRows.map((row, rowIndex) => {
                const next = [...row];
                next.splice(insertIndex, 0, ...newColumns.map((col, idx) => rowIndex === 0 ? col : `细分 ${insertIndex + idx + 1}`));
                return next;
            });
            const nextWidths = [...colSizes];
            nextWidths.splice(insertIndex, 0, ...Array(count).fill(defaultColWidth));
            const nextColStyles = Object.entries(tableColStyles).reduce<Record<string, TableLineStyle>>((acc, [key, value]) => {
                const idx = Number(key);
                if (!Number.isInteger(idx)) { acc[key] = value; return acc; }
                const nextIdx = idx >= insertIndex ? idx + count : idx;
                if (nextIdx < nextColumns.length) acc[nextIdx.toString()] = value;
                return acc;
            }, {});
            const nextHeaderCellStyles = Object.entries(tableHeaderCellStyles).reduce<Record<string, TableLineStyle>>((acc, [key, value]) => {
                const [rowKey, colKey] = key.split(':');
                const rowIdx = Number(rowKey);
                const colIdx = Number(colKey);
                if (Number.isInteger(rowIdx) && Number.isInteger(colIdx)) {
                    const nextColIdx = colIdx >= insertIndex ? colIdx + count : colIdx;
                    if (nextColIdx < nextColumns.length) acc[`${rowIdx}:${nextColIdx}`] = value;
                } else {
                    acc[key] = value;
                }
                return acc;
            }, {});
            const nextNodeCellStyles = remapTableNodeCellStylesForColumnInsert(insertIndex, count);
            updateTableRootFields({
                tableColumns: nextColumns,
                tableColumnWidths: nextWidths,
                tableHeaderRows: normalizeHeaderRows(nextColumns, nextRows),
                tableHeaderMerges: headerMerges.map(m => ({
                    ...m,
                    startCol: m.startCol >= insertIndex ? m.startCol + count : m.startCol,
                    endCol: m.endCol >= insertIndex ? m.endCol + count : m.endCol,
                })),
                tableColStyles: nextColStyles,
                tableHeaderCellStyles: nextHeaderCellStyles,
                tableNodeCellStyles: nextNodeCellStyles,
            });
            rows.forEach(node => {
                const fields: Partial<PlanNode> = {};
                if (node.tableCells) {
                    const nextCells = [...node.tableCells];
                    nextCells.splice(insertIndex, 0, ...Array(count).fill(''));
                    fields.tableCells = nextCells;
                }
                if (node.tableBars) {
                    fields.tableBars = node.tableBars.map(bar => ({
                        ...bar,
                        start: bar.start >= insertIndex ? bar.start + count : bar.start,
                        end: bar.end >= insertIndex ? bar.end + count : bar.end,
                    }));
                } else {
                    if (node.tableBarStart != null && node.tableBarStart >= insertIndex) fields.tableBarStart = node.tableBarStart + count;
                    if (node.tableBarEnd != null && node.tableBarEnd >= insertIndex) fields.tableBarEnd = node.tableBarEnd + count;
                }
                if (Object.keys(fields).length) updateNodeFields(node.id, fields);
            });
        };
        const insertTableColumnAfter = (colIndex: number) => insertTableColumnsAt(colIndex, 'after', 1);
        const deleteTableColumn = (colIdx: number) => {
            if (columns.length <= 1) return;
            const colLabel = columns[colIdx] || `第 ${colIdx + 1} 列`;
            setGpDelete({
                title: '删除列',
                message: `确定要删除列「${colLabel}」吗？该列的数据也会被一并删除。`,
                onConfirm: () => {
                    const nextColumns = columns.filter((_col, idx) => idx !== colIdx);
                    const nextWidths = colSizes.filter((_width, idx) => idx !== colIdx);
                    const nextRows = normalizeHeaderRows().map(row => row.filter((_cell, idx) => idx !== colIdx));
                    const nextMerges = headerMerges
                        .filter(m => !(m.startCol <= colIdx && colIdx <= m.endCol))
                        .map(m => ({
                            ...m,
                            startCol: m.startCol > colIdx ? m.startCol - 1 : m.startCol,
                            endCol: m.endCol > colIdx ? m.endCol - 1 : m.endCol,
                        }));
                    const nextColStyles = Object.entries(tableColStyles).reduce<Record<string, TableLineStyle>>((acc, [key, value]) => {
                        const idx = Number(key);
                        if (!Number.isInteger(idx) || idx === colIdx) return acc;
                        acc[(idx > colIdx ? idx - 1 : idx).toString()] = value;
                        return acc;
                    }, {});
                    const nextHeaderCellStyles = Object.entries(tableHeaderCellStyles).reduce<Record<string, TableLineStyle>>((acc, [key, value]) => {
                        const [rowKey, colKey] = key.split(':');
                        const rowIdx = Number(rowKey);
                        const oldColIdx = Number(colKey);
                        if (Number.isInteger(rowIdx) && Number.isInteger(oldColIdx)) {
                            if (oldColIdx === colIdx) return acc;
                            acc[`${rowIdx}:${oldColIdx > colIdx ? oldColIdx - 1 : oldColIdx}`] = value;
                        } else {
                            acc[key] = value;
                        }
                        return acc;
                    }, {});
                    const nextNodeCellStyles = remapTableNodeCellStylesForColumnDelete(colIdx);
                    updateTableRootFields({
                        tableColumns: nextColumns,
                        tableColumnWidths: nextWidths,
                        tableHeaderRows: normalizeHeaderRows(nextColumns, nextRows),
                        tableHeaderMerges: nextMerges,
                        tableColStyles: nextColStyles,
                        tableHeaderCellStyles: nextHeaderCellStyles,
                        tableNodeCellStyles: nextNodeCellStyles,
                    });
                    rows.forEach(node => {
                        const fields: Partial<PlanNode> = {};
                        if (node.tableCells) fields.tableCells = node.tableCells.filter((_cell, idx) => idx !== colIdx);
                        if (node.tableBars) {
                            fields.tableBars = node.tableBars.flatMap(bar => {
                                // 完全在被删列右侧：整体左移一位
                                if (bar.start > colIdx) {
                                    return [{ ...bar, start: bar.start - 1, end: bar.end - 1 }];
                                }
                                // 完全在被删列左侧：保持不变
                                if (bar.end < colIdx) {
                                    return [{ ...bar }];
                                }
                                // 触及/覆盖被删列：截断为左段与右段，右段整体左移一位
                                const leftSegment = bar.start <= colIdx - 1
                                    ? [{ ...bar, start: bar.start, end: colIdx - 1 }]
                                    : [];
                                const rightSegment = bar.end >= colIdx + 1
                                    ? [{ ...bar, start: colIdx, end: bar.end - 1 }]
                                    : [];
                                return [...leftSegment, ...rightSegment];
                            });
                        } else {
                            if (node.tableBarStart != null || node.tableBarEnd != null) {
                                let newStart = node.tableBarStart;
                                let newEnd = node.tableBarEnd;
                                // 完全在被删列右侧：整体左移一位
                                if (newStart != null && newStart > colIdx) newStart -= 1;
                                if (newEnd != null && newEnd > colIdx) newEnd -= 1;
                                // 触及/覆盖被删列：左边界左移一位，右边界左移一位；若区间失效则删除该条
                                if (newStart != null && newEnd != null && newStart > newEnd) {
                                    newStart = undefined;
                                    newEnd = undefined;
                                }
                                if (newStart != null) fields.tableBarStart = newStart;
                                if (newEnd != null) fields.tableBarEnd = newEnd;
                            }
                        }
                        if (Object.keys(fields).length) updateNodeFields(node.id, fields);
                    });
                },
            });
        };
        const updateTableHeaderCell = (rowIndex: number, colIndex: number, value: string) => {
            const nextRows = normalizeHeaderRows();
            if (!nextRows[rowIndex]) nextRows[rowIndex] = columns.map(() => '');
            nextRows[rowIndex][colIndex] = value;
            if (rowIndex === 0) updateTableRootFields({ tableColumns: nextRows[0].slice(0, columns.length), tableHeaderRows: nextRows });
            else updateTableRootFields({ tableHeaderRows: nextRows });
        };
        const updateTableCell = (nodeId: string, colIndex: number, value: string) => {
            const node = rows.find(row => row.id === nodeId);
            if (!node) return;
            const nextCells = [...(node.tableCells ?? [])];
            while (nextCells.length < columns.length) nextCells.push('');
            nextCells[colIndex] = value;
            updateNodeFields(nodeId, { tableCells: nextCells.slice(0, columns.length) });
        };
        const getTableCellTextEl = (nodeId: string, colIndex: number) => document.querySelector(`[data-table-cell-text-id="${nodeId}::${colIndex}"]`) as HTMLElement | null;
        const saveTableCellTextEl = (nodeId: string, colIndex: number) => {
            const el = getTableCellTextEl(nodeId, colIndex);
            if (!el) return;
            updateTableCell(nodeId, colIndex, el.innerHTML);
        };
        const formatTableLineText = (cmd: string, partial: Partial<TableLineStyle>) => {
            if (!tableLineStyleTarget) return;
            if (tableLineStyleTarget.type === 'nodeCell') {
                const [, nodeId, colKey] = tableLineStyleTarget.key.split(':');
                const colIndex = Number(colKey);
                const el = Number.isInteger(colIndex) ? getTableCellTextEl(nodeId, colIndex) : null;
                applyFormatToEditable(el, cmd, () => updateTableLineStyle(partial), () => saveTableCellTextEl(nodeId, colIndex));
                return;
            }
            updateTableLineStyle(partial);
        };
        const addTableHeaderRow = () => {
            const next = normalizeHeaderRows();
            next.push(new Array(columns.length).fill(''));
            updateTableRootFields({ tableHeaderRows: next });
        };
        const insertTableHeaderRowAt = (rowIndex: number, direction: 'before' | 'after') => {
            const insertAt = Math.max(1, direction === 'before' ? rowIndex : rowIndex + 1);
            const nextRows = normalizeHeaderRows();
            nextRows.splice(insertAt, 0, new Array(columns.length).fill(''));
            const nextHeights = [...headerRowHeights];
            nextHeights.splice(insertAt, 0, headerRowHeights[rowIndex] ?? defaultHeaderRowHeight);
            const nextHeaderRowStyles = Object.entries(tableHeaderRowStyles).reduce<Record<string, TableLineStyle>>((acc, [key, value]) => {
                const idx = Number(key);
                acc[Number.isInteger(idx) && idx >= insertAt ? (idx + 1).toString() : key] = value;
                return acc;
            }, {});
            updateTableRootFields({
                tableHeaderRows: nextRows,
                tableHeaderRowHeights: nextHeights,
                tableHeaderMerges: headerMerges.map(m => ({ ...m, rowIndex: m.rowIndex >= insertAt ? m.rowIndex + 1 : m.rowIndex })),
                tableHeaderRowStyles: nextHeaderRowStyles,
            });
        };
        const deleteTableHeaderRow = (rowIndex: number) => {
            if (rowIndex === 0 || headerRows.length <= 1) return;
            const nextHeaderRowStyles = Object.entries(tableHeaderRowStyles).reduce<Record<string, TableLineStyle>>((acc, [key, value]) => {
                const idx = Number(key);
                if (Number.isInteger(idx)) {
                    if (idx === rowIndex) return acc;
                    acc[(idx > rowIndex ? idx - 1 : idx).toString()] = value;
                } else {
                    acc[key] = value;
                }
                return acc;
            }, {});
            updateTableRootFields({
                tableHeaderRows: normalizeHeaderRows().filter((_row, idx) => idx !== rowIndex),
                tableHeaderRowHeights: headerRowHeights.filter((_height, idx) => idx !== rowIndex),
                tableHeaderMerges: headerMerges
                    .filter(m => m.rowIndex !== rowIndex)
                    .map(m => ({ ...m, rowIndex: m.rowIndex > rowIndex ? m.rowIndex - 1 : m.rowIndex })),
                tableHeaderRowStyles: nextHeaderRowStyles,
            });
        };
        const openTableLineStyleToolbar = (type: 'row' | 'col' | 'headerCell' | 'headerRow' | 'rowHeaderCell' | 'corner' | 'nodeCell', key: string, x: number, y: number) => {
            setTableLineStyleTarget({ type, key, x: Math.max(8, Math.min(x, window.innerWidth - 320)), y: Math.max(8, Math.min(y, window.innerHeight - 48)) });
            setTableLineStylePanel(null);
        };
        const currentTableLineStyle = (): TableLineStyle => {
            if (!tableLineStyleTarget) return {};
            if (tableLineStyleTarget.type === 'row') return tableRowStyles[tableLineStyleTarget.key] ?? {};
            if (tableLineStyleTarget.type === 'col') return tableColStyles[tableLineStyleTarget.key] ?? {};
            if (tableLineStyleTarget.type === 'headerRow') return tableHeaderRowStyles[tableLineStyleTarget.key] ?? {};
            if (tableLineStyleTarget.type === 'rowHeaderCell') return tableRowHeaderCellStyles[tableLineStyleTarget.key] ?? {};
            if (tableLineStyleTarget.type === 'corner') return plan.root.tableCornerStyle ?? {};
            if (tableLineStyleTarget.type === 'nodeCell') return tableNodeCellStyles[tableLineStyleTarget.key] ?? {};
            return tableHeaderCellStyles[tableLineStyleTarget.key] ?? {};
        };
        const updateTableLineStyle = (partial: Partial<TableLineStyle>) => {
            if (!tableLineStyleTarget) return;
            const { type, key } = tableLineStyleTarget;
            if (type === 'row') {
                updateTableRootFields({ tableRowStyles: { ...tableRowStyles, [key]: { ...(tableRowStyles[key] ?? {}), ...partial } } });
            } else if (type === 'col') {
                updateTableRootFields({ tableColStyles: { ...tableColStyles, [key]: { ...(tableColStyles[key] ?? {}), ...partial } } });
            } else if (type === 'headerRow') {
                updateTableRootFields({ tableHeaderRowStyles: { ...tableHeaderRowStyles, [key]: { ...(tableHeaderRowStyles[key] ?? {}), ...partial } } });
            } else if (type === 'rowHeaderCell') {
                updateTableRootFields({ tableRowHeaderCellStyles: { ...tableRowHeaderCellStyles, [key]: { ...(tableRowHeaderCellStyles[key] ?? {}), ...partial } } });
            } else if (type === 'corner') {
                updateTableRootFields({ tableCornerStyle: { ...(plan.root.tableCornerStyle ?? {}), ...partial } });
            } else if (type === 'nodeCell') {
                updateTableRootFields({ tableNodeCellStyles: { ...tableNodeCellStyles, [key]: { ...(tableNodeCellStyles[key] ?? {}), ...partial } } });
            } else {
                updateTableRootFields({ tableHeaderCellStyles: { ...tableHeaderCellStyles, [key]: { ...(tableHeaderCellStyles[key] ?? {}), ...partial } } });
            }
        };
        const renderTableLineStyleToolbar = () => {
            if (!tableLineStyleTarget) return null;
            const s = currentTableLineStyle();
            const panelBg = isDark ? '#1e2340' : '#ffffff';
            const panelBorder = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.1)';
            const colorRows = [NODE_COLORS.slice(0, 9), NODE_COLORS.slice(9)];
            const fillColor = s.backgroundColor;
            const borderColor = s.borderColor;
            const bgOpacity = s.bgOpacity ?? 100;
            const borderOpacity = s.borderOpacity ?? 100;
            const textOpacity = s.textOpacity ?? 100;
            const fontSizeVal = s.fontSize || 14;
            const borderStyleVal = s.borderStyle || 'solid';
            const textAlignVal = s.textAlign || 'center';
            const TB_BTN: React.CSSProperties = {
                height: 28, padding: '0 7px', borderRadius: 6,
                borderWidth: 1, borderStyle: 'solid', borderColor: 'transparent',
                background: 'transparent', cursor: 'pointer', display: 'flex', boxSizing: 'border-box',
                alignItems: 'center', justifyContent: 'center', gap: 3, color: 'var(--text-color)', fontSize: 12, outline: 'none',
            };
            const TB_BTN_ACTIVE: React.CSSProperties = { ...TB_BTN, borderColor: 'var(--primary-color)', background: 'var(--active-bg)' };
            const PANEL_STYLE: React.CSSProperties = {
                position: 'absolute', top: 'calc(100% + 6px)', left: 0,
                zIndex: 2147483647, background: panelBg, border: `1px solid ${panelBorder}`, borderRadius: 10,
                boxShadow: '0 8px 24px rgba(0,0,0,0.15)', padding: 12, minWidth: 180,
            };
            const labelStyle: React.CSSProperties = { fontSize: 10, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 5 };
            const handleColorPick = (which: 'fill' | 'border' | 'text', color: string | null) => {
                if (which === 'border') updateTableLineStyle({ borderColor: color === null ? 'transparent' : (color || undefined) });
                else if (which === 'text') updateTableLineStyle({ textColor: color === null ? undefined : (color || undefined) });
                else updateTableLineStyle({ backgroundColor: color === null ? undefined : (color || undefined) });
            };
            const renderColorPanel = (which: 'fill' | 'border' | 'text') => {
                const sliderBg = isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.1)';
                const current = which === 'fill' ? fillColor : which === 'border' ? borderColor : s.textColor;
                const opacity = which === 'fill' ? bgOpacity : which === 'border' ? borderOpacity : textOpacity;
                const setOpacity = (pct: number) => updateTableLineStyle(which === 'fill' ? { bgOpacity: pct } : which === 'border' ? { borderOpacity: pct } : { textOpacity: pct });
                return (
                    <div style={PANEL_STYLE} onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                        <div style={labelStyle}>{which === 'fill' ? '填充颜色' : which === 'border' ? '线条颜色' : '文字颜色'}</div>
                        {colorRows.map((row, ri) => (
                            <div key={ri} style={{ display: 'flex', gap: 3, marginBottom: 3 }}>
                                {row.map((c, ci) => (
                                    <div key={ci} className="gp-timeline-color-swatch"
                                        title={c === null ? (which === 'fill' ? '默认（背景色）' : which === 'border' ? '默认（边框）' : '默认（文字色）') : c}
                                        style={{ background: c || (which === 'text' ? 'linear-gradient(135deg, transparent 45%, var(--text-color) 46%, var(--text-color) 54%, transparent 55%)' : 'transparent'), border: (c === null ? !current || current === 'transparent' : current === c) ? '2px solid var(--primary-color)' : '1.5px solid rgba(0,0,0,0.15)', outline: (c === null ? !current || current === 'transparent' : current === c) ? '1px solid var(--primary-color)' : undefined, outlineOffset: (c === null ? !current || current === 'transparent' : current === c) ? 1 : undefined }}
                                        onClick={() => handleColorPick(which, c)}>
                                        {c === null && <span />}
                                    </div>
                                ))}
                            </div>
                        ))}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
                            <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>自定义</span>
                            <input type="color" value={current || (which === 'text' ? '#000000' : which === 'fill' ? '#ffffff' : '#3498db')}
                                onChange={e => handleColorPick(which, e.target.value)}
                                style={{ width: 22, height: 18, border: 'none', padding: 0, borderRadius: 3, cursor: 'pointer' }}
                            />
                        </div>
                        <div style={{ marginTop: 8 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', ...labelStyle, marginBottom: 6 }}><span>{which === 'text' ? '文字不透明度' : '不透明度'}</span><span>{opacity}%</span></div>
                            <div
                                style={{ height: 4, borderRadius: 2, background: sliderBg, cursor: 'pointer', position: 'relative', userSelect: 'none' }}
                                onPointerDown={e => {
                                    e.stopPropagation(); e.preventDefault();
                                    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    setOpacity(Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100))));
                                }}
                                onPointerMove={e => {
                                    if (e.buttons !== 1) return;
                                    e.stopPropagation();
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    setOpacity(Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100))));
                                }}
                                onPointerUp={e => { (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId); }}
                            >
                                <div style={{ height: '100%', width: `${opacity}%`, background: 'var(--primary-color)', borderRadius: 2, pointerEvents: 'none' }} />
                                <div style={{ position: 'absolute', top: '50%', left: `${opacity}%`, transform: 'translate(-50%, -50%)', width: 10, height: 10, borderRadius: '50%', background: 'var(--primary-color)', border: '2px solid #fff', boxShadow: '0 1px 3px rgba(0,0,0,0.3)', pointerEvents: 'none' }} />
                            </div>
                        </div>
                        {which === 'border' && (
                            <>
                                <div style={{ ...labelStyle, marginTop: 8 }}>线条粗细</div>
                                <div style={{ display: 'flex', gap: 4 }}>
                                    {[1, 2, 3, 4].map(w => (
                                        <button key={w} onClick={() => updateTableLineStyle({ borderWidth: w })}
                                            style={{ flex: 1, minWidth: 0, padding: '5px 0', borderRadius: 4, border: '1px solid', fontSize: 10, cursor: 'pointer', borderColor: (s.borderWidth ?? 2) === w ? 'var(--primary-color)' : 'var(--border-color)', background: (s.borderWidth ?? 2) === w ? 'var(--active-bg)' : 'transparent', color: 'var(--text-color)' }}>
                                            {w}px
                                        </button>
                                    ))}
                                </div>
                                <div style={{ ...labelStyle, marginTop: 8 }}>线条样式</div>
                                <div style={{ display: 'flex', gap: 4 }}>
                                    {([['solid','——'],['dashed','- - -'],['dotted','· · ·']] as const).map(([v, icon]) => (
                                        <button key={v} onClick={() => updateTableLineStyle({ borderStyle: v })}
                                            style={{ flex: 1, minWidth: 0, padding: '3px 8px', borderRadius: 4, border: '1px solid', fontSize: 10, cursor: 'pointer', letterSpacing: 1, borderColor: borderStyleVal === v ? 'var(--primary-color)' : 'var(--border-color)', background: borderStyleVal === v ? 'var(--active-bg)' : 'transparent', color: 'var(--text-color)' }}>{icon}</button>
                                    ))}
                                </div>
                            </>
                        )}
                    </div>
                );
            };
            return createPortal(
                <div className="node-toolbar-float gp-table-line-style-toolbar" onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()} style={{ position: 'fixed', left: tableLineStyleTarget.x, top: tableLineStyleTarget.y, transform: 'none', bottom: 'auto', zIndex: 2147483647, background: panelBg, border: `1px solid ${panelBorder}` }}>
                    {(['fill', 'border', 'text'] as const).map(kind => (
                        <div key={kind} style={{ position: 'relative', width: 'fit-content' }}>
                            <button style={tableLineStylePanel === kind ? TB_BTN_ACTIVE : TB_BTN} onClick={() => setTableLineStylePanel(p => p === kind ? null : kind)} title={kind === 'fill' ? '填充颜色' : kind === 'border' ? '线条颜色' : '文字颜色'}>
                                {kind === 'fill' ? <span style={{ width: 14, height: 14, borderRadius: '50%', display: 'inline-block', flexShrink: 0, background: resolveFillColor(fillColor, bgOpacity, !!isDark), border: '1.5px solid var(--border-color)' }} />
                                    : kind === 'border' ? <span style={{ width: 18, height: 3, borderRadius: 2, display: 'inline-block', flexShrink: 0, background: borderColor && borderColor !== 'transparent' ? hexToRgba(borderColor, borderOpacity) : 'var(--primary-color)' }} />
                                    : <span style={{ fontSize: 13, fontWeight: 700, lineHeight: 1, color: s.textColor || undefined }}>A</span>}
                                <span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                            </button>
                            {tableLineStylePanel === kind && renderColorPanel(kind)}
                        </div>
                    ))}
                    <div style={{ width: 1, height: 16, background: 'var(--border-color)', margin: '0 2px', flexShrink: 0 }} />
                    <div style={{ position: 'relative' }}>
                        <button style={tableLineStylePanel === 'size' ? TB_BTN_ACTIVE : TB_BTN} onClick={() => setTableLineStylePanel(p => p === 'size' ? null : 'size')} title="字号">
                            <span style={{ minWidth: 20, textAlign: 'center', fontSize: 11, lineHeight: 1 }}>{fontSizeVal}</span><span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                        </button>
                        {tableLineStylePanel === 'size' && (
                            <div style={{ ...PANEL_STYLE, minWidth: 90 }} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                                {[12, 14, 16, 18, 20, 24].map(sz => (
                                    <div key={sz} onClick={() => { updateTableLineStyle({ fontSize: sz }); setTableLineStylePanel(null); }} style={{ padding: '5px 12px', cursor: 'pointer', borderRadius: 6, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: fontSizeVal === sz ? 'var(--active-bg)' : 'transparent', color: fontSizeVal === sz ? 'var(--primary-color)' : 'var(--text-color)', fontWeight: fontSizeVal === sz ? 700 : 400 }}><span>{sz}</span>{fontSizeVal === sz && <span style={{ fontSize: 10 }}>✓</span>}</div>
                                ))}
                            </div>
                        )}
                    </div>
                    <div style={{ position: 'relative' }}>
                        <button style={tableLineStylePanel === 'format' ? TB_BTN_ACTIVE : TB_BTN} onClick={() => setTableLineStylePanel(p => p === 'format' ? null : 'format')} title="格式"><span style={{ fontSize: 13, lineHeight: 1 }}>≡</span><span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span></button>
                        {tableLineStylePanel === 'format' && (
                            <div style={PANEL_STYLE} onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                                <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
                                    <button onMouseDown={e => e.preventDefault()} onClick={() => formatTableLineText('bold', { fontWeight: s.fontWeight === 'bold' ? 'normal' : 'bold' })} style={{ width: 28, height: 28, borderRadius: 6, border: '1px solid var(--border-color)', background: s.fontWeight === 'bold' ? 'var(--active-bg)' : 'var(--hover-bg)', cursor: 'pointer', fontSize: 12, color: 'var(--text-color)', outline: 'none', fontWeight: 700 }}>B</button>
                                    <button onMouseDown={e => e.preventDefault()} onClick={() => formatTableLineText('italic', { fontStyle: s.fontStyle === 'italic' ? 'normal' : 'italic' })} style={{ width: 28, height: 28, borderRadius: 6, border: '1px solid var(--border-color)', background: s.fontStyle === 'italic' ? 'var(--active-bg)' : 'var(--hover-bg)', cursor: 'pointer', fontSize: 12, color: 'var(--text-color)', outline: 'none', fontStyle: 'italic' }}>I</button>
                                    <button onMouseDown={e => e.preventDefault()} onClick={() => formatTableLineText('underline', { textDecoration: s.textDecoration === 'underline' ? 'none' : 'underline' })} style={{ width: 28, height: 28, borderRadius: 6, border: '1px solid var(--border-color)', background: s.textDecoration === 'underline' ? 'var(--active-bg)' : 'var(--hover-bg)', cursor: 'pointer', fontSize: 12, color: 'var(--text-color)', outline: 'none', textDecoration: 'underline' }}>U</button>
                                    <button onMouseDown={e => e.preventDefault()} onClick={() => formatTableLineText('strikeThrough', { textDecoration: s.textDecoration === 'line-through' ? 'none' : 'line-through' })} style={{ width: 28, height: 28, borderRadius: 6, border: '1px solid var(--border-color)', background: s.textDecoration === 'line-through' ? 'var(--active-bg)' : 'var(--hover-bg)', cursor: 'pointer', fontSize: 12, color: 'var(--text-color)', outline: 'none', textDecoration: 'line-through' }}>S</button>
                                </div>
                                <div style={{ ...labelStyle }}>对齐方式</div>
                                <div style={{ display: 'flex', gap: 4 }}>
                                    {([['left', <AlignLeft size={13} />,'左对齐'],['center', <AlignCenter size={13} />,'居中'],['right', <AlignRight size={13} />,'右对齐']] as const).map(([v, icon, title]) => (
                                        <button key={v} title={title} onClick={() => updateTableLineStyle({ textAlign: v })} style={{ width: 36, height: 28, borderRadius: 6, border: '1px solid', cursor: 'pointer', fontSize: 14, color: 'var(--text-color)', outline: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', borderColor: textAlignVal === v ? 'var(--primary-color)' : 'var(--border-color)', background: textAlignVal === v ? 'var(--active-bg)' : 'transparent' }}>{icon}</button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                </div>,
                document.body
            );
        };
        const getTableInlineInsertAmount = () => Math.max(1, Math.min(50, parseInt(tableInlineInsertCount, 10) || 1));
        const renderTableInlineInsertAction = (prefix: string, unit: string, onConfirm: () => void) => (
            <button className="gp-table-ctx-insert-action" onClick={onConfirm}>
                <span>{prefix}</span>
                <input
                    type="number"
                    min={1}
                    max={50}
                    value={tableInlineInsertCount}
                    onMouseDown={e => e.stopPropagation()}
                    onClick={e => e.stopPropagation()}
                    onChange={e => setTableInlineInsertCount(e.target.value)}
                    onKeyDown={e => e.stopPropagation()}
                />
                <span>{unit}</span>
            </button>
        );
        const renderTableCornerContextMenu = () => {
            if (!tableCornerCtxMenu) return null;
            return createPortal(
                <div
                    className="gp-table-ctx-menu"
                    style={{ left: tableCornerCtxMenu.x, top: tableCornerCtxMenu.y }}
                    onMouseDown={e => e.stopPropagation()}
                    onClick={e => e.stopPropagation()}
                    onMouseLeave={() => setTableCornerCtxMenu(null)}
                >
                    <button onClick={() => {
                        openTableLineStyleToolbar('corner', 'corner', tableCornerCtxMenu.x, tableCornerCtxMenu.y);
                        setTableCornerCtxMenu(null);
                    }}>单元格样式</button>
                    <button onClick={() => setTableCornerCtxMenu(null)}>取消</button>
                </div>,
                document.body
            );
        };
        // 纵向视图已移除顶部列头，corner 菜单暂不需要
        // const openTableCornerMenu = (e: React.MouseEvent) => {
        //     e.preventDefault();
        //     e.stopPropagation();
        //     setTableCornerCtxMenu({ x: e.clientX + 7, y: e.clientY + 6 });
        // };
        const renderTableHeaderContextMenu = () => {
            if (!tableHeaderCtxMenu) return null;
            const merge = getMergeInfo(tableHeaderCtxMenu.rowIndex, tableHeaderCtxMenu.colIndex);
            const start = merge ? merge.startCol : tableHeaderCtxMenu.colIndex;
            const end = merge ? merge.endCol : tableHeaderCtxMenu.colIndex;
            const sel = getHeaderSelRange();
            const selSpansMultiple = !!sel && sel.rowIndex === tableHeaderCtxMenu.rowIndex && sel.endCol > sel.startCol;
            const colIsSelected = tableColSel === tableHeaderCtxMenu.colIndex;
            const showColStyle = colIsSelected || !!tableHeaderCtxMenu.forceColStyle;
            return createPortal(
                <div
                    className="gp-table-ctx-menu"
                    style={{ left: tableHeaderCtxMenu.x, top: tableHeaderCtxMenu.y }}
                    onMouseDown={e => e.stopPropagation()}
                    onClick={e => e.stopPropagation()}
                    onMouseLeave={() => setTableHeaderCtxMenu(null)}
                >
                    {showColStyle ? (
                        <button onClick={() => {
                            openTableLineStyleToolbar('col', tableHeaderCtxMenu.colIndex.toString(), tableHeaderCtxMenu.x, tableHeaderCtxMenu.y);
                            setTableHeaderCtxMenu(null);
                        }}>{isVertical ? '行样式' : '列样式'}</button>
                    ) : (
                        <button onClick={() => {
                            openTableLineStyleToolbar('headerCell', headerCellStyleKey(tableHeaderCtxMenu.rowIndex, tableHeaderCtxMenu.colIndex), tableHeaderCtxMenu.x, tableHeaderCtxMenu.y);
                            setTableHeaderCtxMenu(null);
                        }}>单元格样式</button>
                    )}
                    {selSpansMultiple && sel ? (
                        <button onClick={() => {
                            mergeHeaderCells(sel.rowIndex, sel.startCol, sel.endCol);
                            setTableHeaderCellSel(null);
                            setTableHeaderCtxMenu(null);
                        }}>合并选中单元格</button>
                    ) : end < columns.length - 1 ? (
                        <button onClick={() => {
                            mergeHeaderCells(tableHeaderCtxMenu.rowIndex, start, end + 1);
                            setTableHeaderCtxMenu(null);
                        }}>{isVertical ? '向下合并' : '向右合并'}</button>
                    ) : null}
                    {merge && (
                        <button onClick={() => {
                            splitHeaderCell(tableHeaderCtxMenu.rowIndex, tableHeaderCtxMenu.colIndex);
                            setTableHeaderCtxMenu(null);
                        }}>拆分单元格</button>
                    )}
                    {renderTableInlineInsertAction(isVertical ? '向上插入' : '向左插入', isVertical ? '行' : '列', () => {
                        insertTableColumnsAt(tableHeaderCtxMenu.colIndex, 'before', getTableInlineInsertAmount());
                        setTableHeaderCtxMenu(null);
                    })}
                    {renderTableInlineInsertAction(isVertical ? '向下插入' : '向右插入', isVertical ? '行' : '列', () => {
                        insertTableColumnsAt(tableHeaderCtxMenu.colIndex, 'after', getTableInlineInsertAmount());
                        setTableHeaderCtxMenu(null);
                    })}
                    {columns.length > 1 && (
                        <button className="is-danger" onClick={() => {
                            deleteTableColumn(tableHeaderCtxMenu.colIndex);
                            setTableHeaderCtxMenu(null);
                        }}>{isVertical ? '删除该行' : '删除该列'}</button>
                    )}
                    <button onClick={() => setTableHeaderCtxMenu(null)}>取消</button>
                </div>,
                document.body
            );
        };
        const openTableHeaderMenu = (e: React.MouseEvent, rowIndex: number, colIndex: number, forceColStyle = false) => {
            e.preventDefault();
            e.stopPropagation();
            const isColHandle = forceColStyle || !!(e.target as HTMLElement).closest('.gp-table-reorder-handle, .gp-table-resize-handle');
            if (isColHandle) {
                setTableHeaderCellSel(null);
                setTableHeaderCellSelecting(false);
                setTableRowCellSel(null);
                setTableRowCellSelecting(false);
                setTableRowSel(null);
                setTableColSel(colIndex);
            } else {
                setTableColSel(null);
                setTableRowSel(null);
            }
            setTableInlineInsertCount('1');
            setTableHeaderCtxMenu({ rowIndex, colIndex, x: e.clientX + 7, y: e.clientY + 6, forceColStyle });
        };
        const openTableHeaderRowMenu = (e: React.MouseEvent, rowIndex: number) => {
            e.preventDefault();
            e.stopPropagation();
            setTableHeaderCellSel(null);
            setTableHeaderCellSelecting(false);
            setTableColSel(null);
            setTableRowSel(null);
            setTableHeaderRowSel(rowIndex);
            setTableHeaderRowCtxMenu({ rowIndex, x: e.clientX + 7, y: e.clientY + 6 });
        };
        const renderTableHeaderRowContextMenu = () => {
            if (!tableHeaderRowCtxMenu) return null;
            const rowIndex = tableHeaderRowCtxMenu.rowIndex;
            return createPortal(
                <div
                    className="gp-table-ctx-menu"
                    style={{ left: tableHeaderRowCtxMenu.x, top: tableHeaderRowCtxMenu.y }}
                    onMouseDown={e => e.stopPropagation()}
                    onClick={e => e.stopPropagation()}
                    onMouseLeave={() => setTableHeaderRowCtxMenu(null)}
                >
                    <button onClick={() => {
                        openTableLineStyleToolbar('headerRow', rowIndex.toString(), tableHeaderRowCtxMenu.x, tableHeaderRowCtxMenu.y);
                        setTableHeaderRowCtxMenu(null);
                    }}>{isVertical ? '列样式' : '行样式'}</button>
                    <button onClick={() => {
                        insertTableHeaderRowAt(rowIndex, 'before');
                        setTableHeaderRowCtxMenu(null);
                    }}>{isVertical ? '向左插入阶段列' : '向上插入阶段行'}</button>
                    <button onClick={() => {
                        insertTableHeaderRowAt(rowIndex, 'after');
                        setTableHeaderRowCtxMenu(null);
                    }}>{isVertical ? '向右插入阶段列' : '向下插入阶段行'}</button>
                    {rowIndex > 0 && headerRows.length > 1 && (
                        <button className="is-danger" onClick={() => {
                            setTableHeaderRowCtxMenu(null);
                            setGpDelete({
                                title: isVertical ? '删除阶段列' : '删除阶段行',
                                message: `确定要删除「${headerRows[rowIndex]?.join(' · ') || `阶段 ${rowIndex + 1}`}」吗？此操作不可撤销。`,
                                onConfirm: () => deleteTableHeaderRow(rowIndex),
                            });
                        }}>{isVertical ? '删除该阶段列' : '删除该阶段行'}</button>
                    )}
                    <button onClick={() => setTableHeaderRowCtxMenu(null)}>取消</button>
                </div>,
                document.body
            );
        };
        const openTableRowMenu = (e: React.MouseEvent, rowIdx: number) => {
            e.preventDefault();
            e.stopPropagation();
            const isRowHandle = !!(e.target as HTMLElement).closest('.gp-table-reorder-handle, .gp-table-resize-handle');
            setTableHeaderCellSel(null);
            setTableHeaderCellSelecting(false);
            setTableColSel(null);
            if (isRowHandle) {
                setTableRowCellSel(null);
                setTableRowCellSelecting(false);
                setTableRowSel(rowIdx);
            } else {
                setTableRowSel(null);
            }
            setTableInlineInsertCount('1');
            setTableRowCtxMenu({ rowIdx, x: e.clientX + 6, y: e.clientY + 6 });
        };
        const renderTableRowContextMenu = () => {
            if (!tableRowCtxMenu) return null;
            const rowIdx = tableRowCtxMenu.rowIdx;
            const rowSel = isVertical ? getVerticalRowHeaderSelRange() : getRowCellSelRange();
            const rowIsSelected = isTableRowSelected(rowIdx);
            const rowSelSpansMultiple = !!rowSel && rowIdx >= rowSel.startRow && rowIdx <= rowSel.endRow && rowSel.endRow > rowSel.startRow;
            const rowMerge = getRowMergeFor(rowIdx);
            return createPortal(
                <div
                    className="gp-table-ctx-menu"
                    style={{ left: tableRowCtxMenu.x, top: tableRowCtxMenu.y }}
                    onMouseDown={e => e.stopPropagation()}
                    onClick={e => e.stopPropagation()}
                    onMouseLeave={() => setTableRowCtxMenu(null)}
                >
                    {rows[rowIdx] && rowIsSelected ? (
                        <button onClick={() => {
                            openTableLineStyleToolbar('row', rows[rowIdx].id, tableRowCtxMenu.x, tableRowCtxMenu.y);
                            setTableRowCtxMenu(null);
                        }}>{isVertical ? '列样式' : '行样式'}</button>
                    ) : rows[rowIdx] && (
                        <button onClick={() => {
                            openTableLineStyleToolbar('rowHeaderCell', rows[rowIdx].id, tableRowCtxMenu.x, tableRowCtxMenu.y);
                            setTableRowCtxMenu(null);
                        }}>单元格样式</button>
                    )}
                    {renderTableInlineInsertAction(isVertical ? '向左插入' : '向上插入', isVertical ? '列' : '行', () => {
                        insertTableRowsAt(rowIdx, 'before', getTableInlineInsertAmount());
                        setTableRowCtxMenu(null);
                    })}
                    {renderTableInlineInsertAction(isVertical ? '向右插入' : '向下插入', isVertical ? '列' : '行', () => {
                        insertTableRowsAt(rowIdx, 'after', getTableInlineInsertAmount());
                        setTableRowCtxMenu(null);
                    })}
                    {rowSelSpansMultiple && rowSel && (
                        <button onClick={() => {
                            mergeRowCells(rowSel.startRow, rowSel.endRow);
                            setTableRowCellSel(null);
                            setTableRowCellSelecting(false);
                            setTableRowCtxMenu(null);
                        }}>{isVertical ? '合并列头' : '合并行头'}</button>
                    )}
                    {rowMerge && !rowSelSpansMultiple && (
                        <button onClick={() => {
                            splitRowCell(rowIdx);
                            setTableRowCtxMenu(null);
                        }}>{isVertical ? '拆分列头' : '拆分行头'}</button>
                    )}
                    {rows[rowIdx] && (
                        <button className="is-danger" onClick={() => {
                            deleteTableRow(rowIdx);
                            setTableRowCtxMenu(null);
                        }}>{isVertical ? '删除该列' : '删除该行'}</button>
                    )}
                    <button onClick={() => setTableRowCtxMenu(null)}>取消</button>
                </div>,
                document.body
            );
        };
        const renderTableNodeContextMenu = () => {
            if (!tableNodeCtxMenu) return null;
            const { rowIdx, colIdx } = tableNodeCtxMenu;
            const row = rows[rowIdx];
            if (!row) return null;
            const nodeKey = `tableNodeCell:${row.id}:${colIdx}`;
            return createPortal(
                <div
                    className="gp-table-ctx-menu"
                    style={{ left: tableNodeCtxMenu.x, top: tableNodeCtxMenu.y }}
                    onMouseDown={e => e.stopPropagation()}
                    onClick={e => e.stopPropagation()}
                    onMouseLeave={() => setTableNodeCtxMenu(null)}
                >
                    <button onClick={() => {
                        openTableLineStyleToolbar('nodeCell', nodeKey, tableNodeCtxMenu.x, tableNodeCtxMenu.y);
                        setTableNodeCtxMenu(null);
                    }}>单元格样式</button>
                    <button onClick={() => setTableNodeCtxMenu(null)}>取消</button>
                </div>,
                document.body
            );
        };
        const addTableRowAfter = (targetNodeId: string) => {
            if (!activePlanId) return;
            const newNode: PlanNode = {
                id: Date.now().toString(),
                content: '新节点',
                children: [],
            };
            // 在已排序的 rows 中定位目标行，把新行插入其下方
            const order = [...rows.map(row => row.id)];
            const targetPos = targetNodeId === plan.root.id ? -1 : order.indexOf(targetNodeId);
            order.splice(targetPos + 1, 0, newNode.id);
            // 同步插入行宽/行高，沿用目标行尺寸或当前视图默认尺寸
            const heights = [...rowSizes];
            const newHeight = targetPos >= 0 && targetPos < heights.length ? heights[targetPos] : defaultRowHeight;
            heights.splice(targetPos + 1, 0, newHeight);
            pendingFocusRef.current = newNode.id;
            setSelectedNodeId(newNode.id);
            setSelectedNodeIds(new Set([newNode.id]));
            setHoveredNodeId(null);
            setTableRowCellSel(null);
            setTableRowCellSelecting(false);
            setPlans(prevPlans => prevPlans.map(p => {
                if (p.id !== activePlanId) return p;
                const nextRowStyles = { ...(p.root.tableRowStyles ?? {}) };
                const nextRowHeaderCellStyles = { ...(p.root.tableRowHeaderCellStyles ?? {}) };
                const nextNodeCellStyles = Object.entries(p.root.tableNodeCellStyles ?? {}).reduce<Record<string, TableLineStyle>>((acc, [key, value]) => {
                    return key.startsWith(`tableNodeCell:${newNode.id}:`) ? acc : { ...acc, [key]: value };
                }, {});
                delete nextRowStyles[newNode.id];
                delete nextRowHeaderCellStyles[newNode.id];
                return {
                    ...p,
                    root: {
                        ...p.root,
                        children: [...flatRows.filter(n => n.id !== plan.root.id).map(n => ({ ...n, children: [] })), newNode],
                        tableRowOrder: order,
                        tableRowHeights: heights,
                        tableRowMerges: [],
                        tableRowStyles: nextRowStyles,
                        tableRowHeaderCellStyles: nextRowHeaderCellStyles,
                        tableNodeCellStyles: nextNodeCellStyles,
                    }
                };
            }));
        };

        // 任意甘特图右键菜单打开时，隐藏所有插入按钮，避免其最高层级遮挡/干扰菜单
        const tableCtxMenuOpen = !!(tableRowCtxMenu || tableHeaderCtxMenu || tableHeaderRowCtxMenu || tableCornerCtxMenu);

        if (isVertical) {
            const gridHeight = colSizes.reduce((sum, height) => sum + height, 0);
            const gridWidth = rowSizes.reduce((sum, width) => sum + width, 0);
            return (
                <div ref={tableContainerRef} className="gp-table-container is-vertical" onMouseDown={e => { e.stopPropagation(); setTableRowCtxMenu(null); setTableHeaderCtxMenu(null); setTableHeaderRowCtxMenu(null); setTableHeaderCellSel(null); setTableColSel(null); setTableRowSel(null); setTableRowCellSel(null); setTableNodeCellSel(null); setSelectedTableBar(null); }} onMouseUp={() => { setTableHeaderCellSelecting(false); setTableRowCellSelecting(false); setTableNodeCellSelecting(false); }} onClick={e => { e.stopPropagation(); setSelectedTableBar(null); }}>
                    {renderTableCornerContextMenu()}
                    {renderTableHeaderContextMenu()}
                    {renderTableHeaderRowContextMenu()}
                    {renderTableRowContextMenu()}
                    {renderTableNodeContextMenu()}
                    {renderTableLineStyleToolbar()}
                    {renderTableResizeGuide()}
                    {renderTableReorderDropIndicator()}
                    {renderTableReorderPreview()}
                    {(() => {
                        const rect = tableContainerRef.current?.getBoundingClientRect();
                        if (!rect) return null;
                        return createPortal(
                            <button className="gp-table-divider-add-btn" style={{ position: 'fixed', left: rect.left + stageLabelWidth - 8, top: rect.top - 8, zIndex: 2147483647, display: tableCtxMenuOpen ? 'none' : 'block' }} onMouseDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); addTableHeaderRow(); }} title="新增阶段列">+</button>,
                            document.body
                        );
                    })()}
                    <div className="gp-table-left-border-line" style={{ left: stageLabelWidth, top: 0, height: '100%', display: 'flex' }} />
                    <div className="gp-table-drag-corner" onPointerDown={startTableCanvasDrag} title="拖拽移动时间表格" />
                    <div className="gp-table-v-body">
                        <div className="gp-table-stage-col" style={{ width: stageLabelWidth, minWidth: stageLabelWidth, height: gridHeight }}>
                            {columns.map((_col, idx) => (
                                <div
                                    key={`stage-row-overlay-${idx}`}
                                    className={`gp-table-stage-row-overlay ${isTableColSelected(idx) ? 'is-col-selected' : ''}`}
                                    style={{ top: getOffset(colSizes, idx), height: colSizes[idx], width: stageLabelWidth }}
                                    onMouseDown={e => {
                                        if ((e.target as HTMLElement).closest('.gp-table-reorder-handle')) return;
                                        setTableHeaderCellSel(null);
                                        setTableHeaderCellSelecting(false);
                                        setTableColSel(idx);
                                        setTableRowSel(null);
                                    }}
                                    onContextMenu={e => openTableHeaderMenu(e, 0, idx, true)}
                                >
                                    {renderTableReorderHandle('col', idx)}
                                </div>
                            ))}
                            {headerRows.map((headerRow, rowIndex) => {
                                const headerRowSty = tableHeaderRowStyles[rowIndex.toString()] ?? {};
                                const headerRowBorder = getStyleBorder(headerRowSty);
                                const headerRowBg = getStyleFill(headerRowSty);
                                return (
                                <div key={rowIndex} className={`gp-table-stage-header-column ${tableHeaderRowSel === rowIndex ? 'is-row-selected' : ''}`} style={{ position: 'relative', width: headerRowHeights[rowIndex], minWidth: headerRowHeights[rowIndex], height: gridHeight, background: headerRowBg, borderRightWidth: headerRowSty.borderWidth ?? (headerRowBorder ? 1 : undefined), borderRightColor: headerRowBorder, borderRightStyle: headerRowSty.borderStyle }}>
                                    <div className="gp-table-reorder-handle is-row gp-table-stage-row-handle" style={{ position: 'absolute', top: -7, left: '50%', transform: 'translateX(-50%)', width: 34, height: 6, zIndex: 100, pointerEvents: 'auto' }} onPointerDown={e => startTableHeaderRowReorder(e, rowIndex)} onContextMenu={e => openTableHeaderRowMenu(e, rowIndex)} title="拖拽排序阶段行" />
                                    {renderTableResizeHandle('header', 'is-col', rowIndex)}
                                    {columns.map((col, idx) => {
                                        if (isMergedAway(rowIndex, idx)) return null;
                                        const merge = getMergeInfo(rowIndex, idx);
                                        const cellEndCol = merge ? merge.endCol : idx;
                                        const cellHeight = getSpanSize(colSizes, idx, cellEndCol);
                                        const cellKey = headerCellStyleKey(rowIndex, idx);
                                        const colSty = tableColStyles[idx.toString()] ?? {};
                                        const cellSty = { ...(tableHeaderCellStyles[cellKey] ?? {}) };
                                        if (isVertical && rowIndex === 0) {
                                            const horizontalCellSty = tableHeaderCellStyles[headerCellStyleKey(0, idx)] ?? {};
                                            Object.assign(cellSty, { ...horizontalCellSty, ...cellSty });
                                        }
                                        const cellBorder = getStyleBorder(cellSty);
                                        const colBorder = getStyleBorder(colSty);
                                        const cellHasBorder = !!cellBorder || cellSty.borderWidth != null || !!cellSty.borderStyle;
                                        const stageBorder = cellBorder ?? headerRowBorder ?? colBorder;
                                        const stageHasBorder = cellHasBorder || !!headerRowBorder || headerRowSty.borderWidth != null || !!headerRowSty.borderStyle || !!colBorder || colSty.borderWidth != null || !!colSty.borderStyle;
                                        return (
                                            <div
                                                key={idx}
                                                className={`gp-table-stage-header-cell ${isHeaderCellSelected(rowIndex, idx) ? 'is-selected' : ''}${merge ? ' is-merged' : ''}${isTableColSelected(idx) ? ' is-col-selected' : ''}`}
                                                data-table-header-row={rowIndex}
                                                data-table-header-col={idx}
                                                style={{
                                                    width: headerRowHeights[rowIndex],
                                                    minWidth: headerRowHeights[rowIndex],
                                                    height: cellHeight,
                                                    background: getStyleFill(cellSty) || headerRowBg || getStyleFill(colSty),
                                                    borderTopWidth: stageHasBorder ? cellSty.borderWidth ?? headerRowSty.borderWidth ?? 1 : undefined,
                                                    borderTopColor: stageHasBorder ? stageBorder ?? 'var(--ink)' : undefined,
                                                    borderTopStyle: stageHasBorder ? cellSty.borderStyle ?? headerRowSty.borderStyle ?? 'solid' : undefined,
                                                    borderRightWidth: stageHasBorder ? cellSty.borderWidth ?? headerRowSty.borderWidth ?? 1 : colSty.borderWidth ?? (colBorder ? 1 : undefined),
                                                    borderRightColor: stageHasBorder ? stageBorder ?? 'var(--ink)' : colBorder,
                                                    borderRightStyle: stageHasBorder ? cellSty.borderStyle ?? headerRowSty.borderStyle ?? 'solid' : colSty.borderStyle,
                                                    borderBottomWidth: stageHasBorder ? cellSty.borderWidth ?? headerRowSty.borderWidth ?? 1 : undefined,
                                                    borderBottomColor: stageHasBorder ? stageBorder ?? 'var(--ink)' : undefined,
                                                    borderBottomStyle: stageHasBorder ? cellSty.borderStyle ?? headerRowSty.borderStyle ?? 'solid' : undefined,
                                                    borderLeftWidth: stageHasBorder ? cellSty.borderWidth ?? headerRowSty.borderWidth ?? 1 : undefined,
                                                    borderLeftColor: stageHasBorder ? stageBorder ?? 'var(--ink)' : undefined,
                                                    borderLeftStyle: stageHasBorder ? cellSty.borderStyle ?? headerRowSty.borderStyle ?? 'solid' : undefined,
                                                    color: cellSty.textColor ?? colSty.textColor ?? headerRowSty.textColor,
                                                    fontSize: cellSty.fontSize ?? colSty.fontSize ?? headerRowSty.fontSize,
                                                    fontWeight: cellSty.fontWeight ?? colSty.fontWeight ?? headerRowSty.fontWeight,
                                                    fontStyle: cellSty.fontStyle ?? colSty.fontStyle ?? headerRowSty.fontStyle,
                                                    textDecoration: cellSty.textDecoration ?? colSty.textDecoration ?? headerRowSty.textDecoration,
                                                    textAlign: cellSty.textAlign ?? colSty.textAlign ?? headerRowSty.textAlign
                                                }}
                                                onMouseDown={e => {
                                                    e.stopPropagation();
                                                    if (e.button !== 0) return;
                                                    if ((e.target as HTMLElement).closest('.gp-table-reorder-handle, .gp-table-resize-handle, .gp-table-line-add-btn')) return;
                                                    if ((e.target as HTMLElement).closest('.gp-table-col-edit')) return;
                                                    const sel = getHeaderSelRange();
                                                    const clickedSelected = !!sel && sel.rowIndex === rowIndex && idx >= sel.startCol && idx <= sel.endCol;
                                                    if (sel && !clickedSelected) {
                                                        setTableHeaderCellSel(null);
                                                        setTableHeaderCellSelecting(false);
                                                        return;
                                                    }
                                                    setTableColSel(null);
                                                    setTableRowSel(null);
                                                    setTableHeaderCellSel({ rowIndex, anchorCol: idx, focusCol: idx });
                                                    setTableHeaderCellSelecting(true);
                                                }}
                                                onMouseEnter={() => {
                                                    if (tableHeaderCellSelecting && tableHeaderCellSel?.rowIndex === rowIndex) {
                                                        setTableHeaderCellSel(prev => prev ? { ...prev, focusCol: idx } : null);
                                                    }
                                                }}
                                                onContextMenu={e => openTableHeaderMenu(e, rowIndex, idx)}
                                            >
                                                <div
                                                    className="gp-table-col-edit"
                                                    contentEditable
                                                    suppressContentEditableWarning
                                                    data-placeholder={rowIndex === 0 ? '列名' : '细分'}
                                                    style={{ color: cellSty.textColor ?? colSty.textColor ?? headerRowSty.textColor, opacity: ((cellSty.textOpacity ?? colSty.textOpacity ?? headerRowSty.textOpacity) ?? 100) / 100, fontSize: cellSty.fontSize ?? colSty.fontSize ?? headerRowSty.fontSize, fontWeight: cellSty.fontWeight ?? colSty.fontWeight ?? headerRowSty.fontWeight, fontStyle: cellSty.fontStyle ?? colSty.fontStyle ?? headerRowSty.fontStyle, textDecoration: cellSty.textDecoration ?? colSty.textDecoration ?? headerRowSty.textDecoration, textAlign: cellSty.textAlign ?? colSty.textAlign ?? headerRowSty.textAlign }}
                                                    onMouseDown={e => { e.stopPropagation(); }}
                                                    onFocus={() => { setTableHeaderCellSel(null); setTableColSel(null); }}
                                                    onBlur={e => updateTableHeaderCell(rowIndex, idx, e.currentTarget.textContent || '')}
                                                >{headerRow[idx] || (rowIndex === 0 ? col : '')}</div>
                                                {rowIndex === 0 && renderTableResizeHandle('col', 'is-row', cellEndCol)}
                                            </div>
                                        );
                                    })}
                                    {rowIndex === 0 && columns.map((_col, idx) => {
                                        if (isMergedAway(rowIndex, idx)) return null;
                                        const merge = getMergeInfo(rowIndex, idx);
                                        const cellEndCol = merge ? merge.endCol : idx;
                                        return (
                                            <button key={`v-row-add-${rowIndex}-${idx}`} className="gp-table-line-add-btn gp-table-add-col-line" style={{ position: 'absolute', left: -8, top: getOffset(colSizes, idx) + getSpanSize(colSizes, idx, cellEndCol) - 8, zIndex: 2147483647, display: tableCtxMenuOpen ? 'none' : 'block' }} onMouseDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); insertTableColumnAfter(idx); }} title="在下方新增行">+</button>
                                        );
                                    })}
                                </div>
                                );
                            })}
                        </div>
                        <div className="gp-table-v-grid" style={{ width: gridWidth, height: gridHeight }}>
                            {rows.map((node, taskIdx) => {
                                const bars = effectiveBars(node);
                                const rowSty = tableRowStyles[node.id] ?? {};
                                const rowBg = getStyleFill(rowSty);
                                const barFill = resolveTableBarFill(node);
                                const barBorder = node.style?.borderColor && node.style.borderColor !== 'transparent'
                                    ? hexToRgba(node.style.borderColor, node.style.borderOpacity ?? 100)
                                    : 'transparent';
                                const rowBorder = getStyleBorder(rowSty);
                                return (
                                    <div key={node.id} data-node-id={node.id} data-table-row-index={taskIdx} className={`gp-table-v-task-track ${isTableRowSelected(taskIdx) ? 'is-row-selected' : ''}`} style={{ left: getOffset(rowSizes, taskIdx), width: rowSizes[taskIdx], height: gridHeight, top: bodyOffset, borderRightWidth: rowSty.borderWidth ?? (rowBorder ? 1 : undefined), borderRightColor: rowBorder, borderRightStyle: rowSty.borderStyle }}>
                                    <div className="gp-table-reorder-handle is-row gp-table-node-row-handle" style={{ position: 'absolute', top: -7, left: '50%', transform: 'translateX(-50%)', width: 34, height: 6, zIndex: 100, pointerEvents: 'auto' }} onPointerDown={e => startTableRowReorder(e, taskIdx)} onContextMenu={e => openTableRowMenu(e, taskIdx)} title="拖拽排序节点列" />
                                    <button key={`v-col-add-${node.id}`} className="gp-table-divider-add-btn gp-table-add-row-divider" style={{ position: 'absolute', left: 'auto', right: -8, bottom: 'auto', top: -8, zIndex: 2147483647, display: tableCtxMenuOpen ? 'none' : 'block' }} onMouseDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); addTableRowAfter(node.id); }} title="在右侧新增列">+</button>
                                        {columns.map((_col, stageIdx) => {
                                            const cellBars = bars.filter(bar => {
                                                const s = Math.min(bar.start, bar.end);
                                                const e = Math.max(bar.start, bar.end);
                                                return stageIdx >= s && stageIdx <= e;
                                            });
                                            const cellHasBar = cellBars.length > 0;
                                            const colSty = tableColStyles[stageIdx.toString()] ?? {};
                                            const nodeCellKey = `tableNodeCell:${node.id}:${stageIdx}`;
                                            const nodeCellSty = tableNodeCellStyles[nodeCellKey] ?? {};
                                            const colBorder = getStyleBorder(colSty);
                                            const nodeCellBorderColor = getStyleBorder(nodeCellSty);
                                            const nodeCellHasBorder = !!nodeCellBorderColor || nodeCellSty.borderWidth != null || !!nodeCellSty.borderStyle;
                                            const cellBorder = nodeCellBorderColor ?? rowBorder ?? colBorder;
                                            const cellHasBorder = nodeCellHasBorder || !!rowBorder || rowSty.borderWidth != null || !!rowSty.borderStyle || !!colBorder || colSty.borderWidth != null || !!colSty.borderStyle;
                                            const colBg = getStyleFill(colSty);
                                            const nodeCellBg = getStyleFill(nodeCellSty);
                                            return (
                                                <div
                                                    key={stageIdx}
                                                    className={`gp-table-v-cell gp-table-cell ${isTableColSelected(stageIdx) ? 'is-col-selected' : ''} ${isNodeCellSelected(taskIdx, stageIdx) ? 'is-node-cell-selected' : ''}`}
                                                    style={{
                                                        height: colSizes[stageIdx],
                                                        background: nodeCellBg || rowBg || colBg,
                                                        borderTopWidth: cellHasBorder ? nodeCellSty.borderWidth ?? rowSty.borderWidth ?? 1 : undefined,
                                                        borderTopColor: cellHasBorder ? cellBorder ?? 'var(--ink)' : undefined,
                                                        borderTopStyle: cellHasBorder ? nodeCellSty.borderStyle ?? rowSty.borderStyle ?? 'solid' : undefined,
                                                        borderRightWidth: cellHasBorder ? nodeCellSty.borderWidth ?? rowSty.borderWidth ?? 1 : undefined,
                                                        borderRightColor: cellHasBorder ? cellBorder ?? 'var(--ink)' : undefined,
                                                        borderRightStyle: cellHasBorder ? nodeCellSty.borderStyle ?? rowSty.borderStyle ?? 'solid' : undefined,
                                                        borderBottomWidth: cellHasBorder ? nodeCellSty.borderWidth ?? rowSty.borderWidth ?? 1 : colSty.borderWidth ?? (colBorder ? 1 : undefined),
                                                        borderBottomColor: cellHasBorder ? cellBorder ?? 'var(--ink)' : colBorder,
                                                        borderBottomStyle: cellHasBorder ? nodeCellSty.borderStyle ?? rowSty.borderStyle ?? 'solid' : colSty.borderStyle,
                                                        borderLeftWidth: cellHasBorder ? nodeCellSty.borderWidth ?? rowSty.borderWidth ?? 1 : undefined,
                                                        borderLeftColor: cellHasBorder ? cellBorder ?? 'var(--ink)' : undefined,
                                                        borderLeftStyle: cellHasBorder ? nodeCellSty.borderStyle ?? rowSty.borderStyle ?? 'solid' : undefined,
                                                        display: 'flex', flexDirection: 'column', padding: '4px 2px', gap: 4, boxSizing: 'border-box', overflow: 'hidden'
                                                    }}
                                                    onMouseDown={e => {
                                                        if (e.button !== 0) return;
                                                        if ((e.target as HTMLElement).closest('.gp-table-bar, .gp-table-add-placeholder, .gp-table-cell-input, .gp-table-reorder-handle, .gp-table-resize-handle')) return;
                                                        e.stopPropagation();
                                                        setTableNodeCellSel({ anchorRow: taskIdx, anchorCol: stageIdx, focusRow: taskIdx, focusCol: stageIdx });
                                                        setTableNodeCellSelecting(true);
                                                    }}
                                                    onMouseEnter={() => {
                                                        if (tableNodeCellSelecting) setTableNodeCellSel(prev => prev ? { ...prev, focusRow: taskIdx, focusCol: stageIdx } : null);
                                                    }}
                                                    onContextMenu={e => {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        setTableNodeCellSel({ anchorRow: taskIdx, anchorCol: stageIdx, focusRow: taskIdx, focusCol: stageIdx });
                                                        setTableNodeCtxMenu({ rowIdx: taskIdx, colIdx: stageIdx, x: e.clientX + 6, y: e.clientY + 6 });
                                                    }}
                                                    onDoubleClick={() => { if (!cellHasBar) addTableBar(node.id, stageIdx); }}
                                                >
                                                    {renderTableResizeHandle('row', 'is-col', taskIdx)}
                                                    {renderTableResizeHandle('col', 'is-row', stageIdx)}
                                                    <div
                                                        className="gp-table-cell-input"
                                                        contentEditable
                                                        suppressContentEditableWarning
                                                        data-placeholder="输入内容"
                                                        data-table-cell-text-id={`${node.id}::${stageIdx}`}
                                                        onBlur={e => updateTableCell(node.id, stageIdx, e.currentTarget.innerHTML)}
                                                        style={{
                                                            position: 'relative', zIndex: 10, width: 'calc(100% - 8px)', margin: '0 4px',
                                                            minHeight: 20,
                                                            fontSize: nodeCellSty.fontSize || 12,
                                                            fontWeight: nodeCellSty.fontWeight || 'normal',
                                                            fontStyle: nodeCellSty.fontStyle || 'normal',
                                                            textDecoration: nodeCellSty.textDecoration || 'none',
                                                            color: nodeCellSty.textColor || 'var(--text-color)',
                                                            opacity: (nodeCellSty.textOpacity ?? 100) / 100,
                                                            textAlign: nodeCellSty.textAlign || 'left',
                                                            lineHeight: 1.4,
                                                            outline: 'none',
                                                            padding: '2px 4px',
                                                            borderRadius: 4,
                                                            background: 'transparent'
                                                        }}
                                                        onMouseDown={e => { e.stopPropagation(); }}
                                                        dangerouslySetInnerHTML={{ __html: node.tableCells?.[stageIdx] || '' }}
                                                    />
                                                    {cellBars.map(bar => {
                                                        const barKey = makeTableBarKey(node.id, bar.id);
                                                        const barStyle = bar.style || {};
                                                        const barBgFill = barStyle.backgroundColor
                                                            ? resolveFillColor(barStyle.backgroundColor, barStyle.bgOpacity ?? 100, !!isDark)
                                                            : barFill;
                                                        const barBorderColor = barStyle.borderColor && barStyle.borderColor !== 'transparent'
                                                            ? hexToRgba(barStyle.borderColor, barStyle.borderOpacity ?? 100)
                                                            : barBorder;
                                                        const barTxtColor = barStyle.textColor || (node.style?.textColor || (isDark ? '#000000' : '#ffffff'));
                                                        const barBorderWidth = barStyle.borderWidth ?? node.style?.borderWidth ?? 1.5;
                                                        const barBorderStyle = barStyle.borderStyle || node.style?.borderStyle || 'solid';
                                                        return (
                                                            <div
                                                                key={bar.id}
                                                                data-table-bar-key={barKey}
                                                                className={`gp-table-bar gp-table-cell-bar ${draggingTableBarKey === barKey ? 'is-dragging' : ''} ${tableOverlayBarKey === barKey ? 'is-overlay-open' : ''} ${selectedTableBar?.nodeId === node.id && selectedTableBar?.barId === bar.id ? 'is-selected' : ''}`}
                                                                style={{ position: 'relative', top: 'auto', left: 'auto', height: 'auto', transform: 'none', minHeight: 28, flexShrink: 0, background: barBgFill, borderColor: barBorderColor, color: barTxtColor, borderWidth: barBorderWidth, borderStyle: barBorderStyle, width: 'calc(100% - 8px)', boxSizing: 'border-box', borderRadius: 10, display: 'flex', alignItems: 'center', padding: '4px 6px', fontSize: barStyle.fontSize || 12, lineHeight: 1.4, overflow: 'visible', whiteSpace: 'normal', margin: '0 4px', alignSelf: 'center' }}
                                                                draggable
                                                                onDragStart={e => { e.dataTransfer.setData('text/plain', JSON.stringify({ nodeId: node.id, barId: bar.id })); setDraggingTableBarKey(barKey); }}
                                                                onDragEnd={() => setDraggingTableBarKey(null)}
                                                                onClick={e => { e.stopPropagation(); setSelectedTableBar({ nodeId: node.id, barId: bar.id }); }}
                                                                onMouseEnter={() => setHoveredTableBarKey(barKey)}
                                                                onMouseLeave={() => { if (!tableOverlayBarKey && !tableToolbarNodeId && !tableStatusBarKey) setHoveredTableBarKey(null); }}
                                                                title="点击查看关联任务"
                                                            >
                                                                {bar.attachment && (
                                                                    <div className="node-attachment-indicator" onClick={async (e) => {
                                                                        e.stopPropagation();
                                                                        if (bar.attachment!.type === 'file') {
                                                                            if (window.electronAPI?.openPath) {
                                                                                const res = await window.electronAPI.openPath(bar.attachment!.path);
                                                                                if (!res.success) alert(`打开文件失败: ${res.error}`);
                                                                            } else {
                                                                                alert('网页版暂不支持打开本地文件，请使用桌面版客户端。');
                                                                            }
                                                                        } else {
                                                                            window.open(bar.attachment!.path, '_blank');
                                                                        }
                                                                    }} title={bar.attachment.description || bar.attachment.path} style={{ position: 'absolute', top: '-8px', left: '-8px', background: '#fff', border: '1px solid #ccc', borderRadius: '50%', width: 20, height: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, cursor: 'pointer', zIndex: 5, boxShadow: '0 2px 5px rgba(0,0,0,0.1)' }}>
                                                                        {bar.attachment.type === 'file' ? '📂' : '🔗'}
                                                                    </div>
                                                                )}
                                                                {renderTableBarText(node, bar)}
                                                                {renderTableBarActions(node, bar)}
                                                                {selectedTableBar?.nodeId === node.id && selectedTableBar?.barId === bar.id && (() => {
                                                                    const ns = nodeStatsMap[`${plan.id}:${node.id}:${bar.id}`];
                                                                    return ns ? renderTableLinkedTaskPopover(ns, makeTableBarKey(node.id, bar.id)) : null;
                                                                })()}
                                                            </div>
                                                        );
                                                    })}
                                                    <div
                                                        className="gp-table-add-placeholder"
                                                        style={{ position: 'relative', top: 'auto', transform: 'none', height: 28, minHeight: 28, flexShrink: 0, left: 'auto', right: 'auto', width: 'calc(100% - 8px)', margin: '0 4px' }}
                                                        onClick={e => { e.stopPropagation(); addTableBar(node.id, stageIdx); }}
                                                    >
                                                        添加节点
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            );
        }

        return (
            <div ref={tableContainerRef} className="gp-table-container" onMouseDown={e => { e.stopPropagation(); setTableRowCtxMenu(null); setTableHeaderCtxMenu(null); setTableHeaderRowCtxMenu(null); setTableHeaderCellSel(null); setTableColSel(null); setTableRowSel(null); setTableRowCellSel(null); setTableNodeCellSel(null); setSelectedTableBar(null); }} onMouseUp={() => { setTableHeaderCellSelecting(false); setTableRowCellSelecting(false); setTableNodeCellSelecting(false); }} onClick={e => { e.stopPropagation(); setSelectedTableBar(null); }}>
                {renderTableCornerContextMenu()}
                {renderTableHeaderContextMenu()}
                {renderTableHeaderRowContextMenu()}
                {renderTableRowContextMenu()}
                {renderTableNodeContextMenu()}
                {renderTableLineStyleToolbar()}
                {renderTableResizeGuide()}
                {renderTableReorderDropIndicator()}
                {renderTableReorderPreview()}
                {(() => {
                    const rect = tableContainerRef.current?.getBoundingClientRect();
                    if (!rect) return null;
                    return createPortal(
                        <button className="gp-table-divider-add-btn" style={{ position: 'fixed', left: rect.left + 0 - 8, top: rect.top + headerHeight - 8, zIndex: 2147483647, display: tableCtxMenuOpen ? 'none' : 'block' }} onMouseDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); addTableHeaderRow(); }} title="新增阶段行">+</button>,
                        document.body
                    );
                })()}
                {columns.map((_col, idx) => (
                    <button key={`col-add-${idx}`} className="gp-table-divider-add-btn" style={{ position: 'absolute', left: 0 + getOffset(colSizes, idx) + colSizes[idx] - 8, top: -7, zIndex: 2147483647, display: tableCtxMenuOpen ? 'none' : undefined }} onMouseDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); insertTableColumnAfter(idx); }} title="在右侧新增列">+</button>
                ))}
                <div className="gp-table-drag-corner" onPointerDown={startTableCanvasDrag} title="拖拽移动时间表格" />
                <div className="gp-table-header-bottom-line" style={{ top: headerHeight - 1, width: '100%' }} />
                {(() => {
                    const container = tableContainerRef.current;
                    if (!container) return null;
                    return rows.map((node, idx) => {
                        const rowEl = container.querySelector(`[data-table-grid-row-index="${idx}"]`) as HTMLElement | null;
                        if (!rowEl) return null;
                        const rect = rowEl.getBoundingClientRect();
                        return createPortal(
                            <button
                                key={`row-add-${node.id}`}
                                className="gp-table-divider-add-btn gp-table-add-row-divider"
                                style={{ position: 'fixed', left: rect.left - 8, top: rect.bottom - 8, zIndex: 2147483647, display: tableCtxMenuOpen ? 'none' : 'block' }}
                                onMouseDown={e => e.stopPropagation()}
                                onClick={e => { e.stopPropagation(); addTableRowAfter(node.id); }}
                                title="在下方新增行"
                            >+</button>,
                            document.body
                        );
                    });
                })()}
                <div className="gp-table-right">
                    <div className="gp-table-timeline" style={{ width: totalWidth }}>
                        <div className="gp-table-header-row gp-table-header-stack" style={{ height: headerHeight }}>
                            <button className="gp-table-line-add-btn gp-table-add-col-line" style={{ display: tableCtxMenuOpen ? 'none' : undefined }} onMouseDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); insertTableColumnAfter(columns.length - 1); }} title="新增列">+</button>
                            {headerRows.map((headerRow, rowIndex) => {
                                const headerRowSty = tableHeaderRowStyles[rowIndex.toString()] ?? {};
                                const headerRowBorder = getStyleBorder(headerRowSty);
                                const headerRowBg = getStyleFill(headerRowSty);
                                return (
                                <div key={rowIndex} className={`gp-table-header-subrow ${tableHeaderRowSel === rowIndex ? 'is-row-selected' : ''}`} style={{ position: 'relative', height: headerRowHeights[rowIndex], background: headerRowBg, borderBottomWidth: headerRowSty.borderWidth ?? (headerRowBorder ? 1 : undefined), borderBottomColor: headerRowBorder, borderBottomStyle: headerRowSty.borderStyle }} onContextMenu={e => openTableHeaderRowMenu(e, rowIndex)}>
                                    <div className="gp-table-reorder-handle is-row gp-table-stage-row-handle" style={{ position: 'absolute', left: -7, top: '50%', transform: 'translateY(-50%)', width: 6, height: 34, zIndex: 100, pointerEvents: 'auto' }} onPointerDown={e => startTableHeaderRowReorder(e, rowIndex)} onContextMenu={e => openTableHeaderRowMenu(e, rowIndex)} title="拖拽排序阶段行" />
                                    {renderTableResizeHandle('header', 'is-row', rowIndex)}
                                    {columns.map((_col, idx) => {
                                        if (isMergedAway(rowIndex, idx)) return null;
                                        const merge = getMergeInfo(rowIndex, idx);
                                        const cellEndCol = merge ? merge.endCol : idx;
                                        const cellWidth = getSpanSize(colSizes, idx, cellEndCol);
                                        const colSty = tableColStyles[idx.toString()] ?? {};
                                        const cellSty = tableHeaderCellStyles[headerCellStyleKey(rowIndex, idx)] ?? {};
                                        const cellBorder = getStyleBorder(cellSty);
                                        const cellHasBorder = !!cellBorder || cellSty.borderWidth != null || !!cellSty.borderStyle;
                                        const colBorder = getStyleBorder(colSty);
                                        return (
                                            <div
                                                key={idx}
                                                className={`gp-table-col-header ${merge ? 'is-merged' : ''}${isHeaderCellSelected(rowIndex, idx) ? ' is-selected' : ''}${isTableColSelected(idx) ? ' is-col-selected' : ''}`}
                                                data-table-header-row={rowIndex}
                                                data-table-header-col={idx}
                                                style={{
                                                    width: cellWidth,
                                                    height: headerRowHeights[rowIndex],
                                                    background: getStyleFill(cellSty) || getStyleFill(colSty) || headerRowBg,
                                                    borderTopWidth: cellHasBorder ? cellSty.borderWidth ?? 1 : undefined,
                                                    borderTopColor: cellHasBorder ? cellBorder ?? 'var(--ink)' : undefined,
                                                    borderTopStyle: cellHasBorder ? cellSty.borderStyle ?? 'solid' : undefined,
                                                    borderRightWidth: cellHasBorder ? cellSty.borderWidth ?? 1 : colSty.borderWidth ?? (colBorder ? 1 : undefined),
                                                    borderRightColor: cellHasBorder ? cellBorder ?? 'var(--ink)' : colBorder,
                                                    borderRightStyle: cellHasBorder ? cellSty.borderStyle ?? 'solid' : colSty.borderStyle,
                                                    borderBottomWidth: cellHasBorder ? cellSty.borderWidth ?? 1 : headerRowSty.borderWidth ?? (headerRowBorder ? 1 : undefined),
                                                    borderBottomColor: cellHasBorder ? cellBorder ?? 'var(--ink)' : headerRowBorder,
                                                    borderBottomStyle: cellHasBorder ? cellSty.borderStyle ?? 'solid' : headerRowSty.borderStyle,
                                                    borderLeftWidth: cellHasBorder ? cellSty.borderWidth ?? 1 : undefined,
                                                    borderLeftColor: cellHasBorder ? cellBorder ?? 'var(--ink)' : undefined,
                                                    borderLeftStyle: cellHasBorder ? cellSty.borderStyle ?? 'solid' : undefined,
                                                    color: cellSty.textColor ?? headerRowSty.textColor,
                                                    fontSize: cellSty.fontSize ?? headerRowSty.fontSize,
                                                    fontWeight: cellSty.fontWeight ?? headerRowSty.fontWeight,
                                                    fontStyle: cellSty.fontStyle ?? headerRowSty.fontStyle,
                                                    textDecoration: cellSty.textDecoration ?? headerRowSty.textDecoration,
                                                    textAlign: cellSty.textAlign ?? headerRowSty.textAlign
                                                }}
                                                onMouseDown={e => {
                                                    e.stopPropagation();
                                                    if (e.button !== 0) return;
                                                    // 如果点击的是输入框，允许默认行为（聚焦编辑）
                                                    if ((e.target as HTMLElement).closest('.gp-table-col-edit')) return;
                                                    if ((e.target as HTMLElement).closest('.gp-table-reorder-handle, .gp-table-resize-handle')) {
                                                        setTableHeaderCellSel(null);
                                                        setTableHeaderCellSelecting(false);
                                                        setTableColSel(idx);
                                                        return;
                                                    }
                                                    const sel = getHeaderSelRange();
                                                    const clickedSelected = !!sel && sel.rowIndex === rowIndex && idx >= sel.startCol && idx <= sel.endCol;
                                                    if (sel && !clickedSelected) {
                                                        setTableHeaderCellSel(null);
                                                        setTableHeaderCellSelecting(false);
                                                        return;
                                                    }
                                                    setTableColSel(null);
                                                    setTableHeaderCellSel({ rowIndex, anchorCol: idx, focusCol: idx });
                                                    setTableHeaderCellSelecting(true);
                                                }}
                                                onMouseEnter={() => {
                                                    if (tableHeaderCellSelecting && tableHeaderCellSel?.rowIndex === rowIndex) {
                                                        setTableHeaderCellSel(prev => prev ? { ...prev, focusCol: idx } : null);
                                                    }
                                                }}
                                                onContextMenu={e => openTableHeaderMenu(e, rowIndex, idx)}
                                            >
                                                <div
                                                    className="gp-table-col-edit"
                                                    contentEditable
                                                    suppressContentEditableWarning
                                                    data-placeholder={rowIndex === 0 ? '列名' : '细分'}
                                                    style={{ color: cellSty.textColor ?? headerRowSty.textColor, opacity: ((cellSty.textOpacity ?? headerRowSty.textOpacity) ?? 100) / 100, fontSize: cellSty.fontSize ?? headerRowSty.fontSize, fontWeight: cellSty.fontWeight ?? headerRowSty.fontWeight, fontStyle: cellSty.fontStyle ?? headerRowSty.fontStyle, textDecoration: cellSty.textDecoration ?? headerRowSty.textDecoration, textAlign: cellSty.textAlign ?? headerRowSty.textAlign }}
                                                    onMouseDown={e => { e.stopPropagation(); }}
                                                    onFocus={() => { setTableHeaderCellSel(null); setTableColSel(null); }}
                                                    onBlur={e => updateTableHeaderCell(rowIndex, idx, e.currentTarget.textContent || '')}
                                                >{headerRow[idx] || ''}</div>
                                                {rowIndex === 0 && renderTableReorderHandle('col', idx)}
                                                {renderTableResizeHandle('col', 'is-col', cellEndCol)}
                                                {renderTableResizeHandle('header', 'is-row', rowIndex)}
                                            </div>
                                        );
                                    })}
                                </div>
                                );
                            })}
                        </div>
                        {rows.map((node, rowIdx) => {
                            const bars = effectiveBars(node);
                            const rowSty = tableRowStyles[node.id] ?? {};
                            const rowBorder = getStyleBorder(rowSty);
                            const barFill = resolveTableBarFill(node);
                            const barBorder = node.style?.borderColor && node.style.borderColor !== 'transparent'
                                ? hexToRgba(node.style.borderColor, node.style.borderOpacity ?? 100)
                                : 'transparent';
                            const CELL_BAR_H = 28;
                            return (
                                <div key={node.id} data-table-grid-row-index={rowIdx} className={`gp-table-row ${isTableRowSelected(rowIdx) ? 'is-row-selected' : ''}`} style={{ width: totalWidth, height: rowSizes[rowIdx], borderBottomWidth: rowBorder ? 0 : undefined, position: 'relative' }}>
                                    <div className="gp-table-reorder-handle is-row gp-table-node-row-handle" style={{ position: 'absolute', left: -7, top: '50%', transform: 'translateY(-50%)', width: 6, height: 34, zIndex: 100, pointerEvents: 'auto' }} onPointerDown={e => startTableRowReorder(e, rowIdx)} onContextMenu={e => openTableRowMenu(e, rowIdx)} title="拖拽排序节点行" />
                                    {columns.map((_col, colIdx) => {
                                        const cellBars = bars.filter(bar => {
                                            const s = Math.min(bar.start, bar.end);
                                            const e = Math.max(bar.start, bar.end);
                                            return colIdx >= s && colIdx <= e;
                                        });
                                        const colSty = tableColStyles[colIdx.toString()] ?? {};
                                        const nodeCellKey = `tableNodeCell:${node.id}:${colIdx}`;
                                        const nodeCellSty = tableNodeCellStyles[nodeCellKey] ?? {};
                                        const rowBg = getStyleFill(rowSty);
                                        const colBg = getStyleFill(colSty);
                                        const nodeCellBg = getStyleFill(nodeCellSty);
                                        const colBorder = getStyleBorder(colSty);
                                        const nodeCellBorderColor = getStyleBorder(nodeCellSty);
                                        const nodeCellHasBorder = !!nodeCellBorderColor || nodeCellSty.borderWidth != null || !!nodeCellSty.borderStyle;
                                        const cellBorder = nodeCellBorderColor ?? rowBorder ?? colBorder;
                                        const cellHasBorder = nodeCellHasBorder || !!rowBorder || rowSty.borderWidth != null || !!rowSty.borderStyle || !!colBorder || colSty.borderWidth != null || !!colSty.borderStyle;
                                        return (
                                            <div
                                                key={colIdx}
                                                className={`gp-table-cell ${isTableColSelected(colIdx) ? 'is-col-selected' : ''} ${isNodeCellSelected(rowIdx, colIdx) ? 'is-node-cell-selected' : ''}`}
                                                style={{
                                                    width: colSizes[colIdx],
                                                    background: nodeCellBg || rowBg || colBg,
                                                    borderTopWidth: cellHasBorder ? nodeCellSty.borderWidth ?? rowSty.borderWidth ?? 1 : undefined,
                                                    borderTopColor: cellHasBorder ? cellBorder ?? 'var(--ink)' : undefined,
                                                    borderTopStyle: cellHasBorder ? nodeCellSty.borderStyle ?? rowSty.borderStyle ?? 'solid' : undefined,
                                                    borderRightWidth: cellHasBorder ? nodeCellSty.borderWidth ?? rowSty.borderWidth ?? 1 : colSty.borderWidth ?? (colBorder ? 1 : undefined),
                                                    borderRightColor: cellHasBorder ? cellBorder ?? 'var(--ink)' : colBorder,
                                                    borderRightStyle: cellHasBorder ? nodeCellSty.borderStyle ?? rowSty.borderStyle ?? 'solid' : colSty.borderStyle,
                                                    borderBottomWidth: cellHasBorder ? nodeCellSty.borderWidth ?? rowSty.borderWidth ?? 1 : undefined,
                                                    borderBottomColor: cellHasBorder ? cellBorder ?? 'var(--ink)' : undefined,
                                                    borderBottomStyle: cellHasBorder ? nodeCellSty.borderStyle ?? rowSty.borderStyle ?? 'solid' : undefined,
                                                    borderLeftWidth: cellHasBorder ? nodeCellSty.borderWidth ?? rowSty.borderWidth ?? 1 : undefined,
                                                    borderLeftColor: cellHasBorder ? cellBorder ?? 'var(--ink)' : undefined,
                                                    borderLeftStyle: cellHasBorder ? nodeCellSty.borderStyle ?? rowSty.borderStyle ?? 'solid' : undefined,
                                                    display: 'flex', flexDirection: 'column', padding: '4px 2px', gap: 4, boxSizing: 'border-box', overflow: 'hidden'
                                                }}
                                                onMouseDown={e => {
                                                    if (e.button !== 0) return;
                                                    // 如果点击的是输入栏、节点块等元素，不改变单元格选中状态
                                                    if ((e.target as HTMLElement).closest('.gp-table-bar, .gp-table-add-placeholder, .gp-table-cell-input, .gp-table-reorder-handle, .gp-table-resize-handle')) {
                                                        return;
                                                    }
                                                    e.stopPropagation();
                                                    setTableNodeCellSel({ anchorRow: rowIdx, anchorCol: colIdx, focusRow: rowIdx, focusCol: colIdx });
                                                    setTableNodeCellSelecting(true);
                                                }}
                                                onMouseEnter={() => {
                                                    if (tableNodeCellSelecting) {
                                                        setTableNodeCellSel(prev => prev ? { ...prev, focusRow: rowIdx, focusCol: colIdx } : null);
                                                    }
                                                }}
                                                onContextMenu={e => {
                                                    e.preventDefault();
                                                    e.stopPropagation();
                                                    setTableNodeCellSel({ anchorRow: rowIdx, anchorCol: colIdx, focusRow: rowIdx, focusCol: colIdx });
                                                    setTableNodeCtxMenu({ rowIdx, colIdx, x: e.clientX + 6, y: e.clientY + 6 });
                                                }}
                                                onDoubleClick={() => { addTableBar(node.id, colIdx); }}
                                                onDragOver={e => { e.preventDefault(); e.stopPropagation(); }}
                                                onDrop={e => {
                                                    e.preventDefault();
                                                    e.stopPropagation();
                                                    try {
                                                        const data = JSON.parse(e.dataTransfer.getData('text/plain'));
                                                        if (data?.nodeId && data?.barId) {
                                                            moveTableBarToCell(data.nodeId, data.barId, node.id, colIdx);
                                                        }
                                                    } catch {}
                                                    setDraggingTableBarKey(null);
                                                }}
                                            >
                                                {renderTableResizeHandle('col', 'is-col', colIdx)}
                                                {colIdx === 0 && renderTableReorderHandle('row', rowIdx)}
                                                {renderTableResizeHandle('row', 'is-row', rowIdx)}
                                                <div
                                                    className="gp-table-cell-input"
                                                    contentEditable
                                                    suppressContentEditableWarning
                                                    data-placeholder="输入内容"
                                                    data-table-cell-text-id={`${node.id}::${colIdx}`}
                                                    onBlur={e => updateTableCell(node.id, colIdx, e.currentTarget.innerHTML)}
                                                    style={{
                                                        position: 'relative', zIndex: 10, width: 'calc(100% - 8px)', margin: '0 4px',
                                                        minHeight: 20,
                                                        fontSize: nodeCellSty.fontSize || 12,
                                                        fontWeight: nodeCellSty.fontWeight || 'normal',
                                                        fontStyle: nodeCellSty.fontStyle || 'normal',
                                                        textDecoration: nodeCellSty.textDecoration || 'none',
                                                        color: nodeCellSty.textColor || 'var(--text-color)',
                                                        opacity: (nodeCellSty.textOpacity ?? 100) / 100,
                                                        textAlign: nodeCellSty.textAlign || 'left',
                                                        lineHeight: 1.4,
                                                        outline: 'none',
                                                        padding: '2px 4px',
                                                        borderRadius: 4,
                                                        background: 'transparent'
                                                    }}
                                                    onMouseDown={e => { e.stopPropagation(); }}
                                                    onDragOver={e => { e.preventDefault(); }}
                                                    onDrop={e => {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        try {
                                                            const data = JSON.parse(e.dataTransfer.getData('text/plain'));
                                                            if (data?.nodeId && data?.barId) {
                                                                moveTableBarToCell(data.nodeId, data.barId, node.id, colIdx);
                                                            }
                                                        } catch {}
                                                        setDraggingTableBarKey(null);
                                                    }}
                                                    dangerouslySetInnerHTML={{ __html: node.tableCells?.[colIdx] || '' }}
                                                />
                                                {cellBars.map(bar => {
                                                    const barKey = makeTableBarKey(node.id, bar.id);
                                                    const barStyle = bar.style || {};
                                                    const barBgFill = barStyle.backgroundColor
                                                        ? resolveFillColor(barStyle.backgroundColor, barStyle.bgOpacity ?? 100, !!isDark)
                                                        : barFill;
                                                    const barBorderColor = barStyle.borderColor && barStyle.borderColor !== 'transparent'
                                                        ? hexToRgba(barStyle.borderColor, barStyle.borderOpacity ?? 100)
                                                        : barBorder;
                                                    const barTextColor = barStyle.textColor || (node.style?.textColor || (isDark ? '#000000' : '#ffffff'));
                                                    const barBorderWidth = barStyle.borderWidth ?? node.style?.borderWidth ?? 1.5;
                                                    const barBorderStyle = barStyle.borderStyle || node.style?.borderStyle || 'solid';
                                                    return (
                                                        <div
                                                            key={bar.id}
                                                            data-table-bar-key={barKey}
                                                            className={`gp-table-bar gp-table-cell-bar ${draggingTableBarKey === barKey ? 'is-dragging' : ''} ${tableOverlayBarKey === barKey ? 'is-overlay-open' : ''} ${selectedTableBar?.nodeId === node.id && selectedTableBar?.barId === bar.id ? 'is-selected' : ''}`}
                                                            style={{ position: 'relative', top: 'auto', height: 'auto', minHeight: CELL_BAR_H, flexShrink: 0, background: barBgFill, borderColor: barBorderColor, color: barTextColor, borderWidth: barBorderWidth, borderStyle: barBorderStyle, width: 'calc(100% - 8px)', boxSizing: 'border-box', borderRadius: 10, display: 'flex', alignItems: 'center', padding: '4px 6px', fontSize: barStyle.fontSize || 12, lineHeight: 1.4, overflow: 'visible', whiteSpace: 'normal', textOverflow: 'ellipsis', margin: '0 4px', alignSelf: 'center' }}
                                                            draggable
                                                            onDragStart={e => { e.dataTransfer.setData('text/plain', JSON.stringify({ nodeId: node.id, barId: bar.id })); setDraggingTableBarKey(barKey); }}
                                                            onDragEnd={() => setDraggingTableBarKey(null)}
                                                            onClick={e => { e.stopPropagation(); setSelectedTableBar({ nodeId: node.id, barId: bar.id }); }}
                                                            onMouseEnter={() => setHoveredTableBarKey(barKey)}
                                                            onMouseLeave={() => { if (!tableOverlayBarKey && !tableToolbarNodeId && !tableStatusBarKey) setHoveredTableBarKey(null); }}
                                                            onDragOver={e => { e.preventDefault(); }}
                                                            onDrop={e => {
                                                                e.preventDefault();
                                                                e.stopPropagation();
                                                                try {
                                                                    const data = JSON.parse(e.dataTransfer.getData('text/plain'));
                                                                    if (data?.nodeId && data?.barId) {
                                                                        moveTableBarToCell(data.nodeId, data.barId, node.id, colIdx);
                                                                    }
                                                                } catch {}
                                                                setDraggingTableBarKey(null);
                                                            }}
                                                            title="点击查看关联任务"
                                                        >
                                                            {bar.attachment && (
                                                                <div className="node-attachment-indicator" onClick={async (e) => {
                                                                    e.stopPropagation();
                                                                    if (bar.attachment!.type === 'file') {
                                                                        if (window.electronAPI?.openPath) {
                                                                            const res = await window.electronAPI.openPath(bar.attachment!.path);
                                                                            if (!res.success) alert(`打开文件失败: ${res.error}`);
                                                                        } else {
                                                                            alert('网页版暂不支持打开本地文件，请使用桌面版客户端。');
                                                                        }
                                                                    } else {
                                                                        window.open(bar.attachment!.path, '_blank');
                                                                    }
                                                                }} title={bar.attachment.description || bar.attachment.path} style={{ position: 'absolute', top: '-8px', left: '-8px', background: '#fff', border: '1px solid #ccc', borderRadius: '50%', width: 20, height: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, cursor: 'pointer', zIndex: 5, boxShadow: '0 2px 5px rgba(0,0,0,0.1)' }}>
                                                                    {bar.attachment.type === 'file' ? '📂' : '🔗'}
                                                                </div>
                                                            )}
                                                            {renderTableBarText(node, bar)}
                                                            {renderTableBarActions(node, bar)}
                                                            {selectedTableBar?.nodeId === node.id && selectedTableBar?.barId === bar.id && (() => {
                                                                const ns = nodeStatsMap[`${plan.id}:${node.id}:${bar.id}`];
                                                                return ns ? renderTableLinkedTaskPopover(ns, makeTableBarKey(node.id, bar.id)) : null;
                                                            })()}
                                                        </div>
                                                    );
                                                })}
                                                <div
                                                    className="gp-table-add-placeholder"
                                                    style={{ position: 'relative', top: 'auto', transform: 'none', height: CELL_BAR_H, minHeight: CELL_BAR_H, flexShrink: 0, left: 'auto', right: 'auto', width: 'calc(100% - 8px)', margin: '0 4px' }}
                                                    onClick={e => { e.stopPropagation(); addTableBar(node.id, colIdx); }}
                                                    onDragOver={e => { e.preventDefault(); }}
                                                    onDrop={e => {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        try {
                                                            const data = JSON.parse(e.dataTransfer.getData('text/plain'));
                                                            if (data?.nodeId && data?.barId) {
                                                                moveTableBarToCell(data.nodeId, data.barId, node.id, colIdx);
                                                            }
                                                        } catch {}
                                                        setDraggingTableBarKey(null);
                                                    }}
                                                >
                                                    添加节点
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            );
                        })}
                        </div>
                    </div>
                </div>
            );
        };
    const renderTimelineView = (plan: GrandPlan) => {
        const nodes = plan.root.children;
        const isVerticalTimeline = plan.timelineLayout === 'vertical';
        const axisStyle = plan.root.style || {};
        const axisOpacity = axisStyle.borderOpacity ?? 100;
        const axisColor = axisStyle.borderColor && axisStyle.borderColor !== 'transparent' ? hexToRgba(axisStyle.borderColor, axisOpacity) : 'var(--ink)';
        const axisWidth = axisStyle.borderWidth ?? 3;
        const axisLineStyle = (axisStyle.borderStyle || 'solid') as React.CSSProperties['borderStyle'];
        const axisRange = getTimelineAxisRange(plan);
        const tlNodeStackMap = getTimelineNodeStackMap(nodes);
        const axisPanelX = timelineAxisPanelPos?.x ?? (isVerticalTimeline ? TL_AXIS_X + 18 : axisRange.start);
        const axisPanelY = timelineAxisPanelPos?.y ?? (isVerticalTimeline ? axisRange.start : TL_AXIS_Y + 18);
        const axisSliderBg = isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.1)';
        const setAxisWidthFromPointer = (e: React.PointerEvent<HTMLDivElement>) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            updateTimelineAxisStyle({ borderWidth: Math.max(1, Math.round(1 + pct * 11)) });
        };
        const setAxisOpacityFromPointer = (e: React.PointerEvent<HTMLDivElement>) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const pct = Math.round(Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)));
            updateTimelineAxisStyle({ borderOpacity: pct });
        };
        const getAxisPosFromEvent = (e: React.MouseEvent | React.PointerEvent, start = axisRange.start) => {
            const axisRect = (e.currentTarget as HTMLElement).getBoundingClientRect();
            const length = Math.max(1, axisRange.end - start);
            if (isVerticalTimeline) {
                const ratio = axisRect.height > 0 ? (e.clientY - axisRect.top) / axisRect.height : 0;
                return Math.max(start, Math.min(axisRange.end, start + ratio * length));
            }
            const ratio = axisRect.width > 0 ? (e.clientX - axisRect.left) / axisRect.width : 0;
            return Math.max(start, Math.min(axisRange.end, start + ratio * length));
        };
        const openAxisPanel = (e: React.MouseEvent) => {
            e.stopPropagation();
            const fishboneEl = (e.currentTarget as HTMLElement).closest('.gp-fishbone-canvas') as HTMLElement | null;
            const fishboneRect = fishboneEl?.getBoundingClientRect();
            if (fishboneRect) {
                setTimelineAxisPanelPos({
                    x: (e.clientX - fishboneRect.left) / scale + 12,
                    y: (e.clientY - fishboneRect.top) / scale + 12,
                });
            } else {
                setTimelineAxisPanelPos(isVerticalTimeline
                    ? { x: TL_AXIS_X + 18, y: axisRange.start }
                    : { x: axisRange.start, y: TL_AXIS_Y + 18 });
            }
            setIsTimelineAxisStyleOpen(true);
        };

        return (
            <div
                className={`gp-fishbone-canvas ${isVerticalTimeline ? 'is-vertical' : 'is-horizontal'}`}
                style={{ width: TL_CANVAS_W, height: TL_CANVAS_H, position: 'relative' }}
                onClick={() => setIsTimelineAxisStyleOpen(false)}
                onPointerMove={handleTLNodePointerMove}
                onPointerUp={handleTLNodePointerUp}
                onMouseMove={(e) => {
                    if (!(e.target as HTMLElement).closest('.gp-fishbone-axis, .gp-fishbone-add-btn')) {
                        setTlAxisHoverX(null);
                    }
                }}
                onMouseLeave={() => { if (!draggingTLNodeId) setTlAxisHoverX(null); }}
            >
                <div
                    className="gp-fishbone-axis gp-fishbone-axis-style-zone"
                    style={isVerticalTimeline ? {
                        top: axisRange.start,
                        left: TL_AXIS_X - 9,
                        width: 18,
                        height: Math.max(18, axisRange.addStart - axisRange.start),
                        background: 'transparent',
                    } : {
                        top: TL_AXIS_Y - 9,
                        left: axisRange.start,
                        width: Math.max(18, axisRange.addStart - axisRange.start),
                        height: 18,
                        background: 'transparent',
                    }}
                    onMouseEnter={() => setTlAxisHoverX(null)}
                    onMouseMove={() => setTlAxisHoverX(null)}
                    onDoubleClick={openAxisPanel}
                    title="双击调整轴线样式"
                >
                    <div
                        style={isVerticalTimeline ? {
                            position: 'absolute',
                            top: 0,
                            bottom: 0,
                            left: '50%',
                            width: 0,
                            borderLeft: `${axisWidth}px ${axisLineStyle} ${axisColor}`,
                            transform: 'translateX(-50%)',
                            pointerEvents: 'none',
                        } : {
                            position: 'absolute',
                            left: 0,
                            right: 0,
                            top: '50%',
                            height: 0,
                            borderTop: `${axisWidth}px ${axisLineStyle} ${axisColor}`,
                            transform: 'translateY(-50%)',
                            pointerEvents: 'none',
                        }}
                    />
                </div>
                <div
                    className="gp-fishbone-axis gp-fishbone-axis-add-zone"
                    style={isVerticalTimeline ? {
                        top: axisRange.addStart,
                        left: TL_AXIS_X - 9,
                        width: 18,
                        height: Math.max(18, axisRange.end - axisRange.addStart),
                        background: 'transparent',
                    } : {
                        top: TL_AXIS_Y - 9,
                        left: axisRange.addStart,
                        width: Math.max(18, axisRange.end - axisRange.addStart),
                        height: 18,
                        background: 'transparent',
                    }}
                    onMouseEnter={(e) => setTlAxisHoverX(getAxisPosFromEvent(e, axisRange.addStart))}
                    onMouseMove={(e) => setTlAxisHoverX(getAxisPosFromEvent(e, axisRange.addStart))}
                    onDoubleClick={openAxisPanel}
                    title="悬停显示添加按钮，双击调整轴线样式"
                >
                    <div
                        style={isVerticalTimeline ? {
                            position: 'absolute',
                            top: 0,
                            bottom: 0,
                            left: '50%',
                            width: 0,
                            borderLeft: `${axisWidth}px ${axisLineStyle} ${axisColor}`,
                            transform: 'translateX(-50%)',
                            pointerEvents: 'none',
                        } : {
                            position: 'absolute',
                            left: 0,
                            right: 0,
                            top: '50%',
                            height: 0,
                            borderTop: `${axisWidth}px ${axisLineStyle} ${axisColor}`,
                            transform: 'translateY(-50%)',
                            pointerEvents: 'none',
                        }}
                    />
                </div>
                {isTimelineAxisStyleOpen && (
                    <div className="gp-axis-style-popover" style={{ position: 'absolute', left: axisPanelX, top: axisPanelY }} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()}>
                        <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 8, textAlign: 'center' }}>轴线样式</div>
                        <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 5 }}>轴线颜色</div>
                        {[NODE_COLORS.slice(0, 9), NODE_COLORS.slice(9)].map((row, ri) => (
                            <div key={ri} style={{ display: 'flex', gap: 3, marginBottom: 3 }}>
                                {row.map((c, i) => (
                                    <div key={`${ri}-${i}`} className="gp-timeline-color-swatch"
                                        title={c || '默认'}
                                        style={{ background: c || 'transparent', borderColor: (!c && !axisStyle.borderColor) || axisStyle.borderColor === c ? 'var(--primary-color)' : 'rgba(0,0,0,0.15)' }}
                                        onClick={() => updateTimelineAxisStyle({ borderColor: c || undefined })}>
                                        {c === null && <span />}
                                    </div>
                                ))}
                            </div>
                        ))}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
                            <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>自定义</span>
                            <input type="color" value={axisStyle.borderColor && axisStyle.borderColor !== 'transparent' ? axisStyle.borderColor : '#3498db'}
                                onChange={e => updateTimelineAxisStyle({ borderColor: e.target.value })}
                                style={{ width: 22, height: 18, border: 'none', padding: 0, borderRadius: 3, cursor: 'pointer' }}
                            />
                        </div>
                        <div style={{ marginTop: 8 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
                                <span>不透明度</span><span>{axisOpacity}%</span>
                            </div>
                            <div
                                style={{ height: 4, borderRadius: 2, background: axisSliderBg, cursor: 'pointer', position: 'relative', userSelect: 'none' }}
                                onPointerDown={e => { e.stopPropagation(); e.preventDefault(); (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId); setAxisOpacityFromPointer(e); }}
                                onPointerMove={e => { if (e.buttons !== 1) return; e.stopPropagation(); setAxisOpacityFromPointer(e); }}
                                onPointerUp={e => (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId)}
                            >
                                <div style={{ height: '100%', width: `${axisOpacity}%`, background: 'var(--primary-color)', borderRadius: 2, pointerEvents: 'none' }} />
                                <div style={{ position: 'absolute', top: '50%', left: `${axisOpacity}%`, transform: 'translate(-50%, -50%)', width: 10, height: 10, borderRadius: '50%', background: 'var(--primary-color)', border: '2px solid #fff', boxShadow: '0 1px 3px rgba(0,0,0,0.3)', pointerEvents: 'none' }} />
                            </div>
                        </div>
                        <div style={{ marginTop: 8 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
                                <span>轴线粗细</span><span>{axisWidth}px</span>
                            </div>
                            <div
                                style={{ height: 4, borderRadius: 2, background: axisSliderBg, cursor: 'pointer', position: 'relative', userSelect: 'none' }}
                                onPointerDown={e => { e.stopPropagation(); e.preventDefault(); (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId); setAxisWidthFromPointer(e); }}
                                onPointerMove={e => { if (e.buttons !== 1) return; e.stopPropagation(); setAxisWidthFromPointer(e); }}
                                onPointerUp={e => (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId)}
                            >
                                <div style={{ height: '100%', width: `${((axisWidth - 1) / 11) * 100}%`, background: 'var(--primary-color)', borderRadius: 2, pointerEvents: 'none' }} />
                                <div style={{ position: 'absolute', top: '50%', left: `${((axisWidth - 1) / 11) * 100}%`, transform: 'translate(-50%, -50%)', width: 10, height: 10, borderRadius: '50%', background: 'var(--primary-color)', border: '2px solid #fff', boxShadow: '0 1px 3px rgba(0,0,0,0.3)', pointerEvents: 'none' }} />
                            </div>
                        </div>
                        <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-secondary)', marginTop: 8, marginBottom: 5 }}>线条样式</div>
                        <div style={{ display: 'flex', gap: 4 }}>
                            {([['solid', '——'], ['dashed', '- - -'], ['dotted', '· · ·']] as const).map(([v, label]) => (
                                <button key={v} className={axisLineStyle === v ? 'active' : ''} onClick={() => updateTimelineAxisStyle({ borderStyle: v })} style={{ flex: 1, minWidth: 0 }}>{label}</button>
                            ))}
                        </div>
                    </div>
                )}
                {nodes.length === 0 && (
                    <div className="gp-fishbone-empty" style={isVerticalTimeline ? { left: TL_AXIS_X + 36, top: 220, transform: 'none' } : { top: TL_AXIS_Y - 66 }}>
                        悬停时间轴，点击 + 开始添加节点
                    </div>
                )}
                {nodes.map((node, idx) => {
                    const pos = getTLNodePos(node, idx, isVerticalTimeline ? 'vertical' : 'horizontal', tlNodeStackMap.get(node.id) || 0);
                    return (
                        <TimelineNode
                            key={node.id}
                            node={node}
                            x={pos.x}
                            y={pos.y}
                            side={pos.side}
                            axisY={TL_AXIS_Y}
                            axisX={TL_AXIS_X}
                            layout={isVerticalTimeline ? 'vertical' : 'horizontal'}
                            isDragging={draggingTLNodeId === node.id}
                            isKeyboardFocused={hoveredNodeId === node.id}
                            onPointerDown={handleTLNodePointerDown}
                            onPointerMove={handleTLNodePointerMove}
                            onPointerUp={handleTLNodePointerUp}
                            onLinePointerDown={handleTLLinePointerDown}
                            onUpdate={updateNode}
                            onDelete={deleteNode}
                            onStyleChange={updateNodeStylePartial}
                            onStatusChange={updateNodeStatus}
                            onDuplicate={duplicateNode}
                            onEditAttachment={handleEditAttachment}
                            selectedNodeId={selectedNodeId}
                            onSelectNode={(id) => handleSelectNode(id, false)}
                            isDark={isDark}
                            nodeStatsMap={nodeStatsMap}
                            planId={plan?.id}
                            onNavigate={onNavigate}
                        />
                    );
                })}
                {tlAxisHoverX !== null && (
                    <button
                        className="gp-fishbone-add-btn"
                        style={isVerticalTimeline
                            ? { left: TL_AXIS_X - 13, top: Math.max(axisRange.start, Math.min(axisRange.end, tlAxisHoverX)) - 13 }
                            : { left: Math.max(axisRange.start, Math.min(axisRange.end, tlAxisHoverX)) - 13, top: TL_AXIS_Y - 13 }}
                        onMouseDown={e => e.stopPropagation()}
                        onMouseEnter={() => { if (tlAxisHoverX !== null) setTlAxisHoverX(tlAxisHoverX); }}
                        onMouseLeave={() => setTlAxisHoverX(null)}
                        onClick={e => { e.stopPropagation(); addTimelineNode(tlAxisHoverX); setTlAxisHoverX(null); }}
                        title="添加节点"
                    >+</button>
                )}
            </div>
        );
    };

    const updateNode = (nodeId: string, newContent: string) => {
        if (!activePlanId) return;
        const updateRecursive = (node: PlanNode): PlanNode => {
            if (node.id === nodeId) return { ...node, content: newContent };
            return { ...node, children: node.children.map(updateRecursive) };
        };
        setPlans(prevPlans => prevPlans.map(p => p.id === activePlanId ? { ...p, root: updateRecursive(p.root) } : p));
    };

    const updateNodeColor = (nodeId: string, bg: string, border: string, text?: string) => {
        if (!activePlan) return;
        
        const updateRecursive = (node: PlanNode, applyToChildren: boolean = false): PlanNode => {
            let newNode = { ...node };
            
            // If we found the target node, apply color and set flag to apply to all descendants
            if (node.id === nodeId) {
                newNode.style = { backgroundColor: bg, borderColor: border, textColor: text };
                applyToChildren = true;
            } else if (applyToChildren) {
                // If we are in a descendant of the target node, apply color
                newNode.style = { backgroundColor: bg, borderColor: border, textColor: text };
            }

            // Recurse
            newNode.children = node.children.map(child => updateRecursive(child, applyToChildren));
            return newNode;
        };

        const newRoot = updateRecursive(activePlan.root);
        setPlans(plans.map(p => p.id === activePlanId ? { ...p, root: newRoot } : p));
        
        // Don't close popover immediately to allow multiple edits? Or close it?
        // User asked: "popup disappears if click outside". So clicking inside should keep it open?
        // Usually color pickers close on selection. Let's keep it open for now or close?
        // Previous behavior was close on selection. Let's close it.
        setActivePopover(null);
    };

    const updateNodeStylePartial = (nodeId: string, partialStyle: Partial<NodeStyle>) => {
        if (!activePlan) return;
        const updateRecursive = (node: PlanNode): PlanNode => {
            if (node.id === nodeId) return { ...node, style: { ...node.style, ...partialStyle } };
            return { ...node, children: node.children.map(updateRecursive) };
        };
        setPlans(plans.map(p => p.id === activePlanId ? { ...p, root: updateRecursive(activePlan.root) } : p));
    };

    const updateNodeStatus = (nodeId: string, status: NodeStatus | undefined) => {
        if (!activePlan) return;
        const updateRecursive = (node: PlanNode): PlanNode => {
            if (node.id === nodeId) return { ...node, status };
            return { ...node, children: node.children.map(updateRecursive) };
        };
        setPlans(plans.map(p => p.id === activePlanId ? { ...p, root: updateRecursive(activePlan.root) } : p));
    };

    const updateTableBarStatus = (nodeId: string, barId: string, status: NodeStatus | undefined) => {
        if (!activePlan) return;
        const updateRecursive = (node: PlanNode): PlanNode => {
            if (node.id === nodeId) {
                const updatedBars = node.tableBars?.map(bar =>
                    bar.id === barId ? { ...bar, status } : bar
                );
                return { ...node, tableBars: updatedBars };
            }
            return { ...node, children: node.children.map(updateRecursive) };
        };
        setPlans(plans.map(p => p.id === activePlanId ? { ...p, root: updateRecursive(activePlan.root) } : p));
    };

    const updateNodeFields = (nodeId: string, fields: Partial<PlanNode>) => {
        if (!activePlanId) return;
        const updateRecursive = (node: PlanNode): PlanNode => {
            if (node.id === nodeId) return { ...node, ...fields };
            return { ...node, children: node.children.map(updateRecursive) };
        };
        setPlans(prevPlans => prevPlans.map(p => p.id === activePlanId ? { ...p, root: updateRecursive(p.root) } : p));
    };

    const updateNodeAttachment = (nodeId: string, attachment: NodeAttachment | undefined) => {
        if (!activePlan) return;
        const updateRecursive = (node: PlanNode): PlanNode => {
            if (node.id === nodeId) return { ...node, attachment };
            return { ...node, children: node.children.map(updateRecursive) };
        };
        const newRoot = updateRecursive(activePlan.root);
        setPlans(plans.map(p => p.id === activePlanId ? { ...p, root: newRoot } : p));
    };

    const updateGanttBarAttachmentGlobal = (nodeId: string, barId: string, attachment: NodeAttachment | undefined) => {
        if (!activePlan) return;
        const updateRecursive = (node: PlanNode): PlanNode => {
            if (node.id === nodeId) {
                const sourceBars = node.ganttBars ?? [{ id: 'primary', start: node.ganttBarStart ?? 0, end: node.ganttBarEnd ?? node.ganttBarStart ?? 0, text: node.ganttBarText }];
                return { ...node, ganttBars: sourceBars.map(bar => bar.id === barId ? { ...bar, attachment } : bar) };
            }
            return { ...node, children: node.children.map(updateRecursive) };
        };
        const newRoot = updateRecursive(activePlan.root);
        setPlans(plans.map(p => p.id === activePlanId ? { ...p, root: newRoot } : p));
    };

    const updateTableBarAttachmentGlobal = (nodeId: string, barId: string, attachment: NodeAttachment | undefined) => {
        if (!activePlan) return;
        const updateRecursive = (node: PlanNode): PlanNode => {
            if (node.id === nodeId) {
                const sourceBars = node.tableBars ?? [];
                return { ...node, tableBars: sourceBars.map(bar => bar.id === barId ? { ...bar, attachment } : bar) };
            }
            return { ...node, children: node.children.map(updateRecursive) };
        };
        const newRoot = updateRecursive(activePlan.root);
        setPlans(plans.map(p => p.id === activePlanId ? { ...p, root: newRoot } : p));
    };

    const handleEditAttachment = (nodeId: string) => {
        setGanttAttachmentTarget(null);
        setAttachmentNodeId(nodeId);
        // Find current attachment
        if (!activePlan) return;
        const findNode = (node: PlanNode): PlanNode | null => {
            if (node.id === nodeId) return node;
            for (const child of node.children) {
                const found = findNode(child);
                if (found) return found;
            }
            return null;
        };
        const node = findNode(activePlan.root);
        if (node && node.attachment) {
            setAttachmentData({
                type: node.attachment.type,
                path: node.attachment.path,
                description: node.attachment.description || ''
            });
        } else {
            setAttachmentData({ type: 'url', path: '', description: '' });
        }
        setIsAttachmentModalOpen(true);
    };

    const confirmSaveAttachment = () => {
        if (!attachmentNodeId || !attachmentData.path) return;
        const attachment = {
            type: attachmentData.type,
            path: attachmentData.path,
            description: attachmentData.description
        };
        if (tableAttachmentTarget) updateTableBarAttachmentGlobal(tableAttachmentTarget.nodeId, tableAttachmentTarget.barId, attachment);
        else if (ganttAttachmentTarget) updateGanttBarAttachmentGlobal(ganttAttachmentTarget.nodeId, ganttAttachmentTarget.barId, attachment);
        else updateNodeAttachment(attachmentNodeId, attachment);
        setIsAttachmentModalOpen(false);
        setAttachmentNodeId(null);
        setGanttAttachmentTarget(null);
        setTableAttachmentTarget(null);
    };

    const confirmRemoveAttachment = () => {
        if (!attachmentNodeId) return;
        if (tableAttachmentTarget) updateTableBarAttachmentGlobal(tableAttachmentTarget.nodeId, tableAttachmentTarget.barId, undefined);
        else if (ganttAttachmentTarget) updateGanttBarAttachmentGlobal(ganttAttachmentTarget.nodeId, ganttAttachmentTarget.barId, undefined);
        else updateNodeAttachment(attachmentNodeId, undefined);
        setIsAttachmentModalOpen(false);
        setAttachmentNodeId(null);
        setGanttAttachmentTarget(null);
        setTableAttachmentTarget(null);
    };

    const addChild = (parentId: string) => {
        if (!activePlan || !activePlanId) return;
        // Find parent to inherit color
        const findParent = (node: PlanNode): PlanNode | null => {
            if (node.id === parentId) return node;
            for (const child of node.children) {
                const found = findParent(child);
                if (found) return found;
            }
            return null;
        };
        const parentNode = findParent(activePlan.root);

        const newNode: PlanNode = {
            id: Date.now().toString(),
            content: '新节点',
            style: parentNode?.style ? { ...parentNode.style } : undefined, // Inherit color
            branchSide: parentId === activePlan.root.id ? getNextRootChildSide(activePlan.root.children) : undefined,
            children: []
        };

        const addRecursive = (node: PlanNode): PlanNode => {
            if (node.id === parentId) return { ...node, children: [...node.children, newNode] };
            return { ...node, children: node.children.map(addRecursive) };
        };
        pendingFocusRef.current = newNode.id;
        setSelectedNodeId(newNode.id);
        setSelectedNodeIds(new Set([newNode.id]));
        setHoveredNodeId(null);
        setPlans(prevPlans => prevPlans.map(p => p.id === activePlanId ? { ...p, root: addRecursive(p.root) } : p));
    };

    const duplicateNode = (nodeId: string) => {
        if (!activePlan || !activePlanId) return;
        const isTable = activePlan.type === 'table' || activePlan.type === 'gantt';
        const isRootAsRow = isTable && activePlan.root.isTableRow !== false && nodeId === activePlan.root.id;
        if (nodeId === activePlan.root.id && !isRootAsRow) return; // 非表格模式下根节点不可复制

        const uniqueSeed = Date.now();
        let nodeCounter = 0;
        const cloneNodeTree = (node: PlanNode): PlanNode => ({
            ...node,
            style: node.style ? { ...node.style } : undefined,
            timelineX: activePlan.type === 'timeline-axis' ? (node.timelineX ?? 240) + 48 : node.timelineX,
            id: `${uniqueSeed}-node-${nodeCounter++}`,
            children: node.children.map(cloneNodeTree),
        });

        // 特殊情况：表格/甘特图中复制作为行使用的root节点
        if (isRootAsRow) {
            const clone = cloneNodeTree(activePlan.root);
            // 在root的children开头插入副本（作为第一行下面）
            const newRoot = { ...activePlan.root, children: [clone, ...activePlan.root.children] };
            setPlans(prevPlans => prevPlans.map(p => p.id === activePlanId ? { ...p, root: newRoot } : p));
            setSelectedNodeId(clone.id);
            setSelectedNodeIds(new Set([clone.id]));
            setHoveredNodeId(null);
            return;
        }

        let newNodeId: string | null = null;
        const dupRecursive = (node: PlanNode): PlanNode => {
            const idx = node.children.findIndex(c => c.id === nodeId);
            if (idx !== -1) {
                const clone = cloneNodeTree(node.children[idx]);
                newNodeId = clone.id;
                const newChildren = [...node.children];
                newChildren.splice(idx + 1, 0, clone);
                return { ...node, children: newChildren };
            }
            return { ...node, children: node.children.map(dupRecursive) };
        };

        const newRoot = dupRecursive(activePlan.root);
        setPlans(prevPlans => prevPlans.map(p => p.id === activePlanId ? { ...p, root: newRoot } : p));
        if (newNodeId) {
            setSelectedNodeId(newNodeId);
            setSelectedNodeIds(new Set([newNodeId]));
            setHoveredNodeId(null);
        }
    };

    const doDeleteNode = (nodeId: string) => {
        if (!activePlan) return;
        if (nodeId === activePlan.root.id) return;
        const deleteRecursive = (node: PlanNode): PlanNode => {
            return { ...node, children: node.children.filter(c => c.id !== nodeId).map(deleteRecursive) };
        };
        const newRoot = deleteRecursive(activePlan.root);
        setPlans(plans.map(p => p.id === activePlanId ? { ...p, root: newRoot } : p));
    };

    const doDeleteNodes = (ids: Set<string>) => {
        if (!activePlan || ids.size === 0) return;
        const toDelete = new Set([...ids].filter(id => id !== activePlan.root.id));
        if (toDelete.size === 0) return;
        const del = (node: PlanNode): PlanNode => ({
            ...node, children: node.children.filter(c => !toDelete.has(c.id)).map(del)
        });
        setPlans(plans.map(p => p.id === activePlanId ? { ...p, root: del(activePlan.root) } : p));
        setSelectedNodeId(null);
        setSelectedNodeIds(new Set());
        setHoveredNodeId(null);
    };

    // 删除节点：弹出统一确认框（单选或框选多选）
    const deleteNode = (nodeId: string) => {
        if (!activePlan || nodeId === activePlan.root.id) return;
        const findLabel = (n: PlanNode): string | null => {
            if (n.id === nodeId) return n.content;
            for (const c of n.children) {
                const r = findLabel(c);
                if (r !== null) return r;
            }
            return null;
        };
        const label = findLabel(activePlan.root) || '该节点';
        // 时间轴没有子节点，不提示“子节点”
        const isTimeline = activePlan.type === 'timeline-axis';
        setGpDelete({
            title: '删除节点',
            message: isTimeline
                ? `确定要删除节点「${label}」吗？`
                : `确定要删除节点「${label}」吗？其下所有子节点也会被一并删除。`,
            onConfirm: () => doDeleteNode(nodeId),
        });
    };

    const deleteNodes = (ids: Set<string>) => {
        if (!activePlan || ids.size === 0) return;
        const toDelete = [...ids].filter(id => id !== activePlan.root.id);
        if (toDelete.length === 0) return;
        // 时间轴没有子节点，不提示“子节点”
        const isTimeline = activePlan.type === 'timeline-axis';
        setGpDelete({
            title: '删除节点',
            message: isTimeline
                ? `确定要删除选中的 ${toDelete.length} 个节点吗？`
                : `确定要删除选中的 ${toDelete.length} 个节点吗？其下所有子节点也会被一并删除。`,
            onConfirm: () => doDeleteNodes(new Set(toDelete)),
        });
    };

    const moveNode = (draggedId: string, targetId: string, position: 'before' | 'after' | 'child' | 'parent' | 'swap', rootSide?: BranchSide) => {
        if (!activePlan || !activePlanId || draggedId === targetId) return;
        if (activePlan.root.id === draggedId) return; // Cannot move root

        const findNode = (node: PlanNode, id: string): PlanNode | null => {
            if (node.id === id) return node;
            for (const child of node.children) {
                const found = findNode(child, id);
                if (found) return found;
            }
            return null;
        };

        const draggedNode = findNode(activePlan.root, draggedId);
        if (!draggedNode) return;

        const isDescendant = (parent: PlanNode, target: string): boolean => {
            if (parent.id === target) return true;
            return parent.children.some(child => isDescendant(child, target));
        };

        if (isDescendant(draggedNode, targetId)) {
            console.warn("Cannot move a node into its own descendant");
            return;
        }

        const removeNode = (node: PlanNode): { node: PlanNode; removed: PlanNode | null } => {
            let removed: PlanNode | null = null;
            let changed = false;
            const nextChildren: PlanNode[] = [];

            for (const child of node.children) {
                if (child.id === draggedId) {
                    removed = child;
                    changed = true;
                    continue;
                }
                const result = removeNode(child);
                if (result.removed) removed = result.removed;
                if (result.node !== child) changed = true;
                nextChildren.push(result.node);
            }

            return { node: changed ? { ...node, children: nextChildren } : node, removed };
        };

        const insertNode = (node: PlanNode, moved: PlanNode): PlanNode => {
            if (position === 'child' && node.id === targetId) {
                const movedWithSide = node.id === activePlan.root.id
                    ? { ...moved, branchSide: rootSide || moved.branchSide }
                    : { ...moved, branchSide: undefined };
                return { ...node, children: [...node.children, movedWithSide] };
            }

            if (position !== 'child') {
                const targetIndex = node.children.findIndex(child => child.id === targetId);
                if (targetIndex !== -1) {
                    const nextChildren = [...node.children];
                    if (position === 'parent') {
                        const targetNode = nextChildren[targetIndex];
                        const movedWithSide = node.id === activePlan.root.id
                            ? { ...moved, branchSide: targetNode.branchSide }
                            : { ...moved, branchSide: undefined };
                        const targetAsChild = { ...targetNode, branchSide: undefined };
                        nextChildren.splice(targetIndex, 1, {
                            ...movedWithSide,
                            children: [...movedWithSide.children, targetAsChild],
                        });
                    } else {
                        const movedWithSide = node.id === activePlan.root.id
                            ? { ...moved, branchSide: rootSide || moved.branchSide }
                            : { ...moved, branchSide: undefined };
                        nextChildren.splice(position === 'before' ? targetIndex : targetIndex + 1, 0, movedWithSide);
                    }
                    return { ...node, children: nextChildren };
                }
            }

            let changed = false;
            const nextChildren = node.children.map(child => {
                const nextChild = insertNode(child, moved);
                if (nextChild !== child) changed = true;
                return nextChild;
            });
            return changed ? { ...node, children: nextChildren } : node;
        };

        if (position === 'swap') return;

        const { node: rootWithoutDragged, removed } = removeNode(activePlan.root);
        if (!removed) return;
        const nextRoot = normalizeRootChildSides(insertNode(rootWithoutDragged, removed));

        justFinishedDraggingRef.current = draggedId;
        setTimeout(() => {
            if (justFinishedDraggingRef.current === draggedId) {
                justFinishedDraggingRef.current = null;
            }
        }, 150);

        setPlans(prev => prev.map(p => p.id === activePlanId ? { ...p, root: nextRoot } : p));
        setSelectedNodeId(null);
        setSelectedNodeIds(new Set());
        setHoveredNodeId(null);
    };

    const moveNodes = (ids: Set<string>, targetId: string, position: 'before' | 'after' | 'child', rootSide?: BranchSide) => {
        if (!activePlan || ids.size === 0) return;
        const rootClone = JSON.parse(JSON.stringify(activePlan.root)) as PlanNode;

        const isDescendantOf = (node: PlanNode, targetId: string): boolean => {
            if (node.id === targetId) return true;
            return node.children.some(c => isDescendantOf(c, targetId));
        };

        // Collect nodes to move: skip root, skip nodes that are ancestors of target
        const toMove: PlanNode[] = [];
        const collectToMove = (node: PlanNode) => {
            if (ids.has(node.id) && node.id !== rootClone.id && !isDescendantOf(node, targetId)) {
                toMove.push(JSON.parse(JSON.stringify(node)));
            } else {
                node.children.forEach(collectToMove);
            }
        };
        collectToMove(rootClone);
        if (toMove.length === 0) return;

        const validIds = new Set(toMove.map(n => n.id));

        // Remove valid nodes from tree
        const removeNodes = (node: PlanNode): PlanNode => ({
            ...node,
            children: node.children.filter(c => !validIds.has(c.id)).map(removeNodes),
        });
        let newRoot = removeNodes(rootClone);

        const movedNodes = (targetId === rootClone.id && rootSide)
            ? toMove.map(n => ({ ...n, branchSide: rootSide }))
            : toMove;

        // Insert at target
        if (position === 'child') {
            const insert = (node: PlanNode): PlanNode => {
                if (node.id === targetId) return { ...node, children: [...node.children, ...movedNodes.map(n => node.id === rootClone.id && rootSide ? { ...n, branchSide: rootSide } : { ...n, branchSide: undefined })] };
                return { ...node, children: node.children.map(insert) };
            };
            newRoot = insert(newRoot);
        } else {
            const insertSibling = (node: PlanNode): PlanNode => {
                const idx = node.children.findIndex(c => c.id === targetId);
                if (idx !== -1) {
                    const next = [...node.children];
                    next.splice(position === 'before' ? idx : idx + 1, 0, ...movedNodes);
                    return { ...node, children: next };
                }
                return { ...node, children: node.children.map(insertSibling) };
            };
            newRoot = insertSibling(newRoot);
        }

        // Set ref to prevent immediate re-selection of the dragged node
        if (ids.size > 0) {
            const firstId = [...ids][0];
            justFinishedDraggingRef.current = firstId;
            setTimeout(() => {
                if (justFinishedDraggingRef.current === firstId) {
                    justFinishedDraggingRef.current = null;
                }
            }, 150);
        }

        newRoot = normalizeRootChildSides(newRoot);
        setPlans(prev => prev.map(p => p.id === activePlanId ? { ...p, root: newRoot } : p));
        setSelectedNodeIds(new Set());
        setSelectedNodeId(null);
        setHoveredNodeId(null);
    };

    const toggleSidebarExpand = (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        setExpandedSidebarIds(prev =>
            prev.includes(id) ? prev.filter(pid => pid !== id) : [...prev, id]
        );
    };

    const deletePlanById = (id: string) => {
        if (plans.length <= 1) {
            alert("至少保留一个计划");
            return;
        }
        const plan = plans.find(p => p.id === id);
        setGpDelete({
            title: '删除计划',
            message: `确定要删除计划「${plan?.title || ''}」吗？其下的子计划也会被一并删除。`,
            onConfirm: () => {
                // Recursive delete
                const getDescendants = (parentId: string): string[] => {
                    const children = plans.filter(p => p.parentId === parentId);
                    let ids = children.map(p => p.id);
                    children.forEach(c => {
                        ids = [...ids, ...getDescendants(c.id)];
                    });
                    return ids;
                };
                const idsToDelete = [id, ...getDescendants(id)];

                const newPlans = plans.filter(p => !idsToDelete.includes(p.id));
                setPlans(newPlans);
                if (idsToDelete.includes(activePlanId || '')) {
                    setActivePlanId(newPlans[0]?.id || null);
                }
            },
        });
    };

    const openEditModalById = (planId: string) => {
        const plan = plans.find(p => p.id === planId);
        if (!plan) return;
        setEditPlanId(plan.id);
        setEditPlanTitle(plan.title);
        setEditPlanIcon(plan.icon || '📅');
        setEditPlanCustomIcon(plan.customIcon || '');
        setEditPlanParentId(plan.parentId || '');
        setExpandedSelectorIds([]); // Reset tree selectors
        setIsEditModalOpen(true);
    };

    const duplicatePlan = (planId: string) => {
        const sourcePlan = plans.find(p => p.id === planId);
        if (!sourcePlan) return;

        const getDescendantIds = (parentId: string): string[] => {
            const children = plans.filter(p => p.parentId === parentId);
            let ids = children.map(c => c.id);
            children.forEach(child => {
                ids = [...ids, ...getDescendantIds(child.id)];
            });
            return ids;
        };

        const subtreeIds = [planId, ...getDescendantIds(planId)];
        const subtreeSet = new Set(subtreeIds);
        const sourcePlans = plans.filter(p => subtreeSet.has(p.id));

        const planIdMap = new Map<string, string>();
        const uniqueSeed = Date.now();
        sourcePlans.forEach((p, index) => {
            planIdMap.set(p.id, `${uniqueSeed}-plan-${index}`);
        });

        let nodeCounter = 0;
        const cloneNodeTree = (node: PlanNode): PlanNode => ({
            ...node,
            id: `${uniqueSeed}-node-${nodeCounter++}`,
            children: node.children.map(cloneNodeTree),
        });

        const copiedPlans: GrandPlan[] = sourcePlans.map((plan) => {
            const isRootCopy = plan.id === planId;
            const mappedParentId = isRootCopy
                ? plan.parentId
                : (plan.parentId ? planIdMap.get(plan.parentId) : undefined);

            return {
                ...plan,
                id: planIdMap.get(plan.id) || plan.id,
                title: isRootCopy ? `${plan.title} 副本` : plan.title,
                parentId: mappedParentId,
                root: cloneNodeTree(plan.root),
            };
        });

        const newRootId = planIdMap.get(planId);
        setPlans(prev => [...prev, ...copiedPlans]);
        if (newRootId) {
            setActivePlanId(newRootId);
            setExpandedSidebarIds(prev => prev.includes(newRootId) ? prev : [...prev, newRootId]);
        }
    };

    const getSidebarMenuPosition = (rowRect: DOMRect) => {
        const x = Math.min(
            rowRect.right + SIDEBAR_CONTEXT_MENU_GAP,
            window.innerWidth - SIDEBAR_CONTEXT_MENU_WIDTH - SIDEBAR_CONTEXT_MENU_PADDING,
        );
        const centeredY = rowRect.top + rowRect.height / 2 - SIDEBAR_CONTEXT_MENU_ESTIMATED_HEIGHT / 2;
        const y = Math.max(
            SIDEBAR_CONTEXT_MENU_PADDING,
            Math.min(centeredY, window.innerHeight - SIDEBAR_CONTEXT_MENU_ESTIMATED_HEIGHT - SIDEBAR_CONTEXT_MENU_PADDING),
        );
        return { x, y };
    };

    const handlePlanContextMenu = (event: React.MouseEvent<HTMLDivElement>, planId: string) => {
        event.preventDefault();
        event.stopPropagation();
        const rowRect = (event.currentTarget as HTMLDivElement).getBoundingClientRect();
        const { x, y } = getSidebarMenuPosition(rowRect);
        setActivePlanId(planId);
        setPlanContextMenu({ x, y, planId });
    };

    const handlePlanContextAction = (action: 'edit' | 'delete' | 'copy') => {
        if (!planContextMenu) return;
        const targetPlanId = planContextMenu.planId;
        setPlanContextMenu(null);

        if (action === 'edit') {
            openEditModalById(targetPlanId);
            return;
        }
        if (action === 'delete') {
            deletePlanById(targetPlanId);
            return;
        }
        duplicatePlan(targetPlanId);
    };

    const handleEditSubmit = () => {
        if (editPlanId && editPlanTitle.trim()) {
            // Cycle Check: Ensure target parent is not a descendant of itself
            if (editPlanParentId && isPlanDescendant(editPlanId, editPlanParentId)) {
                alert("不能将母计划设置为自身的子计划！");
                return;
            }
            if (editPlanParentId === editPlanId) {
                alert("不能将母计划设置为自己本身！");
                return;
            }

            setPlans(plans.map(p => p.id === editPlanId ? {
                ...p,
                title: editPlanTitle.trim(),
                icon: editPlanIcon,
                customIcon: editPlanCustomIcon || undefined,
                parentId: editPlanParentId || undefined
            } : p));
        }
        setIsEditModalOpen(false);
        setEditPlanId(null);
    };

    // Sidebar Drag and Drop Handlers
    const handlePlanDragStart = (e: React.DragEvent, planId: string) => {
        e.stopPropagation();
        setDraggedPlanId(planId);
        e.dataTransfer.setData('planId', planId);
        e.dataTransfer.effectAllowed = 'move';
    };

    const handlePlanDragOver = (e: React.DragEvent, targetId: string) => {
        e.preventDefault();
        e.stopPropagation();
        if (draggedPlanId === targetId) return;

        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const y = e.clientY - rect.top;
        const height = rect.height;

        if (y < height * 0.25) setDropPosition('top');
        else if (y > height * 0.75) setDropPosition('bottom');
        else setDropPosition('inside');

        setDragOverPlanId(targetId);
    };

    const handlePlanDragLeave = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDragOverPlanId(null);
        setDropPosition(null);
    };

    const isPlanDescendant = (parentId: string, childId: string): boolean => {
        if (parentId === childId) return true;
        const children = plans.filter(p => p.parentId === parentId);
        for (const child of children) {
            if (isPlanDescendant(child.id, childId)) return true;
        }
        return false;
    };

    const handlePlanDrop = (e: React.DragEvent, targetId: string) => {
        e.preventDefault();
        e.stopPropagation();
        const draggedId = e.dataTransfer.getData('planId');

        if (draggedId && draggedId !== targetId) {
             movePlan(draggedId, targetId, dropPosition || 'inside');
        }

        setDraggedPlanId(null);
        setDragOverPlanId(null);
        setDropPosition(null);
    };

    const movePlan = (draggedId: string, targetId: string, position: 'top' | 'inside' | 'bottom') => {
        const draggedPlan = plans.find(p => p.id === draggedId);
        const targetPlan = plans.find(p => p.id === targetId);
        if (!draggedPlan || !targetPlan) return;

        // Cycle Check
        if (isPlanDescendant(draggedId, targetId)) {
            alert("不能将母节点移动到子节点内部");
            return;
        }

        let newPlans = [...plans];
        // Remove dragged plan
        newPlans = newPlans.filter(p => p.id !== draggedId);

        let newParentId = draggedPlan.parentId;

        if (position === 'inside') {
            newParentId = targetId;
            newPlans.push({ ...draggedPlan, parentId: newParentId });
            // Auto expand target
            if (!expandedSidebarIds.includes(targetId)) {
                setExpandedSidebarIds(prev => [...prev, targetId]);
            }
        } else {
            newParentId = targetPlan.parentId;
            const targetIndex = newPlans.findIndex(p => p.id === targetId);
            if (targetIndex !== -1) {
                const finalIndex = position === 'top' ? targetIndex : targetIndex + 1;
                newPlans.splice(finalIndex, 0, { ...draggedPlan, parentId: newParentId });
            } else {
                newPlans.push({ ...draggedPlan, parentId: newParentId });
            }
        }

        setPlans(newPlans);
    };

    // Recursive render helper for sidebar
    const renderPlanTree = (parentId: string | undefined = undefined, depth = 0) => {
        const children = plans.filter(p => p.parentId === parentId || (!parentId && !p.parentId));
        if (children.length === 0) return null;

        return children.map(p => {
            const hasChildren = plans.some(child => child.parentId === p.id);
            const isExpanded = expandedSidebarIds.includes(p.id);
            const isDragOver = dragOverPlanId === p.id;
            
            let borderStyle: React.CSSProperties = {};
            if (isDragOver) {
                if (dropPosition === 'top') borderStyle = { borderTop: '2px solid var(--primary-color)' };
                else if (dropPosition === 'bottom') borderStyle = { borderBottom: '2px solid var(--primary-color)' };
                else borderStyle = { border: '2px solid var(--primary-color)', background: 'var(--hover-bg)' };
            }

            return (
                <React.Fragment key={p.id}>
                    <div
                        className={`gp-item ${p.id === activePlanId ? 'active' : ''}`}
                        onClick={() => { setActivePlanId(p.id); setScale(1); setPan(computeInitialPan(p)); }}
                        onContextMenu={(e) => handlePlanContextMenu(e, p.id)}
                        style={{ paddingLeft: `${13 + depth * 15}px`, ...borderStyle }}
                        draggable
                        onDragStart={(e) => handlePlanDragStart(e, p.id)}
                        onDragOver={(e) => handlePlanDragOver(e, p.id)}
                        onDragLeave={handlePlanDragLeave}
                        onDrop={(e) => handlePlanDrop(e, p.id)}
                    >
                        {p.customIcon ? (
                            <img className="gp-item-icon-img" src={p.customIcon} alt="icon" />
                        ) : (
                            <span className="gp-item-icon">{p.icon || (p.type === 'gantt' ? '📊' : p.type === 'table' ? '📋' : p.type === 'timeline-axis' ? '📅' : '🌳')}</span>
                        )}
                        <span className="gp-item-title">{p.title}</span>

                        <div
                            className={`gp-tree-toggle ${!hasChildren ? 'placeholder' : ''}`}
                            onClick={(e) => {
                                if (!hasChildren) return;
                                toggleSidebarExpand(p.id, e);
                            }}
                        >
                            {hasChildren && (isExpanded ? (
                                <SvgIcon src={arrowDownIcon} size={14} style={{ transition: 'transform 0.2s', transformOrigin: 'center' }} />
                            ) : (
                                <SvgIcon src={arrowDownIcon} size={14} style={{ transform: 'rotate(-90deg)', transition: 'transform 0.2s', transformOrigin: 'center' }} />
                            ))}
                        </div>
                    </div>
                    {isExpanded && renderPlanTree(p.id, depth + 1)}
                </React.Fragment>
            );
        });
    };

    return (
        <div className="grand-plan-container">
            <div className="gp-sidebar" style={{ width: `${sidebarWidth}px`, minWidth: `${sidebarWidth}px` }}>
                <div className="gp-sidebar-header">
                    <div className="gp-sidebar-title-row">
                        <h3><SvgIcon src={goalIcon} size={14} />计划导图</h3>
                        <button className="gp-add-btn" onClick={addPlan}>+</button>
                    </div>
                </div>
                <div className="gp-list">
                    {renderPlanTree()}
                </div>
            </div>

            <div
                className="gp-sidebar-resize-handle"
                onMouseDown={handleSidebarResizeMouseDown}
                style={{
                    width: '4px',
                    cursor: 'col-resize',
                    background: 'transparent',
                    flexShrink: 0,
                }}
            />
            {planContextMenu && (
                <div
                    className="gp-context-menu"
                    style={{ left: planContextMenu.x, top: planContextMenu.y }}
                    onClick={(e) => e.stopPropagation()}
                >
                    <button className="gp-context-menu-item" onClick={() => handlePlanContextAction('copy')}>
                        <SvgIcon src={copyIcon} size={14} />
                        <span>复制</span>
                    </button>
                    <button className="gp-context-menu-item" onClick={() => handlePlanContextAction('edit')}>
                        <Pencil size={14} strokeWidth={1.5} />
                        <span>编辑</span>
                    </button>
                    <button className="gp-context-menu-item danger" onClick={() => handlePlanContextAction('delete')}>
                        <Trash2 size={14} strokeWidth={1.5} />
                        <span>删除</span>
                    </button>
                </div>
            )}

            <div className="gp-main">
                {activePlan ? (
                    <>
                        <div className="gp-toolbar">
                            <input
                                className="gp-title-input"
                                style={{ fontSize: '18px', fontWeight: 'bold', background: 'transparent' }}
                                value={activePlan.title}
                                onChange={e => updatePlanTitle(e.target.value)}
                            />
                            <div style={{ marginLeft: 'auto', display: 'flex', gap: '10px', alignItems: 'center' }}>
                                {/* View Type Label */}
                                <span style={{
                                    fontSize: '13px',
                                    fontWeight: 600,
                                    color: 'var(--primary-color)',
                                    whiteSpace: 'nowrap',
                                    userSelect: 'none',
                                }}>
                                    {activePlan.type === 'tree' ? '思维导图' : activePlan.type === 'timeline-axis' ? '时间轴' : activePlan.type === 'gantt' ? '甘特图' : activePlan.type === 'table' ? '时间表格' : '纵向导图'}
                                </span>
                                {/* Custom Layout Dropdown */}
                                <div className="gp-layout-dropdown" style={{ position: 'relative', width: '130px' }}>
                                    <div
                                        onClick={() => setIsLayoutDropdownOpen(!isLayoutDropdownOpen)}
                                        style={{
                                            width: '100%',
                                            padding: '6px 10px',
                                            borderRadius: '8px',
                                            border: '1px solid var(--border-color)',
                                            background: 'var(--card-bg)',
                                            color: 'var(--text-color)',
                                            fontSize: '13px',
                                            fontWeight: 600,
                                            cursor: 'pointer',
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'center',
                                            boxSizing: 'border-box'
                                        }}
                                    >
                                        <span>{activePlan.type === 'timeline-axis' ? (activePlan.timelineLayout === 'horizontal' ? '横向布局' : '纵向布局') : activePlan.type === 'gantt' ? (activePlan.timelineLayout === 'vertical' ? '纵向布局' : '横向布局') : activePlan.type === 'table' ? (activePlan.timelineLayout === 'vertical' ? '纵向布局' : '横向布局') : activePlan.type === 'tree' ? '横向布局' : '纵向布局'}</span>
                                        <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                                            <SvgIcon src={arrowDownIcon} size={10} style={{ transform: isLayoutDropdownOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
                                        </span>
                                    </div>
                                    {isLayoutDropdownOpen && (
                                        <div className="gp-layout-dropdown" style={{
                                            position: 'absolute',
                                            top: '100%',
                                            left: 0,
                                            right: 0,
                                            marginTop: '4px',
                                            background: 'var(--card-bg)',
                                            border: '1px solid var(--border-color)',
                                            borderRadius: '8px',
                                            boxShadow: '0 4px 12px var(--shadow-color)',
                                            zIndex: 100,
                                            overflow: 'hidden',
                                        }}>
                                            {activePlan.type === 'timeline-axis' ? (
                                                <>
                                                    <div
                                                        onClick={() => updateTimelineLayout('vertical')}
                                                        style={{ padding: '8px 12px', cursor: 'pointer', fontSize: '13px', fontWeight: 500, color: activePlan.timelineLayout !== 'horizontal' ? 'var(--primary-color)' : 'inherit' }}
                                                        onMouseEnter={e => (e.currentTarget.style.background = 'var(--hover-bg)')}
                                                        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                                                    >
                                                        纵向布局
                                                    </div>
                                                    <div
                                                        onClick={() => updateTimelineLayout('horizontal')}
                                                        style={{ padding: '8px 12px', cursor: 'pointer', fontSize: '13px', fontWeight: 500, color: activePlan.timelineLayout === 'horizontal' ? 'var(--primary-color)' : 'inherit' }}
                                                        onMouseEnter={e => (e.currentTarget.style.background = 'var(--hover-bg)')}
                                                        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                                                    >
                                                        横向布局
                                                    </div>
                                                </>
                                            ) : activePlan.type === 'gantt' ? (
                                                <>
                                                    <div
                                                        onClick={() => updateGanttLayout('horizontal')}
                                                        style={{ padding: '8px 12px', cursor: 'pointer', fontSize: '13px', fontWeight: 500, color: activePlan.timelineLayout !== 'vertical' ? 'var(--primary-color)' : 'inherit' }}
                                                        onMouseEnter={e => (e.currentTarget.style.background = 'var(--hover-bg)')}
                                                        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                                                    >
                                                        横向布局
                                                    </div>
                                                    <div
                                                        onClick={() => updateGanttLayout('vertical')}
                                                        style={{ padding: '8px 12px', cursor: 'pointer', fontSize: '13px', fontWeight: 500, color: activePlan.timelineLayout === 'vertical' ? 'var(--primary-color)' : 'inherit' }}
                                                        onMouseEnter={e => (e.currentTarget.style.background = 'var(--hover-bg)')}
                                                        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                                                    >
                                                        纵向布局
                                                    </div>
                                                </>
                                            ) : activePlan.type === 'table' ? (
                                                <>
                                                    <div
                                                        onClick={() => updateTableLayout('horizontal')}
                                                        style={{ padding: '8px 12px', cursor: 'pointer', fontSize: '13px', fontWeight: 500, color: (activePlan.timelineLayout ?? 'horizontal') !== 'vertical' ? 'var(--primary-color)' : 'inherit' }}
                                                        onMouseEnter={e => (e.currentTarget.style.background = 'var(--hover-bg)')}
                                                        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                                                    >
                                                        横向布局
                                                    </div>
                                                    <div
                                                        onClick={() => updateTableLayout('vertical')}
                                                        style={{ padding: '8px 12px', cursor: 'pointer', fontSize: '13px', fontWeight: 500, color: activePlan.timelineLayout === 'vertical' ? 'var(--primary-color)' : 'inherit' }}
                                                        onMouseEnter={e => (e.currentTarget.style.background = 'var(--hover-bg)')}
                                                        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                                                    >
                                                        纵向布局
                                                    </div>
                                                </>
                                            ) : (
                                                <>
                                                    <div
                                                        onClick={() => {
                                                            setPlans(plans.map(p => p.id === activePlan.id ? { ...p, type: 'tree' } : p));
                                                            setIsLayoutDropdownOpen(false);
                                                        }}
                                                        style={{ padding: '8px 12px', cursor: 'pointer', fontSize: '13px', fontWeight: 500, color: activePlan.type === 'tree' ? 'var(--primary-color)' : 'inherit' }}
                                                        onMouseEnter={e => (e.currentTarget.style.background = 'var(--hover-bg)')}
                                                        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                                                    >
                                                        横向布局
                                                    </div>
                                                    <div
                                                        onClick={() => {
                                                            setPlans(plans.map(p => p.id === activePlan.id ? { ...p, type: 'timeline' } : p));
                                                            setIsLayoutDropdownOpen(false);
                                                        }}
                                                        style={{ padding: '8px 12px', cursor: 'pointer', fontSize: '13px', fontWeight: 500, color: activePlan.type === 'timeline' ? 'var(--primary-color)' : 'inherit' }}
                                                        onMouseEnter={e => (e.currentTarget.style.background = 'var(--hover-bg)')}
                                                        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                                                    >
                                                        纵向布局
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    )}
                                </div>

                                {/* Custom Export Dropdown */}
                                <div className="gp-export-dropdown" style={{ position: 'relative', width: '130px' }}>
                                    <div
                                        onClick={() => setIsExportDropdownOpen(!isExportDropdownOpen)}
                                        style={{
                                            width: '100%',
                                            padding: '6px 10px',
                                            borderRadius: '8px',
                                            border: '1px solid var(--border-color)',
                                            background: 'var(--card-bg)',
                                            color: 'var(--text-color)',
                                            fontSize: '13px',
                                            fontWeight: 600,
                                            cursor: 'pointer',
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'center',
                                        }}
                                    >
                                        <span>导出格式</span>
                                        <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                                            <SvgIcon src={arrowDownIcon} size={10} style={{ transform: isExportDropdownOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
                                        </span>
                                    </div>
                                    {isExportDropdownOpen && (
                                        <div style={{
                                            position: 'absolute',
                                            top: '100%',
                                            left: 0,
                                            right: 0,
                                            marginTop: '4px',
                                            background: 'var(--card-bg)',
                                            border: '1px solid var(--border-color)',
                                            borderRadius: '8px',
                                            boxShadow: '0 4px 12px var(--shadow-color)',
                                            zIndex: 100,
                                            overflow: 'hidden',
                                        }}>
                                            <div
                                                onClick={() => { handleExportPNG(); setIsExportDropdownOpen(false); }}
                                                style={{ padding: '8px 12px', cursor: 'pointer', fontSize: '13px', fontWeight: 500 }}
                                                onMouseEnter={e => (e.currentTarget.style.background = 'var(--hover-bg)')}
                                                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                                            >
                                                PNG 图片
                                            </div>
                                            <div
                                                onClick={() => { handleExportPDF(); setIsExportDropdownOpen(false); }}
                                                style={{ padding: '8px 12px', cursor: 'pointer', fontSize: '13px', fontWeight: 500 }}
                                                onMouseEnter={e => (e.currentTarget.style.background = 'var(--hover-bg)')}
                                                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                                            >
                                                PDF 文档
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                        <div
                            className={`gp-canvas ${activePlan.type === 'timeline-axis' ? 'view-timeline-axis' : activePlan.type === 'gantt' ? 'view-gantt' : activePlan.type === 'table' ? 'view-table' : activePlan.type === 'tree' ? 'view-tree tree-lines' : 'view-vertical'}`}
                            onMouseDown={handleMouseDown}
                            onMouseMove={handleMouseMove}
                            onMouseUp={handleMouseUp}
                            onMouseLeave={() => { handleMouseUp(); setTlAxisHoverX(null); }}
                            onWheel={handleWheel}
                            ref={canvasRef}
                            style={{ cursor: selectRect ? 'crosshair' : isPanning ? 'grabbing' : 'grab' }}
                        >
                            {selectRect && (
                                <div style={{
                                    position: 'fixed',
                                    left: Math.min(selectRect.startX, selectRect.currentX),
                                    top: Math.min(selectRect.startY, selectRect.currentY),
                                    width: Math.abs(selectRect.currentX - selectRect.startX),
                                    height: Math.abs(selectRect.currentY - selectRect.startY),
                                    border: '1.5px solid var(--primary-color)',
                                    background: 'rgba(59,130,246,0.08)',
                                    pointerEvents: 'none',
                                    zIndex: 9999,
                                    borderRadius: 3,
                                }} />
                            )}
                            <div
                                className="canvas-content-wrapper"
                                ref={contentWrapperRef}
                                style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})` }}
                            >
                                {activePlan.type === 'gantt' ? (
                                    renderGanttView(activePlan)
                                ) : activePlan.type === 'table' ? (
                                    renderTableView(activePlan)
                                ) : activePlan.type === 'timeline-axis' ? (
                                    renderTimelineView(activePlan)
                                ) : (
                                    <TreeNode
                                        node={activePlan.root}
                                        isRoot={true}
                                        rootNodeId={activePlan.root.id}
                                        onUpdate={updateNode}
                                        onAdd={addChild}
                                        onDuplicate={duplicateNode}
                                        onDelete={deleteNode}
                                        onColorChange={updateNodeColor}
                                        onStyleChange={updateNodeStylePartial}
                                        onStatusChange={updateNodeStatus}
                                        onMove={moveNode}
                                        onMoveMulti={moveNodes}
                                        onOpenPopover={openPopover}
                                        onEditAttachment={handleEditAttachment}
                                        selectedNodeId={selectedNodeId}
                                        selectedNodeIds={selectedNodeIds}
                                        hoveredNodeId={hoveredNodeId}
                                        onSelectNode={handleSelectNode}
                                        onClearSelection={handleClearSelection}
                                        nodeStatsMap={nodeStatsMap}
                                        planId={activePlanId || undefined}
                                        onNavigate={onNavigate}
                                        isDark={isDark}
                                        isDraggingAnyNode={isDraggingAnyNode}
                                        onDragStateChange={setIsDraggingAnyNode}
                                        isVerticalMindMap={activePlan.type === 'timeline'}
                                    />
                                )}
                            </div>
                        </div>
                    </>
                ) : (
                    <div style={{ padding: '40px', color: '#999' }}>请选择或创建一个计划</div>
                )}
            </div>

            {/* Aligned Category / Plan Editor Modal */}
            {isEditModalOpen && (
                <div className="modal-overlay task-plan-modal-overlay" onClick={() => setIsEditModalOpen(false)}>
                    <div className="modal-content task-plan-modal" onClick={e => e.stopPropagation()}>
                        <h3 className="task-plan-modal-title"><SvgIcon src={goalIcon} size={16} />编辑计划分类</h3>
                        <div className="modal-form-body">
                        <div className="form-group">
                            <label>图标</label>
                            <div className="task-plan-upload-container">
                                <input
                                    type="text"
                                    value={editPlanIcon}
                                    onChange={e => setEditPlanIcon(e.target.value)}
                                    maxLength={2}
                                    className="task-plan-emoji-input"
                                    placeholder="Emoji"
                                />
                                <span className="task-plan-or-text">或</span>
                                <label className="upload-btn">
                                    📷 上传图片
                                    <input type="file" accept="image/*" onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        if (file) {
                                            const reader = new FileReader();
                                            reader.onloadend = () => {
                                                setEditPlanCustomIcon(reader.result as string);
                                                setEditPlanIcon('');
                                            };
                                            reader.readAsDataURL(file);
                                        }
                                    }} style={{ display: 'none' }} />
                                </label>
                                {editPlanCustomIcon && (
                                    <div style={{ position: 'relative', width: '30px', height: '30px', display: 'flex', alignItems: 'center' }}>
                                        <img src={editPlanCustomIcon} alt="preview" style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: '4px' }} />
                                        <button
                                            onClick={() => setEditPlanCustomIcon('')}
                                            style={{ position: 'absolute', top: '-5px', right: '-5px', background: 'red', color: 'white', borderRadius: '50%', width: '15px', height: '15px', border: 'none', fontSize: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                                        >
                                            ×
                                        </button>
                                    </div>
                                )}
                            </div>
                            <div className="task-plan-icon-grid">
                                {ICON_PRESETS.map(icon => (
                                    <button
                                        key={icon}
                                        type="button"
                                        onClick={() => { setEditPlanIcon(icon); setEditPlanCustomIcon(''); }}
                                        className={`task-plan-icon-btn ${editPlanIcon === icon ? 'is-selected' : ''}`}
                                    >
                                        {icon}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div className="form-group">
                            <label>分类名称</label>
                            <input
                                type="text"
                                value={editPlanTitle}
                                onChange={e => setEditPlanTitle(e.target.value)}
                                autoFocus
                            />
                        </div>
                        <div className="form-group">
                            <label>母级目录 (可选)</label>
                            <div style={{
                                border: '1.5px solid var(--border-color)',
                                borderRadius: '8px',
                                height: '150px',
                                overflowY: 'auto',
                                padding: '6px',
                                backgroundColor: 'var(--input-bg)',
                                color: 'var(--text-color)'
                            }}>
                                <div
                                    className={`goal-tree-node ${editPlanParentId === '' ? 'selected' : ''}`}
                                    onClick={() => setEditPlanParentId('')}
                                >
                                    无 (顶级分类)
                                </div>
                                {renderParentSelector(undefined, 0, true)}
                            </div>
                        </div>
                        </div>{/* modal-form-body */}
                        <div className="modal-actions">
                            <button onClick={() => setIsEditModalOpen(false)} className="cancel-btn">取消</button>
                            <button onClick={handleEditSubmit} className="submit-btn" disabled={!editPlanTitle.trim()}>确定</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Create Plan Modal */}
            {isCreateModalOpen && (
                <div className="modal-overlay task-plan-modal-overlay" onClick={() => setIsCreateModalOpen(false)}>
                    <div className="modal-content task-plan-modal" onClick={e => e.stopPropagation()}>
                        <h3 className="task-plan-modal-title"><SvgIcon src={goalIcon} size={16} />创建新计划</h3>
                        <div className="modal-form-body">
                        <div className="form-group">
                            <label>图标</label>
                            <div className="task-plan-upload-container">
                                <input
                                    type="text"
                                    value={newPlanIcon}
                                    onChange={e => setNewPlanIcon(e.target.value)}
                                    maxLength={2}
                                    className="task-plan-emoji-input"
                                    placeholder="Emoji"
                                />
                                <span className="task-plan-or-text">或</span>
                                <label className="upload-btn">
                                    📷 上传图片
                                    <input type="file" accept="image/*" onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        if (file) {
                                            const reader = new FileReader();
                                            reader.onloadend = () => {
                                                setNewPlanCustomIcon(reader.result as string);
                                                setNewPlanIcon('');
                                            };
                                            reader.readAsDataURL(file);
                                        }
                                    }} style={{ display: 'none' }} />
                                </label>
                                {newPlanCustomIcon && (
                                    <div style={{ position: 'relative', width: '30px', height: '30px', display: 'flex', alignItems: 'center' }}>
                                        <img src={newPlanCustomIcon} alt="preview" style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: '4px' }} />
                                        <button
                                            onClick={() => setNewPlanCustomIcon('')}
                                            style={{ position: 'absolute', top: '-5px', right: '-5px', background: 'red', color: 'white', borderRadius: '50%', width: '15px', height: '15px', border: 'none', fontSize: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                                        >
                                            ×
                                        </button>
                                    </div>
                                )}
                            </div>
                            <div className="task-plan-icon-grid">
                                {ICON_PRESETS.map(icon => (
                                    <button
                                        key={icon}
                                        type="button"
                                        onClick={() => { setNewPlanIcon(icon); setNewPlanCustomIcon(''); }}
                                        className={`task-plan-icon-btn ${newPlanIcon === icon ? 'is-selected' : ''}`}
                                    >
                                        {icon}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div className="form-group" style={{ marginBottom: '10px' }}>
                            <label>计划名称</label>
                            <input
                                type="text"
                                value={newPlanTitle}
                                onChange={e => setNewPlanTitle(e.target.value)}
                                autoFocus
                                placeholder="例如：XXXX年度规划"
                                style={{ padding: '6px' }}
                            />
                        </div>
                        <div className="form-group">
                            <label>视图类型</label>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                {[
                                    { value: 'tree', label: '思维导图', desc: '树形结构，适合目标拆解' },
                                    { value: 'timeline-axis', label: '时间轴', desc: '鱼骨图，适合阶段规划' },
                                    { value: 'gantt', label: '甘特图', desc: '横轴时间、纵轴任务，适合项目排期' },
                                    { value: 'table', label: '时间表格', desc: '表格清单，适合直接编辑时间' },
                                ].map(opt => (
                                    <label
                                        key={opt.value}
                                        style={{ display: 'flex', alignItems: 'center', fontWeight: 'normal', fontSize: '13px', cursor: 'pointer' }}
                                    >
                                        <input
                                            type="radio"
                                            name="newPlanViewType"
                                            value={opt.value}
                                            checked={newPlanViewType === opt.value}
                                            onChange={() => setNewPlanViewType(opt.value as GrandPlanType)}
                                            style={{ marginRight: '10px' }}
                                        />
                                        <span style={{ marginRight: '8px' }}>{opt.label}</span>
                                        <small style={{ fontSize: '11px', fontWeight: 400, opacity: 0.6 }}>{opt.desc}</small>
                                    </label>
                                ))}
                            </div>
                        </div>
                        <div className="form-group">
                            <label>母计划 (可选)</label>
                            <div style={{
                                border: '1.5px solid var(--border-color)',
                                borderRadius: '8px',
                                height: '150px',
                                overflowY: 'auto',
                                padding: '6px',
                                backgroundColor: 'var(--input-bg)',
                                color: 'var(--text-color)'
                            }}>
                                <div
                                    className={`goal-tree-node ${newPlanParentId === '' ? 'selected' : ''}`}
                                    onClick={() => setNewPlanParentId('')}
                                >
                                    无 (顶级计划)
                                </div>
                                {renderParentSelector()}
                            </div>
                        </div>
                        </div>{/* modal-form-body */}
                        <div className="modal-actions">
                            <button className="cancel-btn" onClick={() => setIsCreateModalOpen(false)}>取消</button>
                            <button className="submit-btn" disabled={!newPlanTitle.trim()} onClick={confirmAddPlan}>创建</button>
                        </div>
                    </div>
                </div>
            )}


            {/* Attachment Modal — 样式与"创建新计划"窗口一致 */}
            {isAttachmentModalOpen && (
                <div className="modal-overlay task-plan-modal-overlay" onClick={() => setIsAttachmentModalOpen(false)}>
                    <div className="modal-content task-plan-modal" onClick={e => e.stopPropagation()}>
                        <h3 className="task-plan-modal-title"><SvgIcon src={linkIcon} size={16} />{attachmentData.path ? '编辑附件' : '添加附件'}</h3>
                        <div className="modal-form-body">
                        <div className="form-group">
                            <label>类型</label>
                            <div style={{ display: 'flex', gap: '20px' }}>
                                <label style={{ display: 'flex', alignItems: 'center', fontWeight: 'normal', cursor: 'pointer' }}>
                                    <input 
                                        type="radio" 
                                        name="attachType" 
                                        value="url" 
                                        checked={attachmentData.type === 'url'} 
                                        onChange={() => setAttachmentData({ ...attachmentData, type: 'url' })} 
                                        style={{ marginRight: '10px' }}
                                    />
                                    🌐 网页链接
                                </label>
                                <label style={{ display: 'flex', alignItems: 'center', fontWeight: 'normal', cursor: 'pointer' }}>
                                    <input 
                                        type="radio" 
                                        name="attachType" 
                                        value="file" 
                                        checked={attachmentData.type === 'file'} 
                                        onChange={() => setAttachmentData({ ...attachmentData, type: 'file' })} 
                                        style={{ marginRight: '10px' }}
                                    />
                                    📂 本地文件/文件夹
                                </label>
                            </div>
                        </div>
                        <div className="form-group">
                            <label>{attachmentData.type === 'file' ? '文件路径' : '网址 URL'}</label>
                            <input 
                                type="text" 
                                value={attachmentData.path} 
                                onChange={e => setAttachmentData({...attachmentData, path: e.target.value})}
                                placeholder={attachmentData.type === 'file' ? 'D:\\MyDocuments\\Project.docx' : 'https://example.com'}
                            />
                        </div>
                        <div className="form-group">
                            <label>描述 (可选)</label>
                            <input 
                                type="text" 
                                value={attachmentData.description} 
                                onChange={e => setAttachmentData({...attachmentData, description: e.target.value})}
                                placeholder="链接说明..."
                            />
                        </div>
                        </div>{/* modal-form-body */}
                        <div className="modal-actions">
                            <button className="cancel-btn" onClick={() => setIsAttachmentModalOpen(false)}>取消</button>
                            {attachmentData.path && (
                                <button 
                                    className="cancel-btn" 
                                    style={{ background: '#ff7675', color: 'white' }}
                                    onClick={confirmRemoveAttachment}
                                >
                                    移除
                                </button>
                            )}
                            <button className="submit-btn" onClick={confirmSaveAttachment}>确定</button>
                        </div>
                    </div>
                </div>
            )}

            {gpDelete && (
                <DeleteConfirmModal
                    title={gpDelete.title}
                    message={gpDelete.message}
                    onCancel={() => setGpDelete(null)}
                    onConfirm={() => {
                        gpDelete.onConfirm();
                        setGpDelete(null);
                    }}
                />
            )}
        </div>
    );
};
