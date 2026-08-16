import { useEffect, useRef } from 'react';
import { Trash2 } from 'lucide-react';

interface DeleteConfirmModalProps {
  open?: boolean; // 父组件已按条件渲染，默认 true 即可
  title?: string;
  message: React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * 统一的删除确认弹窗，样式与“计划制定”的新增/编辑计划弹窗（task-plan-modal）一致。
 * - 回车 = 确认删除
 * - ESC = 取消
 * - 打开时自动聚焦“确认删除”按钮
 */
const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  open = true,
  title = '删除确认',
  message,
  confirmText = '确认删除',
  cancelText = '取消',
  onConfirm,
  onCancel,
}) => {
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        onConfirm();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    const t = window.setTimeout(() => confirmRef.current?.focus(), 0);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(t);
    };
  }, [open, onConfirm, onCancel]);

  if (!open) return null;

  return (
    <div className="modal-overlay task-plan-modal-overlay" onClick={onCancel}>
      <div className="modal-content task-plan-modal" onClick={(e) => e.stopPropagation()}>
        <h3 className="task-plan-modal-title">
          <Trash2 size={16} strokeWidth={1.5} />
          {title}
        </h3>
        <div className="modal-form-body">
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>{message}</p>
        </div>
        <div className="modal-actions">
          <button type="button" className="cancel-btn" onClick={onCancel}>
            {cancelText}
          </button>
          <button type="button" className="submit-btn" ref={confirmRef} onClick={onConfirm}>
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
};

export default DeleteConfirmModal;
