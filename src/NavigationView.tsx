import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Pencil, Trash2, AlignLeft, AlignCenter, AlignRight } from 'lucide-react';
import discoverIcon from './assets/icon/navi/discover-circle-stroke-rounded.svg';
import paintBoardIcon from './assets/icon/mind/paint-board-stroke-rounded.svg';
import arrowDownIcon from './assets/icon/general/arrow-down-01-stroke-rounded.svg';
import copyIcon from './assets/icon/general/copy-stroke-rounded.svg';
import './styles/Navigation.css';
import { storage } from './utils/storage';
import { PET_BUS, onPetEvent } from './petBus';
import { tooltipBoxStyle } from './tooltipStyle';
import DeleteConfirmModal from './components/DeleteConfirmModal';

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

interface Category {
    id: string;
    name: string;
    icon: string;
    parentId?: string;
    customIcon?: string; // Support uploaded image/base64 icons for Category sidebars too!
}

// 导航卡片样式——完全照搬甘特条 GanttLineStyle，但字体属性拆成「标题 / 内容」两组
interface LinkStyle {
    backgroundColor?: string;
    bgOpacity?: number;
    borderColor?: string;
    borderOpacity?: number;
    borderStyle?: 'solid' | 'dashed' | 'dotted';
    borderWidth?: number;
    // 标题
    titleColor?: string;
    titleOpacity?: number;
    titleFontSize?: number;
    titleFontWeight?: 'normal' | 'bold';
    titleFontStyle?: 'normal' | 'italic';
    titleTextDecoration?: 'none' | 'underline' | 'line-through';
    titleAlign?: 'left' | 'center' | 'right';
    // 内容（描述）
    descColor?: string;
    descOpacity?: number;
    descFontSize?: number;
    descFontWeight?: 'normal' | 'bold';
    descFontStyle?: 'normal' | 'italic';
    descTextDecoration?: 'none' | 'underline' | 'line-through';
    descAlign?: 'left' | 'center' | 'right';
}

interface LinkItem {
    id: string;
    categoryId: string;
    title: string;
    url: string;
    description: string;
    icon: string;
    type?: 'url' | 'file';
    customIcon?: string; // New field for base64 or url image
    sortOrder?: number;
    w?: number; // 横向占位格数，默认 1
    h?: number; // 纵向占位格数，默认 1
    style?: LinkStyle; // 卡片外观样式
}

// 颜色板——完全照搬甘特条 NODE_COLORS
const NODE_COLORS: (string | null)[] = [
    null, '#EE6A74', '#FCC959', '#4BB4EA', '#88B64D',
    '#fde8ea', '#fef6dc', '#ddf1fc', '#e8f5d8',
    '#000000', '#555555', '#999999', '#cccccc', '#ffffff',
    '#c44a54', '#c89820', '#2a7fb5', '#527a28',
];

