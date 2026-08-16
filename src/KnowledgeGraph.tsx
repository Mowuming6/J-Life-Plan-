import React, { useState, useRef, useEffect } from 'react';
import { Brain, Pencil, X, Plus, Link } from 'lucide-react';
import DeleteConfirmModal from './components/DeleteConfirmModal';
import { QUADRANT_COLORS } from './quadrantColors';
import { storage } from './utils/storage';

interface KnowledgeNode {
  id: string;
  type: NodeType;
  label: string;
  content: string;
  x: number;
  y: number;
  connections: string[];
}

const NODE_TYPES = ['info', 'preference', 'event', 'relation', 'custom'] as const;
type NodeType = typeof NODE_TYPES[number];

const NODE_CFG: Record<NodeType, { bg: string; border: string; text: string; dot: string; label: string }> = {
  info:       { bg: '#ddf1fc', border: '#4BB4EA', text: '#2a7fb5', dot: '#4BB4EA', label: '基本信息' },
  preference: { bg: '#e8f5d8', border: '#88B64D', text: '#527a28', dot: '#88B64D', label: '偏好喜好' },
  event:      { bg: '#fde8ea', border: '#EE6A74', text: '#c44a54', dot: '#EE6A74', label: '重要事件' },
  relation:   { bg: '#fef6dc', border: '#FCC959', text: '#c89820', dot: '#FCC959', label: '人际关系' },
  custom:     { bg: '#f1f5f9', border: '#94a3b8', text: '#475569', dot: '#94a3b8', label: '自定义' },
};

const STORAGE_KEY = 'pet_knowledge_nodes';
const NODE_W = 148;
const NODE_H = 60;
const BASE_W = 900;
const BASE_H = 560;

const DEFAULT_NODES: KnowledgeNode[] = [
  { id: 'n1', type: 'info',       label: '用户基本情况', content: '在这里记录用户的基本信息，如职业、作息习惯等。', x: 80,  y: 70,  connections: ['n2', 'n3'] },
  { id: 'n2', type: 'preference', label: '喜欢的事物',   content: '用户的兴趣爱好与偏好，如喜欢的音乐、食物等。', x: 300, y: 50,  connections: ['n4'] },
  { id: 'n3', type: 'event',      label: '近期目标',     content: '用户当前在努力达成的目标与计划。',             x: 70,  y: 240, connections: ['n4'] },
  { id: 'n4', type: 'relation',   label: '重要的人',     content: '对用户重要的人际关系与相关信息。',             x: 310, y: 210, connections: [] },
];

