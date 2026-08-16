import React, { useEffect, useRef, useState } from 'react';
import { decodeGifFrames, isGifDataUrl } from './utils/gifDecoder';
import splashGif from './assets/pet-gifs/首页.gif';

const Splash: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [textVisible, setTextVisible] = useState(false);

  // 加载自定义字体
  useEffect(() => {
    const font = new FontFace('FZFWQingYinTiJWD', 'url(./assets/fonts/FZFWQingYinTiJWD.TTF)');
    font.load().then((loadedFont) => {
      document.fonts.add(loadedFont);
    }).catch((err) => {
      console.warn('Font load failed:', err);
    });
  }, []);

  useEffect(() => {
    // 文字渐入：500ms 后开始淡入
    const textTimer = setTimeout(() => setTextVisible(true), 500);

    // 解码并播放 GIF（只播放一遍）
    let cancelled = false;

    const convertToDataUrl = (src: string): Promise<string> => {
      if (isGifDataUrl(src)) {
        return Promise.resolve(src);
      }
      return fetch(src)
        .then(r => r.blob())
        .then(blob => new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        }));
    };

    const playGif = async () => {
      try {
        const dataUrl = await convertToDataUrl(splashGif);
        if (cancelled) return;

        const frames = decodeGifFrames(dataUrl);
        if (cancelled || frames.length === 0 || !canvasRef.current) return;

        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // 设置 canvas 尺寸
        const firstImg = new Image();
        firstImg.src = frames[0].url;
        await new Promise<void>((resolve) => {
          firstImg.onload = () => {
            canvas.width = firstImg.naturalWidth || 200;
            canvas.height = firstImg.naturalHeight || 200;
            resolve();
          };
        });

        // 逐帧播放
        for (let i = 0; i < frames.length; i++) {
          if (cancelled) return;
          const frame = frames[i];
          const img = new Image();
          img.src = frame.url;
          await new Promise<void>((resolve) => {
            img.onload = () => {
              ctx.clearRect(0, 0, canvas.width, canvas.height);
              ctx.drawImage(img, 0, 0);
              resolve();
            };
          });
          // 0.8 倍速：延迟 * 1.25
          await new Promise(r => setTimeout(r, frame.delay * 1.25));
        }
      } catch (e) {
        console.warn('GIF decode failed:', e);
      }
    };

    playGif();

    // 3 秒后进入主界面
    const doneTimer = setTimeout(onDone, 3000);

    return () => {
      cancelled = true;
      clearTimeout(textTimer);
      clearTimeout(doneTimer);
    };
  }, [onDone]);

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        background: '#ffffff',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        padding: '2vh 0',
      }}
    >
      {/* GIF 动画 - 在上方，高度 80vh，保持宽高比 */}
      <div
        style={{
          width: '80vh',
          height: '80vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <canvas
          ref={canvasRef}
          style={{
            maxWidth: '100%',
            maxHeight: '100%',
            objectFit: 'contain',
          }}
        />
      </div>

      {/* 标题文字 - 在下方，黑色，渐入效果，自适应大小 */}
      <h1
        style={{
          fontSize: 'clamp(24px, 5vw, 48px)',
          fontWeight: 700,
          color: '#000000',
          letterSpacing: '0.15em',
          margin: '2vh 0 0 0',
          fontFamily: "'FZFWQingYinTiJWD', sans-serif",
          opacity: textVisible ? 1 : 0,
          transform: textVisible ? 'translateY(0)' : 'translateY(2vh)',
          transition: 'opacity 0.8s ease, transform 0.8s ease',
          flexShrink: 0,
        }}
      >
        J人养成计划
      </h1>
    </div>
  );
};

export default Splash;