const hexToRgba = (hex: string, opacity: number): string => {
    if (!hex || !hex.startsWith('#') || hex.length < 7) return hex;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${opacity / 100})`;
};

// 导航卡片填充解析：undefined = 默认卡面底（亮白/暗蓝），可套用不透明度；
// 'transparent' = 真透明（不渲染背景）。与思维导图 resolveFillColor 语义一致。
const resolveNavFill = (bgColor: string | undefined, bgOpacity: number, isDark: boolean): string => {
    if (bgColor === 'transparent') return 'transparent';
    if (bgColor) return hexToRgba(bgColor, bgOpacity);
    return hexToRgba(isDark ? '#2d3167' : '#ffffff', bgOpacity);
};

const DEFAULT_CATEGORIES: Category[] = [
    { id: 'c1', name: 'AI网页', icon: '🤖' },
    { id: 'c2', name: '行业视野', icon: '🖊' },
];

const DEFAULT_LINKS: LinkItem[] = [
    { id: 'l1', categoryId: 'c1', title: '豆包', url: 'https://www.doubao.com/', description: '字节跳动推出的 AI 对话助手', icon: 'DB' },
    { id: 'l2', categoryId: 'c1', title: 'DeepSeek', url: 'https://chat.deepseek.com/', description: '深度求索 AI 对话', icon: 'DS' },
    { id: 'l3', categoryId: 'c1', title: '通义千问', url: 'https://tongyi.aliyun.com/', description: '阿里巴巴大语言模型', icon: 'QW' },
    { id: 'l4', categoryId: 'c1', title: '腾讯元宝', url: 'https://yuanbao.tencent.com/', description: '腾讯推出的 AI 对话助手', icon: 'YB' },
    { id: 'l5', categoryId: 'c1', title: '智谱清言', url: 'https://chatglm.cn/', description: '智谱 AI 大模型对话', icon: 'ZP' },
    { id: 'l6', categoryId: 'c1', title: 'Kimi', url: 'https://kimi.moonshot.cn/', description: 'Moonshot AI 智能助手', icon: 'K' },
    { id: 'l7', categoryId: 'c1', title: 'Gemini', url: 'https://gemini.google.com/', description: 'Google 推出的 AI 模型', icon: 'G' },
    { id: 'l8', categoryId: 'c1', title: 'ChatGPT', url: 'https://chat.openai.com/', description: 'OpenAI 的 AI 对话产品', icon: 'C' },
    { id: 'l9', categoryId: 'c1', title: 'Claude', url: 'https://claude.ai/', description: 'Anthropic 推出的 AI 助手', icon: 'C' },
    { id: 'l10', categoryId: 'c2', title: '人人都是产品经理', url: 'http://www.woshipm.com/', description: '全球知名产品经理社区，聚集了大量产品人', icon: '📘' },
    { id: 'l11', categoryId: 'c2', title: '运营派', url: 'https://www.yunyingpai.com/', description: '学运营、私域、文案、营销', icon: '📘' },
    { id: 'l12', categoryId: 'c2', title: '力扣', url: 'https://leetcode.cn/', description: '刷算法题、准备面试', icon: '💻' },
    { id: 'l13', categoryId: 'c2', title: 'GitHub', url: 'https://github.com/', description: '全球最大的代码托管平台', icon: '🐱' },
    { id: 'l14', categoryId: 'c2', title: 'Gitee', url: 'https://gitee.com/', description: '国内代码托管平台（码云）', icon: '🐵' },
];

const ICON_PRESETS = ['🔗', '🌐', '📂','📝', '💡', '🎯', '🚀',  '📚',  '🎨',  '📄', '📌', '💻', '📊', '☕', '🧠', '🔍', '🏀', '🪙'];
const LINK_LONG_PRESS_MS = 260; // 调整导航卡片长按拖拽触发时长，单位毫秒
const SIDEBAR_CONTEXT_MENU_WIDTH = 140;
const SIDEBAR_CONTEXT_MENU_ESTIMATED_HEIGHT = 118;
const SIDEBAR_CONTEXT_MENU_GAP = 6;
const SIDEBAR_CONTEXT_MENU_PADDING = 8;

export const NavigationView: React.FC = () => {
    const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
    const [links, setLinks] = useState<LinkItem[]>(DEFAULT_LINKS);

    // 主题（暗色）状态：跟随 body.dark-mode，用于卡片背景/样式面板渲染
    const getIsDark = () => document.body.classList.contains('dark-mode');
    const [isDark, setIsDark] = useState<boolean>(getIsDark());
    useEffect(() => {
        const sync = () => setIsDark(getIsDark());
        sync();
        const mo = new MutationObserver(sync);
        mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        return () => mo.disconnect();
    }, []);
    

    const [activeCategoryId, setActiveCategoryId] = useState<string>('');
    
    // Edit States
    const [isCatModalOpen, setIsCatModalOpen] = useState(false);
    const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
    const [editingItem, setEditingItem] = useState<any>(null); // Category or LinkItem

    // Custom hover tooltip for nav-link cards (matches the planner week-view box)
    const [navTip, setNavTip] = useState<{ x: number; y: number; text: string } | null>(null);
    
    // Form States
    const [formData, setFormData] = useState<{ name: string; title: string; url: string; description: string; icon: string; type: 'url' | 'file'; customIcon: string; parentId?: string }>({ 
        name: '', title: '', url: '', description: '', icon: '🔗', type: 'url', customIcon: '', parentId: ''
    });

    // 删除确认弹窗状态（统一计划制定弹窗样式）
    const [navDelete, setNavDelete] = useState<{ title: string; message: string; onConfirm: () => void } | null>(null);

    // State for Sidebar Expansion
    const [expandedSidebarIds, setExpandedSidebarIds] = useState<string[]>([]);
    
    // State for Drag and Drop
    const [draggedCatId, setDraggedCatId] = useState<string | null>(null);
    const [dragOverCatId, setDragOverCatId] = useState<string | null>(null);
    const [dropPosition, setDropPosition] = useState<'top' | 'inside' | 'bottom' | null>(null);
    const [draggedLinkId, setDraggedLinkId] = useState<string | null>(null);
    const [dragOverLinkId, setDragOverLinkId] = useState<string | null>(null);
    const [linkDropPosition, setLinkDropPosition] = useState<'before' | 'after' | null>(null);
    const [longPressedLinkId, setLongPressedLinkId] = useState<string | null>(null);
    const linkLongPressTimer = React.useRef<number | null>(null);
    // 拖拽卡片位置时的半透明虚影节点
    const linkDragGhostRef = React.useRef<HTMLElement | null>(null);
    const suppressNextLinkClickRef = React.useRef(false);
    const [catContextMenu, setCatContextMenu] = useState<{ x: number; y: number; catId: string } | null>(null);
    const [linkContextMenu, setLinkContextMenu] = useState<{ x: number; y: number; linkId: string } | null>(null);
    const [linkStyleMenu, setLinkStyleMenu] = useState<{ x: number; y: number; linkId: string } | null>(null);
    const [linkStylePanel, setLinkStylePanel] = useState<'fill' | 'border' | 'text' | 'size' | 'format' | null>(null);
    const [linkStyleTab, setLinkStyleTab] = useState<'title' | 'desc'>('title');
    const updateLinkStyle = (linkId: string, patch: Partial<LinkStyle>) => {
        setLinks(prev => prev.map(l => l.id === linkId ? { ...l, style: { ...(l.style || {}), ...patch } } : l));
    };

    const toggleSidebarExpand = (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        setExpandedSidebarIds(prev => 
            prev.includes(id) ? prev.filter(pid => pid !== id) : [...prev, id]
        );
    };
    
    // Helper for Parent Selector Tree (Modal)
    const [expandedSelectorIds, setExpandedSelectorIds] = useState<string[]>([]);

    // Drag State for Modals
    const [modalPos, setModalPos] = useState({ x: 0, y: 0 });
    const isDraggingModal = React.useRef(false);
    const dragStartPos = React.useRef({ x: 0, y: 0 });
    const initialModalPos = React.useRef({ x: 0, y: 0 });

    const [isLoaded, setIsLoaded] = useState(false);

    // Sidebar width state
    const [sidebarWidth, setSidebarWidth] = useState(200);
    const [isResizingSidebar, setIsResizingSidebar] = useState(false);
    const sidebarResizeStart = React.useRef(0);
    const sidebarWidthStart = React.useRef(200);

    // 导航卡片网格列数（用户可调）
    const [gridColumns, setGridColumns] = useState(4);

    const handleSidebarResizeMouseDown = (e: React.MouseEvent) => {
        e.preventDefault();
        setIsResizingSidebar(true);
        sidebarResizeStart.current = e.clientX;
        sidebarWidthStart.current = sidebarWidth;
    };

    // 调整列数时，钳制所有卡片的占位宽度不超过新列数，避免 2 列下 span 超出错位
    const changeGridColumns = (next: number) => {
        const clamped = Math.max(2, Math.min(12, next));
        setGridColumns(clamped);
        setLinks(prev => prev.map(l => (l.w && l.w > clamped) ? { ...l, w: clamped } : l));
    };

    // 右下角把手：拖拽调整卡片占位大小
    // 拖拽中实时像素跟手（其他卡片借 grid-auto-flow:dense 自动让开），松手吸附为整格 span
    const cardResizeRef = React.useRef<{
        id: string;
        startX: number;
        startY: number;
        startWpx: number;  // 起始像素宽
        startHpx: number;  // 起始像素高
        baseW: number;     // 起始占位列数
        baseH: number;     // 起始占位行数
        colUnit: number;
        rowUnit: number;
        cardEl: HTMLElement;
    } | null>(null);
    const [resizingCardId, setResizingCardId] = useState<string | null>(null);

    const handleCardResizeMouseDown = (e: React.MouseEvent, link: LinkItem) => {
        e.preventDefault();
        e.stopPropagation();
        // 拖拽调整大小时，抑制随后触发的卡片 onClick（避免误打开链接）
        suppressNextLinkClickRef.current = true;
        const cardEl = (e.currentTarget as HTMLElement).closest('.nav-link-card') as HTMLElement | null;
        const gridEl = document.querySelector('.nav-link-grid') as HTMLElement | null;
        if (!cardEl || !gridEl) return;
        const gs = getComputedStyle(gridEl);
        const colGap = parseFloat(gs.columnGap || '0') || 0;
        const rowGap = parseFloat(gs.rowGap || '0') || 0;
        const colUnit = (gs.gridTemplateColumns.split(' ').map(parseFloat).filter(n => !isNaN(n))[0] || cardEl.offsetWidth) + colGap;
        const rowUnit = cardEl.offsetHeight + rowGap;
        cardResizeRef.current = {
            id: link.id,
            startX: e.clientX,
            startY: e.clientY,
            startWpx: cardEl.offsetWidth,
            startHpx: cardEl.offsetHeight,
            baseW: link.w && link.w >= 1 ? link.w : 1,
            baseH: link.h && link.h >= 1 ? link.h : 1,
            colUnit,
            rowUnit,
            cardEl,
        };
        setResizingCardId(link.id);
    };

    useEffect(() => {
        if (!resizingCardId) return;
        const onMove = (e: MouseEvent) => {
            const ref = cardResizeRef.current;
            if (!ref) return;
            // 实时像素跟手
            const wpx = Math.max(ref.colUnit - ref.rowUnit, ref.startWpx + (e.clientX - ref.startX));
            const hpx = Math.max(40, ref.startHpx + (e.clientY - ref.startY));
            ref.cardEl.style.width = `${wpx}px`;
            ref.cardEl.style.height = `${hpx}px`;
            // 同时把其他卡片按实时占位让开（grid dense 生效），松手再吸附
            const newW = Math.max(1, Math.min(gridColumns, Math.round((wpx + ref.colUnit / 2 - 0) / ref.colUnit)));
            const newH = Math.max(1, Math.min(6, Math.round((hpx + ref.rowUnit / 2) / ref.rowUnit)));
            setLinks(prev => prev.map(l => l.id === ref.id ? { ...l, w: newW, h: newH } : l));
        };
        const onUp = () => {
            const ref = cardResizeRef.current;
            if (ref) {
                ref.cardEl.style.width = '';
                ref.cardEl.style.height = '';
            }
            cardResizeRef.current = null;
            setResizingCardId(null);
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        return () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
        };
    }, [resizingCardId, gridColumns]);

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
    }, [isResizingSidebar, sidebarWidth]);

    // Load Data
    useEffect(() => {
        const load = async () => {
            const savedCats = await storage.read<Category[]>('nav_categories');
            if (savedCats) setCategories(savedCats);

            const savedLinks = await storage.read<LinkItem[]>('nav_links');
            if (Array.isArray(savedLinks) && savedLinks.length > 0) setLinks(savedLinks);

            const savedExpanded = await storage.read<string[]>('nav_expanded');
            if (savedExpanded) setExpandedSidebarIds(savedExpanded);

            const savedActiveId = await storage.read<string>('nav_activeId');
            if (savedActiveId) setActiveCategoryId(savedActiveId);

            const savedCols = await storage.read<number>('nav_gridColumns');
            if (savedCols && savedCols >= 2 && savedCols <= 12) {
                setGridColumns(savedCols);
                // 加载时钳制卡片占位宽度，避免历史数据中 span 超出当前列数
                setLinks(prev => prev.map(l => (l.w && l.w > savedCols) ? { ...l, w: savedCols } : l));
            }

            setIsLoaded(true);
        };
        load();
    }, []);

    // 桌宠通过对话创建导航后，重新加载
    useEffect(() => {
        return onPetEvent(PET_BUS.NAV_UPDATED, async () => {
            try {
                const savedCats = await storage.read<Category[]>('nav_categories');
                if (savedCats) setCategories(savedCats);
                const savedLinks = await storage.read<LinkItem[]>('nav_links');
                if (Array.isArray(savedLinks) && savedLinks.length > 0) setLinks(savedLinks);
            } catch (e) {
                console.error('Failed to reload nav', e);
            }
        });
    }, []);

    const handleModalMouseDown = (e: React.MouseEvent) => {
        // Only start dragging if left click
        if (e.button !== 0) return;
        
        // Prevent default only if not clicking an input
        const target = e.target as HTMLElement;
        if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;

        isDraggingModal.current = true;
        dragStartPos.current = { x: e.clientX, y: e.clientY };
        initialModalPos.current = { ...modalPos };
        
        // Prevent text selection during drag on the handle
        e.preventDefault();
    };

    const handleModalMouseMove = (e: React.MouseEvent) => {
        if (!isDraggingModal.current) return;
        // e.preventDefault(); // Optional: prevent selection while dragging
        const dx = e.clientX - dragStartPos.current.x;
        const dy = e.clientY - dragStartPos.current.y;
        setModalPos({
            x: initialModalPos.current.x + dx,
            y: initialModalPos.current.y + dy
        });
    };

    const handleModalMouseUp = () => {
        isDraggingModal.current = false;
    };

    // Reset drag position when modals open
    useEffect(() => {
        if (isCatModalOpen || isLinkModalOpen) {
            setModalPos({ x: 0, y: 0 });
        }
    }, [isCatModalOpen, isLinkModalOpen]);

    useEffect(() => {
        if (isLoaded) storage.write('nav_categories', categories);
    }, [categories, isLoaded]);

    useEffect(() => {
        if (isLoaded) storage.write('nav_links', links);
    }, [links, isLoaded]);

    useEffect(() => {
        if (isLoaded) storage.write('nav_gridColumns', gridColumns);
    }, [gridColumns, isLoaded]);

    useEffect(() => {
        if (isLoaded) storage.write('nav_expanded', expandedSidebarIds);
    }, [expandedSidebarIds, isLoaded]);

    useEffect(() => {
        if (isLoaded && activeCategoryId) {
            storage.write('nav_activeId', activeCategoryId);
        }
    }, [activeCategoryId, isLoaded]);


    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (catContextMenu && !target.closest('.nav-context-menu')) {
                setCatContextMenu(null);
            }
            if (linkContextMenu && !target.closest('.nav-context-menu')) {
                setLinkContextMenu(null);
            }
            if (linkStyleMenu && !target.closest('.gp-gantt-line-style-toolbar')) {
                setLinkStyleMenu(null);
                setLinkStylePanel(null);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [catContextMenu, linkContextMenu]);

    const handleAddCategory = () => {
        setEditingItem(null);
        setFormData({ name: '', title: '', url: '', description: '', icon: '📁', type: 'url', customIcon: '', parentId: '' });
        setExpandedSelectorIds([]); // Reset expansion
        setIsCatModalOpen(true);
    };

    const openEditCategoryById = (catId: string) => {
        const cat = categories.find(c => c.id === catId);
        if (!cat) return;
        setEditingItem(cat);
        setFormData(prev => ({ ...prev, name: cat.name, icon: cat.icon, parentId: cat.parentId || '', customIcon: cat.customIcon || '' }));
        setExpandedSelectorIds([]); // Reset expansion
        setIsCatModalOpen(true);
    };

    const deleteCategoryById = (id: string) => {
        const cat = categories.find(c => c.id === id);
        setNavDelete({
            title: '删除分类',
            message: `确定要删除分类「${cat?.name || ''}」吗？该分类下的链接和子分类也会被删除。`,
            onConfirm: () => {
                // Recursive delete logic: delete all descendants
                const getDescendants = (parentId: string): string[] => {
                    const children = categories.filter(c => c.parentId === parentId);
                    let ids = children.map(c => c.id);
                    children.forEach(c => {
                        ids = [...ids, ...getDescendants(c.id)];
                    });
                    return ids;
                };
                const idsToDelete = [id, ...getDescendants(id)];

                setCategories(prev => prev.filter(c => !idsToDelete.includes(c.id)));
                setLinks(prev => prev.filter(l => !idsToDelete.includes(l.categoryId)));

                if (idsToDelete.includes(activeCategoryId)) {
                    setActiveCategoryId('');
                }
            },
        });
    };

    const duplicateCategory = (catId: string) => {
        const source = categories.find(c => c.id === catId);
        if (!source) return;

        const getDescendants = (parentId: string): string[] => {
            const children = categories.filter(c => c.parentId === parentId);
            let ids = children.map(c => c.id);
            children.forEach(c => {
                ids = [...ids, ...getDescendants(c.id)];
            });
            return ids;
        };

        const subtreeIds = [catId, ...getDescendants(catId)];
        const subtreeSet = new Set(subtreeIds);
        const sourceCats = categories.filter(c => subtreeSet.has(c.id));

        const idMap = new Map<string, string>();
        const uniqueSeed = Date.now();
        sourceCats.forEach((c, index) => {
            idMap.set(c.id, `${uniqueSeed}-cat-${index}`);
        });

        const copiedCats: Category[] = sourceCats.map((cat) => {
            const isRoot = cat.id === catId;
            return {
                ...cat,
                id: idMap.get(cat.id) || cat.id,
                name: isRoot ? `${cat.name} 副本` : cat.name,
                parentId: isRoot ? cat.parentId : (cat.parentId ? idMap.get(cat.parentId) : undefined),
            };
        });

        const copiedLinks: LinkItem[] = links
            .filter(link => subtreeSet.has(link.categoryId))
            .map((link, index) => ({
                ...link,
                id: `${uniqueSeed}-link-${index}`,
                categoryId: idMap.get(link.categoryId) || link.categoryId,
            }));

        const newRootId = idMap.get(catId);
        setCategories(prev => [...prev, ...copiedCats]);
        setLinks(prev => [...prev, ...copiedLinks]);
        if (newRootId) {
            setActiveCategoryId(newRootId);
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

    const handleCategoryContextMenu = (event: React.MouseEvent<HTMLDivElement>, catId: string) => {
        event.preventDefault();
        event.stopPropagation();
        const rowRect = (event.currentTarget as HTMLDivElement).getBoundingClientRect();
        const { x, y } = getSidebarMenuPosition(rowRect);
        setActiveCategoryId(catId);
        setLinkContextMenu(null);
        setCatContextMenu({ x, y, catId });
    };

    const handleCategoryContextAction = (action: 'edit' | 'delete' | 'copy') => {
        if (!catContextMenu) return;
        const targetId = catContextMenu.catId;
        setCatContextMenu(null);

        if (action === 'edit') {
            openEditCategoryById(targetId);
            return;
        }
        if (action === 'delete') {
            deleteCategoryById(targetId);
            return;
        }
        duplicateCategory(targetId);
    };

    const saveCategory = () => {
        if (!formData.name) return;
        if (editingItem) {
            setCategories(prev => prev.map(c => c.id === editingItem.id ? { ...c, name: formData.name, icon: formData.icon, parentId: formData.parentId || undefined, customIcon: formData.customIcon || undefined } : c));
        } else {
            const newCat = { id: Date.now().toString(), name: formData.name, icon: formData.icon, parentId: formData.parentId || undefined, customIcon: formData.customIcon || undefined };
            setCategories(prev => [...prev, newCat]);
            setActiveCategoryId(newCat.id);
        }
        setIsCatModalOpen(false);
    };

    const handleAddLink = () => {
        setEditingItem(null);
        setFormData({ name: '', title: '', url: '', description: '', icon: '🔗', type: 'url', customIcon: '' });
        setIsLinkModalOpen(true);
    };

    const openEditLinkById = (linkId: string) => {
        const link = links.find(l => l.id === linkId);
        if (!link) return;
        setEditingItem(link);
        setFormData({
            ...formData,
            title: link.title,
            url: link.url,
            description: link.description,
            icon: link.icon,
            type: link.type || 'url',
            customIcon: link.customIcon || '',
        });
        setIsLinkModalOpen(true);
    };

    const deleteLinkById = (id: string) => {
        const link = links.find(l => l.id === id);
        setNavDelete({
            title: '删除导航',
            message: `确定要删除导航「${link?.title || ''}」吗？`,
            onConfirm: () => setLinks(prev => prev.filter(l => l.id !== id)),
        });
    };

    const duplicateLink = (linkId: string) => {
        const source = links.find(l => l.id === linkId);
        if (!source) return;
        setLinks(prev => [...prev, { ...source, id: `${Date.now()}-link-copy`, title: `${source.title} 副本` }]);
    };

    const handleLinkContextMenu = (event: React.MouseEvent<HTMLDivElement>, linkId: string) => {
        event.preventDefault();
        event.stopPropagation();
        const rowRect = (event.currentTarget as HTMLDivElement).getBoundingClientRect();
        const { x, y } = getSidebarMenuPosition(rowRect);
        setCatContextMenu(null);
        setLinkContextMenu({ x, y, linkId });
    };

    const handleLinkContextAction = (action: 'copy' | 'edit' | 'delete') => {
        if (!linkContextMenu) return;
        const targetId = linkContextMenu.linkId;
        setLinkContextMenu(null);

        if (action === 'copy') {
            duplicateLink(targetId);
            return;
        }
        if (action === 'edit') {
            openEditLinkById(targetId);
            return;
        }
        deleteLinkById(targetId);
    };

    const saveLink = () => {
        if (!formData.title || !formData.url) return;
        if (editingItem) {
            setLinks(prev => prev.map(l => l.id === editingItem.id ? {
                ...l,
                title: formData.title,
                url: formData.url,
                description: formData.description,
                icon: formData.icon,
                type: formData.type,
                customIcon: formData.customIcon
            } : l));
        } else {
            setLinks(prev => [...prev, {
                id: Date.now().toString(),
                categoryId: activeCategoryId,
                title: formData.title,
                url: formData.url,
                description: formData.description,
                icon: formData.icon,
                type: formData.type,
                customIcon: formData.customIcon
            }]);
        }
        setIsLinkModalOpen(false);
    };

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            const reader = new FileReader();
            reader.onloadend = () => {
                setFormData({ ...formData, customIcon: reader.result as string });
            };
            reader.readAsDataURL(file);
        }
    };

    const handleSelectLocalPath = async () => {
        if (!window.electronAPI?.selectLocalPath) {
            alert('网页版暂不支持选择本地文件，请使用桌面版客户端。');
            return;
        }
        const result = await window.electronAPI.selectLocalPath('both');
        if (!result.success) {
            alert(`选择文件失败: ${result.error}`);
            return;
        }
        if (!result.canceled && result.path) {
            setFormData(prev => ({ ...prev, url: result.path || '', type: 'file' }));
        }
    };

    const updateActiveCategoryName = (name: string) => {
        if (!activeCategoryId) return;
        setCategories(prev => prev.map(c => c.id === activeCategoryId ? { ...c, name } : c));
    };

    const activeCategory = categories.find(c => c.id === activeCategoryId);
    const linkOrderMap = new Map(links.map((link, index) => [link.id, index]));
    const activeLinks = links
        .filter(l => l.categoryId === activeCategoryId)
        .sort((a, b) => (a.sortOrder ?? linkOrderMap.get(a.id) ?? 0) - (b.sortOrder ?? linkOrderMap.get(b.id) ?? 0));

    const handleLinkClick = async (link: LinkItem, e: React.MouseEvent) => {
        // Prevent opening links after a long-press drag interaction.
        if (suppressNextLinkClickRef.current) {
            e.preventDefault();
            e.stopPropagation();
            suppressNextLinkClickRef.current = false;
            return;
        }

        // Prevent default anchor behavior if we use it, but we use div onClick
        if (link.type === 'file') {
            e.preventDefault();
            if (window.electronAPI?.openPath) {
                const res = await window.electronAPI.openPath(link.url);
                if (!res.success) {
                    alert(`打开文件失败: ${res.error}`);
                }
            } else {
                alert("网页版暂不支持打开本地文件，请使用桌面版客户端。");
            }
        } else {
            if (window.electronAPI?.openExternal) {
                window.electronAPI.openExternal(link.url);
            } else {
                window.open(link.url, '_blank');
            }
        }
    };

    // Drag Handlers
    const handleCatDragStart = (e: React.DragEvent, catId: string) => {
        e.stopPropagation();
        setDraggedCatId(catId);
        e.dataTransfer.setData('catId', catId);
        e.dataTransfer.effectAllowed = 'move';
    };

    const handleCatDragOver = (e: React.DragEvent, targetId: string) => {
        e.preventDefault();
        e.stopPropagation();
        if (draggedCatId === targetId) return;

        const isLinkDrag = Boolean(draggedLinkId) || Array.from(e.dataTransfer.types).some(type => type.toLowerCase() === 'linkid');
        if (isLinkDrag) {
            setDropPosition('inside');
            setDragOverCatId(targetId);
            return;
        }

        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const y = e.clientY - rect.top;
        const height = rect.height;

        if (y < height * 0.25) setDropPosition('top');
        else if (y > height * 0.75) setDropPosition('bottom');
        else setDropPosition('inside');

        setDragOverCatId(targetId);
    };

    const handleCatDragLeave = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDragOverCatId(null);
        setDropPosition(null);
    };

    const isCategoryDescendant = (parentId: string, childId: string): boolean => {
        if (parentId === childId) return true;
        const children = categories.filter(c => c.parentId === parentId);
        for (const child of children) {
            if (isCategoryDescendant(child.id, childId)) return true;
        }
        return false;
    };

    const handleCatDrop = (e: React.DragEvent, targetId: string) => {
        e.preventDefault();
        e.stopPropagation();
        const droppedLinkId = e.dataTransfer.getData('linkId');
        const draggedId = e.dataTransfer.getData('catId');

        if (droppedLinkId) {
            moveLinkToCategory(droppedLinkId, targetId);
        } else if (draggedId && draggedId !== targetId) {
             moveCategory(draggedId, targetId, dropPosition || 'inside');
        }

        setDraggedCatId(null);
        setDraggedLinkId(null);
        setDragOverCatId(null);
        setDropPosition(null);
    };

    const moveCategory = (draggedId: string, targetId: string, position: 'top' | 'inside' | 'bottom') => {
        const draggedCat = categories.find(c => c.id === draggedId);
        const targetCat = categories.find(c => c.id === targetId);
        if (!draggedCat || !targetCat) return;

        if (isCategoryDescendant(draggedId, targetId)) {
            alert("不能将母级目录移动到子级目录内部");
            return;
        }

        let newCats = [...categories];
        newCats = newCats.filter(c => c.id !== draggedId);

        let newParentId = draggedCat.parentId;

        if (position === 'inside') {
            newParentId = targetId;
            newCats.push({ ...draggedCat, parentId: newParentId });
            if (!expandedSidebarIds.includes(targetId)) {
                setExpandedSidebarIds(prev => [...prev, targetId]);
            }
        } else {
            newParentId = targetCat.parentId;
            const targetIndex = newCats.findIndex(c => c.id === targetId);
            if (targetIndex !== -1) {
                const finalIndex = position === 'top' ? targetIndex : targetIndex + 1;
                newCats.splice(finalIndex, 0, { ...draggedCat, parentId: newParentId });
            } else {
                newCats.push({ ...draggedCat, parentId: newParentId });
            }
        }

        setCategories(newCats);
    };

    const getOrderedLinks = (sourceLinks: LinkItem[], categoryId: string) => {
        const sourceOrderMap = new Map(sourceLinks.map((link, index) => [link.id, index]));
        return sourceLinks
            .filter(link => link.categoryId === categoryId)
            .sort((a, b) => (a.sortOrder ?? sourceOrderMap.get(a.id) ?? 0) - (b.sortOrder ?? sourceOrderMap.get(b.id) ?? 0));
    };

    const resetLinkDragState = () => {
        setDraggedLinkId(null);
        setDragOverLinkId(null);
        setLinkDropPosition(null);
        setLongPressedLinkId(null);
        setDragOverCatId(null);
        setDropPosition(null);
    };

    const clearLinkLongPressTimer = () => {
        if (linkLongPressTimer.current !== null) {
            window.clearTimeout(linkLongPressTimer.current);
            linkLongPressTimer.current = null;
        }
    };

    const startLinkLongPress = (linkId: string) => {
        clearLinkLongPressTimer();
        linkLongPressTimer.current = window.setTimeout(() => {
            setLongPressedLinkId(linkId);
            suppressNextLinkClickRef.current = true;
        }, LINK_LONG_PRESS_MS);
    };

    const cancelLinkLongPress = () => {
        clearLinkLongPressTimer();
        if (!draggedLinkId) setLongPressedLinkId(null);
    };

    const reorderLink = (draggedId: string, targetId: string, position: 'before' | 'after') => {
        if (draggedId === targetId) return;
        setLinks(prev => {
            const dragged = prev.find(link => link.id === draggedId);
            const target = prev.find(link => link.id === targetId);
            if (!dragged || !target || dragged.categoryId !== target.categoryId) return prev;

            const ordered = getOrderedLinks(prev, target.categoryId);
            const withoutDragged = ordered.filter(link => link.id !== draggedId);
            const targetIndex = withoutDragged.findIndex(link => link.id === targetId);
            if (targetIndex === -1) return prev;

            const insertIndex = position === 'before' ? targetIndex : targetIndex + 1;
            const reordered = [...withoutDragged];
            reordered.splice(insertIndex, 0, dragged);
            const orderById = new Map(reordered.map((link, index) => [link.id, index]));

            return prev.map(link => link.categoryId === target.categoryId
                ? { ...link, sortOrder: orderById.get(link.id) ?? link.sortOrder }
                : link
            );
        });
    };

    const moveLinkToCategory = (linkId: string, targetCategoryId: string) => {
        setLinks(prev => {
            const targetLinks = getOrderedLinks(prev, targetCategoryId).filter(link => link.id !== linkId);
            const orderById = new Map(targetLinks.map((link, index) => [link.id, index]));

            return prev.map(link => {
                if (link.id === linkId) {
                    return { ...link, categoryId: targetCategoryId, sortOrder: targetLinks.length };
                }
                if (link.categoryId === targetCategoryId) {
                    return { ...link, sortOrder: orderById.get(link.id) ?? link.sortOrder };
                }
                return link;
            });
        });
        setActiveCategoryId(targetCategoryId);
    };

    const handleLinkDragStart = (e: React.DragEvent, linkId: string, fromHandle = false) => {
        if (!fromHandle && longPressedLinkId !== linkId) {
            e.preventDefault();
            return;
        }
        e.stopPropagation();
        clearLinkLongPressTimer();
        suppressNextLinkClickRef.current = true;
        setLongPressedLinkId(linkId);
        setDraggedLinkId(linkId);
        e.dataTransfer.setData('linkId', linkId);
        e.dataTransfer.effectAllowed = 'move';

        // 生成半透明虚影（克隆卡片节点，固定定位跟随鼠标）
        const cardEl = (e.currentTarget as HTMLElement).closest('.nav-link-card') as HTMLElement | null;
        if (cardEl) {
            const ghost = cardEl.cloneNode(true) as HTMLElement;
            ghost.classList.add('nav-link-drag-ghost');
            const rect = cardEl.getBoundingClientRect();
            ghost.style.position = 'fixed';
            ghost.style.left = `${rect.left}px`;
            ghost.style.top = `${rect.top}px`;
            ghost.style.width = `${rect.width}px`;
            ghost.style.height = `${rect.height}px`;
            ghost.style.margin = '0';
            ghost.style.pointerEvents = 'none';
            ghost.style.zIndex = '9999';
            document.body.appendChild(ghost);
            linkDragGhostRef.current = ghost;
            // 记录抓取点相对卡片左上角的偏移，使虚影与鼠标相对位置保持
            (e as any)._ghostOffset = {
                x: e.clientX - rect.left,
                y: e.clientY - rect.top,
            };
        }
        // 用 1x1 透明图替换系统默认拖影，避免与原生拖影叠加
        const transparent = document.createElement('canvas');
        transparent.width = 1;
        transparent.height = 1;
        e.dataTransfer.setDragImage(transparent, 0, 0);
    };

    // 拖拽中跟随鼠标移动虚影
    const handleLinkDrag = (e: React.DragEvent) => {
        const ghost = linkDragGhostRef.current;
        if (!ghost) return;
        const offset = (e as any)._ghostOffset || { x: ghost.offsetWidth / 2, y: ghost.offsetHeight / 2 };
        ghost.style.left = `${e.clientX - offset.x}px`;
        ghost.style.top = `${e.clientY - offset.y}px`;
    };

    const removeLinkDragGhost = () => {
        if (linkDragGhostRef.current && linkDragGhostRef.current.parentNode) {
            linkDragGhostRef.current.parentNode.removeChild(linkDragGhostRef.current);
        }
        linkDragGhostRef.current = null;
    };

    const handleLinkDragOver = (e: React.DragEvent, targetLinkId: string) => {
        if (!draggedLinkId || draggedLinkId === targetLinkId) return;
        e.preventDefault();
        e.stopPropagation();
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const x = e.clientX - rect.left;
        setDragOverLinkId(targetLinkId);
        setLinkDropPosition(x < rect.width / 2 ? 'before' : 'after');
    };

    const handleLinkDragLeave = (e: React.DragEvent, linkId: string) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        if (dragOverLinkId === linkId) {
            setDragOverLinkId(null);
            setLinkDropPosition(null);
        }
    };

    const handleLinkDrop = (e: React.DragEvent, targetLinkId: string) => {
        e.preventDefault();
        e.stopPropagation();
        const droppedLinkId = e.dataTransfer.getData('linkId') || draggedLinkId;
        if (droppedLinkId && linkDropPosition) {
            reorderLink(droppedLinkId, targetLinkId, linkDropPosition);
        }
        resetLinkDragState();
        suppressNextLinkClickRef.current = true;
    };

    const handleLinkDragEnd = () => {
        clearLinkLongPressTimer();
        removeLinkDragGhost();
        resetLinkDragState();
    };

    // Recursive render helper
    const renderCategoryTree = (parentId: string | undefined = undefined, depth = 0) => {
        const children = categories.filter(c => c.parentId === parentId || (!parentId && !c.parentId));
        if (children.length === 0) return null;

        return children.map(cat => {
            const hasChildren = categories.some(child => child.parentId === cat.id);
            const isExpanded = expandedSidebarIds.includes(cat.id);
            const isDragOver = dragOverCatId === cat.id;

            let borderStyle: React.CSSProperties = {};
            if (isDragOver) {
                // 拖拽期间只保留落点边框指示，不填充背景（避免看起来像“悬停”高亮）
                if (draggedLinkId) borderStyle = { border: '2px dashed var(--primary-color)' };
                else if (dropPosition === 'top') borderStyle = { borderTop: '2px solid #000000' };
                else if (dropPosition === 'bottom') borderStyle = { borderBottom: '2px solid #000000' };
                else borderStyle = { border: '2px solid #000000' };
            }

            return (
                <React.Fragment key={cat.id}>
                    <div
                        className={`nav-cat-item ${draggedCatId === cat.id ? 'dragging' : ''} ${cat.id === activeCategoryId ? 'active' : ''}`}
                        onClick={() => setActiveCategoryId(cat.id)}
                        onContextMenu={(e) => handleCategoryContextMenu(e, cat.id)}
                        style={{ paddingLeft: `${13 + depth * 15}px`, ...borderStyle }}
                        draggable
                        onDragStart={(e) => handleCatDragStart(e, cat.id)}
                        onDragOver={(e) => handleCatDragOver(e, cat.id)}
                        onDragLeave={handleCatDragLeave}
                        onDrop={(e) => handleCatDrop(e, cat.id)}
                    >
                        {cat.customIcon ? (
                            <img className="cat-icon-img" src={cat.customIcon} alt="icon" />
                        ) : (
                            <span className="cat-icon">{cat.icon}</span>
                        )}
                        <span className="cat-name">{cat.name}</span>

                        <div
                            className={`nav-tree-toggle ${!hasChildren ? 'placeholder' : ''}`}
                            onClick={(e) => {
                                if (!hasChildren) return;
                                toggleSidebarExpand(cat.id, e);
                            }}
                        >
                            {hasChildren && (isExpanded ? (
                                <SvgIcon src={arrowDownIcon} size={14} style={{ transition: 'transform 0.2s', transformOrigin: 'center' }} />
                            ) : (
                                <SvgIcon src={arrowDownIcon} size={14} style={{ transform: 'rotate(-90deg)', transition: 'transform 0.2s', transformOrigin: 'center' }} />
                            ))}
                        </div>
                    </div>
                    {isExpanded && renderCategoryTree(cat.id, depth + 1)}
                </React.Fragment>
            );
        });
    };

    // Helper for Parent Selector Tree (Modal)
    
    const renderParentSelector = (parentId: string | undefined = undefined, depth = 0) => {
        const children = categories.filter(c => c.parentId === parentId || (!parentId && !c.parentId));
        
        if (children.length === 0) return null;

        return (
            <div style={{ marginLeft: depth > 0 ? '20px' : '0' }}>
                {children
                    .filter(c => c.id !== editingItem?.id) // Prevent self-parenting
                    .map(c => {
                    const isSelected = formData.parentId === c.id;
                    const hasChildren = categories.some(child => child.parentId === c.id);
                    const isExpanded = expandedSelectorIds.includes(c.id);

                    return (
                        <div key={c.id}>
                            <div
                                className={`goal-tree-node ${isSelected ? 'selected' : ''}`}
                                onClick={() => setFormData({ ...formData, parentId: c.id })}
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
                                        setExpandedSelectorIds(prev => prev.includes(c.id) ? prev.filter(id => id !== c.id) : [...prev, c.id]);
                                    }}
                                >
                                    {isExpanded ? (
                                        <SvgIcon src={arrowDownIcon} size={14} style={{ transition: 'transform 0.2s', transformOrigin: 'center' }} />
                                    ) : (
                                        <SvgIcon src={arrowDownIcon} size={14} style={{ transform: 'rotate(-90deg)', transition: 'transform 0.2s', transformOrigin: 'center' }} />
                                    )}
                                </div>
                                <span style={{ marginRight: '5px' }}>{c.icon}</span>
                                <span>{c.name}</span>
                            </div>
                            {isExpanded && renderParentSelector(c.id, depth + 1)}
                        </div>
                    );
                })}
            </div>
        );
    };

    return (
        <div className="nav-container">
            {/* Sidebar */}
            <div className="nav-sidebar" style={{ width: `${sidebarWidth}px`, minWidth: `${sidebarWidth}px` }}>
                <div className="nav-sidebar-header">
                    <div className="nav-sidebar-title-row">
                        <h3><SvgIcon src={discoverIcon} size={14} />我的导航</h3>
                        <button className="add-cat-btn" onClick={handleAddCategory}>+</button>
                    </div>
                </div>
                <div className={`nav-cat-list ${draggedCatId ? 'cat-dragging' : ''}`}>
                    {renderCategoryTree()}
                </div>
            </div>

            {/* Resize Handle */}
            <div
                onMouseDown={handleSidebarResizeMouseDown}
                style={{
                    width: '4px',
                    cursor: 'col-resize',
                    background: 'transparent',
                    flexShrink: 0,
                }}
            />

            {/* Category Context Menu */}
            {catContextMenu && (
                <div
                    className="nav-context-menu"
                    style={{ left: catContextMenu.x, top: catContextMenu.y }}
                    onClick={(e) => e.stopPropagation()}
                >
                    <button className="nav-context-menu-item" onClick={() => handleCategoryContextAction('copy')}>
                        <SvgIcon src={copyIcon} size={14} />
                        <span>复制</span>
                    </button>
                    <button className="nav-context-menu-item" onClick={() => handleCategoryContextAction('edit')}>
                        <Pencil size={14} strokeWidth={1.5} />
                        <span>编辑</span>
                    </button>
                    <button className="nav-context-menu-item danger" onClick={() => handleCategoryContextAction('delete')}>
                        <Trash2 size={14} strokeWidth={1.5} />
                        <span>删除</span>
                    </button>
                </div>
            )}

            {/* Link Context Menu */}
            {linkContextMenu && (
                <div
                    className="nav-context-menu"
                    style={{ left: linkContextMenu.x, top: linkContextMenu.y }}
                    onClick={(e) => e.stopPropagation()}
                >
                    <button className="nav-context-menu-item" onClick={() => handleLinkContextAction('copy')}>
                        <SvgIcon src={copyIcon} size={14} />
                        <span>复制</span>
                    </button>
                    <button className="nav-context-menu-item" onClick={() => handleLinkContextAction('edit')}>
                        <Pencil size={14} strokeWidth={1.5} />
                        <span>编辑</span>
                    </button>
                    <button className="nav-context-menu-item" onClick={() => {
                        if (!linkContextMenu) return;
                        const { x, y, linkId } = linkContextMenu;
                        setLinkContextMenu(null);
                        setLinkStyleMenu({ x, y, linkId });
                        setLinkStylePanel(null);
                    }}>
                        <SvgIcon src={paintBoardIcon} size={14} />
                        <span>样式</span>
                    </button>
                    <button className="nav-context-menu-item danger" onClick={() => handleLinkContextAction('delete')}>
                        <Trash2 size={14} strokeWidth={1.5} />
                        <span>删除</span>
                    </button>
                </div>
            )}

            {/* Link Style Toolbar — 完全照搬甘特条 */}
            {linkStyleMenu && (() => {
                const link = links.find(l => l.id === linkStyleMenu.linkId);
                if (!link) return null;
                const s = link.style || {};
                const panelBg = isDark ? '#1e2340' : '#ffffff';
                const panelBorder = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.1)';
                const colorRows = [NODE_COLORS.slice(0, 9), NODE_COLORS.slice(9)];
                const fillColor = s.backgroundColor;
                const borderColor = s.borderColor;
                const bgOpacity = s.bgOpacity ?? 100;
                const borderOpacity = s.borderOpacity ?? 100;
                const borderStyleVal = s.borderStyle || 'solid';
                // 当前 tab（标题/内容）对应的字体字段（状态在组件级 linkStyleTab）
                const tab = linkStyleTab;
                const setTab = setLinkStyleTab;
                const fKey = (k: string) => (tab === 'title' ? `title${k}` : `desc${k}`) as keyof LinkStyle;
                const fGet = (k: string) => (s as any)[fKey(k)];
                const fSet = (k: string, v: any) => updateLinkStyle(linkStyleMenu.linkId, { [fKey(k)]: v });
                const textColorVal = fGet('Color');
                const textOpacityVal = fGet('Opacity') ?? 100;
                const fontSizeVal = fGet('FontSize') || (tab === 'title' ? 15 : 11);
                const fontWeightVal = fGet('FontWeight') || (tab === 'title' ? 'bold' : 'normal');
                const fontStyleVal = fGet('FontStyle') || 'normal';
                const textDecorationVal = fGet('TextDecoration') || 'none';
                const alignVal = fGet('Align') || 'left';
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
                    if (which === 'border') updateLinkStyle(linkStyleMenu.linkId, { borderColor: color === null ? 'transparent' : (color || undefined) });
                    else if (which === 'text') { if (color === null) fSet('Color', undefined); else if (color) fSet('Color', color); }
                    else updateLinkStyle(linkStyleMenu.linkId, { backgroundColor: color === null ? undefined : (color || undefined) });
                };
                const renderColorPanel = (which: 'fill' | 'border' | 'text') => {
                    const sliderBg = isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.1)';
                    const current = which === 'fill' ? fillColor : which === 'border' ? borderColor : textColorVal;
                    const opacity = which === 'fill' ? bgOpacity : which === 'border' ? borderOpacity : textOpacityVal;
                    const setOpacity = (pct: number) => which === 'fill' ? updateLinkStyle(linkStyleMenu.linkId, { bgOpacity: pct }) : which === 'border' ? updateLinkStyle(linkStyleMenu.linkId, { borderOpacity: pct }) : fSet('Opacity', pct);
                    return (
                        <div style={PANEL_STYLE} onPointerDown={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
                            <div style={labelStyle}>{which === 'fill' ? '填充颜色' : which === 'border' ? '线条颜色' : (tab === 'title' ? '标题颜色' : '内容颜色')}</div>
                            {colorRows.map((row, ri) => (
                                <div key={ri} style={{ display: 'flex', gap: 3, marginBottom: 3 }}>
                                    {row.map((c, ci) => {
                                        if (which === 'text' && c === null) {
                                            // 文字颜色的「默认」块：清除字段，恢复主题文字色
                                            const isDefault = !current || current === 'transparent';
                                            return (
                                                <div key={ci} className="gp-timeline-color-swatch"
                                                    title="默认（主题色）"
                                                    style={{ width: 18, height: 18, borderRadius: 3, borderWidth: 1, borderStyle: 'solid', boxSizing: 'border-box', background: 'linear-gradient(135deg, transparent 45%, var(--text-color) 46%, var(--text-color) 54%, transparent 55%)', border: isDefault ? '2px solid var(--primary-color)' : '1px solid rgba(0,0,0,0.15)', outline: isDefault ? '1px solid var(--primary-color)' : undefined, outlineOffset: isDefault ? 1 : undefined }}
                                                    onClick={() => handleColorPick(which, c)}>
                                                </div>
                                            );
                                        }
                                        return (
                                                <div key={ci} className="gp-timeline-color-swatch"
                                                    title={c || '透明'}
                                                    style={{ width: 18, height: 18, borderRadius: 3, borderWidth: 1, borderStyle: 'solid', boxSizing: 'border-box', background: c || 'transparent', border: (c === null ? !current || current === 'transparent' : current === c) ? '2px solid var(--primary-color)' : '1px solid rgba(0,0,0,0.15)', outline: (c === null ? !current || current === 'transparent' : current === c) ? '1px solid var(--primary-color)' : undefined, outlineOffset: (c === null ? !current || current === 'transparent' : current === c) ? 1 : undefined }}
                                                    onClick={() => handleColorPick(which, c)}>
                                                {c === null && <span />}
                                            </div>
                                        );
                                    })}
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
                                            <button key={w} onClick={() => updateLinkStyle(linkStyleMenu.linkId, { borderWidth: w })}
                                                style={{ flex: 1, minWidth: 0, padding: '5px 0', borderRadius: 4, border: '1px solid', fontSize: 10, cursor: 'pointer', borderColor: (s.borderWidth ?? 2) === w ? 'var(--primary-color)' : 'var(--border-color)', background: (s.borderWidth ?? 2) === w ? 'var(--active-bg)' : 'transparent', color: 'var(--text-color)' }}>
                                                {w}px
                                            </button>
                                        ))}
                                    </div>
                                    <div style={{ ...labelStyle, marginTop: 8 }}>线条样式</div>
                                    <div style={{ display: 'flex', gap: 4 }}>
                                        {([['solid','——'],['dashed','- - -'],['dotted','· · ·']] as const).map(([v, icon]) => (
                                            <button key={v} onClick={() => updateLinkStyle(linkStyleMenu.linkId, { borderStyle: v })}
                                                style={{ flex: 1, minWidth: 0, padding: '3px 8px', borderRadius: 4, border: '1px solid', fontSize: 10, cursor: 'pointer', letterSpacing: 1, borderColor: borderStyleVal === v ? 'var(--primary-color)' : 'var(--border-color)', background: borderStyleVal === v ? 'var(--active-bg)' : 'transparent', color: 'var(--text-color)' }}>{icon}</button>
                                        ))}
                                    </div>
                                </>
                            )}
                        </div>
                    );
                };
                return createPortal(
                    <div className="node-toolbar-float gp-gantt-line-style-toolbar" onPointerDown={e => e.stopPropagation()} onMouseDown={e => { e.stopPropagation(); e.preventDefault(); }} onClick={e => e.stopPropagation()} style={{ position: 'fixed', left: linkStyleMenu.x, top: linkStyleMenu.y, transform: 'none', bottom: 'auto', zIndex: 2147483647, background: panelBg, border: `1px solid ${panelBorder}`, flexWrap: 'wrap', maxWidth: 150 }}>
                        {/* tab 切换：标题 / 内容 */}
                        <div style={{ display: 'flex', gap: 0, width: '100%', marginBottom: 8, border: '1px solid var(--border-color)', borderRadius: 6, overflow: 'hidden' }}>
                            {(['title', 'desc'] as const).map(t => (
                                <button key={t} onClick={() => setTab(t)} style={{ flex: 1, padding: '6px 0', fontSize: 12, cursor: 'pointer', border: 'none', outline: 'none', background: tab === t ? 'var(--primary-color)' : 'transparent', color: tab === t ? 'var(--on-ink)' : 'var(--text-color)' }}>{t === 'title' ? '标题' : '内容'}</button>
                            ))}
                        </div>
                        {/* 该 tab 的文本颜色 / 字号 / 格式 / 对齐 */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
                            <div style={{ position: 'relative', width: 'fit-content' }}>
                                <button style={linkStylePanel === 'text' ? TB_BTN_ACTIVE : TB_BTN} onClick={() => setLinkStylePanel(p => p === 'text' ? null : 'text')} title={tab === 'title' ? '标题颜色' : '内容颜色'}>
                                    <span style={{ fontSize: 13, fontWeight: 700, lineHeight: 1, color: textColorVal || undefined }}>A</span>
                                    <span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                                </button>
                                {linkStylePanel === 'text' && renderColorPanel('text')}
                            </div>
                            <div style={{ position: 'relative' }}>
                                <button style={linkStylePanel === 'size' ? TB_BTN_ACTIVE : TB_BTN} onClick={() => setLinkStylePanel(p => p === 'size' ? null : 'size')} title="字号">
                                    <span style={{ minWidth: 20, textAlign: 'center', fontSize: 11, lineHeight: 1 }}>{fontSizeVal}</span><span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                                </button>
                                {linkStylePanel === 'size' && (
                                    <div style={{ ...PANEL_STYLE, minWidth: 90 }} onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
                                        {[11, 12, 14, 16, 18, 20, 24].map(sz => (
                                            <div key={sz} onClick={() => { fSet('FontSize', sz); setLinkStylePanel(null); }} style={{ padding: '5px 12px', cursor: 'pointer', borderRadius: 6, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: fontSizeVal === sz ? 'var(--active-bg)' : 'transparent', color: fontSizeVal === sz ? 'var(--primary-color)' : 'var(--text-color)', fontWeight: fontSizeVal === sz ? 700 : 400 }}><span>{sz}</span>{fontSizeVal === sz && <span style={{ fontSize: 10 }}>✓</span>}</div>
                                        ))}
                                    </div>
                                )}
                            </div>
                            <div style={{ position: 'relative' }}>
                                <button style={linkStylePanel === 'format' ? TB_BTN_ACTIVE : TB_BTN} onClick={() => setLinkStylePanel(p => p === 'format' ? null : 'format')} title="格式"><span style={{ fontSize: 13, lineHeight: 1 }}>≡</span><span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span></button>
                                {linkStylePanel === 'format' && (
                                    <div style={PANEL_STYLE} onPointerDown={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
                                        <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
                                            <button onClick={() => fSet('FontWeight', fontWeightVal === 'bold' ? 'normal' : 'bold')} style={{ width: 28, height: 28, borderRadius: 6, border: '1px solid var(--border-color)', background: fontWeightVal === 'bold' ? 'var(--active-bg)' : 'var(--hover-bg)', cursor: 'pointer', fontSize: 12, color: 'var(--text-color)', outline: 'none', fontWeight: 700 }}>B</button>
                                            <button onClick={() => fSet('FontStyle', fontStyleVal === 'italic' ? 'normal' : 'italic')} style={{ width: 28, height: 28, borderRadius: 6, border: '1px solid var(--border-color)', background: fontStyleVal === 'italic' ? 'var(--active-bg)' : 'var(--hover-bg)', cursor: 'pointer', fontSize: 12, color: 'var(--text-color)', outline: 'none', fontStyle: 'italic' }}>I</button>
                                            <button onClick={() => fSet('TextDecoration', textDecorationVal === 'underline' ? 'none' : 'underline')} style={{ width: 28, height: 28, borderRadius: 6, border: '1px solid var(--border-color)', background: textDecorationVal === 'underline' ? 'var(--active-bg)' : 'var(--hover-bg)', cursor: 'pointer', fontSize: 12, color: 'var(--text-color)', outline: 'none', textDecoration: 'underline' }}>U</button>
                                            <button onClick={() => fSet('TextDecoration', textDecorationVal === 'line-through' ? 'none' : 'line-through')} style={{ width: 28, height: 28, borderRadius: 6, border: '1px solid var(--border-color)', background: textDecorationVal === 'line-through' ? 'var(--active-bg)' : 'var(--hover-bg)', cursor: 'pointer', fontSize: 12, color: 'var(--text-color)', outline: 'none', textDecoration: 'line-through' }}>S</button>
                                        </div>
                                        <div style={{ ...labelStyle }}>对齐方式</div>
                                        <div style={{ display: 'flex', gap: 4 }}>
                                            {([['left', <AlignLeft size={13} />,'左对齐'],['center', <AlignCenter size={13} />,'居中'],['right', <AlignRight size={13} />,'右对齐']] as const).map(([v, icon, title]) => (
                                                <button key={v} title={title} onClick={() => fSet('Align', v)} style={{ width: 36, height: 28, borderRadius: 6, border: '1px solid', cursor: 'pointer', fontSize: 14, color: 'var(--text-color)', outline: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', borderColor: alignVal === v ? 'var(--primary-color)' : 'var(--border-color)', background: alignVal === v ? 'var(--active-bg)' : 'transparent' }}>{icon}</button>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                        <div style={{ width: '100%', height: 1, background: 'var(--border-color)', margin: '8px 0' }} />
                        {/* 公共：填充 / 线条（不随 tab 切换） */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
                            {(['fill', 'border'] as const).map(kind => (
                                <div key={kind} style={{ position: 'relative', width: 'fit-content' }}>
                                    <button style={linkStylePanel === kind ? TB_BTN_ACTIVE : TB_BTN} onClick={() => setLinkStylePanel(p => p === kind ? null : kind)} title={kind === 'fill' ? '填充颜色' : '线条颜色'}>
                                        {kind === 'fill' ? <span style={{ width: 14, height: 14, borderRadius: '50%', display: 'inline-block', flexShrink: 0, background: fillColor === 'transparent' ? 'transparent' : resolveNavFill(fillColor, bgOpacity, isDark), border: '1.5px solid var(--border-color)' }} />
                                            : <span style={{ width: 18, height: 3, borderRadius: 2, display: 'inline-block', flexShrink: 0, background: borderColor && borderColor !== 'transparent' ? hexToRgba(borderColor, borderOpacity) : 'var(--primary-color)' }} />}
                                        <span style={{ fontSize: 9, opacity: 0.6, lineHeight: 1 }}>▾</span>
                                    </button>
                                    {linkStylePanel === kind && renderColorPanel(kind)}
                                </div>
                            ))}
                            <span style={{ fontSize: 10, color: 'var(--text-secondary)', marginLeft: 4 }}>填充 / 线条（公共）</span>
                        </div>
                    </div>,
                    document.body
                );
            })()}

            {/* Main Area */}
            <div className="nav-main">
                {activeCategory ? (
                    <>
                        <div className="nav-main-header">
                            <input
                                className="nav-title-input"
                                style={{ fontSize: '18px', fontWeight: 'bold', background: 'transparent' }}
                                value={activeCategory.name}
                                onChange={e => updateActiveCategoryName(e.target.value)}
                            />
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <div className="nav-grid-cols-ctrl" title="调整每行卡片数量">
                                    <button className="nav-grid-cols-btn" disabled={gridColumns <= 2} onClick={() => changeGridColumns(gridColumns - 1)}>−</button>
                                    <span className="nav-grid-cols-val">{gridColumns}列</span>
                                    <button className="nav-grid-cols-btn" disabled={gridColumns >= 12} onClick={() => changeGridColumns(gridColumns + 1)}>+</button>
                                </div>
                                <button className="add-link-btn" onClick={handleAddLink}><span className="btn-plus">+</span><span>添加链接</span></button>
                            </div>
                        </div>
                        <div className="nav-main-body">
                            <div className="nav-link-grid" style={{ ['--nav-cols' as any]: gridColumns }}>
                                {activeLinks.map(link => (
                                    <div
                                        key={link.id}
                                        className={`nav-link-card ${draggedLinkId === link.id ? 'dragging' : ''} ${dragOverLinkId === link.id && linkDropPosition === 'before' ? 'drag-over-before' : ''} ${dragOverLinkId === link.id && linkDropPosition === 'after' ? 'drag-over-after' : ''} ${longPressedLinkId === link.id ? 'long-press-ready' : ''} ${resizingCardId === link.id ? 'resizing' : ''}`}
                                        draggable
                                        onMouseDown={(e) => {
                                            if ((e.target as HTMLElement).closest('.link-actions')) return;
                                            startLinkLongPress(link.id);
                                        }}
                                        onMouseUp={cancelLinkLongPress}
                                        onMouseEnter={(e) => setNavTip({ x: e.clientX, y: e.clientY, text: `${link.type === 'file' ? '📂 ' : ''}${link.description || (link.type === 'file' ? '本地文件' : '网页链接')}` })}
                                        onMouseLeave={() => { cancelLinkLongPress(); setNavTip(null); }}
                                        onTouchStart={(e) => {
                                            if ((e.target as HTMLElement).closest('.link-actions')) return;
                                            startLinkLongPress(link.id);
                                        }}
                                        onTouchEnd={cancelLinkLongPress}
                                        onTouchCancel={cancelLinkLongPress}
                                        onDragStart={(e) => handleLinkDragStart(e, link.id, (e.target as HTMLElement).closest('.link-drag-handle') !== null)}
                                        onDrag={(e) => handleLinkDrag(e)}
                                        onDragOver={(e) => handleLinkDragOver(e, link.id)}
                                        onDragLeave={(e) => handleLinkDragLeave(e, link.id)}
                                        onDrop={(e) => handleLinkDrop(e, link.id)}
                                        onDragEnd={handleLinkDragEnd}
                                        onContextMenu={(e) => handleLinkContextMenu(e, link.id)}
                                        onClick={(e) => handleLinkClick(link, e)}
                                        style={{
                                            gridColumn: `span ${link.w && link.w >= 1 ? link.w : 1}`,
                                            gridRow: `span ${link.h && link.h >= 1 ? link.h : 1}`,
                                            ...(link.style?.backgroundColor !== 'transparent' ? { background: resolveNavFill(link.style?.backgroundColor, link.style?.bgOpacity ?? 100, isDark) } : {}),
                                            ...(link.style?.borderColor && link.style.borderColor !== 'transparent' ? {
                                                borderColor: hexToRgba(link.style.borderColor, link.style.borderOpacity ?? 100),
                                                borderStyle: link.style.borderStyle || 'solid',
                                                borderWidth: link.style.borderWidth ?? 2,
                                            } : {}),
                                            ...(link.style?.titleAlign ? { textAlign: link.style.titleAlign } : {}),
                                        }}
                                    >
                                        <div className="link-icon" style={{ ...(link.style?.titleColor && link.style.titleColor !== 'transparent' ? { color: hexToRgba(link.style.titleColor, 100) } : {}), opacity: link.style?.titleOpacity != null ? (link.style.titleOpacity ?? 100) / 100 : 1 }}>
                                            {link.customIcon ? (
                                                <img src={link.customIcon} alt="icon" style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: '8px' }} />
                                            ) : (
                                                link.icon
                                            )}
                                        </div>
                                        <div className="link-content">
                                            <div className="link-title" style={{
                                                fontWeight: link.style?.titleFontWeight || 'bold',
                                                fontStyle: link.style?.titleFontStyle || 'normal',
                                                textDecoration: link.style?.titleTextDecoration || 'none',
                                                fontSize: link.style?.titleFontSize || undefined,
                                                color: link.style?.titleColor && link.style.titleColor !== 'transparent' ? hexToRgba(link.style.titleColor, 100) : undefined,
                                                opacity: link.style?.titleOpacity != null ? (link.style.titleOpacity ?? 100) / 100 : 1,
                                                textAlign: link.style?.titleAlign,
                                            }}>{link.title}</div>
                                            <div className="link-desc" style={{
                                                fontWeight: link.style?.descFontWeight || 'normal',
                                                fontStyle: link.style?.descFontStyle || 'normal',
                                                textDecoration: link.style?.descTextDecoration || 'none',
                                                fontSize: link.style?.descFontSize || undefined,
                                                color: link.style?.descColor && link.style.descColor !== 'transparent' ? hexToRgba(link.style.descColor, 100) : undefined,
                                                opacity: link.style?.descOpacity != null ? (link.style.descOpacity ?? 100) / 100 : 1,
                                                textAlign: link.style?.descAlign,
                                            }}>
                                                {link.type === 'file' ? '📂 ' : ''}{link.description || (link.type === 'file' ? '本地文件' : '网页链接')}
                                            </div>
                                        </div>
                                        <div className="link-drag-action">
                                            <button
                                                className="link-drag-handle"
                                                draggable
                                                onMouseDown={(e) => {
                                                    e.stopPropagation();
                                                    setLongPressedLinkId(link.id);
                                                    suppressNextLinkClickRef.current = true;
                                                }}
                                                onTouchStart={(e) => {
                                                    e.stopPropagation();
                                                    setLongPressedLinkId(link.id);
                                                    suppressNextLinkClickRef.current = true;
                                                }}
                                                onClick={(e) => {
                                                    e.preventDefault();
                                                    e.stopPropagation();
                                                    if (!draggedLinkId) suppressNextLinkClickRef.current = false;
                                                }}
                                                title="拖拽排序或移动到左侧栏目"
                                            >
                                                ⠿
                                            </button>
                                        </div>
                                        <div
                                            className="nav-card-resize-handle"
                                            title="拖拽调整卡片大小与占位"
                                            onMouseDown={(e) => handleCardResizeMouseDown(e, link)}
                                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
                                        />
                                    </div>
                                ))}
                            </div>
                            {navTip && (
                              <div style={{ ...tooltipBoxStyle(document.documentElement.classList.contains('dark-mode')), left: navTip.x + 12, top: navTip.y + 12 }}>
                                {navTip.text}
                              </div>
                            )}
                        </div>
                    </>
                ) : (
                    <div className="nav-main-body">
                        <div className="empty-state">请先选择或创建一个分类</div>
                    </div>
                )}
            </div>

            {/* Category Modal */}
            {isCatModalOpen && (
                <div
                    className="modal-overlay task-plan-modal-overlay"
                    onClick={() => setIsCatModalOpen(false)}
                    onMouseMove={handleModalMouseMove}
                    onMouseUp={handleModalMouseUp}
                    onMouseLeave={handleModalMouseUp}
                >
                    <div
                        className="modal-content task-plan-modal"
                        onClick={e => e.stopPropagation()}
                        style={{ transform: `translate(${modalPos.x}px, ${modalPos.y}px)`, cursor: 'default' }}
                    >
                        <h3
                            className="task-plan-modal-title"
                            onMouseDown={handleModalMouseDown}
                            style={{ cursor: 'move' }}
                            title="按住拖拽"
                        ><SvgIcon src={discoverIcon} size={16} />{editingItem ? '编辑分类' : '新建分类'}</h3>
                        <div className="modal-form-body">
                        <div className="form-group">
                            <label>图标 (Emoji / 上传图片)</label>
                            <div className="task-plan-upload-container">
                                <input type="text" value={formData.icon} onChange={e => setFormData({...formData, icon: e.target.value, customIcon: ''})} maxLength={2} className="task-plan-emoji-input" placeholder="Emoji" />
                                <span className="task-plan-or-text">或</span>
                                <label className="upload-btn">
                                    📷 上传图片
                                    <input type="file" accept="image/*" onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        if (file) {
                                            const reader = new FileReader();
                                            reader.onloadend = () => {
                                                setFormData({ ...formData, customIcon: reader.result as string, icon: '' });
                                            };
                                            reader.readAsDataURL(file);
                                        }
                                    }} style={{ display: 'none' }} />
                                </label>
                                {formData.customIcon && (
                                    <div style={{ position: 'relative', width: '30px', height: '30px', display: 'flex', alignItems: 'center' }}>
                                        <img src={formData.customIcon} alt="preview" style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: '4px' }} />
                                        <button
                                            onClick={() => setFormData({...formData, customIcon: ''})}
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
                                        onClick={() => setFormData({...formData, icon, customIcon: ''})}
                                        className={`task-plan-icon-btn ${formData.icon === icon ? 'is-selected' : ''}`}
                                    >
                                        {icon}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div className="form-group">
                            <label>分类名称</label>
                            <input type="text" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} autoFocus />
                        </div>
                        <div className="form-group">
                            <label>母级目录 (可选)</label>
                            <div style={{
                                border: '1.5px solid var(--border-color)',
                                borderRadius: '8px',
                                height: '150px',
                                overflowY: 'auto',
                                padding: '6px',
                                backgroundColor: 'var(--input-bg)'
                            }}>
                                <div
                                    className={`goal-tree-node ${formData.parentId === '' ? 'selected' : ''}`}
                                    onClick={() => setFormData({ ...formData, parentId: '' })}
                                >
                                    无 (顶级目录)
                                </div>
                                {renderParentSelector()}
                            </div>
                        </div>
                        </div>{/* modal-form-body */}
                        <div className="modal-actions">
                            <button onClick={() => setIsCatModalOpen(false)} className="cancel-btn">取消</button>
                            <button onClick={saveCategory} className="submit-btn" disabled={!formData.name.trim()}>确定</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Link Modal */}
            {isLinkModalOpen && (
                <div
                    className="modal-overlay task-plan-modal-overlay"
                    onClick={() => setIsLinkModalOpen(false)}
                    onMouseMove={handleModalMouseMove}
                    onMouseUp={handleModalMouseUp}
                    onMouseLeave={handleModalMouseUp}
                >
                    <div
                        className="modal-content task-plan-modal"
                        onClick={e => e.stopPropagation()}
                        style={{ transform: `translate(${modalPos.x}px, ${modalPos.y}px)`, cursor: 'default' }}
                    >
                        <h3
                            className="task-plan-modal-title"
                            onMouseDown={handleModalMouseDown}
                            style={{ cursor: 'move' }}
                            title="按住拖拽"
                        ><SvgIcon src={discoverIcon} size={16} />{editingItem ? '编辑链接' : '添加链接'}</h3>
                        <div className="modal-form-body">
                        <div className="form-group">
                            <label>类型</label>
                            <div style={{ display: 'flex', gap: '20px' }}>
                                <label style={{ display: 'flex', alignItems: 'center', fontWeight: 'normal', cursor: 'pointer' }}>
                                    <input
                                        type="radio"
                                        name="linkType"
                                        value="url"
                                        checked={formData.type === 'url'}
                                        onChange={() => setFormData({ ...formData, type: 'url', icon: '🔗', url: '' })}
                                        style={{ marginRight: '10px' }}
                                    />
                                    🌐 网页链接
                                </label>
                                <label style={{ display: 'flex', alignItems: 'center', fontWeight: 'normal', cursor: 'pointer' }}>
                                    <input
                                        type="radio"
                                        name="linkType"
                                        value="file"
                                        checked={formData.type === 'file'}
                                        onChange={() => setFormData({ ...formData, type: 'file', icon: '📂', url: '' })}
                                        style={{ marginRight: '10px' }}
                                    />
                                    📂 本地文件/文件夹
                                </label>
                            </div>
                        </div>
                        <div className="form-group">
                            <label>图标 (Emoji / 上传图片)</label>
                            <div className="task-plan-upload-container">
                                <input
                                    type="text"
                                    value={formData.icon}
                                    onChange={e => setFormData({...formData, icon: e.target.value, customIcon: ''})}
                                    maxLength={2}
                                    className="task-plan-emoji-input"
                                    placeholder="Emoji"
                                />
                                <span className="task-plan-or-text">或</span>
                                <label className="upload-btn">
                                    📷 上传图片
                                    <input type="file" accept="image/*" onChange={handleImageUpload} style={{ display: 'none' }} />
                                </label>
                                {formData.customIcon && (
                                    <div style={{ position: 'relative', width: '30px', height: '30px', display: 'flex', alignItems: 'center' }}>
                                        <img src={formData.customIcon} alt="preview" style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: '4px' }} />
                                        <button
                                            onClick={() => setFormData({...formData, customIcon: ''})}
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
                                        onClick={() => setFormData({...formData, icon, customIcon: ''})}
                                        className={`task-plan-icon-btn ${formData.icon === icon ? 'is-selected' : ''}`}
                                    >
                                        {icon}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div className="form-group">
                            <label>标题</label>
                            <input type="text" value={formData.title} onChange={e => setFormData({...formData, title: e.target.value})} autoFocus />
                        </div>
                        <div className="form-group">
                            {formData.type === 'file' ? (
                                <>
                                    <label>本地文件/文件夹路径</label>
                                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                        <input
                                            type="text"
                                            value={formData.url}
                                            onChange={e => setFormData({...formData, url: e.target.value})}
                                            placeholder="点击右侧“选择路径”按钮"
                                            style={{ flex: 1 }}
                                        />
                                        <button
                                            type="button"
                                            className="add-link-btn nav-select-path-btn"
                                            onClick={handleSelectLocalPath}
                                        >
                                            <span className="btn-plus">+</span>
                                            选择路径
                                        </button>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <label>网址 (URL)</label>
                                    <input
                                        type="text"
                                        value={formData.url}
                                        onChange={e => setFormData({...formData, url: e.target.value})}
                                        placeholder="https://..."
                                    />
                                </>
                            )}
                        </div>
                        <div className="form-group">
                            <label>描述 / 注释</label>
                            <textarea 
                                value={formData.description} 
                                onChange={e => setFormData({...formData, description: e.target.value})} 
                                style={{width: '100%', height: '80px', padding: '10px', borderRadius: '10px', background: '#f8fafc', color: '#1e293b', outline: 'none', boxSizing: 'border-box'}}
                            />
                        </div>
                        </div>{/* modal-form-body */}
                        <div className="modal-actions">
                            <button onClick={() => setIsLinkModalOpen(false)} className="cancel-btn">取消</button>
                            <button onClick={saveLink} className="submit-btn" disabled={!formData.title.trim() || !formData.url.trim()}>确定</button>
                        </div>
                    </div>
                </div>
            )}

            {navDelete && (
                <DeleteConfirmModal
                    title={navDelete.title}
                    message={navDelete.message}
                    onCancel={() => setNavDelete(null)}
                    onConfirm={() => {
                        navDelete.onConfirm();
                        setNavDelete(null);
                    }}
                />
            )}
        </div>
    );
};
