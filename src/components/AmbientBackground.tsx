import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';

/**
 * Live background: flowing topographic contour lines, like an intel
 * elevation map slowly morphing. Layered sine fields draw contour
 * bands in the active palette's accent at low opacity, with a faint
 * radar sweep passing occasionally. No dots, no cursor links.
 * Pauses when the tab is hidden; reduced motion gets a still frame.
 */
export function AmbientBackground() {
  const prefersReduced = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let raf = 0;
    let running = true;
    let t = Math.random() * 1000;

    const palette = () => {
      const styles = getComputedStyle(document.documentElement);
      return {
        accent: styles.getPropertyValue('--color-accent').trim() || '#50E8F4',
        soft: styles.getPropertyValue('--color-accent-soft').trim() || '#2FA8BC',
        ink: styles.getPropertyValue('--color-ink').trim() || '#C7F8FE',
      };
    };
    let colors = palette();
    const paletteObserver = new MutationObserver(() => {
      colors = palette();
      if (prefersReduced) draw();
    });
    paletteObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-palette'],
    });

    const hexToRgba = (hex: string, alpha: number) => {
      const m = /^#?([0-9a-f]{6})$/i.exec(hex);
      if (!m) return `rgba(80,232,244,${alpha})`;
      const n = parseInt(m[1], 16);
      return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (prefersReduced) draw();
    };

    // Elevation field: sum of moving sine waves. Contour lines are
    // traced where the field crosses each level, row by row.
    const field = (x: number, y: number) =>
      Math.sin(x * 0.0042 + t * 0.16) +
      Math.sin(y * 0.0051 - t * 0.11) +
      Math.sin((x + y) * 0.0026 + t * 0.07) +
      Math.sin(Math.hypot(x - width * 0.72, y - height * 0.3) * 0.004 - t * 0.13) +
      Math.sin(Math.hypot(x - width * 0.18, y - height * 0.82) * 0.0034 + t * 0.09);

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      const step = 16;
      const cols = Math.ceil(width / step) + 1;
      const rows = Math.ceil(height / step) + 1;
      const values = new Float32Array(cols * rows);
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          values[j * cols + i] = field(i * step, j * step);
        }
      }
      const levels = 15;
      for (let level = 0; level < levels; level++) {
        const threshold = -3.85 + level * 0.55;
        const isMajor = level % 3 === 1;
        ctx.strokeStyle = hexToRgba(
          isMajor ? colors.accent : colors.soft,
          isMajor ? 0.15 : 0.07
        );
        ctx.lineWidth = isMajor ? 1.2 : 1;
        ctx.beginPath();
        // Marching squares: connect interpolated edge crossings per cell.
        for (let j = 0; j < rows - 1; j++) {
          for (let i = 0; i < cols - 1; i++) {
            const tl = values[j * cols + i];
            const tr = values[j * cols + i + 1];
            const br = values[(j + 1) * cols + i + 1];
            const bl = values[(j + 1) * cols + i];
            const x = i * step;
            const y = j * step;
            const pts: [number, number][] = [];
            const lerp = (a: number, b: number) =>
              (threshold - a) / (b - a || 1e-6);
            if (tl > threshold !== tr > threshold)
              pts.push([x + step * lerp(tl, tr), y]);
            if (tr > threshold !== br > threshold)
              pts.push([x + step, y + step * lerp(tr, br)]);
            if (bl > threshold !== br > threshold)
              pts.push([x + step * lerp(bl, br), y + step]);
            if (tl > threshold !== bl > threshold)
              pts.push([x, y + step * lerp(tl, bl)]);
            if (pts.length === 2) {
              ctx.moveTo(pts[0][0], pts[0][1]);
              ctx.lineTo(pts[1][0], pts[1][1]);
            } else if (pts.length === 4) {
              ctx.moveTo(pts[0][0], pts[0][1]);
              ctx.lineTo(pts[1][0], pts[1][1]);
              ctx.moveTo(pts[2][0], pts[2][1]);
              ctx.lineTo(pts[3][0], pts[3][1]);
            }
          }
        }
        ctx.stroke();
      }

      // Faint radar sweep: a soft vertical band drifting across.
      if (!prefersReduced) {
        const sweepX = ((t * 26) % (width + 480)) - 240;
        const grad = ctx.createLinearGradient(sweepX - 120, 0, sweepX + 120, 0);
        grad.addColorStop(0, hexToRgba(colors.accent, 0));
        grad.addColorStop(0.5, hexToRgba(colors.accent, 0.045));
        grad.addColorStop(1, hexToRgba(colors.accent, 0));
        ctx.fillStyle = grad;
        ctx.fillRect(sweepX - 120, 0, 240, height);
      }
    };

    let lastFrame = 0;
    const loop = (now = 0) => {
      if (!running) return;
      raf = requestAnimationFrame(loop);
      if (now - lastFrame < 33) return; // ~30fps is plenty for contours
      lastFrame = now;
      t += 0.032;
      draw();
    };

    const onVisibility = () => {
      if (document.hidden) {
        running = false;
        cancelAnimationFrame(raf);
      } else if (!prefersReduced && !running) {
        running = true;
        loop();
      }
    };

    resize();
    if (!prefersReduced) loop();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      running = false;
      cancelAnimationFrame(raf);
      paletteObserver.disconnect();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [prefersReduced]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* Soft palette glows (static radial gradients, zero blur cost) */}
      <div
        className="absolute -top-40 left-1/4 h-[520px] w-[520px] rounded-full"
        style={{ background: 'radial-gradient(circle, color-mix(in srgb, var(--color-accent) 10%, transparent) 0%, transparent 65%)' }}
      />
      <div
        className="absolute bottom-0 right-1/5 h-[460px] w-[460px] rounded-full"
        style={{ background: 'radial-gradient(circle, color-mix(in srgb, var(--color-ink) 7%, transparent) 0%, transparent 65%)' }}
      />
      <canvas ref={canvasRef} className="absolute inset-0" />
    </div>
  );
}
