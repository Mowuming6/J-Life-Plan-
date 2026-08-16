import React, { useEffect, useState } from 'react';
import { Bell, Clock, X } from 'lucide-react';
import './styles/App.css';

const AlertWidget: React.FC = () => {
    const [alertData, setAlertData] = useState<{ title: string; time: string; taskDate?: string; taskId?: string } | null>(null);

    useEffect(() => {
        // 强制窗口页面背景全透明：透明窗口下 html/body/#root 必须透明，
        // 否则圆角框外会露出不透明底色（直角）。内联样式优先级最高，一定生效。
        document.documentElement.style.backgroundColor = 'transparent';
        document.body.style.backgroundColor = 'transparent';
        const rootEl = document.getElementById('root');
        if (rootEl) rootEl.style.backgroundColor = 'transparent';

        // 兜底自毁：挂载后 8 秒内未收到提醒数据，说明这是残留/被 HMR 重载的透明空窗口，
        // 主动关闭，避免透明窗口一直挡住桌面该区域的鼠标点击
        let hasData = false;
        const selfDestroyTimer = window.setTimeout(() => {
            if (!hasData) {
                window.close();
            }
        }, 8000);

        // Listen for alert message payload from Electron main process
        const unsubscribe = window.electronAPI?.onTriggerAlertMessage((data) => {
            hasData = true;
            setAlertData(data);
        });

        return () => {
            window.clearTimeout(selfDestroyTimer);
            unsubscribe && unsubscribe();
        };
    }, []);

    if (!alertData) return null;

    return (
        <div
            onClick={() => {
                window.electronAPI?.navigateToTask(alertData.taskDate, alertData.taskId);
                window.close();
            }}
            style={{
            background: 'var(--modal-bg, rgba(28, 25, 48, 0.95))',
            backdropFilter: 'blur(24px)',
            border: '1.5px solid var(--border-color, rgba(255, 255, 255, 0.1))',
            borderRadius: '10px',
            padding: '16px 20px',
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            boxShadow: '0 10px 30px rgba(0,0,0,0.3)',
            color: 'var(--text-color, #f8fafc)',
            position: 'relative',
            overflow: 'hidden',
            fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
            cursor: 'pointer'
        }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '1px' }}>
                <Bell size={18} color="var(--primary-color, #000000)" />
                <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--primary-color, #000000)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    日程提醒
                </span>
                <button
                    onClick={(e) => {
                        e.stopPropagation();
                        window.close();
                    }}
                    style={{
                        marginLeft: 'auto',
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--text-secondary, #94a3b8)',
                        fontSize: '14px',
                        cursor: 'pointer',
                        padding: '2px 6px',
                        borderRadius: '4px'
                    }}
                >
                    <X size={13} />
                </button>
            </div>
            <div style={{ fontSize: '12px', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginBottom: '4px' }}>
                {alertData.title}
            </div>
            <div style={{ fontSize: '10px', color: 'var(--text-secondary, #a5b4fc)', fontWeight: 600 }}>
                <Clock size={11} style={{ marginRight: 4, verticalAlign: 'middle' }} />计划开始时间：{alertData.time}
            </div>
        </div>
    );
};

export default AlertWidget;
