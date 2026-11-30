import { useEffect, useRef } from 'react';
import { drawMiniSnakePreview } from '../game/renderer';

interface SnakePreviewProps {
  skinIndex: number;
}

export function SnakePreview({ skinIndex }: SnakePreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = 260;
    const height = 74;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const start = performance.now();
    const frame = (now: number) => {
      const elapsed = (now - start) / 1000;
      drawMiniSnakePreview(ctx, width, height, skinIndex, elapsed);
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [skinIndex]);

  return (
    <canvas
      ref={canvasRef}
      className="h-[74px] w-full max-w-[260px] mx-auto block"
      aria-label="Selected neon snake preview"
    />
  );
}
