import React, { useState, useEffect } from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import AlertWidget from './AlertWidget'
import TimerWidget from './TimerWidget'
import DesktopPet from './DesktopPet'
import TaskWidget from './TaskWidget'
import Splash from './Splash'

const hash = window.location.hash;
const isPopup = ['#alert', '#timer', '#pet', '#widget'].includes(hash);
const isMainApp = !hash || hash === '' || hash === '#';

// 弹窗窗口（alert/timer/pet/widget）：强制 html/body/root 背景透明
if (isPopup) {
  document.documentElement.style.backgroundColor = 'transparent';
  document.body.style.backgroundColor = 'transparent';
  const rootEl = document.getElementById('root');
  if (rootEl) rootEl.style.backgroundColor = 'transparent';
}

const renderApp = () => {
  if (hash === '#alert') {
    return <AlertWidget />;
  }
  if (hash === '#timer') {
    return <TimerWidget />;
  }
  if (hash === '#pet') {
    return <DesktopPet />;
  }
  if (hash === '#widget') {
    return <TaskWidget />;
  }
  return <App />;
};

// 主应用带启动页
const MainAppWithSplash = () => {
  const [showSplash, setShowSplash] = useState(isMainApp);
  const [splashDone, setSplashDone] = useState(!isMainApp);

  useEffect(() => {
    // 非主应用直接跳过启动页
    if (!isMainApp) {
      setShowSplash(false);
      setSplashDone(true);
    }
  }, []);

  if (showSplash && !splashDone) {
    return <Splash onDone={() => setSplashDone(true)} />;
  }
  return renderApp();
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <MainAppWithSplash />
  </React.StrictMode>,
)