export const KnowledgeGraph: React.FC = () => {
  const [nodes, setNodes] = useState<KnowledgeNode[]>(DEFAULT_NODES);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editNode, setEditNode] = useState<KnowledgeNode | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [newForm, setNewForm] = useState({ label: '', type: 'info' as NodeType, content: '' });
  const [pendingParentId, setPendingParentId] = useState<string | null>(null);
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [rubberBand, setRubberBand] = useState<{ x: number; y: number } | null>(null);
  const [scale, setScale] = useState(1);
  const scaleRef = useRef(1);
  scaleRef.current = scale;
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const panRef = useRef({ x: 0, y: 0 });
  panRef.current = pan;
  const [isPanning, setIsPanning] = useState(false);
  const lastMousePos = useRef({ x: 0, y: 0 });

  const dragRef = useRef<{ id: string; startMX: number; startMY: number; ox: number; oy: number } | null>(null);
  const wasDragged = useRef(false);
  const outerRef = useRef<HTMLDivElement>(null);

  // 删除确认弹窗状态（统一计划制定弹窗样式）
  const [kgDelete, setKgDelete] = useState<{ title: string; message: string; onConfirm: () => void } | null>(null);

  useEffect(() => {
    storage.read<KnowledgeNode[]>(STORAGE_KEY).then(data => {
      if (data && Array.isArray(data)) setNodes(data);
    });
  }, []);

  const clientToCanvas = (clientX: number, clientY: number) => {
    const el = outerRef.current!;
    const rect = el.getBoundingClientRect();
    return {
      x: (clientX - rect.left - panRef.current.x) / scaleRef.current,
      y: (clientY - rect.top - panRef.current.y) / scaleRef.current,
    };
  };

  const persist = (updated: KnowledgeNode[]) => {
    storage.write(STORAGE_KEY, updated);
    setNodes(updated);
  };

  const resetToDefault = () => {
    setKgDelete({
      title: '恢复默认图谱',
      message: '确定要将 AI 记忆知识图谱恢复为默认节点和内容吗？当前所有更改将被清除。',
      onConfirm: () => {
        storage.write(STORAGE_KEY, DEFAULT_NODES);
        setNodes(DEFAULT_NODES);
        setSelectedId(null);
      },
    });
  };

  const addNode = () => {
    const label = newForm.label.trim();
    if (!label) return;
    const id = 'n_' + Date.now();
    const parent = pendingParentId ? nodes.find(n => n.id === pendingParentId) : null;
    const placed: KnowledgeNode = {
      id, type: newForm.type, label, content: newForm.content,
      x: parent ? Math.min(parent.x + NODE_W + 30, 720) : 60 + Math.random() * 300,
      y: parent ? parent.y + 20 : 60 + Math.random() * 200,
      connections: [],
    };
    let updated = [...nodes, placed];
    if (parent) {
      updated = updated.map(n => n.id === parent.id ? { ...n, connections: [...n.connections, id] } : n);
    }
    persist(updated);
    setNewForm({ label: '', type: 'info', content: '' });
    setPendingParentId(null);
    setShowAdd(false);
    setSelectedId(id);
  };

  const doDeleteNode = (id: string) => {
    persist(nodes.filter(n => n.id !== id).map(n => ({ ...n, connections: n.connections.filter(c => c !== id) })));
    if (selectedId === id) setSelectedId(null);
  };

  const deleteNode = (id: string) => {
    const node = nodes.find(n => n.id === id);
    setKgDelete({
      title: '删除节点',
      message: `确定要删除节点「${node?.label || ''}」吗？与之相关的连线也会被移除。`,
      onConfirm: () => doDeleteNode(id),
    });
  };

  const saveEdit = () => {
    if (!editNode) return;
    persist(nodes.map(n => n.id === editNode.id ? editNode : n));
    setEditNode(null);
  };

  const toggleEdge = (fromId: string, toId: string) => {
    persist(nodes.map(n => {
      if (n.id !== fromId) return n;
      const has = n.connections.includes(toId);
      return { ...n, connections: has ? n.connections.filter(c => c !== toId) : [...n.connections, toId] };
    }));
  };

  const onNodeMouseDown = (e: React.MouseEvent, id: string) => {
    if (e.button !== 0 || connectFrom) return;
    e.stopPropagation();
    e.preventDefault();
    const node = nodes.find(n => n.id === id);
    if (!node) return;
    wasDragged.current = false;
    dragRef.current = { id, startMX: e.clientX, startMY: e.clientY, ox: node.x, oy: node.y };
    setSelectedId(id);
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.stopPropagation();
    const zoomSensitivity = 0.0015;
    const delta = -e.deltaY * zoomSensitivity;
    const newScale = Math.min(Math.max(0.15, scale + delta), 3);
    if (outerRef.current) {
      const rect = outerRef.current.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const worldX = (mouseX - pan.x) / scale;
      const worldY = (mouseY - pan.y) / scale;
      const newPanX = mouseX - worldX * newScale;
      const newPanY = mouseY - worldY * newScale;
      setPan({ x: newPanX, y: newPanY });
      setScale(newScale);
    }
  };

  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    if (connectFrom || dragRef.current) return;
    setIsPanning(true);
    lastMousePos.current = { x: e.clientX, y: e.clientY };
  };

  const handleCanvasMouseDrag = (e: React.MouseEvent) => {
    if (!isPanning) return;
    const dx = e.clientX - lastMousePos.current.x;
    const dy = e.clientY - lastMousePos.current.y;
    setPan(prev => ({ x: prev.x + dx, y: prev.y + dy }));
    lastMousePos.current = { x: e.clientX, y: e.clientY };
  };

  const handleCanvasMouseUp = () => setIsPanning(false);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = (e.clientX - d.startMX) / scaleRef.current;
      const dy = (e.clientY - d.startMY) / scaleRef.current;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) wasDragged.current = true;
      const nx = Math.max(0, d.ox + dx);
      const ny = Math.max(0, d.oy + dy);
      setNodes(prev => prev.map(n => n.id === d.id ? { ...n, x: nx, y: ny } : n));
    };
    const onUp = () => {
      if (dragRef.current) {
        setNodes(prev => { storage.write(STORAGE_KEY, prev); return prev; });
        dragRef.current = null;
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setConnectFrom(null); setRubberBand(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onNodeClick = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (wasDragged.current) { wasDragged.current = false; return; }
    if (connectFrom) {
      if (connectFrom !== id) toggleEdge(connectFrom, id);
      setConnectFrom(null);
      setRubberBand(null);
      return;
    }
    setSelectedId(id);
    setEditNode(null);
  };

  const startConnect = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setConnectFrom(id);
    setEditNode(null);
  };

  const addChildFrom = (e: React.MouseEvent, parentId: string) => {
    e.stopPropagation();
    setPendingParentId(parentId);
    setNewForm({ label: '', type: 'info', content: '' });
    setShowAdd(true);
  };

  const onCanvasMouseMove = (e: React.MouseEvent) => {
    if (!connectFrom) return;
    const p = clientToCanvas(e.clientX, e.clientY);
    setRubberBand({ x: p.x, y: p.y });
  };

  const selectedNode = nodes.find(n => n.id === selectedId) ?? null;
  const connectFromNode = connectFrom ? nodes.find(n => n.id === connectFrom) : null;

  const edges: Array<[KnowledgeNode, KnowledgeNode]> = [];
  const _renderedEdges = new Set<string>();
  nodes.forEach(n => n.connections.forEach(cid => {
    const key = [n.id, cid].sort().join('~');
    if (!_renderedEdges.has(key)) {
      _renderedEdges.add(key);
      const t = nodes.find(x => x.id === cid);
      if (t) edges.push([n, t]);
    }
  }));

  const rightPanel = editNode ? 'edit' : (selectedNode && !connectFrom) ? 'detail' : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>

      {/* Toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 16px', borderBottom: '1px solid var(--border-color)', flexShrink: 0, flexWrap: 'wrap' }}>
        <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-color)', display: 'inline-flex', alignItems: 'center', gap: '5px' }}><Brain size={14} />AI 记忆知识图谱</span>

        {connectFrom && connectFromNode ? (
          <>
            <div style={{ flex: 1 }} />
            <span style={{ fontSize: '11px', color: 'var(--primary-color)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <Link size={12} />从 "{connectFromNode.label}" 连接 · 点击目标节点
            </span>
            <button onClick={() => { setConnectFrom(null); setRubberBand(null); }}
              style={{ padding: '3px 10px', border: '1px solid var(--border-color)', borderRadius: '6px', background: 'transparent', color: 'var(--text-secondary)', fontSize: '10px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
              <X size={10} />取消 (ESC)
            </button>
          </>
        ) : (
          <>
            <div style={{ flex: 1 }} />
            <div style={{ display: 'flex', gap: '7px', alignItems: 'center', flexWrap: 'wrap' }}>
              {NODE_TYPES.map(type => (
                <div key={type} style={{ display: 'flex', alignItems: 'center', gap: '3px', fontSize: '10px', color: 'var(--text-secondary)' }}>
                  <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: NODE_CFG[type].dot, flexShrink: 0 }} />
                  {NODE_CFG[type].label}
                </div>
              ))}
            </div>
            <button onClick={() => { setPendingParentId(null); setShowAdd(true); }}
              className="kg-add-node-btn">
              <Plus size={12} />添加节点
            </button>
            <button onClick={resetToDefault}
              style={{ padding: '5px 11px', border: '1px solid var(--border-color)', borderRadius: '7px', background: 'transparent', color: 'var(--text-secondary)', fontSize: '11px', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <Brain size={12} />恢复默认
            </button>
          </>
        )}
      </div>

      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>

        {/* Canvas */}
        <div ref={outerRef}
          style={{ flex: 1, overflow: 'hidden', position: 'relative', background: 'var(--bg-color)', backgroundImage: 'radial-gradient(var(--kg-dot) 1px, transparent 1px)', backgroundSize: '28px 28px', cursor: connectFrom ? 'crosshair' : isPanning ? 'grabbing' : 'grab' }}
          onClick={() => {
            if (connectFrom) { setConnectFrom(null); setRubberBand(null); return; }
            setSelectedId(null); setEditNode(null);
          }}
          onMouseDown={handleCanvasMouseDown}
          onMouseMove={(e) => { handleCanvasMouseDrag(e); onCanvasMouseMove(e); }}
          onMouseUp={handleCanvasMouseUp}
          onMouseLeave={handleCanvasMouseUp}
          onWheel={handleWheel}
        >
          <div style={{ position: 'relative', width: BASE_W, height: BASE_H, transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`, transformOrigin: '0 0' }}>

            {/* Edges SVG (scales with canvas) */}
            <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
              {edges.map(([from, to]) => {
                const isHighlighted = connectFrom === from.id || connectFrom === to.id;
                return (
                  <line key={`${from.id}-${to.id}`}
                    x1={from.x + NODE_W / 2} y1={from.y + NODE_H / 2}
                    x2={to.x + NODE_W / 2} y2={to.y + NODE_H / 2}
                    style={{ stroke: isHighlighted ? 'var(--kg-edge-active)' : 'var(--kg-edge)' }}
                    strokeWidth={isHighlighted ? '2' : '1.5'}
                    strokeDasharray="5,4" />
                );
              })}
              {connectFrom && rubberBand && connectFromNode && (
                <line
                  x1={connectFromNode.x + NODE_W / 2} y1={connectFromNode.y + NODE_H / 2}
                  x2={rubberBand.x} y2={rubberBand.y}
                  style={{ stroke: 'var(--kg-edge-active)' }} strokeWidth="2" strokeDasharray="6,4" />
              )}
            </svg>

            {/* Nodes */}
            {nodes.map(node => {
              const cfg = NODE_CFG[node.type];
              const isSelected = selectedId === node.id;
              const isConnectSource = connectFrom === node.id;
              const isAlreadyConnected = !!connectFrom && connectFrom !== node.id && (
                nodes.find(n => n.id === connectFrom)?.connections.includes(node.id) ||
                node.connections.includes(connectFrom!)
              );
              return (
                <div key={node.id}
                  style={{
                    position: 'absolute', left: node.x, top: node.y, width: NODE_W,
                    background: cfg.bg,
                    border: `2px solid ${isConnectSource ? '#3b82f6' : isSelected ? cfg.border : cfg.border + 'aa'}`,
                    borderRadius: '12px', padding: '8px 11px',
                    cursor: connectFrom
                      ? (isConnectSource ? 'default' : 'crosshair')
                      : (dragRef.current?.id === node.id ? 'grabbing' : 'grab'),
                    boxShadow: isConnectSource
                      ? '0 0 0 3px rgba(59,130,246,0.3), 0 4px 18px rgba(59,130,246,0.2)'
                      : isSelected ? `0 4px 18px ${cfg.border}44`
                      : (connectFrom && !isConnectSource) ? `0 0 0 2px ${cfg.border}55`
                      : '0 2px 8px rgba(0,0,0,0.07)',
                    userSelect: 'none', zIndex: isSelected ? 10 : 1,
                    transition: 'box-shadow 0.15s, border-color 0.15s',
                    outline: (connectFrom && !isConnectSource) ? `2px dashed ${cfg.border}66` : 'none',
                    outlineOffset: '2px',
                  }}
                  onMouseDown={e => onNodeMouseDown(e, node.id)}
                  onClick={e => onNodeClick(e, node.id)}
                  onDoubleClick={e => { e.stopPropagation(); if (!connectFrom) setEditNode({ ...node }); }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '3px' }}>
                    <div style={{ width: '7px', height: '7px', borderRadius: '50%', background: cfg.dot, flexShrink: 0 }} />
                    <span style={{ fontSize: '11px', fontWeight: 700, color: cfg.text, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{node.label}</span>
                    <span style={{ fontSize: '8.5px', color: cfg.text, opacity: 0.6, flexShrink: 0 }}>{cfg.label}</span>
                  </div>
                  <div style={{ fontSize: '9.5px', color: '#64748b', overflow: 'hidden', height: '26px', lineHeight: '13px' }}>
                    {node.content || '暂无内容'}
                  </div>

                  {/* Action buttons: only when selected and not in connect mode */}
                  {isSelected && !connectFrom && (
                    <>
                      <button onMouseDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); deleteNode(node.id); }}
                        style={{ position: 'absolute', top: '-9px', right: '-9px', width: '20px', height: '20px', borderRadius: '50%', background: QUADRANT_COLORS['urgent-important'], color: 'white', border: '2px solid white', cursor: 'pointer', fontSize: '12px', fontWeight: 700, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                        title="删除节点"
                      >×</button>
                      <button onMouseDown={e => e.stopPropagation()} onClick={e => startConnect(e, node.id)}
                        style={{ position: 'absolute', top: '-9px', left: '50%', transform: 'translateX(-50%)', width: '20px', height: '20px', borderRadius: '50%', background: QUADRANT_COLORS['urgent-not-important'], color: 'white', border: '2px solid white', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                        title="连接到其他节点"
                      ><Link size={10} /></button>
                      <button onMouseDown={e => e.stopPropagation()} onClick={e => addChildFrom(e, node.id)}
                        style={{ position: 'absolute', top: '-9px', left: '-9px', width: '20px', height: '20px', borderRadius: '50%', background: QUADRANT_COLORS['not-important-not-urgent'], color: 'white', border: '2px solid white', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                        title="添加子节点"
                      ><Plus size={10} /></button>
                    </>
                  )}

                  {/* Connect source badge */}
                  {isConnectSource && (
                    <div style={{ position: 'absolute', top: '-10px', left: '50%', transform: 'translateX(-50%)', background: QUADRANT_COLORS['urgent-not-important'], color: 'white', borderRadius: '8px', padding: '1px 7px', fontSize: '8px', fontWeight: 700, whiteSpace: 'nowrap', border: '2px solid white' }}>
                      连接中...
                    </div>
                  )}

                  {/* Already connected indicator on target nodes */}
                  {connectFrom && !isConnectSource && isAlreadyConnected && (
                    <div style={{ position: 'absolute', top: '-7px', right: '-7px', width: '16px', height: '16px', borderRadius: '50%', background: QUADRANT_COLORS['not-important-not-urgent'], color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '9px', border: '2px solid white', fontWeight: 700 }}>✓</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: detail panel */}
        {rightPanel === 'detail' && selectedNode && (
          <div style={{ width: '220px', borderLeft: '1px solid var(--border-color)', flexShrink: 0, background: 'var(--card-bg)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ padding: '12px 14px 10px', borderBottom: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
              <div style={{ width: '9px', height: '9px', borderRadius: '50%', background: NODE_CFG[selectedNode.type].dot, flexShrink: 0 }} />
              <span style={{ fontSize: '11px', fontWeight: 800, color: NODE_CFG[selectedNode.type].text, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{selectedNode.label}</span>
              <span style={{ fontSize: '9px', background: NODE_CFG[selectedNode.type].bg, color: NODE_CFG[selectedNode.type].text, border: `1px solid ${NODE_CFG[selectedNode.type].border}44`, borderRadius: '4px', padding: '1px 5px', flexShrink: 0 }}>{NODE_CFG[selectedNode.type].label}</span>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <div style={{ fontSize: '9.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px', textTransform: 'uppercase', letterSpacing: '0.4px' }}>记忆内容</div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-color)', lineHeight: 1.65, whiteSpace: 'pre-wrap', background: NODE_CFG[selectedNode.type].bg, padding: '8px 10px', borderRadius: '8px', border: `1px solid ${NODE_CFG[selectedNode.type].border}33` }}>
                  {selectedNode.content || <span style={{ opacity: 0.45 }}>暂无内容</span>}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '9.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '7px', textTransform: 'uppercase', letterSpacing: '0.4px' }}>关联节点</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  {nodes.filter(n => n.id !== selectedId).map(n => {
                    const connected = selectedNode.connections.includes(n.id) || n.connections.includes(selectedNode.id);
                    const nc = NODE_CFG[n.type];
                    return (
                      <label key={n.id} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 6px', borderRadius: '6px', cursor: 'pointer', background: connected ? nc.bg : 'transparent', transition: 'background 0.1s' }}>
                        <input type="checkbox" checked={connected}
                          onChange={() => toggleEdge(selectedNode.id, n.id)}
                          style={{ width: '12px', height: '12px', cursor: 'pointer', accentColor: nc.border }} />
                        <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: nc.dot, flexShrink: 0 }} />
                        <span style={{ fontSize: '10.5px', color: 'var(--text-color)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.label}</span>
                      </label>
                    );
                  })}
                  {nodes.length <= 1 && <span style={{ fontSize: '10px', color: 'var(--text-secondary)', opacity: 0.6 }}>暂无其他节点</span>}
                </div>
              </div>
            </div>
            <div style={{ padding: '10px 14px', borderTop: '1px solid var(--border-color)', flexShrink: 0 }}>
              <button onClick={() => setEditNode({ ...selectedNode })}
                style={{ width: '100%', padding: '7px', background: 'var(--primary-color)', color: 'white', border: 'none', borderRadius: '8px', fontSize: '11px', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}>
                <Pencil size={12} />编辑节点
              </button>
            </div>
          </div>
        )}

        {/* Right: edit panel */}
        {rightPanel === 'edit' && editNode && (
          <div style={{ width: '230px', borderLeft: '1px solid var(--border-color)', flexShrink: 0, background: 'var(--card-bg)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ padding: '11px 14px 9px', borderBottom: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
              <span style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-color)', flex: 1, display: 'inline-flex', alignItems: 'center', gap: '4px' }}><Pencil size={13} />编辑节点</span>
              <button onClick={() => setEditNode(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', lineHeight: 1, padding: '2px', display: 'flex', alignItems: 'center' }}><X size={14} /></button>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '11px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '4px' }}>节点名称</label>
                <input value={editNode.label} onChange={e => setEditNode(p => p && ({ ...p, label: e.target.value }))}
                  style={{ width: '100%', padding: '6px 10px', border: '1.5px solid var(--border-color)', borderRadius: '8px', background: 'var(--input-bg)', color: 'var(--text-color)', fontSize: '12px', outline: 'none', boxSizing: 'border-box' as const }} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>节点类型</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                  {NODE_TYPES.map(type => {
                    const cfg = NODE_CFG[type];
                    const sel = editNode.type === type;
                    return (
                      <button key={type} onClick={() => setEditNode(p => p && ({ ...p, type }))}
                        style={{ padding: '3px 9px', borderRadius: '6px', border: `1.5px solid ${sel ? cfg.border : 'var(--border-color)'}`,
                          background: sel ? cfg.bg : 'transparent', color: sel ? cfg.text : 'var(--text-secondary)',
                          fontSize: '10px', fontWeight: sel ? 700 : 400, cursor: 'pointer' }}>
                        {cfg.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '4px' }}>记忆内容</label>
                <textarea value={editNode.content} onChange={e => setEditNode(p => p && ({ ...p, content: e.target.value }))}
                  rows={6} placeholder="详细描述此记忆节点的内容..."
                  style={{ width: '100%', resize: 'vertical', padding: '6px 9px', border: '1.5px solid var(--border-color)', borderRadius: '8px', background: 'var(--input-bg)', color: 'var(--text-color)', fontSize: '11px', fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box' as const, minHeight: '80px' }} />
              </div>
            </div>
            <div style={{ padding: '10px 14px', borderTop: '1px solid var(--border-color)', display: 'flex', gap: '7px', flexShrink: 0 }}>
              <button onClick={() => setEditNode(null)}
                style={{ flex: 1, padding: '7px', border: '1px solid var(--border-color)', borderRadius: '8px', background: 'transparent', color: 'var(--text-secondary)', fontSize: '11px', cursor: 'pointer' }}>
                取消
              </button>
              <button onClick={saveEdit}
                style={{ flex: 2, padding: '7px', border: 'none', borderRadius: '8px', background: 'var(--primary-color)', color: 'var(--on-ink)', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}>
                保存
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add node dialog */}
      {showAdd && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}
          onClick={() => { setShowAdd(false); setPendingParentId(null); }}>
          <div style={{ background: 'var(--modal-bg)', borderRadius: '16px', padding: '24px 26px', width: '360px', boxShadow: '0 24px 64px var(--shadow-color)', border: '1px solid var(--border-color)' }}
            onClick={e => e.stopPropagation()}>
            <h3 style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-color)', margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: '7px' }}>
              <Brain size={18} />{pendingParentId ? '添加子节点' : '添加知识节点'}
            </h3>
            {pendingParentId ? (
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                <Link size={10} />连接至：{nodes.find(n => n.id === pendingParentId)?.label}
              </div>
            ) : (
              <div style={{ marginBottom: '16px' }} />
            )}
            <div style={{ marginBottom: '14px' }}>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>节点名称</label>
              <input value={newForm.label} onChange={e => setNewForm(p => ({ ...p, label: e.target.value }))}
                placeholder="例如：用户的工作情况..." autoFocus
                onKeyDown={e => { if (e.key === 'Enter') addNode(); if (e.key === 'Escape') { setShowAdd(false); setPendingParentId(null); } }}
                style={{ width: '100%', padding: '8px 12px', border: '1.5px solid var(--border-color)', borderRadius: '8px', fontSize: '13px', outline: 'none', color: 'var(--text-color)', background: 'var(--input-bg)', boxSizing: 'border-box' as const }} />
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '7px' }}>节点类型</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {NODE_TYPES.map(type => {
                  const cfg = NODE_CFG[type];
                  const sel = newForm.type === type;
                  return (
                    <button key={type} onClick={() => setNewForm(p => ({ ...p, type }))}
                      style={{ padding: '5px 12px', borderRadius: '8px', border: `1.5px solid ${sel ? cfg.border : 'var(--border-color)'}`,
                        background: sel ? cfg.bg : 'var(--input-bg)', color: sel ? cfg.text : 'var(--text-secondary)',
                        fontSize: '11px', fontWeight: sel ? 700 : 400, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <div style={{ width: '7px', height: '7px', borderRadius: '50%', background: cfg.dot }} />
                      {cfg.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div style={{ marginBottom: '22px' }}>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                记忆内容 <span style={{ fontWeight: 400, opacity: 0.7 }}>(可选)</span>
              </label>
              <textarea value={newForm.content} onChange={e => setNewForm(p => ({ ...p, content: e.target.value }))}
                rows={3} placeholder="描述这个记忆节点的详细内容..."
                style={{ width: '100%', padding: '8px 12px', border: '1.5px solid var(--border-color)', borderRadius: '8px', fontSize: '12px', outline: 'none', color: 'var(--text-color)', background: 'var(--input-bg)', resize: 'vertical', fontFamily: 'inherit', boxSizing: 'border-box' as const }} />
            </div>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button onClick={() => { setShowAdd(false); setPendingParentId(null); }}
                style={{ flex: 1, padding: '9px', border: '1.5px solid var(--border-color)', borderRadius: '10px', background: 'var(--input-bg)', color: 'var(--text-secondary)', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
                取消
              </button>
              <button onClick={addNode} disabled={!newForm.label.trim()}
                style={{ flex: 1, padding: '9px', border: 'none', borderRadius: '10px',
                  background: newForm.label.trim() ? 'var(--primary-color)' : 'var(--hover-bg)',
                  color: newForm.label.trim() ? 'var(--on-ink)' : 'var(--text-secondary)',
                  fontSize: '13px', fontWeight: 700, cursor: newForm.label.trim() ? 'pointer' : 'default', transition: 'all 0.15s' }}>
                确认添加
              </button>
            </div>
          </div>
        </div>
      )}

      {kgDelete && (
        <DeleteConfirmModal
          title={kgDelete.title}
          message={kgDelete.message}
          onCancel={() => setKgDelete(null)}
          onConfirm={() => {
            kgDelete.onConfirm();
            setKgDelete(null);
          }}
        />
      )}
    </div>
  );
};

export default KnowledgeGraph;
